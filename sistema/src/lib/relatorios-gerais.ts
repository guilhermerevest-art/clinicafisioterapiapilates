import { and, asc, eq, gte, isNotNull, isNull, lte, sql } from "drizzle-orm";
import type { Db } from "@/db";
import {
  atendimentos,
  aulas,
  aulasExperimentais,
  checkins,
  clientes,
  confirmacoes,
  exportacoes,
  interessados,
  listaEspera,
  matriculas,
  mensagensWhatsapp,
  pacotes,
  planosCliente,
  presencas,
  turmaHorarios,
  turmas,
  usuarios,
} from "@/db/schema";
import { dataReal, hojeISO } from "./datas";
import type { Escopo } from "./faltas";
import { ativaEm } from "./matriculas";

// Etapa 10: aba Relatórios. Tudo calculado na hora, a partir dos dados que já existem.

export type Periodo = { de: string; ate: string };

/** Período válido: datas reais, de <= ate, no máximo 2 anos. Padrão: mês atual até hoje. */
export function periodoDe(de: unknown, ate: unknown, hoje = hojeISO()): Periodo {
  const padrao = { de: `${hoje.slice(0, 7)}-01`, ate: hoje };
  if (typeof de !== "string" || typeof ate !== "string" || !dataReal(de) || !dataReal(ate) || de > ate) return padrao;
  const limite = `${Number(de.slice(0, 4)) + 2}${de.slice(4)}`;
  return { de, ate: ate > limite ? limite : ate };
}

const taxa = (parte: number, total: number) => (total ? Math.round((parte / total) * 1000) / 10 : null);

// ---------- Frequência (Pilates) ----------

export type LinhaFrequencia = { id: string; nome: string; presentes: number; faltas: number; justificadas: number; taxaPresenca: number | null };
export type Ocupacao = { turmaId: string; turma: string; professora: string; alunas: number; capacidade: number; taxa: number | null };
export type Frequencia = {
  total: Omit<LinhaFrequencia, "id" | "nome">;
  porTurma: LinhaFrequencia[];
  porHorario: LinhaFrequencia[];
  porAluno: LinhaFrequencia[];
  ocupacao: Ocupacao[];
};

const NOME_DIA_CURTO = ["", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export async function frequencia(db: Db, escopo: Escopo, p: Periodo): Promise<Frequencia | null> {
  if (!escopo.pilates) return null;
  const daProf = typeof escopo.pilates === "string" ? eq(turmas.professoraId, escopo.pilates) : undefined;
  const conta = {
    presentes: sql<number>`count(*) FILTER (WHERE ${presencas.status} = 'presente')::int`,
    faltas: sql<number>`count(*) FILTER (WHERE ${presencas.status} = 'falta')::int`,
    justificadas: sql<number>`count(*) FILTER (WHERE ${presencas.status} = 'falta_justificada')::int`,
  };
  const base = () =>
    db
      .select({ ...conta })
      .from(presencas)
      .innerJoin(aulas, eq(aulas.id, presencas.aulaId))
      .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
      .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
      .where(and(gte(aulas.data, p.de), lte(aulas.data, p.ate), daProf))
      .$dynamic();
  const linha = (id: string, nome: string, r: { presentes: number; faltas: number; justificadas: number }): LinhaFrequencia => ({
    id,
    nome,
    ...r,
    taxaPresenca: taxa(r.presentes, r.presentes + r.faltas + r.justificadas),
  });

  const [tot] = await base();
  const turmasR = await db
    .select({ id: turmas.id, nome: turmas.nome, ...conta })
    .from(presencas)
    .innerJoin(aulas, eq(aulas.id, presencas.aulaId))
    .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(and(gte(aulas.data, p.de), lte(aulas.data, p.ate), daProf))
    .groupBy(turmas.id, turmas.nome)
    .orderBy(asc(turmas.nome));
  const horariosR = await db
    .select({ id: turmaHorarios.id, dia: turmaHorarios.diaSemana, inicio: turmaHorarios.inicio, turma: turmas.nome, ...conta })
    .from(presencas)
    .innerJoin(aulas, eq(aulas.id, presencas.aulaId))
    .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(and(gte(aulas.data, p.de), lte(aulas.data, p.ate), daProf))
    .groupBy(turmaHorarios.id, turmaHorarios.diaSemana, turmaHorarios.inicio, turmas.nome)
    .orderBy(asc(turmaHorarios.diaSemana), asc(turmaHorarios.inicio));
  const alunosR = await db
    .select({ id: clientes.id, nome: clientes.nome, ...conta })
    .from(presencas)
    .innerJoin(aulas, eq(aulas.id, presencas.aulaId))
    .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .innerJoin(clientes, eq(clientes.id, presencas.clienteId))
    .where(and(gte(aulas.data, p.de), lte(aulas.data, p.ate), daProf))
    .groupBy(clientes.id, clientes.nome);
  const ocup = await db
    .select({
      turmaId: turmas.id,
      turma: turmas.nome,
      professora: usuarios.nome,
      capacidade: turmas.capacidade,
      alunas: sql<number>`count(DISTINCT ${matriculas.clienteId})::int`,
    })
    .from(turmas)
    .innerJoin(usuarios, eq(usuarios.id, turmas.professoraId))
    .leftJoin(matriculas, and(eq(matriculas.turmaId, turmas.id), ativaEm(p.ate)))
    .where(and(eq(turmas.ativa, true), daProf))
    .groupBy(turmas.id, turmas.nome, usuarios.nome, turmas.capacidade)
    .orderBy(asc(turmas.nome));

  return {
    total: linha("", "", tot ?? { presentes: 0, faltas: 0, justificadas: 0 }),
    porTurma: turmasR.map((r) => linha(r.id, r.nome, r)),
    porHorario: horariosR.map((r) => linha(r.id, `${NOME_DIA_CURTO[r.dia]} ${r.inicio.slice(0, 5)} · ${r.turma}`, r)),
    porAluno: alunosR
      .map((r) => linha(r.id, r.nome, r))
      .sort((a, b) => b.faltas + b.justificadas - (a.faltas + a.justificadas) || a.nome.localeCompare(b.nome, "pt-BR")),
    ocupacao: ocup.map((o) => ({ ...o, taxa: taxa(o.alunas, o.capacidade) })),
  };
}

// ---------- Alunos (admin) ----------

export type RelatorioAlunos = {
  ativosNoFim: number;
  novos: { id: string; nome: string; inicio: string }[];
  saidas: { id: string; nome: string; fim: string }[];
  cancelamentos: { motivo: string; quantidade: number }[];
  permanenciaMediaMeses: number | null;
  listaEspera: number;
};

export async function relatorioAlunos(db: Db, p: Periodo): Promise<RelatorioAlunos> {
  const primeira = db
    .select({ clienteId: matriculas.clienteId, inicio: sql<string>`min(${matriculas.inicio})`.as("primeiro_inicio") })
    .from(matriculas)
    .groupBy(matriculas.clienteId)
    .as("primeira");
  const ultima = db
    .select({
      clienteId: matriculas.clienteId,
      fim: sql<string | null>`CASE WHEN bool_or(${matriculas.fim} IS NULL) THEN NULL ELSE max(${matriculas.fim}) END`.as("ultimo_fim"),
    })
    .from(matriculas)
    .groupBy(matriculas.clienteId)
    .as("ultima");
  const [ativos, novos, saidas, motivos, espera] = await Promise.all([
    db
      .selectDistinct({ id: matriculas.clienteId, inicio: primeira.inicio })
      .from(matriculas)
      .innerJoin(primeira, eq(primeira.clienteId, matriculas.clienteId))
      .where(ativaEm(p.ate)),
    db
      .select({ id: clientes.id, nome: clientes.nome, inicio: primeira.inicio })
      .from(primeira)
      .innerJoin(clientes, eq(clientes.id, primeira.clienteId))
      .where(and(gte(primeira.inicio, p.de), lte(primeira.inicio, p.ate)))
      .orderBy(asc(primeira.inicio), asc(clientes.nome)),
    db
      .select({ id: clientes.id, nome: clientes.nome, fim: sql<string>`${ultima.fim}` })
      .from(ultima)
      .innerJoin(clientes, eq(clientes.id, ultima.clienteId))
      .where(and(isNotNull(ultima.fim), gte(ultima.fim, p.de), lte(ultima.fim, p.ate)))
      .orderBy(asc(ultima.fim), asc(clientes.nome)),
    db
      .select({ motivo: sql<string>`coalesce(nullif(trim(${planosCliente.motivoCancelamento}), ''), 'Sem motivo informado')`, quantidade: sql<number>`count(*)::int` })
      .from(planosCliente)
      .where(and(eq(planosCliente.status, "cancelado"), isNotNull(planosCliente.fim), gte(planosCliente.fim, p.de), lte(planosCliente.fim, p.ate)))
      .groupBy(sql`1`)
      .orderBy(sql`2 DESC`),
    db.select({ n: sql<number>`count(*)::int` }).from(listaEspera).where(isNull(listaEspera.saiuEm)),
  ]);
  const meses = ativos.map((a) => {
    const [y1, m1, d1] = a.inicio.split("-").map(Number);
    const [y2, m2, d2] = p.ate.split("-").map(Number);
    return (y2 - y1) * 12 + (m2 - m1) + (d2 - d1) / 30;
  });
  return {
    ativosNoFim: ativos.length,
    novos,
    saidas,
    cancelamentos: motivos,
    permanenciaMediaMeses: meses.length ? Math.round((meses.reduce((s, x) => s + x, 0) / meses.length) * 10) / 10 : null,
    listaEspera: espera[0]?.n ?? 0,
  };
}

// ---------- Interessados e aula experimental (admin) ----------

export type LinhaInteressados = { origem: string; novos: number; experimentais: number; vieram: number; viraramClientes: number; naoSeguiram: number };
export type RelatorioInteressados = { porOrigem: LinhaInteressados[]; motivos: { motivo: string; quantidade: number }[] };

const diaSP = (col: typeof interessados.criadoEm | typeof interessados.encerradoEm) => sql`(${col} AT TIME ZONE 'America/Sao_Paulo')::date`;

export async function relatorioInteressados(db: Db, p: Periodo): Promise<RelatorioInteressados> {
  const entre = (col: typeof interessados.criadoEm | typeof interessados.encerradoEm) => sql`${diaSP(col)} BETWEEN ${p.de}::date AND ${p.ate}::date`;
  const [linhas, exps, motivos] = await Promise.all([
    db
      .select({
        origem: interessados.origem,
        novos: sql<number>`count(*) FILTER (WHERE ${entre(interessados.criadoEm)})::int`,
        viraramClientes: sql<number>`count(*) FILTER (WHERE ${interessados.status} = 'virou_cliente' AND ${entre(interessados.encerradoEm)})::int`,
        naoSeguiram: sql<number>`count(*) FILTER (WHERE ${interessados.status} = 'nao_seguiu' AND ${entre(interessados.encerradoEm)})::int`,
      })
      .from(interessados)
      .groupBy(interessados.origem),
    db
      .select({
        origem: interessados.origem,
        experimentais: sql<number>`count(*) FILTER (WHERE ${aulasExperimentais.status} <> 'cancelada')::int`,
        vieram: sql<number>`count(*) FILTER (WHERE ${aulasExperimentais.status} = 'veio')::int`,
      })
      .from(aulasExperimentais)
      .innerJoin(interessados, eq(interessados.id, aulasExperimentais.interessadoId))
      .where(and(gte(aulasExperimentais.data, p.de), lte(aulasExperimentais.data, p.ate)))
      .groupBy(interessados.origem),
    db
      .select({ motivo: sql<string>`coalesce(nullif(trim(${interessados.motivoNaoSeguiu}), ''), 'Sem motivo informado')`, quantidade: sql<number>`count(*)::int` })
      .from(interessados)
      .where(and(eq(interessados.status, "nao_seguiu"), entre(interessados.encerradoEm)))
      .groupBy(sql`1`)
      .orderBy(sql`2 DESC`),
  ]);
  const porOrigem = linhas
    .map((l) => {
      const e = exps.find((x) => x.origem === l.origem);
      return { ...l, experimentais: e?.experimentais ?? 0, vieram: e?.vieram ?? 0 };
    })
    .filter((l) => l.novos + l.experimentais + l.viraramClientes + l.naoSeguiram > 0)
    .sort((a, b) => b.novos - a.novos || a.origem.localeCompare(b.origem));
  return { porOrigem, motivos };
}

// ---------- Fisio ----------

export type LinhaFisio = {
  id: string;
  nome: string;
  agendados: number;
  realizados: number;
  faltas: number;
  cancelados: number;
  taxaFalta: number | null;
};
export type RelatorioFisio = { porProfissional: LinhaFisio[]; pacotesVendidos: number; valorPacotesCentavos: number; sessoesDePacote: number };

export async function relatorioFisio(db: Db, escopo: Escopo, p: Periodo): Promise<RelatorioFisio | null> {
  if (!escopo.fisio) return null;
  const daProf = typeof escopo.fisio === "string" ? eq(atendimentos.profissionalId, escopo.fisio) : undefined;
  const rs = await db
    .select({
      id: usuarios.id,
      nome: usuarios.nome,
      agendados: sql<number>`count(*)::int`,
      realizados: sql<number>`count(*) FILTER (WHERE ${atendimentos.status} = 'realizado')::int`,
      faltas: sql<number>`count(*) FILTER (WHERE ${atendimentos.status} = 'faltou')::int`,
      cancelados: sql<number>`count(*) FILTER (WHERE ${atendimentos.status} = 'cancelado')::int`,
      dePacote: sql<number>`count(*) FILTER (WHERE ${atendimentos.pacoteId} IS NOT NULL AND ${atendimentos.status} = 'realizado')::int`,
    })
    .from(atendimentos)
    .innerJoin(usuarios, eq(usuarios.id, atendimentos.profissionalId))
    .where(and(gte(atendimentos.data, p.de), lte(atendimentos.data, p.ate), daProf))
    .groupBy(usuarios.id, usuarios.nome)
    .orderBy(asc(usuarios.nome));
  // Pacote não tem profissional: só quem vê a agenda toda vê os pacotes vendidos.
  const [pk] =
    escopo.fisio === true
      ? await db
          .select({ n: sql<number>`count(*)::int`, v: sql<number>`coalesce(sum(${pacotes.valorCentavos}), 0)::int` })
          .from(pacotes)
          .where(and(gte(pacotes.inicio, p.de), lte(pacotes.inicio, p.ate)))
      : [{ n: 0, v: 0 }];
  return {
    porProfissional: rs.map((r) => ({
      id: r.id,
      nome: r.nome,
      agendados: r.agendados,
      realizados: r.realizados,
      faltas: r.faltas,
      cancelados: r.cancelados,
      taxaFalta: taxa(r.faltas, r.realizados + r.faltas),
    })),
    pacotesVendidos: pk.n,
    valorPacotesCentavos: pk.v,
    sessoesDePacote: rs.reduce((s, r) => s + r.dePacote, 0),
  };
}

// ---------- Gympass / TotalPass (admin) ----------

export type LinhaPlataforma = { plataforma: string; clienteId: string; nome: string; checkins: number; validados: number };

export async function relatorioPlataformas(db: Db, p: Periodo): Promise<LinhaPlataforma[]> {
  return db
    .select({
      plataforma: sql<string>`${checkins.plataforma}`,
      clienteId: clientes.id,
      nome: clientes.nome,
      checkins: sql<number>`count(*)::int`,
      validados: sql<number>`count(*) FILTER (WHERE ${checkins.plataformaStatus} = 'validado')::int`,
    })
    .from(checkins)
    .innerJoin(clientes, eq(clientes.id, checkins.clienteId))
    .where(and(isNotNull(checkins.plataforma), gte(checkins.data, p.de), lte(checkins.data, p.ate)))
    .groupBy(checkins.plataforma, clientes.id, clientes.nome)
    .orderBy(asc(checkins.plataforma), asc(clientes.nome));
}

// ---------- WhatsApp (admin) ----------

export type RelatorioWhatsapp = {
  porTipo: { tipo: string; enviadas: number; falharam: number }[];
  confirmacoes: { enviadas: number; confirmou: number; remarcar: number; semResposta: number };
};

export async function relatorioWhatsapp(db: Db, p: Periodo): Promise<RelatorioWhatsapp> {
  const dia = (col: typeof mensagensWhatsapp.criadoEm | typeof confirmacoes.criadoEm) =>
    sql`(${col} AT TIME ZONE 'America/Sao_Paulo')::date`;
  const [tipos, [c]] = await Promise.all([
    db
      .select({
        tipo: mensagensWhatsapp.tipo,
        enviadas: sql<number>`count(*) FILTER (WHERE ${mensagensWhatsapp.status} = 'enviada')::int`,
        falharam: sql<number>`count(*) FILTER (WHERE ${mensagensWhatsapp.status} = 'falhou')::int`,
      })
      .from(mensagensWhatsapp)
      .where(and(sql`${dia(mensagensWhatsapp.criadoEm)} BETWEEN ${p.de}::date AND ${p.ate}::date`))
      .groupBy(mensagensWhatsapp.tipo)
      .orderBy(asc(mensagensWhatsapp.tipo)),
    db
      .select({
        enviadas: sql<number>`count(*)::int`,
        confirmou: sql<number>`count(*) FILTER (WHERE ${confirmacoes.resposta} = 'confirmo')::int`,
        remarcar: sql<number>`count(*) FILTER (WHERE ${confirmacoes.resposta} = 'remarcar')::int`,
        semResposta: sql<number>`count(*) FILTER (WHERE ${confirmacoes.resposta} IS NULL)::int`,
      })
      .from(confirmacoes)
      .where(sql`${dia(confirmacoes.criadoEm)} BETWEEN ${p.de}::date AND ${p.ate}::date`),
  ]);
  return { porTipo: tipos, confirmacoes: c };
}

// ---------- Registro das exportações (LGPD) ----------

export async function registrarExportacao(db: Db, usuarioId: string, tipo: string, p: Periodo): Promise<void> {
  await db.insert(exportacoes).values({ usuarioId, tipo, de: p.de, ate: p.ate });
}
