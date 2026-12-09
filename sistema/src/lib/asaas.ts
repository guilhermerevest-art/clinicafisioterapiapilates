import { timingSafeEqual } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { clientes, cobrancas, eventosAsaas, pagamentos, planos, planosCliente } from "@/db/schema";
import { buscarCobranca, cancelarCobranca, estornarPagamento, registrarPagamento, type FormaRecebimento } from "./cobrancas";
import { hojeISO } from "./datas";
import { logarErro } from "./erros-db";
import { atualizarNotaPeloEvento, notaAsaas } from "./notas-fiscais";
import { rotuloMes, vencimentoNaCompetencia } from "./planos";
import type { Tx } from "./travas";

/**
 * Integração com o Asaas (API v3). A chave fica só no servidor (ASAAS_API_KEY); ASAAS_AMBIENTE=producao usa a
 * API de produção, qualquer outro valor usa o sandbox. O cartão é digitado pelo cliente na página do Asaas
 * (invoiceUrl): o sistema nunca vê número de cartão.
 */
export const TIPOS_ASAAS = ["CREDIT_CARD", "PIX", "BOLETO", "UNDEFINED"] as const;
export type TipoAsaas = (typeof TIPOS_ASAAS)[number];
export const ROTULO_TIPO_ASAAS: Record<TipoAsaas, string> = {
  CREDIT_CARD: "Cartão de crédito (recorrente)",
  PIX: "Pix (com Pix Automático quando disponível)",
  BOLETO: "Boleto",
  UNDEFINED: "Cliente escolhe (Pix, boleto ou cartão)",
};

export type Api = (metodo: "GET" | "POST" | "DELETE", caminho: string, corpo?: unknown) => Promise<Record<string, unknown>>;

export const asaasConfigurado = () => !!process.env.ASAAS_API_KEY;

export function apiAsaas(): Api {
  const chave = process.env.ASAAS_API_KEY;
  if (!chave) throw new Error("Asaas não configurado");
  const base = process.env.ASAAS_AMBIENTE === "producao" ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3";
  return async (metodo, caminho, corpo) => {
    const r = await fetch(base + caminho, {
      method: metodo,
      headers: { access_token: chave, "Content-Type": "application/json", "User-Agent": "rute-barcelos-sistema" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      cache: "no-store",
    });
    const json = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) {
      // Só o código e a 1ª descrição: o corpo pode trazer dados do cliente.
      const erros = (json.errors as { code?: string; description?: string }[] | undefined) ?? [];
      console.error("Asaas recusou", { status: r.status, codigo: erros[0]?.code });
      throw new ErroAsaas(erros[0]?.description ?? `HTTP ${r.status}`);
    }
    return json;
  };
}

export class ErroAsaas extends Error {}

const reaisDe = (centavos: number) => Math.round(centavos) / 100;

/** Cria (uma vez) o cliente no Asaas. O Asaas exige CPF. */
export async function garantirClienteAsaas(db: Db, clienteId: string, api: Api): Promise<string> {
  const [c] = await db.select().from(clientes).where(eq(clientes.id, clienteId));
  if (!c) throw new Error("Cliente não encontrado");
  if (c.asaasClienteId) return c.asaasClienteId;
  if (!c.cpf) throw new Error("Cadastre o CPF do cliente para cobrar pelo Asaas");
  const r = await api("POST", "/customers", {
    name: c.nome,
    cpfCnpj: c.cpf,
    email: c.email ?? undefined,
    mobilePhone: c.telefone.replace(/^55/, ""),
    externalReference: c.id,
  });
  const id = String(r.id);
  await db.update(clientes).set({ asaasClienteId: id }).where(and(eq(clientes.id, clienteId), isNull(clientes.asaasClienteId)));
  return id;
}

const tipo = z.enum(TIPOS_ASAAS, { error: "Forma do Asaas inválida" });

/** Gera a cobrança no Asaas (Pix, boleto ou cartão) para o saldo em aberto; guarda o id e o link de pagamento. */
export async function cobrarNoAsaas(db: Db, cobrancaId: string, tipoAsaas: unknown, api: Api, hoje = hojeISO()): Promise<string> {
  const t = tipo.parse(tipoAsaas);
  const c = await buscarCobranca(db, cobrancaId, hoje);
  if (!c) throw new Error("Cobrança não encontrada");
  if (c.status !== "em_aberto") throw new Error("Só dá para mandar ao Asaas cobrança em aberto sem pagamento");
  if (c.asaasPagamentoId) throw new Error("Cobrança já está no Asaas");
  const cliente = await garantirClienteAsaas(db, c.clienteId, api);
  const r = await api("POST", "/payments", {
    customer: cliente,
    billingType: t,
    value: reaisDe(c.saldoCentavos),
    dueDate: c.vencimento < hoje ? hoje : c.vencimento,
    description: c.descricao,
    externalReference: c.id,
  });
  const link = typeof r.invoiceUrl === "string" ? r.invoiceUrl : null;
  await db.update(cobrancas).set({ asaasPagamentoId: String(r.id), asaasLink: link }).where(eq(cobrancas.id, c.id));
  return link ?? "";
}

/**
 * Assinatura mensal no Asaas para o plano (cartão cobra mês a mês, sem reservar o total no limite).
 * A partir daí as mensalidades nascem no Asaas e chegam pelo webhook; o cron local deixa de gerá-las.
 */
export async function assinarNoAsaas(db: Db, planoClienteId: string, tipoAsaas: unknown, api: Api, hoje = hojeISO()): Promise<void> {
  const t = tipo.parse(tipoAsaas);
  const [x] = await db
    .select({ pc: planosCliente, planoNome: planos.nome })
    .from(planosCliente)
    .innerJoin(planos, eq(planos.id, planosCliente.planoId))
    .where(eq(planosCliente.id, planoClienteId));
  if (!x) throw new Error("Plano não encontrado");
  const pc = x.pc;
  if (pc.status !== "ativo" && pc.status !== "pausado") throw new Error("Plano encerrado");
  if (pc.formaPilates !== "mensalidade") throw new Error("Gympass e TotalPass não geram cobrança");
  if (pc.asaasAssinaturaId) throw new Error("Plano já tem assinatura no Asaas");
  // 1º vencimento: o próximo mês (a partir de hoje) que ainda não tem mensalidade gerada.
  const geradas = await db
    .select({ competencia: cobrancas.competencia })
    .from(cobrancas)
    .where(and(eq(cobrancas.planoClienteId, pc.id), isNull(cobrancas.canceladaEm)));
  let mes = (hoje > pc.inicio ? hoje : pc.inicio).slice(0, 7);
  let venc = vencimentoNaCompetencia(mes, pc.diaVencimento);
  for (let i = 0; i < 24 && (venc < hoje || venc < pc.inicio || geradas.some((g) => g.competencia === `${mes}-01`)); i++) {
    mes = mes.endsWith("-12") ? `${Number(mes.slice(0, 4)) + 1}-01` : `${mes.slice(0, 5)}${String(Number(mes.slice(5)) + 1).padStart(2, "0")}`;
    venc = vencimentoNaCompetencia(mes, pc.diaVencimento);
  }
  const restantes = pc.maxCobrancas === null ? undefined : pc.maxCobrancas - geradas.length;
  if (restantes !== undefined && restantes <= 0) throw new Error("O plano já gerou todas as cobranças");
  const cliente = await garantirClienteAsaas(db, pc.clienteId, api);
  const r = await api("POST", "/subscriptions", {
    customer: cliente,
    billingType: t,
    value: reaisDe(pc.valorCentavos),
    nextDueDate: venc,
    cycle: "MONTHLY",
    description: x.planoNome,
    externalReference: pc.id,
    ...(restantes !== undefined && { maxPayments: restantes }),
    ...(pc.fim && { endDate: pc.fim }),
  });
  await db.update(planosCliente).set({ asaasAssinaturaId: String(r.id), asaasTipo: t }).where(eq(planosCliente.id, pc.id));
}

/** Remove a assinatura no Asaas (cancelamento ou troca de plano). Mantém o id gravado para histórico. */
export async function cancelarAssinaturaAsaas(db: Db, planoClienteId: string, api: Api): Promise<void> {
  const [pc] = await db.select().from(planosCliente).where(eq(planosCliente.id, planoClienteId));
  if (!pc?.asaasAssinaturaId) return;
  await api("DELETE", `/subscriptions/${encodeURIComponent(pc.asaasAssinaturaId)}`);
}

// ---------- Webhook ----------

/** Compara o token do header com ASAAS_WEBHOOK_TOKEN em tempo constante. */
export function tokenWebhookValido(recebido: string | null): boolean {
  const esperado = process.env.ASAAS_WEBHOOK_TOKEN;
  if (!esperado || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

const pagamentoAsaas = z.object({
  id: z.string(),
  customer: z.string().optional(),
  subscription: z.string().nullish(),
  value: z.number(),
  dueDate: z.string(),
  billingType: z.string().optional(),
  externalReference: z.string().nullish(),
  invoiceUrl: z.string().nullish(),
  paymentDate: z.string().nullish(),
  clientPaymentDate: z.string().nullish(),
  confirmedDate: z.string().nullish(),
});
type PagamentoAsaas = z.infer<typeof pagamentoAsaas>;

const eventoSchema = z.object({ id: z.string().min(1), event: z.string(), payment: pagamentoAsaas.optional(), invoice: z.unknown().optional() });

const FORMA_DO_ASAAS: Record<string, FormaRecebimento> = {
  PIX: "pix",
  BOLETO: "boleto",
  CREDIT_CARD: "cartao_credito",
  DEBIT_CARD: "cartao_debito",
  TRANSFER: "transferencia",
};

/** Acha a cobrança do pagamento do Asaas; mensalidade de assinatura que ainda não existe aqui é criada. */
async function cobrancaDoPagamento(tx: Tx, p: PagamentoAsaas): Promise<string | null> {
  const [porId] = await tx.select({ id: cobrancas.id }).from(cobrancas).where(eq(cobrancas.asaasPagamentoId, p.id));
  if (porId) return porId.id;
  if (p.externalReference && z.uuid().safeParse(p.externalReference).success) {
    const [porRef] = await tx.select({ id: cobrancas.id, asaas: cobrancas.asaasPagamentoId }).from(cobrancas).where(eq(cobrancas.id, p.externalReference));
    if (porRef && !porRef.asaas) {
      await tx.update(cobrancas).set({ asaasPagamentoId: p.id, asaasLink: p.invoiceUrl ?? null }).where(eq(cobrancas.id, porRef.id));
      return porRef.id;
    }
  }
  if (!p.subscription) return null;
  const [x] = await tx
    .select({ pc: planosCliente, planoNome: planos.nome })
    .from(planosCliente)
    .innerJoin(planos, eq(planos.id, planosCliente.planoId))
    .where(eq(planosCliente.asaasAssinaturaId, p.subscription));
  if (!x) return null;
  const mes = p.dueDate.slice(0, 7);
  // Mesma competência já gerada aqui (ex.: antes da assinatura): liga em vez de duplicar.
  const [mesma] = await tx
    .select({ id: cobrancas.id, asaas: cobrancas.asaasPagamentoId })
    .from(cobrancas)
    .where(and(eq(cobrancas.planoClienteId, x.pc.id), eq(cobrancas.competencia, `${mes}-01`)));
  if (mesma) {
    if (mesma.asaas && mesma.asaas !== p.id) return null;
    await tx.update(cobrancas).set({ asaasPagamentoId: p.id, asaasLink: p.invoiceUrl ?? null }).where(eq(cobrancas.id, mesma.id));
    return mesma.id;
  }
  const [nova] = await tx
    .insert(cobrancas)
    .values({
      clienteId: x.pc.clienteId,
      descricao: `${x.planoNome} · ${rotuloMes(mes)}`,
      origem: "mensalidade",
      centroCusto: "pilates",
      planoClienteId: x.pc.id,
      competencia: `${mes}-01`,
      valorCentavos: Math.round(p.value * 100),
      vencimento: p.dueDate,
      asaasPagamentoId: p.id,
      asaasLink: p.invoiceUrl ?? null,
    })
    .returning({ id: cobrancas.id });
  return nova.id;
}

export type ResultadoWebhook = "ok" | "repetido" | "ignorado";

/**
 * Trata um evento do Asaas, uma vez só por id. A ordem dos eventos não é garantida: cada evento de pagamento
 * primeiro garante a cobrança local. Pago (CONFIRMED/RECEIVED) dá baixa uma vez por pagamento do Asaas;
 * estorno e chargeback estornam; DELETED cancela a cobrança sem pagamento.
 */
export async function processarWebhookAsaas(db: Db, corpo: unknown, hoje = hojeISO()): Promise<ResultadoWebhook> {
  const ev = eventoSchema.safeParse(corpo);
  if (!ev.success) return "ignorado";
  const { id, event, payment, invoice } = ev.data;
  return db.transaction(async (tx) => {
    const novo = await tx.insert(eventosAsaas).values({ id, evento: event }).onConflictDoNothing().returning({ id: eventosAsaas.id });
    if (novo.length === 0) return "repetido";
    if (event.startsWith("INVOICE_")) {
      const inv = notaAsaas.safeParse(invoice);
      return inv.success && (await atualizarNotaPeloEvento(tx, event, inv.data)) ? "ok" : "ignorado";
    }
    if (!payment || !event.startsWith("PAYMENT_")) return "ignorado";
    const cobrancaId = await cobrancaDoPagamento(tx, payment);
    if (!cobrancaId) return "ignorado";
    const [pago] = await tx.select().from(pagamentos).where(eq(pagamentos.asaasPagamentoId, payment.id));
    switch (event) {
      case "PAYMENT_CONFIRMED":
      case "PAYMENT_RECEIVED":
      case "PAYMENT_RECEIVED_IN_CASH": {
        if (pago) return "ok"; // cartão manda CONFIRMED e depois RECEIVED: baixa uma vez só
        const c = await buscarCobranca(tx, cobrancaId, hoje);
        if (!c || c.status === "cancelada" || c.saldoCentavos === 0) return "ignorado";
        const data = (payment.clientPaymentDate ?? payment.paymentDate ?? payment.confirmedDate ?? hoje).slice(0, 10);
        try {
          await registrarPagamento(
            tx,
            {
              clienteId: c.clienteId,
              valor: (Math.min(Math.round(payment.value * 100), c.saldoCentavos) / 100).toFixed(2).replace(".", ","),
              data: data > hoje ? hoje : data,
              forma: FORMA_DO_ASAAS[payment.billingType ?? ""] ?? (event === "PAYMENT_RECEIVED_IN_CASH" ? "dinheiro" : "pix"),
              observacao: "Baixa automática pelo Asaas",
              cobrancaIds: [cobrancaId],
            },
            { asaasPagamentoId: payment.id, hoje },
          );
        } catch (e) {
          logarErro("Webhook Asaas: baixa recusada", e);
          return "ignorado";
        }
        return "ok";
      }
      // Estorno parcial fica para a admin lançar à mão (o pagamento inteiro não deve cair).
      case "PAYMENT_REFUNDED":
      case "PAYMENT_CHARGEBACK_REQUESTED":
      case "PAYMENT_CHARGEBACK_DISPUTE": {
        if (!pago || pago.estornadoEm) return "ok";
        await estornarPagamento(tx, pago.id, event.includes("CHARGEBACK") ? "Chargeback no Asaas" : "Estorno no Asaas");
        return "ok";
      }
      case "PAYMENT_DELETED": {
        const c = await buscarCobranca(tx, cobrancaId, hoje);
        if (c && c.status === "em_aberto") await cancelarCobranca(tx, cobrancaId, "Removida no Asaas");
        return "ok";
      }
      default:
        return "ok"; // CREATED, UPDATED, OVERDUE…: a cobrança já foi garantida acima
    }
  });
}
