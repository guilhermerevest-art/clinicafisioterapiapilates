"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { logarErro } from "@/lib/erros-db";
import {
  adicionarAdendoAvaliacao,
  criarTeste,
  definirPrazoDoCliente,
  definirPrazoReavaliacaoPadrao,
  editarTeste,
  podeVerEvolucao,
  registrarAvaliacao,
  veEvolucao,
} from "@/lib/evolucao";
import { valoresDe } from "@/lib/form";
import type { Estado } from "../financeiro/form";

const CONHECIDAS = new Set([
  "Cliente não encontrado",
  "Avaliação não encontrada",
  "Teste não encontrado",
  "Data inválida",
  "Nível inválido",
  "Texto muito longo",
  "A data não pode ser futura",
  "Preencha ao menos um teste, o exame, os objetivos ou as observações",
  "Tipo de avaliação inválido",
  "Cadastre o CREFITO antes de registrar",
  "Usuário inativo",
  "Escreva o adendo",
  "Prazo inválido",
  "Informe o nome do teste",
  "Nome muito longo",
  "Unidade muito longa",
  "Ordem inválida",
  "Tipo inválido",
]);
const GENERICA = "Erro inesperado. Tente novamente.";

// Nunca loga o conteúdo: dado de saúde.
const conhecida = (e: unknown) =>
  e instanceof Error && (CONHECIDAS.has(e.message) || / (valor inválido|texto muito longo)$/.test(e.message));
const falha = (e: unknown, f: FormData): Estado => {
  if (!conhecida(e)) logarErro("Erro inesperado em ação da evolução", e);
  return { erro: conhecida(e) ? (e as Error).message : GENERICA, valores: valoresDe(f), k: Date.now() };
};
const txt = (f: FormData, k: string) => String(f.get(k) ?? "");

async function exigirAcesso(clienteId: string) {
  const eu = await exigirPermissao("clientes:ver");
  if (!veEvolucao(eu)) notFound();
  if (!(await podeVerEvolucao(db, eu, clienteId))) notFound();
  return eu;
}

export async function novaAvaliacaoAction(clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirAcesso(clienteId);
  try {
    const medidas = Object.fromEntries([...f.entries()].filter(([k]) => k.startsWith("m:")).map(([k, v]) => [k, String(v)]));
    const exame = Object.fromEntries([...f.entries()].filter(([k]) => k.startsWith("e:")).map(([k, v]) => [k.slice(2), String(v)]));
    await registrarAvaliacao(db, eu, clienteId, {
      data: txt(f, "data"),
      tipo: txt(f, "tipo") || undefined,
      exame,
      nivel: txt(f, "nivel") || undefined,
      objetivos: txt(f, "objetivos"),
      observacoes: txt(f, "observacoes"),
      medidas,
    });
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath(`/clientes/${clienteId}/evolucao`);
  revalidatePath("/");
  redirect(`/clientes/${clienteId}/evolucao`);
}

export async function adendoAvaliacaoAction(clienteId: string, avaliacaoId: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirAcesso(clienteId);
  try {
    await adicionarAdendoAvaliacao(db, eu, avaliacaoId, txt(f, "texto"));
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath(`/clientes/${clienteId}/evolucao`);
  return { ok: true, k: Date.now() };
}

export async function prazoClienteAction(clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirAcesso(clienteId);
  try {
    await definirPrazoDoCliente(db, clienteId, txt(f, "meses"));
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath(`/clientes/${clienteId}/evolucao`);
  return { ok: true, k: Date.now() };
}

const caminhoConfig = "/evolucao/configuracoes";

export async function prazoPadraoAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("prontuario:todos");
  try {
    await definirPrazoReavaliacaoPadrao(db, txt(f, "meses"));
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath(caminhoConfig);
  return { ok: true, k: Date.now() };
}

export async function criarTesteAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("prontuario:todos");
  try {
    await criarTeste(db, {
      nome: txt(f, "nome"),
      unidade: txt(f, "unidade"),
      tipo: txt(f, "tipo"),
      temLado: f.get("temLado") === "on",
      ordem: txt(f, "ordem") || 0,
    });
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath(caminhoConfig);
  return { ok: true, k: Date.now() };
}

export async function editarTesteAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("prontuario:todos");
  try {
    await editarTeste(db, id, {
      nome: txt(f, "nome"),
      unidade: txt(f, "unidade"),
      temLado: f.get("temLado") === "on",
      ordem: txt(f, "ordem") || 0,
      ativo: f.get("ativo") === "on",
    });
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath(caminhoConfig);
  return { ok: true, k: Date.now() };
}
