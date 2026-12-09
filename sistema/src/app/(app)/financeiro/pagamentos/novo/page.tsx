import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarCliente } from "@/lib/clientes";
import { FORMAS_RECEBIMENTO, listarCobrancas, ROTULO_FORMA_RECEBIMENTO } from "@/lib/cobrancas";
import { dataBR, hojeISO } from "@/lib/datas";
import { reais } from "@/lib/dinheiro";
import { registrarPagamentoAction } from "../../actions";
import { FormFinanceiro } from "../../form";
import { str, UUID } from "../../ui";

async function Conteudo({ searchParams }: { searchParams: Promise<{ clienteId?: unknown; cobranca?: unknown }> }) {
  await exigirPermissao("financeiro:ver");
  const b = await searchParams;
  const clienteId = str(b.clienteId) ?? "";
  const marcada = str(b.cobranca);
  if (!UUID.test(clienteId)) notFound();
  const c = await buscarCliente(db, clienteId);
  if (!c) notFound();
  const abertas = await listarCobrancas(db, { clienteId, status: "abertas" });
  if (abertas.length === 0)
    return (
      <p className="vazio">
        {c.nome} não tem cobrança em aberto. <Link href={`/financeiro/cobrancas/nova?clienteId=${clienteId}`} className="link">Criar cobrança</Link>
      </p>
    );
  const escolhidas = marcada ? abertas.filter((x) => x.id === marcada) : abertas;
  const sugerido = escolhidas.reduce((s, x) => s + x.saldoCentavos, 0);
  return (
    <>
      <p className="texto-suave mb-4">{c.nome} · o valor é distribuído da cobrança que vence primeiro para a última.</p>
      <FormFinanceiro
        action={registrarPagamentoAction}
        botao="Registrar pagamento"
        campos={[
          { nome: "clienteId", rotulo: "", tipo: "oculto", padrao: clienteId },
          {
            nome: "cobrancaIds",
            rotulo: "Cobranças quitadas por este pagamento",
            tipo: "cobrancas",
            itens: abertas.map((x) => ({
              valor: x.id,
              rotulo: `${x.descricao} · ${reais(x.saldoCentavos)}`,
              detalhe: `vence ${dataBR(x.vencimento)}${x.status === "parcial" ? " · parcial" : ""}`,
              marcado: !marcada || x.id === marcada,
            })),
          },
          { nome: "valor", rotulo: "Valor recebido (R$)", tipo: "dinheiro", obrigatorio: true, padrao: (sugerido / 100).toFixed(2).replace(".", ",") },
          { nome: "data", rotulo: "Data", tipo: "data", obrigatorio: true, padrao: hojeISO() },
          { nome: "forma", rotulo: "Forma", tipo: "selecao", padrao: "pix", opcoes: FORMAS_RECEBIMENTO.map((f) => ({ valor: f, rotulo: ROTULO_FORMA_RECEBIMENTO[f] })) },
          { nome: "observacao", rotulo: "Observação (opcional)", tipo: "area" },
        ]}
      />
    </>
  );
}

export default function NovoPagamento({ searchParams }: PageProps<"/financeiro/pagamentos/novo">) {
  return (
    <>
      <Link href="/financeiro" className="link text-sm">‹ Financeiro</Link>
      <div className="cabecalho">
        <h1 className="titulo">Registrar pagamento</h1>
      </div>
      <Suspense>
        <Conteudo searchParams={searchParams as Promise<{ clienteId?: unknown; cobranca?: unknown }>} />
      </Suspense>
    </>
  );
}
