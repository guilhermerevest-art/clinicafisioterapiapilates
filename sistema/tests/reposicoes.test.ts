import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Db } from "@/db";
import { reposicoes, turmas } from "@/db/schema";
import { alunasDaAula, marcarPresenca, vagasNaData } from "@/lib/aulas";
import { criarCliente } from "@/lib/clientes";
import { adicionarDiaSemAula } from "@/lib/feriados";
import { matricular } from "@/lib/matriculas";
import { creditosEmAberto, desfazerEncaixe, encaixarReposicao } from "@/lib/reposicoes";
import { adicionarHorario, criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let prof: { id: string };
let seg: { id: string };
let qui: { id: string };
let turma2Id: string;
let a1: { id: string };
let a2: { id: string };

const cliente = (nome: string) =>
  criarCliente(db, { nome, telefone: "(34) 98423-5356", aceitaWhatsapp: true, consentimento: true });
const falta = () =>
  marcarPresenca(db, { horarioId: seg.id, data: "2026-12-07", clienteId: a1.id, status: "falta_justificada", registradoPor: prof.id });
const credito = async () => (await creditosEmAberto(db))[0];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-09T15:00:00Z"));
  db = await criarDbTeste();
  prof = await criarUsuario(db, { nome: "Paula", email: "paula@x.com", senha: "12345678", papeis: ["professora"] });
  const prof2 = await criarUsuario(db, { nome: "Rita", email: "rita@x.com", senha: "12345678", papeis: ["professora"] });
  const t1 = await criarTurma(db, { nome: "Turma 1", professoraId: prof.id, capacidade: 4 });
  seg = await adicionarHorario(db, t1.id, { diaSemana: "1", inicio: "07:00", fim: "08:00" });
  const t2 = await criarTurma(db, { nome: "Turma 2", professoraId: prof2.id, capacidade: 2 });
  turma2Id = t2.id;
  qui = await adicionarHorario(db, t2.id, { diaSemana: "4", inicio: "07:00", fim: "08:00" });
  a1 = await cliente("Ana");
  a2 = await cliente("Bia");
  const dani = await cliente("Dani");
  await matricular(db, { clienteId: a1.id, turmaId: t1.id, inicio: "2026-12-01", formaPagamento: "mensalidade" });
  await matricular(db, { clienteId: dani.id, turmaId: t2.id, inicio: "2026-12-01", formaPagamento: "mensalidade" });
}, 60000);

afterEach(() => vi.useRealTimers());

test("encaixa em outra turma com vaga e ocupa a vaga do dia", async () => {
  await falta();
  const c = await credito();
  expect(c).toMatchObject({ nome: "Ana", turmaOrigem: "Turma 1", dataFalta: "2026-12-07", validaAte: "2027-01-06" });
  await encaixarReposicao(db, { reposicaoId: c.id, horarioId: qui.id, data: "2026-12-10" });
  expect((await vagasNaData(db, qui.id, "2026-12-10")).vagas).toBe(0);
  expect((await alunasDaAula(db, qui.id, "2026-12-10")).find((x) => x.clienteId === a1.id)?.tipo).toBe("reposicao");
  expect(await creditosEmAberto(db)).toHaveLength(0);
});

test("recusas", async () => {
  await falta();
  const { id } = await credito();
  const enc = (horarioId: string, data: string, reposicaoId = id) => encaixarReposicao(db, { reposicaoId, horarioId, data });
  await expect(enc(seg.id, "2026-12-14")).rejects.toThrow("Reposição deve ser em outra turma");
  await expect(enc(qui.id, "2027-01-07")).rejects.toThrow("Crédito vencido nessa data");
  await expect(enc(qui.id, "2026-12-03")).rejects.toThrow("Escolha uma data a partir de hoje");
  await expect(enc(qui.id, "2026-12-11")).rejects.toThrow("Data não corresponde ao horário");
  await expect(enc(qui.id, "lixo")).rejects.toThrow("Data não corresponde ao horário");
  await expect(enc(qui.id, "2026-12-10", "00000000-0000-0000-0000-000000000000")).rejects.toThrow("Crédito não encontrado");
  await db.update(turmas).set({ ativa: false }).where(eq(turmas.id, turma2Id)); // tem matricula: direto no banco
  await expect(enc(qui.id, "2026-12-10")).rejects.toThrow("Turma inativa");
  await db.update(turmas).set({ ativa: true }).where(eq(turmas.id, turma2Id));
  await matricular(db, { clienteId: a2.id, turmaId: turma2Id, inicio: "2026-12-01", formaPagamento: "gympass" });
  await expect(enc(qui.id, "2026-12-10")).rejects.toThrow("Sem vaga nesta aula");
});

test("segundo encaixe do mesmo crédito e aluna já matriculada no destino", async () => {
  await falta();
  const { id } = await credito();
  await encaixarReposicao(db, { reposicaoId: id, horarioId: qui.id, data: "2026-12-10" });
  await expect(encaixarReposicao(db, { reposicaoId: id, horarioId: qui.id, data: "2026-12-17" })).rejects.toThrow("Crédito já usado");

  await matricular(db, { clienteId: a1.id, turmaId: turma2Id, inicio: "2026-12-01", formaPagamento: "mensalidade" });
  await desfazerEncaixe(db, id);
  await expect(encaixarReposicao(db, { reposicaoId: id, horarioId: qui.id, data: "2026-12-10" })).rejects.toThrow(
    "Aluna já está nesta aula",
  );
});

test("desfazer encaixe devolve o crédito; com presença marcada recusa", async () => {
  await falta();
  const { id } = await credito();
  await encaixarReposicao(db, { reposicaoId: id, horarioId: qui.id, data: "2026-12-10" });
  await desfazerEncaixe(db, id);
  expect(await creditosEmAberto(db)).toHaveLength(1);
  expect((await vagasNaData(db, qui.id, "2026-12-10")).vagas).toBe(1);

  await encaixarReposicao(db, { reposicaoId: id, horarioId: qui.id, data: "2026-12-10" });
  vi.setSystemTime(new Date("2026-12-10T15:00:00Z"));
  await marcarPresenca(db, { horarioId: qui.id, data: "2026-12-10", clienteId: a1.id, status: "falta", registradoPor: prof.id });
  await expect(desfazerEncaixe(db, id)).rejects.toThrow("Reposição já tem presença marcada");
});

test("desfazer: crédito sem encaixe é no-op; inexistente recusa; dois ao mesmo tempo devolvem uma vez", async () => {
  await falta();
  const { id } = await credito();
  await desfazerEncaixe(db, id); // sem encaixe: nada muda
  expect(await creditosEmAberto(db)).toHaveLength(1);
  await expect(desfazerEncaixe(db, "00000000-0000-0000-0000-000000000000")).rejects.toThrow("Crédito não encontrado");
  await encaixarReposicao(db, { reposicaoId: id, horarioId: qui.id, data: "2026-12-10" });
  // Os dois leem o encaixe antes do lock; o segundo revalida aulaId depois do lock e não faz nada.
  const r = await Promise.allSettled([desfazerEncaixe(db, id), desfazerEncaixe(db, id)]);
  expect(r.map((x) => x.status)).toEqual(["fulfilled", "fulfilled"]);
  expect(await creditosEmAberto(db)).toHaveLength(1);
});

test("desfazer encaixe e marcar presença na mesma aula ao mesmo tempo: só um vale", async () => {
  await falta();
  const { id } = await credito();
  await encaixarReposicao(db, { reposicaoId: id, horarioId: qui.id, data: "2026-12-10" });
  vi.setSystemTime(new Date("2026-12-10T15:00:00Z"));
  const r = await Promise.allSettled([
    desfazerEncaixe(db, id),
    marcarPresenca(db, { horarioId: qui.id, data: "2026-12-10", clienteId: a1.id, status: "presente", registradoPor: prof.id }),
  ]);
  expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  const [cred] = await db.select().from(reposicoes).where(eq(reposicoes.id, id));
  const naAula = (await alunasDaAula(db, qui.id, "2026-12-10")).find((x) => x.clienteId === a1.id);
  // Ou foi desfeito (crédito livre, fora da aula) ou ficou com presença (crédito usado).
  expect(naAula?.status ?? null).toBe(cred.aulaId === null ? null : "presente");
  if (cred.aulaId === null) expect(naAula).toBeUndefined();
});

test("corrigir falta justificada e encaixar o mesmo crédito ao mesmo tempo: só um vale", async () => {
  await falta();
  const { id } = await credito();
  const r = await Promise.allSettled([
    encaixarReposicao(db, { reposicaoId: id, horarioId: qui.id, data: "2026-12-10" }),
    marcarPresenca(db, { horarioId: seg.id, data: "2026-12-07", clienteId: a1.id, status: "presente", registradoPor: prof.id }),
  ]);
  expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  const creds = await db.select().from(reposicoes);
  // Ou o crédito foi usado (e a correção recusada) ou apagado (e o encaixe recusado).
  expect(creds.length === 0 || creds[0].aulaId !== null).toBe(true);
});

test("corrigir falta justificada com crédito usado é recusado", async () => {
  await falta();
  const { id } = await credito();
  await encaixarReposicao(db, { reposicaoId: id, horarioId: qui.id, data: "2026-12-10" });
  await expect(
    marcarPresenca(db, { horarioId: seg.id, data: "2026-12-07", clienteId: a1.id, status: "presente", registradoPor: prof.id }),
  ).rejects.toThrow("Reposição já usada; desfaça o encaixe antes");
});

test("dia sem aula na turma de destino recusa o encaixe", async () => {
  await falta();
  const { id } = await credito();
  await adicionarDiaSemAula(db, { data: "2026-12-10", turmaId: turma2Id, motivo: "Reforma" });
  await expect(encaixarReposicao(db, { reposicaoId: id, horarioId: qui.id, data: "2026-12-10" })).rejects.toThrow(
    "Não há aula nesta data",
  );
});

test("créditos vencidos não aparecem em aberto", async () => {
  await falta();
  expect(await creditosEmAberto(db)).toHaveLength(1);
  expect(await creditosEmAberto(db, { data: "2027-01-06" })).toHaveLength(1);
  expect(await creditosEmAberto(db, { data: "2027-01-07" })).toHaveLength(0);
  expect(await db.select().from(reposicoes).where(eq(reposicoes.clienteId, a1.id))).toHaveLength(1);
});
