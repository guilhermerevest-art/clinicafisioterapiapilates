// Classe do selo de cada status de atendimento (só visual).
export const SELO_STATUS: Record<string, string> = {
  agendado: "selo selo-neutro",
  confirmado: "selo selo-ouro",
  realizado: "selo selo-ok",
  faltou: "selo selo-alerta",
  cancelado: "selo selo-neutro line-through",
};

export const seloStatus = (s: string) => SELO_STATUS[s] ?? "selo selo-neutro";
