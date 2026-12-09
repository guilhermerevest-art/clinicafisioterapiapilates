// Dados fictícios no banco de PRODUÇÃO, pelo deploy da Vercel (a VPS só aceita conexão de lá).
// O pedido fica em ficticios-producao.txt: "criar", "apagar" ou "nada".
// - criar: cria a massa de dados se ainda não existir (deploys seguintes não duplicam);
// - apagar: apaga só os dados fictícios;
// - nada: não faz nada.
// Em preview e na máquina local não faz nada. Falha aqui não derruba o deploy (fica no log do build).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

if (process.env.VERCEL_ENV !== "production") {
  console.log(`Dados fictícios: pulado (VERCEL_ENV=${process.env.VERCEL_ENV ?? "local"}).`);
  process.exit(0);
}
const pedido = readFileSync(new URL("../ficticios-producao.txt", import.meta.url), "utf8").trim();
if (pedido !== "criar" && pedido !== "apagar") {
  console.log(`Dados fictícios: nada a fazer (pedido "${pedido}").`);
  process.exit(0);
}
const host = new URL(process.env.DATABASE_URL ?? "postgres://x").hostname;
const r = spawnSync("npx", ["tsx", "src/scripts/ficticios.ts", pedido, `--confirmar=${host}`, "--se-preciso"], { stdio: "inherit", env: process.env });
if (r.status !== 0) console.error(`Dados fictícios: FALHOU ao ${pedido} (o deploy segue).`);
