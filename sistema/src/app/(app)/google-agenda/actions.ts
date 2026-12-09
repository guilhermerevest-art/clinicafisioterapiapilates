"use server";

import { revalidatePath } from "next/cache";
import { forbidden, redirect } from "next/navigation";
import { usuarioAtual } from "@/auth";
import { db } from "@/db";
import { logarErro } from "@/lib/erros-db";
import { apiGoogle, desconectar, podeUsarGoogle, sincronizarConta } from "@/lib/google-agenda";

async function eu() {
  const u = await usuarioAtual();
  if (!u) redirect("/login");
  if (!podeUsarGoogle(u.papeis)) forbidden();
  return u;
}

export async function desconectarAction(): Promise<void> {
  const u = await eu();
  await desconectar(db, apiGoogle(), u.id);
  revalidatePath("/google-agenda");
  redirect("/google-agenda?desconectado=1");
}

export async function sincronizarAgoraAction(): Promise<void> {
  const u = await eu();
  const api = apiGoogle();
  let q = "sincronizado=1";
  if (api) {
    try {
      const r = await sincronizarConta(db, api, u.id);
      if (r === "expirada") q = "erro=expirada";
      else if (r === "ocupado") q = "sincronizando=1";
      else if (typeof r === "object" && r.pendentes) q = "pendentes=1";
    } catch (e) {
      logarErro("Google: sincronizar agora falhou", e);
      q = "erro=google";
    }
  }
  revalidatePath("/google-agenda");
  redirect(`/google-agenda?${q}`);
}
