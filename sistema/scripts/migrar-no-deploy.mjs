// Roda as migrations pendentes antes do build de PRODUÇÃO na Vercel, com a DATABASE_URL de lá.
// Em preview e na máquina local não faz nada (preview não deve mexer no banco de produção).
// Se a migração falhar, o build falha e a versão anterior continua no ar.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

if (process.env.VERCEL_ENV !== "production") {
  console.log(`Migração pulada (VERCEL_ENV=${process.env.VERCEL_ENV ?? "local"}).`);
  process.exit(0);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL ausente no build de produção.");
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  await migrate(drizzle(pool), { migrationsFolder: "./src/db/migrations" });
  console.log("Migrations aplicadas.");
} catch (e) {
  console.error("Falha na migração:", e instanceof Error ? e.message : e, e?.cause?.message ?? "");
  process.exitCode = 1;
} finally {
  await pool.end();
}
