import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { aulasExperimentais, interessados, mensagensWhatsapp } from "@/db/schema";
import { vagasNaData } from "@/lib/aulas";
import { criarCliente } from "@/lib/clientes";
import { eq } from "drizzle-orm";
import {
  apagarInteressadosAntigos,
  buscarInteressado,
  criarInteressado,
  definirPrazoInteressados,
  excluirInteressado,
  experimentaisDaAula,
  experimentaisProximas,
  listarInteressados,
  marcarExperimental,
  marcarVirouCliente,
  mudarStatusExperimental,
  naoSeguiu,
  podeVerExperimental,
} from "@/lib/interessados";
import { matricular } from "@/lib/matriculas";
import { relatorioInteressados } from "@/lib/relatorios-gerais";
import { adicionarHorario, criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import { enviarLembretes, listarMensagens, type Enviar } from "@/lib/whatsapp";
import { criarDbTeste } from "./helpers/db";

const HOJE = "2027-03-01"; // segunda
const TERCA = "2027-03-02";

let db: Db;
let prof: { id: string };
let prof2: { id: string };
let horario: { id: string };
let turma: { id: string };

beforeEach(async () => {
  db = await criarDbTeste();
  prof = await criarUsuario(db, { nome: "Paula", email: "p@x.com", senha: "12345678", papeis: ["professora"] });
  prof2 = await criarUsuario(db, { nome: "Lia", email: "l@x.com", senha: "12345678", papeis: ["professora"] });
  turma = await criarTurma(db, { nome: "Terça 8h", professoraId: prof.id, capacidade: 2 });
  horario = await adicionarHorario(db, turma.id, { diaSemana: 2, inicio: "08:00", fim: "09:00" });
}, 60000);

const novo = (nome = "Júlia Prado", extra: Record<string, unknown> = {}) =>
  criarInteressado(db, { nome, telefone: "(34) 99999-1111", origem: "instagram", interesse: "pilates", aceitaWhatsapp: true, consentimento: true, ...extra }, prof.id);
const erro = (p: Promise<unknown>) => p.then(() => "ok", (e: Error) => e.message);

test("cadastro exige consentimento e telefone válido; lista mostra quem está em contato", async () => {
  expect(await erro(novo("Ana", { consentimento: false }))).toBe("É preciso o consentimento do interessado");
  expect(await erro(novo("Ana", { telefone: "123" }))).toBe("Telefone inválido");
  expect(await erro(novo("Ana", { origem: "tiktok" }))).toBe("Escolha de onde veio");
  const i = await novo();
  expect(i.telefone).toBe("5534999991111");
  expect((await listarInteressados(db, {}, HOJE)).map((x) => x.nome)).toEqual(["Júlia Prado"]);
});

test("aula experimental ocupa vaga real; sem vaga não marca; cancelada devolve a vaga", async () => {
  const i = await novo();
  const c = await criarCliente(db, { nome: "Ana", telefone: "34999990000", aceitaWhatsapp: true, consentimento: true });
  await matricular(db, { clienteId: c.id, turmaId: turma.id, inicio: "2027-01-01", formaPagamento: "mensalidade" });
  expect(await erro(marcarExperimental(db, { interessadoId: i.id, horarioId: horario.id, data: "2027-03-03" }, prof.id, HOJE))).toBe("Data não corresponde ao horário");
  expect(await erro(marcarExperimental(db, { interessadoId: i.id, horarioId: horario.id, data: "2027-02-23" }, prof.id, HOJE))).toBe("A data já passou");
  const e = await marcarExperimental(db, { interessadoId: i.id, horarioId: horario.id, data: TERCA }, prof.id, HOJE);
  expect((await vagasNaData(db, horario.id, TERCA)).vagas).toBe(0);
  expect(await experimentaisDaAula(db, horario.id, TERCA)).toMatchObject([{ nome: "Júlia Prado", status: "marcada" }]);
  expect(await erro(marcarExperimental(db, { interessadoId: i.id, horarioId: horario.id, data: "2027-03-09" }, prof.id, HOJE))).toBe("Já tem uma aula experimental marcada");

  const j = await novo("Outra");
  expect(await erro(marcarExperimental(db, { interessadoId: j.id, horarioId: horario.id, data: TERCA }, prof.id, HOJE))).toBe("Sem vaga nesta aula");

  expect(await erro(mudarStatusExperimental(db, e.id, "veio", HOJE))).toBe("A aula ainda não aconteceu");
  await mudarStatusExperimental(db, e.id, "cancelada", HOJE);
  expect((await vagasNaData(db, horario.id, TERCA)).vagas).toBe(1);
  await marcarExperimental(db, { interessadoId: j.id, horarioId: horario.id, data: TERCA }, prof.id, HOJE);
});

test("escopo: professora só vê experimentais das próprias turmas", async () => {
  const i = await novo();
  const e = await marcarExperimental(db, { interessadoId: i.id, horarioId: horario.id, data: TERCA }, prof.id, HOJE);
  expect(await experimentaisProximas(db, { pilates: prof.id, fisio: false }, HOJE)).toHaveLength(1);
  expect(await experimentaisProximas(db, { pilates: prof2.id, fisio: false }, HOJE)).toEqual([]);
  expect(await podeVerExperimental(db, { pilates: prof2.id, fisio: false }, e.id)).toBe(false);
  expect(await podeVerExperimental(db, { pilates: true, fisio: true }, e.id)).toBe(true);
});

test("desfecho: virou cliente, não seguiu (cancela a marcada) e relatório por origem", async () => {
  const a = await novo("Ana");
  const b = await novo("Bia", { origem: "indicacao" });
  const e = await marcarExperimental(db, { interessadoId: a.id, horarioId: horario.id, data: TERCA }, prof.id, HOJE);
  await mudarStatusExperimental(db, e.id, "veio", TERCA);
  const c = await criarCliente(db, { nome: "Ana", telefone: "34999991111", aceitaWhatsapp: true, consentimento: true });
  await marcarVirouCliente(db, a.id, c.id);
  expect(await erro(marcarVirouCliente(db, a.id, c.id))).toBe("Interessado não encontrado");
  expect(await erro(excluirInteressado(db, a.id))).toBe("Já virou cliente: os dados estão no cadastro dele");

  await marcarExperimental(db, { interessadoId: b.id, horarioId: horario.id, data: "2027-03-09" }, prof.id, HOJE);
  await naoSeguiu(db, b.id, "Horário não serviu");
  expect((await buscarInteressado(db, b.id))!.experimentais.map((x) => x.status)).toEqual(["cancelada"]);
  expect(await listarInteressados(db, {}, HOJE)).toEqual([]);
  expect((await listarInteressados(db, { encerrados: true }, HOJE)).map((x) => x.status).sort()).toEqual(["nao_seguiu", "virou_cliente"]);

  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const r = await relatorioInteressados(db, { de: "2027-01-01", ate: "2027-12-31" });
  expect(r.porOrigem.find((x) => x.origem === "instagram")).toMatchObject({ experimentais: 1, vieram: 1 });
  const r2 = await relatorioInteressados(db, { de: hoje, ate: hoje });
  expect(r2.porOrigem.find((x) => x.origem === "instagram")).toMatchObject({ novos: 1, viraramClientes: 1 });
  expect(r2.motivos).toEqual([{ motivo: "Horário não serviu", quantidade: 1 }]);
});

test("LGPD: apaga quem não virou cliente depois do prazo, com as mensagens; fica quem tem aula marcada", async () => {
  const velho = await novo("Velho");
  const marcado = await novo("Marcado");
  const cliente = await novo("Cliente");
  const c = await criarCliente(db, { nome: "Cliente", telefone: "34999991111", aceitaWhatsapp: true, consentimento: true });
  await marcarVirouCliente(db, cliente.id, c.id);
  const antigo = new Date("2026-01-01T12:00:00Z");
  await db.update(interessados).set({ criadoEm: antigo, encerradoEm: null });
  await db.update(interessados).set({ encerradoEm: antigo }).where(eq(interessados.id, cliente.id));
  await marcarExperimental(db, { interessadoId: marcado.id, horarioId: horario.id, data: TERCA }, prof.id, HOJE);
  await db.insert(mensagensWhatsapp).values({ interessadoId: velho.id, tipo: "lembrete_experimental", telefone: "x", texto: "x" });

  await expect(definirPrazoInteressados(db, 10)).rejects.toThrow("Prazo inválido");
  await definirPrazoInteressados(db, 180);
  expect(await apagarInteressadosAntigos(db, HOJE)).toBe(1);
  expect((await db.select().from(interessados)).map((x) => x.nome).sort()).toEqual(["Cliente", "Marcado"]);
  expect(await db.select().from(mensagensWhatsapp)).toEqual([]);
  expect(await db.select().from(aulasExperimentais)).toHaveLength(1);
});

test("lembrete da experimental na véspera vai para o interessado e aparece no histórico", async () => {
  const enviadas: string[] = [];
  const api: Enviar = async (_n, texto) => {
    enviadas.push(texto);
    return { id: "1" };
  };
  const i = await novo();
  const semZap = await novo("Sem Zap", { aceitaWhatsapp: false });
  await marcarExperimental(db, { interessadoId: i.id, horarioId: horario.id, data: TERCA }, prof.id, HOJE);
  await marcarExperimental(db, { interessadoId: semZap.id, horarioId: horario.id, data: TERCA }, prof.id, HOJE);
  const c = await enviarLembretes(db, api, { base: "https://x", hoje: HOJE });
  expect(c).toMatchObject({ enviada: 1, bloqueada: 1 });
  expect(enviadas[0]).toContain("Júlia! Lembrete da sua aula experimental de Pilates amanhã, terça, 02/03, às 08:00 (Terça 8h)");
  expect((await listarMensagens(db)).map((m) => m.clienteNome)).toEqual(["Júlia Prado (interessado)"]);
  expect((await enviarLembretes(db, api, { base: "https://x", hoje: HOJE })).repetida).toBe(1);
});
