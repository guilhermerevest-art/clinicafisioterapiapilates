import { and, asc, eq, gte, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { aulas, clientes, presencas, reposicoes, turmaHorarios, turmas } from "@/db/schema";
import { alunasDaAula, vagasNaData } from "./aulas";
import { dataReal, diaDaSemana, hojeISO } from "./datas";
import { semAula } from "./feriados";
import { buscarHorario } from "./turmas";

export type Credito = {
  id: string;
  clienteId: string;
  nome: string;
  turmaOrigem: string;
  turmaOrigemId: string;
  dataFalta: string;
  validaAte: string;
};

export async function creditosEmAberto(db: Db, opts?: { data?: string }): Promise<Credito[]> {
  return db
    .select({
      id: reposicoes.id,
      clienteId: reposicoes.clienteId,
      nome: clientes.nome,
      turmaOrigem: turmas.nome,
      turmaOrigemId: turmas.id,
      dataFalta: aulas.data,
      validaAte: reposicoes.validaAte,
    })
    .from(reposicoes)
    .innerJoin(clientes, eq(clientes.id, reposicoes.clienteId))
    .innerJoin(aulas, eq(aulas.id, reposicoes.origemAulaId))
    .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(and(isNull(reposicoes.aulaId), gte(reposicoes.validaAte, opts?.data ?? hojeISO())))
    .orderBy(asc(reposicoes.validaAte), asc(clientes.nome));
}

export async function encaixarReposicao(
  db: Db,
  p: { reposicaoId: string; horarioId: string; data: string },
): Promise<void> {
  const h = await buscarHorario(db, p.horarioId);
  if (!h) throw new Error("Horário não encontrado");
  const { data } = p;

  await db.transaction(async (tx) => {
    // Mesmo lock de marcarPresenca: serializa vagas da turma de destino.
    await tx.select({ id: turmas.id }).from(turmas).where(eq(turmas.id, h.turmaId)).for("update");
    // Trava o crédito para que não seja usado duas vezes ao mesmo tempo.
    const [cred] = await tx.select().from(reposicoes).where(eq(reposicoes.id, p.reposicaoId)).for("update");
    if (!cred) throw new Error("Crédito não encontrado");
    if (cred.aulaId) throw new Error("Crédito já usado");
    if (!dataReal(data) || diaDaSemana(data) !== h.diaSemana) throw new Error("Data não corresponde ao horário");
    if (await semAula(tx, h.turmaId, data)) throw new Error("Não há aula nesta data");
    if (data < hojeISO()) throw new Error("Escolha uma data a partir de hoje");
    if (data > cred.validaAte) throw new Error("Crédito vencido nessa data");
    if (!h.turma.ativa) throw new Error("Turma inativa");

    const [origem] = await tx
      .select({ turmaId: turmaHorarios.turmaId })
      .from(aulas)
      .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
      .where(eq(aulas.id, cred.origemAulaId));
    if (origem.turmaId === h.turmaId) throw new Error("Reposição deve ser em outra turma");

    // Cobre matriculada ativa na data e encaixe já feito.
    if ((await alunasDaAula(tx, p.horarioId, data)).some((a) => a.clienteId === cred.clienteId)) {
      throw new Error("Aluna já está nesta aula");
    }
    if ((await vagasNaData(tx, p.horarioId, data)).vagas <= 0) throw new Error("Sem vaga nesta aula");

    await tx.insert(aulas).values({ horarioId: p.horarioId, data }).onConflictDoNothing();
    const [aula] = await tx
      .select({ id: aulas.id })
      .from(aulas)
      .where(and(eq(aulas.horarioId, p.horarioId), eq(aulas.data, data)));
    await tx.update(reposicoes).set({ aulaId: aula.id }).where(eq(reposicoes.id, cred.id));
  });
}

export async function desfazerEncaixe(db: Db, reposicaoId: string): Promise<void> {
  // Leitura sem lock só para achar a turma de destino; o lock segue a ordem do encaixe (turma → reposição).
  const [visto] = await db
    .select({ aulaId: reposicoes.aulaId, turmaId: turmaHorarios.turmaId })
    .from(reposicoes)
    .leftJoin(aulas, eq(aulas.id, reposicoes.aulaId))
    .leftJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
    .where(eq(reposicoes.id, reposicaoId));
  if (!visto) throw new Error("Crédito não encontrado");
  if (!visto.aulaId || !visto.turmaId) return;
  const [aulaId, turmaId] = [visto.aulaId, visto.turmaId];
  await db.transaction(async (tx) => {
    await tx.select({ id: turmas.id }).from(turmas).where(eq(turmas.id, turmaId)).for("update");
    const [cred] = await tx.select().from(reposicoes).where(eq(reposicoes.id, reposicaoId)).for("update");
    if (!cred) throw new Error("Crédito não encontrado");
    // Mudou entre a leitura e o lock (desfeito ou reencaixado): o encaixe visto já não existe.
    if (cred.aulaId !== aulaId) return;
    const [pr] = await tx
      .select({ id: presencas.id })
      .from(presencas)
      .where(and(eq(presencas.aulaId, aulaId), eq(presencas.clienteId, cred.clienteId)));
    if (pr) throw new Error("Reposição já tem presença marcada");
    await tx.update(reposicoes).set({ aulaId: null }).where(eq(reposicoes.id, cred.id));
  });
}
