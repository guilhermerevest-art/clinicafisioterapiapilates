import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { asaasConfigurado, ROTULO_TIPO_ASAAS, TIPOS_ASAAS } from "@/lib/asaas";
import { buscarCobranca, listarPagamentos, multaEJuros, ROTULO_CENTRO, ROTULO_FORMA_RECEBIMENTO, ROTULO_ORIGEM, saldoAtualizado, type Centro, type FormaRecebimento, type Origem } from "@/lib/cobrancas";
import { dataBR } from "@/lib/datas";
import { reais } from "@/lib/dinheiro";
import { cancelarCobrancaAction, cobrarAsaasAction, editarCobrancaAction } from "../../actions";
import { FormFinanceiro } from "../../form";
import { SeloCobranca, UUID } from "../../ui";

const reaisTexto = (c: number) => (c / 100).toFixed(2).replace(".", ",");

function Dado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="texto-suave">{rotulo}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermissao("financeiro:ver");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const c = await buscarCobranca(db, id);
  if (!c) notFound();
  const [mj, pagamentos] = await Promise.all([multaEJuros(db), listarPagamentos(db, { clienteId: c.clienteId })]);
  const destes = pagamentos.filter((p) => p.cobrancas.some((x) => x.id === id));
  const atualizado = saldoAtualizado(c, mj);
  const aberta = c.status === "em_aberto" || c.status === "parcial";

  return (
    <>
      <Link href={`/clientes/${c.clienteId}/financeiro`} className="link text-sm">‹ Financeiro de {c.clienteNome}</Link>
      <div className="cabecalho">
        <div className="min-w-0">
          <h1 className="titulo">{c.descricao}</h1>
          <p className="texto-suave">{c.clienteNome}</p>
        </div>
        <SeloCobranca c={c} />
      </div>
      <dl className="cartao grid gap-x-6 gap-y-3 p-4 text-sm sm:grid-cols-3 sm:p-6">
        <Dado rotulo="Valor">{reais(c.valorCentavos)}{c.descontoCentavos > 0 && ` − ${reais(c.descontoCentavos)} de desconto`}</Dado>
        <Dado rotulo="Pago">{reais(c.pagoCentavos)}</Dado>
        <Dado rotulo="Saldo">
          {reais(c.saldoCentavos)}
          {atualizado !== c.saldoCentavos && <span className="block text-red-800">Com multa e juros: {reais(atualizado)}</span>}
        </Dado>
        <Dado rotulo="Vencimento">{dataBR(c.vencimento)}</Dado>
        <Dado rotulo="Origem">{ROTULO_ORIGEM[c.origem as Origem]}</Dado>
        <Dado rotulo="Centro de custo">{ROTULO_CENTRO[c.centroCusto as Centro]}</Dado>
        {c.observacao && <Dado rotulo="Observação">{c.observacao}</Dado>}
        {c.motivoCancelamento && <Dado rotulo="Motivo do cancelamento">{c.motivoCancelamento}</Dado>}
        {c.asaasPagamentoId && (
          <Dado rotulo="Asaas">
            {c.asaasLink ? <a href={c.asaasLink} target="_blank" rel="noopener noreferrer" className="link">Link de pagamento</a> : c.asaasPagamentoId}
          </Dado>
        )}
      </dl>

      {aberta && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/financeiro/pagamentos/novo?clienteId=${c.clienteId}&cobranca=${c.id}`} className="btn-primario">Registrar pagamento</Link>
        </div>
      )}

      {destes.length > 0 && (
        <section className="mt-6">
          <h2 className="subtitulo mb-3">Pagamentos</h2>
          <ul className="lista">
            {destes.map((p) => (
              <li key={p.id}>
                <Link href={`/financeiro/recibo/${p.id}`} className="item-lista justify-between">
                  <span className="min-w-0">
                    <span className="block font-medium">{dataBR(p.data)} · {ROTULO_FORMA_RECEBIMENTO[p.forma as FormaRecebimento]}</span>
                    {p.estornadoEm && <span className="selo selo-alerta">Estornado</span>}
                  </span>
                  <span className={`tabular-nums ${p.estornadoEm ? "line-through" : ""}`}>{reais(p.cobrancas.find((x) => x.id === id)!.valorCentavos)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {aberta && asaasConfigurado() && !c.asaasPagamentoId && c.status === "em_aberto" && (
        <section className="cartao mt-6 p-4 sm:p-6">
          <h2 className="subtitulo">Cobrar pelo Asaas</h2>
          <p className="texto-suave mt-1">Gera um link de pagamento (Pix, boleto ou cartão). A baixa chega sozinha quando a cliente pagar.</p>
          <FormFinanceiro
            action={cobrarAsaasAction.bind(null, id)}
            botao="Gerar link"
            ok="Cobrança criada no Asaas."
            className="formulario mt-3"
            campos={[{ nome: "tipo", rotulo: "Forma", tipo: "selecao", padrao: "UNDEFINED", opcoes: TIPOS_ASAAS.map((t) => ({ valor: t, rotulo: ROTULO_TIPO_ASAAS[t] })) }]}
          />
        </section>
      )}

      {c.status === "em_aberto" && !c.asaasPagamentoId && (
        <details className="cartao mt-6 p-4 sm:p-6">
          <summary className="link cursor-pointer">Editar cobrança</summary>
          <FormFinanceiro
            action={editarCobrancaAction.bind(null, id)}
            botao="Salvar"
            ok="Cobrança atualizada."
            className="formulario mt-3"
            campos={[
              { nome: "descricao", rotulo: "Descrição", obrigatorio: true, padrao: c.descricao },
              { nome: "valor", rotulo: "Valor (R$)", tipo: "dinheiro", obrigatorio: true, padrao: reaisTexto(c.valorCentavos) },
              { nome: "desconto", rotulo: "Desconto (R$)", tipo: "dinheiro", padrao: c.descontoCentavos ? reaisTexto(c.descontoCentavos) : "" },
              { nome: "vencimento", rotulo: "Vencimento", tipo: "data", obrigatorio: true, padrao: c.vencimento },
              { nome: "observacao", rotulo: "Observação", tipo: "area", padrao: c.observacao ?? "" },
            ]}
          />
        </details>
      )}

      {c.status === "em_aberto" && (
        <details className="mt-4">
          <summary className="link cursor-pointer text-sm">Cancelar cobrança</summary>
          <FormFinanceiro
            action={cancelarCobrancaAction.bind(null, id)}
            botao="Cancelar cobrança"
            ok="Cobrança cancelada."
            classeBotao="btn-perigo"
            className="formulario mt-2"
            campos={[{ nome: "motivo", rotulo: "Motivo", obrigatorio: true, ajuda: c.asaasPagamentoId ? "Cancele também no Asaas, para a cliente não pagar." : "Nada é apagado." }]}
          />
        </details>
      )}
    </>
  );
}

export default function Cobranca({ params }: PageProps<"/financeiro/cobrancas/[id]">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
