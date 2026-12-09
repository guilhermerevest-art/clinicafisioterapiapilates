import { db } from "@/db";
import { cronAutorizado } from "@/lib/cron";
import { logarErro } from "@/lib/erros-db";
import { gerarMensalidades } from "@/lib/planos";

// Crontab da VPS, 9h (America/Sao_Paulo): gera as mensalidades que vencem em até 7 dias. Idempotente.
export async function POST(req: Request) {
  if (!cronAutorizado(req)) return new Response(null, { status: 401 });
  try {
    const geradas = await gerarMensalidades(db);
    return Response.json({ geradas });
  } catch (e) {
    logarErro("Cron de cobranças falhou", e);
    return Response.json({ erro: "falhou" }, { status: 500 });
  }
}
