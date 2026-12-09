import { and, eq, gte, inArray, lte, max, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { atendimentos, aulas, clientes, configuracoes, contatosFalta, matriculas, presencas, reposicoes, turmaHorarios, turmas } from "@/db/schema";
import { alunasDaAula } from "./aulas";
import { agoraHHMM, hojeISO, somarDias } from "./datas";
import { ativaEm } from "./matriculas";
import { atendimentosDoDia, aulasDoDia } from "./painel";
import { pode, type Papel } from "./permissoes";

// Etapa 8: quem faltou, quem sumiu e chamada não lançada, calculados na hora da consulta.

// ---------- Configuração dos alertas ----------

export type ConfigFaltas = {
  /** Faltas dos últimos N dias aparecem no painel. */
  janelaDias: number;
  /** Destaque com N faltas seguidas. */
  seguidas: number;
  /** Destaque com N faltas no mês. */
  noMes: number;
  /** Aluna com matrícula ativa e sem presença há N dias. */
  sumidoDias: number;
};

export const CONFIG_FALTAS_PADRAO: ConfigFaltas = { janelaDias: 7, seguidas: 2, noMes: 3, sumidoDias: 14 };

const CHAVE = "faltas_alertas";
const inteiro = (min: number, max: number, msg: string) =>
  z.coerce.number({ error: msg }).int(msg).min(min, msg).max(max, msg);
const configSchema = z.object({
  janelaDias: inteiro(1, 60, "Período das faltas inválido"),
  seguidas: inteiro(1, 20, "Faltas seguidas inválido"),
  noMes: inteiro(1, 31, "Faltas no mês inválido"),
  sumidoDias: inteiro(3, 120, "Dias sem vir inválido"),
});

export async function configFaltas(db: Db): Promise<ConfigFaltas> {
  const [r] = await db.select({ valor: configuracoes.valor }).from(configuracoes).where(eq(configuracoes.chave, CHAVE));
  if (!r) return CONFIG_FALTAS_PADRAO;
  try {
    const p = configSchema.safeParse(JSON.parse(r.valor));
    return p.success ? p.data : CONFIG_FALTAS_PADRAO;
  } catch {
    return CONFIG_FALTAS_PADRAO;
  }
}

export async function definirConfigFaltas(db: Db, dados: Record<string, unknown>): Promise<void> {
  const vazio = (v: unknown) => (v === "" || v === null || v === undefined ? NaN : v);
  const r = configSchema.safeParse(Object.fromEntries(Object.entries(dados).map(([k, v]) => [k, vazio(v)])));
  if (!r.success) throw new Error(r.error.issues[0].message);
  const valor = JSON.stringify(r.data);
  await db.insert(configuracoes).values({ chave: CHAVE, valor }).onConflictDoUpdate({ target: configuracoes.chave, set: { valor } });
}

// ---------- Escopo de quem vê ----------

/** Pilates/Fisio: false = não vê; string = só da professora/profissional; true = tudo. */
export type Escopo = { pilates: boolean | string; fisio: boolean | string };

/** Mesma regra do painel: professora vê as próprias turmas, fisioterapeuta os próprios atendimentos. */
export function escopoDe(u: { id: string; papeis: Papel[] }): Escopo {
  const p = (a: Parameters<typeof pode>[1]) => pode(u.papeis, a);
  return {
    pilates: p("turmas:ver") ? (p("turmas:gerenciar") ? true : u.id) : false,
    fisio: p("agenda:ver") ? (p("agenda:todas") ? true : u.id) : false,
  };
}

// ---------- Faltas recentes ----------

type Evento = { clienteId: string; data: string; inicio: string; falta: boolean; justificada: boolean; tipo: "pilates" | "fisio"; onde: string };

const HISTORICO_DIAS = 90;

async function eventos(db: Db, escopo: Escopo, desde: string, ate: string, clienteIds?: string[]): Promise<Evento[]> {
  const filtroCli = (col: typeof presencas.clienteId | typeof atendimentos.clienteId) =>
    clienteIds ? (clienteIds.length ? inArray(col, clienteIds) : sql`false`) : undefined;
  const [pil, fis] = await Promise.all([
    escopo.pilates
      ? db
          .select({ clienteId: presencas.clienteId, data: aulas.data, inicio: turmaHorarios.inicio, status: presencas.status, turma: turmas.nome })
          .from(presencas)
          .innerJoin(aulas, eq(aulas.id, presencas.aulaId))
          .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
          .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
          .where(
            and(
              gte(aulas.data, desde),
              lte(aulas.data, ate),
              typeof escopo.pilates === "string" ? eq(turmas.professoraId, escopo.pilates) : undefined,
              filtroCli(presencas.clienteId),
            ),
          )
      : [],
    escopo.fisio
      ? db
          .select({ clienteId: atendimentos.clienteId, data: atendimentos.data, inicio: atendimentos.inicio, status: atendimentos.status })
          .from(atendimentos)
          .where(
            and(
              gte(atendimentos.data, desde),
              lte(atendimentos.data, ate),
              inArray(atendimentos.status, ["realizado", "faltou"]),
              typeof escopo.fisio === "string" ? eq(atendimentos.profissionalId, escopo.fisio) : undefined,
              filtroCli(atendimentos.clienteId),
            ),
          )
      : [],
  ]);
  return [
    ...pil.map((p) => ({
      clienteId: p.clienteId,
      data: p.data,
      inicio: p.inicio,
      falta: p.status !== "presente",
      justificada: p.status === "falta_justificada",
      tipo: "pilates" as const,
      onde: `Pilates, ${p.turma}`,
    })),
    ...fis.map((a) => ({
      clienteId: a.clienteId,
      data: a.data,
      inicio: a.inicio,
      falta: a.status === "faltou",
      justificada: false,
      tipo: "fisio" as const,
      onde: "Fisioterapia",
    })),
  ];
}

/** Último contato registrado de cada cliente, como data (ISO) no fuso da clínica. */
async function ultimosContatos(db: Db, clienteIds: string[]): Promise<Map<string, string>> {
  if (!clienteIds.length) return new Map();
  const rs = await db
    .select({ clienteId: contatosFalta.clienteId, dia: sql<string>`to_char(${max(contatosFalta.em)} AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD')` })
    .from(contatosFalta)
    .where(inArray(contatosFalta.clienteId, clienteIds))
    .groupBy(contatosFalta.clienteId);
  return new Map(rs.map((r) => [r.clienteId, r.dia]));
}

export type Faltoso = {
  clienteId: string;
  nome: string;
  aceitaWhatsapp: boolean;
  ultima: { data: string; onde: string; tipo: "pilates" | "fisio"; justificada: boolean };
  seguidas: number;
  noMes: number;
  alerta: boolean;
  reposicaoMarcada: string | null;
  creditoAte: string | null;
};

export async function faltasRecentes(db: Db, escopo: Escopo, hoje = hojeISO(), cfg?: ConfigFaltas): Promise<Faltoso[]> {
  const c = cfg ?? (await configFaltas(db));
  const inicioJanela = somarDias(hoje, 1 - c.janelaDias);
  const recentes = (await eventos(db, escopo, inicioJanela, hoje)).filter((e) => e.falta);
  const ids = [...new Set(recentes.map((e) => e.clienteId))];
  if (!ids.length) return [];

  const inicioMes = `${hoje.slice(0, 7)}-01`;
  const desde = inicioMes < somarDias(hoje, -HISTORICO_DIAS) ? inicioMes : somarDias(hoje, -HISTORICO_DIAS);
  const [hist, cli, contatos, reps] = await Promise.all([
    eventos(db, escopo, desde, hoje, ids),
    db
      .select({ id: clientes.id, nome: clientes.nome, aceita: clientes.aceitaWhatsapp })
      .from(clientes)
      .where(and(inArray(clientes.id, ids), eq(clientes.ativo, true))),
    ultimosContatos(db, ids),
    escopo.pilates
      ? db
          .select({ clienteId: reposicoes.clienteId, validaAte: reposicoes.validaAte, aulaData: aulas.data })
          .from(reposicoes)
          .leftJoin(aulas, eq(aulas.id, reposicoes.aulaId))
          .where(and(inArray(reposicoes.clienteId, ids), sql`(${reposicoes.aulaId} IS NULL AND ${reposicoes.validaAte} >= ${hoje}) OR ${aulas.data} >= ${hoje}`))
      : [],
  ]);

  const out: Faltoso[] = [];
  for (const k of cli) {
    const linha = hist
      .filter((e) => e.clienteId === k.id)
      .sort((a, b) => b.data.localeCompare(a.data) || b.inicio.localeCompare(a.inicio));
    const ultima = linha.find((e) => e.falta)!;
    const contato = contatos.get(k.id);
    if (contato && contato >= ultima.data) continue;
    let seguidas = 0;
    for (const e of linha) {
      if (!e.falta) break;
      seguidas++;
    }
    const noMes = linha.filter((e) => e.falta && e.data >= inicioMes).length;
    const minhas = reps.filter((r) => r.clienteId === k.id);
    const marcadas = minhas.filter((r) => r.aulaData).map((r) => r.aulaData!).sort();
    const creditos = minhas.filter((r) => !r.aulaData).map((r) => r.validaAte).sort();
    out.push({
      clienteId: k.id,
      nome: k.nome,
      aceitaWhatsapp: k.aceita,
      ultima: { data: ultima.data, onde: ultima.onde, tipo: ultima.tipo, justificada: ultima.justificada },
      seguidas,
      noMes,
      alerta: seguidas >= c.seguidas || noMes >= c.noMes,
      reposicaoMarcada: marcadas[0] ?? null,
      creditoAte: creditos[0] ?? null,
    });
  }
  return out.sort(
    (a, b) => Number(b.alerta) - Number(a.alerta) || b.ultima.data.localeCompare(a.ultima.data) || a.nome.localeCompare(b.nome, "pt-BR"),
  );
}

// ---------- Alunas sumidas ----------

export type Sumido = { clienteId: string; nome: string; aceitaWhatsapp: boolean; ultimaPresenca: string | null };

/** Matrícula ativa há mais de N dias e nenhuma presença nos últimos N dias (Pilates). */
export async function alunosSumidos(db: Db, escopo: Escopo, hoje = hojeISO(), cfg?: ConfigFaltas): Promise<Sumido[]> {
  if (!escopo.pilates) return [];
  const c = cfg ?? (await configFaltas(db));
  const corte = somarDias(hoje, -c.sumidoDias);
  const ultimaPresenca = sql<string | null>`(
    SELECT max(${aulas.data}) FROM ${presencas} INNER JOIN ${aulas} ON ${aulas.id} = ${presencas.aulaId}
    WHERE ${presencas.clienteId} = ${clientes.id} AND ${presencas.status} = 'presente')`;
  const rs = await db
    .selectDistinct({ id: clientes.id, nome: clientes.nome, aceita: clientes.aceitaWhatsapp, ultimaPresenca })
    .from(clientes)
    .innerJoin(matriculas, eq(matriculas.clienteId, clientes.id))
    .innerJoin(turmas, eq(turmas.id, matriculas.turmaId))
    .where(
      and(
        eq(clientes.ativo, true),
        eq(turmas.ativa, true),
        ativaEm(hoje),
        lte(matriculas.inicio, corte),
        typeof escopo.pilates === "string" ? eq(turmas.professoraId, escopo.pilates) : undefined,
        sql`NOT EXISTS (
          SELECT 1 FROM ${presencas} INNER JOIN ${aulas} ON ${aulas.id} = ${presencas.aulaId}
          WHERE ${presencas.clienteId} = ${clientes.id} AND ${presencas.status} = 'presente' AND ${aulas.data} > ${corte})`,
        sql`NOT EXISTS (
          SELECT 1 FROM ${contatosFalta}
          WHERE ${contatosFalta.clienteId} = ${clientes.id}
            AND (${contatosFalta.em} AT TIME ZONE 'America/Sao_Paulo')::date > ${corte}::date)`,
      ),
    );
  return rs
    .map((r) => ({ clienteId: r.id, nome: r.nome, aceitaWhatsapp: r.aceita, ultimaPresenca: r.ultimaPresenca }))
    .sort((a, b) => (a.ultimaPresenca ?? "").localeCompare(b.ultimaPresenca ?? "") || a.nome.localeCompare(b.nome, "pt-BR"));
}

// ---------- Chamada não lançada ----------

export type Pendencia =
  | { tipo: "aula"; horarioId: string; data: string; inicio: string; turmaNome: string; semMarcar: number }
  | { tipo: "atendimento"; id: string; data: string; inicio: string; nome: string };

/** Aulas de hoje que já terminaram com aluna sem presença marcada, e atendimentos de hoje que terminaram sem status. */
export async function chamadasPendentes(db: Db, escopo: Escopo, hoje = hojeISO(), agora = agoraHHMM()): Promise<Pendencia[]> {
  const [aulasHoje, ats] = await Promise.all([
    escopo.pilates ? aulasDoDia(db, hoje, typeof escopo.pilates === "string" ? escopo.pilates : undefined) : [],
    escopo.fisio ? atendimentosDoDia(db, hoje, typeof escopo.fisio === "string" ? escopo.fisio : undefined) : [],
  ]);
  const aulasP = await Promise.all(
    aulasHoje
      .filter((a) => !a.semAula && a.ocupadas > 0 && a.fim.slice(0, 5) <= agora)
      .map(async (a) => {
        const alunas = await alunasDaAula(db, a.horarioId, hoje);
        const semMarcar = alunas.filter((x) => !x.status).length;
        return semMarcar ? ({ tipo: "aula", horarioId: a.horarioId, data: hoje, inicio: a.inicio, turmaNome: a.turmaNome, semMarcar } as const) : null;
      }),
  );
  const atsP = ats
    .filter((a) => (a.status === "agendado" || a.status === "confirmado") && a.fim.slice(0, 5) <= agora)
    .map((a) => ({ tipo: "atendimento", id: a.id, data: hoje, inicio: a.inicio, nome: a.nome }) as const);
  return [...aulasP.filter((x) => x !== null), ...atsP].sort((a, b) => a.inicio.localeCompare(b.inicio));
}

// ---------- Contato ----------

/** Só quem vê o cliente na lista de faltas ou de sumidos pode registrar contato com ele. */
export async function podeContatar(db: Db, escopo: Escopo, clienteId: string, hoje = hojeISO()): Promise<boolean> {
  const cfg = await configFaltas(db);
  const [f, s] = await Promise.all([faltasRecentes(db, escopo, hoje, cfg), alunosSumidos(db, escopo, hoje, cfg)]);
  return f.some((x) => x.clienteId === clienteId) || s.some((x) => x.clienteId === clienteId);
}

export async function registrarContato(
  db: Db,
  p: { clienteId: string; usuarioId: string; meio: "whatsapp" | "manual"; observacao?: string | null },
): Promise<void> {
  const obs = p.observacao?.trim() || null;
  if (obs && obs.length > 500) throw new Error("Observação muito longa");
  await db.insert(contatosFalta).values({ clienteId: p.clienteId, usuarioId: p.usuarioId, meio: p.meio, observacao: obs });
}
