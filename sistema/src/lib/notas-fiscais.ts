import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { clientes, cobrancas, configuracoes, notasFiscais, pagamentoCobrancas, pagamentos } from "@/db/schema";
import { type Api, ErroAsaas, garantirClienteAsaas } from "./asaas";
import { hojeISO } from "./datas";
import { logarErro } from "./erros-db";
import type { Tx } from "./travas";

/**
 * Nota fiscal de serviço (NFS-e) emitida pelo Asaas. Os dados da empresa (CNPJ, inscrição municipal, regime,
 * certificado) ficam no painel do Asaas; aqui só o que vai em cada nota (serviço, descrição e ISS).
 * Com a emissão automática ligada, todo pagamento recebido a partir da data em que ela foi ligada ganha uma nota.
 */
export const STATUS_NOTA = ["pendente", "agendada", "autorizada", "erro", "cancelando", "cancelada"] as const;
export type StatusNota = (typeof STATUS_NOTA)[number];
export const ROTULO_STATUS_NOTA: Record<StatusNota, string> = {
  pendente: "Na fila",
  agendada: "Enviada à prefeitura",
  autorizada: "Emitida",
  erro: "Com erro",
  cancelando: "Cancelando",
  cancelada: "Cancelada",
};

export type ConfigNota = {
  ligada: boolean;
  desde: string | null;
  servicoId: string;
  servicoCodigo: string;
  servicoNome: string;
  descricao: string;
  issPct: number;
  retemIss: boolean;
};

const CHAVES = {
  ligada: "nfse_ligada",
  desde: "nfse_desde",
  servicoId: "nfse_servico_id",
  servicoCodigo: "nfse_servico_codigo",
  servicoNome: "nfse_servico_nome",
  descricao: "nfse_descricao",
  issPct: "nfse_iss",
  retemIss: "nfse_retem_iss",
} as const;

const DESCRICAO_PADRAO = "Serviços de fisioterapia e Pilates";

export async function configNota(db: Db | Tx): Promise<ConfigNota> {
  const rs = await db.select().from(configuracoes).where(inArray(configuracoes.chave, Object.values(CHAVES)));
  const v = (k: keyof typeof CHAVES) => rs.find((r) => r.chave === CHAVES[k])?.valor;
  return {
    ligada: v("ligada") === "1",
    desde: v("desde") ?? null,
    servicoId: v("servicoId") ?? "",
    servicoCodigo: v("servicoCodigo") ?? "",
    servicoNome: v("servicoNome") ?? "",
    descricao: v("descricao") ?? DESCRICAO_PADRAO,
    issPct: Number(v("issPct") ?? "0"),
    retemIss: v("retemIss") === "1",
  };
}

const configSchema = z
  .object({
    ligada: z.boolean(),
    servicoId: z.string().trim().max(60, "Serviço inválido"),
    servicoCodigo: z.string().trim().max(30, "Código do serviço inválido"),
    servicoNome: z.string().trim().max(200, "Nome do serviço muito longo"),
    descricao: z.string().trim().min(3, "Escreva a descrição da nota").max(500, "Descrição muito longa"),
    issPct: z
      .string()
      .trim()
      .transform((s) => Number((s || "0").replace(",", ".")))
      .refine((n) => Number.isFinite(n) && n >= 0 && n <= 5, "ISS deve ficar entre 0 e 5%"),
    retemIss: z.boolean(),
  })
  .refine((d) => !d.ligada || ((d.servicoId || d.servicoCodigo) && d.servicoNome), "Para ligar, informe o serviço municipal (código ou ID) e o nome");

export async function definirConfigNota(db: Db, dados: unknown, hoje = hojeISO()): Promise<void> {
  const r = configSchema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues[0].message);
  const d = r.data;
  const atual = await configNota(db);
  const valores: Record<string, string> = {
    [CHAVES.ligada]: d.ligada ? "1" : "0",
    [CHAVES.servicoId]: d.servicoId,
    [CHAVES.servicoCodigo]: d.servicoCodigo,
    [CHAVES.servicoNome]: d.servicoNome,
    [CHAVES.descricao]: d.descricao,
    [CHAVES.issPct]: String(d.issPct),
    [CHAVES.retemIss]: d.retemIss ? "1" : "0",
  };
  // Ao ligar, só pagamentos daqui em diante entram (o passado não vira nota sozinho).
  if (d.ligada && !atual.ligada) valores[CHAVES.desde] = hoje;
  await db.transaction(async (tx) => {
    for (const [chave, valor] of Object.entries(valores)) {
      await tx.insert(configuracoes).values({ chave, valor }).onConflictDoUpdate({ target: configuracoes.chave, set: { valor } });
    }
  });
}

const reais = (centavos: number) => Math.round(centavos) / 100;
const uuidOk = (id: string) => z.uuid().safeParse(id).success;

/** Pagamentos sem nota (não estornados), a partir de uma data. */
export async function pagamentosSemNota(db: Db, desde: string, limite = 50) {
  return db
    .select({ id: pagamentos.id, clienteId: pagamentos.clienteId, clienteNome: clientes.nome, valorCentavos: pagamentos.valorCentavos, data: pagamentos.data })
    .from(pagamentos)
    .innerJoin(clientes, eq(clientes.id, pagamentos.clienteId))
    .leftJoin(notasFiscais, eq(notasFiscais.pagamentoId, pagamentos.id))
    .where(and(isNull(pagamentos.estornadoEm), isNull(notasFiscais.id), gte(pagamentos.data, desde)))
    .orderBy(pagamentos.data)
    .limit(limite);
}

/**
 * Agenda no Asaas a nota de um pagamento. Cria a linha local (uma por pagamento) e tenta de novo se a anterior deu
 * erro. Pagamento que veio do Asaas fica ligado à cobrança de lá; os demais (dinheiro, Pix direto) saem como nota
 * avulsa para o cliente. Erro do Asaas fica gravado na nota, sem estourar.
 */
export async function emitirNota(db: Db, api: Api, pagamentoId: string, hoje = hojeISO()): Promise<StatusNota> {
  if (!uuidOk(pagamentoId)) throw new Error("Pagamento não encontrado");
  const cfg = await configNota(db);
  if (!cfg.servicoNome || !(cfg.servicoId || cfg.servicoCodigo)) throw new Error("Configure a nota fiscal antes de emitir");
  const [p] = await db.select().from(pagamentos).where(eq(pagamentos.id, pagamentoId));
  if (!p) throw new Error("Pagamento não encontrado");
  if (p.estornadoEm) throw new Error("Pagamento estornado");

  // Reserva a nota: duas rodadas ao mesmo tempo não emitem duas vezes.
  const [nova] = await db
    .insert(notasFiscais)
    .values({ pagamentoId: p.id, clienteId: p.clienteId, valorCentavos: p.valorCentavos })
    .onConflictDoUpdate({
      target: notasFiscais.pagamentoId,
      set: { status: "pendente", erro: null, atualizadoEm: new Date() },
      setWhere: sql`${notasFiscais.status} IN ('erro','cancelada') AND ${notasFiscais.asaasNotaId} IS NULL`,
    })
    .returning({ id: notasFiscais.id });
  if (!nova) throw new Error("Este pagamento já tem nota");

  const falhar = async (erro: string): Promise<StatusNota> => {
    await db.update(notasFiscais).set({ status: "erro", erro, atualizadoEm: new Date() }).where(eq(notasFiscais.id, nova.id));
    return "erro";
  };
  try {
    const referentes = await db
      .select({ descricao: cobrancas.descricao })
      .from(pagamentoCobrancas)
      .innerJoin(cobrancas, eq(cobrancas.id, pagamentoCobrancas.cobrancaId))
      .where(eq(pagamentoCobrancas.pagamentoId, p.id));
    const origem = p.asaasPagamentoId ? { payment: p.asaasPagamentoId } : { customer: await garantirClienteAsaas(db, p.clienteId, api) };
    const r = await api("POST", "/invoices", {
      ...origem,
      serviceDescription: [cfg.descricao, ...referentes.map((x) => x.descricao)].join(" · ").slice(0, 1000),
      observations: "",
      externalReference: nova.id,
      value: reais(p.valorCentavos),
      deductions: 0,
      effectiveDate: hoje,
      ...(cfg.servicoId ? { municipalServiceId: cfg.servicoId } : { municipalServiceCode: cfg.servicoCodigo }),
      municipalServiceName: cfg.servicoNome,
      taxes: { retainIss: cfg.retemIss, iss: cfg.issPct, cofins: 0, csll: 0, inss: 0, ir: 0, pis: 0 },
    });
    await db
      .update(notasFiscais)
      .set({ status: "agendada", asaasNotaId: String(r.id), erro: null, atualizadoEm: new Date() })
      .where(eq(notasFiscais.id, nova.id));
    return "agendada";
  } catch (e) {
    if (e instanceof ErroAsaas) return falhar(`Asaas: ${e.message}`);
    if (e instanceof Error && e.message === "Cadastre o CPF do cliente para cobrar pelo Asaas") return falhar("Cadastre o CPF do cliente");
    if (e instanceof Error && e.message === "Asaas não configurado") return falhar("Asaas não configurado");
    logarErro("Falha ao emitir nota fiscal", e);
    return falhar("Falha de conexão com o Asaas");
  }
}

/**
 * Emissão automática (depois de cada pagamento e no cron das 9h): notas dos pagamentos novos desde que foi ligada.
 * Nota com erro não é refeita sozinha (para não insistir no mesmo erro): fica para a tela de notas.
 */
export async function emitirNotasPendentes(db: Db, api: Api, hoje = hojeISO()): Promise<number> {
  const cfg = await configNota(db);
  if (!cfg.ligada || !cfg.desde) return 0;
  // Estornado antes de virar nota: some da fila.
  await db
    .update(notasFiscais)
    .set({ status: "cancelada", atualizadoEm: new Date() })
    .where(
      and(
        inArray(notasFiscais.status, ["pendente", "erro"]),
        isNull(notasFiscais.asaasNotaId),
        sql`${notasFiscais.pagamentoId} IN (SELECT ${pagamentos.id} FROM ${pagamentos} WHERE ${pagamentos.estornadoEm} IS NOT NULL)`,
      ),
    );
  let n = 0;
  for (const p of await pagamentosSemNota(db, cfg.desde)) {
    try {
      if ((await emitirNota(db, api, p.id, hoje)) === "agendada") n++;
    } catch (e) {
      if (!(e instanceof Error && e.message === "Este pagamento já tem nota")) logarErro("Emissão automática de nota falhou", e);
    }
  }
  return n;
}

/** Pede ao Asaas o cancelamento (a prefeitura pode recusar). A confirmação chega pelo webhook. */
export async function cancelarNota(db: Db, api: Api, notaId: string): Promise<void> {
  if (!uuidOk(notaId)) throw new Error("Nota não encontrada");
  const [n] = await db.select().from(notasFiscais).where(eq(notasFiscais.id, notaId));
  if (!n) throw new Error("Nota não encontrada");
  if (!n.asaasNotaId) {
    if (n.status === "cancelada") throw new Error("Nota já cancelada");
    await db.update(notasFiscais).set({ status: "cancelada", atualizadoEm: new Date() }).where(eq(notasFiscais.id, n.id));
    return;
  }
  if (n.status === "cancelada" || n.status === "cancelando") throw new Error("Nota já cancelada");
  await api("POST", `/invoices/${encodeURIComponent(n.asaasNotaId)}/cancel`);
  await db.update(notasFiscais).set({ status: "cancelando", atualizadoEm: new Date() }).where(eq(notasFiscais.id, n.id));
}

// ---------- Webhook (eventos INVOICE_*) ----------

export const notaAsaas = z.object({
  id: z.string(),
  status: z.string().optional(),
  externalReference: z.string().nullish(),
  statusDescription: z.string().nullish(),
  pdfUrl: z.string().nullish(),
  xmlUrl: z.string().nullish(),
  number: z.union([z.string(), z.number()]).nullish(),
});
export type NotaAsaas = z.infer<typeof notaAsaas>;

/** Atualiza a nota local pelo evento do Asaas. Devolve false se a nota não é nossa. */
export async function atualizarNotaPeloEvento(tx: Tx, evento: string, inv: NotaAsaas): Promise<boolean> {
  let [n] = await tx.select().from(notasFiscais).where(eq(notasFiscais.asaasNotaId, inv.id));
  if (!n && inv.externalReference && uuidOk(inv.externalReference)) {
    [n] = await tx.select().from(notasFiscais).where(eq(notasFiscais.id, inv.externalReference));
    if (n && n.asaasNotaId && n.asaasNotaId !== inv.id) return false;
  }
  if (!n) return false;
  const base = { asaasNotaId: inv.id, atualizadoEm: new Date() };
  switch (evento) {
    case "INVOICE_AUTHORIZED":
      await tx
        .update(notasFiscais)
        .set({ ...base, status: "autorizada", erro: null, numero: inv.number == null ? null : String(inv.number), pdfUrl: inv.pdfUrl ?? null, xmlUrl: inv.xmlUrl ?? null })
        .where(eq(notasFiscais.id, n.id));
      break;
    case "INVOICE_ERROR":
      await tx.update(notasFiscais).set({ ...base, status: "erro", erro: (inv.statusDescription ?? "Recusada pela prefeitura").slice(0, 500) }).where(eq(notasFiscais.id, n.id));
      break;
    case "INVOICE_CANCELED":
      await tx.update(notasFiscais).set({ ...base, status: "cancelada" }).where(eq(notasFiscais.id, n.id));
      break;
    case "INVOICE_CANCELLATION_DENIED":
      await tx
        .update(notasFiscais)
        .set({ ...base, status: "autorizada", erro: `Cancelamento recusado: ${inv.statusDescription ?? "sem motivo informado"}`.slice(0, 500) })
        .where(eq(notasFiscais.id, n.id));
      break;
    case "INVOICE_PROCESSING_CANCELLATION":
      await tx.update(notasFiscais).set({ ...base, status: "cancelando" }).where(eq(notasFiscais.id, n.id));
      break;
    default:
      await tx.update(notasFiscais).set(base).where(eq(notasFiscais.id, n.id));
  }
  return true;
}

// ---------- Listas ----------

export type NotaLinha = typeof notasFiscais.$inferSelect & { clienteNome: string; pagamentoData: string; pagamentoEstornado: boolean };

export async function listarNotas(db: Db, f: { status?: StatusNota; clienteId?: string; limite?: number } = {}): Promise<NotaLinha[]> {
  if (f.clienteId !== undefined && !uuidOk(f.clienteId)) return [];
  const rs = await db
    .select({ n: notasFiscais, clienteNome: clientes.nome, pagamentoData: pagamentos.data, estornadoEm: pagamentos.estornadoEm })
    .from(notasFiscais)
    .innerJoin(clientes, eq(clientes.id, notasFiscais.clienteId))
    .innerJoin(pagamentos, eq(pagamentos.id, notasFiscais.pagamentoId))
    .where(and(f.status ? eq(notasFiscais.status, f.status) : undefined, f.clienteId ? eq(notasFiscais.clienteId, f.clienteId) : undefined))
    .orderBy(desc(notasFiscais.criadoEm))
    .limit(f.limite ?? 100);
  return rs.map((r) => ({ ...r.n, clienteNome: r.clienteNome, pagamentoData: r.pagamentoData, pagamentoEstornado: !!r.estornadoEm }));
}

export async function notaDoPagamento(db: Db, pagamentoId: string) {
  if (!uuidOk(pagamentoId)) return null;
  const [n] = await db.select().from(notasFiscais).where(eq(notasFiscais.pagamentoId, pagamentoId));
  return n ?? null;
}
