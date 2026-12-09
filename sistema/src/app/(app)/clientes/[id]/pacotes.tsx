"use client";

import { useActionState } from "react";
import type { Estado } from "../../agenda/actions";

const campo = "min-h-11 w-full rounded border border-tinta/20 bg-white px-3 py-2 outline-none focus:border-dourado";

export function FormPacote({ action, hoje }: { action: (e: Estado, f: FormData) => Promise<Estado>; hoje: string }) {
  const [estado, formAction, pendente] = useActionState(action, {});
  // Após erro reexibe o digitado; após sucesso (sem valores) volta ao padrão. k remonta o form.
  const v = estado.valores;
  const t = (k: string, d = "") => (v ? (v[k]?.[0] ?? "") : d);
  return (
    <form key={estado.k ?? 0} action={formAction} className="mt-4 flex max-w-md flex-col gap-3">
      <h3 className="font-medium">Novo pacote</h3>
      {estado.erro && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {estado.erro}
        </p>
      )}
      {estado.ok && (
        <p role="status" className="rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-800">
          Pacote criado.
        </p>
      )}
      <label className="flex flex-col gap-1 text-sm">
        Sessões
        <input name="sessoes" type="number" min={1} max={100} required defaultValue={t("sessoes")} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Valor (R$)
        <input name="valor" type="text" inputMode="decimal" required placeholder="1.200,00" defaultValue={t("valor")} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Início
        <input name="inicio" type="date" required defaultValue={t("inicio", hoje)} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Validade (opcional)
        <input name="validoAte" type="date" defaultValue={t("validoAte")} className={campo} />
      </label>
      <button type="submit" disabled={pendente} className="min-h-11 rounded bg-dourado px-4 py-2 font-medium text-white hover:bg-dourado-claro disabled:opacity-60">
        Criar pacote
      </button>
    </form>
  );
}
