import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { usuarios } from "@/db/schema";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Serializa checagens de conflito por usuária (ids ordenados: sem deadlock). */
export async function travarUsuarios(tx: Tx, ids: string[]) {
  for (const id of [...new Set(ids)].sort()) {
    await tx.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.id, id)).for("update");
  }
}
