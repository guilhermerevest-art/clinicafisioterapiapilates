"use client";

import { useActionState } from "react";
import type { Estado } from "./actions";

type Opcao = { id: string; nome: string };
type Inicial = { clienteId: string; profissionalId: string; data: string; inicio: string; duracaoMin: number };

const campo = "min-h-11 w-full rounded border border-tinta/20 bg-white px-3 py-2 outline-none focus:border-dourado";
const botao = "min-h-11 rounded bg-dourado px-4 py-2 font-medium text-white hover:bg-dourado-claro disabled:opacity-60";

// profissionais só vem para quem tem agenda:todas; as demais agendam na própria agenda (sem campo).
export function FormNovoAtendimento({
  action,
  clientes,
  profissionais,
  duracoes,
  tipos,
  inicial,
}: {
  action: (e: Estado, f: FormData) => Promise<Estado>;
  clientes: Opcao[];
  profissionais?: Opcao[];
  duracoes: number[];
  tipos: Record<string, string>; // vem do servidor: atendimentos.ts não pode entrar no bundle do cliente
  inicial: Inicial;
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  // Após erro, reexibe o digitado (o React zera o form depois da ação); k remonta o form.
  const v = estado.valores;
  const t = (k: string, d: string) => (v ? (v[k]?.[0] ?? "") : d);
  return (
    <form key={estado.k ?? 0} action={formAction} className="mt-6 flex max-w-md flex-col gap-4">
      {estado.erro && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {estado.erro}
        </p>
      )}
      <label className="flex flex-col gap-1 text-sm">
        Cliente
        <select name="clienteId" required defaultValue={t("clienteId", inicial.clienteId)} className={campo}>
          <option value="" disabled>Escolha…</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>{c.nome}</option>
          ))}
        </select>
      </label>
      {profissionais && (
        <label className="flex flex-col gap-1 text-sm">
          Profissional
          <select name="profissionalId" required defaultValue={t("profissionalId", inicial.profissionalId)} className={campo}>
            <option value="" disabled>Escolha…</option>
            {profissionais.map((p) => (
              <option key={p.id} value={p.id}>{p.nome}</option>
            ))}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1 text-sm">
        Data
        <input name="data" type="date" required defaultValue={t("data", inicial.data)} className={campo} />
      </label>
      <div className="flex gap-3">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          Início
          <input name="inicio" type="time" required defaultValue={t("inicio", inicial.inicio)} className={campo} />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          Duração
          <select name="duracaoMin" required defaultValue={t("duracaoMin", String(inicial.duracaoMin))} className={campo}>
            {duracoes.map((d) => (
              <option key={d} value={d}>{d} min</option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        Tipo
        <select name="tipo" required defaultValue={t("tipo", "sessao")} className={campo}>
          {Object.entries(tipos).map(([k, r]) => (
            <option key={k} value={k}>{r}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Observação (opcional)
        <textarea name="observacao" rows={3} defaultValue={t("observacao", "")} className={campo} />
      </label>
      <button type="submit" disabled={pendente} className={botao}>Agendar</button>
    </form>
  );
}
