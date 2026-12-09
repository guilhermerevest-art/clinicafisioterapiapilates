// Módulo comum (não "use server"): só mensagens de domínio de lib/prontuario.ts chegam à tela.
export const GENERICA = "Erro inesperado. Tente novamente.";

export const CONHECIDAS = new Set([
  "Atendimento não encontrado",
  "Marque o atendimento como realizado antes de registrar",
  "Este atendimento já tem registro no prontuário",
  "Só fisioterapeuta registra no prontuário",
  "Cadastre o CREFITO antes de registrar",
  "Informe a queixa principal",
  "Escreva a evolução",
  "Escreva o adendo",
  "Texto muito longo",
  "Registro não encontrado",
  "Registro arquivado não recebe adendo",
  "Informe o motivo",
  "Motivo muito longo",
  "Só a autora arquiva o registro",
  "Registro já arquivado",
  "Escreva a frase",
  "Frase muito longa",
  "Limite de 50 frases",
]);
