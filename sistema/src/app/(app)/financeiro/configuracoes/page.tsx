import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { asaasConfigurado } from "@/lib/asaas";
import { multaEJuros } from "@/lib/cobrancas";
import { configNota } from "@/lib/notas-fiscais";
import { configNotaAction, multaJurosAction } from "../actions";
import { FormFinanceiro } from "../form";

async function Conteudo() {
  await exigirPermissao("financeiro:ver");
  const [mj, nf] = await Promise.all([multaEJuros(db), configNota(db)]);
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
        <p className="texto-suave mt-3">Endereço do webhook no Asaas: /api/webhooks/asaas (eventos de cobrança e de nota fiscal).</p>
      </section>
      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Nota fiscal de serviço (NFS-e)</h2>
        <p className="texto-suave mt-1">
          Emitida pelo Asaas. Antes, cadastre no painel do Asaas os dados da empresa (CNPJ, inscrição municipal, regime e
          certificado ou senha da prefeitura) em Notas fiscais › Configurações. O código e o nome do serviço aparecem lá
          também; confira com a contadora.
        </p>
        <FormFinanceiro
          action={configNotaAction}
          botao="Salvar"
          ok="Salvo."
          className="formulario mt-3"
          campos={[
            { nome: "ligada", rotulo: "Emitir nota automaticamente a cada pagamento recebido", tipo: "caixa", padrao: nf.ligada ? "on" : "" },
            { nome: "servicoCodigo", rotulo: "Código do serviço municipal", padrao: nf.servicoCodigo, ajuda: "Ex.: 04.08 (fisioterapia). Use este ou o ID abaixo, conforme a prefeitura." },
            { nome: "servicoId", rotulo: "ID do serviço no Asaas (opcional)", padrao: nf.servicoId, ajuda: "Algumas prefeituras exigem o ID da lista de serviços do Asaas em vez do código." },
            { nome: "servicoNome", rotulo: "Nome do serviço", padrao: nf.servicoNome, ajuda: "Como aparece na lista de serviços da prefeitura." },
            { nome: "descricao", rotulo: "Descrição na nota", tipo: "area", padrao: nf.descricao, obrigatorio: true, ajuda: "As cobranças pagas são listadas depois deste texto." },
            { nome: "issPct", rotulo: "Alíquota de ISS (%)", tipo: "dinheiro", padrao: String(nf.issPct).replace(".", ","), ajuda: "No Simples Nacional, a alíquota da sua faixa. Confira com a contadora." },
            { nome: "retemIss", rotulo: "ISS retido pelo tomador", tipo: "caixa", padrao: nf.retemIss ? "on" : "" },
          ]}
        />
        <p className="texto-suave mt-3 text-sm">Ao ligar, só os pagamentos daquele dia em diante viram nota sozinhos. Os anteriores podem ser emitidos à mão em Notas fiscais.</p>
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
