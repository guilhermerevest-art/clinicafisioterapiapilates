import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { configuracoes } from "@/db/schema";

const CHAVE = "reposicao_validade_dias";

export async function validadeReposicaoDias(db: Db): Promise<number> {
  const [r] = await db.select({ valor: configuracoes.valor }).from(configuracoes).where(eq(configuracoes.chave, CHAVE));
  return r ? Number(r.valor) : 30;
}

const CHAVE_FALTA = "fisio_falta_desconta";

export async function faltaSemAvisoDesconta(db: Db): Promise<boolean> {
  const [r] = await db.select({ valor: configuracoes.valor }).from(configuracoes).where(eq(configuracoes.chave, CHAVE_FALTA));
  return r?.valor === "true";
}

export async function definirFaltaSemAvisoDesconta(db: Db, valor: boolean): Promise<void> {
  const v = String(valor);
  await db.insert(configuracoes).values({ chave: CHAVE_FALTA, valor: v }).onConflictDoUpdate({ target: configuracoes.chave, set: { valor: v } });
}

export async function definirValidadeReposicao(db: Db, dias: unknown): Promise<void> {
  const r = z.coerce.number().int().min(1).max(365).safeParse(dias === "" || dias === null ? NaN : dias);
  if (!r.success) throw new Error("Validade inválida");
  const valor = String(r.data);
  await db.insert(configuracoes).values({ chave: CHAVE, valor }).onConflictDoUpdate({ target: configuracoes.chave, set: { valor } });
}

export type Expediente = { abre: string; fecha: string; dias: number[] };

const CHAVE_EXPEDIENTE = "expediente";
const EXPEDIENTE_PADRAO: Expediente = { abre: "07:00", fecha: "20:00", dias: [1, 2, 3, 4, 5] };

const hhmm = z.string({ error: "Horário inválido" }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido");
const expedienteSchema = z
  .object({
    abre: hhmm,
    fecha: hhmm,
    dias: z
      .array(z.number({ error: "Dia inválido" }).int("Dia inválido").min(1, "Dia inválido").max(6, "Dia inválido"), { error: "Escolha ao menos um dia" })
      .min(1, "Escolha ao menos um dia"),
  })
  .refine((e) => e.fecha > e.abre, "Horário inválido");

export async function expediente(db: Db): Promise<Expediente> {
  const [r] = await db.select({ valor: configuracoes.valor }).from(configuracoes).where(eq(configuracoes.chave, CHAVE_EXPEDIENTE));
  if (!r) return EXPEDIENTE_PADRAO;
  try {
    const p = expedienteSchema.safeParse(JSON.parse(r.valor));
    return p.success ? p.data : EXPEDIENTE_PADRAO;
  } catch {
    return EXPEDIENTE_PADRAO;
  }
}

export async function definirExpediente(db: Db, dados: unknown): Promise<void> {
  const r = expedienteSchema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues[0].message);
  const valor = JSON.stringify({ ...r.data, dias: [...new Set(r.data.dias)].sort((a, b) => a - b) });
  await db.insert(configuracoes).values({ chave: CHAVE_EXPEDIENTE, valor }).onConflictDoUpdate({ target: configuracoes.chave, set: { valor } });
}

const CHAVE_LIMITE = "reposicao_limite_mes";

/** Máximo de créditos de reposição por aluna no mês da falta; 0 = sem limite. */
export async function limiteReposicoesMes(db: Db): Promise<number> {
  const [r] = await db.select({ valor: configuracoes.valor }).from(configuracoes).where(eq(configuracoes.chave, CHAVE_LIMITE));
  return r ? Number(r.valor) : 0;
}

export async function definirLimiteReposicoesMes(db: Db, limite: unknown): Promise<void> {
  const r = z.coerce.number().int().min(0).max(31).safeParse(limite === "" || limite === null ? NaN : limite);
  if (!r.success) throw new Error("Limite inválido");
  const valor = String(r.data);
  await db.insert(configuracoes).values({ chave: CHAVE_LIMITE, valor }).onConflictDoUpdate({ target: configuracoes.chave, set: { valor } });
}
