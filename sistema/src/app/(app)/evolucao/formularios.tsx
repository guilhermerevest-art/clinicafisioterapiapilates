"use client";

import { useActionState } from "react";
import { ROTULO_TIPO_AVALIACAO, SECOES_EXAME, TIPOS_AVALIACAO, type CampoExame } from "@/lib/avaliacao-campos";
import type { Estado } from "../financeiro/form";

type Acao = (e: Estado, f: FormData) => Promise<Estado>;

/** Só o necessário do teste para desenhar o campo (o tipo da lib não entra no bundle). */
export type CampoTeste = { id: string; nome: string; unidade: string | null; tipo: string; temLado: boolean };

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

const campo = (id: string, lado: string | null) => `m:${id}:${lado ?? "-"}`;

export function FormAvaliacao({
  action,
  testes,
  hoje,
  niveis,
  tipoPadrao = "pilates",
}: {
  action: Acao;
  testes: CampoTeste[];
  hoje: string;
  niveis: { valor: string; rotulo: string }[];
  tipoPadrao?: string;
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  const v = estado.valores;
  const t = (k: string, d = "") => (v ? (v[k]?.[0] ?? "") : d);
  const entrada = (teste: CampoTeste, lado: string | null, rotulo: string) => (
    <label key={campo(teste.id, lado)} className="campo min-w-0 flex-1">
      {rotulo}
      <input
        name={campo(teste.id, lado)}
        type="text"
        inputMode={teste.tipo === "numero" ? "decimal" : "text"}
        maxLength={teste.tipo === "numero" ? 12 : 500}
        defaultValue={t(campo(teste.id, lado))}
        className="entrada"
      />
    </label>
  );
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario max-w-2xl">
      <Aviso estado={estado} />
      <label className="campo">
        Data da avaliação
        <input name="data" type="date" required max={hoje} defaultValue={t("data", hoje)} className="entrada" />
      </label>
      <label className="campo">
        Tipo de avaliação
        <select name="tipo" defaultValue={t("tipo", tipoPadrao)} className="entrada">
          {TIPOS_AVALIACAO.map((x) => (
            <option key={x} value={x}>
              {ROTULO_TIPO_AVALIACAO[x]}
            </option>
          ))}
        </select>
      </label>
      <label className="campo">
        Nível (opcional)
        <select name="nivel" defaultValue={t("nivel")} className="entrada">
          <option value="">—</option>
          {niveis.map((n) => (
            <option key={n.valor} value={n.valor}>
              {n.rotulo}
            </option>
          ))}
        </select>
      </label>
      <label className="campo">
        Objetivos combinados com o aluno (opcional)
        <textarea name="objetivos" rows={3} defaultValue={t("objetivos")} className="entrada" />
      </label>
      <p className="texto-suave">Preencha só o que avaliou. Toque numa seção para abrir.</p>
      {SECOES_EXAME.map((sec, i) => (
        <details key={sec.titulo} open={i === 0 || sec.campos.some((c) => t(`e:${c.chave}`))} className="rounded-lg border border-tinta/10 px-3 py-2">
          <summary className="cursor-pointer py-1 font-medium">{sec.titulo}</summary>
          <div className="mt-2 flex flex-col gap-3 pb-2">
            {sec.campos.map((c) => (
              <CampoDoExame key={c.chave} c={c} valor={t(`e:${c.chave}`)} />
            ))}
          </div>
        </details>
      ))}
      <fieldset className="flex flex-col gap-4">
        <legend className="subtitulo mb-2">Testes</legend>
        <p className="texto-suave -mt-2">Deixe em branco o que não foi medido. Use vírgula para decimais.</p>
        {testes.map((te) => {
          const nome = te.unidade ? `${te.nome} (${te.unidade})` : te.nome;
          return te.temLado ? (
            <div key={te.id} className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-tinta/80">{nome}</span>
              <div className="flex gap-3">
                {entrada(te, "direito", "Direito")}
                {entrada(te, "esquerdo", "Esquerdo")}
              </div>
            </div>
          ) : (
            entrada(te, null, nome)
          );
        })}
      </fieldset>
      <label className="campo">
        Observações (opcional)
        <textarea name="observacoes" rows={4} defaultValue={t("observacoes")} className="entrada" />
      </label>
      <p className="texto-suave">Depois de assinada, a avaliação não pode ser editada. Correções viram adendo.</p>
      <button type="submit" disabled={pendente} className="btn-primario">
        Assinar e salvar
      </button>
    </form>
  );
}

function CampoDoExame({ c, valor }: { c: CampoExame; valor: string }) {
  const nome = `e:${c.chave}`;
  if (c.tipo === "numero")
    return (
      <label className="campo">
        {c.rotulo}
        {c.unidade ? ` (${c.unidade})` : ""}
        <input name={nome} type="text" inputMode="decimal" maxLength={8} defaultValue={valor} className="entrada" />
      </label>
    );
  return (
    <label className="campo">
      {c.rotulo}
      {c.tipo === "texto" ? (
        <textarea name={nome} rows={2} maxLength={5000} defaultValue={valor} className="entrada" />
      ) : (
        <input name={nome} maxLength={300} defaultValue={valor} className="entrada" />
      )}
      {c.ajuda && <span className="texto-suave text-xs">{c.ajuda}</span>}
    </label>
  );
}

export function FormAdendoAvaliacao({ action }: { action: Acao }) {
  const [estado, formAction, pendente] = useActionState(action, {});
  return (
    <details className="mt-3 print:hidden">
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

export function FormPrazo({ action, meses, padrao, rotulo }: { action: Acao; meses: number | null; padrao?: number; rotulo: string }) {
  const [estado, formAction, pendente] = useActionState(action, {});
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario">
      <Aviso estado={estado} ok="Prazo salvo." />
      <label className="campo">
        {rotulo}
        <input
          name="meses"
          type="number"
          inputMode="numeric"
          min={1}
          max={24}
          required={padrao === undefined}
          placeholder={padrao !== undefined ? `Padrão da clínica: ${padrao}` : undefined}
          defaultValue={estado.valores?.meses?.[0] ?? (meses === null ? "" : String(meses))}
          className="entrada"
        />
      </label>
      <button type="submit" disabled={pendente} className="btn-secundario">
        Salvar prazo
      </button>
    </form>
  );
}

export function FormTeste({
  action,
  inicial,
}: {
  action: Acao;
  inicial?: { nome: string; unidade: string | null; tipo: string; temLado: boolean; ordem: number; ativo: boolean };
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  const v = estado.valores;
  const t = (k: string, d: string) => (v ? (v[k]?.[0] ?? "") : d);
  const marcado = (k: string, d: boolean) => (v ? v[k]?.[0] === "on" : d);
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario">
      <Aviso estado={estado} ok={inicial ? "Teste salvo." : "Teste criado."} />
      <label className="campo">
        Nome
        <input name="nome" required maxLength={80} defaultValue={t("nome", inicial?.nome ?? "")} className="entrada" />
      </label>
      <div className="flex gap-3">
        <label className="campo min-w-0 flex-1">
          Unidade (opcional)
          <input name="unidade" maxLength={20} placeholder="cm, s, graus…" defaultValue={t("unidade", inicial?.unidade ?? "")} className="entrada" />
        </label>
        <label className="campo w-24">
          Ordem
          <input name="ordem" type="number" inputMode="numeric" min={0} max={999} defaultValue={t("ordem", String(inicial?.ordem ?? 0))} className="entrada" />
        </label>
      </div>
      {!inicial && (
        <label className="campo">
          Tipo de resultado
          <select name="tipo" defaultValue={t("tipo", "numero")} className="entrada">
            <option value="numero">Número (entra no gráfico)</option>
            <option value="texto">Texto livre</option>
          </select>
        </label>
      )}
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" name="temLado" defaultChecked={marcado("temLado", inicial?.temLado ?? false)} className="caixa" />
        Medir lado direito e esquerdo
      </label>
      {inicial && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" name="ativo" defaultChecked={marcado("ativo", inicial.ativo)} className="caixa" />
          Ativo (aparece nas novas avaliações)
        </label>
      )}
      <button type="submit" disabled={pendente} className={inicial ? "btn-secundario" : "btn-primario"}>
        {inicial ? "Salvar" : "Adicionar teste"}
      </button>
    </form>
  );
}
