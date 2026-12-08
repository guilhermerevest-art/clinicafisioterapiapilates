import { and, asc, eq, gte, isNull, or } from "drizzle-orm";
import type { Db } from "@/db";
import { clientes, listaEspera, matriculas, turmas } from "@/db/schema";
import { hojeISO } from "./datas";
import { violacaoUnica } from "./erros-db";

export async function entrarNaEspera(db: Db, clienteId: string, turmaId: string): Promise<void> {
  const [c] = await db.select({ ativo: clientes.ativo }).from(clientes).where(eq(clientes.id, clienteId));
  if (!c) throw new Error("Cliente não encontrado");
  if (!c.ativo) throw new Error("Cliente inativo");
  const [t] = await db.select({ id: turmas.id }).from(turmas).where(eq(turmas.id, turmaId));
  if (!t) throw new Error("Turma não encontrada");
  const [m] = await db
    .select({ id: matriculas.id })
    .from(matriculas)
    .where(
      and(
        eq(matriculas.clienteId, clienteId),
        eq(matriculas.turmaId, turmaId),
        or(isNull(matriculas.fim), gte(matriculas.fim, hojeISO())),
      ),
    )
    .limit(1);
  if (m) throw new Error("Aluna já matriculada nesta turma");
  try {
    await db.insert(listaEspera).values({ clienteId, turmaId });
  } catch (e) {
    if (violacaoUnica(e)) throw new Error("Aluna já está na lista de espera");
    throw e;
  }
}

export async function sairDaEspera(db: Db, id: string, motivo: "matriculada" | "desistiu"): Promise<void> {
  const r = await db
    .update(listaEspera)
    .set({ saiuEm: new Date(), motivoSaida: motivo })
    .where(and(eq(listaEspera.id, id), isNull(listaEspera.saiuEm)))
    .returning({ id: listaEspera.id });
  if (!r.length) throw new Error("Registro da lista de espera não encontrado");
}

export async function filaDaTurma(
  db: Db,
  turmaId: string,
): Promise<{ id: string; clienteId: string; nome: string; desde: Date; posicao: number }[]> {
  const r = await db
    .select({ id: listaEspera.id, clienteId: listaEspera.clienteId, nome: clientes.nome, desde: listaEspera.criadoEm })
    .from(listaEspera)
    .innerJoin(clientes, eq(clientes.id, listaEspera.clienteId))
    .where(and(eq(listaEspera.turmaId, turmaId), isNull(listaEspera.saiuEm)))
    .orderBy(asc(listaEspera.criadoEm), asc(listaEspera.id));
  return r.map((x, i) => ({ ...x, posicao: i + 1 }));
}
