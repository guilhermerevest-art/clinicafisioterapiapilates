"use server";

import { revalidatePath } from "next/cache";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { fazerCheckin, validarCheckin } from "@/lib/checkin";
import { logarErro } from "@/lib/erros-db";

export type Estado = { erro?: string; ok?: string; k?: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Para quem não usa o reconhecimento facial: mesma regra do tablet (aula do momento + plataforma).
export async function checkinManualAction(_: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirPermissao("checkin:fazer");
  const clienteId = String(f.get("clienteId") ?? "");
  if (!UUID.test(clienteId)) return { erro: "Escolha a aluna", k: Date.now() };
  try {
    const r = await fazerCheckin(db, { clienteId, origem: "manual", registradoPor: eu.id });
    revalidatePath("/checkins");
    return { ok: r.repetido ? `${r.primeiroNome} já tinha feito check-in.` : `Check-in de ${r.primeiroNome} registrado.`, k: Date.now() };
  } catch (e) {
    logarErro("Check-in manual", e);
    return { erro: "Não foi possível registrar o check-in.", k: Date.now() };
  }
}

export async function revalidarAction(checkinId: string): Promise<void> {
  await exigirPermissao("checkin:fazer");
  if (!UUID.test(checkinId)) return;
  try {
    await validarCheckin(db, checkinId);
  } catch (e) {
    logarErro("Validar check-in", e);
  }
  revalidatePath("/checkins");
}
