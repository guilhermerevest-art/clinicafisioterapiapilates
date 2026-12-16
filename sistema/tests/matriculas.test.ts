import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { aulas, presencas, turmas } from "@/db/schema";
import { criarCliente, definirClienteAtivo } from "@/lib/clientes";
import {
  alterarFormaPagamento, encerrarMatricula, horariosDaAluna, matricular, matriculasDaTurma, matriculasVigentes, removerMatricula,
} from "@/lib/matriculas";
import { adicionarHorario, criarTurma, definirTurmaAtiva } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let profId: string;

beforeEach(async () => {
  db = await criarDbTeste();
  profId = (await criarUsuario(db, { nome: "Paula", email: "paula@x.com", senha: "12345678", papeis: ["professora"] })).id;
}, 60000);

const cliente = (nome: string) =>
  criarCliente(db, { nome, telefone: "(34) 98423-5356", aceitaWhatsapp: true, consentimento: true });
const turma = (capacidade: number) => criarTurma(db, { nome: "T", professoraId: profId, capacidade });
const dados = (clienteId: string, turmaId: string, extra = {}) => ({ clienteId, turmaId, inicio: "2027-01-10", formaPagamento: "mensalidade", ...extra });
const msg = (p: Promise<unknown>) => p.then(() => "ok", (e: Error) => e.message);

test("matricula até a capacidade e recusa a próxima", async () => {
  const t = await turma(2);
  const [a, b, c] = [await cliente("Aluna A"), await cliente("Aluna B"), await cliente("Aluna C")];
  await matricular(db, dados(a.id, t.id));
  await matricular(db, dados(b.id, t.id));
  expect(await msg(matricular(db, dados(c.id, t.id)))).toBe("Turma cheia");
});

test("concorrência: duas matrículas na última vaga, só uma entra", async () => {
  const t = await turma(1);
  const [c1, c2] = [await cliente("Aluna A"), await cliente("Aluna B")];
  const r = await Promise.allSettled([matricular(db, dados(c1.id, t.id)), matricular(db, dados(c2.id, t.id))]);
  expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect((r.find((x) => x.status === "rejected") as PromiseRejectedResult).reason.message).toBe("Turma cheia");
});

test("encerrada libera a vaga a partir do dia seguinte ao fim", async () => {
  const t = await turma(1);
  const [a, b, c] = [await cliente("Aluna A"), await cliente("Aluna B"), await cliente("Aluna C")];
  const m = await matricular(db, dados(a.id, t.id));
  await encerrarMatricula(db, m.id, "2027-01-31");
  expect(await msg(matricular(db, dados(b.id, t.id, { inicio: "2027-01-15" })))).toBe("Turma cheia");
  expect(await msg(matricular(db, dados(c.id, t.id, { inicio: "2027-02-01" })))).toBe("ok");
});

test("mesma aluna duas vezes na mesma turma recusa; em outra turma pode", async () => {
  const [t1, t2] = [await turma(5), await turma(5)];
  const a = await cliente("Aluna A");
  await matricular(db, dados(a.id, t1.id));
  expect(await msg(matricular(db, dados(a.id, t1.id, { inicio: "2027-03-01" })))).toBe("Aluna já matriculada nesta turma");
  expect(await msg(matricular(db, dados(a.id, t2.id)))).toBe("ok");
});

test("pode rematricular depois que a anterior terminou", async () => {
  const t = await turma(5);
  const a = await cliente("Aluna A");
  const m = await matricular(db, dados(a.id, t.id));
  await encerrarMatricula(db, m.id, "2027-01-31");
  expect(await msg(matricular(db, dados(a.id, t.id, { inicio: "2027-02-01" })))).toBe("ok");
});

test("validações de cliente, turma, forma e datas", async () => {
  const t = await turma(5);
  const a = await cliente("Aluna A");
  const semId = "00000000-0000-4000-8000-000000000000";
  expect(await msg(matricular(db, dados(semId, t.id)))).toBe("Cliente não encontrado");
  expect(await msg(matricular(db, dados(a.id, semId)))).toBe("Turma não encontrada");
  expect(await msg(matricular(db, dados(a.id, t.id, { formaPagamento: "pix" })))).toBe("Forma de pagamento inválida");
  expect(await msg(matricular(db, dados(a.id, t.id, { inicio: "2027-02-30" })))).toBe("Data de início inválida");
  await definirTurmaAtiva(db, t.id, false);
  expect(await msg(matricular(db, dados(a.id, t.id)))).toBe("Turma inativa");
  await adicionarHorario(db, t.id, { diaSemana: 1, inicio: "07:00", fim: "08:00" }); // reativar exige horário
  await definirTurmaAtiva(db, t.id, true);
  await definirClienteAtivo(db, a.id, false);
  expect(await msg(matricular(db, dados(a.id, t.id)))).toBe("Cliente inativo");
  await definirClienteAtivo(db, a.id, true);
  const m = await matricular(db, dados(a.id, t.id));
  expect(await msg(encerrarMatricula(db, m.id, "2027-01-09"))).toBe("Data de fim inválida");
  expect(await msg(encerrarMatricula(db, m.id, "xx"))).toBe("Data de fim inválida");
  expect(await msg(encerrarMatricula(db, semId, "2027-02-01"))).toBe("Matrícula não encontrada");
  expect(await msg(alterarFormaPagamento(db, m.id, "pix"))).toBe("Forma de pagamento inválida");
  expect(await msg(alterarFormaPagamento(db, semId, "gympass"))).toBe("Matrícula não encontrada");
});

test("matriculasDaTurma lista só as ativas na data com a forma", async () => {
  const t = await turma(5);
  const [b, a, c] = [await cliente("Bia"), await cliente("Ana"), await cliente("Cris")];
  await matricular(db, dados(b.id, t.id));
  const ma = await matricular(db, dados(a.id, t.id, { formaPagamento: "gympass" }));
  await matricular(db, dados(c.id, t.id, { inicio: "2027-06-01" }));
  await alterarFormaPagamento(db, ma.id, "totalpass");
  const l = await matriculasDaTurma(db, t.id, "2027-02-01");
  expect(l.map((x) => [x.nome, x.formaPagamento])).toEqual([["Ana", "totalpass"], ["Bia", "mensalidade"]]);
  await encerrarMatricula(db, ma.id, "2027-01-31");
  expect((await matriculasDaTurma(db, t.id, "2027-02-01")).map((x) => x.nome)).toEqual(["Bia"]);
});

test("matriculasVigentes inclui as que começam depois e exclui as encerradas", async () => {
  const t = await turma(5);
  const [b, a, c] = [await cliente("Bia"), await cliente("Ana"), await cliente("Cris")];
  await matricular(db, dados(b.id, t.id));
  const ma = await matricular(db, dados(a.id, t.id));
  await matricular(db, dados(c.id, t.id, { inicio: "2027-06-01" }));
  await encerrarMatricula(db, ma.id, "2027-01-31");
  const l = await matriculasVigentes(db, t.id, "2027-02-01");
  expect(l.map((x) => [x.nome, x.inicio])).toEqual([["Bia", "2027-01-10"], ["Cris", "2027-06-01"]]);
});

test("horariosDaAluna ignora turma inativa", async () => {
  const t = await turma(5);
  await adicionarHorario(db, t.id, { diaSemana: 1, inicio: "07:00", fim: "08:00" });
  const a = await cliente("Ana");
  await matricular(db, dados(a.id, t.id));
  expect(await horariosDaAluna(db, a.id, "2027-02-01")).toHaveLength(1);
  await db.update(turmas).set({ ativa: false }).where(eq(turmas.id, t.id)); // estado legado: inativa com matrícula
  expect(await horariosDaAluna(db, a.id, "2027-02-01")).toHaveLength(0);
});

test("horariosDaAluna: matrículas ativas na data, por dia e início", async () => {
  const [t1, t4, t2] = [await turma(5), await turma(5), await turma(5)];
  const h = (t: string, diaSemana: number, inicio: string, fim: string) => adicionarHorario(db, t, { diaSemana, inicio, fim });
  await h(t1.id, 3, "07:00", "08:00");
  await h(t1.id, 1, "07:00", "08:00");
  await h(t4.id, 5, "09:00", "10:00");
  await h(t2.id, 2, "18:00", "19:00");
  const a = await cliente("Ana");
  await matricular(db, dados(a.id, t1.id));
  await matricular(db, dados(a.id, t4.id, { formaPagamento: "gympass" }));
  const m2 = await matricular(db, dados(a.id, t2.id));
  await encerrarMatricula(db, m2.id, "2027-01-31");
  const l = await horariosDaAluna(db, a.id, "2027-02-01");
  expect(l.map((x) => [x.diaSemana, x.inicio, x.professoraNome, x.formaPagamento])).toEqual([
    [1, "07:00", "Paula", "mensalidade"],
    [3, "07:00", "Paula", "mensalidade"],
    [5, "09:00", "Paula", "gympass"],
  ]);
});

test("remover matrícula por engano apaga e libera a vaga", async () => {
  const t = await turma(1);
  const [a, b] = [await cliente("Aluna A"), await cliente("Aluna B")];
  const m = await matricular(db, dados(a.id, t.id));
  await removerMatricula(db, m.id);
  expect(await matriculasVigentes(db, t.id, "2027-01-10")).toEqual([]);
  expect(await msg(matricular(db, dados(b.id, t.id)))).toBe("ok");
  expect(await msg(removerMatricula(db, m.id))).toBe("Matrícula não encontrada");
});

test("não remove matrícula com presença registrada", async () => {
  const t = await turma(3);
  const h = await adicionarHorario(db, t.id, { diaSemana: 1, inicio: "07:00", fim: "08:00" });
  const a = await cliente("Aluna A");
  const m = await matricular(db, dados(a.id, t.id));
  const [aula] = await db.insert(aulas).values({ horarioId: h.id, data: "2027-01-11" }).returning();
  await db.insert(presencas).values({ aulaId: aula.id, clienteId: a.id, status: "presente", registradoPor: profId });
  expect(await msg(removerMatricula(db, m.id))).toBe("Matrícula já tem presença registrada; use Encerrar");
});

test("lista da turma mostra o fim marcado", async () => {
  const t = await turma(3);
  const a = await cliente("Aluna A");
  const m = await matricular(db, dados(a.id, t.id));
  await encerrarMatricula(db, m.id, "2027-01-20");
  expect((await matriculasVigentes(db, t.id, "2027-01-20"))[0].fim).toBe("2027-01-20");
  expect(await matriculasVigentes(db, t.id, "2027-01-21")).toEqual([]);
});
