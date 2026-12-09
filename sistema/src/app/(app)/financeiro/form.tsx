"use client";

import { useActionState } from "react";

export type Estado = { erro?: string; ok?: boolean; valores?: Record<string, string[]>; k?: number; link?: string };

/** Descrição serializável de um campo: a página (servidor) monta, o formulário (cliente) desenha. */
export type Campo = {
  nome: string;
  rotulo: string;
  tipo?: "texto" | "data" | "numero" | "dinheiro" | "area" | "selecao" | "caixa" | "oculto" | "cobrancas";
  padrao?: string;
  obrigatorio?: boolean;
  ajuda?: string;
  opcoes?: { valor: string; rotulo: string }[];
  min?: number;
  max?: number;
  // tipo "cobrancas": lista de caixas marcáveis
  itens?: { valor: string; rotulo: string; detalhe?: string; marcado?: boolean }[];
};

export function FormFinanceiro({
  action,
  campos,
  botao,
  ok,
  classeBotao = "btn-primario",
  className = "formulario",
}: {
  action: (e: Estado, f: FormData) => Promise<Estado>;
  campos: Campo[];
  botao: string;
  ok?: string;
  classeBotao?: string;
  className?: string;
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  // Após erro reexibe o digitado; após sucesso volta ao padrão. k remonta o form.
  const v = estado.valores;
  const val = (c: Campo) => (v ? (v[c.nome]?.[0] ?? "") : (c.padrao ?? ""));
  return (
    <form key={estado.k ?? 0} action={formAction} className={className}>
      {estado.erro && (
        <p role="alert" className="aviso-erro">
          {estado.erro}
        </p>
      )}
      {estado.ok && ok && (
        <p role="status" className="aviso-ok">
          {ok}
          {estado.link && (
            <>
              {" "}
              <a href={estado.link} target="_blank" rel="noopener noreferrer" className="font-medium underline">
                Abrir link de pagamento
              </a>
            </>
          )}
        </p>
      )}
      {campos.map((c) => {
        const t = c.tipo ?? "texto";
        if (t === "oculto") return <input key={c.nome} type="hidden" name={c.nome} value={c.padrao ?? ""} />;
        if (t === "caixa")
          return (
            <label key={c.nome} className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                name={c.nome}
                defaultChecked={v ? v[c.nome]?.[0] === "on" : c.padrao === "on"}
                className="caixa"
              />
              {c.rotulo}
            </label>
          );
        if (t === "cobrancas")
          return (
            <fieldset key={c.nome} className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium text-tinta/80">{c.rotulo}</legend>
              {(c.itens ?? []).map((i) => (
                <label key={i.valor} className="flex min-h-11 items-start gap-3 rounded-lg border border-tinta/10 bg-white px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    name={c.nome}
                    value={i.valor}
                    defaultChecked={v ? (v[c.nome] ?? []).includes(i.valor) : i.marcado}
                    className="caixa mt-0.5"
                  />
                  <span className="min-w-0">
                    <span className="block font-medium">{i.rotulo}</span>
                    {i.detalhe && <span className="texto-suave block">{i.detalhe}</span>}
                  </span>
                </label>
              ))}
            </fieldset>
          );
        return (
          <label key={c.nome} className="campo">
            {c.rotulo}
            {t === "area" ? (
              <textarea name={c.nome} required={c.obrigatorio} rows={3} defaultValue={val(c)} className="entrada" />
            ) : t === "selecao" ? (
              <select name={c.nome} required={c.obrigatorio} defaultValue={val(c)} className="entrada">
                {(c.opcoes ?? []).map((o) => (
                  <option key={o.valor} value={o.valor}>
                    {o.rotulo}
                  </option>
                ))}
              </select>
            ) : (
              <input
                name={c.nome}
                required={c.obrigatorio}
                defaultValue={val(c)}
                type={t === "data" ? "date" : t === "numero" ? "number" : "text"}
                inputMode={t === "dinheiro" ? "decimal" : undefined}
                placeholder={t === "dinheiro" ? "0,00" : undefined}
                min={c.min}
                max={c.max}
                className="entrada"
              />
            )}
            {c.ajuda && <span className="text-xs font-normal text-tinta/60">{c.ajuda}</span>}
          </label>
        );
      })}
      <button type="submit" disabled={pendente} className={classeBotao}>
        {botao}
      </button>
    </form>
  );
}
