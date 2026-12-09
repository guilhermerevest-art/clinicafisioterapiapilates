import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, lte, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { cobrancas, clientes, configuracoes, pagamentoCobrancas, pagamentos } from "@/db/schema";
import { dataISO, hojeISO, somarDias } from "./datas";
import { centavos } from "./dinheiro";
import { semAcento } from "./texto";
import type { Tx } from "./travas";

export const FORMAS_RECEBIMENTO = ["dinheiro", "pix", "cartao_debito", "cartao_credito", "transferencia", "boleto"] as const;
export type FormaRecebimento = (typeof FORMAS_RECEBIMENTO)[number];
export const ROTULO_FORMA_RECEBIMENTO: Record<FormaRecebimento, string> = {
  dinheiro: "Dinheiro",
  pix: "Pix",
  cartao_debito: "Cartão de débito",
  cartao_credito: "Cartão de crédito",
  transferencia: "Transferência",
  boleto: "Boleto",
};

export const ORIGENS = ["mensalidade", "pacote", "atendimento", "manual"] as const;
export type Origem = (typeof ORIGENS)[number];
export const ROTULO_ORIGEM: Record<Origem, string> = {
  mensalidade: "Mensalidade",
  pacote: "Pacote de fisio",
  atendimento: "Atendimento avulso",
  manual: "Avulsa",
};

export const CENTROS = ["pilates", "fisio", "geral"] as const;
export type Centro = (typeof CENTROS)[number];
export const ROTULO_CENTRO: Record<Centro, string> = { pilates: "Pilates", fisio: "Fisio", geral: "Geral" };

export type StatusCobranca = "em_aberto" | "parcial" | "pago" | "cancelada";
export const ROTULO_STATUS_COBRANCA: Record<StatusCobranca | "atrasada", string> = {
  em_aberto: "Em aberto",
  parcial: "Parcial",
  pago: "Paga",
  cancelada: "Cancelada",
  atrasada: "Em atraso",
};

export type Cobranca = typeof cobrancas.$inferSelect;
export type CobrancaLinha = Cobranca & {
  clienteNome: string;
  pagoCentavos: number;
  devidoCentavos: number; // valor − desconto
  saldoCentavos: number; // devido − pago (0 se cancelada)
  status: StatusCobranca;
  atrasada: boolean;
  diasAtraso: number;
};
export type Pagamento = typeof pagamentos.$inferSelect;

const uuid = z.uuid();
const ehUuid = (s: unknown): s is string => typeof s === "string" && uuid.safeParse(s).success;

function validar<T>(schema: z.ZodType<T>, dados: unknown): T {
  const r = schema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues[0].message);
  return r.data;
}

const valorTexto = (msg = "Valor inválido") =>
  z.string({ error: msg }).transform((s, ctx) => {
    const c = centavos(s);
    if (c === null) {
      ctx.addIssue({ code: "custom", message: msg });
      return z.NEVER;
    }
    return c;
  });

/** Soma paga por pagamentos não estornados. Nomes qualificados à mão: num select de uma tabela só o Drizzle omite a tabela. */
export const pagoSql = sql<number>`coalesce((
  SELECT sum(pc.valor_centavos) FROM pagamento_cobrancas pc
  INNER JOIN pagamentos pg ON pg.id = pc.pagamento_id
  WHERE pc.cobranca_id = "cobrancas"."id" AND pg.estornado_em IS NULL
), 0)::int`;

const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);

export function completar(c: Cobranca & { clienteNome: string; pagoCentavos: number }, hoje = hojeISO()): CobrancaLinha {
  const devido = c.valorCentavos - c.descontoCentavos;
  const status: StatusCobranca = c.canceladaEm ? "cancelada" : c.pagoCentavos >= devido ? "pago" : c.pagoCentavos > 0 ? "parcial" : "em_aberto";
  const aberta = status === "em_aberto" || status === "parcial";
  const atrasada = aberta && c.vencimento < hoje;
  return {
    ...c,
    devidoCentavos: devido,
    saldoCentavos: aberta ? devido - c.pagoCentavos : 0,
    status,
    atrasada,
    diasAtraso: atrasada ? diasEntre(c.vencimento, hoje) : 0,
  };
}

function consulta(db: Db | Tx) {
  return db
    .select({ c: cobrancas, clienteNome: clientes.nome, pagoCentavos: pagoSql })
    .from(cobrancas)
    .innerJoin(clientes, eq(clientes.id, cobrancas.clienteId));
}

const abertaSql = sql`${cobrancas.canceladaEm} IS NULL AND ${pagoSql} < ${cobrancas.valorCentavos} - ${cobrancas.descontoCentavos}`;

export type FiltroCobrancas = {
  status?: StatusCobranca | "atrasada" | "abertas";
  de?: string;
  ate?: string;
  clienteId?: string;
  origem?: Origem;
  busca?: string;
  limite?: number;
};

export async function listarCobrancas(db: Db, f: FiltroCobrancas = {}, hoje = hojeISO()): Promise<CobrancaLinha[]> {
  const w: (SQL | undefined)[] = [];
  if (f.de) w.push(gte(cobrancas.vencimento, f.de));
  if (f.ate) w.push(lte(cobrancas.vencimento, f.ate));
  if (f.clienteId !== undefined) w.push(ehUuid(f.clienteId) ? eq(cobrancas.clienteId, f.clienteId) : sql`false`);
  if (f.origem) w.push(eq(cobrancas.origem, f.origem));
  if (f.busca?.trim()) w.push(ilike(clientes.nomeBusca, `%${semAcento(f.busca.trim()).replace(/[\\%_]/g, "\\$&")}%`));
  if (f.status === "cancelada") w.push(isNotNull(cobrancas.canceladaEm));
  else if (f.status === "pago") w.push(and(isNull(cobrancas.canceladaEm), sql`${pagoSql} >= ${cobrancas.valorCentavos} - ${cobrancas.descontoCentavos}`));
  else if (f.status === "parcial") w.push(and(abertaSql, sql`${pagoSql} > 0`));
  else if (f.status === "em_aberto") w.push(and(abertaSql, sql`${pagoSql} = 0`));
  else if (f.status === "abertas") w.push(abertaSql);
  else if (f.status === "atrasada") w.push(and(abertaSql, lt(cobrancas.vencimento, hoje)));
  const rs = await consulta(db)
    .where(and(...w))
    .orderBy(asc(cobrancas.vencimento), asc(clientes.nome))
    .limit(f.limite ?? 500);
  return rs.map((r) => completar({ ...r.c, clienteNome: r.clienteNome, pagoCentavos: r.pagoCentavos }, hoje));
}

export async function buscarCobranca(db: Db | Tx, id: string, hoje = hojeISO()): Promise<CobrancaLinha | null> {
  if (!ehUuid(id)) return null;
  const [r] = await consulta(db).where(eq(cobrancas.id, id));
  return r ? completar({ ...r.c, clienteNome: r.clienteNome, pagoCentavos: r.pagoCentavos }, hoje) : null;
}

// ---------- Cobrança manual, edição e cancelamento ----------

const manualSchema = z.object({
  clienteId: z.string({ error: "Cliente não encontrado" }).pipe(z.uuid("Cliente não encontrado")),
  descricao: z.string({ error: "Informe a descrição" }).trim().min(1, "Informe a descrição").max(200, "Descrição muito longa"),
  valor: valorTexto(),
  desconto: valorTexto("Desconto inválido").optional(),
  vencimento: dataISO("Vencimento inválido"),
  centroCusto: z.enum(CENTROS, { error: "Centro de custo inválido" }),
  observacao: z.string().trim().max(500, "Observação muito longa").optional(),
});

const semVazios = (d: unknown) =>
  Object.fromEntries(Object.entries((d ?? {}) as Record<string, unknown>).filter(([, v]) => v !== "" && v !== undefined));

function checarValores(valor: number, desconto: number) {
  if (valor <= 0) throw new Error("Valor inválido");
  if (desconto >= valor) throw new Error("Desconto maior que o valor");
}

export async function criarCobrancaManual(db: Db, dados: unknown): Promise<Cobranca> {
  const d = validar(manualSchema, semVazios(dados));
  const desconto = d.desconto ?? 0;
  checarValores(d.valor, desconto);
  const [c] = await db.select({ id: clientes.id }).from(clientes).where(eq(clientes.id, d.clienteId));
  if (!c) throw new Error("Cliente não encontrado");
  const [x] = await db
    .insert(cobrancas)
    .values({
      clienteId: d.clienteId,
      descricao: d.descricao,
      origem: "manual",
      centroCusto: d.centroCusto,
      valorCentavos: d.valor,
      descontoCentavos: desconto,
      vencimento: d.vencimento,
      observacao: d.observacao || null,
    })
    .returning();
  return x;
}

const edicaoSchema = z.object({
  descricao: z.string({ error: "Informe a descrição" }).trim().min(1, "Informe a descrição").max(200, "Descrição muito longa"),
  valor: valorTexto(),
  desconto: valorTexto("Desconto inválido").optional(),
  vencimento: dataISO("Vencimento inválido"),
  observacao: z.string().trim().max(500, "Observação muito longa").optional(),
});

/** Só cobrança em aberto (sem pagamento) e não cancelada; ligada ao Asaas não muda aqui (mudaria só de um lado). */
export async function editarCobranca(db: Db, id: string, dados: unknown): Promise<void> {
  const d = validar(edicaoSchema, semVazios(dados));
  const desconto = d.desconto ?? 0;
  checarValores(d.valor, desconto);
  await db.transaction(async (tx) => {
    const c = await travarCobranca(tx, id);
    if (c.status !== "em_aberto") throw new Error("Só dá para editar cobrança em aberto");
    if (c.asaasPagamentoId) throw new Error("Cobrança do Asaas: altere pelo Asaas");
    await tx
      .update(cobrancas)
      .set({ descricao: d.descricao, valorCentavos: d.valor, descontoCentavos: desconto, vencimento: d.vencimento, observacao: d.observacao || null })
      .where(eq(cobrancas.id, id));
  });
}

async function travarCobranca(tx: Tx, id: string): Promise<CobrancaLinha> {
  if (!ehUuid(id)) throw new Error("Cobrança não encontrada");
  const [t] = await tx.select({ id: cobrancas.id }).from(cobrancas).where(eq(cobrancas.id, id)).for("update");
  if (!t) throw new Error("Cobrança não encontrada");
  return (await buscarCobranca(tx, id))!;
}

const motivo = (msg = "Informe o motivo") => z.string({ error: msg }).trim().min(1, msg).max(500, "Motivo muito longo");

/** Cancela (nunca apaga). Com pagamento, estorne antes. */
export async function cancelarCobranca(db: Db | Tx, id: string, motivoCancelamento: unknown): Promise<void> {
  const m = validar(motivo(), motivoCancelamento);
  const fazer = async (tx: Tx) => {
    const c = await travarCobranca(tx, id);
    if (c.status === "cancelada") throw new Error("Cobrança já cancelada");
    if (c.pagoCentavos > 0) throw new Error("Cobrança com pagamento: estorne o pagamento antes");
    await tx.update(cobrancas).set({ canceladaEm: new Date(), motivoCancelamento: m }).where(eq(cobrancas.id, id));
  };
  if ("rollback" in db) await fazer(db as Tx);
  else await (db as Db).transaction(fazer);
}

// ---------- Pagamentos ----------

const pagamentoSchema = z.object({
  clienteId: z.string({ error: "Cliente não encontrado" }).pipe(z.uuid("Cliente não encontrado")),
  valor: valorTexto(),
  data: dataISO("Data inválida"),
  forma: z.enum(FORMAS_RECEBIMENTO, { error: "Forma de pagamento inválida" }),
  observacao: z.string().trim().max(500, "Observação muito longa").optional(),
  cobrancaIds: z.array(z.string()).min(1, "Escolha ao menos uma cobrança"),
});

/**
 * Registra um recebimento e distribui o valor pelas cobranças escolhidas, da que vence primeiro à última.
 * Pode ser parcial; não pode passar do total devido (não há crédito em conta).
 */
export async function registrarPagamento(
  db: Db | Tx,
  dados: unknown,
  extra: { registradoPor?: string | null; asaasPagamentoId?: string | null; hoje?: string } = {},
): Promise<Pagamento> {
  const d = validar(pagamentoSchema, semVazios(dados));
  if (d.data > somarDias(extra.hoje ?? hojeISO(), 1)) throw new Error("Data do pagamento no futuro");
  const ids = [...new Set(d.cobrancaIds)];
  if (!ids.every(ehUuid)) throw new Error("Cobrança não encontrada");
  const fazer = async (tx: Tx) => {
    const lista: CobrancaLinha[] = [];
    for (const id of [...ids].sort()) lista.push(await travarCobranca(tx, id));
    if (lista.some((c) => c.clienteId !== d.clienteId)) throw new Error("Cobrança de outro cliente");
    if (lista.some((c) => c.status === "cancelada" || c.status === "pago")) throw new Error("Cobrança já quitada ou cancelada");
    const total = lista.reduce((s, c) => s + c.saldoCentavos, 0);
    if (d.valor > total) throw new Error("Valor maior que o devido");
    const [p] = await tx
      .insert(pagamentos)
      .values({
        clienteId: d.clienteId,
        valorCentavos: d.valor,
        data: d.data,
        forma: d.forma,
        observacao: d.observacao || null,
        registradoPor: extra.registradoPor ?? null,
        asaasPagamentoId: extra.asaasPagamentoId ?? null,
      })
      .returning();
    let resto = d.valor;
    for (const c of lista.sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0))) {
      if (resto === 0) break;
      const parte = Math.min(resto, c.saldoCentavos);
      await tx.insert(pagamentoCobrancas).values({ pagamentoId: p.id, cobrancaId: c.id, valorCentavos: parte });
      resto -= parte;
    }
    return p;
  };
  return "rollback" in db ? fazer(db as Tx) : (db as Db).transaction(fazer);
}

export async function estornarPagamento(db: Db | Tx, id: string, motivoEstorno: unknown): Promise<void> {
  const m = validar(motivo(), motivoEstorno);
  if (!ehUuid(id)) throw new Error("Pagamento não encontrado");
  const fazer = async (tx: Tx) => {
    const [p] = await tx.select().from(pagamentos).where(eq(pagamentos.id, id)).for("update");
    if (!p) throw new Error("Pagamento não encontrado");
    if (p.estornadoEm) throw new Error("Pagamento já estornado");
    await tx.update(pagamentos).set({ estornadoEm: new Date(), motivoEstorno: m }).where(eq(pagamentos.id, id));
  };
  if ("rollback" in db) await fazer(db as Tx);
  else await (db as Db).transaction(fazer);
}

export type PagamentoLinha = Pagamento & { clienteNome: string; cobrancas: { id: string; descricao: string; valorCentavos: number }[] };

export async function listarPagamentos(
  db: Db,
  f: { clienteId?: string; de?: string; ate?: string; id?: string } = {},
): Promise<PagamentoLinha[]> {
  if ((f.clienteId !== undefined && !ehUuid(f.clienteId)) || (f.id !== undefined && !ehUuid(f.id))) return [];
  const ps = await db
    .select({ p: pagamentos, clienteNome: clientes.nome })
    .from(pagamentos)
    .innerJoin(clientes, eq(clientes.id, pagamentos.clienteId))
    .where(
      and(
        f.id ? eq(pagamentos.id, f.id) : undefined,
        f.clienteId ? eq(pagamentos.clienteId, f.clienteId) : undefined,
        f.de ? gte(pagamentos.data, f.de) : undefined,
        f.ate ? lte(pagamentos.data, f.ate) : undefined,
      ),
    )
    .orderBy(desc(pagamentos.data), desc(pagamentos.criadoEm))
    .limit(500);
  if (ps.length === 0) return [];
  const alocs = await db
    .select({ pagamentoId: pagamentoCobrancas.pagamentoId, id: cobrancas.id, descricao: cobrancas.descricao, valorCentavos: pagamentoCobrancas.valorCentavos })
    .from(pagamentoCobrancas)
    .innerJoin(cobrancas, eq(cobrancas.id, pagamentoCobrancas.cobrancaId))
    .where(inArray(pagamentoCobrancas.pagamentoId, ps.map((x) => x.p.id)));
  return ps.map((x) => ({
    ...x.p,
    clienteNome: x.clienteNome,
    cobrancas: alocs.filter((a) => a.pagamentoId === x.p.id).map(({ id, descricao, valorCentavos }) => ({ id, descricao, valorCentavos })),
  }));
}

// ---------- Relatórios ----------

export type Inadimplente = { clienteId: string; clienteNome: string; cobrancas: number; totalCentavos: number; diasAtraso: number };

export async function inadimplentes(db: Db, hoje = hojeISO()): Promise<Inadimplente[]> {
  const atrasadas = await listarCobrancas(db, { status: "atrasada", limite: 5000 }, hoje);
  const porCliente = new Map<string, Inadimplente>();
  for (const c of atrasadas) {
    const i = porCliente.get(c.clienteId) ?? { clienteId: c.clienteId, clienteNome: c.clienteNome, cobrancas: 0, totalCentavos: 0, diasAtraso: 0 };
    i.cobrancas += 1;
    i.totalCentavos += c.saldoCentavos;
    i.diasAtraso = Math.max(i.diasAtraso, c.diasAtraso);
    porCliente.set(c.clienteId, i);
  }
  return [...porCliente.values()].sort((a, b) => b.diasAtraso - a.diasAtraso || b.totalCentavos - a.totalCentavos);
}

export type ResumoMes = { recebidoCentavos: number; aReceberCentavos: number; emAtrasoCentavos: number };

/** mes = "AAAA-MM". Recebido no mês (pagamentos não estornados), a receber (vence no mês, aberto) e em atraso (todo o atrasado até hoje). */
export async function resumoDoMes(db: Db, mes: string, hoje = hojeISO()): Promise<ResumoMes> {
  const de = `${mes}-01`;
  const ate = somarDias(`${proximoMes(mes)}-01`, -1);
  const [{ recebido }] = await db
    .select({ recebido: sql<number>`coalesce(sum(${pagamentos.valorCentavos}), 0)::int` })
    .from(pagamentos)
    .where(and(gte(pagamentos.data, de), lte(pagamentos.data, ate), isNull(pagamentos.estornadoEm)));
  const doMes = await listarCobrancas(db, { status: "abertas", de, ate, limite: 5000 }, hoje);
  const atrasadas = await listarCobrancas(db, { status: "atrasada", limite: 5000 }, hoje);
  return {
    recebidoCentavos: recebido,
    aReceberCentavos: doMes.reduce((s, c) => s + c.saldoCentavos, 0),
    emAtrasoCentavos: atrasadas.reduce((s, c) => s + c.saldoCentavos, 0),
  };
}

export const proximoMes = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
};
export const mesAnterior = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
};

// ---------- Multa e juros (padrão desligado) ----------

const CHAVE_MULTA = "financeiro_multa_pct";
const CHAVE_JUROS = "financeiro_juros_mes_pct";

export async function multaEJuros(db: Db): Promise<{ multaPct: number; jurosMesPct: number }> {
  const rs = await db.select().from(configuracoes).where(inArray(configuracoes.chave, [CHAVE_MULTA, CHAVE_JUROS]));
  const v = (k: string) => Number(rs.find((r) => r.chave === k)?.valor ?? 0) || 0;
  return { multaPct: v(CHAVE_MULTA), jurosMesPct: v(CHAVE_JUROS) };
}

const pct = (max: number) =>
  z.string().trim().transform((s, ctx) => {
    const n = s === "" ? 0 : Number(s.replace(",", "."));
    if (!Number.isFinite(n) || n < 0 || n > max) {
      ctx.addIssue({ code: "custom", message: "Percentual inválido" });
      return z.NEVER;
    }
    return Math.round(n * 100) / 100;
  });

export async function definirMultaEJuros(db: Db, dados: unknown): Promise<void> {
  const d = validar(z.object({ multa: pct(2), juros: pct(1) }), dados); // CDC: multa até 2%; juros de mora 1% ao mês
  for (const [chave, valor] of [[CHAVE_MULTA, d.multa], [CHAVE_JUROS, d.juros]] as const) {
    await db.insert(configuracoes).values({ chave, valor: String(valor) }).onConflictDoUpdate({ target: configuracoes.chave, set: { valor: String(valor) } });
  }
}

/** Saldo com multa e juros simples pro rata dia, para exibir. Não muda a cobrança. */
export function saldoAtualizado(c: CobrancaLinha, mj: { multaPct: number; jurosMesPct: number }): number {
  if (!c.atrasada) return c.saldoCentavos;
  const multa = (c.saldoCentavos * mj.multaPct) / 100;
  const juros = (c.saldoCentavos * mj.jurosMesPct * c.diasAtraso) / 3000;
  return Math.round(c.saldoCentavos + multa + juros);
}
