"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarAtendimento } from "@/lib/atendimentos";
import { logarErro } from "@/lib/erros-db";
import { valoresDe } from "@/lib/form";
import { adicionarAdendo, arquivarRegistro, CAMPOS_AVALIACAO, podeVerProntuario, registrarNoProntuario } from "@/lib/prontuario";
import { CONHECIDAS, GENERICA } from "./erros";

export type Estado = { erro?: string; ok?: boolean; valores?: Record<string, string[]>; k?: number };

const txt = (f: FormData, k: string) => String(f.get(k) ?? "");

// Nunca loga o conteúdo: dado de saúde (logarErro só leva nome e código).
const msg = (e: unknown) => {
  if (e instanceof Error && CONHECIDAS.has(e.message)) return e.message;
  logarErro("Erro inesperado em ação do prontuário", e);
  return GENERICA;
};

async function exigirAcesso(clienteId: string) {
  const eu = await exigirPermissao("prontuario:ver");
  if (!(await podeVerProntuario(db, eu, clienteId))) notFound();
  return eu;
}

export async function registrarAction(clienteId: string, atendimentoId: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirAcesso(clienteId);
  const a = await buscarAtendimento(db, atendimentoId);
  if (!a || a.clienteId !== clienteId) notFound();
  try {
    const dados = Object.fromEntries([...CAMPOS_AVALIACAO.map(([k]) => [k, txt(f, k)]), ["texto", txt(f, "texto")]]);
    await registrarNoProntuario(db, eu, atendimentoId, dados);
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  revalidatePath(`/clientes/${clienteId}/prontuario`);
  revalidatePath(`/agenda/${atendimentoId}`);
  redirect(`/clientes/${clienteId}/prontuario`);
}

export async function adendoAction(clienteId: string, registroId: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirAcesso(clienteId);
  try {
    await adicionarAdendo(db, eu, registroId, txt(f, "texto"));
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  revalidatePath(`/clientes/${clienteId}/prontuario`);
  return { ok: true, k: Date.now() };
}

export async function arquivarAction(clienteId: string, registroId: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirAcesso(clienteId);
  try {
    await arquivarRegistro(db, eu, registroId, txt(f, "motivo"));
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  revalidatePath(`/clientes/${clienteId}/prontuario`);
  return { ok: true, k: Date.now() };
}
