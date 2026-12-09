import { and, asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { usuarios } from "@/db/schema";
import type { Papel } from "./permissoes";
import { violacaoUnica } from "./erros-db";
import { hashSenha, verificarSenha } from "./senha";
import { normalizarEmail } from "./texto";

export type UsuarioPublico = {
  id: string;
  nome: string;
  email: string;
  crefito: string | null;
  papeis: Papel[];
};

const HASH_FALSO = "$2b$12$Sqn3Ptl9Ci/xla4KoELjTew99NvjnivZ6TfkTuf210IiJz/oESEmW";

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
    .where(eq(usuarios.email, normalizarEmail(email)));
  // Sempre roda um bcrypt (hash falso se não existe) para o tempo não revelar e-mails válidos.
  const senhaOk = await verificarSenha(senha, u?.senhaHash ?? HASH_FALSO);
  if (!u || !u.ativo || !senhaOk) return null;
  return publico(u);
}

export async function usuarioDaSessao(db: Db, id: string): Promise<UsuarioPublico | null> {
  const [u] = await db
    .select()
    .from(usuarios)
    .where(and(eq(usuarios.id, id), eq(usuarios.ativo, true)));
  return u ? publico(u) : null;
}

export const usuarioSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome"),
  email: z.string().trim().pipe(z.email("E-mail inválido")),
  senha: z
    .string()
    .min(8, "A senha precisa ter ao menos 8 caracteres")
    .max(72, "A senha pode ter no máximo 72 caracteres") // limite do bcrypt
    .optional(),
  crefito: z.string().trim().optional(),
  papeis: z
    .array(z.enum(["admin", "fisioterapeuta", "professora", "recepcao"]))
    .min(1, "Escolha ao menos um papel")
    .transform((p) => [...new Set(p)]),
}).refine((d) => !d.papeis.includes("fisioterapeuta") || !!d.crefito, {
  message: "CREFITO é obrigatório para fisioterapeuta",
  path: ["crefito"],
});

function validar(dados: unknown, exigirSenha: boolean) {
  const bruto = { ...(dados as object) } as Record<string, unknown>;
  if (bruto.senha === "") delete bruto.senha; // vazia = mantém a senha atual
  const r = usuarioSchema.safeParse(bruto);
  if (!r.success) throw new Error(r.error.issues[0].message);
  if (exigirSenha && !r.data.senha) throw new Error("A senha precisa ter ao menos 8 caracteres");
  return r.data;
}

// Lança se, sem este usuário, não sobrar nenhum admin ativo.
// FOR UPDATE trava os outros admins: duas remoções simultâneas não passam juntas.
async function garantirOutroAdmin(db: Db, id: string) {
  const outros = await db
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(and(eq(usuarios.ativo, true), sql`'admin' = ANY(${usuarios.papeis})`, ne(usuarios.id, id)))
    .for("update");
  if (outros.length === 0) throw new Error("Não é possível remover o último admin ativo");
}

export async function listarUsuarios(db: Db): Promise<(UsuarioPublico & { ativo: boolean })[]> {
  const rows = await db.select().from(usuarios).orderBy(asc(usuarios.nome));
  return rows.map((u) => ({ ...publico(u), ativo: u.ativo }));
}

export async function buscarUsuario(db: Db, id: string) {
  const [u] = await db.select().from(usuarios).where(eq(usuarios.id, id));
  return u ? { ...publico(u), ativo: u.ativo } : null;
}

async function emailEmUso(db: Db, email: string, exceto?: string) {
  const [u] = await db.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.email, email));
  return !!u && u.id !== exceto;
}

export async function criarUsuario(db: Db, dados: unknown): Promise<UsuarioPublico> {
  const d = validar(dados, true);
  const email = normalizarEmail(d.email);
  if (await emailEmUso(db, email)) throw new Error("E-mail já cadastrado");
  try {
    const [u] = await db
      .insert(usuarios)
      .values({ nome: d.nome, email, senhaHash: await hashSenha(d.senha!), crefito: d.crefito || null, papeis: d.papeis })
      .returning();
    return publico(u);
  } catch (e) {
    if (violacaoUnica(e)) throw new Error("E-mail já cadastrado");
    throw e;
  }
}

// _quemEdita faz parte da interface do plano e fica sem uso: a admin pode mudar os próprios papéis
// desde que reste outra admin ativa (garantirOutroAdmin).
export async function editarUsuario(db: Db, _quemEdita: string, id: string, dados: unknown): Promise<UsuarioPublico> {
  const d = validar(dados, false);
  const email = normalizarEmail(d.email);
  const senhaHash = d.senha ? await hashSenha(d.senha) : undefined;
  try {
    return await db.transaction(async (tx) => {
      const atual = await buscarUsuario(tx, id);
      if (!atual) throw new Error("Usuário não encontrado");
      if (await emailEmUso(tx, email, id)) throw new Error("E-mail já cadastrado");
      if (atual.ativo && atual.papeis.includes("admin") && !d.papeis.includes("admin")) await garantirOutroAdmin(tx, id);
      const [u] = await tx
        .update(usuarios)
        .set({ nome: d.nome, email, crefito: d.crefito || null, papeis: d.papeis, ...(senhaHash ? { senhaHash } : {}) })
        .where(eq(usuarios.id, id))
        .returning();
      return publico(u);
    });
  } catch (e) {
    if (violacaoUnica(e)) throw new Error("E-mail já cadastrado");
    throw e;
  }
}

export async function definirAtivo(db: Db, quemEdita: string, id: string, ativo: boolean): Promise<void> {
  if (!ativo && quemEdita === id) throw new Error("Você não pode desativar a si mesma");
  await db.transaction(async (tx) => {
    const atual = await buscarUsuario(tx, id);
    if (!atual) throw new Error("Usuário não encontrado");
    if (!ativo && atual.ativo && atual.papeis.includes("admin")) await garantirOutroAdmin(tx, id);
    await tx.update(usuarios).set({ ativo }).where(eq(usuarios.id, id));
  });
}

/** Responsável técnica para o recibo: a admin fisioterapeuta ativa mais antiga, com CREFITO. */
export async function responsavelDaClinica(db: Db): Promise<{ nome: string; crefito: string } | null> {
  const [u] = await db
    .select({ nome: usuarios.nome, crefito: usuarios.crefito })
    .from(usuarios)
    .where(and(eq(usuarios.ativo, true), sql`'admin' = ANY(${usuarios.papeis})`, sql`'fisioterapeuta' = ANY(${usuarios.papeis})`, sql`${usuarios.crefito} IS NOT NULL`))
    .orderBy(asc(usuarios.criadoEm))
    .limit(1);
  return u?.crefito ? { nome: u.nome, crefito: u.crefito } : null;
}
