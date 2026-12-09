import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { asaasConfigurado, ROTULO_TIPO_ASAAS, TIPOS_ASAAS, type TipoAsaas } from "@/lib/asaas";
import { buscarCliente } from "@/lib/clientes";
import { FORMAS_RECEBIMENTO, listarCobrancas, listarPagamentos, ROTULO_FORMA_RECEBIMENTO, type FormaRecebimento } from "@/lib/cobrancas";
import { dataBR, hojeISO } from "@/lib/datas";
import { reais } from "@/lib/dinheiro";
import { FORMAS as FORMAS_PILATES, ROTULO_FORMA } from "@/lib/matriculas";
import { listarPlanos, planosDoCliente, proporcional, type PlanoClienteLinha } from "@/lib/planos";
import { assinarAsaasAction, cancelarPlanoAction, contratarAction, pausarAction, trocarAction } from "../../../financeiro/actions";
import { FormFinanceiro, type Campo } from "../../../financeiro/form";
import { ListaCobrancas, Total, UUID } from "../../../financeiro/ui";

const reaisTexto = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const ROTULO_STATUS_PLANO: Record<string, string> = { ativo: "Ativo", pausado: "Pausado", cancelado: "Cancelado", encerrado: "Encerrado" };

function camposContrato(opcoes: { valor: string; rotulo: string }[], valorPadrao: string, hoje: string, comPrimeira: boolean, sugestao?: string): Campo[] {
  return [
    { nome: "planoId", rotulo: "Plano", tipo: "selecao", obrigatorio: true, opcoes },
    { nome: "valor", rotulo: "Valor mensal contratado (R$)", tipo: "dinheiro", obrigatorio: true, padrao: valorPadrao, ajuda: "Se for diferente do catálogo, informe o motivo." },
    { nome: "motivoValor", rotulo: "Motivo do valor diferente (opcional)" },
    { nome: "diaVencimento", rotulo: "Dia do vencimento", tipo: "numero", min: 1, max: 28, obrigatorio: true, padrao: "10" },
    { nome: "formaPilates", rotulo: "Forma", tipo: "selecao", padrao: "mensalidade", opcoes: FORMAS_PILATES.map((f) => ({ valor: f, rotulo: ROTULO_FORMA[f] })), ajuda: "Gympass e TotalPass não geram cobrança." },
    { nome: "formaPrevista", rotulo: "Como costuma pagar (opcional)", tipo: "selecao", opcoes: [{ valor: "", rotulo: "—" }, ...FORMAS_RECEBIMENTO.map((f) => ({ valor: f, rotulo: ROTULO_FORMA_RECEBIMENTO[f] }))] },
    { nome: "maxCobrancas", rotulo: "Duração em meses (opcional)", tipo: "numero", min: 1, max: 120, ajuda: "Ex.: plano de 6 meses. Vazio = até cancelar." },
    ...(comPrimeira
      ? [
          { nome: "primeiraValor", rotulo: "1ª mensalidade (R$)", tipo: "dinheiro" as const, padrao: sugestao ?? "", ajuda: "Sugestão proporcional aos dias que faltam no mês. Deixe vazio para não cobrar agora." },
          { nome: "primeiraVencimento", rotulo: "Vencimento da 1ª mensalidade", tipo: "data" as const, padrao: hoje },
        ]
      : []),
  ];
}

function CartaoPlano({ p, clienteId, opcoes, hoje, asaas }: { p: PlanoClienteLinha; clienteId: string; opcoes: { valor: string; rotulo: string }[]; hoje: string; asaas: boolean }) {
  const vigente = p.status === "ativo" || p.status === "pausado";
  return (
    <article className="rounded-lg border border-tinta/10 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{p.planoNome}</h3>
        <span className={`selo ${vigente ? (p.pausadoHoje ? "selo-ouro" : "selo-ok") : "selo-neutro"}`}>
          {vigente && p.pausadoHoje ? "Pausado agora" : ROTULO_STATUS_PLANO[p.status]}
        </span>
      </div>
      <p className="texto-suave">
        {reais(p.valorCentavos)}/mês · vence dia {p.diaVencimento} · {ROTULO_FORMA[p.formaPilates as keyof typeof ROTULO_FORMA]} · desde {dataBR(p.inicio)}
        {p.fim && ` até ${dataBR(p.fim)}`}
        {p.maxCobrancas && ` · ${p.maxCobrancas} meses`}
      </p>
      {p.motivoValor && <p className="texto-suave">Valor especial: {p.motivoValor}</p>}
      {p.motivoCancelamento && <p className="texto-suave">Cancelado: {p.motivoCancelamento}</p>}
      {p.asaasAssinaturaId && <p className="texto-suave">Assinatura no Asaas: {ROTULO_TIPO_ASAAS[p.asaasTipo as TipoAsaas] ?? p.asaasTipo}</p>}
      {p.pausas.length > 0 && (
        <ul className="texto-suave mt-1">
          {p.pausas.map((x) => (
            <li key={x.id}>Pausa {dataBR(x.inicio)} a {dataBR(x.fim)} ({x.motivo})</li>
          ))}
        </ul>
      )}
      {vigente && (
        <div className="mt-2 flex flex-col">
          {asaas && !p.asaasAssinaturaId && p.formaPilates === "mensalidade" && (
            <details>
              <summary className="link cursor-pointer text-sm">Assinatura no Asaas (cartão, Pix ou boleto)</summary>
              <FormFinanceiro
                action={assinarAsaasAction.bind(null, p.id, clienteId)}
                botao="Criar assinatura"
                ok="Assinatura criada. A cliente recebe o link de pagamento do Asaas."
                className="formulario mt-2"
                campos={[{ nome: "tipo", rotulo: "Forma", tipo: "selecao", padrao: "CREDIT_CARD", opcoes: TIPOS_ASAAS.map((t) => ({ valor: t, rotulo: ROTULO_TIPO_ASAAS[t] })), ajuda: "Cartão cobra mês a mês, sem reservar o total no limite. As mensalidades passam a ser geradas pelo Asaas." }]}
              />
            </details>
          )}
          <details>
            <summary className="link cursor-pointer text-sm">Pausar (férias, atestado)</summary>
            <FormFinanceiro
              action={pausarAction.bind(null, p.id, clienteId)}
              botao="Pausar"
              ok="Pausa registrada."
              className="formulario mt-2"
              campos={[
                { nome: "inicio", rotulo: "De", tipo: "data", obrigatorio: true, padrao: hoje },
                { nome: "fim", rotulo: "Até", tipo: "data", obrigatorio: true },
                { nome: "motivo", rotulo: "Motivo", obrigatorio: true },
              ]}
            />
          </details>
          <details>
            <summary className="link cursor-pointer text-sm">Trocar de plano</summary>
            <FormFinanceiro
              action={trocarAction.bind(null, p.id, clienteId)}
              botao="Trocar plano"
              ok="Plano trocado."
              className="formulario mt-2"
              campos={[{ nome: "data", rotulo: "A partir de", tipo: "data", obrigatorio: true, padrao: hoje }, ...camposContrato(opcoes, "", hoje, false)]}
            />
          </details>
          <details>
            <summary className="link cursor-pointer text-sm">Cancelar plano</summary>
            <FormFinanceiro
              action={cancelarPlanoAction.bind(null, p.id, clienteId)}
              botao="Cancelar plano"
              ok="Plano cancelado."
              classeBotao="btn-perigo"
              className="formulario mt-2"
              campos={[
                { nome: "data", rotulo: "Último dia", tipo: "data", obrigatorio: true, padrao: hoje },
                { nome: "motivo", rotulo: "Motivo", obrigatorio: true, ajuda: "Para de gerar cobranças. As em aberto continuam." },
              ]}
            />
          </details>
        </div>
      )}
    </article>
  );
}

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermissao("financeiro:ver");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  const hoje = hojeISO();
  const [planos, catalogo, cobs, pags] = await Promise.all([
    planosDoCliente(db, id, hoje),
    listarPlanos(db, { tipo: "mensalidade_pilates" }),
    listarCobrancas(db, { clienteId: id }, hoje),
    listarPagamentos(db, { clienteId: id }),
  ]);
  const devedor = cobs.reduce((s, x) => s + x.saldoCentavos, 0);
  const atrasado = cobs.filter((x) => x.atrasada).reduce((s, x) => s + x.saldoCentavos, 0);
  const temVigente = planos.some((p) => p.status === "ativo" || p.status === "pausado");
  const opcoes = [{ valor: "", rotulo: "Escolha..." }, ...catalogo.map((p) => ({ valor: p.id, rotulo: `${p.nome} · ${reais(p.valorCentavos)}` }))];
  const primeiro = catalogo[0];
  const asaas = asaasConfigurado();

  return (
    <>
      <Link href={`/clientes/${id}`} className="link text-sm">‹ Ficha da cliente</Link>
      <div className="cabecalho">
        <div className="min-w-0">
          <h1 className="titulo">Financeiro</h1>
          <p className="texto-suave">{c.nome}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {devedor > 0 && <Link href={`/financeiro/pagamentos/novo?clienteId=${id}`} className="btn-primario">Registrar pagamento</Link>}
          <Link href={`/financeiro/cobrancas/nova?clienteId=${id}`} className="btn-secundario">Nova cobrança</Link>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Total rotulo="Saldo devedor" valor={devedor} />
        <Total rotulo="Em atraso" valor={atrasado} destaque="alerta" />
      </div>

      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Plano de Pilates</h2>
        {planos.length === 0 && <p className="vazio mt-3">Nenhum plano contratado.</p>}
        <div className="mt-3 flex flex-col gap-3">
          {planos.map((p) => (
            <CartaoPlano key={p.id} p={p} clienteId={id} opcoes={opcoes} hoje={hoje} asaas={asaas} />
          ))}
        </div>
        {!temVigente &&
          (catalogo.length === 0 ? (
            <p className="texto-suave mt-3">
              Cadastre uma mensalidade em <Link href="/financeiro/planos" className="link">Planos</Link> para contratar.
            </p>
          ) : (
            <details className="mt-3" open={planos.length === 0}>
              <summary className="link cursor-pointer">Contratar plano</summary>
              <FormFinanceiro
                action={contratarAction.bind(null, id)}
                botao="Contratar"
                ok="Plano contratado."
                className="formulario mt-2"
                campos={[
                  { nome: "inicio", rotulo: "Início", tipo: "data", obrigatorio: true, padrao: hoje },
                  ...camposContrato(opcoes, primeiro ? reaisTexto(primeiro.valorCentavos) : "", hoje, true, primeiro ? reaisTexto(proporcional(primeiro.valorCentavos, hoje)) : ""),
                ]}
              />
            </details>
          ))}
      </section>

      <h2 className="subtitulo mt-6 mb-3">Cobranças</h2>
      <ListaCobrancas lista={[...cobs].reverse()} mostrarCliente={false} />

      <h2 className="subtitulo mt-6 mb-3">Pagamentos</h2>
      {pags.length === 0 ? (
        <p className="vazio">Nenhum pagamento.</p>
      ) : (
        <ul className="lista">
          {pags.map((p) => (
            <li key={p.id}>
              <Link href={`/financeiro/recibo/${p.id}`} className="item-lista justify-between">
                <span className="min-w-0">
                  <span className="block font-medium">{dataBR(p.data)} · {ROTULO_FORMA_RECEBIMENTO[p.forma as FormaRecebimento]}</span>
                  <span className="texto-suave block break-words">{p.cobrancas.map((x) => x.descricao).join(", ")}</span>
                  {p.estornadoEm && <span className="selo selo-alerta">Estornado</span>}
                </span>
                <span className={`shrink-0 tabular-nums ${p.estornadoEm ? "line-through" : ""}`}>{reais(p.valorCentavos)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function FinanceiroDoCliente({ params }: PageProps<"/clientes/[id]/financeiro">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
