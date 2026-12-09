"use client";

import { useActionState, useRef } from "react";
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
  frases = [],
}: {
  action: Acao;
  tipo: "avaliacao" | "evolucao";
  campos: readonly (readonly [string, string])[];
  frases?: { id: string; texto: string }[];
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  const area = useRef<HTMLTextAreaElement>(null);
  const inserir = (frase: string) => {
    const el = area.current;
    if (!el) return;
    const antes = el.value.trimEnd();
    el.value = antes ? `${antes}\n${frase}` : frase;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  };
  const v = estado.valores;
  const t = (k: string) => v?.[k]?.[0] ?? "";
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario max-w-2xl">
      <Aviso estado={estado} />
      {tipo === "evolucao" ? (
        <>
          {frases.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-tinta/80">Frases prontas (toque para inserir)</span>
              <div className="flex flex-wrap gap-2">
                {frases.map((fr) => (
                  <button key={fr.id} type="button" onClick={() => inserir(fr.texto)} className="btn-secundario max-w-full text-left font-normal">
                    <span className="line-clamp-2 break-words">{fr.texto}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="campo">
            Evolução da sessão
            <textarea ref={area} name="texto" required rows={8} defaultValue={t("texto")} className="entrada" />
          </label>
        </>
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

/** Cadastro das frases prontas da própria profissional. */
export function GerenciarFrases({
  frases,
  adicionar,
  remover,
}: {
  frases: { id: string; texto: string }[];
  adicionar: Acao;
  remover: Record<string, () => Promise<void>>;
}) {
  const [estado, formAction, pendente] = useActionState(adicionar, {});
  return (
    <details className="mt-8 max-w-2xl">
      <summary className="link cursor-pointer">Minhas frases prontas ({frases.length})</summary>
      <div className="mt-3 flex flex-col gap-3">
        {frases.length > 0 && (
          <ul className="lista">
            {frases.map((fr) => (
              <li key={fr.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="min-w-0 text-sm break-words">{fr.texto}</span>
                <form action={remover[fr.id]}>
                  <button type="submit" className="btn-secundario shrink-0">
                    Remover
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form key={estado.k ?? 0} action={formAction} className="formulario">
          <Aviso estado={estado} ok="Frase salva." />
          <label className="campo">
            Nova frase
            <textarea name="frase" required rows={2} maxLength={500} defaultValue={estado.ok ? "" : (estado.valores?.frase?.[0] ?? "")} className="entrada" />
          </label>
          <button type="submit" disabled={pendente} className="btn-secundario">
            Salvar frase
          </button>
        </form>
      </div>
    </details>
  );
}
