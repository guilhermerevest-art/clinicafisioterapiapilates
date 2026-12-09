"use server";

import { revalidatePath } from "next/cache";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import {
  cancelarDespesa,
  criarCategoria,
  criarDespesa,
  criarRecorrente,
  definirCategoriaAtiva,
  desfazerPagamentoDespesa,
  encerrarRecorrente,
  pagarDespesa,
  renomearCategoria,
} from "@/lib/despesas";
import { logarErro } from "@/lib/erros-db";
import { valoresDe } from "@/lib/form";
import { definirRegraComissao, desativarRegra, pagarComissao } from "@/lib/relatorios";
import { CONHECIDAS, GENERICA } from "./erros";
import type { Estado } from "./form";

const txt = (f: FormData, k: string) => String(f.get(k) ?? "");
const tudo = (f: FormData) =>
  Object.fromEntries([...f.keys()].filter((k) => !k.startsWith("$ACTION")).map((k) => [k, k === "pagaHoje" ? f.get(k) === "on" : txt(f, k)]));
const msg = (e: unknown) => {
  if (e instanceof Error && CONHECIDAS.has(e.message)) return e.message;
  logarErro("Erro inesperado em ação de despesas", e);
  return GENERICA;
};
const falha = (e: unknown, f: FormData): Estado => ({ erro: msg(e), valores: valoresDe(f), k: Date.now() });

async function rodar(f: FormData, fn: () => Promise<unknown>, ...caminhos: string[]): Promise<Estado> {
  await exigirPermissao("financeiro:ver");
  try {
    await fn();
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath("/financeiro");
  for (const c of caminhos) revalidatePath(c);
  return { ok: true, k: Date.now() };
}

export async function criarDespesaAction(_: Estado, f: FormData): Promise<Estado> {
  return rodar(f, () => criarDespesa(db, tudo(f)), "/financeiro/despesas");
}
export async function pagarDespesaAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  return rodar(f, () => pagarDespesa(db, id, tudo(f)), "/financeiro/despesas");
}
export async function cancelarDespesaAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  return rodar(f, () => cancelarDespesa(db, id, txt(f, "motivo")), "/financeiro/despesas");
}
export async function desfazerPagamentoAction(id: string): Promise<void> {
  await exigirPermissao("financeiro:ver");
  try {
    await desfazerPagamentoDespesa(db, id);
  } catch (e) {
    logarErro("Erro ao desfazer pagamento de despesa", e);
  }
  revalidatePath("/financeiro/despesas");
}
export async function criarRecorrenteAction(_: Estado, f: FormData): Promise<Estado> {
  return rodar(f, () => criarRecorrente(db, tudo(f)), "/financeiro/despesas", "/financeiro/despesas/fixas");
}
export async function encerrarRecorrenteAction(id: string): Promise<void> {
  await exigirPermissao("financeiro:ver");
  await encerrarRecorrente(db, id).catch((e) => logarErro("Erro ao encerrar conta fixa", e));
  revalidatePath("/financeiro/despesas/fixas");
}
export async function criarCategoriaAction(_: Estado, f: FormData): Promise<Estado> {
  return rodar(f, () => criarCategoria(db, txt(f, "nome")), "/financeiro/despesas/fixas");
}
export async function renomearCategoriaAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  return rodar(f, () => renomearCategoria(db, id, txt(f, "nome")), "/financeiro/despesas/fixas");
}
export async function categoriaAtivaAction(id: string, ativa: boolean): Promise<void> {
  await exigirPermissao("financeiro:ver");
  await definirCategoriaAtiva(db, id, ativa).catch((e) => logarErro("Erro ao mudar categoria", e));
  revalidatePath("/financeiro/despesas/fixas");
}
export async function regraComissaoAction(_: Estado, f: FormData): Promise<Estado> {
  return rodar(f, () => definirRegraComissao(db, tudo(f)), "/financeiro/comissoes");
}
export async function desativarRegraAction(id: string): Promise<void> {
  await exigirPermissao("financeiro:ver");
  await desativarRegra(db, id).catch((e) => logarErro("Erro ao desativar regra", e));
  revalidatePath("/financeiro/comissoes");
}
export async function pagarComissaoAction(profissionalId: string, mes: string, _: Estado, f: FormData): Promise<Estado> {
  return rodar(f, () => pagarComissao(db, { ...tudo(f), profissionalId, mes }), "/financeiro/comissoes", "/financeiro/despesas");
}
