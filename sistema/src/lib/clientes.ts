import { and, asc, eq, getTableColumns, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { aulas, clientes, consentimentos, matriculas, reposicoes, turmaHorarios, turmas } from "@/db/schema";
import { cpfValido, normalizarTelefone, semAcento } from "./texto";
import { violacaoUnica } from "./erros-db";
import { dataReal, hojeISO } from "./datas";
import { pode, type Papel } from "./permissoes";

export const TERMO_VERSAO = "2026-12";

// Todas as colunas menos os bytes da foto (só a rota da foto lê) e o descritor do rosto (só o check-in lê).
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { foto: _foto, biometriaDescritor: _descritor, ...semFoto } = getTableColumns(clientes);
const colunas = {
  ...semFoto,
  temFoto: sql<boolean>`${clientes.foto} IS NOT NULL`,
  temBiometria: sql<boolean>`${clientes.biometriaDescritor} IS NOT NULL`,
};

export type Cliente = Omit<typeof clientes.$inferSelect, "foto" | "biometriaDescritor"> & {
  temFoto: boolean;
  temBiometria: boolean;
};

export const FOTO_MAX_BYTES = 200 * 1024;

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
  gympassId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{4,40}$/, "Gympass ID inválido")
    .optional(),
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
    gympassId: d.gympassId || null,
  };
}

async function cpfEmUso(db: Db, cpf: string | null, exceto?: string) {
  if (!cpf) return false;
  const [c] = await db.select({ id: clientes.id }).from(clientes).where(eq(clientes.cpf, cpf));
  return !!c && c.id !== exceto;
}

async function gympassEmUso(db: Db, gympassId: string | null, exceto?: string) {
  if (!gympassId) return false;
  const [c] = await db.select({ id: clientes.id }).from(clientes).where(eq(clientes.gympassId, gympassId));
  return !!c && c.id !== exceto;
}

export async function criarCliente(db: Db, dados: unknown): Promise<Cliente> {
  const d = validar(dados, true);
  if (await cpfEmUso(db, d.cpf)) throw new Error("CPF já cadastrado");
  if (await gympassEmUso(db, d.gympassId)) throw new Error("Gympass ID já cadastrado");
  try {
    const [c] = await db
      .insert(clientes)
      .values({ ...d, consentimentoEm: new Date(), consentimentoVersao: TERMO_VERSAO })
      .returning(colunas);
    await db.insert(consentimentos).values([
      { clienteId: c.id, tipo: "termo", acao: "aceite", versao: TERMO_VERSAO, em: c.consentimentoEm },
      ...(c.aceitaWhatsapp ? [{ clienteId: c.id, tipo: "whatsapp", acao: "aceite", em: c.consentimentoEm }] : []),
    ]);
    return c;
  } catch (e) {
    if (violacaoUnica(e)) throw new Error("CPF já cadastrado");
    throw e;
  }
}

export async function editarCliente(db: Db, id: string, dados: unknown): Promise<Cliente> {
  const d = validar(dados, false);
  if (await cpfEmUso(db, d.cpf, id)) throw new Error("CPF já cadastrado");
  if (await gympassEmUso(db, d.gympassId, id)) throw new Error("Gympass ID já cadastrado");
  const [antes] = await db.select({ zap: clientes.aceitaWhatsapp, anon: clientes.anonimizadoEm }).from(clientes).where(eq(clientes.id, id));
  if (!antes) throw new Error("Cliente não encontrado");
  if (antes.anon) throw new Error("Cliente anonimizado: cadastro travado");
  try {
    const [c] = await db.update(clientes).set(d).where(eq(clientes.id, id)).returning(colunas);
    if (!c) throw new Error("Cliente não encontrado");
    if (antes.zap !== c.aceitaWhatsapp)
      await db.insert(consentimentos).values({ clienteId: id, tipo: "whatsapp", acao: c.aceitaWhatsapp ? "aceite" : "revogacao" });
    return c;
  } catch (e) {
    if (violacaoUnica(e)) throw new Error("CPF já cadastrado");
    throw e;
  }
}

export async function buscarCliente(db: Db, id: string): Promise<Cliente | null> {
  const [c] = await db.select(colunas).from(clientes).where(eq(clientes.id, id));
  return c ?? null;
}

function tipoDaFoto(b: Uint8Array): "image/jpeg" | "image/png" | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  return null;
}

export async function definirFoto(db: Db, clienteId: string, bytes: Uint8Array): Promise<void> {
  if (bytes.length > FOTO_MAX_BYTES) throw new Error("Foto muito grande");
  if (!tipoDaFoto(bytes)) throw new Error("Foto inválida");
  const r = await db
    .update(clientes)
    .set({ foto: Buffer.from(bytes), fotoEm: new Date() })
    .where(eq(clientes.id, clienteId))
    .returning({ id: clientes.id });
  if (r.length === 0) throw new Error("Cliente não encontrado");
}

export async function removerFoto(db: Db, clienteId: string): Promise<void> {
  await db.update(clientes).set({ foto: null, fotoEm: null }).where(eq(clientes.id, clienteId));
}

export async function fotoDoCliente(
  db: Db,
  clienteId: string,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; tipo: "image/jpeg" | "image/png"; em: Date } | null> {
  const [c] = await db
    .select({ foto: clientes.foto, em: clientes.fotoEm })
    .from(clientes)
    .where(eq(clientes.id, clienteId));
  if (!c?.foto || !c.em) return null;
  // pg devolve Buffer; PGlite, Uint8Array.
  const bytes = new Uint8Array(c.foto);
  const tipo = tipoDaFoto(bytes);
  return tipo ? { bytes, tipo, em: c.em } : null;
}

const escapar = (s: string) => s.replace(/[\\%_]/g, "\\$&");

// Vínculo professora-aluna: matrícula vigente ou futura em turma dela, ou reposição encaixada futura.
// Conta turma desativada: matrícula ativa nela ainda liga as duas.
export function daProfessora(professoraId: string) {
  const hoje = hojeISO();
  return sql`(EXISTS (
    SELECT 1 FROM ${matriculas} INNER JOIN ${turmas} ON ${turmas.id} = ${matriculas.turmaId}
    WHERE ${matriculas.clienteId} = ${clientes.id} AND ${turmas.professoraId} = ${professoraId}
      AND (${matriculas.fim} IS NULL OR ${matriculas.fim} >= ${hoje})
  ) OR EXISTS (
    SELECT 1 FROM ${reposicoes}
      INNER JOIN ${aulas} ON ${aulas.id} = ${reposicoes.aulaId}
      INNER JOIN ${turmaHorarios} ON ${turmaHorarios.id} = ${aulas.horarioId}
      INNER JOIN ${turmas} ON ${turmas.id} = ${turmaHorarios.turmaId}
    WHERE ${reposicoes.clienteId} = ${clientes.id} AND ${turmas.professoraId} = ${professoraId}
      AND ${aulas.data} >= ${hoje}
  ))`;
}

export async function clienteDaProfessora(db: Db, clienteId: string, professoraId: string): Promise<boolean> {
  const r = await db
    .select({ id: clientes.id })
    .from(clientes)
    .where(and(eq(clientes.id, clienteId), daProfessora(professoraId)));
  return r.length > 0;
}

// Regra única de acesso à ficha e à foto: quem edita vê todos; professora só as próprias alunas.
export async function podeVerCliente(db: Db, usuario: { id: string; papeis: Papel[] }, clienteId: string): Promise<boolean> {
  if (!pode(usuario.papeis, "clientes:ver")) return false;
  if (pode(usuario.papeis, "clientes:editar")) return true;
  return clienteDaProfessora(db, clienteId, usuario.id);
}

export async function buscarClientes(
  db: Db,
  opts: { busca?: string; incluirInativos?: boolean; professoraId?: string },
): Promise<Cliente[]> {
  const termo = semAcento(opts.busca ?? "");
  const digitos = termo.replace(/\D/g, "");
  const filtros = [];
  if (!opts.incluirInativos) filtros.push(eq(clientes.ativo, true));
  // !== undefined: professoraId "" não pode virar "sem filtro" (falha fechada).
  if (opts.professoraId !== undefined) filtros.push(daProfessora(opts.professoraId));
  if (termo) {
    const porNome = ilike(clientes.nomeBusca, `%${escapar(termo)}%`);
    // Telefone só entra com 3+ dígitos, para "55" não casar com o prefixo do país.
    filtros.push(
      digitos.length >= 3 ? or(porNome, sql`${clientes.telefone} LIKE ${`%${digitos}%`}`)! : porNome,
    );
  }
  return db
    .select(colunas)
    .from(clientes)
    .where(and(...filtros))
    .orderBy(asc(clientes.nome));
}

export async function definirClienteAtivo(db: Db, id: string, ativo: boolean): Promise<void> {
  // Quem sai da clínica perde o cadastro do rosto (LGPD: guardar biometria só enquanto há finalidade).
  const sair = ativo ? {} : { biometriaDescritor: null, biometriaConsentimentoEm: null };
  const [antes] = await db.select({ bio: clientes.biometriaConsentimentoEm, anon: clientes.anonimizadoEm }).from(clientes).where(eq(clientes.id, id));
  if (!antes) throw new Error("Cliente não encontrado");
  if (ativo && antes.anon) throw new Error("Cliente anonimizado: cadastro travado");
  await db.update(clientes).set({ ativo, ...sair }).where(eq(clientes.id, id));
  if (!ativo && antes.bio) await db.insert(consentimentos).values({ clienteId: id, tipo: "biometria", acao: "revogacao" });
}
