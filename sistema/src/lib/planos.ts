import { and, asc, desc, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { atendimentos, clientes, cobrancas, pacotes, pausasPlano, planos, planosCliente } from "@/db/schema";
import { cancelarCobranca, FORMAS_RECEBIMENTO, pagoSql, proximoMes } from "./cobrancas";
import { dataISO, dataReal, hojeISO, somarDias } from "./datas";
import { centavos, reais } from "./dinheiro";
import { FORMAS as FORMAS_PILATES } from "./matriculas";
import type { Tx } from "./travas";

export const TIPOS_PLANO = ["mensalidade_pilates", "pacote_fisio", "avulso"] as const;
export type TipoPlano = (typeof TIPOS_PLANO)[number];
export const ROTULO_TIPO_PLANO: Record<TipoPlano, string> = {
  mensalidade_pilates: "Mensalidade de Pilates",
  pacote_fisio: "Pacote de fisio",
  avulso: "Avulso",
};
export const SERVICOS = ["consulta", "sessao", "aula", "outro"] as const;
export const ROTULO_SERVICO: Record<(typeof SERVICOS)[number], string> = {
  consulta: "Consulta de fisio",
  sessao: "Sessão avulsa de fisio",
  aula: "Aula avulsa de Pilates",
  outro: "Outro",
};

export type Plano = typeof planos.$inferSelect;
export type PlanoCliente = typeof planosCliente.$inferSelect;
export type Pausa = typeof pausasPlano.$inferSelect;
export type PlanoClienteLinha = PlanoCliente & { planoNome: string; pausas: Pausa[]; pausadoHoje: boolean };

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
    if (c === null) {
      ctx.addIssue({ code: "custom", message: msg });
      return z.NEVER;
    }
    return c;
  });
const inteiro = (msg: string, min: number, max: number) =>
  z.coerce.number({ error: msg }).int(msg).min(min, msg).max(max, msg);

// ---------- Catálogo ----------

const planoSchema = z.object({
  nome: z.string({ error: "Informe o nome" }).trim().min(1, "Informe o nome").max(100, "Nome muito longo"),
  tipo: z.enum(TIPOS_PLANO, { error: "Tipo inválido" }),
  valor: valorTexto(),
  vezesSemana: inteiro("Frequência inválida", 1, 7).optional(),
  sessoes: inteiro("Número de sessões inválido", 1, 100).optional(),
  validadeDias: inteiro("Validade inválida", 1, 730).optional(),
  servico: z.enum(SERVICOS, { error: "Serviço inválido" }).optional(),
});

function normalizarPlano(dados: unknown) {
  const d = validar(planoSchema, semVazios(dados));
  if (d.tipo === "mensalidade_pilates" && !d.vezesSemana) throw new Error("Informe quantas vezes por semana");
  if (d.tipo === "pacote_fisio" && !d.sessoes) throw new Error("Número de sessões inválido");
  if (d.tipo === "avulso" && !d.servico) throw new Error("Serviço inválido");
  return {
    nome: d.nome,
    tipo: d.tipo,
    valorCentavos: d.valor,
    vezesSemana: d.tipo === "mensalidade_pilates" ? d.vezesSemana! : null,
    sessoes: d.tipo === "pacote_fisio" ? d.sessoes! : null,
    validadeDias: d.tipo === "pacote_fisio" ? (d.validadeDias ?? null) : null,
    servico: d.tipo === "avulso" ? d.servico! : null,
  };
}

export async function criarPlano(db: Db, dados: unknown): Promise<Plano> {
  const [p] = await db.insert(planos).values(normalizarPlano(dados)).returning();
  return p;
}

/** Muda o catálogo; planos já contratados guardam o próprio valor e não mudam. */
export async function editarPlano(db: Db, id: string, dados: unknown): Promise<void> {
  if (!ehUuid(id)) throw new Error("Plano não encontrado");
  const v = normalizarPlano(dados);
  const [atual] = await db.select().from(planos).where(eq(planos.id, id));
  if (!atual) throw new Error("Plano não encontrado");
  if (atual.tipo !== v.tipo) throw new Error("O tipo do plano não muda");
  await db.update(planos).set(v).where(eq(planos.id, id));
}

export async function definirPlanoAtivo(db: Db, id: string, ativo: boolean): Promise<void> {
  if (!ehUuid(id)) throw new Error("Plano não encontrado");
  const r = await db.update(planos).set({ ativo }).where(eq(planos.id, id)).returning({ id: planos.id });
  if (r.length === 0) throw new Error("Plano não encontrado");
}

export async function listarPlanos(db: Db, opts: { tipo?: TipoPlano; incluirInativos?: boolean } = {}): Promise<Plano[]> {
  return db
    .select()
    .from(planos)
    .where(and(opts.tipo ? eq(planos.tipo, opts.tipo) : undefined, opts.incluirInativos ? undefined : eq(planos.ativo, true)))
    .orderBy(asc(planos.tipo), asc(planos.nome));
}

export async function buscarPlano(db: Db, id: string): Promise<Plano | null> {
  if (!ehUuid(id)) return null;
  const [p] = await db.select().from(planos).where(eq(planos.id, id));
  return p ?? null;
}

/** Preço do serviço avulso (o plano avulso ativo mais barato daquele serviço), ou null. */
export async function precoAvulso(db: Db | Tx, servico: (typeof SERVICOS)[number]): Promise<number | null> {
  const [p] = await db
    .select({ v: planos.valorCentavos })
    .from(planos)
    .where(and(eq(planos.tipo, "avulso"), eq(planos.servico, servico), eq(planos.ativo, true)))
    .orderBy(asc(planos.valorCentavos))
    .limit(1);
  return p && p.v > 0 ? p.v : null;
}

// ---------- Datas da mensalidade ----------

const diasNoMes = (mes: string) => Number(somarDias(`${proximoMes(mes)}-01`, -1).slice(8));
export const vencimentoNaCompetencia = (mes: string, dia: number) => `${mes}-${String(Math.min(dia, diasNoMes(mes))).padStart(2, "0")}`;

/** Valor proporcional do 1º mês: dias de inicio até o fim do mês (inclusive) sobre os dias do mês. */
export function proporcional(valorCentavos: number, inicio: string): number {
  const mes = inicio.slice(0, 7);
  const total = diasNoMes(mes);
  const restantes = total - Number(inicio.slice(8)) + 1;
  return Math.round((valorCentavos * restantes) / total);
}

// ---------- Plano do cliente ----------

const contratoSchema = z.object({
  clienteId: z.string({ error: "Cliente não encontrado" }).pipe(z.uuid("Cliente não encontrado")),
  planoId: z.string({ error: "Plano não encontrado" }).pipe(z.uuid("Plano não encontrado")),
  inicio: dataISO("Data de início inválida"),
  valor: valorTexto(),
  motivoValor: z.string().trim().max(200, "Motivo muito longo").optional(),
  diaVencimento: inteiro("Dia de vencimento inválido", 1, 28),
  formaPilates: z.enum(FORMAS_PILATES, { error: "Forma inválida" }),
  formaPrevista: z.enum(FORMAS_RECEBIMENTO, { error: "Forma de pagamento inválida" }).optional(),
  maxCobrancas: inteiro("Número de meses inválido", 1, 120).optional(),
  // 1ª mensalidade (proporcional sugerida), gerada na hora.
  primeiraValor: valorTexto("Valor da 1ª mensalidade inválido").optional(),
  primeiraVencimento: dataISO("Vencimento da 1ª mensalidade inválido").optional(),
});

/**
 * Contrata mensalidade de Pilates. Valor pode diferir do catálogo (com motivo). Gympass/TotalPass não geram cobrança.
 * Se vier a 1ª mensalidade, ela é criada para o mês do início.
 */
export async function contratarPlano(db: Db, dados: unknown): Promise<PlanoCliente> {
  return db.transaction((tx) => contratar(tx, dados));
}

async function contratar(tx: Tx, dados: unknown): Promise<PlanoCliente> {
  const d = validar(contratoSchema, semVazios(dados));
  {
    const [c] = await tx.select({ ativo: clientes.ativo }).from(clientes).where(eq(clientes.id, d.clienteId));
    if (!c) throw new Error("Cliente não encontrado");
    if (!c.ativo) throw new Error("Cliente inativo");
    // Trava a cliente: contratos concorrentes se serializam (o índice parcial também barra).
    await tx.select({ id: clientes.id }).from(clientes).where(eq(clientes.id, d.clienteId)).for("update");
    const [p] = await tx.select().from(planos).where(eq(planos.id, d.planoId));
    if (!p || !p.ativo) throw new Error("Plano não encontrado");
    if (p.tipo !== "mensalidade_pilates") throw new Error("Só mensalidade de Pilates vira plano do cliente");
    const [vigente] = await tx
      .select({ id: planosCliente.id })
      .from(planosCliente)
      .where(and(eq(planosCliente.clienteId, d.clienteId), inArray(planosCliente.status, ["ativo", "pausado"])));
    if (vigente) throw new Error("A cliente já tem plano de Pilates ativo");
    if (d.valor !== p.valorCentavos && !d.motivoValor) throw new Error("Informe o motivo do valor diferente do catálogo");
    const [pc] = await tx
      .insert(planosCliente)
      .values({
        clienteId: d.clienteId,
        planoId: d.planoId,
        inicio: d.inicio,
        valorCentavos: d.valor,
        motivoValor: d.valor !== p.valorCentavos ? d.motivoValor! : null,
        diaVencimento: d.diaVencimento,
        formaPilates: d.formaPilates,
        formaPrevista: d.formaPrevista ?? null,
        maxCobrancas: d.maxCobrancas ?? null,
      })
      .returning();
    if (d.formaPilates === "mensalidade" && d.primeiraValor !== undefined && d.primeiraValor > 0) {
      const mes = d.inicio.slice(0, 7);
      await tx.insert(cobrancas).values({
        clienteId: d.clienteId,
        descricao: `${p.nome} · ${rotuloMes(mes)}${d.primeiraValor !== d.valor ? " (proporcional)" : ""}`,
        origem: "mensalidade",
        centroCusto: "pilates",
        planoClienteId: pc.id,
        competencia: `${mes}-01`,
        valorCentavos: d.primeiraValor,
        vencimento: d.primeiraVencimento ?? d.inicio,
      });
    }
    return pc;
  }
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const rotuloMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;

async function travarPlanoCliente(tx: Tx, id: string): Promise<PlanoCliente> {
  if (!ehUuid(id)) throw new Error("Plano não encontrado");
  const [pc] = await tx.select().from(planosCliente).where(eq(planosCliente.id, id)).for("update");
  if (!pc) throw new Error("Plano não encontrado");
  return pc;
}

const pausaSchema = z.object({
  inicio: dataISO("Data de início inválida"),
  fim: dataISO("Data de fim inválida"),
  motivo: z.string({ error: "Informe o motivo" }).trim().min(1, "Informe o motivo").max(200, "Motivo muito longo"),
});

/** Período sem mensalidade (férias, atestado). Mensalidade com vencimento dentro da pausa não é gerada. */
export async function pausarPlano(db: Db, id: string, dados: unknown): Promise<void> {
  const d = validar(pausaSchema, dados);
  if (d.fim < d.inicio) throw new Error("Data de fim inválida");
  await db.transaction(async (tx) => {
    const pc = await travarPlanoCliente(tx, id);
    if (pc.status !== "ativo" && pc.status !== "pausado") throw new Error("Plano encerrado");
    await tx.insert(pausasPlano).values({ planoClienteId: id, ...d });
  });
}

/** Para de gerar cobranças a partir da data; as em aberto continuam (cancele à parte se for o caso). */
export async function cancelarPlano(db: Db, id: string, dados: unknown): Promise<PlanoCliente> {
  const d = validar(z.object({ data: dataISO("Data inválida"), motivo: z.string({ error: "Informe o motivo" }).trim().min(1, "Informe o motivo").max(200, "Motivo muito longo") }), dados);
  return db.transaction(async (tx) => {
    const pc = await travarPlanoCliente(tx, id);
    if (pc.status !== "ativo" && pc.status !== "pausado") throw new Error("Plano encerrado");
    if (d.data < pc.inicio) throw new Error("Data inválida");
    const [x] = await tx
      .update(planosCliente)
      .set({ status: "cancelado", fim: d.data, motivoCancelamento: d.motivo })
      .where(eq(planosCliente.id, id))
      .returning();
    return x;
  });
}

/** Troca de plano (ex.: 2x → 3x): encerra o atual na véspera e contrata o novo a partir da data, sem apagar nada. */
export async function trocarPlano(db: Db, id: string, dados: unknown): Promise<PlanoCliente> {
  const d = validar(z.object({ data: dataISO("Data inválida") }), dados);
  return db.transaction(async (tx) => {
    const atual = await travarPlanoCliente(tx, id);
    if (atual.status !== "ativo" && atual.status !== "pausado") throw new Error("Plano encerrado");
    if (d.data <= atual.inicio) throw new Error("Data inválida");
    await tx.update(planosCliente).set({ status: "encerrado", fim: somarDias(d.data, -1) }).where(eq(planosCliente.id, id));
    return contratar(tx, { ...(dados as object), clienteId: atual.clienteId, inicio: d.data });
  });
}

export async function planosDoCliente(db: Db, clienteId: string, hoje = hojeISO()): Promise<PlanoClienteLinha[]> {
  if (!ehUuid(clienteId)) return [];
  const rs = await db
    .select({ pc: planosCliente, planoNome: planos.nome })
    .from(planosCliente)
    .innerJoin(planos, eq(planos.id, planosCliente.planoId))
    .where(eq(planosCliente.clienteId, clienteId))
    .orderBy(desc(planosCliente.inicio), desc(planosCliente.criadoEm));
  if (rs.length === 0) return [];
  const ps = await db
    .select()
    .from(pausasPlano)
    .where(inArray(pausasPlano.planoClienteId, rs.map((r) => r.pc.id)))
    .orderBy(asc(pausasPlano.inicio));
  return rs.map((r) => {
    const pausas = ps.filter((p) => p.planoClienteId === r.pc.id);
    return { ...r.pc, planoNome: r.planoNome, pausas, pausadoHoje: pausas.some((p) => p.inicio <= hoje && p.fim >= hoje) };
  });
}

export async function buscarPlanoCliente(db: Db, id: string): Promise<(PlanoCliente & { planoNome: string; clienteNome: string }) | null> {
  if (!ehUuid(id)) return null;
  const [r] = await db
    .select({ pc: planosCliente, planoNome: planos.nome, clienteNome: clientes.nome })
    .from(planosCliente)
    .innerJoin(planos, eq(planos.id, planosCliente.planoId))
    .innerJoin(clientes, eq(clientes.id, planosCliente.clienteId))
    .where(eq(planosCliente.id, id));
  return r ? { ...r.pc, planoNome: r.planoNome, clienteNome: r.clienteNome } : null;
}

// ---------- Geração automática de mensalidades (cron) ----------

/** Competências ("AAAA-MM") do plano cujo vencimento cai até `ate`, a partir do mês do início. */
function competenciasAte(pc: PlanoCliente, ate: string): string[] {
  const r: string[] = [];
  for (let mes = pc.inicio.slice(0, 7); mes <= ate.slice(0, 7); mes = proximoMes(mes)) {
    const venc = vencimentoNaCompetencia(mes, pc.diaVencimento);
    if (venc > ate) break;
    if (venc < pc.inicio) continue; // vencimento antes do início: o 1º mês é cobrado na contratação
    if (pc.fim && venc > pc.fim) break;
    r.push(mes);
  }
  return r;
}

/**
 * Gera as mensalidades que vencem em até 7 dias, para planos de mensalidade (não Gympass/TotalPass),
 * fora de pausa e sem assinatura no Asaas (a assinatura gera as cobranças por lá).
 * Idempotente: uma cobrança por plano e mês (índice único) e uma mensalidade por aluna e mês.
 */
export async function gerarMensalidades(db: Db, hoje = hojeISO()): Promise<number> {
  const ate = somarDias(hoje, 7);
  const lista = await db
    .select({ pc: planosCliente, planoNome: planos.nome })
    .from(planosCliente)
    .innerJoin(planos, eq(planos.id, planosCliente.planoId))
    .where(
      and(
        inArray(planosCliente.status, ["ativo", "pausado"]),
        eq(planosCliente.formaPilates, "mensalidade"),
        isNull(planosCliente.asaasAssinaturaId),
        lte(planosCliente.inicio, ate),
      ),
    );
  let geradas = 0;
  for (const { pc, planoNome } of lista) {
    const pausas = await db.select().from(pausasPlano).where(eq(pausasPlano.planoClienteId, pc.id));
    const [{ n: jaGeradas }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(cobrancas)
      .where(and(eq(cobrancas.planoClienteId, pc.id), isNull(cobrancas.canceladaEm)));
    let total = jaGeradas;
    for (const mes of competenciasAte(pc, ate)) {
      if (pc.maxCobrancas !== null && total >= pc.maxCobrancas) break;
      const venc = vencimentoNaCompetencia(mes, pc.diaVencimento);
      if (pausas.some((p) => p.inicio <= venc && p.fim >= venc)) continue;
      // Uma mensalidade por aluna e mês, mesmo depois de troca de plano.
      const [outra] = await db
        .select({ id: cobrancas.id })
        .from(cobrancas)
        .where(and(eq(cobrancas.clienteId, pc.clienteId), eq(cobrancas.origem, "mensalidade"), eq(cobrancas.competencia, `${mes}-01`), isNull(cobrancas.canceladaEm)))
        .limit(1);
      if (outra) continue;
      const r = await db
        .insert(cobrancas)
        .values({
          clienteId: pc.clienteId,
          descricao: `${planoNome} · ${rotuloMes(mes)}`,
          origem: "mensalidade",
          centroCusto: "pilates",
          planoClienteId: pc.id,
          competencia: `${mes}-01`,
          valorCentavos: pc.valorCentavos,
          vencimento: venc,
        })
        .onConflictDoNothing()
        .returning({ id: cobrancas.id });
      if (r.length) {
        geradas += 1;
        total += 1;
      }
    }
  }
  return geradas;
}

// ---------- Cobranças ligadas à fisio ----------

const parcelasSchema = z.object({
  parcelas: inteiro("Número de parcelas inválido", 1, 12),
  primeiroVencimento: dataISO("Vencimento inválido"),
});

/** Cobrança do pacote na contratação: à vista (1) ou em N parcelas mensais. Centavos que sobram vão na 1ª. */
export async function cobrarPacote(tx: Tx, pacoteId: string, dados: unknown): Promise<number> {
  const d = validar(parcelasSchema, dados);
  if (!dataReal(d.primeiroVencimento)) throw new Error("Vencimento inválido");
  const [p] = await tx.select().from(pacotes).where(eq(pacotes.id, pacoteId));
  if (!p) throw new Error("Pacote não encontrado");
  if (p.valorCentavos === 0) return 0;
  const base = Math.floor(p.valorCentavos / d.parcelas);
  const sobra = p.valorCentavos - base * d.parcelas;
  const dia = Number(d.primeiroVencimento.slice(8));
  for (let i = 0; i < d.parcelas; i++) {
    let mes = d.primeiroVencimento.slice(0, 7);
    for (let k = 0; k < i; k++) mes = proximoMes(mes);
    const venc = `${mes}-${String(Math.min(dia, diasNoMes(mes))).padStart(2, "0")}`;
    await tx.insert(cobrancas).values({
      clienteId: p.clienteId,
      descricao: `Pacote de ${p.sessoes} sessões${d.parcelas > 1 ? ` · parcela ${i + 1}/${d.parcelas}` : ""}`,
      origem: "pacote",
      centroCusto: "fisio",
      pacoteId,
      parcela: i + 1,
      valorCentavos: base + (i === 0 ? sobra : 0),
      vencimento: venc,
    });
  }
  return d.parcelas;
}

/**
 * Atendimento avulso (sem pacote) realizado gera a própria cobrança, pelo preço do catálogo (plano avulso
 * "Consulta" ou "Sessão avulsa"). Se deixar de ser realizado, a cobrança sem pagamento é cancelada.
 */
export async function sincronizarCobrancaDoAtendimento(tx: Tx, atendimentoId: string): Promise<void> {
  const [a] = await tx.select().from(atendimentos).where(eq(atendimentos.id, atendimentoId));
  if (!a) return;
  const [c] = await tx
    .select({ id: cobrancas.id, canceladaEm: cobrancas.canceladaEm, pago: pagoSql })
    .from(cobrancas)
    .where(eq(cobrancas.atendimentoId, atendimentoId));
  const deveCobrar = a.status === "realizado" && a.pacoteId === null;
  if (deveCobrar) {
    if (c) return; // já existe (mesmo cancelada à mão: não recria)
    const preco = await precoAvulso(tx, a.tipo === "consulta" ? "consulta" : "sessao");
    if (!preco) return;
    await tx.insert(cobrancas).values({
      clienteId: a.clienteId,
      descricao: `${a.tipo === "consulta" ? "Consulta" : "Sessão avulsa"} · ${a.data.split("-").reverse().join("/")}`,
      origem: "atendimento",
      centroCusto: "fisio",
      atendimentoId,
      valorCentavos: preco,
      vencimento: a.data,
    });
  } else if (c && !c.canceladaEm && c.pago === 0) {
    await cancelarCobranca(tx, c.id, "Atendimento deixou de ser avulso realizado");
  }
}

export const descricaoValor = (p: Plano) =>
  `${reais(p.valorCentavos)}${p.tipo === "mensalidade_pilates" ? "/mês" : ""}`;
