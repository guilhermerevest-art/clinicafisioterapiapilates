import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarClientes } from "@/lib/clientes";
import { CENTROS, ROTULO_CENTRO } from "@/lib/cobrancas";
import { hojeISO } from "@/lib/datas";
import { criarCobrancaAction } from "../../actions";
import { FormFinanceiro } from "../../form";
import { str } from "../../ui";

async function Conteudo({ searchParams }: { searchParams: Promise<{ clienteId?: unknown }> }) {
  await exigirPermissao("financeiro:ver");
  const clienteId = str((await searchParams).clienteId) ?? "";
  const clientes = await buscarClientes(db, {});
  return (
    <FormFinanceiro
      action={criarCobrancaAction}
      botao="Criar cobrança"
      campos={[
        { nome: "clienteId", rotulo: "Cliente", tipo: "selecao", obrigatorio: true, padrao: clienteId, opcoes: [{ valor: "", rotulo: "Escolha..." }, ...clientes.map((c) => ({ valor: c.id, rotulo: c.nome }))] },
        { nome: "descricao", rotulo: "Descrição", obrigatorio: true, ajuda: "Ex.: taxa de matrícula, material" },
        { nome: "valor", rotulo: "Valor (R$)", tipo: "dinheiro", obrigatorio: true },
        { nome: "desconto", rotulo: "Desconto (R$, opcional)", tipo: "dinheiro" },
        { nome: "vencimento", rotulo: "Vencimento", tipo: "data", obrigatorio: true, padrao: hojeISO() },
        { nome: "centroCusto", rotulo: "Centro de custo", tipo: "selecao", padrao: "geral", opcoes: CENTROS.map((c) => ({ valor: c, rotulo: ROTULO_CENTRO[c] })) },
        { nome: "observacao", rotulo: "Observação (opcional)", tipo: "area" },
      ]}
    />
  );
}

export default function NovaCobranca({ searchParams }: PageProps<"/financeiro/cobrancas/nova">) {
  return (
    <>
      <Link href="/financeiro" className="link text-sm">‹ Financeiro</Link>
      <div className="cabecalho">
        <h1 className="titulo">Nova cobrança</h1>
      </div>
      <Suspense>
        <Conteudo searchParams={searchParams as Promise<{ clienteId?: unknown }>} />
      </Suspense>
    </>
  );
}
