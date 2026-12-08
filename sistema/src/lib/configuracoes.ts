import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { configuracoes } from "@/db/schema";

const CHAVE = "reposicao_validade_dias";

export async function validadeReposicaoDias(db: Db): Promise<number> {
  const [r] = await db.select({ valor: configuracoes.valor }).from(configuracoes).where(eq(configuracoes.chave, CHAVE));
  return r ? Number(r.valor) : 30;
}

export async function definirValidadeReposicao(db: Db, dias: unknown): Promise<void> {
  const r = z.coerce.number().int().min(1).max(365).safeParse(dias === "" || dias === null ? NaN : dias);
  if (!r.success) throw new Error("Validade inválida");
  const valor = String(r.data);
  await db.insert(configuracoes).values({ chave: CHAVE, valor }).onConflictDoUpdate({ target: configuracoes.chave, set: { valor } });
}
