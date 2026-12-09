// Módulo comum (não "use server"): as actions e as páginas usam a mesma lista.
export const GENERICA = "Erro inesperado. Tente novamente.";

// Só mensagens de domínio (atendimentos.ts, pacotes.ts, configuracoes.ts e horarios-vagos.ts, incluindo as do zod) chegam à tela.
export const CONHECIDAS = new Set([
  // atendimentos.ts
  "Cliente não encontrado",
  "Cliente inativo",
  "Profissional inválida",
  "Data inválida",
  "Horário inválido",
  "Duração inválida",
  "Tipo inválido",
  "Profissional já tem atendimento nesse horário",
  "Profissional tem aula de Pilates nesse horário",
  "Atendimento não encontrado",
  "Só dá para reagendar atendimento agendado ou confirmado",
  "Nenhuma sessão pôde ser marcada nesses dias",
  "Atendimento não faz parte de uma série",
  // pacotes.ts e mudarStatusAtendimento
  "Número de sessões inválido",
  "Valor inválido",
  "Data de início inválida",
  "Validade inválida",
  "Número de parcelas inválido",
  "Vencimento inválido",
  "Status inválido",
  "Não dá para marcar atendimento futuro como realizado ou falta",
  "Atendimento com registro no prontuário continua realizado",
  // configuracoes.ts e horarios-vagos.ts
  "Escolha ao menos um dia",
  "Dia inválido",
  "Período inválido",
]);

/** Mensagem segura para exibir, ou null. */
export const mensagemSegura = (e: unknown): string | null =>
  typeof e === "string" && (CONHECIDAS.has(e) || e === GENERICA) ? e : null;
