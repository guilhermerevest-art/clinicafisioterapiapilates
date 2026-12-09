import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { asaasConfigurado } from "@/lib/asaas";
import { multaEJuros } from "@/lib/cobrancas";
import { multaJurosAction } from "../actions";
import { FormFinanceiro } from "../form";

async function Conteudo() {
  await exigirPermissao("financeiro:ver");
  const mj = await multaEJuros(db);
  const asaas = asaasConfigurado();
  const ambiente = process.env.ASAAS_AMBIENTE === "producao" ? "produção" : "sandbox (testes)";
  return (
    <>
      <section className="cartao p-4 sm:p-6">
        <h2 className="subtitulo">Multa e juros por atraso</h2>
        <p className="texto-suave mt-1">Zero desliga. Aparecem como “valor atualizado” na cobrança atrasada; a cobrança em si não muda.</p>
        <FormFinanceiro
          action={multaJurosAction}
          botao="Salvar"
          ok="Salvo."
          className="formulario mt-3"
          campos={[
            { nome: "multa", rotulo: "Multa (%)", tipo: "dinheiro", padrao: String(mj.multaPct).replace(".", ","), ajuda: "Até 2% (Código de Defesa do Consumidor)." },
            { nome: "juros", rotulo: "Juros ao mês (%)", tipo: "dinheiro", padrao: String(mj.jurosMesPct).replace(".", ","), ajuda: "Até 1% ao mês, proporcional aos dias." },
          ]}
        />
      </section>
      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Asaas</h2>
        {asaas ? (
          <p className="aviso-ok mt-3">Ligado, ambiente {ambiente}.</p>
        ) : (
          <p className="aviso-erro mt-3">
            Desligado. Cadastre ASAAS_API_KEY, ASAAS_WEBHOOK_TOKEN e, para cobrar de verdade, ASAAS_AMBIENTE=producao nas
            variáveis da Vercel.
          </p>
        )}
        <p className="texto-suave mt-3">Endereço do webhook no Asaas: /api/webhooks/asaas (eventos de cobrança).</p>
      </section>
    </>
  );
}

export default function Configuracoes() {
  return (
    <>
      <Link href="/financeiro" className="link text-sm">‹ Financeiro</Link>
      <div className="cabecalho">
        <h1 className="titulo">Configurações do financeiro</h1>
      </div>
      <Suspense>
        <Conteudo />
      </Suspense>
    </>
  );
}
