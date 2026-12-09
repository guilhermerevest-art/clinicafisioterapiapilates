import { and, asc, eq, inArray, lte, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { atendimentos, clientes, pacotes, turmaHorarios, turmas } from "@/db/schema";
import { vagasNaData } from "./aulas";
import { daProfessora } from "./clientes";
import { diaDaSemana, segundaDaSemana, somarDias } from "./datas";
import { semAula } from "./feriados";
import { creditosEmAberto } from "./reposicoes";

// Painel inicial (etapa 7): tudo calculado na hora da consulta, sem tarefa agendada.

export type AulaDoDia = {
  horarioId: string;
  turmaId: string;
  turmaNome: string;
  inicio: string;
  fim: string;
  ocupadas: number;
  capacidade: number;
  semAula: string | null;
};

export async function aulasDoDia(db: Db, data: string, professoraId?: string): Promise<AulaDoDia[]> {
  const hs = await db
    .select({ h: turmaHorarios, t: turmas })
    .from(turmaHorarios)
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(
      and(
        eq(turmas.ativa, true),
        eq(turmaHorarios.diaSemana, diaDaSemana(data)),
        professoraId ? eq(turmas.professoraId, professoraId) : undefined,
      ),
    )
    .orderBy(asc(turmaHorarios.inicio), asc(turmas.nome));
  return Promise.all(
    hs.map(async ({ h, t }) => {
      const [bloqueio, v] = await Promise.all([semAula(db, t.id, data), vagasNaData(db, h.id, data)]);
      return {
        horarioId: h.id,
        turmaId: t.id,
        turmaNome: t.nome,
        inicio: h.inicio,
        fim: h.fim,
        ocupadas: v.ocupadas,
        capacidade: v.capacidade,
        semAula: bloqueio,
      };
    }),
  );
}

export type Aniversariante = { id: string; nome: string; dia: string; idade: number };

/** Clientes ativos que fazem aniversário na semana (segunda a domingo) da data. */
export async function aniversariantesDaSemana(db: Db, hoje: string, professoraId?: string): Promise<Aniversariante[]> {
  const seg = segundaDaSemana(hoje);
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(seg, i));
  // 29/02 faz aniversário em 28/02 nos anos que não são bissextos.
  const mmdd = (d: string) => d.slice(5);
  const alvo = new Map(dias.map((d) => [mmdd(d), d]));
  if (alvo.has("02-28") && !dias.some((d) => mmdd(d) === "02-29")) alvo.set("02-29", alvo.get("02-28")!);
  const rs = await db
    .select({ id: clientes.id, nome: clientes.nome, nascimento: clientes.nascimento })
    .from(clientes)
    .where(
      and(
        eq(clientes.ativo, true),
        inArray(sql<string>`to_char(${clientes.nascimento}, 'MM-DD')`, [...alvo.keys()]),
        professoraId ? daProfessora(professoraId) : undefined,
      ),
    );
  return rs
    .map((c) => {
      const dia = alvo.get(mmdd(c.nascimento!))!;
      return { id: c.id, nome: c.nome, dia, idade: Number(dia.slice(0, 4)) - Number(c.nascimento!.slice(0, 4)) };
    })
    .sort((a, b) => a.dia.localeCompare(b.dia) || a.nome.localeCompare(b.nome, "pt-BR"));
}

export type PacoteAcabando = { id: string; clienteId: string; nome: string; saldo: number; sessoes: number; validoAte: string | null };

/** Pacotes de fisio válidos hoje com 1 ou 2 sessões restantes (de clientes ativos). */
export async function pacotesAcabando(db: Db, hoje: string): Promise<PacoteAcabando[]> {
  const usadas = sql<number>`(SELECT count(*)::int FROM ${atendimentos} WHERE ${atendimentos.pacoteId} = ${pacotes.id})`;
  const rs = await db
    .select({
      id: pacotes.id,
      clienteId: pacotes.clienteId,
      nome: clientes.nome,
      sessoes: pacotes.sessoes,
      usadas,
      validoAte: pacotes.validoAte,
    })
    .from(pacotes)
    .innerJoin(clientes, eq(clientes.id, pacotes.clienteId))
    .where(
      and(
        eq(clientes.ativo, true),
        lte(pacotes.inicio, hoje),
        sql`(${pacotes.validoAte} IS NULL OR ${pacotes.validoAte} >= ${hoje})`,
        sql`${pacotes.sessoes} - ${usadas} BETWEEN 1 AND 2`,
      ),
    )
    .orderBy(asc(clientes.nome));
  return rs.map((r) => ({ id: r.id, clienteId: r.clienteId, nome: r.nome, sessoes: r.sessoes, saldo: r.sessoes - r.usadas, validoAte: r.validoAte }));
}

/** Créditos de reposição ainda não usados que vencem nos próximos dias (inclui hoje). */
export async function reposicoesVencendo(db: Db, hoje: string, dias = 7) {
  const limite = somarDias(hoje, dias);
  return (await creditosEmAberto(db, { data: hoje })).filter((c) => c.validaAte <= limite);
}

/** Atendimentos do dia, sem os cancelados. */
export async function atendimentosDoDia(db: Db, data: string, profissionalId?: string) {
  return db
    .select({
      id: atendimentos.id,
      clienteId: atendimentos.clienteId,
      nome: clientes.nome,
      inicio: atendimentos.inicio,
      fim: atendimentos.fim,
      tipo: atendimentos.tipo,
      status: atendimentos.status,
      profissionalId: atendimentos.profissionalId,
    })
    .from(atendimentos)
    .innerJoin(clientes, eq(clientes.id, atendimentos.clienteId))
    .where(
      and(
        eq(atendimentos.data, data),
        ne(atendimentos.status, "cancelado"),
        profissionalId ? eq(atendimentos.profissionalId, profissionalId) : undefined,
      ),
    )
    .orderBy(asc(atendimentos.inicio));
}

