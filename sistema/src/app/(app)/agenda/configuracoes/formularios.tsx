"use client";

import { useActionState } from "react";
import type { Estado } from "../actions";

type Acao = (e: Estado, f: FormData) => Promise<Estado>;

const campo = "entrada";
const botao = "btn-primario";
const rotuloCheck = "flex min-h-11 items-center gap-2 text-sm font-medium text-tinta/80";

function Aviso({ estado }: { estado: Estado }) {
  if (estado.erro)
    return (
      <p role="alert" className="aviso-erro">
        {estado.erro}
      </p>
    );
  if (estado.ok)
    return (
      <p role="status" className="aviso-ok">
        Salvo.
      </p>
    );
  return null;
}

export function FormExpediente({
  action,
  atual,
  dias,
}: {
  action: Acao;
  atual: { abre: string; fecha: string; dias: number[] };
  dias: [number, string][];
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  // Após erro, reexibe o digitado (o React zera o form depois da ação); k remonta o form.
  const v = estado.valores;
  const t = (k: string, d: string) => (v ? (v[k]?.[0] ?? "") : d);
  const marcado = (n: number) => (v ? (v.dias ?? []).includes(String(n)) : atual.dias.includes(n));
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario mt-4">
      <Aviso estado={estado} />
      <label className="campo">
        Abre
        <input name="abre" type="time" required defaultValue={t("abre", atual.abre)} className={campo} />
      </label>
      <label className="campo">
        Fecha
        <input name="fecha" type="time" required defaultValue={t("fecha", atual.fecha)} className={campo} />
      </label>
      <fieldset className="flex flex-col">
        <legend className="mb-1 text-sm font-medium text-tinta/80">Dias de atendimento</legend>
        {dias.map(([n, rotulo]) => (
          <label key={n} className={rotuloCheck}>
            <input name="dias" type="checkbox" value={n} defaultChecked={marcado(n)} className="caixa" />
            {rotulo}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={pendente} className={botao}>Salvar</button>
    </form>
  );
}

export function FormFalta({ action, desconta }: { action: Acao; desconta: boolean }) {
  const [estado, formAction, pendente] = useActionState(action, {});
  const v = estado.valores;
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario mt-4">
      <Aviso estado={estado} />
      <label className={rotuloCheck}>
        <input name="desconta" type="checkbox" defaultChecked={v ? "desconta" in v : desconta} className="caixa" />
        Falta sem aviso desconta do pacote
      </label>
      <button type="submit" disabled={pendente} className={botao}>Salvar</button>
    </form>
  );
}
