import { and, asc, count, eq, gt, gte, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { aulas, matriculas, reposicoes, turmaHorarios, turmas, usuarios } from "@/db/schema";
import { hojeISO } from "./datas";
import { naoEncerradaEm } from "./matriculas";
import { pode, type Papel } from "./permissoes";

export type Turma = typeof turmas.$inferSelect;
export type Horario = typeof turmaHorarios.$inferSelect;
export type TurmaDetalhe = Turma & { professoraNome: string; horarios: Horario[]; matriculadas: number };

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const ehProfessora = sql`${usuarios.papeis} @> ARRAY['professora']::text[]`;

const turmaSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome da turma"),
  professoraId: z.string({ error: "Professora inválida" }).pipe(z.uuid("Professora inválida")),
  capacidade: z.coerce
    .number({ error: "Capacidade inválida" })
    .int("Capacidade inválida")
    .min(1, "Capacidade inválida")
    .max(50, "Capacidade inválida"),
});

const hhmm = z.string({ error: "Horário inválido" }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido");
const horarioSchema = z
  .object({
    diaSemana: z.coerce.number({ error: "Dia da semana inválido" }).int("Dia da semana inválido").min(1, "Dia da semana inválido").max(6, "Dia da semana inválido"),
    inicio: hhmm,
    fim: hhmm,
  })
  .refine((h) => h.fim > h.inicio, "Horário inválido");

function validar<T>(schema: z.ZodType<T>, dados: unknown): T {
  const r = schema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues[0].message);
  return r.data;
}

async function exigirProfessora(tx: Tx | Db, id: string) {
  const [p] = await tx.select({ id: usuarios.id }).from(usuarios).where(and(eq(usuarios.id, id), eq(usuarios.ativo, true), ehProfessora));
  if (!p) throw new Error("Professora inválida");
}

/** Serializa checagens de conflito por professora (ids ordenados: sem deadlock). */
async function travarProfessoras(tx: Tx, ids: string[]) {
  for (const id of [...new Set(ids)].sort()) {
    await tx.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.id, id)).for("update");
  }
}

/** Há horário de outra turma ATIVA da professora que se sobrepõe a algum dos intervalos dados? */
async function conflita(tx: Tx, professoraId: string, turmaId: string, hs: { diaSemana: number; inicio: string; fim: string }[]) {
  for (const h of hs) {
    const [x] = await tx
      .select({ id: turmaHorarios.id })
      .from(turmaHorarios)
      .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
      .where(
        and(
          eq(turmas.professoraId, professoraId),
          eq(turmas.ativa, true),
          ne(turmas.id, turmaId),
          eq(turmaHorarios.diaSemana, h.diaSemana),
          lt(turmaHorarios.inicio, h.fim),
          gt(turmaHorarios.fim, h.inicio),
        ),
      )
      .limit(1);
    if (x) throw new Error("Professora já tem turma nesse horário");
  }
}

export async function listarProfessoras(db: Db): Promise<{ id: string; nome: string }[]> {
  return db
    .select({ id: usuarios.id, nome: usuarios.nome })
    .from(usuarios)
    .where(and(eq(usuarios.ativo, true), ehProfessora))
    .orderBy(asc(usuarios.nome));
}

export async function criarTurma(db: Db, dados: unknown): Promise<Turma> {
  const d = validar(turmaSchema, dados);
  await exigirProfessora(db, d.professoraId);
  const [t] = await db.insert(turmas).values(d).returning();
  return t;
}

export async function editarTurma(db: Db, id: string, dados: unknown): Promise<Turma> {
  const d = validar(turmaSchema, dados);
  return db.transaction(async (tx) => {
    const [atual] = await tx.select().from(turmas).where(eq(turmas.id, id)).for("update");
    if (!atual) throw new Error("Turma não encontrada");
    const trocou = d.professoraId !== atual.professoraId;
    if (trocou) await exigirProfessora(tx, d.professoraId);
    if (atual.ativa && trocou) {
      await travarProfessoras(tx, [atual.professoraId, d.professoraId]);
      const hs = await tx.select().from(turmaHorarios).where(eq(turmaHorarios.turmaId, id));
      await conflita(tx, d.professoraId, id, hs);
    }
    const [{ n }] = await tx
      .select({ n: count() })
      .from(matriculas)
      .where(and(eq(matriculas.turmaId, id), naoEncerradaEm(hojeISO())));
    if (d.capacidade < n) throw new Error("Capacidade menor que o número de alunas matriculadas");
    const [t] = await tx.update(turmas).set(d).where(eq(turmas.id, id)).returning();
    return t;
  });
}

export async function definirTurmaAtiva(db: Db, id: string, ativa: boolean): Promise<void> {
  await db.transaction(async (tx) => {
    const [t] = await tx.select().from(turmas).where(eq(turmas.id, id)).for("update");
    if (!t) throw new Error("Turma não encontrada");
    if (ativa && !t.ativa) {
      await travarProfessoras(tx, [t.professoraId]);
      const hs = await tx.select().from(turmaHorarios).where(eq(turmaHorarios.turmaId, id));
      await conflita(tx, t.professoraId, id, hs);
    }
    if (!ativa && t.ativa) {
      const hoje = hojeISO();
      const [m] = await tx
        .select({ id: matriculas.id })
        .from(matriculas)
        .where(and(eq(matriculas.turmaId, id), naoEncerradaEm(hoje)))
        .limit(1);
      const [r] = await tx
        .select({ id: reposicoes.id })
        .from(reposicoes)
        .innerJoin(aulas, eq(aulas.id, reposicoes.aulaId))
        .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
        .where(and(eq(turmaHorarios.turmaId, id), gte(aulas.data, hoje)))
        .limit(1);
      if (m || r) throw new Error("Encerre as matrículas e desfaça os encaixes antes");
    }
    await tx.update(turmas).set({ ativa }).where(eq(turmas.id, id));
  });
}

export async function adicionarHorario(db: Db, turmaId: string, dados: unknown): Promise<Horario> {
  const d = validar(horarioSchema, dados);
  return db.transaction(async (tx) => {
    const [t] = await tx.select().from(turmas).where(eq(turmas.id, turmaId)).for("update");
    if (!t) throw new Error("Turma não encontrada");
    if (t.ativa) {
      await travarProfessoras(tx, [t.professoraId]);
      await conflita(tx, t.professoraId, turmaId, [d]);
    }
    const [h] = await tx.insert(turmaHorarios).values({ ...d, turmaId }).returning();
    return h;
  });
}

export async function removerHorario(db: Db, horarioId: string): Promise<void> {
  const [h] = await db.select({ id: turmaHorarios.id }).from(turmaHorarios).where(eq(turmaHorarios.id, horarioId));
  if (!h) throw new Error("Horário não encontrado");
  const [a] = await db.select({ id: aulas.id }).from(aulas).where(eq(aulas.horarioId, horarioId)).limit(1);
  if (a) throw new Error("Horário já tem aulas registradas");
  await db.delete(turmaHorarios).where(eq(turmaHorarios.id, horarioId));
}

async function detalhar(db: Db, ts: { turma: Turma; professoraNome: string }[]): Promise<TurmaDetalhe[]> {
  if (!ts.length) return [];
  const hoje = hojeISO();
  const hs = await db.select().from(turmaHorarios).orderBy(asc(turmaHorarios.diaSemana), asc(turmaHorarios.inicio));
  const cs = await db
    .select({ turmaId: matriculas.turmaId, n: count() })
    .from(matriculas)
    .where(naoEncerradaEm(hoje))
    .groupBy(matriculas.turmaId);
  return ts.map(({ turma, professoraNome }) => ({
    ...turma,
    professoraNome,
    horarios: hs.filter((h) => h.turmaId === turma.id),
    matriculadas: cs.find((c) => c.turmaId === turma.id)?.n ?? 0,
  }));
}

const turmasComProfessora = (db: Db) =>
  db
    .select({ turma: turmas, professoraNome: usuarios.nome })
    .from(turmas)
    .innerJoin(usuarios, eq(usuarios.id, turmas.professoraId));

export async function buscarTurma(db: Db, id: string): Promise<TurmaDetalhe | null> {
  const r = await turmasComProfessora(db).where(eq(turmas.id, id));
  return (await detalhar(db, r))[0] ?? null;
}

export async function listarTurmas(db: Db, opts: { professoraId?: string; incluirInativas?: boolean }): Promise<TurmaDetalhe[]> {
  const r = await turmasComProfessora(db)
    .where(
      and(
        opts.professoraId ? eq(turmas.professoraId, opts.professoraId) : undefined,
        opts.incluirInativas ? undefined : eq(turmas.ativa, true),
      ),
    )
    .orderBy(asc(turmas.nome));
  return detalhar(db, r);
}

export async function buscarHorario(db: Db, horarioId: string): Promise<(Horario & { turma: Turma }) | null> {
  const [r] = await db
    .select({ h: turmaHorarios, turma: turmas })
    .from(turmaHorarios)
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(eq(turmaHorarios.id, horarioId));
  return r ? { ...r.h, turma: r.turma } : null;
}

export function podeAcessarTurma(u: { id: string; papeis: Papel[] }, t: { professoraId: string }): boolean {
  return pode(u.papeis, "turmas:gerenciar") || t.professoraId === u.id;
}
