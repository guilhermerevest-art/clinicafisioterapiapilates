"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { logarErro } from "@/lib/erros-db";
import { valoresDe } from "@/lib/form";
import { alterarFormaPagamento, encerrarMatricula, matricular } from "@/lib/matriculas";
import { adicionarHorario, criarTurma, definirTurmaAtiva, editarTurma, removerHorario } from "@/lib/turmas";

export type Estado = { erro?: string; valores?: Record<string, string[]>; k?: number };

const txt = (f: FormData, k: string) => String(f.get(k) ?? "");

// Só mensagens de domínio (turmas.ts e matriculas.ts, incluindo as do zod) chegam à tela.
const CONHECIDAS = new Set([
  "Informe o nome da turma",
  "Professora inválida",
  "Capacidade inválida",
  "Turma não encontrada",
  "Capacidade menor que o número de alunas matriculadas",
  "Professora já tem turma nesse horário",
  "Dia da semana inválido",
  "Horário inválido",
  "Horário não encontrado",
  "Horário já tem aulas registradas",
  "Forma de pagamento inválida",
  "Cliente não encontrado",
  "Cliente inativo",
  "Turma inativa",
  "Aluna já matriculada nesta turma",
  "Turma cheia",
  "Data de início inválida",
  "Data de fim inválida",
  "Matrícula não encontrada",
]);

const msg = (e: unknown) => {
  if (e instanceof Error && CONHECIDAS.has(e.message)) return e.message;
  logarErro("Erro inesperado em ação de turmas", e);
  return "Erro inesperado. Tente novamente.";
};

// Roda a operação, devolve erro como Estado e atualiza a ficha da turma.
async function rodar(turmaId: string, f: FormData | null, op: () => Promise<unknown>): Promise<Estado> {
  try {
    await op();
  } catch (e) {
    return { erro: msg(e), ...(f && { valores: valoresDe(f), k: Date.now() }) };
  }
  revalidatePath(`/turmas/${turmaId}`);
  revalidatePath("/turmas/lista");
  return {};
}

const dadosTurma = (f: FormData) => ({
  nome: txt(f, "nome"),
  professoraId: txt(f, "professoraId"),
  capacidade: txt(f, "capacidade"),
});

export async function criarTurmaAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  let id: string;
  try {
    id = (await criarTurma(db, dadosTurma(f))).id;
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  redirect(`/turmas/${id}`);
}

export async function editarTurmaAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar(id, f, () => editarTurma(db, id, dadosTurma(f)));
}

export async function turmaAtivaAction(id: string, ativa: boolean): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar(id, null, () => definirTurmaAtiva(db, id, ativa));
}

export async function adicionarHorarioAction(turmaId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar(turmaId, f, () =>
    adicionarHorario(db, turmaId, { diaSemana: txt(f, "diaSemana"), inicio: txt(f, "inicio"), fim: txt(f, "fim") }),
  );
}

export async function removerHorarioAction(horarioId: string, turmaId: string): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar(turmaId, null, () => removerHorario(db, horarioId));
}

export async function matricularAction(turmaId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar(turmaId, f, () =>
    matricular(db, { clienteId: txt(f, "clienteId"), turmaId, inicio: txt(f, "inicio"), formaPagamento: txt(f, "formaPagamento") }),
  );
}

export async function encerrarMatriculaAction(id: string, turmaId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar(turmaId, f, () => encerrarMatricula(db, id, txt(f, "fim")));
}

export async function formaAction(id: string, turmaId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar(turmaId, f, () => alterarFormaPagamento(db, id, txt(f, "formaPagamento")));
}
