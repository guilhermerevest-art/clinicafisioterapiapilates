import { db } from "@/db";
import { registrarCheckinPlataforma } from "@/lib/checkin";
import { logarErro } from "@/lib/erros-db";
import { chaveWebhookValida, urlTotalpassConfiavel } from "@/lib/plataformas";

// Webhook de check-in do TotalPass (evento CHECK_IN_CREATED). Cadastrar com o método "create" da
// API webhook_checkin: https://<sistema>/api/webhooks/totalpass?chave=<TOTALPASS_WEBHOOK_SECRET>.
// A aluna é encontrada pelo CPF (user.document_number); a confirmação usa o "endpoint" recebido.
export async function POST(req: Request) {
  const segredo = process.env.TOTALPASS_WEBHOOK_SECRET?.trim();
  if (!segredo) return new Response(null, { status: 503 });
  if (!chaveWebhookValida(new URL(req.url).searchParams.get("chave"), segredo)) return new Response(null, { status: 401 });
  const corpo = await req.text();
  if (corpo.length > 20_000) return new Response(null, { status: 413 });

  let ev: {
    type?: unknown;
    endpoint?: unknown;
    check_in?: { expires_at?: unknown };
    user?: { document_number?: unknown };
  };
  try {
    ev = JSON.parse(corpo);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (ev.type !== "CHECK_IN_CREATED") return new Response(null, { status: 204 });
  const cpf = typeof ev.user?.document_number === "string" ? ev.user.document_number.replace(/\D/g, "") : "";
  const endpoint = typeof ev.endpoint === "string" ? ev.endpoint : "";
  if (cpf.length !== 11 || !urlTotalpassConfiavel(endpoint)) return new Response(null, { status: 400 });
  const expira = typeof ev.check_in?.expires_at === "string" ? new Date(ev.check_in.expires_at) : null;

  // Guarda sem os dados pessoais extras (nome, e-mail, telefone) que o TotalPass manda.
  const payload = { type: ev.type, check_in: ev.check_in ?? null };
  try {
    await registrarCheckinPlataforma(db, {
      plataforma: "totalpass",
      chave: cpf,
      confirmacaoUrl: endpoint,
      expiraEm: expira && !Number.isNaN(expira.getTime()) ? expira : null,
      payload,
    });
  } catch (e) {
    logarErro("Webhook TotalPass", e);
    return new Response(null, { status: 500 });
  }
  return new Response(null, { status: 204 });
}
