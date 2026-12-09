"use server";

import { revalidatePath } from "next/cache";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { logarErro } from "@/lib/erros-db";
import { valoresDe } from "@/lib/form";
import { apiEvolution, definirModelo, enviarCartaoHorarios, enviarRecibo, type Resultado } from "@/lib/whatsapp";
import type { Estado } from "../financeiro/form";

const CONHECIDAS = new Set([
  "A aluna não tem turmas ativas",
  "Cliente não encontrado",
  "Cliente não quer receber WhatsApp",
  "Modelo não encontrado",
  "O lembrete precisa do {link} de confirmação",
  "Pagamento estornado",
  "Pagamento não encontrado",
  "Texto muito longo",
]);
const GENERICA = "Erro inesperado. Tente novamente.";

const msg = (e: unknown) => {
  if (e instanceof Error && (CONHECIDAS.has(e.message) || e.message.startsWith("Variável desconhecida: {"))) return e.message;
  logarErro("Erro inesperado em ação do WhatsApp", e);
  return GENERICA;
};
const falha = (e: unknown, f: FormData): Estado => ({ erro: msg(e), valores: valoresDe(f), k: Date.now() });

function resultado(r: Resultado): Estado {
  if (r === "enviada") return { ok: true, k: Date.now() };
  return { erro: "Não foi possível enviar. Veja o motivo no registro de mensagens.", k: Date.now() };
}

export async function modeloAction(tipo: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("whatsapp:gerenciar");
  try {
    await definirModelo(db, tipo, f.get("texto"));
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath("/whatsapp");
  return { ok: true, k: Date.now() };
}

export async function cartaoAction(clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirPermissao("whatsapp:gerenciar");
  let r: Resultado;
  try {
    r = await enviarCartaoHorarios(db, apiEvolution(), clienteId, eu.id);
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath("/whatsapp");
  return resultado(r);
}

export async function reciboAction(pagamentoId: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirPermissao("whatsapp:gerenciar");
  let r: Resultado;
  try {
    r = await enviarRecibo(db, apiEvolution(), pagamentoId, eu.id);
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath("/whatsapp");
  return resultado(r);
}
