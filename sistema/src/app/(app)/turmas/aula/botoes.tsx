"use client";

import { useActionState, useOptimistic } from "react";
import type { StatusPresenca } from "@/lib/aulas";
import type { Estado } from "../actions";

// Rótulos curtos: os três botões cabem lado a lado em 375 px.
const BOTOES: [StatusPresenca, string][] = [
  ["presente", "Presente"],
  ["falta", "Falta"],
  ["falta_justificada", "Justif."],
];

/** Um toque grava. Cada ação já vem com horário, data, aluna e status no bind. */
export function Presenca({
  acoes,
  status,
  futura,
  tipo,
}: {
  acoes: Record<StatusPresenca, (e: Estado) => Promise<Estado>>;
  status: StatusPresenca | null;
  futura: boolean;
  tipo: "matricula" | "reposicao";
}) {
  const [marcado, marcar] = useOptimistic(status);
  const [estado, despachar, pendente] = useActionState(async (e: Estado, s: StatusPresenca) => {
    marcar(s);
    return acoes[s](e);
  }, {});
  return (
    <form className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2">
        {BOTOES.map(([s, rotulo]) => (
          <button
            key={s}
            formAction={() => despachar(s)}
            disabled={
              pendente ||
              (futura && s !== "falta_justificada") ||
              // Reposição não gera nova reposição.
              (tipo === "reposicao" && s === "falta_justificada")
            }
            aria-pressed={marcado === s}
            className={`btn-secundario px-2 disabled:opacity-40 ${
              marcado === s ? "border-escuro bg-escuro text-fundo hover:bg-escuro" : ""
            }`}
          >
            {marcado === s && (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4 shrink-0">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            )}
            {rotulo}
          </button>
        ))}
      </div>
      {estado.erro && (
        <p role="alert" className="aviso-erro">
          {estado.erro}
        </p>
      )}
    </form>
  );
}
