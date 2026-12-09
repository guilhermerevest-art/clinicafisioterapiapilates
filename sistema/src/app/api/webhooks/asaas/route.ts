import { db } from "@/db";
import { processarWebhookAsaas, tokenWebhookValido } from "@/lib/asaas";
import { logarErro } from "@/lib/erros-db";
import { emitirNotasDepois } from "@/lib/notas-depois";

// Webhook do Asaas. Autenticado pelo token configurado no Asaas (header asaas-access-token), checado antes de ler o corpo.
export async function POST(req: Request) {
  if (!tokenWebhookValido(req.headers.get("asaas-access-token"))) return new Response(null, { status: 401 });
  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  try {
    const r = await processarWebhookAsaas(db, corpo);
    if (r === "ok") emitirNotasDepois();
    return Response.json({ r });
  } catch (e) {
    // 500 faz o Asaas reenviar; o id do evento evita tratar duas vezes.
    logarErro("Webhook do Asaas falhou", e);
    return new Response(null, { status: 500 });
  }
}
