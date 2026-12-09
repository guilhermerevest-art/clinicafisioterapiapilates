"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { podeVerAnamnese, salvarAnamnese } from "@/lib/anamnese";
import { logarErro } from "@/lib/erros-db";
import { valoresDe } from "@/lib/form";
import type { Estado } from "../../../financeiro/form";

const CONHECIDAS = new Set([
  "Cliente não encontrado",
  "Cliente anonimizado: cadastro travado",
  "Usuário inativo",
  "Preencha ao menos um campo da anamnese",
  "Dor: use um número de 0 a 10",
  "Condição de saúde inválida",
]);
// Nunca loga o conteúdo: dado de saúde.
const conhecida = (e: unknown) => e instanceof Error && (CONHECIDAS.has(e.message) || /: (texto muito longo|opção inválida)$/.test(e.message));

export async function salvarAnamneseAction(clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirPermissao("clientes:ver");
  if (!(await podeVerAnamnese(db, eu, clienteId))) notFound();
  try {
    const bruto: Record<string, unknown> = {};
    for (const k of new Set(f.keys())) {
      if (k.startsWith("$ACTION")) continue;
      bruto[k] = k === "condicoes" ? f.getAll(k).map(String) : String(f.get(k) ?? "");
    }
    await salvarAnamnese(db, eu, clienteId, bruto);
  } catch (e) {
    if (!conhecida(e)) logarErro("Erro inesperado ao salvar anamnese", e);
    return { erro: conhecida(e) ? (e as Error).message : "Erro inesperado. Tente novamente.", valores: valoresDe(f), k: Date.now() };
  }
  revalidatePath(`/clientes/${clienteId}`);
  redirect(`/clientes/${clienteId}?aba=anamnese`);
}
