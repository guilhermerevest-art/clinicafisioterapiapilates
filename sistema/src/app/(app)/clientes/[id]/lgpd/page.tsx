import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarCliente, TERMO_VERSAO } from "@/lib/clientes";
import { historicoConsentimentos, motivosParaGuardar, ROTULO_CONSENTIMENTO } from "@/lib/lgpd";
import { FormFinanceiro } from "../../../financeiro/form";
import { anonimizarAction, renovarTermoAction } from "./actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const quando = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermissao("usuarios:gerenciar");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  const [hist, guardar] = await Promise.all([historicoConsentimentos(db, id), motivosParaGuardar(db, id)]);
  const termoAntigo = c.consentimentoVersao !== TERMO_VERSAO;
  return (
    <>
      <Link href={`/clientes/${id}`} className="link text-sm">‹ {c.nome}</Link>
      <h1 className="titulo">Dados e LGPD</h1>
      <p className="texto-suave mt-1">{c.nome}</p>

      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Consentimentos</h2>
        <p className="texto-suave">
          Termo aceito: versão {c.consentimentoVersao}, em {quando(c.consentimentoEm)}
          {termoAntigo ? ` (a versão atual é ${TERMO_VERSAO})` : " (versão atual)"}.
        </p>
        {termoAntigo && !c.anonimizadoEm && (
          <div className="mt-3">
            <FormFinanceiro action={renovarTermoAction.bind(null, id)} campos={[]} botao="O cliente aceitou o termo atual" ok="Aceite registrado." classeBotao="btn-secundario" className="flex flex-col gap-2" />
          </div>
        )}
        <ul className="mt-3 flex flex-col text-sm">
          {hist.map((h) => (
            <li key={h.id} className="flex flex-wrap justify-between gap-x-3 border-b border-tinta/5 py-2 last:border-0">
              <span>
                {ROTULO_CONSENTIMENTO[h.tipo]}: <strong>{h.acao === "aceite" ? "aceitou" : "revogou"}</strong>
                {h.versao ? ` (versão ${h.versao})` : ""}
              </span>
              <span className="texto-suave">
                {quando(h.em)}
                {h.registradoPorNome ? ` · ${h.registradoPorNome}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Cópia dos dados</h2>
        <p className="texto-suave">
          Para atender o pedido do cliente de acesso aos dados (LGPD art. 18): cadastro, horários, presenças, atendimentos, financeiro, mensagens, consentimentos, quem abriu o prontuário e, como você tem acesso, prontuário e evolução. Fica registrado quem baixou e quando.
        </p>
        <a href={`/clientes/${id}/dados`} className="btn-secundario mt-3">Baixar cópia (JSON)</a>
      </section>

      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Apagar dados pessoais a pedido</h2>
        {c.anonimizadoEm ? (
          <p className="texto-suave">Feito em {quando(c.anonimizadoEm)}.</p>
        ) : (
          <>
            <p className="texto-suave">
              Saem telefone, e-mail, endereço, contato de emergência, observações, anamnese (todas as versões), foto, rosto, Gympass ID e as mensagens de WhatsApp.
              {guardar.length > 0
                ? ` Ficam nome, CPF e nascimento, porque a lei manda guardar ${guardar.join(", ")} identificados pelo prazo legal.`
                : " Como não há prontuário nem registro financeiro, o nome também sai."}{" "}
              Não tem volta.
            </p>
            {c.ativo ? (
              <p className="texto-suave mt-2">Primeiro inative o cliente na ficha.</p>
            ) : (
              <FormFinanceiro
                action={anonimizarAction.bind(null, id)}
                campos={[{ nome: "confirmo", rotulo: "Confirmo que o cliente pediu e que isso não tem volta", tipo: "caixa" }]}
                botao="Apagar dados pessoais"
                ok="Dados apagados."
                classeBotao="btn-perigo"
              />
            )}
          </>
        )}
      </section>
    </>
  );
}

export default function LgpdCliente({ params }: PageProps<"/clientes/[id]/lgpd">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
