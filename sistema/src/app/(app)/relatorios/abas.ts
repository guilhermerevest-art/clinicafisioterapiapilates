import type { Escopo } from "@/lib/faltas";

export const ABAS = [
  { id: "frequencia", rotulo: "Frequência" },
  { id: "fisio", rotulo: "Fisio" },
  { id: "alunos", rotulo: "Alunos" },
  { id: "plataformas", rotulo: "Gympass/TotalPass" },
  { id: "whatsapp", rotulo: "WhatsApp" },
] as const;
export type Aba = (typeof ABAS)[number]["id"];

/** Professora vê Frequência das próprias turmas; fisio vê Fisio dos próprios atendimentos; o resto é da admin. */
export function abasDe(escopo: Escopo, admin: boolean): Aba[] {
  return ABAS.map((a) => a.id).filter((id) =>
    id === "frequencia" ? !!escopo.pilates : id === "fisio" ? !!escopo.fisio : admin,
  );
}

export const percentual = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR")}%`);
