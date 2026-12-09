import { randomUUID } from "node:crypto";
import { and, asc, eq, gte, isNotNull, isNull, lte, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { categoriasDespesa, despesas, despesasRecorrentes, usuarios } from "@/db/schema";
import { CENTROS, FORMAS_RECEBIMENTO, proximoMes } from "./cobrancas";
import { dataISO, hojeISO, somarDias } from "./datas";
import { centavos } from "./dinheiro";
import { violacaoUnica } from "./erros-db";
import { vencimentoNaCompetencia } from "./planos";

export type Categoria = typeof categoriasDespesa.$inferSelect;
export type Despesa = typeof despesas.$inferSelect;
export type Recorrente = typeof despesasRecorrentes.$inferSelect;
export type DespesaLinha = Despesa & { categoriaNome: string; situacao: "a_pagar" | "atrasada" | "paga" | "cancelada" };

const uuid = z.uuid();
const ehUuid = (s: unknown): s is string => typeof s === "string" && uuid.safeParse(s).success;

function validar<T>(schema: z.ZodType<T>, dados: unknown): T {
  const r = schema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues[0].message);
  return r.data;
}
const semVazios = (d: unknown) =>
  Object.fromEntries(Object.entries((d ?? {}) as Record<string, unknown>).filter(([, v]) => v !== "" && v !== undefined));
const valorTexto = (msg = "Valor inválido") =>
  z.string({ error: msg }).transform((s, ctx) => {
    const c = centavos(s);
    if (c === null || c === 0) {
      ctx.addIssue({ code: "custom", message: msg });
      return z.NEVER;
    }
    return c;
  });
const inteiro = (msg: string, min: number, max: number) => z.coerce.number({ error: msg }).int(msg).min(min, msg).max(max, msg);
const descricao = z.string({ error: "Informe a descrição" }).trim().min(1, "Informe a descrição").max(200, "Descrição muito longa");
const categoriaId = z.string({ error: "Categoria inválida" }).pipe(z.uuid("Categoria inválida"));
const centro = z.enum(CENTROS, { error: "Centro de custo inválido" });

// ---------- Categorias ----------

export async function listarCategorias(db: Db, incluirInativas = false): Promise<Categoria[]> {
  return db
    .select()
    .from(categoriasDespesa)
    .where(incluirInativas ? undefined : eq(categoriasDespesa.ativa, true))
    .orderBy(asc(categoriasDespesa.nome));
}

const nomeCategoria = z.string({ error: "Informe o nome" }).trim().min(1, "Informe o nome").max(60, "Nome muito longo");

export async function criarCategoria(db: Db, nome: unknown): Promise<void> {
  const n = validar(nomeCategoria, nome);
  try {
    await db.insert(categoriasDespesa).values({ nome: n });
  } catch (e) {
    if (violacaoUnica(e)) throw new Error("Categoria já existe");
    throw e;
  }
}

export async function renomearCategoria(db: Db, id: string, nome: unknown): Promise<void> {
  const n = validar(nomeCategoria, nome);
  if (!ehUuid(id)) throw new Error("Categoria inválida");
  try {
    await db.update(categoriasDespesa).set({ nome: n }).where(eq(categoriasDespesa.id, id));
  } catch (e) {
    if (violacaoUnica(e)) throw new Error("Categoria já existe");
    throw e;
  }
}

export async function definirCategoriaAtiva(db: Db, id: string, ativa: boolean): Promise<void> {
  if (!ehUuid(id)) throw new Error("Categoria inválida");
  await db.update(categoriasDespesa).set({ ativa }).where(eq(categoriasDespesa.id, id));
}

async function exigirCategoria(db: Db, id: string) {
  const [c] = await db.select().from(categoriasDespesa).where(eq(categoriasDespesa.id, id));
  if (!c || !c.ativa) throw new Error("Categoria inválida");
  return c;
}

/** Categoria usada no pagamento de comissões (criada se alguém a apagou do catálogo por renomear). */
export async function categoriaComissao(db: Db): Promise<string> {
  const [c] = await db.select({ id: categoriasDespesa.id }).from(categoriasDespesa).where(eq(categoriasDespesa.nome, "Comissão"));
  if (c) return c.id;
  const [n] = await db.insert(categoriasDespesa).values({ nome: "Comissão" }).onConflictDoNothing().returning({ id: categoriasDespesa.id });
  return n.id;
}

// ---------- Despesas ----------

const despesaSchema = z.object({
  descricao,
  categoriaId,
  centroCusto: centro,
  valor: valorTexto(),
  vencimento: dataISO("Vencimento inválido"),
  parcelas: inteiro("Número de parcelas inválido", 1, 48).optional(),
  pagaHoje: z.boolean().optional(),
  forma: z.enum(FORMAS_RECEBIMENTO, { error: "Forma de pagamento inválida" }).optional(),
  observacao: z.string().trim().max(500, "Observação muito longa").optional(),
});

/** Lança a despesa (a pagar) ou, com "parcelas", N despesas mensais (o valor informado é o total). */
export async function criarDespesa(db: Db, dados: unknown, hoje = hojeISO()): Promise<Despesa[]> {
  const d = validar(despesaSchema, semVazios(dados));
  await exigirCategoria(db, d.categoriaId);
  const n = d.parcelas ?? 1;
  if (d.pagaHoje && n > 1) throw new Error("Parcelada não pode ser lançada já paga");
  if (d.pagaHoje && !d.forma) throw new Error("Informe a forma de pagamento");
  if (d.valor < n) throw new Error("Valor inválido");
  const base = Math.floor(d.valor / n);
  const sobra = d.valor - base * n;
  const grupoId = n > 1 ? randomUUID() : null;
  const dia = Number(d.vencimento.slice(8));
  return db.transaction(async (tx) => {
    const r: Despesa[] = [];
    let mes = d.vencimento.slice(0, 7);
    for (let i = 0; i < n; i++, mes = proximoMes(mes)) {
      const [x] = await tx
        .insert(despesas)
        .values({
          descricao: n > 1 ? `${d.descricao} (${i + 1}/${n})` : d.descricao,
          categoriaId: d.categoriaId,
          centroCusto: d.centroCusto,
          valorCentavos: base + (i === 0 ? sobra : 0),
          vencimento: i === 0 ? d.vencimento : vencimentoNaCompetencia(mes, Math.min(dia, 28)),
          grupoId,
          parcela: n > 1 ? i + 1 : null,
          totalParcelas: n > 1 ? n : null,
          observacao: d.observacao || null,
          ...(d.pagaHoje && { pagoEm: hoje, forma: d.forma }),
        })
        .returning();
      r.push(x);
    }
    return r;
  });
}

const pagarSchema = z.object({
  pagoEm: dataISO("Data inválida"),
  forma: z.enum(FORMAS_RECEBIMENTO, { error: "Forma de pagamento inválida" }),
  valor: valorTexto().optional(), // valor final, se mudou (ex.: conta de luz)
});

export async function pagarDespesa(db: Db, id: string, dados: unknown, hoje = hojeISO()): Promise<void> {
  const d = validar(pagarSchema, semVazios(dados));
  if (d.pagoEm > somarDias(hoje, 1)) throw new Error("Data do pagamento no futuro");
  if (!ehUuid(id)) throw new Error("Despesa não encontrada");
  await db.transaction(async (tx) => {
    const [x] = await tx.select().from(despesas).where(eq(despesas.id, id)).for("update");
    if (!x) throw new Error("Despesa não encontrada");
    if (x.canceladaEm) throw new Error("Despesa cancelada");
    if (x.pagoEm) throw new Error("Despesa já paga");
    await tx
      .update(despesas)
      .set({ pagoEm: d.pagoEm, forma: d.forma, ...(d.valor && { valorCentavos: d.valor }) })
      .where(eq(despesas.id, id));
  });
}

/** Desfaz o "paga" (lançou errado). A despesa volta a ficar a pagar. */
export async function desfazerPagamentoDespesa(db: Db, id: string): Promise<void> {
  if (!ehUuid(id)) throw new Error("Despesa não encontrada");
  const r = await db
    .update(despesas)
    .set({ pagoEm: null, forma: null })
    .where(and(eq(despesas.id, id), isNotNull(despesas.pagoEm), isNull(despesas.comissaoDe)))
    .returning({ id: despesas.id });
  if (r.length === 0) throw new Error("Despesa não encontrada");
}

export async function cancelarDespesa(db: Db, id: string, motivo: unknown): Promise<void> {
  const m = validar(z.string({ error: "Informe o motivo" }).trim().min(1, "Informe o motivo").max(500, "Motivo muito longo"), motivo);
  if (!ehUuid(id)) throw new Error("Despesa não encontrada");
  await db.transaction(async (tx) => {
    const [x] = await tx.select().from(despesas).where(eq(despesas.id, id)).for("update");
    if (!x) throw new Error("Despesa não encontrada");
    if (x.canceladaEm) throw new Error("Despesa cancelada");
    if (x.pagoEm) throw new Error("Despesa paga: desfaça o pagamento antes");
    await tx.update(despesas).set({ canceladaEm: new Date(), motivoCancelamento: m }).where(eq(despesas.id, id));
  });
}

const situacao = (x: Despesa, hoje: string): DespesaLinha["situacao"] =>
  x.canceladaEm ? "cancelada" : x.pagoEm ? "paga" : x.vencimento < hoje ? "atrasada" : "a_pagar";

export async function listarDespesas(
  db: Db,
  f: { de?: string; ate?: string; situacao?: "a_pagar" | "pagas" | "atrasadas" | "canceladas"; pagasDe?: string; pagasAte?: string } = {},
  hoje = hojeISO(),
): Promise<DespesaLinha[]> {
  const w: (SQL | undefined)[] = [
    f.de ? gte(despesas.vencimento, f.de) : undefined,
    f.ate ? lte(despesas.vencimento, f.ate) : undefined,
    f.pagasDe ? gte(despesas.pagoEm, f.pagasDe) : undefined,
    f.pagasAte ? lte(despesas.pagoEm, f.pagasAte) : undefined,
  ];
  if (f.situacao === "a_pagar") w.push(isNull(despesas.pagoEm), isNull(despesas.canceladaEm));
  if (f.situacao === "atrasadas") w.push(isNull(despesas.pagoEm), isNull(despesas.canceladaEm), sql`${despesas.vencimento} < ${hoje}`);
  if (f.situacao === "pagas") w.push(isNotNull(despesas.pagoEm), isNull(despesas.canceladaEm));
  if (f.situacao === "canceladas") w.push(isNotNull(despesas.canceladaEm));
  const rs = await db
    .select({ d: despesas, categoriaNome: categoriasDespesa.nome })
    .from(despesas)
    .innerJoin(categoriasDespesa, eq(categoriasDespesa.id, despesas.categoriaId))
    .where(and(...w))
    .orderBy(asc(despesas.vencimento), asc(despesas.descricao))
    .limit(1000);
  return rs.map((r) => ({ ...r.d, categoriaNome: r.categoriaNome, situacao: situacao(r.d, hoje) }));
}

// ---------- Contas fixas (recorrentes) ----------

const recorrenteSchema = z.object({
  descricao,
  categoriaId,
  centroCusto: centro,
  valor: valorTexto(),
  dia: inteiro("Dia inválido", 1, 28),
  inicio: dataISO("Data de início inválida"),
  fim: dataISO("Data de fim inválida").optional(),
});

export async function criarRecorrente(db: Db, dados: unknown, hoje = hojeISO()): Promise<Recorrente> {
  const d = validar(recorrenteSchema, semVazios(dados));
  if (d.fim && d.fim < d.inicio) throw new Error("Data de fim inválida");
  await exigirCategoria(db, d.categoriaId);
  const [r] = await db
    .insert(despesasRecorrentes)
    .values({ descricao: d.descricao, categoriaId: d.categoriaId, centroCusto: d.centroCusto, valorCentavos: d.valor, dia: d.dia, inicio: d.inicio, fim: d.fim ?? null })
    .returning();
  await gerarContasFixas(db, hoje);
  return r;
}

export async function encerrarRecorrente(db: Db, id: string): Promise<void> {
  if (!ehUuid(id)) throw new Error("Conta fixa não encontrada");
  await db.update(despesasRecorrentes).set({ ativa: false }).where(eq(despesasRecorrentes.id, id));
}

export async function listarRecorrentes(db: Db): Promise<(Recorrente & { categoriaNome: string })[]> {
  const rs = await db
    .select({ r: despesasRecorrentes, categoriaNome: categoriasDespesa.nome })
    .from(despesasRecorrentes)
    .innerJoin(categoriasDespesa, eq(categoriasDespesa.id, despesasRecorrentes.categoriaId))
    .orderBy(asc(despesasRecorrentes.dia), asc(despesasRecorrentes.descricao));
  return rs.map((x) => ({ ...x.r, categoriaNome: x.categoriaNome }));
}

/** Gera as contas fixas que vencem até 30 dias à frente. Idempotente (uma por conta e vencimento). */
export async function gerarContasFixas(db: Db, hoje = hojeISO()): Promise<number> {
  const ate = somarDias(hoje, 30);
  const lista = await db.select().from(despesasRecorrentes).where(and(eq(despesasRecorrentes.ativa, true), lte(despesasRecorrentes.inicio, ate)));
  let n = 0;
  for (const r of lista) {
    for (let mes = r.inicio.slice(0, 7); mes <= ate.slice(0, 7); mes = proximoMes(mes)) {
      const venc = vencimentoNaCompetencia(mes, r.dia);
      if (venc < r.inicio || venc > ate) continue;
      if (r.fim && venc > r.fim) break;
      const x = await db
        .insert(despesas)
        .values({ descricao: r.descricao, categoriaId: r.categoriaId, centroCusto: r.centroCusto, valorCentavos: r.valorCentavos, vencimento: venc, recorrenteId: r.id })
        .onConflictDoNothing()
        .returning({ id: despesas.id });
      n += x.length;
    }
  }
  return n;
}

export async function nomeDoUsuario(db: Db, id: string): Promise<string | null> {
  if (!ehUuid(id)) return null;
  const [u] = await db.select({ nome: usuarios.nome }).from(usuarios).where(eq(usuarios.id, id));
  return u?.nome ?? null;
}
