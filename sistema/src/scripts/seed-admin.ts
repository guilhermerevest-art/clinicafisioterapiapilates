import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { usuarios } from "@/db/schema";
import { criarUsuario } from "@/lib/usuarios";

async function main() {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(usuarios)
    .where(and(eq(usuarios.ativo, true), sql`'admin' = ANY(${usuarios.papeis})`));
  if (n > 0) {
    console.log("Já existe admin ativa; nada a fazer.");
    return;
  }
  const { SEED_ADMIN_NOME, SEED_ADMIN_EMAIL, SEED_ADMIN_SENHA, SEED_ADMIN_CREFITO } = process.env;
  if (!SEED_ADMIN_NOME || !SEED_ADMIN_EMAIL || !SEED_ADMIN_SENHA || !SEED_ADMIN_CREFITO) {
    throw new Error("Defina SEED_ADMIN_NOME, SEED_ADMIN_EMAIL, SEED_ADMIN_SENHA e SEED_ADMIN_CREFITO no .env");
  }
  await criarUsuario(db, {
    nome: SEED_ADMIN_NOME,
    email: SEED_ADMIN_EMAIL,
    senha: SEED_ADMIN_SENHA,
    crefito: SEED_ADMIN_CREFITO,
    papeis: ["admin", "fisioterapeuta", "professora"],
  });
  console.log(`Admin criada: ${SEED_ADMIN_EMAIL}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => process.exit());
