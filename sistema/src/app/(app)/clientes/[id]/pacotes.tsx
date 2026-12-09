"use client";

import { useActionState } from "react";
import type { Estado } from "../../agenda/actions";

export function FormPacote({ action, hoje }: { action: (e: Estado, f: FormData) => Promise<Estado>; hoje: string }) {
  const [estado, formAction, pendente] = useActionState(action, {});
  // Após erro reexibe o digitado; após sucesso (sem valores) volta ao padrão. k remonta o form.
  const v = estado.valores;
  const t = (k: string, d = "") => (v ? (v[k]?.[0] ?? "") : d);
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario mt-4">
      <h3 className="font-medium text-tinta">Novo pacote</h3>
      {estado.erro && (
        <p role="alert" className="aviso-erro">
          {estado.erro}
        </p>
      )}
      {estado.ok && (
        <p role="status" className="aviso-ok">
          Pacote criado.
        </p>
      )}
      <label className="campo">
        Sessões
        <input name="sessoes" type="number" min={1} max={100} required defaultValue={t("sessoes")} className="entrada" />
      </label>
      <label className="campo">
        Valor (R$)
        <input name="valor" type="text" inputMode="decimal" required placeholder="1.200,00" defaultValue={t("valor")} className="entrada" />
      </label>
      <label className="campo">
        Início
        <input name="inicio" type="date" required defaultValue={t("inicio", hoje)} className="entrada" />
      </label>
      <label className="campo">
        Validade (opcional)
        <input name="validoAte" type="date" defaultValue={t("validoAte")} className="entrada" />
      </label>
      <label className="campo">
        Cobrança
        <select name="parcelas" defaultValue={t("parcelas", "1")} className="entrada">
          <option value="">Não gerar cobrança</option>
          <option value="1">À vista</option>
          {[2, 3, 4, 5, 6, 10, 12].map((n) => (
            <option key={n} value={n}>{n} parcelas mensais</option>
          ))}
        </select>
      </label>
      <label className="campo">
        1º vencimento
        <input name="primeiroVencimento" type="date" defaultValue={t("primeiroVencimento", hoje)} className="entrada" />
      </label>
      <button type="submit" disabled={pendente} className="btn-primario">
        Criar pacote
      </button>
    </form>
  );
}
