import { and, asc, eq, gte, isNull, lte, or } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { diasSemAula, turmas } from "@/db/schema";
import { dataISO, somarDias } from "./datas";
import { violacaoUnica } from "./erros-db";
import type { Tx } from "./travas";

type Feriado = { data: string; motivo: string };

const dois = (n: number) => String(n).padStart(2, "0");

// Páscoa pelo algoritmo gregoriano anônimo (Meeus/Jones/Butcher).
function pascoa(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${dois(mes)}-${dois(dia)}`;
}

export function feriadosNacionais(ano: number): Feriado[] {
  const p = pascoa(ano);
  const fixo = (md: string, motivo: string) => ({ data: `${ano}-${md}`, motivo });
  const movel = (n: number, motivo: string) => ({ data: somarDias(p, n), motivo });
  return [
    fixo("01-01", "Confraternização Universal"),
    movel(-48, "Carnaval"),
    movel(-47, "Carnaval"),
    movel(-2, "Sexta-feira Santa"),
    fixo("04-21", "Tiradentes"),
    fixo("05-01", "Dia do Trabalho"),
    movel(60, "Corpus Christi"),
    fixo("09-07", "Independência"),
    fixo("10-12", "Nossa Senhora Aparecida"),
    fixo("11-02", "Finados"),
    fixo("11-15", "Proclamação da República"),
    fixo("11-20", "Dia da Consciência Negra"),
    fixo("12-25", "Natal"),
  ].sort((x, y) => x.data.localeCompare(y.data));
}

const schema = z.object({
  data: dataISO("Data inválida"),
  turmaId: z.uuid("Turma não encontrada").optional(),
  motivo: z.string({ error: "Informe o motivo" }).trim().min(1, "Informe o motivo"),
});

export async function adicionarDiaSemAula(db: Db, dados: unknown): Promise<void> {
  // Campos de formulário vazios ("") valem como ausentes.
  const bruto = Object.fromEntries(Object.entries((dados ?? {}) as Record<string, unknown>).filter(([, v]) => v !== ""));
  const r = schema.safeParse(bruto);
  if (!r.success) throw new Error(r.error.issues[0].message);
  const { data, turmaId, motivo } = r.data;
  if (turmaId && !(await db.select({ id: turmas.id }).from(turmas).where(eq(turmas.id, turmaId))).length) {
    throw new Error("Turma não encontrada");
  }
  try {
    await db.insert(diasSemAula).values({ data, turmaId: turmaId ?? null, motivo });
  } catch (e) {
    if (violacaoUnica(e)) throw new Error("Dia já bloqueado");
    throw e;
  }
}

export async function removerDiaSemAula(db: Db, id: string): Promise<void> {
  await db.delete(diasSemAula).where(eq(diasSemAula.id, id));
}

/** Insere os feriados do ano que ainda não estão bloqueados para a clínica toda; devolve quantos entraram. */
export async function carregarFeriadosNacionais(db: Db, ano: number): Promise<number> {
  const novos = await db
    .insert(diasSemAula)
    .values(feriadosNacionais(ano).map((f) => ({ ...f, turmaId: null })))
    .onConflictDoNothing()
    .returning({ id: diasSemAula.id });
  return novos.length;
}

export async function listarDiasSemAula(db: Db, de: string, ate: string) {
  return db
    .select({ id: diasSemAula.id, data: diasSemAula.data, turmaNome: turmas.nome, motivo: diasSemAula.motivo })
    .from(diasSemAula)
    .leftJoin(turmas, eq(turmas.id, diasSemAula.turmaId))
    .where(and(gte(diasSemAula.data, de), lte(diasSemAula.data, ate)))
    .orderBy(asc(diasSemAula.data), asc(turmas.nome));
}

/** Motivo se a turma não tem aula na data (bloqueio geral ou da turma), senão null. */
export async function semAula(db: Db | Tx, turmaId: string, data: string): Promise<string | null> {
  const [r] = await db
    .select({ motivo: diasSemAula.motivo })
    .from(diasSemAula)
    .where(and(eq(diasSemAula.data, data), or(isNull(diasSemAula.turmaId), eq(diasSemAula.turmaId, turmaId))))
    .limit(1);
  return r?.motivo ?? null;
}
