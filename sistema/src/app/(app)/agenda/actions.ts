"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarAtendimento, mudarStatusAtendimento, podeAcessarAtendimento, reagendarAtendimento } from "@/lib/atendimentos";
import { logarErro } from "@/lib/erros-db";
import { valoresDe } from "@/lib/form";
import { CONHECIDAS, GENERICA } from "./erros";

export type Estado = { erro?: string; valores?: Record<string, string[]>; k?: number };

const txt = (f: FormData, k: string) => String(f.get(k) ?? "");

const msg = (e: unknown) => {
  if (e instanceof Error && CONHECIDAS.has(e.message)) return e.message;
  logarErro("Erro inesperado em ação da agenda", e);
  return GENERICA;
};

// Atendimento inexistente ou de outra profissional vira 404 (não vaza a existência).
async function acessar(id: string) {
  const eu = await exigirPermissao("agenda:ver");
  const a = await buscarAtendimento(db, id);
  if (!a || !podeAcessarAtendimento(eu, a)) notFound();
  return a;
}

function atualizar(id: string) {
  revalidatePath("/agenda");
  revalidatePath(`/agenda/${id}`);
}

// Botão sem estado: o erro volta como ?erro= na página do atendimento (que só exibe mensagens conhecidas).
export async function mudarStatusAction(id: string, status: string): Promise<void> {
  await acessar(id);
  let erro: string | null = null;
  try {
    await mudarStatusAtendimento(db, id, status);
  } catch (e) {
    erro = msg(e);
  }
  atualizar(id);
  if (erro) redirect(`/agenda/${id}?erro=${encodeURIComponent(erro)}`);
  redirect(`/agenda/${id}`);
}

export async function reagendarAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  await acessar(id);
  try {
    await reagendarAtendimento(db, id, { data: txt(f, "data"), inicio: txt(f, "inicio"), duracaoMin: txt(f, "duracaoMin") });
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  atualizar(id);
  return {};
}
