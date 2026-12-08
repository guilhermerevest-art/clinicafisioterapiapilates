"use client";

import { useActionState } from "react";
import type { Estado } from "./actions";
import { CampoFoto } from "./campo-foto";

const campo = "rounded border border-tinta/20 bg-white px-3 py-2 outline-none focus:border-dourado";

type Inicial = {
  nome: string;
  telefone: string; // já formatado para exibição
  cpf: string | null;
  nascimento: string | null;
  email: string | null;
  endereco: string | null;
  contatoEmergencia: string | null;
  observacoes: string | null;
  anamnesePilates: string | null;
  aceitaWhatsapp: boolean;
};

export function FormCliente({
  action,
  inicial,
  fotoAtual = null,
}: {
  action: (e: Estado, f: FormData) => Promise<Estado>;
  inicial?: Inicial;
  fotoAtual?: string | null; // URL da foto gravada
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  const v = estado.valores; // após erro, reexibe o digitado (o React zera o form depois da ação)
  const t = (k: string, d: string) => (v ? (v[k]?.[0] ?? "") : d);
  const c = (k: string, d: boolean) => (v ? k in v : d);
  return (
    <form key={estado.k ?? 0} action={formAction} className="mt-6 flex max-w-md flex-col gap-4">
      {estado.erro && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {estado.erro}
        </p>
      )}
      <label className="flex flex-col gap-1 text-sm">
        Nome
        <input name="nome" required defaultValue={t("nome", inicial?.nome ?? "")} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Telefone (com DDD)
        <input name="telefone" type="tel" required defaultValue={t("telefone", inicial?.telefone ?? "")} placeholder="(34) 98423-5356" className={campo} />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="aceitaWhatsapp" defaultChecked={c("aceitaWhatsapp", inicial?.aceitaWhatsapp ?? true)} />
        Aceita receber mensagens por WhatsApp
      </label>
      <CampoFoto atual={fotoAtual} />
      <label className="flex flex-col gap-1 text-sm">
        CPF (opcional)
        <input name="cpf" inputMode="numeric" defaultValue={t("cpf", inicial?.cpf ?? "")} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Data de nascimento (opcional)
        <input name="nascimento" type="date" defaultValue={t("nascimento", inicial?.nascimento ?? "")} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        E-mail (opcional)
        <input name="email" type="email" defaultValue={t("email", inicial?.email ?? "")} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Endereço (opcional)
        <input name="endereco" defaultValue={t("endereco", inicial?.endereco ?? "")} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Contato de emergência (opcional)
        <input name="contatoEmergencia" defaultValue={t("contatoEmergencia", inicial?.contatoEmergencia ?? "")} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Anamnese de Pilates (opcional)
        <textarea name="anamnesePilates" rows={3} defaultValue={t("anamnesePilates", inicial?.anamnesePilates ?? "")} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Observações (opcional)
        <textarea name="observacoes" rows={3} defaultValue={t("observacoes", inicial?.observacoes ?? "")} className={campo} />
      </label>
      {!inicial && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="consentimento" required defaultChecked={c("consentimento", false)} className="mt-1" />
          O cliente leu e aceitou o termo de uso de dados (LGPD)
        </label>
      )}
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
        {ativo ? "Inativar" : "Reativar"}
      </button>
    </form>
  );
}
