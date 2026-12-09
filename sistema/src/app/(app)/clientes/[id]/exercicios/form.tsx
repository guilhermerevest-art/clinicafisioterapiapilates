"use client";

import { useActionState } from "react";
import type { Estado } from "../../../financeiro/form";

type Ex = { id: string; nome: string; seriesPadrao: string | null };

export function FormPrescricao({
  action,
  exercicios,
  validades,
  aceitaWhatsapp,
}: {
  action: (e: Estado, f: FormData) => Promise<Estado>;
  exercicios: Ex[];
  validades: readonly number[];
  aceitaWhatsapp: boolean;
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  const v = estado.valores;
  const marcado = (id: string) => (v ? (v.exercicio ?? []).includes(id) : false);
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario">
      {estado.erro && (
        <p role="alert" className="aviso-erro">
          {estado.erro}
        </p>
      )}
      {estado.ok && (
        <p role="status" className="aviso-ok">
          Prescrição salva.
        </p>
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-tinta/80">Exercícios</legend>
        {exercicios.map((e) => (
          <div key={e.id} className="rounded-lg border border-tinta/10 bg-white px-3 py-2">
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" name="exercicio" value={e.id} defaultChecked={marcado(e.id)} className="caixa" />
              <span className="font-medium">{e.nome}</span>
            </label>
            <label className="mt-1 flex items-center gap-2 text-xs text-tinta/70">
              Séries
              <input
                name={`series:${e.id}`}
                defaultValue={v ? (v[`series:${e.id}`]?.[0] ?? "") : (e.seriesPadrao ?? "")}
                className="entrada min-h-9 flex-1 py-1 text-sm"
                aria-label={`Séries de ${e.nome}`}
              />
            </label>
          </div>
        ))}
      </fieldset>
      <label className="campo">
        Orientações (opcional)
        <textarea name="orientacoes" rows={3} defaultValue={v?.orientacoes?.[0] ?? ""} className="entrada" />
        <span className="text-xs font-normal text-tinta/60">Ex.: frequência por semana, o que fazer se sentir dor.</span>
      </label>
      <label className="campo">
        Link vale por
        <select name="dias" defaultValue={v?.dias?.[0] ?? "30"} className="entrada">
          {validades.map((d) => (
            <option key={d} value={d}>
              {d} dias
            </option>
          ))}
        </select>
      </label>
      {aceitaWhatsapp && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" name="enviar" defaultChecked={v ? "enviar" in v : true} className="caixa" />
          Enviar o link pelo WhatsApp agora
        </label>
      )}
      <button type="submit" disabled={pendente} className="btn-primario">
        Salvar prescrição
      </button>
    </form>
  );
}
