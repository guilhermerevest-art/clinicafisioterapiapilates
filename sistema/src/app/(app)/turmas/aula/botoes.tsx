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
            className={`min-h-11 rounded border px-2 text-sm font-medium disabled:opacity-40 ${
              marcado === s ? "border-dourado bg-dourado text-white" : "border-tinta/30 bg-white hover:bg-tinta/5"
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>
      {estado.erro && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {estado.erro}
        </p>
      )}
    </form>
  );
}
