"use client";

import { useActionState } from "react";
import type { Estado } from "./actions";

const campo = "entrada";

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
    <form key={estado.k ?? 0} action={formAction} className="formulario mt-3">
      {estado.erro && (
        <p role="alert" className="aviso-erro">
          {estado.erro}
        </p>
      )}
      <label className="campo">
        Data
        <input name="data" type="date" required defaultValue={t("data", inicial.data)} className={campo} />
      </label>
      <label className="campo">
        Início
        <input name="inicio" type="time" required defaultValue={t("inicio", inicial.inicio)} className={campo} />
      </label>
      <label className="campo">
        Duração
        <select name="duracaoMin" required defaultValue={t("duracaoMin", String(inicial.duracaoMin))} className={campo}>
          {duracoes.map((d) => (
            <option key={d} value={d}>{d} min</option>
          ))}
        </select>
      </label>
      {estado.googleOcupado && (
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" name="ignorarGoogle" className="caixa" />
          Agendar mesmo assim
        </label>
      )}
      <button
        type="submit"
        disabled={pendente}
        className="btn-primario"
      >
        Reagendar
      </button>
    </form>
  );
}
