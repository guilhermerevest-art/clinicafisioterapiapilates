import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { atendimentos, mensagensWhatsapp, presencas, reposicoes } from "@/db/schema";
import { criarAtendimento } from "@/lib/atendimentos";
import { criarCliente, definirClienteAtivo } from "@/lib/clientes";
import { criarCobrancaManual, registrarPagamento } from "@/lib/cobrancas";
import { entrarNaEspera } from "@/lib/espera";
import { adicionarDiaSemAula } from "@/lib/feriados";
import { matricular } from "@/lib/matriculas";
import { adicionarHorario, criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import {
  buscarConfirmacao,
  definirModelo,
  enviarAvisosCobranca,
  enviarCartaoHorarios,
  enviarLembretes,
  enviarMensagem,
  enviarRecibo,
  listarMensagens,
  modelos,
  pedidosDeRemarcacao,
  renderizar,
  responderConfirmacao,
  type Enviar,
} from "@/lib/whatsapp";
import { criarDbTeste } from "./helpers/db";

const HOJE = "2027-03-01"; // segunda
const AMANHA = "2027-03-02"; // terça
const BASE = "https://sistema.exemplo";

let db: Db;
let enviadas: { numero: string; texto: string }[];
let api: Enviar;
let ana: { id: string };
let bia: { id: string };
let fisio: { id: string };
let admin: { id: string };

beforeEach(async () => {
  db = await criarDbTeste();
  enviadas = [];
  api = async (numero, texto) => {
    enviadas.push({ numero, texto });
    return { id: `msg${enviadas.length}` };
  };
  ana = await criarCliente(db, { nome: "Ana Souza", telefone: "(34) 99999-0000", aceitaWhatsapp: true, consentimento: true });
  bia = await criarCliente(db, { nome: "Bia Lima", telefone: "(34) 99999-0001", aceitaWhatsapp: false, consentimento: true });
  fisio = await criarUsuario(db, { nome: "Rute Barcelos", email: "rute@x.com", senha: "12345678", crefito: "1-F", papeis: ["fisioterapeuta"] });
  admin = await criarUsuario(db, { nome: "Adm", email: "adm@x.com", senha: "12345678", papeis: ["admin"] });
}, 60000);

const msg = (p: Promise<unknown>) => p.then(() => "ok", (e: Error) => e.message);
const tokenDe = (texto: string) => /\/c\/([A-Za-z0-9_-]{32})/.exec(texto)![1];

async function turmaDeTerca() {
  const prof = await criarUsuario(db, { nome: "Paula Prof", email: "p@x.com", senha: "12345678", papeis: ["professora"] });
  const t = await criarTurma(db, { nome: "Turma 1", professoraId: prof.id, capacidade: 2 });
  const h = await adicionarHorario(db, t.id, { diaSemana: 2, inicio: "08:00", fim: "09:00" });
  return { turmaId: t.id, horarioId: h.id };
}

test("renderizar troca variáveis e tira linha que ficou vazia", () => {
  expect(renderizar("Oi {nome}\n{link_pagamento}\nFim", { nome: "Ana", link_pagamento: "" })).toBe("Oi Ana\nFim");
  expect(renderizar("{x} e {nome}", { nome: "Ana" })).toBe("{x} e Ana");
});

test("modelo editável, volta ao padrão com texto vazio e recusa variável desconhecida", async () => {
  await definirModelo(db, "vaga_espera", "Vaga na {turma}, {nome}!");
  expect((await modelos(db)).vaga_espera).toBe("Vaga na {turma}, {nome}!");
  expect(await msg(definirModelo(db, "vaga_espera", "Oi {cpf}"))).toBe("Variável desconhecida: {cpf}");
  expect(await msg(definirModelo(db, "lembrete_aula", "Oi {nome}"))).toBe("O lembrete precisa do {link} de confirmação");
  expect(await msg(definirModelo(db, "xpto", "Oi"))).toBe("Modelo não encontrado");
  await definirModelo(db, "vaga_espera", "");
  expect((await modelos(db)).vaga_espera).toContain("Abriu uma vaga");
});

test("mesma chave não sai duas vezes; falha reenvia até 3 tentativas; quem não aceita não recebe", async () => {
  const m = { clienteId: ana.id, tipo: "vencimento" as const, chave: "k1", texto: "Oi" };
  expect(await enviarMensagem(db, api, m)).toBe("enviada");
  expect(await enviarMensagem(db, api, m)).toBe("repetida");
  expect(enviadas).toEqual([{ numero: "5534999990000", texto: "Oi" }]);

  const quebrada: Enviar = async () => {
    throw new Error("rede");
  };
  const m2 = { ...m, chave: "k2" };
  expect(await enviarMensagem(db, quebrada, m2)).toBe("falhou");
  expect(await enviarMensagem(db, null, m2)).toBe("falhou");
  expect(await enviarMensagem(db, quebrada, m2)).toBe("falhou");
  expect(await enviarMensagem(db, api, m2)).toBe("repetida"); // 3 tentativas esgotadas
  const [r] = await db.select().from(mensagensWhatsapp).where(eq(mensagensWhatsapp.chave, "k2"));
  expect([r.status, r.tentativas]).toEqual(["falhou", 3]);

  expect(await enviarMensagem(db, api, { ...m, clienteId: bia.id, chave: "k3" })).toBe("bloqueada");
  await definirClienteAtivo(db, ana.id, false);
  expect(await enviarMensagem(db, api, { ...m, chave: "k4" })).toBe("bloqueada");
  expect((await listarMensagens(db)).map((x) => x.chave).sort()).toEqual(["k1", "k2"]);
});

test("lembrete de atendimento: link sem dado do paciente, Confirmo vira confirmado, idempotente", async () => {
  const a = await criarAtendimento(db, { clienteId: ana.id, profissionalId: fisio.id, data: AMANHA, inicio: "10:00", duracaoMin: 60, tipo: "sessao" });
  await criarAtendimento(db, { clienteId: bia.id, profissionalId: fisio.id, data: AMANHA, inicio: "11:00", duracaoMin: 60, tipo: "sessao" });
  const c = await enviarLembretes(db, api, { base: BASE, hoje: HOJE });
  expect(c).toMatchObject({ enviada: 1, bloqueada: 1 });
  expect(enviadas[0].texto).toContain("Ana! Lembrete do seu atendimento de fisioterapia amanhã, terça, 02/03, às 10:00, com Rute");
  expect(enviadas[0].texto).not.toContain(a.id);
  const token = tokenDe(enviadas[0].texto);

  expect(await enviarLembretes(db, api, { base: BASE, hoje: HOJE })).toMatchObject({ enviada: 0, repetida: 1 });
  expect(enviadas).toHaveLength(1);

  const info = await buscarConfirmacao(db, token, new Date("2027-03-01T22:00:00Z"));
  expect(info).toMatchObject({ tipo: "atendimento", primeiroNome: "Ana", hora: "10:00", resposta: null, expirada: false });
  await responderConfirmacao(db, token, "confirmo", new Date("2027-03-01T22:00:00Z"));
  const [at] = await db.select().from(atendimentos).where(eq(atendimentos.id, a.id));
  expect(at.status).toBe("confirmado");
  expect(await msg(responderConfirmacao(db, token, "remarcar", new Date("2027-03-01T22:00:00Z")))).toBe("Este link já foi respondido");
  expect(await buscarConfirmacao(db, "x".repeat(32))).toBeNull();
});

test("link expira no fim do dia do compromisso; remarcar de atendimento vira pedido para a recepção", async () => {
  await criarAtendimento(db, { clienteId: ana.id, profissionalId: fisio.id, data: AMANHA, inicio: "10:00", duracaoMin: 60, tipo: "sessao" });
  await enviarLembretes(db, api, { base: BASE, hoje: HOJE });
  const token = tokenDe(enviadas[0].texto);
  expect(await msg(responderConfirmacao(db, token, "confirmo", new Date("2027-03-03T03:00:00Z")))).toBe("Este link expirou");
  await responderConfirmacao(db, token, "remarcar", new Date("2027-03-02T02:59:00Z"));
  const ps = await pedidosDeRemarcacao(db, HOJE);
  expect(ps.map((p) => [p.clienteNome, p.data])).toEqual([["Ana Souza", AMANHA]]);
});

test("lembrete de aula: Preciso remarcar registra falta justificada e gera reposição; feriado não tem lembrete", async () => {
  const { turmaId, horarioId } = await turmaDeTerca();
  await matricular(db, { clienteId: ana.id, turmaId, inicio: "2027-01-10", formaPagamento: "mensalidade" });
  expect(await enviarLembretes(db, api, { base: BASE, hoje: HOJE })).toMatchObject({ enviada: 1 });
  expect(enviadas[0].texto).toContain("aula de Pilates amanhã, terça, 02/03, às 08:00 (Turma 1)");
  const token = tokenDe(enviadas[0].texto);
  await responderConfirmacao(db, token, "remarcar", new Date("2027-03-01T22:00:00Z"));
  const [p] = await db.select().from(presencas);
  expect(p.status).toBe("falta_justificada");
  expect(await db.select().from(reposicoes)).toHaveLength(1);
  expect((await buscarConfirmacao(db, token))?.resposta).toBe("remarcar");
  void horarioId;

  await adicionarDiaSemAula(db, { data: "2027-03-09", motivo: "Recesso" });
  expect(await enviarLembretes(db, api, { base: BASE, hoje: "2027-03-08" })).toMatchObject({ enviada: 0 });
});

test("vaga aberta avisa a 1ª da fila uma vez só", async () => {
  const { turmaId } = await turmaDeTerca();
  await entrarNaEspera(db, ana.id, turmaId);
  await enviarLembretes(db, api, { base: BASE, hoje: HOJE });
  await enviarLembretes(db, api, { base: BASE, hoje: HOJE });
  expect(enviadas.map((e) => e.texto.split("\n")[0])).toEqual(["Olá, Ana! Abriu uma vaga na turma de Pilates Turma 1, que você estava esperando. Se ainda tiver interesse, responda esta mensagem."]);
});

test("aviso de vencimento 3 dias antes e de atraso 1 e 5 dias depois, só com saldo", async () => {
  await criarCobrancaManual(db, { clienteId: ana.id, descricao: "Mensalidade março", valor: "300,00", vencimento: "2027-03-04", centroCusto: "pilates" });
  const atrasada = await criarCobrancaManual(db, { clienteId: ana.id, descricao: "Taxa", valor: "100,00", vencimento: "2027-02-28", centroCusto: "geral" });
  const paga = await criarCobrancaManual(db, { clienteId: ana.id, descricao: "Paga", valor: "50,00", vencimento: "2027-02-24", centroCusto: "geral" });
  await registrarPagamento(db, { clienteId: ana.id, valor: "50,00", data: "2027-02-20", forma: "pix", cobrancaIds: [paga.id] }, { registradoPor: admin.id, hoje: "2027-02-20" });
  expect(await enviarAvisosCobranca(db, api, HOJE)).toMatchObject({ enviada: 2 });
  expect(enviadas[0].texto).toContain("Mensalidade março, de R$ 300,00, vence em 04/03/2027");
  expect(enviadas[1].texto).toContain("Consta em aberto Taxa, de R$ 100,00, que venceu em 28/02/2027");
  expect(await enviarAvisosCobranca(db, api, HOJE)).toMatchObject({ enviada: 0, repetida: 2 });
  expect(await enviarAvisosCobranca(db, api, "2027-03-05")).toMatchObject({ enviada: 2 }); // março 1 dia e taxa 5 dias de atraso
  void atrasada;
});

test("cartão de horários e recibo saem pelo WhatsApp e ficam registrados com quem enviou", async () => {
  const { turmaId } = await turmaDeTerca();
  await matricular(db, { clienteId: ana.id, turmaId, inicio: "2027-01-10", formaPagamento: "mensalidade" });
  expect(await enviarCartaoHorarios(db, api, ana.id, admin.id, HOJE)).toBe("enviada");
  expect(enviadas[0].texto).toContain("• Terça, 08:00–09:00, Turma 1 (prof. Paula)");
  expect(await msg(enviarCartaoHorarios(db, api, bia.id, admin.id, HOJE))).toBe("A aluna não tem turmas ativas");

  const c = await criarCobrancaManual(db, { clienteId: ana.id, descricao: "Avaliação", valor: "150,00", vencimento: "2027-02-20", centroCusto: "fisio" });
  const p = await registrarPagamento(db, { clienteId: ana.id, valor: "150,00", data: "2027-02-20", forma: "pix", cobrancaIds: [c.id] }, { registradoPor: admin.id, hoje: "2027-02-20" });
  expect(await enviarRecibo(db, api, p.id, admin.id)).toBe("enviada");
  expect(enviadas[1].texto).toContain("Recebemos R$ 150,00 em 20/02/2027 (pix), referente a: Avaliação.");
  const [ultima] = await listarMensagens(db, { clienteId: ana.id });
  expect([ultima.tipo, ultima.enviadoPor, ultima.status]).toEqual(["recibo", admin.id, "enviada"]);
});
