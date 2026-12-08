"use server";

import { redirect } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { criarUsuario, definirAtivo, editarUsuario } from "@/lib/usuarios";

export type Estado = { erro?: string };

const ler = (f: FormData) => ({
  nome: f.get("nome"),
  email: f.get("email"),
  senha: f.get("senha") ?? "",
  crefito: f.get("crefito") ?? "",
  papeis: f.getAll("papeis"),
});

const msg = (e: unknown) => (e instanceof Error ? e.message : "Erro inesperado");

export async function criarAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("usuarios:gerenciar");
  try {
    await criarUsuario(db, ler(f));
  } catch (e) {
    return { erro: msg(e) };
  }
  redirect("/usuarios");
}

export async function editarAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  const eu = await exigirPermissao("usuarios:gerenciar");
  try {
    await editarUsuario(db, eu.id, id, ler(f));
  } catch (e) {
    return { erro: msg(e) };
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
