import { and, asc, eq, gte, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import {
  atendimentos,
  aulas,
  categoriasDespesa,
  cobrancas,
  despesas,
  matriculas,
  pacotes,
  pagamentoCobrancas,
  pagamentos,
  planosCliente,
  presencas,
  regrasComissao,
  turmaHorarios,
  turmas,
  usuarios,
} from "@/db/schema";
import { CENTROS, FORMAS_RECEBIMENTO, mesAnterior, proximoMes, type Centro, type FormaRecebimento } from "./cobrancas";
import { dataISO, hojeISO, somarDias } from "./datas";
import { centavos } from "./dinheiro";
import { categoriaComissao } from "./despesas";
import { ativaEm, FORMAS as FORMAS_PILATES, type FormaPagamento } from "./matriculas";

const uuid = z.uuid();
const ehUuid = (s: unknown): s is string => typeof s === "string" && uuid.safeParse(s).success;
export const limitesDoMes = (mes: string) => ({ de: `${mes}-01`, ate: somarDias(`${proximoMes(mes)}-01`, -1) });

function validar<T>(schema: z.ZodType<T>, dados: unknown): T {
  const r = schema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues[0].message);
  return r.data;
}

// ---------- Comissões ----------

export type Regra = typeof regrasComissao.$inferSelect;
export const ROTULO_BASE = { aula: "Por aula dada", atendimento: "Por atendimento realizado" } as const;

const regraSchema = z.object({
  profissionalId: z.string({ error: "Profissional inválida" }).pipe(z.uuid("Profissional inválida")),
  base: z.enum(["aula", "atendimento"], { error: "Base inválida" }),
  tipo: z.enum(["fixo", "percentual"], { error: "Tipo inválido" }),
  valor: z.string({ error: "Valor inválido" }),
});

/** Define a regra (substitui a ativa da mesma profissional e base). Aula: só valor fixo. */
export async function definirRegraComissao(db: Db, dados: unknown): Promise<void> {
  const d = validar(regraSchema, dados);
  if (d.base === "aula" && d.tipo === "percentual") throw new Error("Comissão por aula é valor fixo");
  let valor: number | null;
  if (d.tipo === "fixo") valor = centavos(d.valor);
  else {
    const n = Number(d.valor.replace(",", "."));
    valor = Number.isFinite(n) && n > 0 && n <= 100 ? Math.round(n * 100) : null;
  }
  if (!valor) throw new Error("Valor inválido");
  const [u] = await db.select({ id: usuarios.id }).from(usuarios).where(and(eq(usuarios.id, d.profissionalId), eq(usuarios.ativo, true)));
  if (!u) throw new Error("Profissional inválida");
  await db.transaction(async (tx) => {
    await tx
      .update(regrasComissao)
      .set({ ativa: false })
      .where(and(eq(regrasComissao.profissionalId, d.profissionalId), eq(regrasComissao.base, d.base), eq(regrasComissao.ativa, true)));
    await tx.insert(regrasComissao).values({ profissionalId: d.profissionalId, base: d.base, tipo: d.tipo, valor });
  });
}

export async function desativarRegra(db: Db, id: string): Promise<void> {
  if (!ehUuid(id)) throw new Error("Regra não encontrada");
  await db.update(regrasComissao).set({ ativa: false }).where(eq(regrasComissao.id, id));
}

export async function listarRegras(db: Db): Promise<(Regra & { profissionalNome: string })[]> {
  const rs = await db
    .select({ r: regrasComissao, nome: usuarios.nome })
    .from(regrasComissao)
    .innerJoin(usuarios, eq(usuarios.id, regrasComissao.profissionalId))
    .where(eq(regrasComissao.ativa, true))
    .orderBy(asc(usuarios.nome), asc(regrasComissao.base));
  return rs.map((x) => ({ ...x.r, profissionalNome: x.nome }));
}

export type LinhaComissao = {
  profissionalId: string;
  profissionalNome: string;
  aulas: number;
  atendimentos: number;
  valorCentavos: number;
  paga: { despesaId: string; valorCentavos: number; pagoEm: string | null } | null;
};

/**
 * Comissão do mês por profissional, a partir das regras ativas:
 * - aula dada = aula de turma da professora com ao menos uma presença marcada como presente;
 * - atendimento realizado; o "valor do atendimento" para percentual é a cobrança avulsa dele, ou
 *   o valor do pacote dividido pelas sessões quando desconta de pacote.
 */
export async function comissoesDoMes(db: Db, mes: string): Promise<LinhaComissao[]> {
  const { de, ate } = limitesDoMes(mes);
  const regras = await listarRegras(db);
  const pagas = await db
    .select({ id: despesas.id, comissaoDe: despesas.comissaoDe, valor: despesas.valorCentavos, pagoEm: despesas.pagoEm })
    .from(despesas)
    .where(and(eq(despesas.competencia, de), isNotNull(despesas.comissaoDe), isNull(despesas.canceladaEm)));
  const porProf = new Map<string, LinhaComissao>();
  const linha = (id: string, nome: string) => {
    let l = porProf.get(id);
    if (!l) {
      const p = pagas.find((x) => x.comissaoDe === id);
      l = { profissionalId: id, profissionalNome: nome, aulas: 0, atendimentos: 0, valorCentavos: 0, paga: p ? { despesaId: p.id, valorCentavos: p.valor, pagoEm: p.pagoEm } : null };
      porProf.set(id, l);
    }
    return l;
  };
  for (const r of regras) {
    const l = linha(r.profissionalId, r.profissionalNome);
    if (r.base === "aula") {
      const [{ n }] = await db
        .select({ n: sql<number>`count(DISTINCT ${aulas.id})::int` })
        .from(aulas)
        .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
        .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
        .innerJoin(presencas, and(eq(presencas.aulaId, aulas.id), eq(presencas.status, "presente")))
        .where(and(eq(turmas.professoraId, r.profissionalId), gte(aulas.data, de), lte(aulas.data, ate)));
      l.aulas = n;
      l.valorCentavos += n * r.valor;
    } else {
      const rs = await db
        .select({
          id: atendimentos.id,
          avulso: cobrancas.valorCentavos,
          pacoteValor: pacotes.valorCentavos,
          pacoteSessoes: pacotes.sessoes,
        })
        .from(atendimentos)
        .leftJoin(cobrancas, and(eq(cobrancas.atendimentoId, atendimentos.id), isNull(cobrancas.canceladaEm)))
        .leftJoin(pacotes, eq(pacotes.id, atendimentos.pacoteId))
        .where(and(eq(atendimentos.profissionalId, r.profissionalId), eq(atendimentos.status, "realizado"), gte(atendimentos.data, de), lte(atendimentos.data, ate)));
      l.atendimentos = rs.length;
      for (const a of rs) {
        if (r.tipo === "fixo") l.valorCentavos += r.valor;
        else {
          const base = a.avulso ?? (a.pacoteValor !== null && a.pacoteSessoes ? Math.round(a.pacoteValor / a.pacoteSessoes) : 0);
          l.valorCentavos += Math.round((base * r.valor) / 10000);
        }
      }
    }
  }
  return [...porProf.values()].sort((a, b) => a.profissionalNome.localeCompare(b.profissionalNome));
}

/** Paga a comissão do mês: vira despesa "Comissão" (uma por profissional e mês). */
export async function pagarComissao(db: Db, dados: unknown, hoje = hojeISO()): Promise<void> {
  const d = validar(
    z.object({
      profissionalId: z.string({ error: "Profissional inválida" }).pipe(z.uuid("Profissional inválida")),
      mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mês inválido"),
      valor: z.string({ error: "Valor inválido" }),
      pagoEm: dataISO("Data inválida"),
      forma: z.enum(FORMAS_RECEBIMENTO, { error: "Forma de pagamento inválida" }),
    }),
    dados,
  );
  const valor = centavos(d.valor);
  if (!valor) throw new Error("Valor inválido");
  if (d.pagoEm > somarDias(hoje, 1)) throw new Error("Data do pagamento no futuro");
  const [u] = await db.select({ nome: usuarios.nome }).from(usuarios).where(eq(usuarios.id, d.profissionalId));
  if (!u) throw new Error("Profissional inválida");
  const categoriaId = await categoriaComissao(db);
  const competencia = `${d.mes}-01`;
  const r = await db
    .insert(despesas)
    .values({
      descricao: `Comissão ${u.nome} · ${d.mes.slice(5)}/${d.mes.slice(0, 4)}`,
      categoriaId,
      centroCusto: "geral",
      valorCentavos: valor,
      vencimento: d.pagoEm,
      pagoEm: d.pagoEm,
      forma: d.forma,
      comissaoDe: d.profissionalId,
      competencia,
    })
    .onConflictDoNothing()
    .returning({ id: despesas.id });
  if (r.length === 0) throw new Error("Comissão do mês já paga");
}

// ---------- Painel do mês ----------

export type Painel = {
  recebidoPorForma: Record<FormaRecebimento, number>;
  recebidoPorCentro: Record<Centro, number>;
  recebidoTotal: number;
  despesasPorCategoria: { nome: string; valorCentavos: number }[];
  despesasTotal: number;
  comissoes: number;
  resultado: number;
  alunasPorForma: Record<FormaPagamento, number>;
};

/** Regime de caixa: entra o que foi recebido no mês e sai o que foi pago no mês. Estornos não contam. */
export async function painelDoMes(db: Db, mes: string, hoje = hojeISO()): Promise<Painel> {
  const { de, ate } = limitesDoMes(mes);
  const porForma = await db
    .select({ forma: pagamentos.forma, v: sql<number>`sum(${pagamentos.valorCentavos})::int` })
    .from(pagamentos)
    .where(and(gte(pagamentos.data, de), lte(pagamentos.data, ate), isNull(pagamentos.estornadoEm)))
    .groupBy(pagamentos.forma);
  const porCentro = await db
    .select({ centro: cobrancas.centroCusto, v: sql<number>`sum(${pagamentoCobrancas.valorCentavos})::int` })
    .from(pagamentoCobrancas)
    .innerJoin(pagamentos, eq(pagamentos.id, pagamentoCobrancas.pagamentoId))
    .innerJoin(cobrancas, eq(cobrancas.id, pagamentoCobrancas.cobrancaId))
    .where(and(gte(pagamentos.data, de), lte(pagamentos.data, ate), isNull(pagamentos.estornadoEm)))
    .groupBy(cobrancas.centroCusto);
  const porCategoria = await db
    .select({ nome: categoriasDespesa.nome, comissao: sql<boolean>`bool_or(${despesas.comissaoDe} IS NOT NULL)`, v: sql<number>`sum(${despesas.valorCentavos})::int` })
    .from(despesas)
    .innerJoin(categoriasDespesa, eq(categoriasDespesa.id, despesas.categoriaId))
    .where(and(gte(despesas.pagoEm, de), lte(despesas.pagoEm, ate), isNull(despesas.canceladaEm)))
    .groupBy(categoriasDespesa.nome)
    .orderBy(sql`3 DESC`);
  const [{ com }] = await db
    .select({ com: sql<number>`coalesce(sum(${despesas.valorCentavos}), 0)::int` })
    .from(despesas)
    .where(and(gte(despesas.pagoEm, de), lte(despesas.pagoEm, ate), isNull(despesas.canceladaEm), isNotNull(despesas.comissaoDe)));

  const recebidoPorForma = Object.fromEntries(FORMAS_RECEBIMENTO.map((f) => [f, porForma.find((x) => x.forma === f)?.v ?? 0])) as Record<FormaRecebimento, number>;
  const recebidoPorCentro = Object.fromEntries(CENTROS.map((c) => [c, porCentro.find((x) => x.centro === c)?.v ?? 0])) as Record<Centro, number>;
  const recebidoTotal = Object.values(recebidoPorForma).reduce((s, v) => s + v, 0);
  const despesasTotal = porCategoria.reduce((s, x) => s + x.v, 0);
  return {
    recebidoPorForma,
    recebidoPorCentro,
    recebidoTotal,
    despesasPorCategoria: porCategoria.map((x) => ({ nome: x.nome, valorCentavos: x.v })),
    despesasTotal,
    comissoes: com,
    resultado: recebidoTotal - despesasTotal,
    alunasPorForma: await alunasPorForma(db, mes < hoje.slice(0, 7) ? ate : hoje),
  };
}

/** Alunas com matrícula ativa na data, pela forma do plano vigente (ou, sem plano, a da matrícula). */
export async function alunasPorForma(db: Db, data: string): Promise<Record<FormaPagamento, number>> {
  const rs = await db
    .selectDistinct({ clienteId: matriculas.clienteId, formaMatricula: matriculas.formaPagamento })
    .from(matriculas)
    .where(ativaEm(data));
  const ids = [...new Set(rs.map((r) => r.clienteId))];
  const planos = ids.length
    ? await db
        .select({ clienteId: planosCliente.clienteId, forma: planosCliente.formaPilates })
        .from(planosCliente)
        .where(and(inArray(planosCliente.clienteId, ids), lte(planosCliente.inicio, data), sql`(${planosCliente.fim} IS NULL OR ${planosCliente.fim} >= ${data})`))
    : [];
  const r = Object.fromEntries(FORMAS_PILATES.map((f) => [f, 0])) as Record<FormaPagamento, number>;
  for (const id of ids) {
    const forma = (planos.find((p) => p.clienteId === id)?.forma ?? rs.find((x) => x.clienteId === id)!.formaMatricula) as FormaPagamento;
    r[forma] += 1;
  }
  return r;
}

export { mesAnterior };

// ---------- CSV ----------

const celula = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Evita injeção de fórmula ao abrir no Excel; aspas duplicadas.
  const seguro = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${seguro.replace(/"/g, '""')}"`;
};
const valorCsv = (c: number) => (c / 100).toFixed(2).replace(".", ",");

/** CSV com ";" (padrão do Excel em pt-BR) e BOM para os acentos. */
export function paraCsv(cabecalho: string[], linhas: unknown[][]): string {
  return "﻿" + [cabecalho, ...linhas].map((l) => l.map(celula).join(";")).join("\r\n") + "\r\n";
}
export { valorCsv };
