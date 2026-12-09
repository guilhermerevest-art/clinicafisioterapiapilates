"use server";

import { revalidatePath } from "next/cache";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { definirLimiteReposicoesMes } from "@/lib/configuracoes";
import { logarErro } from "@/lib/erros-db";
import { alunosSumidos, configFaltas, definirConfigFaltas, escopoDe, faltasRecentes, registrarContato } from "@/lib/faltas";
import { valoresDe } from "@/lib/form";
import { apiEvolution, enviarAvisoFalta } from "@/lib/whatsapp";
import type { Estado } from "../financeiro/form";

const CONHECIDAS = new Set([
  "Cliente não encontrado",
  "Cliente não quer receber WhatsApp",
  "Observação muito longa",
  "Período das faltas inválido",
  "Faltas seguidas inválido",
  "Faltas no mês inválido",
  "Dias sem vir inválido",
  "Limite inválido",
]);
const GENERICA = "Erro inesperado. Tente novamente.";
const falha = (e: unknown, f: FormData): Estado => {
  if (!(e instanceof Error && CONHECIDAS.has(e.message))) logarErro("Erro inesperado em ação de faltas", e);
  return { erro: e instanceof Error && CONHECIDAS.has(e.message) ? e.message : GENERICA, valores: valoresDe(f), k: Date.now() };
};

function revalidar() {
  revalidatePath("/");
  revalidatePath("/faltas");
}

/** Acha o cliente nas listas que o usuário pode ver; fora delas, ação recusada. */
async function daLista(clienteId: string) {
  const eu = await exigirPermissao("clientes:ver");
  const escopo = escopoDe(eu);
  const cfg = await configFaltas(db);
  const [f, s] = await Promise.all([faltasRecentes(db, escopo, undefined, cfg), alunosSumidos(db, escopo, undefined, cfg)]);
  const falta = f.find((x) => x.clienteId === clienteId);
  const sumido = s.find((x) => x.clienteId === clienteId);
  if (!falta && !sumido) throw new Error("Cliente não encontrado");
  return { eu, falta, sumido };
}

export async function contatoAction(clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  try {
    const { eu } = await daLista(clienteId);
    await registrarContato(db, { clienteId, usuarioId: eu.id, meio: "manual", observacao: String(f.get("observacao") ?? "") });
  } catch (e) {
    return falha(e, f);
  }
  revalidar();
  return { ok: true, k: Date.now() };
}

export async function whatsappFaltaAction(clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  try {
    const { eu, falta } = await daLista(clienteId);
    const r = await enviarAvisoFalta(db, apiEvolution(), {
      clienteId,
      enviadoPor: eu.id,
      ...(falta
        ? { tipo: "falta" as const, data: falta.ultima.data, aula: falta.ultima.tipo === "fisio" ? "atendimento de fisioterapia" : "aula de Pilates" }
        : { tipo: "sumido" as const }),
    });
    if (r !== "enviada") return { erro: "Não foi possível enviar. Veja o motivo em WhatsApp.", k: Date.now() };
    await registrarContato(db, { clienteId, usuarioId: eu.id, meio: "whatsapp" });
  } catch (e) {
    return falha(e, f);
  }
  revalidar();
  return { ok: true, k: Date.now() };
}

export async function configFaltasAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  try {
    await definirConfigFaltas(db, {
      janelaDias: f.get("janelaDias"),
      seguidas: f.get("seguidas"),
      noMes: f.get("noMes"),
      sumidoDias: f.get("sumidoDias"),
    });
    await definirLimiteReposicoesMes(db, f.get("limiteReposicoes"));
  } catch (e) {
    return falha(e, f);
  }
  revalidar();
  revalidatePath("/turmas/reposicoes");
  return { ok: true, k: Date.now() };
}
