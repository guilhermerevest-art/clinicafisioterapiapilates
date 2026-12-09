import { and, asc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { aulas, aulasExperimentais, clientes, matriculas, presencas, reposicoes, turmaHorarios, turmas } from "@/db/schema";
import { limiteReposicoesMes, validadeReposicaoDias } from "./configuracoes";
import { dataReal, diaDaSemana, hojeISO, somarDias } from "./datas";
import { semAula } from "./feriados";
import { ativaEm, type FormaPagamento } from "./matriculas";
import { buscarHorario } from "./turmas";

export const STATUS = ["presente", "falta", "falta_justificada"] as const;
export type StatusPresenca = (typeof STATUS)[number];
export const ROTULO_STATUS: Record<StatusPresenca, string> = {
  presente: "Presente",
  falta: "Falta",
  falta_justificada: "Falta justificada",
};

export type AlunaDaAula = {
  clienteId: string;
  nome: string;
  tipo: "matricula" | "reposicao";
  formaPagamento: FormaPagamento | null;
  status: StatusPresenca | null;
  reposicaoId: string | null;
  temFoto: boolean;
  fotoEm: Date | null;
};

// Para o avatar no check-in: só se tem foto e quando mudou, nunca os bytes.
const foto = { temFoto: sql<boolean>`${clientes.foto} IS NOT NULL`, fotoEm: clientes.fotoEm };

async function aulaDe(db: Db, horarioId: string, data: string) {
  const [a] = await db.select().from(aulas).where(and(eq(aulas.horarioId, horarioId), eq(aulas.data, data)));
  return a ?? null;
}

export async function alunasDaAula(db: Db, horarioId: string, data: string): Promise<AlunaDaAula[]> {
  const h = await buscarHorario(db, horarioId);
  if (!h) throw new Error("Horário não encontrado");
  const aula = await aulaDe(db, horarioId, data);
  const status = new Map<string, StatusPresenca>();
  if (aula) {
    const ps = await db.select().from(presencas).where(eq(presencas.aulaId, aula.id));
    for (const p of ps) status.set(p.clienteId, p.status as StatusPresenca);
  }
  const mat = await db
    .select({ clienteId: matriculas.clienteId, nome: clientes.nome, forma: matriculas.formaPagamento, ...foto })
    .from(matriculas)
    .innerJoin(clientes, eq(clientes.id, matriculas.clienteId))
    .where(and(eq(matriculas.turmaId, h.turmaId), ativaEm(data)));
  const rep = aula
    ? await db
        .select({ id: reposicoes.id, clienteId: reposicoes.clienteId, nome: clientes.nome, ...foto })
        .from(reposicoes)
        .innerJoin(clientes, eq(clientes.id, reposicoes.clienteId))
        .where(eq(reposicoes.aulaId, aula.id))
    : [];
  const lista: AlunaDaAula[] = [
    ...mat.map((m) => ({
      clienteId: m.clienteId,
      nome: m.nome,
      tipo: "matricula" as const,
      formaPagamento: m.forma as FormaPagamento,
      status: status.get(m.clienteId) ?? null,
      reposicaoId: null,
      temFoto: m.temFoto,
      fotoEm: m.fotoEm,
    })),
    ...rep.map((r) => ({
      clienteId: r.clienteId,
      nome: r.nome,
      tipo: "reposicao" as const,
      formaPagamento: null,
      status: status.get(r.clienteId) ?? null,
      reposicaoId: r.id,
      temFoto: r.temFoto,
      fotoEm: r.fotoEm,
    })),
  ];
  return lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Vaga = capacidade − matriculadas + faltas justificadas delas − reposições encaixadas − aulas experimentais. */
export async function vagasNaData(db: Db, horarioId: string, data: string) {
  const h = await buscarHorario(db, horarioId);
  if (!h) throw new Error("Horário não encontrado");
  const [{ n: experimentais }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(aulasExperimentais)
    .where(and(eq(aulasExperimentais.horarioId, horarioId), eq(aulasExperimentais.data, data), sql`${aulasExperimentais.status} IN ('marcada','veio')`));
  const ocupadas =
    (await alunasDaAula(db, horarioId, data)).filter((a) => !(a.tipo === "matricula" && a.status === "falta_justificada")).length +
    experimentais;
  const capacidade = h.turma.capacidade;
  return { capacidade, ocupadas, vagas: capacidade - ocupadas };
}

type Marcacao = { horarioId: string; data: string; clienteId: string; status: unknown; registradoPor: string };

export async function marcarPresenca(db: Db, p: Marcacao): Promise<void> {
  const h = await buscarHorario(db, p.horarioId);
  if (!h) throw new Error("Horário não encontrado");
  if (!dataReal(p.data) || diaDaSemana(p.data) !== h.diaSemana) throw new Error("Data não corresponde ao horário");
  const status = STATUS.find((s) => s === p.status);
  if (!status) throw new Error("Status inválido");
  const { data, clienteId } = p;

  await db.transaction(async (tx) => {
    // Serializa marcações da mesma turma (vaga e crédito).
    await tx.select({ id: turmas.id }).from(turmas).where(eq(turmas.id, h.turmaId)).for("update");
    if (await semAula(tx, h.turmaId, data)) throw new Error("Não há aula nesta data");
    const aluna =(await alunasDaAula(tx, p.horarioId, data)).find((a) => a.clienteId === clienteId);
    if (!aluna) throw new Error("Aluna não está nesta aula");
    if (status !== "falta_justificada" && data > hojeISO()) throw new Error("Não dá para marcar presença em aula futura");
    if (aluna.tipo === "reposicao" && status === "falta_justificada") throw new Error("Reposição não gera nova reposição");

    await tx.insert(aulas).values({ horarioId: p.horarioId, data }).onConflictDoNothing();
    const aula = (await aulaDe(tx, p.horarioId, data))!;

    if (aluna.status === "falta_justificada" && status !== "falta_justificada") {
      const [cred] = await tx
        .select()
        .from(reposicoes)
        .where(and(eq(reposicoes.origemAulaId, aula.id), eq(reposicoes.clienteId, clienteId)))
        // Trava o crédito (ordem turma → reposição, como no encaixe): aulaId lido aqui já é o pós-lock.
        .for("update");
      if (cred?.aulaId) throw new Error("Reposição já usada; desfaça o encaixe antes");
      if (cred) await tx.delete(reposicoes).where(eq(reposicoes.id, cred.id));
    }
    if (status === "falta_justificada" && (await cabeReposicao(tx, clienteId, aula.id, data))) {
      const validaAte = somarDias(data, await validadeReposicaoDias(tx));
      await tx.insert(reposicoes).values({ clienteId, origemAulaId: aula.id, validaAte }).onConflictDoNothing();
    }
    await tx
      .insert(presencas)
      .values({ aulaId: aula.id, clienteId, status, registradoPor: p.registradoPor })
      .onConflictDoUpdate({
        target: [presencas.aulaId, presencas.clienteId],
        set: { status, registradoPor: p.registradoPor, registradoEm: new Date() },
      });
  });
}

/** Respeita o limite de créditos por mês (contado pelo mês da falta). Limite 0 = sem limite. */
async function cabeReposicao(db: Db, clienteId: string, aulaId: string, data: string): Promise<boolean> {
  const limite = await limiteReposicoesMes(db);
  if (!limite) return true;
  const mes = data.slice(0, 7);
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(reposicoes)
    .innerJoin(aulas, eq(aulas.id, reposicoes.origemAulaId))
    .where(
      and(
        eq(reposicoes.clienteId, clienteId),
        sql`${aulas.id} <> ${aulaId}`,
        sql`to_char(${aulas.data}, 'YYYY-MM') = ${mes}`,
      ),
    );
  return r.n < limite;
}

export type CelulaGrade = {
  horarioId: string;
  turmaId: string;
  turmaNome: string;
  data: string;
  diaSemana: number;
  inicio: string;
  fim: string;
  capacidade: number;
  ocupadas: number;
  cheia: boolean;
  semAula: string | null;
};

export async function gradeDaSemana(db: Db, segunda: string, opts: { professoraId?: string }): Promise<CelulaGrade[]> {
  const rs = await db
    .select({ h: turmaHorarios, t: turmas })
    .from(turmaHorarios)
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(and(eq(turmas.ativa, true), opts.professoraId ? eq(turmas.professoraId, opts.professoraId) : undefined))
    .orderBy(asc(turmaHorarios.inicio), asc(turmaHorarios.diaSemana), asc(turmas.nome));
  return Promise.all(
    rs.map(async ({ h, t }) => {
      const data = somarDias(segunda, h.diaSemana - 1);
      const [{ ocupadas }, bloqueio] = await Promise.all([vagasNaData(db, h.id, data), semAula(db, t.id, data)]);
      return {
        horarioId: h.id,
        turmaId: t.id,
        turmaNome: t.nome,
        data,
        diaSemana: h.diaSemana,
        inicio: h.inicio,
        fim: h.fim,
        capacidade: t.capacidade,
        ocupadas,
        cheia: ocupadas >= t.capacidade,
        semAula: bloqueio,
      };
    }),
  );
}
