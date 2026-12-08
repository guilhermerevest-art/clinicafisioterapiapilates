import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { clientes } from "@/db/schema";
import { cpfValido, normalizarTelefone, semAcento } from "./texto";

export const TERMO_VERSAO = "2026-12";

export type Cliente = typeof clientes.$inferSelect;

const hojeISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

// Round-trip rejeita datas impossíveis como 2023-02-30.
const dataReal = (s: string) => new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

const opcional = z.string().trim().optional();

export const clienteSchema = z.object({
  nome: z.string({ error: "Informe o nome" }).trim().min(2, "Informe o nome"),
  telefone: z.string({ error: "Telefone inválido" }).trim().min(1, "Telefone inválido"),
  cpf: opcional,
  nascimento: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data de nascimento inválida")
    .refine((s) => !Number.isNaN(Date.parse(s)) && dataReal(s) && s <= hojeISO(), "Data de nascimento inválida")
    .optional(),
  email: z.string().trim().pipe(z.email("E-mail inválido")).optional(),
  endereco: opcional,
  contatoEmergencia: opcional,
  observacoes: opcional,
  anamnesePilates: opcional,
  aceitaWhatsapp: z.boolean(),
  consentimento: z.boolean().optional(),
});

function validar(dados: unknown, criando: boolean) {
  // Campos de formulário vazios ("") valem como ausentes.
  const bruto = Object.fromEntries(
    Object.entries(dados as Record<string, unknown>).filter(([, v]) => v !== ""),
  );
  const r = clienteSchema.safeParse(bruto);
  if (!r.success) throw new Error(r.error.issues[0].message);
  if (criando && r.data.consentimento !== true) throw new Error("É preciso o consentimento do cliente");
  const d = r.data;
  const cpf = d.cpf ? d.cpf.replace(/\D/g, "") : null;
  if (cpf && !cpfValido(cpf)) throw new Error("CPF inválido");
  return {
    nome: d.nome,
    nomeBusca: semAcento(d.nome),
    telefone: normalizarTelefone(d.telefone),
    cpf,
    nascimento: d.nascimento ?? null,
    email: d.email?.toLowerCase() ?? null,
    endereco: d.endereco || null,
    contatoEmergencia: d.contatoEmergencia || null,
    observacoes: d.observacoes || null,
    anamnesePilates: d.anamnesePilates || null,
    aceitaWhatsapp: d.aceitaWhatsapp,
  };
}

async function cpfEmUso(db: Db, cpf: string | null, exceto?: string) {
  if (!cpf) return false;
  const [c] = await db.select({ id: clientes.id }).from(clientes).where(eq(clientes.cpf, cpf));
  return !!c && c.id !== exceto;
}

// Corrida entre dois cadastros com o mesmo CPF: o índice único barra e vira a mesma mensagem.
const violacaoUnica = (e: unknown): boolean => {
  const c = e as { code?: string; cause?: unknown } | null;
  return c?.code === "23505" || (!!c?.cause && violacaoUnica(c.cause));
};

export async function criarCliente(db: Db, dados: unknown): Promise<Cliente> {
  const d = validar(dados, true);
  if (await cpfEmUso(db, d.cpf)) throw new Error("CPF já cadastrado");
  try {
    const [c] = await db
      .insert(clientes)
      .values({ ...d, consentimentoEm: new Date(), consentimentoVersao: TERMO_VERSAO })
      .returning();
    return c;
  } catch (e) {
    if (violacaoUnica(e)) throw new Error("CPF já cadastrado");
    throw e;
  }
}

export async function editarCliente(db: Db, id: string, dados: unknown): Promise<Cliente> {
  const d = validar(dados, false);
  if (await cpfEmUso(db, d.cpf, id)) throw new Error("CPF já cadastrado");
  try {
    const [c] = await db.update(clientes).set(d).where(eq(clientes.id, id)).returning();
    if (!c) throw new Error("Cliente não encontrado");
    return c;
  } catch (e) {
    if (violacaoUnica(e)) throw new Error("CPF já cadastrado");
    throw e;
  }
}

export async function buscarCliente(db: Db, id: string): Promise<Cliente | null> {
  const [c] = await db.select().from(clientes).where(eq(clientes.id, id));
  return c ?? null;
}

const escapar = (s: string) => s.replace(/[\\%_]/g, "\\$&");

export async function buscarClientes(
  db: Db,
  opts: { busca?: string; incluirInativos?: boolean },
): Promise<Cliente[]> {
  const termo = semAcento(opts.busca ?? "");
  const digitos = termo.replace(/\D/g, "");
  const filtros = [];
  if (!opts.incluirInativos) filtros.push(eq(clientes.ativo, true));
  if (termo) {
    const porNome = ilike(clientes.nomeBusca, `%${escapar(termo)}%`);
    // Telefone só entra com 3+ dígitos, para "55" não casar com o prefixo do país.
    filtros.push(
      digitos.length >= 3 ? or(porNome, sql`${clientes.telefone} LIKE ${`%${digitos}%`}`)! : porNome,
    );
  }
  return db
    .select()
    .from(clientes)
    .where(and(...filtros))
    .orderBy(asc(clientes.nome));
}

export async function definirClienteAtivo(db: Db, id: string, ativo: boolean): Promise<void> {
  const r = await db.update(clientes).set({ ativo }).where(eq(clientes.id, id)).returning({ id: clientes.id });
  if (r.length === 0) throw new Error("Cliente não encontrado");
}
