"use client";

import { useActionState } from "react";
import { CONDICOES, SECOES_ANAMNESE, type CampoAnamnese, type DadosAnamnese } from "@/lib/anamnese-campos";
import type { Estado } from "../../../financeiro/form";

type Acao = (e: Estado, f: FormData) => Promise<Estado>;

/** Anamnese em seções que abrem e fecham (no celular, a tela não vira um paredão de campos). */
export function FormAnamnese({ action, inicial }: { action: Acao; inicial: DadosAnamnese | null }) {
  const [estado, formAction, pendente] = useActionState(action, {});
  const v = estado.valores;
  const valor = (k: string) => (v ? (v[k]?.[0] ?? "") : inicial?.[k] === undefined ? "" : String(inicial[k]));
  const condicoes = v ? (v.condicoes ?? []) : Array.isArray(inicial?.condicoes) ? inicial.condicoes : [];
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario max-w-2xl">
      {estado.erro && (
        <p role="alert" className="aviso-erro">
          {estado.erro}
        </p>
      )}
      <p className="texto-suave">Preencha só o que se aplica. Toque numa seção para abrir. Salvar cria uma versão nova; as anteriores ficam no histórico.</p>
      {SECOES_ANAMNESE.map((sec, i) => (
        <details key={sec.titulo} open={i === 0} className="rounded-lg border border-tinta/10 px-3 py-2">
          <summary className="cursor-pointer py-1 font-medium">{sec.titulo}</summary>
          <div className="mt-2 flex flex-col gap-3 pb-2">
            {sec.titulo === "Saúde" && (
              <fieldset>
                <legend className="text-sm font-medium text-tinta/80">Doenças e condições</legend>
                <div className="mt-1 grid gap-x-4 sm:grid-cols-2">
                  {CONDICOES.map((c) => (
                    <label key={c} className="flex min-h-11 items-center gap-3 text-sm">
                      <input type="checkbox" name="condicoes" value={c} defaultChecked={condicoes.includes(c)} className="caixa shrink-0" />
                      {c}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {sec.campos.map((c) => (
              <Campo key={c.chave} c={c} valor={valor(c.chave)} />
            ))}
          </div>
        </details>
      ))}
      <button type="submit" disabled={pendente} className="btn-primario">
        Salvar anamnese
      </button>
    </form>
  );
}

function Campo({ c, valor }: { c: CampoAnamnese; valor: string }) {
  const ajuda = c.ajuda && <span className="texto-suave text-xs">{c.ajuda}</span>;
  if (c.tipo === "escolha")
    return (
      <label className="campo">
        {c.rotulo}
        <select name={c.chave} defaultValue={valor} className="entrada">
          <option value="">—</option>
          {c.opcoes?.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        {ajuda}
      </label>
    );
  if (c.tipo === "eva")
    return (
      <label className="campo">
        {c.rotulo}
        <select name={c.chave} defaultValue={valor} className="entrada">
          <option value="">—</option>
          {Array.from({ length: 11 }, (_, n) => (
            <option key={n} value={String(n)}>
              {n}
              {n === 0 ? " (sem dor)" : n === 10 ? " (pior dor possível)" : ""}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <label className="campo">
      {c.rotulo}
      {c.tipo === "texto" ? (
        <textarea name={c.chave} rows={3} maxLength={3000} defaultValue={valor} className="entrada" />
      ) : (
        <input name={c.chave} maxLength={300} defaultValue={valor} className="entrada" />
      )}
      {ajuda}
    </label>
  );
}
