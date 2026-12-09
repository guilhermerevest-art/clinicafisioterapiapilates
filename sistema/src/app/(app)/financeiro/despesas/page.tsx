import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { CENTROS, FORMAS_RECEBIMENTO, mesAnterior, proximoMes, ROTULO_CENTRO, ROTULO_FORMA_RECEBIMENTO, type Centro, type FormaRecebimento } from "@/lib/cobrancas";
import { dataBR, hojeISO } from "@/lib/datas";
import { gerarContasFixas, listarCategorias, listarDespesas, type DespesaLinha } from "@/lib/despesas";
import { reais } from "@/lib/dinheiro";
import { rotuloMes } from "@/lib/planos";
import { limitesDoMes } from "@/lib/relatorios";
import { cancelarDespesaAction, criarDespesaAction, desfazerPagamentoAction, pagarDespesaAction } from "../despesas-actions";
import { FormFinanceiro } from "../form";
import { str, Total } from "../ui";

const SELO = { a_pagar: ["selo-neutro", "A pagar"], atrasada: ["selo-alerta", "Atrasada"], paga: ["selo-ok", "Paga"], cancelada: ["selo-neutro line-through", "Cancelada"] } as const;
const formas = FORMAS_RECEBIMENTO.map((f) => ({ valor: f, rotulo: ROTULO_FORMA_RECEBIMENTO[f] }));

function Item({ d, hoje }: { d: DespesaLinha; hoje: string }) {
  const [classe, rotulo] = SELO[d.situacao];
  return (
    <li className="px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block font-medium break-words">{d.descricao}</span>
          <span className="texto-suave block">
            {d.categoriaNome} · {ROTULO_CENTRO[d.centroCusto as Centro]} · vence {dataBR(d.vencimento)}
            {d.pagoEm && ` · paga ${dataBR(d.pagoEm)} (${ROTULO_FORMA_RECEBIMENTO[d.forma as FormaRecebimento]})`}
          </span>
          {d.motivoCancelamento && <span className="texto-suave block">Motivo: {d.motivoCancelamento}</span>}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="font-medium tabular-nums">{reais(d.valorCentavos)}</span>
          <span className={`selo ${classe}`}>{rotulo}</span>
        </span>
      </div>
      {(d.situacao === "a_pagar" || d.situacao === "atrasada") && (
        <div className="mt-1 flex flex-col">
          <details>
            <summary className="link cursor-pointer text-sm">Marcar como paga</summary>
            <FormFinanceiro
              action={pagarDespesaAction.bind(null, d.id)}
              botao="Confirmar pagamento"
              ok="Despesa paga."
              className="formulario mt-2"
              campos={[
                { nome: "pagoEm", rotulo: "Data", tipo: "data", obrigatorio: true, padrao: hoje },
                { nome: "forma", rotulo: "Forma", tipo: "selecao", padrao: "pix", opcoes: formas },
                { nome: "valor", rotulo: "Valor final (R$, se mudou)", tipo: "dinheiro" },
              ]}
            />
          </details>
          <details>
            <summary className="link cursor-pointer text-sm">Cancelar</summary>
            <FormFinanceiro action={cancelarDespesaAction.bind(null, d.id)} botao="Cancelar despesa" ok="Despesa cancelada." classeBotao="btn-perigo" className="formulario mt-2" campos={[{ nome: "motivo", rotulo: "Motivo", obrigatorio: true }]} />
          </details>
        </div>
      )}
      {d.situacao === "paga" && !d.comissaoDe && (
        <form action={desfazerPagamentoAction.bind(null, d.id)}>
          <button type="submit" className="link text-sm">Desfazer pagamento</button>
        </form>
      )}
    </li>
  );
}

async function Conteudo({ searchParams }: { searchParams: Promise<{ mes?: unknown }> }) {
  await exigirPermissao("financeiro:ver");
  const hoje = hojeISO();
  await gerarContasFixas(db, hoje); // contas fixas aparecem mesmo se o cron não rodou
  const m = str((await searchParams).mes);
  const mes = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : hoje.slice(0, 7);
  const { de, ate } = limitesDoMes(mes);
  const [doMes, atrasadas, cats] = await Promise.all([
    listarDespesas(db, { de, ate }, hoje),
    listarDespesas(db, { situacao: "atrasadas", ate: somarAntes(de) }, hoje),
    listarCategorias(db),
  ]);
  const lista = [...atrasadas, ...doMes];
  const aPagar = lista.filter((d) => d.situacao === "a_pagar" || d.situacao === "atrasada").reduce((s, d) => s + d.valorCentavos, 0);
  const pagas = doMes.filter((d) => d.situacao === "paga").reduce((s, d) => s + d.valorCentavos, 0);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/financeiro/despesas?mes=${mesAnterior(mes)}`} aria-label="Mês anterior" className="btn-secundario">‹</Link>
        <span className="min-w-24 text-center font-medium capitalize">{rotuloMes(mes)}</span>
        <Link href={`/financeiro/despesas?mes=${proximoMes(mes)}`} aria-label="Próximo mês" className="btn-secundario">›</Link>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Total rotulo="A pagar (com atrasadas)" valor={aPagar} destaque="alerta" />
        <Total rotulo="Pago (vencendo no mês)" valor={pagas} />
      </div>
      <h2 className="subtitulo mt-6 mb-3">Contas</h2>
      {lista.length === 0 ? <p className="vazio">Nenhuma despesa neste mês.</p> : <ul className="lista">{lista.map((d) => <Item key={d.id} d={d} hoje={hoje} />)}</ul>}
      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Nova despesa</h2>
        <FormFinanceiro
          action={criarDespesaAction}
          botao="Lançar despesa"
          ok="Despesa lançada."
          className="formulario mt-3"
          campos={[
            { nome: "descricao", rotulo: "Descrição", obrigatorio: true },
            { nome: "categoriaId", rotulo: "Categoria", tipo: "selecao", obrigatorio: true, opcoes: [{ valor: "", rotulo: "Escolha..." }, ...cats.map((c) => ({ valor: c.id, rotulo: c.nome }))] },
            { nome: "centroCusto", rotulo: "Centro de custo", tipo: "selecao", padrao: "geral", opcoes: CENTROS.map((c) => ({ valor: c, rotulo: ROTULO_CENTRO[c] })) },
            { nome: "valor", rotulo: "Valor total (R$)", tipo: "dinheiro", obrigatorio: true },
            { nome: "vencimento", rotulo: "Vencimento (1ª parcela)", tipo: "data", obrigatorio: true, padrao: hoje },
            { nome: "parcelas", rotulo: "Parcelas", tipo: "numero", min: 1, max: 48, padrao: "1", ajuda: "Ex.: aparelho em 10x. O valor é dividido por mês." },
            { nome: "pagaHoje", rotulo: "Já está paga (hoje)", tipo: "caixa" },
            { nome: "forma", rotulo: "Forma (se já paga)", tipo: "selecao", opcoes: [{ valor: "", rotulo: "—" }, ...formas] },
            { nome: "observacao", rotulo: "Observação (opcional)", tipo: "area" },
          ]}
        />
      </section>
    </>
  );
}

// Atrasadas de meses anteriores entram na lista do mês: vencimento até a véspera do dia 1.
const somarAntes = (de: string) => {
  const d = new Date(`${de}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

export default function Despesas({ searchParams }: PageProps<"/financeiro/despesas">) {
  return (
    <>
      <Link href="/financeiro" className="link text-sm">‹ Financeiro</Link>
      <div className="cabecalho">
        <h1 className="titulo">Despesas</h1>
        <Link href="/financeiro/despesas/fixas" className="btn-secundario">Contas fixas e categorias</Link>
      </div>
      <Suspense>
        <Conteudo searchParams={searchParams as Promise<{ mes?: unknown }>} />
      </Suspense>
    </>
  );
}
