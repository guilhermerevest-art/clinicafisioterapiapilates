import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { anamneses, clientes, usuarios } from "@/db/schema";
import { CAMPOS_ANAMNESE, CONDICOES, type DadosAnamnese } from "./anamnese-campos";
import { podeVerCliente } from "./clientes";
import type { Papel } from "./permissoes";

// Anamnese estruturada. Dado de saúde: quem vê a ficha do cliente vê a anamnese (professora só as alunas dela),
// e cada abertura fica no log de acesso (acessos_prontuario). Cada salvamento é uma versão nova.

type Usuario = { id: string; papeis: Papel[] };
const uuid = z.uuid();
const LIMITE = 3000;

export type Anamnese = typeof anamneses.$inferSelect;
export type VersaoAnamnese = { id: string; criadoEm: Date; autorNome: string };

export async function podeVerAnamnese(db: Db, u: Usuario, clienteId: string): Promise<boolean> {
  if (!uuid.safeParse(clienteId).success) return false;
  return podeVerCliente(db, u, clienteId);
}

/** Lê o formulário (ou um objeto) e devolve só os campos conhecidos e preenchidos. */
export function validarAnamnese(bruto: Record<string, unknown>): DadosAnamnese {
  const d: DadosAnamnese = {};
  for (const c of CAMPOS_ANAMNESE) {
    const v = bruto[c.chave];
    if (v === undefined || v === null) continue;
    const s = String(v).trim();
    if (!s) continue;
    if (s.length > LIMITE) throw new Error(`${c.rotulo}: texto muito longo`);
    if (c.tipo === "eva") {
      const n = Number(s);
      if (!Number.isInteger(n) || n < 0 || n > 10) throw new Error("Dor: use um número de 0 a 10");
      d[c.chave] = n;
    } else if (c.tipo === "escolha") {
      if (!c.opcoes?.includes(s)) throw new Error(`${c.rotulo}: opção inválida`);
      d[c.chave] = s;
    } else {
      d[c.chave] = s;
    }
  }
  const cond = bruto.condicoes;
  const lista = (Array.isArray(cond) ? cond : cond ? [cond] : []).map(String);
  const conhecidas = new Set<string>(CONDICOES);
  for (const x of lista) if (!conhecidas.has(x)) throw new Error("Condição de saúde inválida");
  if (lista.length) d.condicoes = CONDICOES.filter((x) => lista.includes(x));
  if (!Object.keys(d).length) throw new Error("Preencha ao menos um campo da anamnese");
  return d;
}

export async function salvarAnamnese(db: Db, autor: Usuario, clienteId: string, bruto: Record<string, unknown>): Promise<Anamnese> {
  if (!(await podeVerAnamnese(db, autor, clienteId))) throw new Error("Cliente não encontrado");
  const dados = validarAnamnese(bruto);
  const [c] = await db.select({ anon: clientes.anonimizadoEm }).from(clientes).where(eq(clientes.id, clienteId));
  if (!c) throw new Error("Cliente não encontrado");
  if (c.anon) throw new Error("Cliente anonimizado: cadastro travado");
  const [a] = await db.select({ nome: usuarios.nome, crefito: usuarios.crefito, ativo: usuarios.ativo }).from(usuarios).where(eq(usuarios.id, autor.id));
  if (!a || !a.ativo) throw new Error("Usuário inativo");
  const [r] = await db
    .insert(anamneses)
    .values({ clienteId, dados, autorId: autor.id, autorNome: a.nome, autorCrefito: a.crefito?.trim() || null })
    .returning();
  return r;
}

/** Versão mais recente, ou a pedida (se for deste cliente). Quem chama confere o acesso e grava o log. */
export async function buscarAnamnese(db: Db, clienteId: string, versaoId?: string): Promise<Anamnese | null> {
  if (!uuid.safeParse(clienteId).success) return null;
  if (versaoId !== undefined && !uuid.safeParse(versaoId).success) return null;
  const [r] = await db
    .select()
    .from(anamneses)
    .where(and(eq(anamneses.clienteId, clienteId), versaoId ? eq(anamneses.id, versaoId) : undefined))
    .orderBy(desc(anamneses.criadoEm))
    .limit(1);
  return r ?? null;
}

export async function versoesDaAnamnese(db: Db, clienteId: string): Promise<VersaoAnamnese[]> {
  if (!uuid.safeParse(clienteId).success) return [];
  return db
    .select({ id: anamneses.id, criadoEm: anamneses.criadoEm, autorNome: anamneses.autorNome })
    .from(anamneses)
    .where(eq(anamneses.clienteId, clienteId))
    .orderBy(desc(anamneses.criadoEm));
}
