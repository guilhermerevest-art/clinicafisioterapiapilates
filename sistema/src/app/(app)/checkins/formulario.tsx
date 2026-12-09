"use client";

import { useActionState } from "react";
import type { Estado } from "./actions";

export function FormCheckinManual({
  action,
  alunas,
}: {
  action: (e: Estado, f: FormData) => Promise<Estado>;
  alunas: { id: string; nome: string }[];
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  return (
    <form key={estado.k ?? 0} action={formAction} className="mt-3 flex max-w-md flex-col gap-3">
      {estado.erro && (
        <p role="alert" className="aviso-erro">
          {estado.erro}
        </p>
      )}
      {estado.ok && (
        <p role="status" className="aviso-ok">
          {estado.ok}
        </p>
      )}
      <label className="campo">
        Aluna
        <select name="clienteId" required defaultValue="" className="entrada">
          <option value="" disabled>
            Escolha…
          </option>
          {alunas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nome}
            </option>
          ))}
        </select>
      </label>
      <div>
        <button type="submit" disabled={pendente} className="btn-primario">
          Registrar check-in
        </button>
      </div>
    </form>
  );
}
