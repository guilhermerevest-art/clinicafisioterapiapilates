export const ROTULO_DIA: Record<number, string> = { 1: "Seg", 2: "Ter", 3: "Qua", 4: "Qui", 5: "Sex", 6: "Sáb" };
export const NOME_DIA: Record<number, string> = { 1: "Segunda", 2: "Terça", 3: "Quarta", 4: "Quinta", 5: "Sexta", 6: "Sábado" };

const juntar = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);

/** "Seg e Qua 07:00–08:00"; dias com os mesmos horários ficam juntos. */
export function resumoHorarios(hs: { diaSemana: number; inicio: string; fim: string }[]): string {
  const grupos = new Map<string, string[]>();
  for (const h of [...hs].sort((a, b) => a.inicio.localeCompare(b.inicio) || a.diaSemana - b.diaSemana)) {
    const k = `${h.inicio.slice(0, 5)}–${h.fim.slice(0, 5)}`;
    grupos.set(k, [...(grupos.get(k) ?? []), ROTULO_DIA[h.diaSemana]]);
  }
  return [...grupos].map(([k, dias]) => `${juntar(dias)} ${k}`).join(" · ");
}
