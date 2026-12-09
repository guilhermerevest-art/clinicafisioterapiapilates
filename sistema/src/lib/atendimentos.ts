import { and, asc, eq, gt, gte, inArray, isNull, lt, lte, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { atendimentos, clientes, diasSemAula, registrosProntuario, turmaHorarios, turmas, usuarios } from "@/db/schema";
import { faltaSemAvisoDesconta } from "./configuracoes";
import { dataISO, diaDaSemana, hojeISO, minutos, paraHHMM, somarDias } from "./datas";
import { pacoteParaDebito } from "./pacotes";
import { sincronizarCobrancaDoAtendimento } from "./planos";
import { semAula } from "./feriados";
import { pode, type Papel } from "./permissoes";
import { travarUsuarios, type Tx } from "./travas";

export const STATUS_ATENDIMENTO = ["agendado", "confirmado", "realizado", "faltou", "cancelado"] as const;
export type StatusAtendimento = (typeof STATUS_ATENDIMENTO)[number];
export const ROTULO_STATUS: Record<StatusAtendimento, string> = {
  agendado: "Agendado",
  confirmado: "Confirmado",
  realizado: "Realizado",
  faltou: "Faltou",
  cancelado: "Cancelado",
};
export const ROTULO_TIPO = { consulta: "Consulta (avaliação)", sessao: "Sessão" } as const;
export const DURACOES = [30, 45, 60, 90];

export type Atendimento = typeof atendimentos.$inferSelect;
export type AtendimentoLinha = Atendimento & { clienteNome: string; profissionalNome: string };

const ehFisio = sql`${usuarios.papeis} @> ARRAY['fisioterapeuta']::text[]`;

const hhmm = z.string({ error: "Horário inválido" }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido");
const horarioSchema = z.object({
  data: dataISO("Data inválida"),
  inicio: hhmm,
  duracaoMin: z.coerce
    .number({ error: "Duração inválida" })
    .refine((n) => DURACOES.includes(n), "Duração inválida"),
});
const novoSchema = horarioSchema.extend({
  clienteId: z.string({ error: "Cliente não encontrado" }).pipe(z.uuid("Cliente não encontrado")),
  profissionalId: z.string({ error: "Profissional inválida" }).pipe(z.uuid("Profissional inválida")),
  tipo: z.enum(["consulta", "sessao"], { error: "Tipo inválido" }),
  observacao: z.string().trim().optional(),
});

function validar<T>(schema: z.ZodType<T>, dados: unknown): T {
  const r = schema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues[0].message);
  return r.data;
}

function calcularFim(inicio: string, duracaoMin: number): string {
  const fim = minutos(inicio) + duracaoMin;
  if (fim > 1439) throw new Error("Horário inválido");
  return paraHHMM(fim);
}

/** Atendimento não cancelado ou aula de turma ativa (em dia com aula) da profissional se sobrepõe ao intervalo? */
async function conflita(tx: Tx, profissionalId: string, data: string, inicio: string, fim: string, ignorarId?: string) {
  const [x] = await tx
    .select({ id: atendimentos.id })
    .from(atendimentos)
    .where(
      and(
        eq(atendimentos.profissionalId, profissionalId),
        eq(atendimentos.data, data),
        ne(atendimentos.status, "cancelado"),
        lt(atendimentos.inicio, fim),
        gt(atendimentos.fim, inicio),
        ignorarId ? ne(atendimentos.id, ignorarId) : undefined,
      ),
    )
    .limit(1);
  if (x) throw new Error("Profissional já tem atendimento nesse horário");
  const aulas = await tx
    .select({ turmaId: turmas.id })
    .from(turmaHorarios)
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(
      and(
        eq(turmas.professoraId, profissionalId),
        eq(turmas.ativa, true),
        eq(turmaHorarios.diaSemana, diaDaSemana(data)),
        lt(turmaHorarios.inicio, fim),
        gt(turmaHorarios.fim, inicio),
      ),
    );
  for (const a of aulas) {
    if (!(await semAula(tx, a.turmaId, data))) throw new Error("Profissional tem aula de Pilates nesse horário");
  }
}

/** Há atendimento não cancelado da profissional, de aPartirDe em diante, no mesmo dia da semana e sobreposto ao horário? */
export async function haAtendimentoNoHorario(
  tx: Tx,
  profissionalId: string,
  diaSemana: number,
  inicio: string,
  fim: string,
  aPartirDe: string,
): Promise<boolean> {
  const [x] = await tx
    .select({ id: atendimentos.id })
    .from(atendimentos)
    .where(
      and(
        eq(atendimentos.profissionalId, profissionalId),
        ne(atendimentos.status, "cancelado"),
        gte(atendimentos.data, aPartirDe),
        sql`extract(isodow from ${atendimentos.data}) = ${diaSemana}`,
        lt(atendimentos.inicio, fim),
        gt(atendimentos.fim, inicio),
      ),
    )
    .limit(1);
  return !!x;
}

export async function listarFisioterapeutas(db: Db): Promise<{ id: string; nome: string }[]> {
  return db
    .select({ id: usuarios.id, nome: usuarios.nome })
    .from(usuarios)
    .where(and(eq(usuarios.ativo, true), ehFisio))
    .orderBy(asc(usuarios.nome));
}

export async function criarAtendimento(db: Db, dados: unknown): Promise<Atendimento> {
  const d = validar(novoSchema, dados);
  const fim = calcularFim(d.inicio, d.duracaoMin);
  return db.transaction(async (tx) => {
    const [c] = await tx.select({ ativo: clientes.ativo }).from(clientes).where(eq(clientes.id, d.clienteId));
    if (!c) throw new Error("Cliente não encontrado");
    if (!c.ativo) throw new Error("Cliente inativo");
    const [p] = await tx
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(and(eq(usuarios.id, d.profissionalId), eq(usuarios.ativo, true), ehFisio));
    if (!p) throw new Error("Profissional inválida");
    await travarUsuarios(tx, [d.profissionalId]);
    await conflita(tx, d.profissionalId, d.data, d.inicio, fim);
    const [a] = await tx
      .insert(atendimentos)
      .values({
        clienteId: d.clienteId,
        profissionalId: d.profissionalId,
        data: d.data,
        inicio: d.inicio,
        fim,
        tipo: d.tipo,
        observacao: d.observacao || null,
      })
      .returning();
    return a;
  });
}

export const MAX_SESSOES_SERIE = 40;
const serieSchema = novoSchema.extend({
  dias: z
    .array(z.coerce.number({ error: "Dia inválido" }).int().min(1, "Dia inválido").max(7, "Dia inválido"), { error: "Escolha ao menos um dia" })
    .min(1, "Escolha ao menos um dia"),
  sessoes: z.coerce
    .number({ error: "Número de sessões inválido" })
    .int("Número de sessões inválido")
    .min(2, "Número de sessões inválido")
    .max(MAX_SESSOES_SERIE, "Número de sessões inválido"),
});

export type ResultadoSerie = { serieId: string; criados: Atendimento[]; pulados: { data: string; motivo: string }[] };

/**
 * Marca várias sessões de uma vez: a partir de "data", nos dias da semana escolhidos, mesmo horário, até
 * completar "sessoes". Dia com conflito na agenda ou fechado para todas as turmas (feriado) é pulado e a
 * série segue para o próximo dia. Procura no máximo 1 ano à frente.
 */
export async function criarSerieAtendimentos(db: Db, dados: unknown): Promise<ResultadoSerie> {
  const d = validar(serieSchema, dados);
  const fim = calcularFim(d.inicio, d.duracaoMin);
  const dias = new Set(d.dias);
  const serieId = crypto.randomUUID();
  return db.transaction(async (tx) => {
    const [c] = await tx.select({ ativo: clientes.ativo }).from(clientes).where(eq(clientes.id, d.clienteId));
    if (!c) throw new Error("Cliente não encontrado");
    if (!c.ativo) throw new Error("Cliente inativo");
    const [p] = await tx
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(and(eq(usuarios.id, d.profissionalId), eq(usuarios.ativo, true), ehFisio));
    if (!p) throw new Error("Profissional inválida");
    await travarUsuarios(tx, [d.profissionalId]);
    const criados: Atendimento[] = [];
    const pulados: { data: string; motivo: string }[] = [];
    for (let i = 0; i < 366 && criados.length < d.sessoes; i++) {
      const data = somarDias(d.data, i);
      if (!dias.has(diaDaSemana(data))) continue;
      const [fechado] = await tx
        .select({ motivo: diasSemAula.motivo })
        .from(diasSemAula)
        .where(and(eq(diasSemAula.data, data), isNull(diasSemAula.turmaId)))
        .limit(1);
      if (fechado) {
        pulados.push({ data, motivo: fechado.motivo });
        continue;
      }
      try {
        await conflita(tx, d.profissionalId, data, d.inicio, fim);
      } catch (e) {
        pulados.push({ data, motivo: e instanceof Error ? e.message : "Conflito" });
        continue;
      }
      const [a] = await tx
        .insert(atendimentos)
        .values({
          clienteId: d.clienteId,
          profissionalId: d.profissionalId,
          data,
          inicio: d.inicio,
          fim,
          tipo: d.tipo,
          observacao: d.observacao || null,
          serieId,
        })
        .returning();
      criados.push(a);
    }
    if (criados.length === 0) throw new Error("Nenhuma sessão pôde ser marcada nesses dias");
    return { serieId, criados, pulados };
  });
}

/** Sessões da mesma série, em ordem de data. */
export async function sessoesDaSerie(db: Db, serieId: string): Promise<Atendimento[]> {
  if (!z.uuid().safeParse(serieId).success) return [];
  return db.select().from(atendimentos).where(eq(atendimentos.serieId, serieId)).orderBy(asc(atendimentos.data));
}

/** Cancela este atendimento e os seguintes da mesma série que ainda estão agendados ou confirmados. */
export async function cancelarSerieDaqui(db: Db, id: string): Promise<number> {
  if (!z.uuid().safeParse(id).success) throw new Error("Atendimento não encontrado");
  const [a] = await db.select().from(atendimentos).where(eq(atendimentos.id, id));
  if (!a) throw new Error("Atendimento não encontrado");
  if (!a.serieId) throw new Error("Atendimento não faz parte de uma série");
  const alvos = await db
    .select({ id: atendimentos.id })
    .from(atendimentos)
    .where(and(eq(atendimentos.serieId, a.serieId), gte(atendimentos.data, a.data), inArray(atendimentos.status, ["agendado", "confirmado"])));
  for (const x of alvos) await mudarStatusAtendimento(db, x.id, "cancelado");
  return alvos.length;
}

export async function reagendarAtendimento(db: Db, id: string, dados: unknown): Promise<void> {
  const d = validar(horarioSchema, dados);
  const fim = calcularFim(d.inicio, d.duracaoMin);
  if (!z.uuid().safeParse(id).success) throw new Error("Atendimento não encontrado");
  await db.transaction(async (tx) => {
    const [a] = await tx.select().from(atendimentos).where(eq(atendimentos.id, id)).for("update");
    if (!a) throw new Error("Atendimento não encontrado");
    if (a.status !== "agendado" && a.status !== "confirmado") {
      throw new Error("Só dá para reagendar atendimento agendado ou confirmado");
    }
    await travarUsuarios(tx, [a.profissionalId]);
    await conflita(tx, a.profissionalId, d.data, d.inicio, fim, id);
    await tx.update(atendimentos).set({ data: d.data, inicio: d.inicio, fim, status: "agendado" }).where(eq(atendimentos.id, id));
  });
}

/** Muda o status e ajusta o pacote: realizado (e falta, se configurado) desconta uma sessão; qualquer outro status devolve. */
export async function mudarStatusAtendimento(db: Db, id: string, status: unknown, hoje: string = hojeISO()): Promise<void> {
  const s = STATUS_ATENDIMENTO.find((x) => x === status);
  if (!s) throw new Error("Status inválido");
  if (!z.uuid().safeParse(id).success) throw new Error("Atendimento não encontrado");
  const faltaDesconta = await faltaSemAvisoDesconta(db); // fora da transação: o PGlite tem uma conexão só
  await db.transaction(async (tx) => {
    const [a] = await tx.select().from(atendimentos).where(eq(atendimentos.id, id)).for("update");
    if (!a) throw new Error("Atendimento não encontrado");
    if (a.status === "realizado" && s !== "realizado") {
      const [r] = await tx.select({ id: registrosProntuario.id }).from(registrosProntuario).where(eq(registrosProntuario.atendimentoId, id));
      if (r) throw new Error("Atendimento com registro no prontuário continua realizado");
    }
    if ((s === "realizado" || s === "faltou") && a.data > hoje) {
      throw new Error("Não dá para marcar atendimento futuro como realizado ou falta");
    }
    const desconta = a.tipo === "sessao" && (s === "realizado" || (s === "faltou" && faltaDesconta));
    const pacoteId = !desconta ? null : (a.pacoteId ?? (await pacoteParaDebito(tx, a.clienteId, a.data)));
    if (a.status === "cancelado" && s !== "cancelado") {
      // Reativar ocupa o horário de novo: mesma checagem de criarAtendimento (usuarios por último na ordem de travas).
      await travarUsuarios(tx, [a.profissionalId]);
      await conflita(tx, a.profissionalId, a.data, a.inicio, a.fim, id);
    }
    await tx.update(atendimentos).set({ status: s, pacoteId }).where(eq(atendimentos.id, id));
    await sincronizarCobrancaDoAtendimento(tx, id);
  });
}

function linhas(db: Db) {
  return db
    .select({ a: atendimentos, clienteNome: clientes.nome, profissionalNome: usuarios.nome })
    .from(atendimentos)
    .innerJoin(clientes, eq(clientes.id, atendimentos.clienteId))
    .innerJoin(usuarios, eq(usuarios.id, atendimentos.profissionalId));
}

export async function listarAgenda(
  db: Db,
  opts: { de: string; ate: string; profissionalId?: string },
): Promise<AtendimentoLinha[]> {
  const rs = await linhas(db)
    .where(
      and(
        gte(atendimentos.data, opts.de),
        lte(atendimentos.data, opts.ate),
        opts.profissionalId !== undefined ? eq(atendimentos.profissionalId, opts.profissionalId) : undefined,
      ),
    )
    .orderBy(asc(atendimentos.data), asc(atendimentos.inicio));
  return rs.map((r) => ({ ...r.a, clienteNome: r.clienteNome, profissionalNome: r.profissionalNome }));
}

export async function buscarAtendimento(db: Db, id: string): Promise<AtendimentoLinha | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const [r] = await linhas(db).where(eq(atendimentos.id, id));
  return r ? { ...r.a, clienteNome: r.clienteNome, profissionalNome: r.profissionalNome } : null;
}

export function podeAcessarAtendimento(u: { id: string; papeis: Papel[] }, a: { profissionalId: string }): boolean {
  return pode(u.papeis, "agenda:todas") || a.profissionalId === u.id;
}
