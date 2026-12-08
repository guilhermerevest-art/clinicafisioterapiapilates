"use server";

import { redirect } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { criarCliente, definirClienteAtivo, editarCliente } from "@/lib/clientes";

export type Estado = { erro?: string };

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
  consentimento: f.get("consentimento") === "on",
});

// Só mensagens de domínio (lançadas por clientes.ts/texto.ts, incluindo as do zod) chegam à tela.
const CONHECIDAS = new Set([
  "CPF já cadastrado",
  "CPF inválido",
  "Cliente não encontrado",
  "É preciso o consentimento do cliente",
  "Telefone inválido",
  "Informe o nome",
  "Informe o telefone",
  "Data de nascimento inválida",
  "E-mail inválido",
]);

const msg = (e: unknown) => {
  if (e instanceof Error && CONHECIDAS.has(e.message)) return e.message;
  console.error("Erro em ação de clientes:", e);
  return "Erro inesperado. Tente novamente.";
};

export async function criarAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("clientes:editar");
  try {
    await criarCliente(db, ler(f));
  } catch (e) {
    return { erro: msg(e) };
  }
  redirect("/clientes");
}

export async function editarAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("clientes:editar");
  try {
    await editarCliente(db, id, ler(f));
  } catch (e) {
    return { erro: msg(e) };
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
