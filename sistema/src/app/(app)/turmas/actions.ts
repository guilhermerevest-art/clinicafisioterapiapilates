"use server";

import { revalidatePath } from "next/cache";
import { forbidden, redirect } from "next/navigation";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { marcarPresenca } from "@/lib/aulas";
import { definirValidadeReposicao } from "@/lib/configuracoes";
import { adicionarDiaSemAula, carregarFeriadosNacionais, removerDiaSemAula } from "@/lib/feriados";
import { logarErro } from "@/lib/erros-db";
import { entrarNaEspera, sairDaEspera } from "@/lib/espera";
import { valoresDe } from "@/lib/form";
import { alterarFormaPagamento, encerrarMatricula, matricular, removerMatricula } from "@/lib/matriculas";
import { desfazerEncaixe, encaixarReposicao } from "@/lib/reposicoes";
import {
  adicionarHorario,
  buscarHorario,
  criarTurmaComHorario,
  definirTurmaAtiva,
  editarTurma,
  podeAcessarTurma,
  removerHorario,
} from "@/lib/turmas";
import { sincronizarGoogleDepois } from "@/lib/google-depois";

export type Estado = { erro?: string; valores?: Record<string, string[]>; k?: number };

const txt = (f: FormData, k: string) => String(f.get(k) ?? "");

// Só mensagens de domínio (turmas.ts e matriculas.ts, incluindo as do zod) chegam à tela.
const CONHECIDAS = new Set([
  "Informe o nome da turma",
  "Professora inválida",
  "Capacidade inválida",
  "Turma não encontrada",
  "Capacidade menor que o número de alunas matriculadas",
  "Já existe outra turma nesse dia e horário",
  "A turma já tem esse horário",
  "A turma precisa ter pelo menos um horário",
  "Professora tem atendimento de fisio nesse horário",
  "Dia da semana inválido",
  "Horário inválido",
  "Horário não encontrado",
  "Horário já tem aulas registradas",
  "Encerre as matrículas e desfaça os encaixes antes",
  "Forma de pagamento inválida",
  "Cliente não encontrado",
  "Cliente inativo",
  "Turma inativa",
  "Aluna já matriculada nesta turma",
  "Turma cheia",
  "Data de início inválida",
  "Data de fim inválida",
  "Matrícula não encontrada",
  "Matrícula já tem presença registrada; use Encerrar",
  // aulas.ts, reposicoes.ts e configuracoes.ts
  "Data não corresponde ao horário",
  "Status inválido",
  "Aluna não está nesta aula",
  "Não dá para marcar presença em aula futura",
  "Reposição não gera nova reposição",
  "Reposição já usada; desfaça o encaixe antes",
  "Crédito não encontrado",
  "Crédito já usado",
  "Escolha uma data a partir de hoje",
  "Crédito vencido nessa data",
  "Reposição deve ser em outra turma",
  "Aluna já está nesta aula",
  "Sem vaga nesta aula",
  "Reposição já tem presença marcada",
  "Validade inválida",
  // feriados.ts
  "Não há aula nesta data",
  "Data inválida",
  "Informe o motivo",
  "Dia já bloqueado",
  // espera.ts
  "Aluna já está na lista de espera",
  "Registro da lista de espera não encontrado",
]);

const msg = (e: unknown) => {
  if (e instanceof Error && CONHECIDAS.has(e.message)) return e.message;
  logarErro("Erro inesperado em ação de turmas", e);
  return "Erro inesperado. Tente novamente.";
};

// Roda a operação, devolve erro como Estado e atualiza a página dada, a lista e a grade.
async function rodar(caminho: string, f: FormData | null, op: () => Promise<unknown>): Promise<Estado> {
  try {
    await op();
  } catch (e) {
    return { erro: msg(e), ...(f && { valores: valoresDe(f), k: Date.now() }) };
  }
  revalidatePath(caminho);
  revalidatePath("/turmas/lista");
  revalidatePath("/turmas");
  return {};
}

const dadosTurma = (f: FormData) => ({
  nome: txt(f, "nome"),
  professoraId: txt(f, "professoraId"),
  capacidade: txt(f, "capacidade"),
});

const dadosHorario = (f: FormData) => ({ diaSemana: txt(f, "diaSemana"), inicio: txt(f, "inicio"), fim: txt(f, "fim") });

export async function criarTurmaAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  sincronizarGoogleDepois();
  let id: string;
  try {
    id = (await criarTurmaComHorario(db, dadosTurma(f), dadosHorario(f))).id;
  } catch (e) {
    return { erro: msg(e), valores: valoresDe(f), k: Date.now() };
  }
  redirect(`/turmas/${id}`);
}

export async function editarTurmaAction(id: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  sincronizarGoogleDepois();
  return rodar(`/turmas/${id}`, f, () => editarTurma(db, id, dadosTurma(f)));
}

export async function turmaAtivaAction(id: string, ativa: boolean): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  sincronizarGoogleDepois();
  return rodar(`/turmas/${id}`, null, () => definirTurmaAtiva(db, id, ativa));
}

export async function adicionarHorarioAction(turmaId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  sincronizarGoogleDepois();
  return rodar(`/turmas/${turmaId}`, f, () =>
    adicionarHorario(db, turmaId, dadosHorario(f)),
  );
}

export async function removerHorarioAction(horarioId: string, turmaId: string): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  sincronizarGoogleDepois();
  return rodar(`/turmas/${turmaId}`, null, () => removerHorario(db, horarioId));
}

export async function matricularAction(turmaId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar(`/turmas/${turmaId}`, f, () =>
    matricular(db, { clienteId: txt(f, "clienteId"), turmaId, inicio: txt(f, "inicio"), formaPagamento: txt(f, "formaPagamento") }),
  );
}

// Matrícula feita direto da tela da aula (grade): atualiza a aula, a página da turma, a lista e a grade.
export async function matricularDaAulaAction(turmaId: string, horarioId: string, data: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  const r = await rodar(`/turmas/aula/${horarioId}/${data}`, f, () =>
    matricular(db, { clienteId: txt(f, "clienteId"), turmaId, inicio: txt(f, "inicio"), formaPagamento: txt(f, "formaPagamento") }),
  );
  if (!r.erro) revalidatePath(`/turmas/${turmaId}`);
  return r;
}

export async function entrarNaEsperaAction(turmaId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar(`/turmas/${turmaId}`, f, () => entrarNaEspera(db, txt(f, "clienteId"), turmaId));
}

export async function sairDaEsperaAction(id: string, turmaId: string): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar(`/turmas/${turmaId}`, null, () => sairDaEspera(db, id, "desistiu"));
}

export async function encerrarMatriculaAction(id: string, turmaId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar(`/turmas/${turmaId}`, f, () => encerrarMatricula(db, id, txt(f, "fim")));
}

export async function removerMatriculaAction(id: string, turmaId: string): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar(`/turmas/${turmaId}`, null, () => removerMatricula(db, id));
}

export async function formaAction(id: string, turmaId: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar(`/turmas/${turmaId}`, f, () => alterarFormaPagamento(db, id, txt(f, "formaPagamento")));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const caminhoAula = (horarioId: string, data: string) => `/turmas/aula/${horarioId}/${data}`;

// Estado vem por último: os quatro primeiros chegam pelo bind de cada botão.
export async function presencaAction(horarioId: string, data: string, clienteId: string, status: string): Promise<Estado> {
  const eu = await exigirPermissao("turmas:ver");
  const h = UUID.test(horarioId) ? await buscarHorario(db, horarioId) : null;
  if (!h) return { erro: "Horário não encontrado" };
  if (!podeAcessarTurma(eu, h.turma)) forbidden();
  if (!UUID.test(clienteId)) return { erro: "Aluna não está nesta aula" };
  return rodar(caminhoAula(horarioId, data), null, () =>
    marcarPresenca(db, { horarioId, data, clienteId, status, registradoPor: eu.id }),
  );
}

export async function encaixarAction(horarioId: string, data: string, _: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  const reposicaoId = txt(f, "reposicaoId");
  if (!UUID.test(horarioId)) return { erro: "Horário não encontrado" };
  if (!UUID.test(reposicaoId)) return { erro: "Crédito não encontrado" };
  const r = await rodar(caminhoAula(horarioId, data), f, () => encaixarReposicao(db, { reposicaoId, horarioId, data }));
  revalidatePath("/turmas/reposicoes");
  return r;
}

export async function desfazerEncaixeAction(reposicaoId: string, horarioId: string, data: string): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  if (!UUID.test(reposicaoId)) return { erro: "Crédito não encontrado" };
  const r = await rodar(caminhoAula(horarioId, data), null, () => desfazerEncaixe(db, reposicaoId));
  revalidatePath("/turmas/reposicoes");
  return r;
}

export async function validadeAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  return rodar("/turmas/reposicoes", f, () => definirValidadeReposicao(db, txt(f, "dias")));
}

const caminhoFeriados = "/turmas/feriados";

export async function adicionarDiaSemAulaAction(_: Estado, f: FormData): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  sincronizarGoogleDepois();
  return rodar(caminhoFeriados, f, () =>
    adicionarDiaSemAula(db, { data: txt(f, "data"), turmaId: txt(f, "turmaId"), motivo: txt(f, "motivo") }),
  );
}

export async function removerDiaSemAulaAction(id: string): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  sincronizarGoogleDepois();
  if (!UUID.test(id)) return {};
  return rodar(caminhoFeriados, null, () => removerDiaSemAula(db, id));
}

export async function carregarFeriadosAction(ano: number): Promise<Estado> {
  await exigirPermissao("turmas:gerenciar");
  sincronizarGoogleDepois();
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) return { erro: "Data inválida" };
  return rodar(caminhoFeriados, null, () => carregarFeriadosNacionais(db, ano));
}
