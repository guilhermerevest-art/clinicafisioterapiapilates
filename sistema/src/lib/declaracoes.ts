import { and, desc, eq, gte } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { atendimentos, aulas, clientes, presencas, turmaHorarios, turmas, usuarios } from "@/db/schema";
import { hojeISO, somarDias } from "./datas";

/**
 * Declaração de comparecimento (para trabalho, escola etc.): só diz que a pessoa esteve na clínica, quando e com
 * quem. Não leva diagnóstico nem CID (sigilo, COFFITO). Vale para atendimento de fisio realizado e aula de
 * Pilates com presença.
 */
export type Comparecimento = {
  /** "a-<id do atendimento>" ou "p-<id da presença>" */
  chave: string;
  data: string;
  inicio: string;
  fim: string;
  servico: "fisio" | "pilates";
  profissionalNome: string;
  profissionalCrefito: string | null;
};

export async function comparecimentos(db: Db, clienteId: string, hoje = hojeISO(), dias = 180): Promise<Comparecimento[]> {
  if (!z.uuid().safeParse(clienteId).success) return [];
  const desde = somarDias(hoje, -dias);
  const [fisio, pilates] = await Promise.all([
    db
      .select({ id: atendimentos.id, data: atendimentos.data, inicio: atendimentos.inicio, fim: atendimentos.fim, nome: usuarios.nome, crefito: usuarios.crefito })
      .from(atendimentos)
      .innerJoin(usuarios, eq(usuarios.id, atendimentos.profissionalId))
      .where(and(eq(atendimentos.clienteId, clienteId), eq(atendimentos.status, "realizado"), gte(atendimentos.data, desde)))
      .orderBy(desc(atendimentos.data)),
    db
      .select({ id: presencas.id, data: aulas.data, inicio: turmaHorarios.inicio, fim: turmaHorarios.fim, nome: usuarios.nome, crefito: usuarios.crefito })
      .from(presencas)
      .innerJoin(aulas, eq(aulas.id, presencas.aulaId))
      .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
      .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
      .innerJoin(usuarios, eq(usuarios.id, turmas.professoraId))
      .where(and(eq(presencas.clienteId, clienteId), eq(presencas.status, "presente"), gte(aulas.data, desde)))
      .orderBy(desc(aulas.data)),
  ]);
  const lista: Comparecimento[] = [
    ...fisio.map((r) => ({ chave: `a-${r.id}`, data: r.data, inicio: r.inicio.slice(0, 5), fim: r.fim.slice(0, 5), servico: "fisio" as const, profissionalNome: r.nome, profissionalCrefito: r.crefito })),
    ...pilates.map((r) => ({ chave: `p-${r.id}`, data: r.data, inicio: r.inicio.slice(0, 5), fim: r.fim.slice(0, 5), servico: "pilates" as const, profissionalNome: r.nome, profissionalCrefito: r.crefito })),
  ];
  return lista.sort((a, b) => (a.data === b.data ? b.inicio.localeCompare(a.inicio) : b.data.localeCompare(a.data)));
}

export async function dadosDeclaracao(db: Db, clienteId: string, chave: string, hoje = hojeISO()) {
  const [c] = await db.select({ nome: clientes.nome, cpf: clientes.cpf, anonimizado: clientes.anonimizadoEm }).from(clientes).where(eq(clientes.id, clienteId));
  if (!c || c.anonimizado) return null;
  // Busca na janela longa: declaração pode ser pedida bem depois.
  const item = (await comparecimentos(db, clienteId, hoje, 730)).find((x) => x.chave === chave);
  return item ? { cliente: { nome: c.nome, cpf: c.cpf }, item } : null;
}
