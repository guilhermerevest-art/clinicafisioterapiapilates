"use client";

import { useActionState } from "react";
import type { Estado } from "./actions";

const campo = "min-h-11 w-full rounded border border-tinta/20 bg-white px-3 py-2 outline-none focus:border-dourado";

export function FormReagendar({
  action,
  inicial,
  duracoes,
}: {
  action: (e: Estado, f: FormData) => Promise<Estado>;
  inicial: { data: string; inicio: string; duracaoMin: number };
  duracoes: number[]; // vem da página: lib/atendimentos não pode entrar no bundle do cliente
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  const v = estado.valores;
  const t = (k: string, d: string) => (v ? (v[k]?.[0] ?? "") : d);
  return (
    <form key={estado.k ?? 0} action={formAction} className="mt-3 flex max-w-md flex-col gap-3">
      {estado.erro && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {estado.erro}
        </p>
      )}
      <label className="flex flex-col gap-1 text-sm">
        Data
        <input name="data" type="date" required defaultValue={t("data", inicial.data)} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Início
        <input name="inicio" type="time" required defaultValue={t("inicio", inicial.inicio)} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Duração
        <select name="duracaoMin" required defaultValue={t("duracaoMin", String(inicial.duracaoMin))} className={campo}>
          {duracoes.map((d) => (
            <option key={d} value={d}>{d} min</option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        disabled={pendente}
        className="min-h-11 rounded bg-dourado px-4 py-2 font-medium text-white hover:bg-dourado-claro disabled:opacity-60"
      >
        Reagendar
      </button>
    </form>
  );
}
