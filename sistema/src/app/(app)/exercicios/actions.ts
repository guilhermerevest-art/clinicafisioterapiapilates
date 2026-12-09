"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { logarErro } from "@/lib/erros-db";
import { criarExercicio, editarExercicio, encerrarPrescricao, prescrever, prescricoesDoCliente } from "@/lib/exercicios";
import { valoresDe } from "@/lib/form";
import { podeVerProntuario } from "@/lib/prontuario";
import { apiEvolution, enviarExercicios } from "@/lib/whatsapp";
import type { Estado } from "../financeiro/form";

const CONHECIDAS = new Set([
  "Informe o nome",
  "Nome muito longo",
  "Descrição muito longa",
  "Séries muito longas",
  "Link do vídeo inválido (use https://)",
  "Exercício não encontrado",
  "Escolha pelo menos um exercício",
  "No máximo 15 exercícios",
  "Exercício repetido",
  "Orientações muito longas",
  "Validade inválida",
  "Cadastre o CREFITO antes de prescrever",
  "Profissional não encontrada",
  "Cliente não encontrado",
  "Prescrição não encontrada",
  "Prescrição encerrada ou vencida",
  "Cliente não quer receber WhatsApp",
]);
const falha = (e: unknown, f?: FormData): Estado => {
  const ok = e instanceof Error && CONHECIDAS.has(e.message);
  if (!ok) logarErro("Erro inesperado em exercícios", e);
  return { erro: ok ? (e as Error).message : "Erro inesperado. Tente novamente.", valores: f ? valoresDe(f) : undefined, k: Date.now() };
};
const txt = (f: FormData, k: string) => String(f.get(k) ?? "");

async function baseUrl() {
  if (process.env.APP_URL) return process.env.APP_URL;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

// ---------- Catálogo ----------

export async function criarExercicioAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("prontuario:ver");
  try {
    await criarExercicio(db, { nome: txt(f, "nome"), descricao: txt(f, "descricao"), seriesPadrao: txt(f, "seriesPadrao"), videoUrl: txt(f, "videoUrl") });
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath("/exercicios");
  return { ok: true, k: Date.now() };
}

export async function editarExercicioAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("prontuario:ver");
  try {
    await editarExercicio(db, id, {
      nome: txt(f, "nome"),
      descricao: txt(f, "descricao"),
      seriesPadrao: txt(f, "seriesPadrao"),
      videoUrl: txt(f, "videoUrl"),
      ativo: f.get("ativo") === "on",
    });
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath("/exercicios");
  return { ok: true, k: Date.now() };
}

// ---------- Prescrição ----------

async function daFicha(clienteId: string) {
  const eu = await exigirPermissao("prontuario:ver");
  if (!(await podeVerProntuario(db, eu, clienteId))) throw new Error("Cliente não encontrado");
  return eu;
}

async function daPrescricao(clienteId: string, prescricaoId: string) {
  const eu = await daFicha(clienteId);
  if (!(await prescricoesDoCliente(db, clienteId)).some((p) => p.id === prescricaoId)) throw new Error("Prescrição não encontrada");
  return eu;
}

export async function prescreverAction(clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  try {
    const eu = await daFicha(clienteId);
    const itens = f.getAll("exercicio").map(String).map((exercicioId) => ({ exercicioId, series: txt(f, `series:${exercicioId}`) }));
    const { prescricao } = await prescrever(db, eu.id, clienteId, { itens, orientacoes: txt(f, "orientacoes"), dias: txt(f, "dias") });
    // Envia já pelo WhatsApp se pedido (gera o link e manda).
    if (f.get("enviar") === "on") {
      let motivo: string | null = null;
      try {
        const r = await enviarExercicios(db, apiEvolution(), prescricao.id, await baseUrl(), eu.id);
        if (r === "falhou") motivo = "veja o histórico na tela do WhatsApp";
      } catch (e) {
        motivo = falha(e).erro ?? "erro inesperado";
      }
      if (motivo) {
        revalidatePath(`/clientes/${clienteId}/exercicios`);
        return { erro: `Prescrição salva, mas o WhatsApp não saiu (${motivo}).`, k: Date.now() };
      }
    }
  } catch (e) {
    return falha(e, f);
  }
  revalidatePath(`/clientes/${clienteId}/exercicios`);
  return { ok: true, k: Date.now() };
}

export async function enviarExerciciosAction(clienteId: string, prescricaoId: string): Promise<Estado> {
  try {
    const eu = await daPrescricao(clienteId, prescricaoId);
    const r = await enviarExercicios(db, apiEvolution(), prescricaoId, await baseUrl(), eu.id);
    if (r === "falhou") return { erro: "O WhatsApp não saiu. Veja o histórico na tela do WhatsApp.", k: Date.now() };
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/clientes/${clienteId}/exercicios`);
  return { ok: true, k: Date.now() };
}

export async function encerrarPrescricaoAction(clienteId: string, prescricaoId: string): Promise<Estado> {
  try {
    await daPrescricao(clienteId, prescricaoId);
    await encerrarPrescricao(db, prescricaoId);
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/clientes/${clienteId}/exercicios`);
  return { ok: true, k: Date.now() };
}
