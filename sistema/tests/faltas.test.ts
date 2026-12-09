import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { contatosFalta } from "@/db/schema";
import { criarAtendimento, mudarStatusAtendimento } from "@/lib/atendimentos";
import { marcarPresenca } from "@/lib/aulas";
import { criarCliente } from "@/lib/clientes";
import { definirLimiteReposicoesMes } from "@/lib/configuracoes";
import {
  alunosSumidos,
  chamadasPendentes,
  CONFIG_FALTAS_PADRAO,
  configFaltas,
  definirConfigFaltas,
  faltasRecentes,
  podeContatar,
  registrarContato,
} from "@/lib/faltas";
import { matricular } from "@/lib/matriculas";
import { creditosEmAberto } from "@/lib/reposicoes";
import { adicionarHorario, criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let prof: { id: string };
let prof2: { id: string };
let fisio: { id: string };
let horario: { id: string };
let turma: { id: string };

const tudo = { pilates: true, fisio: true } as const;

beforeEach(async () => {
  db = await criarDbTeste();
  prof = await criarUsuario(db, { nome: "Paula", email: "p@x.com", senha: "12345678", papeis: ["professora"] });
  prof2 = await criarUsuario(db, { nome: "Lia", email: "l@x.com", senha: "12345678", papeis: ["professora"] });
  fisio = await criarUsuario(db, { nome: "Rute", email: "r@x.com", senha: "12345678", crefito: "1-F", papeis: ["fisioterapeuta"] });
  const t = await criarTurma(db, { nome: "Terça 8h", professoraId: prof.id, capacidade: 4 });
  turma = t;
  // Terças de novembro de 2026: 3, 10, 17, 24.
  horario = await adicionarHorario(db, t.id, { diaSemana: 2, inicio: "08:00", fim: "09:00" });
}, 60000);

const cliente = (nome: string, aceitaWhatsapp = true) =>
  criarCliente(db, { nome, telefone: "34999990000", aceitaWhatsapp, consentimento: true });
const aluna = async (nome: string, inicio = "2026-09-01") => {
  const c = await cliente(nome);
  await matricular(db, { clienteId: c.id, turmaId: turma.id, inicio, formaPagamento: "mensalidade" });
  return c;
};
const marcar = (clienteId: string, data: string, status: string) =>
  marcarPresenca(db, { horarioId: horario.id, data, clienteId, status, registradoPor: prof.id });

test("falta recente aparece; contato depois da falta tira da lista; nova falta volta", async () => {
  const a = await aluna("Ana");
  const b = await aluna("Bia");
  await marcar(a.id, "2026-11-17", "falta");
  await marcar(b.id, "2026-11-17", "presente");
  let r = await faltasRecentes(db, tudo, "2026-11-20");
  expect(r.map((x) => [x.nome, x.ultima.data, x.ultima.onde, x.seguidas, x.alerta])).toEqual([["Ana", "2026-11-17", "Pilates, Terça 8h", 1, false]]);
  // Fora da janela de 7 dias
  expect(await faltasRecentes(db, tudo, "2026-11-25")).toEqual([]);

  await db.insert(contatosFalta).values({ clienteId: a.id, usuarioId: prof.id, meio: "manual", em: new Date("2026-11-18T12:00:00Z") });
  expect(await faltasRecentes(db, tudo, "2026-11-20")).toEqual([]);
  await marcar(a.id, "2026-11-24", "falta");
  r = await faltasRecentes(db, tudo, "2026-11-25");
  expect(r.map((x) => [x.nome, x.seguidas])).toEqual([["Ana", 2]]);
  expect(r[0].alerta).toBe(true);
});

test("faltas seguidas param na última presença; faltas no mês contam Pilates e Fisio", async () => {
  const a = await aluna("Ana");
  await marcar(a.id, "2026-11-03", "falta");
  await marcar(a.id, "2026-11-10", "presente");
  await marcar(a.id, "2026-11-17", "falta_justificada");
  const at = await criarAtendimento(db, { clienteId: a.id, profissionalId: fisio.id, data: "2026-11-18", inicio: "10:00", duracaoMin: 60, tipo: "sessao" });
  await mudarStatusAtendimento(db, at.id, "faltou", "2026-11-18");
  const [r] = await faltasRecentes(db, tudo, "2026-11-19");
  expect([r.seguidas, r.noMes, r.alerta, r.ultima.onde]).toEqual([2, 3, true, "Fisioterapia"]);
  expect(r.creditoAte).toBe("2026-12-17");
});

test("escopo: professora só vê as próprias turmas; fisio só Fisio", async () => {
  const a = await aluna("Ana");
  await marcar(a.id, "2026-11-17", "falta");
  expect(await faltasRecentes(db, { pilates: prof.id, fisio: false }, "2026-11-18")).toHaveLength(1);
  expect(await faltasRecentes(db, { pilates: prof2.id, fisio: false }, "2026-11-18")).toEqual([]);
  expect(await faltasRecentes(db, { pilates: false, fisio: fisio.id }, "2026-11-18")).toEqual([]);
  expect(await podeContatar(db, { pilates: prof2.id, fisio: false }, a.id, "2026-11-18")).toBe(false);
  expect(await podeContatar(db, { pilates: prof.id, fisio: false }, a.id, "2026-11-18")).toBe(true);
});

test("aluna sumida: matrícula antiga sem presença há 14 dias; contato recente tira", async () => {
  const a = await aluna("Ana");
  const b = await aluna("Bia");
  await aluna("Nova", "2026-11-20"); // matrícula recente não conta
  await marcar(a.id, "2026-11-03", "presente");
  await marcar(b.id, "2026-11-17", "presente");
  let s = await alunosSumidos(db, tudo, "2026-11-24");
  expect(s.map((x) => [x.nome, x.ultimaPresenca])).toEqual([["Ana", "2026-11-03"]]);
  expect(await alunosSumidos(db, { pilates: prof2.id, fisio: false }, "2026-11-24")).toEqual([]);
  await registrarContato(db, { clienteId: a.id, usuarioId: prof.id, meio: "manual", observacao: "Viajando" });
  s = await alunosSumidos(db, tudo, new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()));
  expect(s.some((x) => x.clienteId === a.id)).toBe(false);
});

test("chamada não lançada: aula terminada com aluna sem marcação e atendimento sem status", async () => {
  const a = await aluna("Ana");
  await aluna("Bia");
  expect(await chamadasPendentes(db, tudo, "2026-11-24", "08:30")).toEqual([]);
  let p = await chamadasPendentes(db, tudo, "2026-11-24", "09:00");
  expect(p).toMatchObject([{ tipo: "aula", turmaNome: "Terça 8h", semMarcar: 2 }]);
  await marcar(a.id, "2026-11-24", "presente");
  p = await chamadasPendentes(db, tudo, "2026-11-24", "10:00");
  expect(p).toMatchObject([{ tipo: "aula", semMarcar: 1 }]);
  const c = await cliente("Carla");
  await criarAtendimento(db, { clienteId: c.id, profissionalId: fisio.id, data: "2026-11-24", inicio: "10:00", duracaoMin: 60, tipo: "sessao" });
  p = await chamadasPendentes(db, tudo, "2026-11-24", "11:00");
  expect(p.map((x) => x.tipo)).toEqual(["aula", "atendimento"]);
  expect(await chamadasPendentes(db, { pilates: prof2.id, fisio: false }, "2026-11-24", "11:00")).toEqual([]);
});

test("configuração dos alertas: padrão, salvar e validar", async () => {
  expect(await configFaltas(db)).toEqual(CONFIG_FALTAS_PADRAO);
  await definirConfigFaltas(db, { janelaDias: "10", seguidas: "3", noMes: "4", sumidoDias: "21" });
  expect(await configFaltas(db)).toEqual({ janelaDias: 10, seguidas: 3, noMes: 4, sumidoDias: 21 });
  await expect(definirConfigFaltas(db, { janelaDias: "0", seguidas: "3", noMes: "4", sumidoDias: "21" })).rejects.toThrow("Período das faltas inválido");
  await expect(definirConfigFaltas(db, { janelaDias: "7", seguidas: "", noMes: "4", sumidoDias: "21" })).rejects.toThrow("Faltas seguidas inválido");
});

test("limite de reposições por mês", async () => {
  const a = await aluna("Ana");
  await definirLimiteReposicoesMes(db, "1");
  await marcar(a.id, "2026-11-03", "falta_justificada");
  await marcar(a.id, "2026-11-10", "falta_justificada");
  expect(await creditosEmAberto(db, { data: "2026-11-10" })).toHaveLength(1);
  // remarcar a mesma aula não conta contra ela mesma
  await marcar(a.id, "2026-11-03", "falta_justificada");
  expect(await creditosEmAberto(db, { data: "2026-11-10" })).toHaveLength(1);
  await definirLimiteReposicoesMes(db, "0");
  await marcar(a.id, "2026-11-17", "falta_justificada");
  expect(await creditosEmAberto(db, { data: "2026-11-17" })).toHaveLength(2);
  await expect(definirLimiteReposicoesMes(db, "-1")).rejects.toThrow("Limite inválido");
});
