"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { forbidden, notFound } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { criarAceite, definirModeloDocumento } from "@/lib/aceites";
import { podeVerCliente } from "@/lib/clientes";
import { logarErro } from "@/lib/erros-db";
import { valoresDe } from "@/lib/form";
import { pode } from "@/lib/permissoes";
import { apiEvolution, enviarDocumento } from "@/lib/whatsapp";
import type { Estado } from "../../../financeiro/form";

const CONHECIDAS = new Set([
  "Documento inválido",
  "Cliente não encontrado",
  "Cliente inativo",
  "Cadastre o CPF do cliente antes",
  "Cliente não quer receber WhatsApp",
  "Texto muito curto",
  "Texto muito longo",
]);
const falha = (e: unknown, f?: FormData): Estado => {
  const ok = e instanceof Error && CONHECIDAS.has(e.message);
  if (!ok) logarErro("Erro inesperado em documentos", e);
  return { erro: ok ? (e as Error).message : "Erro inesperado. Tente novamente.", valores: f ? valoresDe(f) : undefined, k: Date.now() };
};

async function baseUrl() {
  if (process.env.APP_URL) return process.env.APP_URL;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

async function acessar(clienteId: string) {
  const eu = await exigirPermissao("clientes:editar");
  if (!(await podeVerCliente(db, eu, clienteId))) notFound();
  return eu;
}

export async function enviarDocumentoAction(clienteId: string, tipo: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await acessar(clienteId);
  try {
    const r = await enviarDocumento(db, apiEvolution(), { clienteId, tipo, base: await baseUrl(), enviadoPor: eu.id });
    revalidatePath(`/clientes/${clienteId}/documentos`);
    if (r !== "enviada") return { erro: "Não foi possível enviar pelo WhatsApp. Gere o link e mande à mão.", k: Date.now() };
  } catch (e) {
    return falha(e, f);
  }
  return { ok: true, k: Date.now() };
}

export async function gerarLinkAction(clienteId: string, tipo: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await acessar(clienteId);
  let link: string;
  try {
    const { token } = await criarAceite(db, { clienteId, tipo, criadoPor: eu.id });
    link = `${(await baseUrl()).replace(/\/+$/, "")}/a/${token}`;
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath(`/clientes/${clienteId}/documentos`);
  return { ok: true, link, k: Date.now() };
}

export async function modeloDocumentoAction(tipo: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirPermissao("clientes:editar");
  if (!pode(eu.papeis, "usuarios:gerenciar")) forbidden();
  try {
    await definirModeloDocumento(db, tipo, f.get("texto"));
  } catch (e) {
    return falha(e, f);
  }
  return { ok: true, k: Date.now() };
}
