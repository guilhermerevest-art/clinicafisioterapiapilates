"use client";

import { useActionState } from "react";
import type { Estado } from "./actions";

const PAPEIS = [
  ["admin", "Administradora"],
  ["fisioterapeuta", "Fisioterapeuta"],
  ["professora", "Professora de Pilates"],
] as const;

const campo = "rounded border border-tinta/20 bg-white px-3 py-2 outline-none focus:border-dourado";

export function FormUsuario({
  action,
  inicial,
}: {
  action: (e: Estado, f: FormData) => Promise<Estado>;
  inicial?: { nome: string; email: string; crefito: string | null; papeis: string[] };
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  return (
    <form action={formAction} className="mt-6 flex max-w-md flex-col gap-4">
      {estado.erro && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {estado.erro}
        </p>
      )}
      <label className="flex flex-col gap-1 text-sm">
        Nome
        <input name="nome" required defaultValue={inicial?.nome} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        E-mail
        <input name="email" type="email" required defaultValue={inicial?.email} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {inicial ? "Nova senha (deixe em branco para manter)" : "Senha (mínimo 8 caracteres)"}
        <input name="senha" type="password" required={!inicial} minLength={8} autoComplete="new-password" className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        CREFITO (opcional)
        <input name="crefito" defaultValue={inicial?.crefito ?? ""} className={campo} />
      </label>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1">Papéis</legend>
        {PAPEIS.map(([valor, rotulo]) => (
          <label key={valor} className="flex items-center gap-2">
            <input type="checkbox" name="papeis" value={valor} defaultChecked={inicial?.papeis.includes(valor)} />
            {rotulo}
          </label>
        ))}
      </fieldset>
      <button
        type="submit"
        disabled={pendente}
        className="rounded bg-dourado px-4 py-2 font-medium text-white hover:bg-dourado-claro disabled:opacity-60"
      >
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
        <p role="alert" className="mb-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {estado.erro}
        </p>
      )}
      <button type="submit" disabled={pendente} className="rounded border border-tinta/30 px-4 py-2 text-sm hover:bg-tinta/5">
        {ativo ? "Desativar usuário" : "Reativar usuário"}
      </button>
    </form>
  );
}
