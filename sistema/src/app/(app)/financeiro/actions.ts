"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { apiAsaas, assinarNoAsaas, cancelarAssinaturaAsaas, cobrarNoAsaas, ErroAsaas } from "@/lib/asaas";
import {
  cancelarCobranca,
  criarCobrancaManual,
  definirMultaEJuros,
  editarCobranca,
  estornarPagamento,
  registrarPagamento,
} from "@/lib/cobrancas";
import { logarErro } from "@/lib/erros-db";
import { emitirNotasDepois } from "@/lib/notas-depois";
import { cancelarNota, definirConfigNota, emitirNota } from "@/lib/notas-fiscais";
import { valoresDe } from "@/lib/form";
import {
  buscarPlanoCliente,
  cancelarPlano,
  contratarPlano,
  criarPlano,
  definirPlanoAtivo,
  editarPlano,
  pausarPlano,
  trocarPlano,
} from "@/lib/planos";
import { CONHECIDAS, GENERICA } from "./erros";
import type { Estado } from "./form";

const txt = (f: FormData, k: string) => String(f.get(k) ?? "");
const tudo = (f: FormData) => Object.fromEntries([...f.keys()].filter((k) => !k.startsWith("$ACTION")).map((k) => [k, txt(f, k)]));

const msg = (e: unknown) => {
  if (e instanceof ErroAsaas) return `Asaas: ${e.message}`;
  if (e instanceof Error && CONHECIDAS.has(e.message)) return e.message;
  logarErro("Erro inesperado em ação do financeiro", e);
  return GENERICA;
};
const falha = (e: unknown, f: FormData): Estado => ({ erro: msg(e), valores: valoresDe(f), k: Date.now() });

const exigir = () => exigirPermissao("financeiro:ver");

function atualizar(...caminhos: string[]) {
  revalidatePath("/financeiro");
  for (const c of caminhos) revalidatePath(c);
}

// ---------- Cobranças ----------

export async function criarCobrancaAction(_: Estado, f: FormData): Promise<Estado> {
  await exigir();
  let id: string;
  try {
    id = (await criarCobrancaManual(db, tudo(f))).id;
  } catch (e) {
    return falha(e, f);
  }
  atualizar(`/clientes/${txt(f, "clienteId")}/financeiro`);
  redirect(`/financeiro/cobrancas/${id}`);
}

export async function editarCobrancaAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  await exigir();
  try {
    await editarCobranca(db, id, tudo(f));
  } catch (e) {
    return falha(e, f);
  }
  atualizar(`/financeiro/cobrancas/${id}`);
  return { ok: true, k: Date.now() };
}

export async function cancelarCobrancaAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  await exigir();
  try {
    await cancelarCobranca(db, id, txt(f, "motivo"));
  } catch (e) {
    return falha(e, f);
  }
  atualizar(`/financeiro/cobrancas/${id}`);
  return { ok: true, k: Date.now() };
}

export async function cobrarAsaasAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  await exigir();
  let link: string;
  try {
    link = await cobrarNoAsaas(db, id, txt(f, "tipo"), apiAsaas());
  } catch (e) {
    return falha(e, f);
  }
  atualizar(`/financeiro/cobrancas/${id}`);
  return { ok: true, link: link || undefined, k: Date.now() };
}

// ---------- Pagamentos ----------

export async function registrarPagamentoAction(_: Estado, f: FormData): Promise<Estado> {
  const eu = await exigir();
  let id: string;
  try {
    const p = await registrarPagamento(
      db,
      {
        clienteId: txt(f, "clienteId"),
        valor: txt(f, "valor"),
        data: txt(f, "data"),
        forma: txt(f, "forma"),
        observacao: txt(f, "observacao"),
        cobrancaIds: f.getAll("cobrancaIds").map(String),
      },
      { registradoPor: eu.id },
    );
    id = p.id;
  } catch (e) {
    return falha(e, f);
  }
  emitirNotasDepois();
  atualizar(`/clientes/${txt(f, "clienteId")}/financeiro`);
  redirect(`/financeiro/recibo/${id}`);
}

export async function estornarAction(id: string, clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigir();
  try {
    await estornarPagamento(db, id, txt(f, "motivo"));
  } catch (e) {
    return falha(e, f);
  }
  atualizar(`/clientes/${clienteId}/financeiro`, `/financeiro/recibo/${id}`);
  return { ok: true, k: Date.now() };
}

// ---------- Catálogo ----------

export async function criarPlanoAction(_: Estado, f: FormData): Promise<Estado> {
  await exigir();
  try {
    await criarPlano(db, tudo(f));
  } catch (e) {
    return falha(e, f);
  }
  atualizar("/financeiro/planos");
  return { ok: true, k: Date.now() };
}

export async function editarPlanoAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  await exigir();
  try {
    await editarPlano(db, id, tudo(f));
  } catch (e) {
    return falha(e, f);
  }
  atualizar("/financeiro/planos");
  redirect("/financeiro/planos");
}

export async function planoAtivoAction(id: string, ativo: boolean): Promise<void> {
  await exigir();
  try {
    await definirPlanoAtivo(db, id, ativo);
  } catch (e) {
    logarErro("Erro ao ativar plano", e);
  }
  atualizar("/financeiro/planos");
}

// ---------- Plano do cliente ----------

export async function contratarAction(clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigir();
  try {
    await contratarPlano(db, { ...tudo(f), clienteId });
  } catch (e) {
    return falha(e, f);
  }
  atualizar(`/clientes/${clienteId}/financeiro`);
  return { ok: true, k: Date.now() };
}

export async function pausarAction(planoClienteId: string, clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigir();
  try {
    await pausarPlano(db, planoClienteId, tudo(f));
  } catch (e) {
    return falha(e, f);
  }
  atualizar(`/clientes/${clienteId}/financeiro`);
  return { ok: true, k: Date.now() };
}

/** Cancela o plano aqui e, se houver, a assinatura no Asaas (para não cobrar mais o cartão). */
export async function cancelarPlanoAction(planoClienteId: string, clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigir();
  try {
    await cancelarPlano(db, planoClienteId, tudo(f));
  } catch (e) {
    return falha(e, f);
  }
  const pc = await buscarPlanoCliente(db, planoClienteId);
  if (pc?.asaasAssinaturaId) {
    try {
      await cancelarAssinaturaAsaas(db, planoClienteId, apiAsaas());
    } catch (e) {
      atualizar(`/clientes/${clienteId}/financeiro`);
      return { erro: `Plano cancelado aqui, mas cancele a assinatura no Asaas: ${msg(e)}`, k: Date.now() };
    }
  }
  atualizar(`/clientes/${clienteId}/financeiro`);
  return { ok: true, k: Date.now() };
}

export async function trocarAction(planoClienteId: string, clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigir();
  try {
    await trocarPlano(db, planoClienteId, tudo(f));
  } catch (e) {
    return falha(e, f);
  }
  // Assinatura antiga sai depois que a troca deu certo; a nova pode ser feita na tela.
  const pc = await buscarPlanoCliente(db, planoClienteId);
  if (pc?.asaasAssinaturaId) {
    try {
      await cancelarAssinaturaAsaas(db, planoClienteId, apiAsaas());
    } catch (e) {
      atualizar(`/clientes/${clienteId}/financeiro`);
      return { erro: `Plano trocado, mas cancele a assinatura antiga no Asaas: ${msg(e)}`, k: Date.now() };
    }
  }
  atualizar(`/clientes/${clienteId}/financeiro`);
  return { ok: true, k: Date.now() };
}

export async function assinarAsaasAction(planoClienteId: string, clienteId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigir();
  try {
    await assinarNoAsaas(db, planoClienteId, txt(f, "tipo"), apiAsaas());
  } catch (e) {
    return falha(e, f);
  }
  atualizar(`/clientes/${clienteId}/financeiro`);
  return { ok: true, k: Date.now() };
}

// ---------- Configurações ----------

export async function multaJurosAction(_: Estado, f: FormData): Promise<Estado> {
  await exigir();
  try {
    await definirMultaEJuros(db, { multa: txt(f, "multa"), juros: txt(f, "juros") });
  } catch (e) {
    return falha(e, f);
  }
  atualizar("/financeiro/configuracoes");
  return { ok: true, k: Date.now() };
}

// ---------- Nota fiscal ----------

export async function configNotaAction(_: Estado, f: FormData): Promise<Estado> {
  await exigir();
  try {
    await definirConfigNota(db, {
      ligada: f.get("ligada") === "on",
      servicoId: txt(f, "servicoId"),
      servicoCodigo: txt(f, "servicoCodigo"),
      servicoNome: txt(f, "servicoNome"),
      descricao: txt(f, "descricao"),
      issPct: txt(f, "issPct"),
      retemIss: f.get("retemIss") === "on",
    });
  } catch (e) {
    return falha(e, f);
  }
  atualizar("/financeiro/configuracoes", "/financeiro/notas");
  return { ok: true, k: Date.now() };
}

export async function emitirNotaAction(pagamentoId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigir();
  let status: string;
  try {
    status = await emitirNota(db, apiAsaas(), pagamentoId);
  } catch (e) {
    return falha(e, f);
  }
  atualizar("/financeiro/notas", `/financeiro/recibo/${pagamentoId}`);
  if (status === "erro") return { erro: "O Asaas recusou a nota. Veja o motivo na lista de notas.", k: Date.now() };
  return { ok: true, k: Date.now() };
}

export async function cancelarNotaAction(notaId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigir();
  try {
    await cancelarNota(db, apiAsaas(), notaId);
  } catch (e) {
    return falha(e, f);
  }
  atualizar("/financeiro/notas");
  return { ok: true, k: Date.now() };
}
