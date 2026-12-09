import { db } from "@/db";
import { apagarFicticios, criarFicticios, existemFicticios } from "@/lib/ficticios";

// Uso:
//   npm run ficticios:criar  -- --confirmar=<host do banco>
//   npm run ficticios:apagar -- --confirmar=<host do banco>
// O host tem de ser digitado de propósito: evita rodar sem querer no banco errado (ex.: produção).

async function main() {
  const acao = process.argv[2];
  if (acao !== "criar" && acao !== "apagar") throw new Error("Use: ficticios.ts criar|apagar --confirmar=<host do banco>");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Defina DATABASE_URL (no .env ou na linha de comando)");
  const { hostname, pathname } = new URL(url);
  const confirmado = process.argv.find((a) => a.startsWith("--confirmar="))?.slice("--confirmar=".length);
  console.log(`Banco: ${hostname}${pathname}`);
  if (confirmado !== hostname) {
    throw new Error(`Para ${acao === "criar" ? "criar" : "apagar"} os dados fictícios neste banco, repita com --confirmar=${hostname}`);
  }
  if (acao === "criar" && process.argv.includes("--se-preciso") && (await existemFicticios(db))) {
    console.log("Dados fictícios já existem neste banco; nada a fazer.");
    return;
  }
  const resumo = acao === "criar" ? await criarFicticios(db) : await apagarFicticios(db);
  const linhas = Object.entries(resumo);
  if (!linhas.length) console.log("Nada a apagar: não há dados fictícios neste banco.");
  for (const [tabela, n] of linhas) console.log(`  ${tabela.padEnd(24)} ${n}`);
  console.log(acao === "criar" ? "Dados fictícios criados." : "Dados fictícios apagados.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => process.exit());
