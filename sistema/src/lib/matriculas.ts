import { and, asc, count, eq, gte, isNull, lte, or } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { aulas, clientes, listaEspera, matriculas, presencas, turmaHorarios, turmas, usuarios } from "@/db/schema";
import { dataISO } from "./datas";

export const FORMAS = ["mensalidade", "gympass", "totalpass"] as const;
export type FormaPagamento = (typeof FORMAS)[number];
export const ROTULO_FORMA: Record<FormaPagamento, string> = {
  mensalidade: "Mensalidade",
  gympass: "Gympass",
  totalpass: "TotalPass",
};

export type Matricula = typeof matriculas.$inferSelect;

/** Matrícula ativa na data: começou e ainda não terminou. */
export const ativaEm = (data: string) =>
  and(lte(matriculas.inicio, data), naoEncerradaEm(data));

/** Matrícula ainda não terminada na data (inclui as que começam depois): é o que ocupa vaga na turma. */
export const naoEncerradaEm = (data: string) => or(isNull(matriculas.fim), gte(matriculas.fim, data));

const forma = z.enum(FORMAS, { error: "Forma de pagamento inválida" });

const matriculaSchema = z.object({
  clienteId: z.string({ error: "Cliente não encontrado" }).pipe(z.uuid("Cliente não encontrado")),
  turmaId: z.string({ error: "Turma não encontrada" }).pipe(z.uuid("Turma não encontrada")),
  inicio: dataISO("Data de início inválida"),
  formaPagamento: forma,
});

function validar<T>(schema: z.ZodType<T>, dados: unknown): T {
  const r = schema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues[0].message);
  return r.data;
}

export async function matricular(db: Db, dados: unknown): Promise<Matricula> {
  const d = validar(matriculaSchema, dados);
  return db.transaction(async (tx) => {
    const [c] = await tx.select({ ativo: clientes.ativo }).from(clientes).where(eq(clientes.id, d.clienteId));
    if (!c) throw new Error("Cliente não encontrado");
    if (!c.ativo) throw new Error("Cliente inativo");
    // Trava a turma: matrículas concorrentes na mesma turma se serializam aqui.
    const [t] = await tx.select().from(turmas).where(eq(turmas.id, d.turmaId)).for("update");
    if (!t) throw new Error("Turma não encontrada");
    if (!t.ativa) throw new Error("Turma inativa");
    // Ainda não terminada antes do novo início (inclui as que começam no futuro).
    const abertas = and(eq(matriculas.turmaId, d.turmaId), naoEncerradaEm(d.inicio));
    const [dup] = await tx
      .select({ id: matriculas.id })
      .from(matriculas)
      .where(and(abertas, eq(matriculas.clienteId, d.clienteId)))
      .limit(1);
    if (dup) throw new Error("Aluna já matriculada nesta turma");
    const [{ n }] = await tx.select({ n: count() }).from(matriculas).where(abertas);
    if (n >= t.capacidade) throw new Error("Turma cheia");
    const [m] = await tx.insert(matriculas).values(d).returning();
    await tx
      .update(listaEspera)
      .set({ saiuEm: new Date(), motivoSaida: "matriculada" })
      .where(and(eq(listaEspera.clienteId, d.clienteId), eq(listaEspera.turmaId, d.turmaId), isNull(listaEspera.saiuEm)));
    return m;
  });
}

export async function encerrarMatricula(db: Db, id: string, fim: string): Promise<void> {
  const f = validar(dataISO("Data de fim inválida"), fim);
  const [m] = await db.select().from(matriculas).where(eq(matriculas.id, id));
  if (!m) throw new Error("Matrícula não encontrada");
  if (f < m.inicio) throw new Error("Data de fim inválida");
  await db.update(matriculas).set({ fim: f }).where(eq(matriculas.id, id));
}

/**
 * Apaga a matrícula feita por engano (ex.: teste). Só vale enquanto não há presença registrada
 * da aluna nesta turma desde o início; depois disso o histórico conta e o caminho é encerrar.
 */
export async function removerMatricula(db: Db, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [m] = await tx.select().from(matriculas).where(eq(matriculas.id, id)).for("update");
    if (!m) throw new Error("Matrícula não encontrada");
    const [p] = await tx
      .select({ id: presencas.id })
      .from(presencas)
      .innerJoin(aulas, eq(aulas.id, presencas.aulaId))
      .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
      .where(and(eq(presencas.clienteId, m.clienteId), eq(turmaHorarios.turmaId, m.turmaId), gte(aulas.data, m.inicio)))
      .limit(1);
    if (p) throw new Error("Matrícula já tem presença registrada; use Encerrar");
    await tx.delete(matriculas).where(eq(matriculas.id, id));
  });
}

export async function alterarFormaPagamento(db: Db, id: string, novaForma: unknown): Promise<void> {
  const f = validar(forma, novaForma);
  const r = await db.update(matriculas).set({ formaPagamento: f }).where(eq(matriculas.id, id)).returning({ id: matriculas.id });
  if (!r.length) throw new Error("Matrícula não encontrada");
}

export type HorarioDaAluna = {
  turmaNome: string;
  professoraNome: string;
  diaSemana: number;
  inicio: string;
  fim: string;
  formaPagamento: FormaPagamento;
};

export async function horariosDaAluna(db: Db, clienteId: string, data: string): Promise<HorarioDaAluna[]> {
  const r = await db
    .select({
      turmaNome: turmas.nome,
      professoraNome: usuarios.nome,
      diaSemana: turmaHorarios.diaSemana,
      inicio: turmaHorarios.inicio,
      fim: turmaHorarios.fim,
      formaPagamento: matriculas.formaPagamento,
    })
    .from(matriculas)
    .innerJoin(turmas, eq(turmas.id, matriculas.turmaId))
    .innerJoin(usuarios, eq(usuarios.id, turmas.professoraId))
    .innerJoin(turmaHorarios, eq(turmaHorarios.turmaId, turmas.id))
    .where(and(eq(matriculas.clienteId, clienteId), eq(turmas.ativa, true), ativaEm(data)))
    .orderBy(asc(turmaHorarios.diaSemana), asc(turmaHorarios.inicio));
  return r as HorarioDaAluna[];
}

export async function matriculasDaTurma(
  db: Db,
  turmaId: string,
  data: string,
): Promise<{ id: string; clienteId: string; nome: string; formaPagamento: FormaPagamento; inicio: string }[]> {
  const r = await db
    .select({ id: matriculas.id, clienteId: matriculas.clienteId, nome: clientes.nome, formaPagamento: matriculas.formaPagamento, inicio: matriculas.inicio })
    .from(matriculas)
    .innerJoin(clientes, eq(clientes.id, matriculas.clienteId))
    .where(and(eq(matriculas.turmaId, turmaId), ativaEm(data)))
    .orderBy(asc(clientes.nome));
  return r as { id: string; clienteId: string; nome: string; formaPagamento: FormaPagamento; inicio: string }[];
}

/** Matrículas não encerradas na data (inclui as que começam depois): a lista da página da turma. */
export async function matriculasVigentes(
  db: Db,
  turmaId: string,
  data: string,
): Promise<{ id: string; clienteId: string; nome: string; formaPagamento: FormaPagamento; inicio: string; fim: string | null }[]> {
  const r = await db
    .select({
      id: matriculas.id, clienteId: matriculas.clienteId, nome: clientes.nome,
      formaPagamento: matriculas.formaPagamento, inicio: matriculas.inicio, fim: matriculas.fim,
    })
    .from(matriculas)
    .innerJoin(clientes, eq(clientes.id, matriculas.clienteId))
    .where(and(eq(matriculas.turmaId, turmaId), naoEncerradaEm(data)))
    .orderBy(asc(clientes.nome));
  return r as { id: string; clienteId: string; nome: string; formaPagamento: FormaPagamento; inicio: string; fim: string | null }[];
}
