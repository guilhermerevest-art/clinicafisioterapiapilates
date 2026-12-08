import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { usuarios } from "@/db/schema";
import type { Papel } from "./permissoes";
import { verificarSenha } from "./senha";
import { normalizarEmail } from "./texto";

export type UsuarioPublico = {
  id: string;
  nome: string;
  email: string;
  crefito: string | null;
  papeis: Papel[];
};

const publico = (u: typeof usuarios.$inferSelect): UsuarioPublico => ({
  id: u.id,
  nome: u.nome,
  email: u.email,
  crefito: u.crefito,
  papeis: u.papeis as Papel[],
});

export async function autenticar(db: Db, email: string, senha: string): Promise<UsuarioPublico | null> {
  const [u] = await db
    .select()
    .from(usuarios)
    .where(and(eq(usuarios.email, normalizarEmail(email)), eq(usuarios.ativo, true)));
  if (!u || !(await verificarSenha(senha, u.senhaHash))) return null;
  return publico(u);
}

export async function usuarioDaSessao(db: Db, id: string): Promise<UsuarioPublico | null> {
  const [u] = await db
    .select()
    .from(usuarios)
    .where(and(eq(usuarios.id, id), eq(usuarios.ativo, true)));
  return u ? publico(u) : null;
}
