"use client";

import { useActionState } from "react";
import { ROTULO_DIA } from "@/lib/dias";
import { FORMAS, ROTULO_FORMA } from "@/lib/matriculas";
import type { Estado } from "./actions";

type Acao = (e: Estado, f: FormData) => Promise<Estado>;

const campo = "min-h-11 w-full rounded border border-tinta/20 bg-white px-3 py-2 outline-none focus:border-dourado";
const botao = "min-h-11 rounded bg-dourado px-4 py-2 font-medium text-white hover:bg-dourado-claro disabled:opacity-60";
const botaoSec = "min-h-11 rounded border border-tinta/30 px-4 py-2 text-sm hover:bg-tinta/5 disabled:opacity-60";

function Erro({ erro }: { erro?: string }) {
  if (!erro) return null;
  return (
    <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
      {erro}
    </p>
  );
}

// Após erro, reexibe o digitado (o React zera o form depois da ação); k remonta o form.
function useForm(action: Acao) {
  const [estado, formAction, pendente] = useActionState(action, {});
  const v = estado.valores;
  const t = (k: string, d: string) => (v ? (v[k]?.[0] ?? "") : d);
  return { estado, formAction, pendente, t };
}

export function FormTurma({
  action,
  professoras,
  inicial,
}: {
  action: Acao;
  professoras: { id: string; nome: string }[];
  inicial?: { nome: string; professoraId: string; capacidade: number };
}) {
  const { estado, formAction, pendente, t } = useForm(action);
  return (
    <form key={estado.k ?? 0} action={formAction} className="mt-6 flex max-w-md flex-col gap-4">
      <Erro erro={estado.erro} />
      <label className="flex flex-col gap-1 text-sm">
        Nome da turma
        <input name="nome" required defaultValue={t("nome", inicial?.nome ?? "")} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Professora
        <select name="professoraId" required defaultValue={t("professoraId", inicial?.professoraId ?? "")} className={campo}>
          <option value="" disabled>Escolha…</option>
          {professoras.map((p) => (
            <option key={p.id} value={p.id}>{p.nome}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Capacidade (vagas)
        <input name="capacidade" type="number" inputMode="numeric" min={1} max={50} required defaultValue={t("capacidade", String(inicial?.capacidade ?? ""))} className={campo} />
      </label>
      <button type="submit" disabled={pendente} className={botao}>Salvar</button>
    </form>
  );
}

export function FormHorario({ action }: { action: Acao }) {
  const { estado, formAction, pendente, t } = useForm(action);
  return (
    <form key={estado.k ?? 0} action={formAction} className="mt-4 flex max-w-md flex-col gap-3">
      <Erro erro={estado.erro} />
      <label className="flex flex-col gap-1 text-sm">
        Dia
        <select name="diaSemana" required defaultValue={t("diaSemana", "1")} className={campo}>
          {Object.entries(ROTULO_DIA).map(([n, r]) => (
            <option key={n} value={n}>{r}</option>
          ))}
        </select>
      </label>
      <div className="flex gap-3">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          Início
          <input name="inicio" type="time" required defaultValue={t("inicio", "")} className={campo} />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          Fim
          <input name="fim" type="time" required defaultValue={t("fim", "")} className={campo} />
        </label>
      </div>
      <button type="submit" disabled={pendente} className={botao}>Adicionar horário</button>
    </form>
  );
}

export function FormMatricular({
  action,
  clientes,
  hoje,
}: {
  action: Acao;
  clientes: { id: string; nome: string }[];
  hoje: string;
}) {
  const { estado, formAction, pendente, t } = useForm(action);
  return (
    <form key={estado.k ?? 0} action={formAction} className="mt-4 flex max-w-md flex-col gap-3">
      <Erro erro={estado.erro} />
      <label className="flex flex-col gap-1 text-sm">
        Aluna
        <select name="clienteId" required defaultValue={t("clienteId", "")} className={campo}>
          <option value="" disabled>Escolha…</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>{c.nome}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Forma de pagamento
        <select name="formaPagamento" required defaultValue={t("formaPagamento", "mensalidade")} className={campo}>
          {FORMAS.map((f) => (
            <option key={f} value={f}>{ROTULO_FORMA[f]}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Início
        <input name="inicio" type="date" required defaultValue={t("inicio", hoje)} className={campo} />
      </label>
      <button type="submit" disabled={pendente} className={botao}>Matricular</button>
    </form>
  );
}

export function FormEspera({ action, clientes }: { action: Acao; clientes: { id: string; nome: string }[] }) {
  const { estado, formAction, pendente, t } = useForm(action);
  return (
    <form key={estado.k ?? 0} action={formAction} className="mt-4 flex max-w-md flex-col gap-3">
      <Erro erro={estado.erro} />
      <label className="flex flex-col gap-1 text-sm">
        Aluna
        <select name="clienteId" required defaultValue={t("clienteId", "")} className={campo}>
          <option value="" disabled>Escolha…</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>{c.nome}</option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={pendente} className={botao}>Incluir na fila</button>
    </form>
  );
}

// Matricula a aluna da fila: a forma de pagamento precisa ser escolhida, o início começa em hoje.
export function FormMatricularDaFila({ action, clienteId, hoje }: { action: Acao; clienteId: string; hoje: string }) {
  const { estado, formAction, pendente, t } = useForm(action);
  return (
    <form key={estado.k ?? 0} action={formAction} className="flex flex-col gap-2">
      <Erro erro={estado.erro} />
      <input type="hidden" name="clienteId" value={clienteId} />
      <div className="flex gap-2">
        <select name="formaPagamento" aria-label="Forma de pagamento" defaultValue={t("formaPagamento", "mensalidade")} className={`${campo} min-w-0 flex-1`}>
          {FORMAS.map((f) => (
            <option key={f} value={f}>{ROTULO_FORMA[f]}</option>
          ))}
        </select>
        <input name="inicio" type="date" aria-label="Início" required defaultValue={t("inicio", hoje)} className={`${campo} min-w-0 flex-1`} />
      </div>
      <button type="submit" disabled={pendente} className={botaoSec}>Matricular</button>
    </form>
  );
}

export function FormaSelect({ action, forma }: { action: Acao; forma: string }) {
  const { estado, formAction } = useForm(action);
  return (
    <form action={formAction} className="flex flex-col gap-1">
      <Erro erro={estado.erro} />
      <select
        name="formaPagamento"
        aria-label="Forma de pagamento"
        defaultValue={forma}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className={campo}
      >
        {FORMAS.map((f) => (
          <option key={f} value={f}>{ROTULO_FORMA[f]}</option>
        ))}
      </select>
    </form>
  );
}

export function FormEncerrar({ action, hoje }: { action: Acao; hoje: string }) {
  const { estado, formAction, pendente, t } = useForm(action);
  return (
    <form key={estado.k ?? 0} action={formAction} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <label className="flex flex-col gap-1 text-sm">
        Encerrar em
        <input name="fim" type="date" required defaultValue={t("fim", hoje)} className={campo} />
      </label>
      <button type="submit" disabled={pendente} className={botaoSec}>Encerrar</button>
      <Erro erro={estado.erro} />
    </form>
  );
}

// Botão de ação única (remover horário, ativar/desativar turma).
export function BotaoAcao({ action, rotulo }: { action: (e: Estado) => Promise<Estado>; rotulo: string }) {
  const [estado, formAction, pendente] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <Erro erro={estado.erro} />
      <button type="submit" disabled={pendente} className={botaoSec}>{rotulo}</button>
    </form>
  );
}

export function FormEncaixe({ action, creditos }: { action: Acao; creditos: { id: string; rotulo: string }[] }) {
  const { estado, formAction, pendente, t } = useForm(action);
  return (
    <form key={estado.k ?? 0} action={formAction} className="mt-4 flex max-w-md flex-col gap-3">
      <Erro erro={estado.erro} />
      <label className="flex flex-col gap-1 text-sm">
        Aluna com reposição
        <select name="reposicaoId" required defaultValue={t("reposicaoId", "")} className={campo}>
          <option value="" disabled>Escolha…</option>
          {creditos.map((c) => (
            <option key={c.id} value={c.id}>{c.rotulo}</option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={pendente} className={botao}>Encaixar</button>
    </form>
  );
}

export function FormValidade({ action, dias }: { action: Acao; dias: number }) {
  const { estado, formAction, pendente, t } = useForm(action);
  return (
    <form key={estado.k ?? 0} action={formAction} className="mt-4 flex max-w-md flex-col gap-3">
      <Erro erro={estado.erro} />
      <label className="flex flex-col gap-1 text-sm">
        Validade do crédito (dias após a falta)
        <input name="dias" type="number" inputMode="numeric" min={1} max={365} required defaultValue={t("dias", String(dias))} className={campo} />
      </label>
      <button type="submit" disabled={pendente} className={botao}>Salvar</button>
    </form>
  );
}

export function FormDiaSemAula({
  action,
  turmas,
  ano,
}: {
  action: Acao;
  turmas: { id: string; nome: string }[];
  ano: number;
}) {
  const { estado, formAction, pendente, t } = useForm(action);
  return (
    <form key={estado.k ?? 0} action={formAction} className="mt-4 flex max-w-md flex-col gap-3">
      <Erro erro={estado.erro} />
      <label className="flex flex-col gap-1 text-sm">
        Data
        <input name="data" type="date" required min={`${ano}-01-01`} max={`${ano}-12-31`} defaultValue={t("data", "")} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Turma
        <select name="turmaId" defaultValue={t("turmaId", "")} className={campo}>
          <option value="">Clínica toda</option>
          {turmas.map((x) => (
            <option key={x.id} value={x.id}>{x.nome}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Motivo
        <input name="motivo" required maxLength={100} defaultValue={t("motivo", "")} className={campo} />
      </label>
      <button type="submit" disabled={pendente} className={botao}>Bloquear dia</button>
    </form>
  );
}
