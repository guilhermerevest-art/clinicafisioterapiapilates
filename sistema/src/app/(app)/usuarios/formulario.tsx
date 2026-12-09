"use client";

import { useActionState } from "react";
import type { Estado } from "./actions";

const PAPEIS = [
  ["admin", "Administradora"],
  ["fisioterapeuta", "Fisioterapeuta"],
  ["professora", "Professora de Pilates"],
  ["recepcao", "Tablet da recepção (só check-in)"],
] as const;

const campo = "entrada";

export function FormUsuario({
  action,
  inicial,
}: {
  action: (e: Estado, f: FormData) => Promise<Estado>;
  inicial?: { nome: string; email: string; crefito: string | null; papeis: string[] };
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  const v = estado.valores; // após erro, reexibe o digitado (nunca a senha)
  const t = (k: string, d: string) => (v ? (v[k]?.[0] ?? "") : d);
  const p = (k: string, d: boolean) => (v ? (v.papeis ?? []).includes(k) : d);
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario mt-6">
      {estado.erro && (
        <p role="alert" className="aviso-erro">
          {estado.erro}
        </p>
      )}
      <label className="campo">
        Nome
        <input name="nome" required defaultValue={t("nome", inicial?.nome ?? "")} className={campo} />
      </label>
      <label className="campo">
        E-mail
        <input name="email" type="email" required defaultValue={t("email", inicial?.email ?? "")} className={campo} />
      </label>
      <label className="campo">
        {inicial ? "Nova senha (deixe em branco para manter)" : "Senha (mínimo 8 caracteres)"}
        <input name="senha" type="password" required={!inicial} minLength={8} autoComplete="new-password" className={campo} />
      </label>
      <label className="campo">
        CREFITO (obrigatório para fisioterapeuta)
        <input name="crefito" defaultValue={t("crefito", inicial?.crefito ?? "")} className={campo} />
      </label>
      <fieldset className="flex flex-col gap-1 text-sm">
        <legend className="mb-1 font-medium text-tinta/80">Papéis</legend>
        {PAPEIS.map(([valor, rotulo]) => (
          <label key={valor} className="flex min-h-11 items-center gap-2">
            <input type="checkbox" name="papeis" value={valor} defaultChecked={p(valor, inicial?.papeis.includes(valor) ?? false)} className="caixa" />
            {rotulo}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={pendente} className="btn-primario">
        Salvar
      </button>
    </form>
  );
}

export function BotaoAtivo({
  action,
  ativo,
}: {
  action: (e: Estado) => Promise<Estado>;
  ativo: boolean;
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  return (
    <form action={formAction} className="mt-8">
      {estado.erro && (
        <p role="alert" className="aviso-erro mb-2">
          {estado.erro}
        </p>
      )}
      <button type="submit" disabled={pendente} className={ativo ? "btn-perigo" : "btn-secundario"}>
        {ativo ? "Desativar usuário" : "Reativar usuário"}
      </button>
    </form>
  );
}
