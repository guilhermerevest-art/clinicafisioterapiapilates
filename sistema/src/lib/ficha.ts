import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { atendimentos, aulas, avaliacoesFuncionais, checkins, matriculas, presencas, reposicoes, turmaHorarios, turmas, usuarios } from "@/db/schema";
import { hojeISO, somarDias } from "./datas";

// Ficha do cliente (visão 360): o que ainda não tinha consulta pronta por cliente.
// Quem chama confere a permissão de cada aba.

const uuidOk = (id: string) => z.uuid().safeParse(id).success;

export type Frequencia = { presente: number; falta: number; justificada: number; taxa: number | null };

export type PilatesDoCliente = {
  matriculas: { id: string; turma: string; professora: string; inicio: string; fim: string | null; formaPagamento: string; vigente: boolean }[];
  freq30: Frequencia;
  freq90: Frequencia;
  ultimas: { data: string; inicio: string; turma: string; status: string }[];
  reposicoesAbertas: { validaAte: string }[];
  checkins30: number;
};

function frequencia(linhas: { status: string; n: number }[]): Frequencia {
  const de = (s: string) => linhas.find((l) => l.status === s)?.n ?? 0;
  const presente = de("presente");
  const falta = de("falta");
  const justificada = de("falta_justificada");
  const total = presente + falta + justificada;
  return { presente, falta, justificada, taxa: total ? Math.round((presente / total) * 100) : null };
}

export async function pilatesDoCliente(db: Db, clienteId: string, hoje = hojeISO()): Promise<PilatesDoCliente> {
  const vazio = { presente: 0, falta: 0, justificada: 0, taxa: null };
  if (!uuidOk(clienteId)) return { matriculas: [], freq30: vazio, freq90: vazio, ultimas: [], reposicoesAbertas: [], checkins30: 0 };
  const contar = (desde: string) =>
    db
      .select({ status: presencas.status, n: sql<number>`count(*)::int` })
      .from(presencas)
      .innerJoin(aulas, eq(aulas.id, presencas.aulaId))
      .where(and(eq(presencas.clienteId, clienteId), gte(aulas.data, desde), sql`${aulas.data} <= ${hoje}`))
      .groupBy(presencas.status);
  const [mats, f30, f90, ultimas, reps, [chk]] = await Promise.all([
    db
      .select({
        id: matriculas.id,
        turma: turmas.nome,
        professora: usuarios.nome,
        inicio: matriculas.inicio,
        fim: matriculas.fim,
        formaPagamento: matriculas.formaPagamento,
      })
      .from(matriculas)
      .innerJoin(turmas, eq(turmas.id, matriculas.turmaId))
      .innerJoin(usuarios, eq(usuarios.id, turmas.professoraId))
      .where(eq(matriculas.clienteId, clienteId))
      .orderBy(desc(matriculas.inicio)),
    contar(somarDias(hoje, -30)),
    contar(somarDias(hoje, -90)),
    db
      .select({ data: aulas.data, inicio: turmaHorarios.inicio, turma: turmas.nome, status: presencas.status })
      .from(presencas)
      .innerJoin(aulas, eq(aulas.id, presencas.aulaId))
      .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
      .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
      .where(eq(presencas.clienteId, clienteId))
      .orderBy(desc(aulas.data), desc(turmaHorarios.inicio))
      .limit(30),
    db
      .select({ validaAte: reposicoes.validaAte })
      .from(reposicoes)
      .where(and(eq(reposicoes.clienteId, clienteId), isNull(reposicoes.aulaId), gte(reposicoes.validaAte, hoje)))
      .orderBy(reposicoes.validaAte),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(checkins)
      .where(and(eq(checkins.clienteId, clienteId), gte(checkins.data, somarDias(hoje, -30)))),
  ]);
  return {
    matriculas: mats.map((m) => ({ ...m, vigente: m.inicio <= hoje ? !m.fim || m.fim >= hoje : true })),
    freq30: frequencia(f30),
    freq90: frequencia(f90),
    ultimas,
    reposicoesAbertas: reps,
    checkins30: chk?.n ?? 0,
  };
}

export type AtendimentoDaFicha = { id: string; data: string; inicio: string; fim: string; tipo: string; status: string; profissional: string };

/** Atendimentos de fisio do cliente. Com profissionalId, só os dessa profissional (quem não vê a agenda toda). */
export async function atendimentosDoCliente(db: Db, clienteId: string, opts: { profissionalId?: string; limite?: number } = {}): Promise<AtendimentoDaFicha[]> {
  if (!uuidOk(clienteId)) return [];
  return db
    .select({
      id: atendimentos.id,
      data: atendimentos.data,
      inicio: atendimentos.inicio,
      fim: atendimentos.fim,
      tipo: atendimentos.tipo,
      status: atendimentos.status,
      profissional: usuarios.nome,
    })
    .from(atendimentos)
    .innerJoin(usuarios, eq(usuarios.id, atendimentos.profissionalId))
    .where(and(eq(atendimentos.clienteId, clienteId), opts.profissionalId !== undefined ? eq(atendimentos.profissionalId, opts.profissionalId) : undefined))
    .orderBy(desc(atendimentos.data), desc(atendimentos.inicio))
    .limit(opts.limite ?? 60);
}

/** Só datas da última avaliação (sem conteúdo de saúde): para o resumo da ficha. */
export async function ultimaAvaliacao(db: Db, clienteId: string): Promise<{ data: string; tipo: string; proximaReavaliacao: string } | null> {
  if (!uuidOk(clienteId)) return null;
  const [a] = await db
    .select({ data: avaliacoesFuncionais.data, tipo: avaliacoesFuncionais.tipo, proximaReavaliacao: avaliacoesFuncionais.proximaReavaliacao })
    .from(avaliacoesFuncionais)
    .where(eq(avaliacoesFuncionais.clienteId, clienteId))
    .orderBy(desc(avaliacoesFuncionais.data), desc(avaliacoesFuncionais.criadoEm))
    .limit(1);
  return a ?? null;
}
