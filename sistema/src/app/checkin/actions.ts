"use server";

import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { fazerCheckin, reconhecer, type ResultadoCheckin } from "@/lib/checkin";
import { logarErro } from "@/lib/erros-db";

export type RespostaTotem = { ok: true; r: ResultadoCheckin } | { ok: false; motivo: "nao_reconhecido" | "erro" };

export async function checkinPeloRostoAction(descritor: number[]): Promise<RespostaTotem> {
  const eu = await exigirPermissao("checkin:fazer");
  try {
    const quem = await reconhecer(db, descritor);
    if (!quem) return { ok: false, motivo: "nao_reconhecido" };
    return { ok: true, r: await fazerCheckin(db, { clienteId: quem.clienteId, origem: "rosto", registradoPor: eu.id }) };
  } catch (e) {
    logarErro("Check-in pelo rosto", e);
    return { ok: false, motivo: "erro" };
  }
}
