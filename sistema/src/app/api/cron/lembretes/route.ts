import { db } from "@/db";
import { cronAutorizado } from "@/lib/cron";
import { logarErro } from "@/lib/erros-db";
import { apiEvolution, enviarLembretes } from "@/lib/whatsapp";

// Crontab da VPS, 18h (America/Sao_Paulo): lembretes das aulas e atendimentos de amanhã com link de
// confirmação, e aviso de vaga à 1ª da lista de espera. Idempotente.
export async function POST(req: Request) {
  if (!cronAutorizado(req)) return new Response(null, { status: 401 });
  try {
    const base = process.env.APP_URL || new URL(req.url).origin;
    return Response.json(await enviarLembretes(db, apiEvolution(), { base }));
  } catch (e) {
    logarErro("Cron de lembretes falhou", e);
    return Response.json({ erro: "falhou" }, { status: 500 });
  }
}
