"use client";

import { useActionState } from "react";
import type { Estado } from "./actions";

type Opcao = { id: string; nome: string };
type Inicial = { clienteId: string; profissionalId: string; data: string; inicio: string; duracaoMin: number };

const campo = "entrada";
const botao = "btn-primario";

// profissionais só vem para quem tem agenda:todas; as demais agendam na própria agenda (sem campo).
export function FormNovoAtendimento({
  action,
  clientes,
  profissionais,
  duracoes,
  tipos,
  dias,
  inicial,
}: {
  action: (e: Estado, f: FormData) => Promise<Estado>;
  clientes: Opcao[];
  profissionais?: Opcao[];
  duracoes: number[];
  tipos: Record<string, string>; // vem do servidor: atendimentos.ts não pode entrar no bundle do cliente
  dias: Record<number, string>;
  inicial: Inicial;
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  // Após erro, reexibe o digitado (o React zera o form depois da ação); k remonta o form.
  const v = estado.valores;
  const t = (k: string, d: string) => (v ? (v[k]?.[0] ?? "") : d);
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario mt-6">
      {estado.erro && (
        <p role="alert" className="aviso-erro">
          {estado.erro}
        </p>
      )}
      <label className="campo">
        Cliente
        <select name="clienteId" required defaultValue={t("clienteId", inicial.clienteId)} className={campo}>
          <option value="" disabled>Escolha…</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>{c.nome}</option>
          ))}
        </select>
      </label>
      {profissionais && (
        <label className="campo">
          Profissional
          <select name="profissionalId" required defaultValue={t("profissionalId", inicial.profissionalId)} className={campo}>
            <option value="" disabled>Escolha…</option>
            {profissionais.map((p) => (
              <option key={p.id} value={p.id}>{p.nome}</option>
            ))}
          </select>
        </label>
      )}
      <label className="campo">
        Data
        <input name="data" type="date" required defaultValue={t("data", inicial.data)} className={campo} />
      </label>
      <div className="flex gap-3">
        <label className="campo min-w-0 flex-1">
          Início
          <input name="inicio" type="time" required defaultValue={t("inicio", inicial.inicio)} className={campo} />
        </label>
        <label className="campo min-w-0 flex-1">
          Duração
          <select name="duracaoMin" required defaultValue={t("duracaoMin", String(inicial.duracaoMin))} className={campo}>
            {duracoes.map((d) => (
              <option key={d} value={d}>{d} min</option>
            ))}
          </select>
        </label>
      </div>
      <label className="campo">
        Tipo
        <select name="tipo" required defaultValue={t("tipo", "sessao")} className={campo}>
          {Object.entries(tipos).map(([k, r]) => (
            <option key={k} value={k}>{r}</option>
          ))}
        </select>
      </label>
      <label className="campo">
        Observação (opcional)
        <textarea name="observacao" rows={3} defaultValue={t("observacao", "")} className={campo} />
      </label>
      <details open={!!v?.dias?.length} className="rounded-lg border border-tinta/10 p-3">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Repetir toda semana (várias sessões)</summary>
        <fieldset className="mt-2">
          <legend className="text-sm text-tinta/80">Dias da semana (deixe sem marcar para um atendimento só)</legend>
          <div className="mt-1 flex flex-wrap gap-x-4">
            {Object.entries(dias).map(([n, r]) => (
              <label key={n} className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" name="dias" value={n} defaultChecked={v ? (v.dias ?? []).includes(n) : false} className="caixa" />
                {r}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="campo mt-2">
          Total de sessões
          <input name="sessoes" type="number" min={2} max={40} inputMode="numeric" defaultValue={t("sessoes", "10")} className={campo} />
        </label>
        <p className="texto-suave mt-2 text-sm">Começa na data acima. Dia com conflito na agenda ou feriado é pulado, e a série segue até completar o total.</p>
      </details>
      {estado.googleOcupado && (
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" name="ignorarGoogle" className="caixa" />
          Agendar mesmo assim
        </label>
      )}
      <button type="submit" disabled={pendente} className={botao}>Agendar</button>
    </form>
  );
}
