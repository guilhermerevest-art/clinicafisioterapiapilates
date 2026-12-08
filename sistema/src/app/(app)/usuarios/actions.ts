"use server";

import { redirect } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { logarErro } from "@/lib/erros-db";
import { valoresDe } from "@/lib/form";
import { criarUsuario, definirAtivo, editarUsuario } from "@/lib/usuarios";

// valores/k: o formulário reexibe o que foi digitado após erro (nunca a senha); k remonta o form a cada envio.
export type Estado = { erro?: string; valores?: Record<string, string[]>; k?: number };

const ler = (f: FormData) => ({
  nome: f.get("nome"),
  email: f.get("email"),
  senha: f.get("senha") ?? "",
  crefito: f.get("crefito") ?? "",
  papeis: f.getAll("papeis"),
});

// Só mensagens de domínio (lançadas por usuarios.ts, incluindo as do zod) chegam à tela.
const CONHECIDAS = new Set([
  "E-mail já cadastrado",
  "Usuário não encontrado",
  "Não é possível remover o último admin ativo",
  "Você não pode desativar a si mesma",
  "Informe o nome",
  "E-mail inválido",
  "A senha precisa ter ao menos 8 caracteres",
  "A senha pode ter no máximo 72 caracteres",
  "Escolha ao menos um papel",
  "CREFITO é obrigatório para fisioterapeuta",
]);

const msg = (e: unknown) => {
  if (e instanceof Error && CONHECIDAS.has(e.message)) return e.message;
  logarErro("Erro inesperado em ação de usuários", e);
  return "Erro inesperado. Tente novamente.";
};

export async function criarAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("usuarios:gerenciar");
  try {
    await criarUsuario(db, ler(f));
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  redirect("/usuarios");
}

export async function editarAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirPermissao("usuarios:gerenciar");
  try {
    await editarUsuario(db, eu.id, id, ler(f));
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  redirect("/usuarios");
}

export async function ativoAction(id: string, ativo: boolean): Promise<Estado> {
  const eu = await exigirPermissao("usuarios:gerenciar");
  try {
    await definirAtivo(db, eu.id, id, ativo);
  } catch (e) {
    return { erro: msg(e) };
  }
  redirect("/usuarios");
}
