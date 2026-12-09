import { and, asc, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { aulasExperimentais, configuracoes, interessados, turmaHorarios, turmas } from "@/db/schema";
import { vagasNaData } from "./aulas";
import { dataISO, diaDaSemana, hojeISO, somarDias } from "./datas";
import type { Escopo } from "./faltas";
import { semAula } from "./feriados";
import { normalizarTelefone } from "./texto";
import { buscarHorario } from "./turmas";

// Etapa 11: interessados (quem ainda não é cliente) e aula experimental numa vaga real da turma.

export const ORIGENS = ["instagram", "site", "indicacao", "gympass", "totalpass", "passou_na_frente", "outro"] as const;
export type Origem = (typeof ORIGENS)[number];
export const ROTULO_ORIGEM: Record<Origem, string> = {
  instagram: "Instagram",
  site: "Site",
  indicacao: "Indicação",
  gympass: "Gympass",
  totalpass: "TotalPass",
  passou_na_frente: "Passou na frente",
  outro: "Outro",
};
export const INTERESSES = ["pilates", "fisio", "os_dois"] as const;
export const ROTULO_INTERESSE: Record<(typeof INTERESSES)[number], string> = { pilates: "Pilates", fisio: "Fisioterapia", os_dois: "Pilates e Fisio" };
export const ROTULO_STATUS_INTERESSADO: Record<string, string> = { novo: "Em contato", virou_cliente: "Virou cliente", nao_seguiu: "Não seguiu" };
export const ROTULO_STATUS_EXPERIMENTAL: Record<string, string> = { marcada: "Marcada", veio: "Veio", faltou: "Faltou", cancelada: "Cancelada" };

export type Interessado = typeof interessados.$inferSelect;
export type Experimental = typeof aulasExperimentais.$inferSelect;

function validar<T>(s: z.ZodType<T>, dados: unknown): T {
  const r = s.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues[0].message);
  return r.data;
}

const opcional = z
  .string()
  .trim()
  .max(500, "Observação muito longa")
  .optional()
  .transform((v) => v || null);

const interessadoSchema = z.object({
  nome: z.string({ error: "Informe o nome" }).trim().min(2, "Informe o nome").max(120, "Nome muito longo"),
  telefone: z.string({ error: "Telefone inválido" }).transform((t, ctx) => {
    try {
      return normalizarTelefone(t);
    } catch {
      ctx.addIssue({ code: "custom", message: "Telefone inválido" });
      return z.NEVER;
    }
  }),
  origem: z.enum(ORIGENS, { error: "Escolha de onde veio" }),
  interesse: z.enum(INTERESSES, { error: "Escolha o interesse" }),
  observacao: opcional,
  aceitaWhatsapp: z.boolean(),
  consentimento: z.literal(true, { error: "É preciso o consentimento do interessado" }),
});

export async function criarInteressado(db: Db, dados: unknown, criadoPor: string): Promise<Interessado> {
  const d = validar(interessadoSchema, dados);
  const [i] = await db
    .insert(interessados)
    .values({
      nome: d.nome,
      telefone: d.telefone,
      origem: d.origem,
      interesse: d.interesse,
      observacao: d.observacao,
      aceitaWhatsapp: d.aceitaWhatsapp,
      consentimentoEm: new Date(),
      criadoPor,
    })
    .returning();
  return i;
}

export async function buscarInteressado(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [i] = await db.select().from(interessados).where(eq(interessados.id, id));
  if (!i) return null;
  const exps = await db
    .select({ e: aulasExperimentais, turma: turmas.nome, inicio: turmaHorarios.inicio })
    .from(aulasExperimentais)
    .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulasExperimentais.horarioId))
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(eq(aulasExperimentais.interessadoId, id))
    .orderBy(desc(aulasExperimentais.data));
  return { ...i, experimentais: exps.map((x) => ({ ...x.e, turma: x.turma, inicio: x.inicio })) };
}

export type InteressadoLinha = Interessado & { proxima: { data: string; inicio: string; turma: string } | null; ultimaStatus: string | null };

/** Em contato primeiro (mais recentes no topo); encerrados só se pedidos. */
export async function listarInteressados(db: Db, f: { encerrados?: boolean } = {}, hoje = hojeISO()): Promise<InteressadoLinha[]> {
  const rs = await db
    .select()
    .from(interessados)
    .where(f.encerrados ? ne(interessados.status, "novo") : eq(interessados.status, "novo"))
    .orderBy(desc(interessados.criadoEm))
    .limit(200);
  if (!rs.length) return [];
  const exps = await db
    .select({ id: aulasExperimentais.interessadoId, data: aulasExperimentais.data, status: aulasExperimentais.status, inicio: turmaHorarios.inicio, turma: turmas.nome })
    .from(aulasExperimentais)
    .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulasExperimentais.horarioId))
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(inArray(aulasExperimentais.interessadoId, rs.map((r) => r.id)))
    .orderBy(asc(aulasExperimentais.data), asc(turmaHorarios.inicio));
  return rs.map((r) => {
    const minhas = exps.filter((e) => e.id === r.id);
    const prox = minhas.find((e) => e.status === "marcada" && e.data >= hoje);
    const ultima = minhas.filter((e) => e.status !== "cancelada").at(-1);
    return { ...r, proxima: prox ? { data: prox.data, inicio: prox.inicio, turma: prox.turma } : null, ultimaStatus: ultima?.status ?? null };
  });
}

// ---------- Aula experimental ----------

/** Experimentais que ocupam vaga na aula (marcada ou já veio). */
export async function experimentaisDaAula(db: Db, horarioId: string, data: string) {
  return db
    .select({ id: aulasExperimentais.id, interessadoId: interessados.id, nome: interessados.nome, status: aulasExperimentais.status })
    .from(aulasExperimentais)
    .innerJoin(interessados, eq(interessados.id, aulasExperimentais.interessadoId))
    .where(and(eq(aulasExperimentais.horarioId, horarioId), eq(aulasExperimentais.data, data), ne(aulasExperimentais.status, "cancelada")))
    .orderBy(asc(interessados.nome));
}

const marcarSchema = z.object({
  interessadoId: z.string().pipe(z.uuid("Interessado não encontrado")),
  horarioId: z.string({ error: "Escolha o horário" }).pipe(z.uuid("Escolha o horário")),
  data: dataISO("Data inválida"),
});

export async function marcarExperimental(db: Db, dados: unknown, criadoPor: string, hoje = hojeISO()): Promise<Experimental> {
  const d = validar(marcarSchema, dados);
  if (d.data < hoje) throw new Error("A data já passou");
  return db.transaction(async (tx) => {
    // Trava o horário: duas marcações ao mesmo tempo não passam da capacidade.
    await tx.select({ id: turmaHorarios.id }).from(turmaHorarios).where(eq(turmaHorarios.id, d.horarioId)).for("update");
    const [i] = await tx.select().from(interessados).where(eq(interessados.id, d.interessadoId));
    if (!i) throw new Error("Interessado não encontrado");
    if (i.status !== "novo") throw new Error("Este interessado já foi encerrado");
    const h = await buscarHorario(tx, d.horarioId);
    if (!h || !h.turma.ativa) throw new Error("Horário não encontrado");
    if (diaDaSemana(d.data) !== h.diaSemana) throw new Error("Data não corresponde ao horário");
    if (await semAula(tx, h.turmaId, d.data)) throw new Error("Não há aula nesse dia");
    if ((await vagasNaData(tx, d.horarioId, d.data)).vagas <= 0) throw new Error("Sem vaga nesta aula");
    const [ja] = await tx
      .select({ id: aulasExperimentais.id })
      .from(aulasExperimentais)
      .where(and(eq(aulasExperimentais.interessadoId, d.interessadoId), eq(aulasExperimentais.status, "marcada"), gte(aulasExperimentais.data, hoje)));
    if (ja) throw new Error("Já tem uma aula experimental marcada");
    const [e] = await tx.insert(aulasExperimentais).values({ ...d, criadoPor }).returning();
    return e;
  });
}

export async function mudarStatusExperimental(db: Db, id: string, status: unknown, hoje = hojeISO()): Promise<void> {
  const s = (["veio", "faltou", "cancelada"] as const).find((x) => x === status);
  if (!s) throw new Error("Situação inválida");
  if (!z.uuid().safeParse(id).success) throw new Error("Aula experimental não encontrada");
  const [e] = await db.select().from(aulasExperimentais).where(eq(aulasExperimentais.id, id));
  if (!e) throw new Error("Aula experimental não encontrada");
  if (s !== "cancelada" && e.data > hoje) throw new Error("A aula ainda não aconteceu");
  await db.update(aulasExperimentais).set({ status: s }).where(eq(aulasExperimentais.id, id));
}

/** Professora vê as experimentais das próprias turmas; admin, todas. */
export async function podeVerExperimental(db: Db, escopo: Escopo, experimentalId: string): Promise<boolean> {
  if (escopo.pilates === true) return true;
  if (!escopo.pilates || !z.uuid().safeParse(experimentalId).success) return false;
  const [r] = await db
    .select({ prof: turmas.professoraId })
    .from(aulasExperimentais)
    .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulasExperimentais.horarioId))
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(eq(aulasExperimentais.id, experimentalId));
  return r?.prof === escopo.pilates;
}

/** Para o painel: experimentais marcadas de hoje até N dias. */
export async function experimentaisProximas(db: Db, escopo: Escopo, hoje = hojeISO(), dias = 7) {
  if (!escopo.pilates) return [];
  return db
    .select({
      id: aulasExperimentais.id,
      interessadoId: interessados.id,
      nome: interessados.nome,
      data: aulasExperimentais.data,
      horarioId: turmaHorarios.id,
      inicio: turmaHorarios.inicio,
      turma: turmas.nome,
    })
    .from(aulasExperimentais)
    .innerJoin(interessados, eq(interessados.id, aulasExperimentais.interessadoId))
    .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulasExperimentais.horarioId))
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(
      and(
        eq(aulasExperimentais.status, "marcada"),
        gte(aulasExperimentais.data, hoje),
        lte(aulasExperimentais.data, somarDias(hoje, dias)),
        typeof escopo.pilates === "string" ? eq(turmas.professoraId, escopo.pilates) : undefined,
      ),
    )
    .orderBy(asc(aulasExperimentais.data), asc(turmaHorarios.inicio));
}

// ---------- Desfecho ----------

export async function naoSeguiu(db: Db, id: string, motivo: unknown): Promise<void> {
  const m = typeof motivo === "string" ? motivo.trim() : "";
  if (m.length > 200) throw new Error("Motivo muito longo");
  if (!z.uuid().safeParse(id).success) throw new Error("Interessado não encontrado");
  await db.transaction(async (tx) => {
    const [i] = await tx
      .update(interessados)
      .set({ status: "nao_seguiu", motivoNaoSeguiu: m || null, encerradoEm: new Date() })
      .where(and(eq(interessados.id, id), eq(interessados.status, "novo")))
      .returning({ id: interessados.id });
    if (!i) throw new Error("Interessado não encontrado");
    await tx
      .update(aulasExperimentais)
      .set({ status: "cancelada" })
      .where(and(eq(aulasExperimentais.interessadoId, id), eq(aulasExperimentais.status, "marcada")));
  });
}

/** Chamado ao criar o cadastro do cliente a partir do interessado. */
export async function marcarVirouCliente(db: Db, id: string, clienteId: string): Promise<void> {
  if (!z.uuid().safeParse(id).success) throw new Error("Interessado não encontrado");
  const [i] = await db
    .update(interessados)
    .set({ status: "virou_cliente", clienteId, encerradoEm: new Date() })
    .where(and(eq(interessados.id, id), eq(interessados.status, "novo")))
    .returning({ id: interessados.id });
  if (!i) throw new Error("Interessado não encontrado");
}

/** Voltar a "em contato" (ex.: quem não seguiu e voltou a procurar). */
export async function reabrirInteressado(db: Db, id: string): Promise<void> {
  if (!z.uuid().safeParse(id).success) throw new Error("Interessado não encontrado");
  await db
    .update(interessados)
    .set({ status: "novo", motivoNaoSeguiu: null, encerradoEm: null })
    .where(and(eq(interessados.id, id), eq(interessados.status, "nao_seguiu")));
}

export async function excluirInteressado(db: Db, id: string): Promise<void> {
  if (!z.uuid().safeParse(id).success) throw new Error("Interessado não encontrado");
  const [i] = await db.select({ status: interessados.status }).from(interessados).where(eq(interessados.id, id));
  if (!i) throw new Error("Interessado não encontrado");
  if (i.status === "virou_cliente") throw new Error("Já virou cliente: os dados estão no cadastro dele");
  await db.delete(interessados).where(eq(interessados.id, id));
}

// ---------- Prazo de guarda (LGPD) ----------

const CHAVE_PRAZO = "interessados_prazo_dias";
export const PRAZO_PADRAO_DIAS = 180;

export async function prazoInteressados(db: Db): Promise<number> {
  const [r] = await db.select({ valor: configuracoes.valor }).from(configuracoes).where(eq(configuracoes.chave, CHAVE_PRAZO));
  const n = Number(r?.valor);
  return Number.isInteger(n) && n >= 30 && n <= 730 ? n : PRAZO_PADRAO_DIAS;
}

export async function definirPrazoInteressados(db: Db, dias: unknown): Promise<void> {
  const n = Number(dias);
  if (!Number.isInteger(n) || n < 30 || n > 730) throw new Error("Prazo inválido (de 30 a 730 dias)");
  const valor = String(n);
  await db.insert(configuracoes).values({ chave: CHAVE_PRAZO, valor }).onConflictDoUpdate({ target: configuracoes.chave, set: { valor } });
}

/**
 * Apaga quem não virou cliente e está parado há mais que o prazo (última mudança: encerramento ou cadastro),
 * sem aula experimental marcada para frente. Quem virou cliente fica: o vínculo alimenta os relatórios.
 */
export async function apagarInteressadosAntigos(db: Db, hoje = hojeISO()): Promise<number> {
  const prazo = await prazoInteressados(db);
  const limite = new Date(`${somarDias(hoje, -prazo)}T00:00:00-03:00`);
  const rs = await db
    .delete(interessados)
    .where(
      and(
        ne(interessados.status, "virou_cliente"),
        sql`coalesce(${interessados.encerradoEm}, ${interessados.criadoEm}) < ${limite}`,
        sql`NOT EXISTS (SELECT 1 FROM ${aulasExperimentais} WHERE ${aulasExperimentais.interessadoId} = ${interessados.id} AND ${aulasExperimentais.status} = 'marcada' AND ${aulasExperimentais.data} >= ${hoje})`,
      ),
    )
    .returning({ id: interessados.id });
  return rs.length;
}
