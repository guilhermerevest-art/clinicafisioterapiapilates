"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { logarErro } from "@/lib/erros-db";
import { escopoDe } from "@/lib/faltas";
import { valoresDe } from "@/lib/form";
import {
  criarInteressado,
  definirPrazoInteressados,
  excluirInteressado,
  marcarExperimental,
  mudarStatusExperimental,
  naoSeguiu,
  podeVerExperimental,
  reabrirInteressado,
} from "@/lib/interessados";
import type { Estado } from "../financeiro/form";

const CONHECIDAS = new Set([
  "Informe o nome",
  "Nome muito longo",
  "Telefone inválido",
  "Escolha de onde veio",
  "Escolha o interesse",
  "Observação muito longa",
  "É preciso o consentimento do interessado",
  "Interessado não encontrado",
  "Este interessado já foi encerrado",
  "Escolha o horário",
  "Data inválida",
  "A data já passou",
  "Horário não encontrado",
  "Data não corresponde ao horário",
  "Não há aula nesse dia",
  "Sem vaga nesta aula",
  "Já tem uma aula experimental marcada",
  "Situação inválida",
  "Aula experimental não encontrada",
  "A aula ainda não aconteceu",
  "Motivo muito longo",
  "Já virou cliente: os dados estão no cadastro dele",
  "Prazo inválido (de 30 a 730 dias)",
]);
const falha = (e: unknown, f?: FormData): Estado => {
  const conhecida = e instanceof Error && CONHECIDAS.has(e.message);
  if (!conhecida) logarErro("Erro inesperado em ação de interessados", e);
  return { erro: conhecida ? (e as Error).message : "Erro inesperado. Tente novamente.", valores: f ? valoresDe(f) : undefined, k: Date.now() };
};
const txt = (f: FormData, k: string) => String(f.get(k) ?? "");

function revalidar(id?: string) {
  revalidatePath("/");
  revalidatePath("/interessados");
  if (id) revalidatePath(`/interessados/${id}`);
}

export async function criarInteressadoAction(_: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirPermissao("interessados:gerenciar");
  let id: string;
  try {
    const i = await criarInteressado(
      db,
      {
        nome: txt(f, "nome"),
        telefone: txt(f, "telefone"),
        origem: txt(f, "origem"),
        interesse: txt(f, "interesse"),
        observacao: txt(f, "observacao"),
        aceitaWhatsapp: f.get("aceitaWhatsapp") === "on",
        consentimento: f.get("consentimento") === "on",
      },
      eu.id,
    );
    id = i.id;
  } catch (e) {
    return falha(e, f);
  }
  revalidar();
  redirect(`/interessados/${id}`);
}

export async function marcarExperimentalAction(interessadoId: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirPermissao("interessados:gerenciar");
  try {
    const [horarioId, data] = txt(f, "aula").split("|");
    await marcarExperimental(db, { interessadoId, horarioId, data }, eu.id);
  } catch (e) {
    return falha(e, f);
  }
  revalidar(interessadoId);
  revalidatePath("/turmas");
  return { ok: true, k: Date.now() };
}

/** Veio / Faltou / Cancelar: da ficha do interessado ou da tela da aula. */
export async function statusExperimentalAction(experimentalId: string, status: string, caminho: string): Promise<Estado> {
  const eu = await exigirPermissao("interessados:gerenciar");
  try {
    // Cancelar: quem cuida dos interessados. Veio/Faltou: professora só nas próprias turmas.
    const esc = escopoDe(eu);
    if (status !== "cancelada" && typeof esc.pilates === "string" && !(await podeVerExperimental(db, esc, experimentalId)))
      throw new Error("Aula experimental não encontrada");
    await mudarStatusExperimental(db, experimentalId, status);
  } catch (e) {
    return falha(e);
  }
  revalidar();
  revalidatePath(caminho);
  return { ok: true, k: Date.now() };
}

export async function naoSeguiuAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("interessados:gerenciar");
  try {
    await naoSeguiu(db, id, txt(f, "motivo"));
  } catch (e) {
    return falha(e, f);
  }
  revalidar(id);
  return { ok: true, k: Date.now() };
}

export async function reabrirAction(id: string): Promise<void> {
  await exigirPermissao("interessados:gerenciar");
  await reabrirInteressado(db, id);
  revalidar(id);
}

export async function excluirAction(id: string): Promise<Estado> {
  await exigirPermissao("interessados:gerenciar");
  try {
    await excluirInteressado(db, id);
  } catch (e) {
    return falha(e);
  }
  revalidar();
  redirect("/interessados");
}

export async function prazoAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("usuarios:gerenciar");
  try {
    await definirPrazoInteressados(db, txt(f, "dias"));
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath("/interessados");
  return { ok: true, k: Date.now() };
}
