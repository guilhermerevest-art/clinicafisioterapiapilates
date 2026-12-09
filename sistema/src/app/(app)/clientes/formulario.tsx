"use client";

import { useActionState } from "react";
import type { Estado } from "./actions";
import { CampoFoto } from "./campo-foto";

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
  gympassId: string | null;
};

export function FormCliente({
  action,
  inicial,
  fotoAtual = null,
  criando = !inicial,
}: {
  action: (e: Estado, f: FormData) => Promise<Estado>;
  inicial?: Inicial;
  fotoAtual?: string | null; // URL da foto gravada
  criando?: boolean; // cadastro novo (pede o aceite do termo), mesmo vindo com dados preenchidos
}) {
  const [estado, formAction, pendente] = useActionState(action, {});
  const v = estado.valores; // após erro, reexibe o digitado (o React zera o form depois da ação)
  const t = (k: string, d: string) => (v ? (v[k]?.[0] ?? "") : d);
  const c = (k: string, d: boolean) => (v ? k in v : d);
  return (
    <form key={estado.k ?? 0} action={formAction} className="formulario">
      {estado.erro && (
        <p role="alert" className="aviso-erro">
          {estado.erro}
        </p>
      )}
      <label className="campo">
        Nome
        <input name="nome" required defaultValue={t("nome", inicial?.nome ?? "")} className="entrada" />
      </label>
      <label className="campo">
        Telefone (com DDD)
        <input name="telefone" type="tel" required defaultValue={t("telefone", inicial?.telefone ?? "")} placeholder="(34) 98423-5356" className="entrada" />
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" name="aceitaWhatsapp" defaultChecked={c("aceitaWhatsapp", inicial?.aceitaWhatsapp ?? true)} className="caixa" />
        Aceita receber mensagens por WhatsApp
      </label>
      <CampoFoto atual={fotoAtual} />
      <label className="campo">
        CPF (opcional)
        <input name="cpf" inputMode="numeric" defaultValue={t("cpf", inicial?.cpf ?? "")} className="entrada" />
      </label>
      <label className="campo">
        Gympass ID (opcional)
        <input name="gympassId" autoComplete="off" defaultValue={t("gympassId", inicial?.gympassId ?? "")} className="entrada" />
        <span className="texto-suave text-xs">Para alunas do Wellhub: o código aparece no app dela. Alunas do TotalPass são reconhecidas pelo CPF.</span>
      </label>
      <label className="campo">
        Data de nascimento (opcional)
        <input name="nascimento" type="date" defaultValue={t("nascimento", inicial?.nascimento ?? "")} className="entrada" />
      </label>
      <label className="campo">
        E-mail (opcional)
        <input name="email" type="email" defaultValue={t("email", inicial?.email ?? "")} className="entrada" />
      </label>
      <label className="campo">
        Endereço (opcional)
        <input name="endereco" defaultValue={t("endereco", inicial?.endereco ?? "")} className="entrada" />
      </label>
      <label className="campo">
        Contato de emergência (opcional)
        <input name="contatoEmergencia" defaultValue={t("contatoEmergencia", inicial?.contatoEmergencia ?? "")} className="entrada" />
      </label>
      <label className="campo">
        Anamnese de Pilates (opcional)
        <textarea name="anamnesePilates" rows={3} defaultValue={t("anamnesePilates", inicial?.anamnesePilates ?? "")} className="entrada" />
      </label>
      <label className="campo">
        Observações (opcional)
        <textarea name="observacoes" rows={3} defaultValue={t("observacoes", inicial?.observacoes ?? "")} className="entrada" />
      </label>
      {criando && (
        <label className="flex min-h-11 items-start gap-2 text-sm">
          <input type="checkbox" name="consentimento" required defaultChecked={c("consentimento", false)} className="caixa mt-0.5 shrink-0" />
          O cliente leu e aceitou o termo de uso de dados (LGPD)
        </label>
      )}
      <button
        type="submit"
        disabled={pendente}
        className="btn-primario"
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
    <form action={formAction} className="mt-6">
      {estado.erro && (
        <p role="alert" className="aviso-erro mb-2">
          {estado.erro}
        </p>
      )}
      <button type="submit" disabled={pendente} className={ativo ? "btn-perigo" : "btn-secundario"}>
        {ativo ? "Inativar" : "Reativar"}
      </button>
    </form>
  );
}
