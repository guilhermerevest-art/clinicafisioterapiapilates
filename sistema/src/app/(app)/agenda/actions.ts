"use server";

import { revalidatePath } from "next/cache";
import { forbidden, notFound, redirect } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { pode } from "@/lib/permissoes";
import {
  buscarAtendimento,
  cancelarSerieDaqui,
  criarAtendimento,
  criarSerieAtendimentos,
  mudarStatusAtendimento,
  podeAcessarAtendimento,
  reagendarAtendimento,
} from "@/lib/atendimentos";
import { definirExpediente, definirFaltaSemAvisoDesconta } from "@/lib/configuracoes";
import { criarPacote } from "@/lib/pacotes";
import { logarErro } from "@/lib/erros-db";
import { valoresDe } from "@/lib/form";
import { minutos, paraHHMM } from "@/lib/datas";
import { apiGoogle, ocupadoNoGoogle } from "@/lib/google-agenda";
import { sincronizarGoogleDepois } from "@/lib/google-depois";
import { CONHECIDAS, GENERICA } from "./erros";

export type Estado = { erro?: string; ok?: boolean; valores?: Record<string, string[]>; k?: number; googleOcupado?: boolean };

const OCUPADO_GOOGLE = "Você tem um compromisso no Google Agenda nesse horário. Marque \"Agendar mesmo assim\" para confirmar.";

/** Compromisso no Google da profissional cruza o horário? Só avisa: com "ignorarGoogle" marcado, segue. */
async function avisoGoogle(f: FormData, profissionalId: string): Promise<Estado | null> {
  if (f.get("ignorarGoogle") === "on") return null;
  const inicio = txt(f, "inicio");
  const dur = Number(txt(f, "duracaoMin"));
  if (!/^\d\d:\d\d$/.test(inicio) || !Number.isInteger(dur) || dur <= 0 || minutos(inicio) + dur > 1439) return null;
  const ocupado = await ocupadoNoGoogle(db, apiGoogle(), profissionalId, txt(f, "data"), inicio, paraHHMM(minutos(inicio) + dur));
  return ocupado ? { erro: OCUPADO_GOOGLE, googleOcupado: true, valores: valoresDe(f), k: Date.now() } : null;
}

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
  sincronizarGoogleDepois();
  atualizar(id);
  if (erro) redirect(`/agenda/${id}?erro=${encodeURIComponent(erro)}`);
  redirect(`/agenda/${id}`);
}

export async function criarAtendimentoAction(_: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirPermissao("agenda:ver");
  // Sem agenda:todas o profissionalId enviado é ignorado: ninguém agenda na agenda de outra.
  const profissionalId = pode(eu.papeis, "agenda:todas") ? txt(f, "profissionalId") : eu.id;
  const aviso = await avisoGoogle(f, profissionalId);
  if (aviso) return aviso;
  const dados = {
    clienteId: txt(f, "clienteId"),
    profissionalId,
    data: txt(f, "data"),
    inicio: txt(f, "inicio"),
    duracaoMin: txt(f, "duracaoMin"),
    tipo: txt(f, "tipo"),
    observacao: txt(f, "observacao"),
  };
  let destino: string;
  try {
    const dias = f.getAll("dias").map(String);
    if (dias.length > 0) {
      const r = await criarSerieAtendimentos(db, { ...dados, dias, sessoes: txt(f, "sessoes") });
      // A página do atendimento mostra a série inteira; os dias pulados vão na URL (só datas).
      const pulados = r.pulados.map((p) => p.data).join(",");
      destino = `/agenda/${r.criados[0].id}?serie=1${pulados ? `&pulados=${pulados}` : ""}`;
    } else {
      destino = `/agenda/${(await criarAtendimento(db, dados)).id}`;
    }
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  sincronizarGoogleDepois();
  revalidatePath("/agenda");
  redirect(destino);
}

export async function cancelarSerieAction(id: string): Promise<void> {
  await acessar(id);
  let erro: string | null = null;
  try {
    await cancelarSerieDaqui(db, id);
  } catch (e) {
    erro = msg(e);
  }
  sincronizarGoogleDepois();
  atualizar(id);
  redirect(`/agenda/${id}${erro ? `?erro=${encodeURIComponent(erro)}` : ""}`);
}

export async function reagendarAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await acessar(id);
  const aviso = await avisoGoogle(f, a.profissionalId);
  if (aviso) return aviso;
  try {
    await reagendarAtendimento(db, id, { data: txt(f, "data"), inicio: txt(f, "inicio"), duracaoMin: txt(f, "duracaoMin") });
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  sincronizarGoogleDepois();
  atualizar(id);
  return {};
}

async function exigirAdmin() {
  const eu = await exigirPermissao("agenda:ver");
  if (!pode(eu.papeis, "agenda:todas")) forbidden();
}

async function salvarConfig(f: FormData, fn: () => Promise<void>): Promise<Estado> {
  try {
    await fn();
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  revalidatePath("/agenda/configuracoes");
  return { ok: true };
}

export async function salvarExpedienteAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirAdmin();
  return salvarConfig(f, () =>
    definirExpediente(db, { abre: txt(f, "abre"), fecha: txt(f, "fecha"), dias: f.getAll("dias").map((d) => Number(d)) }),
  );
}

export async function criarPacoteAction(clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("pacotes:gerenciar");
  try {
    await criarPacote(db, {
      clienteId,
      sessoes: Number(txt(f, "sessoes")),
      valor: txt(f, "valor"),
      inicio: txt(f, "inicio"),
      validoAte: txt(f, "validoAte") || undefined,
    }, txt(f, "parcelas") ? { parcelas: txt(f, "parcelas"), primeiroVencimento: txt(f, "primeiroVencimento") } : undefined);
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  revalidatePath("/clientes/" + clienteId);
  return { ok: true, k: Date.now() };
}

export async function salvarFaltaAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirAdmin();
  return salvarConfig(f, () => definirFaltaSemAvisoDesconta(db, f.get("desconta") === "on"));
}
