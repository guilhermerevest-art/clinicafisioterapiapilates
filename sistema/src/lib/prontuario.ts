import { and, asc, desc, eq, exists, inArray, isNull, max, notExists, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { acessosProntuario, adendosProntuario, atendimentos, clientes, registrosProntuario, usuarios } from "@/db/schema";
import { pode, type Papel } from "./permissoes";

type Usuario = { id: string; papeis: Papel[] };

export type TipoRegistro = "avaliacao" | "evolucao";
export const ROTULO_REGISTRO: Record<TipoRegistro, string> = { avaliacao: "Avaliação", evolucao: "Evolução" };

/** Campos da avaliação, na ordem da tela. A queixa principal é obrigatória. */
export const CAMPOS_AVALIACAO = [
  ["queixaPrincipal", "Queixa principal"],
  ["historico", "Histórico"],
  ["exameFisico", "Exame físico"],
  ["diagnostico", "Diagnóstico cinésio-funcional"],
  ["objetivos", "Objetivos"],
  ["planoTratamento", "Plano de tratamento"],
] as const;
type CampoAvaliacao = (typeof CAMPOS_AVALIACAO)[number][0];

export type Registro = typeof registrosProntuario.$inferSelect;
export type Adendo = typeof adendosProntuario.$inferSelect;
export type RegistroCompleto = Registro & { atendimentoData: string; adendos: Adendo[] };

const LIMITE_TEXTO = 20000;
const uuid = z.uuid();
const texto = (msg: string) => z.string({ error: msg }).trim().min(1, msg).max(LIMITE_TEXTO, "Texto muito longo");
const opcional = z.string().trim().max(LIMITE_TEXTO, "Texto muito longo").optional();

const avaliacaoSchema = z.object({
  queixaPrincipal: texto("Informe a queixa principal"),
  historico: opcional,
  exameFisico: opcional,
  diagnostico: opcional,
  objetivos: opcional,
  planoTratamento: opcional,
});
const evolucaoSchema = z.object({ texto: texto("Escreva a evolução") });

function validar<T>(schema: z.ZodType<T>, dados: unknown): T {
  const r = schema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues[0].message);
  return r.data;
}

const ehFisio = (u: Usuario) => u.papeis.includes("fisioterapeuta");

/** Vínculo fisioterapeuta-paciente (desenho 7.2): tem ou já teve atendimento com ela, em qualquer status. */
function pacienteDe(profissionalId: string) {
  return exists(
    sql`(SELECT 1 FROM ${atendimentos} WHERE ${atendimentos.clienteId} = ${clientes.id} AND ${atendimentos.profissionalId} = ${profissionalId})`,
  );
}

/** Admin vê todos os prontuários; fisioterapeuta, só os dos seus pacientes; o resto, nenhum. */
export async function podeVerProntuario(db: Db, u: Usuario, clienteId: string): Promise<boolean> {
  if (!pode(u.papeis, "prontuario:ver")) return false;
  if (!uuid.safeParse(clienteId).success) return false;
  if (pode(u.papeis, "prontuario:todos")) return true;
  const r = await db
    .select({ id: clientes.id })
    .from(clientes)
    .where(and(eq(clientes.id, clienteId), pacienteDe(u.id)));
  return r.length > 0;
}

/** Grava a abertura. Recarregar a mesma tela no mesmo minuto não gera outra linha. */
export async function registrarAcesso(db: Db, usuarioId: string, clienteId: string): Promise<void> {
  const [recente] = await db
    .select({ id: acessosProntuario.id })
    .from(acessosProntuario)
    .where(
      and(
        eq(acessosProntuario.usuarioId, usuarioId),
        eq(acessosProntuario.clienteId, clienteId),
        sql`${acessosProntuario.em} > now() - interval '1 minute'`,
      ),
    )
    .limit(1);
  if (!recente) await db.insert(acessosProntuario).values({ usuarioId, clienteId });
}

export type AcessoLinha = { id: string; em: Date; usuarioNome: string; clienteId: string; clienteNome: string };

export async function listarAcessos(db: Db, opts: { clienteId?: string; limite?: number } = {}): Promise<AcessoLinha[]> {
  if (opts.clienteId !== undefined && !uuid.safeParse(opts.clienteId).success) return [];
  return db
    .select({
      id: acessosProntuario.id,
      em: acessosProntuario.em,
      usuarioNome: usuarios.nome,
      clienteId: clientes.id,
      clienteNome: clientes.nome,
    })
    .from(acessosProntuario)
    .innerJoin(usuarios, eq(usuarios.id, acessosProntuario.usuarioId))
    .innerJoin(clientes, eq(clientes.id, acessosProntuario.clienteId))
    .where(opts.clienteId ? eq(acessosProntuario.clienteId, opts.clienteId) : undefined)
    .orderBy(desc(acessosProntuario.em))
    .limit(opts.limite ?? 200);
}

export type PacienteLinha = { id: string; nome: string; ativo: boolean; ultimoAtendimento: string | null; pendentes: number };

/** Lista "meus pacientes": da profissional (ou de todas, para quem tem prontuario:todos). */
export async function listarPacientes(db: Db, u: Usuario): Promise<PacienteLinha[]> {
  const todas = pode(u.papeis, "prontuario:todos");
  if (!todas && !pode(u.papeis, "prontuario:ver")) return [];
  const doAtendimento = todas ? undefined : eq(atendimentos.profissionalId, u.id);
  const semRegistro = notExists(
    sql`(SELECT 1 FROM ${registrosProntuario} WHERE ${registrosProntuario.atendimentoId} = ${atendimentos.id})`,
  );
  const rs = await db
    .select({
      id: clientes.id,
      nome: clientes.nome,
      ativo: clientes.ativo,
      ultimoAtendimento: max(atendimentos.data),
      pendentes: sql<number>`count(*) FILTER (WHERE ${atendimentos.status} = 'realizado' AND ${semRegistro})::int`,
    })
    .from(atendimentos)
    .innerJoin(clientes, eq(clientes.id, atendimentos.clienteId))
    .where(doAtendimento)
    .groupBy(clientes.id, clientes.nome, clientes.ativo)
    .orderBy(asc(clientes.nome));
  return rs;
}

/** Registros do prontuário, do mais novo ao mais antigo, com os adendos em ordem de criação. */
export async function prontuarioDoCliente(
  db: Db,
  clienteId: string,
  opts: { incluirArquivados?: boolean } = {},
): Promise<RegistroCompleto[]> {
  if (!uuid.safeParse(clienteId).success) return [];
  const rs = await db
    .select({ r: registrosProntuario, atendimentoData: atendimentos.data })
    .from(registrosProntuario)
    .innerJoin(atendimentos, eq(atendimentos.id, registrosProntuario.atendimentoId))
    .where(
      and(
        eq(registrosProntuario.clienteId, clienteId),
        opts.incluirArquivados ? undefined : isNull(registrosProntuario.arquivadoEm),
      ),
    )
    .orderBy(desc(atendimentos.data), desc(atendimentos.inicio), desc(registrosProntuario.criadoEm));
  if (rs.length === 0) return [];
  const ads = await db
    .select()
    .from(adendosProntuario)
    .where(inArray(adendosProntuario.registroId, rs.map((x) => x.r.id)))
    .orderBy(asc(adendosProntuario.criadoEm));
  return rs.map((x) => ({ ...x.r, atendimentoData: x.atendimentoData, adendos: ads.filter((a) => a.registroId === x.r.id) }));
}

export async function contarArquivados(db: Db, clienteId: string): Promise<number> {
  if (!uuid.safeParse(clienteId).success) return 0;
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(registrosProntuario)
    .where(and(eq(registrosProntuario.clienteId, clienteId), sql`${registrosProntuario.arquivadoEm} IS NOT NULL`));
  return n;
}

export type Pendente = { id: string; data: string; inicio: string; tipo: string; profissionalNome: string };

/** Atendimentos realizados sem registro que a usuária pode registrar (os dela; admin fisio, todos). */
export async function atendimentosSemRegistro(db: Db, u: Usuario, clienteId: string): Promise<Pendente[]> {
  if (!ehFisio(u) || !uuid.safeParse(clienteId).success) return [];
  return db
    .select({
      id: atendimentos.id,
      data: atendimentos.data,
      inicio: atendimentos.inicio,
      tipo: atendimentos.tipo,
      profissionalNome: usuarios.nome,
    })
    .from(atendimentos)
    .innerJoin(usuarios, eq(usuarios.id, atendimentos.profissionalId))
    .where(
      and(
        eq(atendimentos.clienteId, clienteId),
        eq(atendimentos.status, "realizado"),
        pode(u.papeis, "prontuario:todos") ? undefined : eq(atendimentos.profissionalId, u.id),
        notExists(sql`(SELECT 1 FROM ${registrosProntuario} WHERE ${registrosProntuario.atendimentoId} = ${atendimentos.id})`),
      ),
    )
    .orderBy(desc(atendimentos.data), desc(atendimentos.inicio));
}

export async function registroDoAtendimento(db: Db, atendimentoId: string): Promise<Registro | null> {
  if (!uuid.safeParse(atendimentoId).success) return null;
  const [r] = await db.select().from(registrosProntuario).where(eq(registrosProntuario.atendimentoId, atendimentoId));
  return r ?? null;
}

/** Quem assina: precisa ser fisioterapeuta ativa e ter CREFITO no cadastro. */
async function assinatura(db: Db, autorId: string) {
  const [a] = await db
    .select({ nome: usuarios.nome, crefito: usuarios.crefito, papeis: usuarios.papeis, ativo: usuarios.ativo })
    .from(usuarios)
    .where(eq(usuarios.id, autorId));
  if (!a || !a.ativo || !a.papeis.includes("fisioterapeuta")) throw new Error("Só fisioterapeuta registra no prontuário");
  if (!a.crefito?.trim()) throw new Error("Cadastre o CREFITO antes de registrar");
  return { profissionalId: autorId, profissionalNome: a.nome, profissionalCrefito: a.crefito.trim() };
}

/**
 * Assina avaliação (consulta) ou evolução (sessão) de um atendimento realizado.
 * Só a profissional do atendimento registra; quem tem prontuario:todos registra qualquer um.
 */
export async function registrarNoProntuario(db: Db, autor: Usuario, atendimentoId: string, dados: unknown): Promise<Registro> {
  if (!uuid.safeParse(atendimentoId).success) throw new Error("Atendimento não encontrado");
  const ass = await assinatura(db, autor.id);
  return db.transaction(async (tx) => {
    const [a] = await tx.select().from(atendimentos).where(eq(atendimentos.id, atendimentoId)).for("update");
    if (!a) throw new Error("Atendimento não encontrado");
    if (a.profissionalId !== autor.id && !pode(autor.papeis, "prontuario:todos")) throw new Error("Atendimento não encontrado");
    if (a.status !== "realizado") throw new Error("Marque o atendimento como realizado antes de registrar");
    const [ja] = await tx
      .select({ id: registrosProntuario.id })
      .from(registrosProntuario)
      .where(eq(registrosProntuario.atendimentoId, atendimentoId));
    if (ja) throw new Error("Este atendimento já tem registro no prontuário");
    const base = { clienteId: a.clienteId, atendimentoId, ...ass };
    const valores =
      a.tipo === "consulta"
        ? (() => {
            const d = validar(avaliacaoSchema, dados);
            const v: Record<CampoAvaliacao, string | null> = {
              queixaPrincipal: d.queixaPrincipal,
              historico: d.historico || null,
              exameFisico: d.exameFisico || null,
              diagnostico: d.diagnostico || null,
              objetivos: d.objetivos || null,
              planoTratamento: d.planoTratamento || null,
            };
            return { ...base, tipo: "avaliacao" as const, ...v };
          })()
        : { ...base, tipo: "evolucao" as const, texto: validar(evolucaoSchema, dados).texto };
    const [r] = await tx.insert(registrosProntuario).values(valores).returning();
    return r;
  });
}

/** Correção ou complemento de um registro assinado. Qualquer fisioterapeuta com acesso ao prontuário pode acrescentar. */
export async function adicionarAdendo(db: Db, autor: Usuario, registroId: string, textoAdendo: unknown): Promise<Adendo> {
  if (!uuid.safeParse(registroId).success) throw new Error("Registro não encontrado");
  const t = validar(texto("Escreva o adendo"), textoAdendo);
  const ass = await assinatura(db, autor.id);
  const [r] = await db.select().from(registrosProntuario).where(eq(registrosProntuario.id, registroId));
  if (!r || !(await podeVerProntuario(db, autor, r.clienteId))) throw new Error("Registro não encontrado");
  if (r.arquivadoEm) throw new Error("Registro arquivado não recebe adendo");
  const [ad] = await db
    .insert(adendosProntuario)
    .values({ registroId, texto: t, ...ass })
    .returning();
  return ad;
}

/** Arquiva (nunca apaga). Só a autora do registro ou quem tem prontuario:todos. */
export async function arquivarRegistro(db: Db, autor: Usuario, registroId: string, motivo: unknown): Promise<void> {
  if (!uuid.safeParse(registroId).success) throw new Error("Registro não encontrado");
  const m = validar(texto("Informe o motivo").max(500, "Motivo muito longo"), motivo);
  const [dono] = await db
    .select({ clienteId: registrosProntuario.clienteId })
    .from(registrosProntuario)
    .where(eq(registrosProntuario.id, registroId));
  // Fora da transação: o PGlite dos testes tem uma conexão só.
  const ve = !!dono && (await podeVerProntuario(db, autor, dono.clienteId));
  await db.transaction(async (tx) => {
    const [r] = await tx.select().from(registrosProntuario).where(eq(registrosProntuario.id, registroId)).for("update");
    if (!r) throw new Error("Registro não encontrado");
    const todos = pode(autor.papeis, "prontuario:todos");
    if (!todos && r.profissionalId !== autor.id) {
      // Quem nem vê o prontuário recebe "não encontrado"; quem vê, o motivo real.
      throw new Error(ve ? "Só a autora arquiva o registro" : "Registro não encontrado");
    }
    if (r.arquivadoEm) throw new Error("Registro já arquivado");
    await tx
      .update(registrosProntuario)
      .set({ arquivadoEm: new Date(), arquivadoPor: autor.id, motivoArquivo: m })
      .where(eq(registrosProntuario.id, registroId));
  });
}
