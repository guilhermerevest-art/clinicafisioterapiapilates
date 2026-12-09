import { db } from "@/db";
import { registrarCheckinPlataforma } from "@/lib/checkin";
import { logarErro } from "@/lib/erros-db";
import { assinaturaWellhubValida } from "@/lib/plataformas";

// Webhook de check-in do Wellhub (Access Control API). Cadastrar no Portal do Parceiro:
// https://<sistema>/api/webhooks/wellhub, com o segredo em WELLHUB_WEBHOOK_SECRET.
// Corpo esperado: { event_type: "checkin", event_data: { user: { unique_token }, gym: { id } } }.
export async function POST(req: Request) {
  const segredo = process.env.WELLHUB_WEBHOOK_SECRET?.trim();
  if (!segredo) return new Response(null, { status: 503 });
  const corpo = await req.text();
  if (corpo.length > 20_000) return new Response(null, { status: 413 });
  if (!assinaturaWellhubValida(corpo, req.headers.get("x-gympass-signature"), segredo))
    return new Response(null, { status: 401 });

  let ev: { event_type?: unknown; event_data?: { user?: { unique_token?: unknown }; gym?: { id?: unknown } } };
  try {
    ev = JSON.parse(corpo);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (ev.event_type !== "checkin") return new Response(null, { status: 204 }); // outros eventos: ignorados
  const gympassId = ev.event_data?.user?.unique_token;
  if (typeof gympassId !== "string" && typeof gympassId !== "number") return new Response(null, { status: 400 });
  const gym = process.env.WELLHUB_GYM_ID?.trim();
  if (gym && ev.event_data?.gym?.id != null && String(ev.event_data.gym.id) !== gym) return new Response(null, { status: 204 });

  try {
    // Guarda sem os dados pessoais extras (nome, e-mail) que vêm no evento.
    const payload = { event_type: ev.event_type, gym: ev.event_data?.gym ?? null };
    await registrarCheckinPlataforma(db, { plataforma: "gympass", chave: String(gympassId), payload });
  } catch (e) {
    logarErro("Webhook Wellhub", e);
    return new Response(null, { status: 500 });
  }
  return new Response(null, { status: 204 });
}
