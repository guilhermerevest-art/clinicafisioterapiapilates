"use client";

import { useActionState } from "react";
import { ROTULO_DIA } from "@/lib/dias";
import { FORMAS, ROTULO_FORMA } from "@/lib/matriculas";
import type { Estado } from "./actions";

type Acao = (e: Estado, f: FormData) => Promise<Estado>;

const campo = "entrada";
const botao = "btn-primario";
const botaoSec = "btn-secundario";

function Erro({ erro }: { erro?: string }) {
  if (!erro) return null;
  return (
    <p role="alert" className="aviso-erro">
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
  comHorario,
}: {
  action: Acao;
  professoras: { id: string; nome: string }[];
  inicial?: { nome: string; professoraId: string; capacidade: number };
  /** Turma nova: pede o primeiro dia e hora (obrigatório). */
  comHorario?: boolean;
}) {
  const { estado, formAction, pendente, t } = useForm(action);
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario">
      <Erro erro={estado.erro} />
      <label className="campo">
        Nome da turma
        <input name="nome" required defaultValue={t("nome", inicial?.nome ?? "")} className={campo} />
      </label>
      <label className="campo">
        Professora
        <select name="professoraId" required defaultValue={t("professoraId", inicial?.professoraId ?? "")} className={campo}>
          <option value="" disabled>Escolha…</option>
          {professoras.map((p) => (
            <option key={p.id} value={p.id}>{p.nome}</option>
          ))}
        </select>
      </label>
      <label className="campo">
        Capacidade (vagas)
        <input name="capacidade" type="number" inputMode="numeric" min={1} max={50} required defaultValue={t("capacidade", String(inicial?.capacidade ?? ""))} className={campo} />
      </label>
      {comHorario && (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 font-medium">Primeiro horário</legend>
          <p className="texto-suave">Toda turma precisa de pelo menos um dia e hora. Depois de salvar dá para adicionar outros.</p>
          <CamposHorario t={t} />
        </fieldset>
      )}
      <button type="submit" disabled={pendente} className={botao}>Salvar</button>
    </form>
  );
}

function CamposHorario({ t }: { t: (k: string, d: string) => string }) {
  return (
    <>
      <label className="campo">
        Dia
        <select name="diaSemana" required defaultValue={t("diaSemana", "1")} className={campo}>
          {Object.entries(ROTULO_DIA).map(([n, r]) => (
            <option key={n} value={n}>{r}</option>
          ))}
        </select>
      </label>
      <div className="flex gap-3">
        <label className="campo min-w-0 flex-1">
          Início
          <input name="inicio" type="time" required defaultValue={t("inicio", "")} className={campo} />
        </label>
        <label className="campo min-w-0 flex-1">
          Fim
          <input name="fim" type="time" required defaultValue={t("fim", "")} className={campo} />
        </label>
      </div>
    </>
  );
}

export function FormHorario({ action }: { action: Acao }) {
  const { estado, formAction, pendente, t } = useForm(action);
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario mt-4">
      <Erro erro={estado.erro} />
      <CamposHorario t={t} />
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
    <form key={estado.k ?? 0} action={formAction} className="formulario mt-4">
      <Erro erro={estado.erro} />
      <label className="campo">
        Aluna
        <select name="clienteId" required defaultValue={t("clienteId", "")} className={campo}>
          <option value="" disabled>Escolha…</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>{c.nome}</option>
          ))}
        </select>
      </label>
      <label className="campo">
        Forma de pagamento
        <select name="formaPagamento" required defaultValue={t("formaPagamento", "mensalidade")} className={campo}>
          {FORMAS.map((f) => (
            <option key={f} value={f}>{ROTULO_FORMA[f]}</option>
          ))}
        </select>
      </label>
      <label className="campo">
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
    <form key={estado.k ?? 0} action={formAction} className="formulario mt-4">
      <Erro erro={estado.erro} />
      <label className="campo">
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

// "fim" é o último dia em que a aluna ainda está na turma: some da lista no dia seguinte.
export function FormEncerrar({ action, padrao, minimo }: { action: Acao; padrao: string; minimo: string }) {
  const { estado, formAction, pendente, t } = useForm(action);
  return (
    <form key={estado.k ?? 0} action={formAction} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <label className="campo">
        Último dia na turma
        <input name="fim" type="date" required min={minimo} defaultValue={t("fim", padrao)} className={campo} />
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
    <form key={estado.k ?? 0} action={formAction} className="formulario mt-4">
      <Erro erro={estado.erro} />
      <label className="campo">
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
    <form key={estado.k ?? 0} action={formAction} className="formulario mt-4">
      <Erro erro={estado.erro} />
      <label className="campo">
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
    <form key={estado.k ?? 0} action={formAction} className="formulario mt-4">
      <Erro erro={estado.erro} />
      <label className="campo">
        Data
        <input name="data" type="date" required min={`${ano}-01-01`} max={`${ano}-12-31`} defaultValue={t("data", "")} className={campo} />
      </label>
      <label className="campo">
        Turma
        <select name="turmaId" defaultValue={t("turmaId", "")} className={campo}>
          <option value="">Clínica toda</option>
          {turmas.map((x) => (
            <option key={x.id} value={x.id}>{x.nome}</option>
          ))}
        </select>
      </label>
      <label className="campo">
        Motivo
        <input name="motivo" required maxLength={100} defaultValue={t("motivo", "")} className={campo} />
      </label>
      <button type="submit" disabled={pendente} className={botao}>Bloquear dia</button>
    </form>
  );
}
