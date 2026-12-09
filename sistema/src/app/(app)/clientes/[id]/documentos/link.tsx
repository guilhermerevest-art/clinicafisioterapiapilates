"use client";

import { useActionState, useState } from "react";
import type { Estado } from "../../../financeiro/form";

/** Gera o link do documento e mostra para copiar (o link só existe neste momento: no banco fica o hash). */
export function FormLink({ action }: { action: (e: Estado, f: FormData) => Promise<Estado> }) {
  const [estado, formAction, pendente] = useActionState(action, {});
  const [copiado, setCopiado] = useState(false);
  return (
    <form action={formAction} className="flex flex-col gap-2">
      {estado.erro && (
        <p role="alert" className="aviso-erro">
          {estado.erro}
        </p>
      )}
      {estado.link ? (
        <div className="flex flex-col gap-2">
          <input readOnly value={estado.link} aria-label="Link do documento" className="entrada text-xs" onFocus={(e) => e.currentTarget.select()} />
          <button
            type="button"
            className="btn-secundario"
            onClick={() => navigator.clipboard?.writeText(estado.link!).then(() => setCopiado(true))}
          >
            {copiado ? "Copiado" : "Copiar link"}
          </button>
        </div>
      ) : (
        <button type="submit" disabled={pendente} className="btn-secundario">
          Gerar link para copiar
        </button>
      )}
    </form>
  );
}
