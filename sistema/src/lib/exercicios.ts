import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { clientes, exerciciosCatalogo, feitosExercicio, itensPrescricao, prescricoesExercicio, usuarios } from "@/db/schema";
import { dataReal, hojeISO, somarDias } from "./datas";

// Etapa 13: exercícios para casa. Prescrição assinada, enviada por link sem login; o paciente marca "fiz hoje".

export type Exercicio = typeof exerciciosCatalogo.$inferSelect;
export type Prescricao = typeof prescricoesExercicio.$inferSelect;
export type ItemPrescricao = typeof itensPrescricao.$inferSelect;

function validar<T>(s: z.ZodType<T>, dados: unknown): T {
  const r = s.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues[0].message);
  return r.data;
}
const uuidOk = (id: string) => z.uuid().safeParse(id).success;
const opcional = (max: number, msg: string) =>
  z
    .string()
    .trim()
    .max(max, msg)
    .optional()
    .transform((v) => v || null);

// ---------- Catálogo ----------

const urlVideo = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || null)
  .refine((v) => v === null || (/^https:\/\/\S+$/.test(v) && v.length <= 500), "Link do vídeo inválido (use https://)");

const exercicioSchema = z.object({
  nome: z.string({ error: "Informe o nome" }).trim().min(2, "Informe o nome").max(80, "Nome muito longo"),
  descricao: opcional(1000, "Descrição muito longa"),
  seriesPadrao: opcional(40, "Séries muito longas"),
  videoUrl: urlVideo,
});

export async function listarExercicios(db: Db, opts: { inativos?: boolean } = {}): Promise<Exercicio[]> {
  return db
    .select()
    .from(exerciciosCatalogo)
    .where(opts.inativos ? undefined : eq(exerciciosCatalogo.ativo, true))
    .orderBy(asc(exerciciosCatalogo.nome));
}

export async function criarExercicio(db: Db, dados: unknown): Promise<Exercicio> {
  const d = validar(exercicioSchema, dados);
  const [e] = await db.insert(exerciciosCatalogo).values(d).returning();
  return e;
}

export async function editarExercicio(db: Db, id: string, dados: unknown): Promise<void> {
  const d = validar(exercicioSchema, dados);
  if (!uuidOk(id)) throw new Error("Exercício não encontrado");
  const ativo = (dados as { ativo?: unknown }).ativo !== false;
  const r = await db.update(exerciciosCatalogo).set({ ...d, ativo }).where(eq(exerciciosCatalogo.id, id)).returning({ id: exerciciosCatalogo.id });
  if (!r.length) throw new Error("Exercício não encontrado");
}

// ---------- Token do link ----------

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const TOKEN = /^[A-Za-z0-9_-]{32}$/;
const novoToken = () => randomBytes(24).toString("base64url");

// ---------- Prescrição ----------

export const VALIDADES = [7, 14, 30, 60, 90] as const;

const prescricaoSchema = z.object({
  itens: z
    .array(z.object({ exercicioId: z.string().pipe(z.uuid("Exercício não encontrado")), series: opcional(40, "Séries muito longas") }))
    .min(1, "Escolha pelo menos um exercício")
    .max(15, "No máximo 15 exercícios"),
  orientacoes: opcional(1000, "Orientações muito longas"),
  dias: z.coerce.number().refine((n) => (VALIDADES as readonly number[]).includes(n), "Validade inválida"),
});

/** Nova prescrição: encerra a anterior em vigor e devolve o token do link (só aparece aqui). */
export async function prescrever(
  db: Db,
  autorId: string,
  clienteId: string,
  dados: unknown,
  hoje = hojeISO(),
): Promise<{ prescricao: Prescricao; token: string }> {
  const d = validar(prescricaoSchema, dados);
  if (!uuidOk(clienteId)) throw new Error("Cliente não encontrado");
  const [a] = await db.select({ nome: usuarios.nome, crefito: usuarios.crefito, ativo: usuarios.ativo }).from(usuarios).where(eq(usuarios.id, autorId));
  if (!a?.ativo) throw new Error("Profissional não encontrada");
  if (!a.crefito?.trim()) throw new Error("Cadastre o CREFITO antes de prescrever");
  const [c] = await db.select({ ativo: clientes.ativo }).from(clientes).where(eq(clientes.id, clienteId));
  if (!c?.ativo) throw new Error("Cliente não encontrado");
  const ids = [...new Set(d.itens.map((i) => i.exercicioId))];
  if (ids.length !== d.itens.length) throw new Error("Exercício repetido");
  const cat = await db.select().from(exerciciosCatalogo).where(and(inArray(exerciciosCatalogo.id, ids), eq(exerciciosCatalogo.ativo, true)));
  if (cat.length !== ids.length) throw new Error("Exercício não encontrado");
  const token = novoToken();
  const prescricao = await db.transaction(async (tx) => {
    await tx
      .update(prescricoesExercicio)
      .set({ encerradaEm: new Date(), tokenHash: null })
      .where(and(eq(prescricoesExercicio.clienteId, clienteId), isNull(prescricoesExercicio.encerradaEm)));
    const [p] = await tx
      .insert(prescricoesExercicio)
      .values({
        clienteId,
        profissionalId: autorId,
        profissionalNome: a.nome,
        profissionalCrefito: a.crefito!.trim(),
        orientacoes: d.orientacoes,
        inicio: hoje,
        validaAte: somarDias(hoje, d.dias - 1),
        tokenHash: hash(token),
      })
      .returning();
    await tx.insert(itensPrescricao).values(
      d.itens.map((i, ordem) => {
        const e = cat.find((x) => x.id === i.exercicioId)!;
        return { prescricaoId: p.id, exercicioId: e.id, nome: e.nome, descricao: e.descricao, series: i.series ?? e.seriesPadrao, videoUrl: e.videoUrl, ordem };
      }),
    );
    return p;
  });
  return { prescricao, token };
}

/** Gera um link novo (o anterior para de funcionar). Usado ao reenviar pelo WhatsApp. */
export async function novoLink(db: Db, prescricaoId: string, hoje = hojeISO()): Promise<string> {
  if (!uuidOk(prescricaoId)) throw new Error("Prescrição não encontrada");
  const token = novoToken();
  const r = await db
    .update(prescricoesExercicio)
    .set({ tokenHash: hash(token) })
    .where(and(eq(prescricoesExercicio.id, prescricaoId), isNull(prescricoesExercicio.encerradaEm), gte(prescricoesExercicio.validaAte, hoje)))
    .returning({ id: prescricoesExercicio.id });
  if (!r.length) throw new Error("Prescrição encerrada ou vencida");
  return token;
}

export async function encerrarPrescricao(db: Db, prescricaoId: string): Promise<void> {
  if (!uuidOk(prescricaoId)) throw new Error("Prescrição não encontrada");
  await db
    .update(prescricoesExercicio)
    .set({ encerradaEm: new Date(), tokenHash: null })
    .where(and(eq(prescricoesExercicio.id, prescricaoId), isNull(prescricoesExercicio.encerradaEm)));
}

export type PrescricaoCompleta = Prescricao & { itens: ItemPrescricao[]; feitos: string[]; vigente: boolean };

export async function prescricoesDoCliente(db: Db, clienteId: string, hoje = hojeISO()): Promise<PrescricaoCompleta[]> {
  if (!uuidOk(clienteId)) return [];
  const ps = await db.select().from(prescricoesExercicio).where(eq(prescricoesExercicio.clienteId, clienteId)).orderBy(desc(prescricoesExercicio.criadoEm));
  if (!ps.length) return [];
  const ids = ps.map((p) => p.id);
  const [itens, feitos] = await Promise.all([
    db.select().from(itensPrescricao).where(inArray(itensPrescricao.prescricaoId, ids)).orderBy(asc(itensPrescricao.ordem)),
    db.select({ prescricaoId: feitosExercicio.prescricaoId, data: feitosExercicio.data }).from(feitosExercicio).where(inArray(feitosExercicio.prescricaoId, ids)).orderBy(asc(feitosExercicio.data)),
  ]);
  return ps.map((p) => ({
    ...p,
    itens: itens.filter((i) => i.prescricaoId === p.id),
    feitos: feitos.filter((f) => f.prescricaoId === p.id).map((f) => f.data),
    vigente: !p.encerradaEm && p.validaAte >= hoje,
  }));
}

// ---------- Página pública do link ----------

export type PrescricaoPublica = {
  primeiroNome: string;
  profissionalNome: string;
  profissionalCrefito: string;
  orientacoes: string | null;
  validaAte: string;
  expirada: boolean;
  itens: Pick<ItemPrescricao, "id" | "nome" | "descricao" | "series" | "videoUrl">[];
  fezHoje: boolean;
  /** Dias com "fiz" nos últimos 7 dias (incluindo hoje). */
  semana: { data: string; fez: boolean }[];
};

async function porToken(db: Db, token: string) {
  if (!TOKEN.test(token)) return null;
  const [r] = await db
    .select({ p: prescricoesExercicio, nome: clientes.nome })
    .from(prescricoesExercicio)
    .innerJoin(clientes, eq(clientes.id, prescricoesExercicio.clienteId))
    .where(eq(prescricoesExercicio.tokenHash, hash(token)));
  return r ?? null;
}

export async function buscarPorToken(db: Db, token: string, hoje = hojeISO()): Promise<PrescricaoPublica | null> {
  const r = await porToken(db, token);
  if (!r) return null;
  const desde = somarDias(hoje, -6);
  const [itens, feitos] = await Promise.all([
    db.select({ id: itensPrescricao.id, nome: itensPrescricao.nome, descricao: itensPrescricao.descricao, series: itensPrescricao.series, videoUrl: itensPrescricao.videoUrl }).from(itensPrescricao).where(eq(itensPrescricao.prescricaoId, r.p.id)).orderBy(asc(itensPrescricao.ordem)),
    db.select({ data: feitosExercicio.data }).from(feitosExercicio).where(and(eq(feitosExercicio.prescricaoId, r.p.id), gte(feitosExercicio.data, desde))),
  ]);
  const dias = new Set(feitos.map((f) => f.data));
  return {
    primeiroNome: r.nome.trim().split(/\s+/)[0],
    profissionalNome: r.p.profissionalNome,
    profissionalCrefito: r.p.profissionalCrefito,
    orientacoes: r.p.orientacoes,
    validaAte: r.p.validaAte,
    expirada: !!r.p.encerradaEm || r.p.validaAte < hoje,
    itens,
    fezHoje: dias.has(hoje),
    semana: Array.from({ length: 7 }, (_, i) => somarDias(desde, i)).map((data) => ({ data, fez: dias.has(data) })),
  };
}

export async function marcarFeito(db: Db, token: string, hoje = hojeISO()): Promise<void> {
  const r = await porToken(db, token);
  if (!r) throw new Error("Link inválido");
  if (r.p.encerradaEm || r.p.validaAte < hoje) throw new Error("Este link expirou");
  if (!dataReal(hoje) || hoje < r.p.inicio) throw new Error("Link inválido");
  await db.insert(feitosExercicio).values({ prescricaoId: r.p.id, data: hoje }).onConflictDoNothing();
}
