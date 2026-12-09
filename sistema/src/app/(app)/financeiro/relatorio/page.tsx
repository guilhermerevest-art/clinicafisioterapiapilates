import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { CENTROS, FORMAS_RECEBIMENTO, mesAnterior, proximoMes, ROTULO_CENTRO, ROTULO_FORMA_RECEBIMENTO } from "@/lib/cobrancas";
import { hojeISO } from "@/lib/datas";
import { reais } from "@/lib/dinheiro";
import { FORMAS as FORMAS_PILATES, ROTULO_FORMA } from "@/lib/matriculas";
import { rotuloMes } from "@/lib/planos";
import { painelDoMes } from "@/lib/relatorios";
import { str } from "../ui";

function Linha({ rotulo, valor, anterior, negativo }: { rotulo: string; valor: number; anterior?: number; negativo?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-tinta/10 py-2 last:border-0">
      <dt className="min-w-0 break-words">{rotulo}</dt>
      <dd className="flex shrink-0 flex-col items-end">
        <span className="tabular-nums">{negativo ? "− " : ""}{reais(valor)}</span>
        {anterior !== undefined && <span className="text-xs text-tinta/60 tabular-nums">mês anterior {reais(anterior)}</span>}
      </dd>
    </div>
  );
}

async function Conteudo({ searchParams }: { searchParams: Promise<{ mes?: unknown }> }) {
  await exigirPermissao("financeiro:ver");
  const hoje = hojeISO();
  const m = str((await searchParams).mes);
  const mes = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : hoje.slice(0, 7);
  const [p, a] = await Promise.all([painelDoMes(db, mes, hoje), painelDoMes(db, mesAnterior(mes), hoje)]);
  const ant = (nome: string) => a.despesasPorCategoria.find((x) => x.nome === nome)?.valorCentavos ?? 0;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/financeiro/relatorio?mes=${mesAnterior(mes)}`} aria-label="Mês anterior" className="btn-secundario">‹</Link>
        <span className="min-w-24 text-center font-medium capitalize">{rotuloMes(mes)}</span>
        <Link href={`/financeiro/relatorio?mes=${proximoMes(mes)}`} aria-label="Próximo mês" className="btn-secundario">›</Link>
      </div>

      <section className="cartao mt-4 p-4 sm:p-6">
        <h2 className="subtitulo">Resultado do mês</h2>
        <p className="texto-suave">Pelo caixa: o que entrou e o que foi pago no mês.</p>
        <dl className="mt-3 text-sm">
          {CENTROS.map((c) => <Linha key={c} rotulo={`Receita ${ROTULO_CENTRO[c]}`} valor={p.recebidoPorCentro[c]} anterior={a.recebidoPorCentro[c]} />)}
          <Linha rotulo="Total recebido" valor={p.recebidoTotal} anterior={a.recebidoTotal} />
          {p.despesasPorCategoria.map((d) => <Linha key={d.nome} rotulo={d.nome} valor={d.valorCentavos} anterior={ant(d.nome)} negativo />)}
          <Linha rotulo="Total de despesas" valor={p.despesasTotal} anterior={a.despesasTotal} negativo />
        </dl>
        <div className="mt-3 flex items-baseline justify-between gap-3 border-t-2 border-tinta/20 pt-3">
          <span className="font-medium">Resultado</span>
          <span className={`font-marca text-3xl tabular-nums ${p.resultado < 0 ? "text-red-800" : "text-green-800"}`}>{reais(p.resultado)}</span>
        </div>
        <p className="texto-suave text-right">mês anterior {reais(a.resultado)}</p>
      </section>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <section className="cartao p-4 sm:p-6">
          <h2 className="subtitulo">Recebido por forma</h2>
          <dl className="mt-3 text-sm">
            {FORMAS_RECEBIMENTO.filter((f) => p.recebidoPorForma[f] || a.recebidoPorForma[f]).map((f) => (
              <Linha key={f} rotulo={ROTULO_FORMA_RECEBIMENTO[f]} valor={p.recebidoPorForma[f]} />
            ))}
            {p.recebidoTotal === 0 && <p className="texto-suave">Nada recebido.</p>}
          </dl>
        </section>
        <section className="cartao p-4 sm:p-6">
          <h2 className="subtitulo">Alunas de Pilates por forma</h2>
          <p className="texto-suave">Para conferir os repasses de Gympass e TotalPass.</p>
          <dl className="mt-3 text-sm">
            {FORMAS_PILATES.map((f) => (
              <div key={f} className="flex justify-between border-b border-tinta/10 py-2 last:border-0">
                <dt>{ROTULO_FORMA[f]}</dt>
                <dd className="tabular-nums">{p.alunasPorForma[f]}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Exportar para o contador (CSV)</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={`/financeiro/exportar?tipo=pagamentos&mes=${mes}`} className="btn-secundario">Recebimentos</a>
          <a href={`/financeiro/exportar?tipo=cobrancas&mes=${mes}`} className="btn-secundario">Cobranças</a>
          <a href={`/financeiro/exportar?tipo=despesas&mes=${mes}`} className="btn-secundario">Despesas</a>
        </div>
      </section>
    </>
  );
}

export default function Relatorio({ searchParams }: PageProps<"/financeiro/relatorio">) {
  return (
    <>
      <Link href="/financeiro" className="link text-sm">‹ Financeiro</Link>
      <div className="cabecalho">
        <h1 className="titulo">Relatório do mês</h1>
      </div>
      <Suspense>
        <Conteudo searchParams={searchParams as Promise<{ mes?: unknown }>} />
      </Suspense>
    </>
  );
}
