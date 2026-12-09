"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import {
  criarCliente,
  definirClienteAtivo,
  definirFoto,
  editarCliente,
  FOTO_MAX_BYTES,
  removerFoto,
} from "@/lib/clientes";
import { revogarBiometria, salvarBiometria } from "@/lib/checkin";
import { logarErro } from "@/lib/erros-db";
import { valoresDe } from "@/lib/form";
import { marcarVirouCliente } from "@/lib/interessados";
import { sincronizarGoogleDepois } from "@/lib/google-depois";

// valores/k: o formulário reexibe o que foi digitado após erro (k muda a cada envio e remonta o form).
export type Estado = { erro?: string; valores?: Record<string, string[]>; k?: number };

const txt = (f: FormData, k: string) => String(f.get(k) ?? "");

const ler = (f: FormData) => ({
  nome: txt(f, "nome"),
  telefone: txt(f, "telefone"),
  cpf: txt(f, "cpf"),
  nascimento: txt(f, "nascimento"),
  email: txt(f, "email"),
  endereco: txt(f, "endereco"),
  contatoEmergencia: txt(f, "contatoEmergencia"),
  observacoes: txt(f, "observacoes"),
  anamnesePilates: txt(f, "anamnesePilates"),
  aceitaWhatsapp: f.get("aceitaWhatsapp") === "on",
  gympassId: txt(f, "gympassId"),
  consentimento: f.get("consentimento") === "on",
});

// Só mensagens de domínio (lançadas por clientes.ts/texto.ts, incluindo as do zod) chegam à tela.
const CONHECIDAS = new Set([
  "CPF já cadastrado",
  "CPF inválido",
  "Gympass ID já cadastrado",
  "Gympass ID inválido",
  "Cliente não encontrado",
  "É preciso o consentimento do cliente",
  "Telefone inválido",
  "Informe o nome",
  "Data de nascimento inválida",
  "E-mail inválido",
  "Foto inválida",
  "Foto muito grande",
  "Interessado não encontrado",
  "Cliente anonimizado: cadastro travado",
]);

// Arquivo vazio = sem mudança. Tamanho checado antes de ler os bytes.
async function lerFoto(f: FormData): Promise<Uint8Array | null> {
  const foto = f.get("foto");
  if (!(foto instanceof File) || foto.size === 0) return null;
  if (foto.size > FOTO_MAX_BYTES) throw new Error("Foto muito grande");
  return new Uint8Array(await foto.arrayBuffer());
}

const msg = (e: unknown) => {
  if (e instanceof Error && CONHECIDAS.has(e.message)) return e.message;
  logarErro("Erro inesperado em ação de clientes", e);
  return "Erro inesperado. Tente novamente.";
};

export async function criarAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("clientes:editar");
  try {
    const foto = await lerFoto(f);
    // Transação: foto recusada não deixa cliente criado (reenviar duplicaria o cadastro).
    await db.transaction(async (tx) => {
      const c = await criarCliente(tx, ler(f));
      if (foto) await definirFoto(tx, c.id, foto);
    });
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  redirect("/clientes");
}

/** Cadastro a partir de um interessado (aula experimental): marca que virou cliente na mesma transação. */
export async function criarDeInteressadoAction(interessadoId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("clientes:editar");
  let clienteId: string;
  try {
    const foto = await lerFoto(f);
    clienteId = await db.transaction(async (tx) => {
      const c = await criarCliente(tx, ler(f));
      if (foto) await definirFoto(tx, c.id, foto);
      await marcarVirouCliente(tx, interessadoId, c.id);
      return c.id;
    });
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  revalidatePath("/interessados");
  redirect(`/clientes/${clienteId}`);
}

export async function editarAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("clientes:editar");
  sincronizarGoogleDepois();
  try {
    const foto = await lerFoto(f);
    await db.transaction(async (tx) => {
      await editarCliente(tx, id, ler(f));
      if (foto) await definirFoto(tx, id, foto);
      else if (f.get("removerFoto") === "1") await removerFoto(tx, id);
    });
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  redirect("/clientes");
}

export async function ativoAction(id: string, ativo: boolean): Promise<Estado> {
  await exigirPermissao("clientes:editar");
  try {
    await definirClienteAtivo(db, id, ativo);
  } catch (e) {
    return { erro: msg(e) };
  }
  redirect("/clientes");
}

// Cadastro do rosto: o descritor é calculado no navegador; aqui só chegam os 128 números.
export async function salvarBiometriaAction(id: string, descritor: number[]): Promise<{ erro?: string }> {
  await exigirPermissao("clientes:editar");
  try {
    await salvarBiometria(db, id, descritor);
  } catch (e) {
    if (e instanceof Error && e.message === "Descritor do rosto inválido") return { erro: "Não foi possível ler o rosto. Tente outra foto." };
    return { erro: msg(e) };
  }
  revalidatePath(`/clientes/${id}`);
  return {};
}

export async function revogarBiometriaAction(id: string): Promise<void> {
  await exigirPermissao("clientes:editar");
  await revogarBiometria(db, id);
  revalidatePath(`/clientes/${id}`);
}
