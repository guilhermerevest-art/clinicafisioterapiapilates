"use server";

import { revalidatePath } from "next/cache";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { logarErro } from "@/lib/erros-db";
import { anonimizarCliente, renovarTermo } from "@/lib/lgpd";
import type { Estado } from "../../../financeiro/form";
import { sincronizarGoogleDepois } from "@/lib/google-depois";

const CONHECIDAS = new Set(["Cliente não encontrado", "Cliente já anonimizado", "Inative o cliente antes", "Cliente tem atendimento marcado"]);
const falha = (e: unknown): Estado => {
  const ok = e instanceof Error && CONHECIDAS.has(e.message);
  if (!ok) logarErro("Erro inesperado em ação de LGPD", e);
  return { erro: ok ? (e as Error).message : "Erro inesperado. Tente novamente.", k: Date.now() };
};

export async function renovarTermoAction(clienteId: string): Promise<Estado> {
  const eu = await exigirPermissao("usuarios:gerenciar");
  try {
    await renovarTermo(db, clienteId, eu.id);
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/clientes/${clienteId}/lgpd`);
  revalidatePath("/lgpd");
  return { ok: true, k: Date.now() };
}

export async function anonimizarAction(clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirPermissao("usuarios:gerenciar");
  sincronizarGoogleDepois();
  if (f.get("confirmo") !== "on") return { erro: "Marque a confirmação: isso não tem volta.", k: Date.now() };
  try {
    await anonimizarCliente(db, clienteId, eu.id);
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/clientes/${clienteId}`);
  revalidatePath(`/clientes/${clienteId}/lgpd`);
  revalidatePath("/clientes");
  revalidatePath("/lgpd");
  return { ok: true, k: Date.now() };
}
