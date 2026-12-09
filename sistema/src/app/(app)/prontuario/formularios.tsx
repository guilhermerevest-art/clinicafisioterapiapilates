"use client";

import { useActionState } from "react";
import type { Estado } from "./actions";

type Acao = (e: Estado, f: FormData) => Promise<Estado>;

function Aviso({ estado, ok }: { estado: Estado; ok?: string }) {
  return (
    <>
      {estado.erro && (
        <p role="alert" className="aviso-erro">
          {estado.erro}
        </p>
      )}
      {estado.ok && ok && (
        <p role="status" className="aviso-ok">
          {ok}
        </p>
      )}
    </>
  );
}

/** Avaliação (consulta) ou evolução (sessão). campos vem da página: lib/prontuario não entra no bundle do cliente. */
export function FormRegistro({
  action,
  tipo,
  campos,
}: {
  action: Acao;
  tipo: "avaliacao" | "evolucao";
  campos: readonly (readonly [string, string])[];
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  const v = estado.valores;
  const t = (k: string) => v?.[k]?.[0] ?? "";
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario max-w-2xl">
      <Aviso estado={estado} />
      {tipo === "evolucao" ? (
        <label className="campo">
          Evolução da sessão
          <textarea name="texto" required rows={8} defaultValue={t("texto")} className="entrada" />
        </label>
      ) : (
        campos.map(([k, rotulo], i) => (
          <label key={k} className="campo">
            {i === 0 ? rotulo : `${rotulo} (opcional)`}
            <textarea name={k} required={i === 0} rows={i === 0 ? 3 : 4} defaultValue={t(k)} className="entrada" />
          </label>
        ))
      )}
      <p className="texto-suave">Depois de assinado, o registro não pode ser editado. Correções viram adendo.</p>
      <button type="submit" disabled={pendente} className="btn-primario">
        Assinar e salvar
      </button>
    </form>
  );
}

export function FormAdendo({ action }: { action: Acao }) {
  const [estado, formAction, pendente] = useActionState(action, {});
  return (
    <details className="mt-3">
      <summary className="link cursor-pointer text-sm">Adicionar adendo</summary>
      <form key={estado.k ?? 0} action={formAction} className="formulario mt-2">
        <Aviso estado={estado} ok="Adendo salvo." />
        <label className="campo">
          Adendo
          <textarea name="texto" required rows={3} defaultValue={estado.ok ? "" : (estado.valores?.texto?.[0] ?? "")} className="entrada" />
        </label>
        <button type="submit" disabled={pendente} className="btn-secundario">
          Assinar adendo
        </button>
      </form>
    </details>
  );
}

export function FormArquivar({ action }: { action: Acao }) {
  const [estado, formAction, pendente] = useActionState(action, {});
  return (
    <details className="mt-1">
      <summary className="link cursor-pointer text-sm">Arquivar</summary>
      <form key={estado.k ?? 0} action={formAction} className="formulario mt-2">
        <Aviso estado={estado} />
        <p className="texto-suave">O registro sai da lista, mas continua guardado. Nada é apagado.</p>
        <label className="campo">
          Motivo
          <input name="motivo" required maxLength={500} defaultValue={estado.valores?.motivo?.[0] ?? ""} className="entrada" />
        </label>
        <button type="submit" disabled={pendente} className="btn-perigo">
          Arquivar registro
        </button>
      </form>
    </details>
  );
}
