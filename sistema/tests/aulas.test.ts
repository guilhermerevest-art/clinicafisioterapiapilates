import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Db } from "@/db";
import { reposicoes, turmas } from "@/db/schema";
import { alunasDaAula, gradeDaSemana, marcarPresenca, vagasNaData } from "@/lib/aulas";
import { criarCliente, definirFoto } from "@/lib/clientes";
import { definirValidadeReposicao } from "@/lib/configuracoes";
import { adicionarDiaSemAula } from "@/lib/feriados";
import { matricular } from "@/lib/matriculas";
import { adicionarHorario, criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let prof: { id: string };
let seg: { id: string };
let qua: { id: string };
let turmaId: string;
let a1: { id: string };
let a2: { id: string };
let a3: { id: string };
let deFora: { id: string };

const cliente = (nome: string) =>
  criarCliente(db, { nome, telefone: "(34) 98423-5356", aceitaWhatsapp: true, consentimento: true });
const p = () => ({ horarioId: seg.id, data: "2026-12-07", clienteId: a1.id, status: "presente", registradoPor: prof.id });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-09T15:00:00Z"));
  db = await criarDbTeste();
  prof = await criarUsuario(db, { nome: "Paula", email: "paula@x.com", senha: "12345678", papeis: ["professora"] });
  const t = await criarTurma(db, { nome: "Turma 1", professoraId: prof.id, capacidade: 4 });
  turmaId = t.id;
  seg = await adicionarHorario(db, t.id, { diaSemana: "1", inicio: "07:00", fim: "08:00" });
  qua = await adicionarHorario(db, t.id, { diaSemana: "3", inicio: "07:00", fim: "08:00" });
  a1 = await cliente("Ana");
  a2 = await cliente("Bia");
  a3 = await cliente("Carla");
  deFora = await cliente("Dani");
  for (const [c, forma] of [[a1, "mensalidade"], [a2, "gympass"], [a3, "totalpass"]] as const) {
    await matricular(db, { clienteId: c.id, turmaId: t.id, inicio: "2026-12-01", formaPagamento: forma });
  }
}, 60000);

afterEach(() => vi.useRealTimers());

const creditos = () => db.select().from(reposicoes);

test("vagas: 3/4 e falta justificada libera a vaga do dia", async () => {
  expect(await vagasNaData(db, seg.id, "2026-12-07")).toEqual({ capacidade: 4, ocupadas: 3, vagas: 1 });
  await marcarPresenca(db, { ...p(), status: "falta_justificada" });
  expect((await vagasNaData(db, seg.id, "2026-12-07")).vagas).toBe(2);
});

test("falta justificada cria crédito com validade de 30 dias; corrigir apaga", async () => {
  await marcarPresenca(db, { ...p(), status: "falta_justificada" });
  const [c] = await creditos();
  expect(c.validaAte).toBe("2027-01-06");
  expect(c.aulaId).toBeNull();
  await marcarPresenca(db, { ...p(), status: "presente" });
  expect(await creditos()).toHaveLength(0);
});

test("validade configurável", async () => {
  await definirValidadeReposicao(db, 10);
  await marcarPresenca(db, { ...p(), status: "falta_justificada" });
  expect((await creditos())[0].validaAte).toBe("2026-12-17");
  await expect(definirValidadeReposicao(db, 0)).rejects.toThrow("Validade inválida");
  await expect(definirValidadeReposicao(db, "")).rejects.toThrow("Validade inválida");
});

test("data errada, futura e aluna de fora", async () => {
  await expect(marcarPresenca(db, { ...p(), data: "2026-12-08" })).rejects.toThrow("Data não corresponde ao horário");
  await expect(marcarPresenca(db, { ...p(), data: "lixo" })).rejects.toThrow("Data não corresponde ao horário");
  await expect(marcarPresenca(db, { ...p(), status: "outro" })).rejects.toThrow("Status inválido");
  await expect(marcarPresenca(db, { ...p(), data: "2026-12-14", status: "presente" })).rejects.toThrow(
    "Não dá para marcar presença em aula futura",
  );
  await marcarPresenca(db, { ...p(), data: "2026-12-14", status: "falta_justificada" });
  await expect(marcarPresenca(db, { ...p(), clienteId: deFora.id })).rejects.toThrow("Aluna não está nesta aula");
});

test("remarcar o mesmo status é idempotente (um registro só)", async () => {
  await marcarPresenca(db, p());
  await marcarPresenca(db, p());
  await marcarPresenca(db, { ...p(), status: "falta_justificada" });
  await marcarPresenca(db, { ...p(), status: "falta_justificada" });
  expect(await creditos()).toHaveLength(1);
  const al = await alunasDaAula(db, seg.id, "2026-12-07");
  expect(al.filter((a) => a.clienteId === a1.id)).toHaveLength(1);
});

test("alunasDaAula traz forma de pagamento e status; sem aula criada não escreve", async () => {
  let al = await alunasDaAula(db, seg.id, "2026-12-07");
  expect(al.map((a) => [a.nome, a.formaPagamento, a.status])).toEqual([
    ["Ana", "mensalidade", null],
    ["Bia", "gympass", null],
    ["Carla", "totalpass", null],
  ]);
  await marcarPresenca(db, { ...p(), clienteId: a2.id, status: "falta" });
  al = await alunasDaAula(db, seg.id, "2026-12-07");
  expect(al.find((a) => a.clienteId === a2.id)?.status).toBe("falta");
});

test("alunasDaAula diz se tem foto, sem trazer os bytes", async () => {
  await definirFoto(db, a1.id, new Uint8Array([0xff, 0xd8, 0xff, 0xe0]));
  const al = await alunasDaAula(db, seg.id, "2026-12-07");
  const ana = al.find((a) => a.clienteId === a1.id)!;
  expect(ana.temFoto).toBe(true);
  expect(ana.fotoEm).toBeInstanceOf(Date);
  expect(ana).not.toHaveProperty("foto");
  expect(al.find((a) => a.clienteId === a2.id)!.temFoto).toBe(false);
});

test("reposição encaixada ocupa vaga e não gera nova reposição; crédito usado trava correção", async () => {
  await marcarPresenca(db, { ...p(), status: "falta_justificada" });
  await marcarPresenca(db, { ...p(), data: "2026-12-09", horarioId: qua.id, clienteId: a2.id, status: "presente" }); // cria aula de quarta
  const [{ id: aulaQuarta }] = await db.query.aulas.findMany({ where: (t, { eq }) => eq(t.horarioId, qua.id) });
  const [cred] = await creditos();
  // deFora ganha um encaixe na quarta (linha direta; a Task 5 é quem escreve isso)
  await db.insert(reposicoes).values({ clienteId: deFora.id, origemAulaId: cred.origemAulaId, validaAte: "2027-01-06", aulaId: aulaQuarta });
  const rep = (await alunasDaAula(db, qua.id, "2026-12-09")).find((a) => a.clienteId === deFora.id)!;
  expect(rep.tipo).toBe("reposicao");
  expect(rep.reposicaoId).not.toBeNull();
  expect((await vagasNaData(db, qua.id, "2026-12-09")).ocupadas).toBe(4);
  await expect(
    marcarPresenca(db, { ...p(), horarioId: qua.id, data: "2026-12-09", clienteId: deFora.id, status: "falta_justificada" }),
  ).rejects.toThrow("Reposição não gera nova reposição");
  await marcarPresenca(db, { ...p(), horarioId: qua.id, data: "2026-12-09", clienteId: deFora.id, status: "presente" });
  await db.update(reposicoes).set({ aulaId: aulaQuarta }).where(eq(reposicoes.id, cred.id)); // crédito de a1 usado
  await expect(marcarPresenca(db, { ...p(), status: "falta" })).rejects.toThrow("Reposição já usada; desfaça o encaixe antes");
});

test("dia sem aula: presença recusada e grade mostra o motivo; bloqueio de outra turma não afeta", async () => {
  const outra = await criarTurma(db, { nome: "Turma 2", professoraId: prof.id, capacidade: 2 });
  await adicionarDiaSemAula(db, { data: "2026-12-07", turmaId: outra.id, motivo: "Reforma" });
  await marcarPresenca(db, p());
  await adicionarDiaSemAula(db, { data: "2026-12-07", motivo: "Recesso" });
  await expect(marcarPresenca(db, { ...p(), status: "falta" })).rejects.toThrow("Não há aula nesta data");
  const g = await gradeDaSemana(db, "2026-12-07", {});
  expect(g.map((c) => [c.data, c.semAula])).toEqual([
    ["2026-12-07", "Recesso"],
    ["2026-12-09", null],
  ]);
});

test("gradeDaSemana: células com ocupação e cheia; filtra por professora; ignora turma inativa", async () => {
  const outra = await criarUsuario(db, { nome: "Olga", email: "olga@x.com", senha: "12345678", papeis: ["professora"] });
  const t2 = await criarTurma(db, { nome: "Turma 2", professoraId: outra.id, capacidade: 1 });
  await adicionarHorario(db, t2.id, { diaSemana: "1", inicio: "06:00", fim: "07:00" });
  await matricular(db, { clienteId: deFora.id, turmaId: t2.id, inicio: "2026-12-01", formaPagamento: "mensalidade" });

  const g = await gradeDaSemana(db, "2026-12-07", {});
  expect(g.map((c) => [c.turmaNome, c.data, c.inicio, c.ocupadas, c.cheia])).toEqual([
    ["Turma 2", "2026-12-07", "06:00", 1, true],
    ["Turma 1", "2026-12-07", "07:00", 3, false],
    ["Turma 1", "2026-12-09", "07:00", 3, false],
  ]);
  expect(await gradeDaSemana(db, "2026-12-07", { professoraId: prof.id })).toHaveLength(2);
  await db.update(turmas).set({ ativa: false }).where(eq(turmas.id, turmaId)); // tem matriculas: direto no banco
  expect((await gradeDaSemana(db, "2026-12-07", {})).map((c) => c.turmaNome)).toEqual(["Turma 2"]);
});
