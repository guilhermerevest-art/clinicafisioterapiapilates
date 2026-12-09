import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { listarCobrancas, mesAnterior, ORIGENS, proximoMes, resumoDoMes, ROTULO_ORIGEM, type FiltroCobrancas, type Origem } from "@/lib/cobrancas";
import { hojeISO, somarDias } from "@/lib/datas";
import { rotuloMes } from "@/lib/planos";
import { ListaCobrancas, str, Total } from "./ui";

type Busca = { mes?: unknown; status?: unknown; origem?: unknown; q?: unknown };
const STATUS = [
  ["", "Todas"],
  ["abertas", "Em aberto e parciais"],
  ["atrasada", "Em atraso"],
  ["pago", "Pagas"],
  ["cancelada", "Canceladas"],
] as const;

async function Conteudo({ searchParams }: { searchParams: Promise<Busca> }) {
  await exigirPermissao("financeiro:ver");
  const b = await searchParams;
  const hoje = hojeISO();
  const m = str(b.mes);
  const mes = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : hoje.slice(0, 7);
  const st = STATUS.find(([v]) => v === str(b.status))?.[0] ?? "";
  const or = ORIGENS.find((o) => o === str(b.origem));
  const q = str(b.q) ?? "";
  const filtro: FiltroCobrancas = {
    // Em atraso olha todos os meses; os outros filtros, o mês escolhido.
    ...(st !== "atrasada" && { de: `${mes}-01`, ate: somarDias(`${proximoMes(mes)}-01`, -1) }),
    ...(st && { status: st as FiltroCobrancas["status"] }),
    ...(or && { origem: or as Origem }),
    ...(q && { busca: q }),
  };
  const [resumo, lista] = await Promise.all([resumoDoMes(db, mes, hoje), listarCobrancas(db, filtro, hoje)]);
  const href = (x: string) => `/financeiro?mes=${x}${st ? `&status=${st}` : ""}`;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href(mesAnterior(mes))} aria-label="Mês anterior" className="btn-secundario">‹</Link>
        <span className="min-w-24 text-center font-medium capitalize">{rotuloMes(mes)}</span>
        <Link href={href(proximoMes(mes))} aria-label="Próximo mês" className="btn-secundario">›</Link>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Total rotulo="Recebido no mês" valor={resumo.recebidoCentavos} destaque="ok" />
        <Total rotulo="A receber no mês" valor={resumo.aReceberCentavos} />
        <Total rotulo="Em atraso (todos os meses)" valor={resumo.emAtrasoCentavos} destaque="alerta" />
      </div>

      <form action="/financeiro" className="mt-6 grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <input type="hidden" name="mes" value={mes} />
        <label className="campo">
          Situação
          <select name="status" defaultValue={st} className="entrada">
            {STATUS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </select>
        </label>
        <label className="campo">
          Origem
          <select name="origem" defaultValue={or ?? ""} className="entrada">
            <option value="">Todas</option>
            {ORIGENS.map((o) => <option key={o} value={o}>{ROTULO_ORIGEM[o]}</option>)}
          </select>
        </label>
        <label className="campo">
          Cliente
          <input name="q" type="search" defaultValue={q} placeholder="Nome" className="entrada" />
        </label>
        <button type="submit" className="btn-secundario">Filtrar</button>
      </form>

      <h2 className="subtitulo mt-6 mb-3">Cobranças</h2>
      <ListaCobrancas lista={lista} />
    </>
  );
}

export default function Financeiro({ searchParams }: PageProps<"/financeiro">) {
  return (
    <>
      <div className="cabecalho">
        <h1 className="titulo">Financeiro</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/financeiro/cobrancas/nova" className="btn-primario">Nova cobrança</Link>
          <Link href="/financeiro/inadimplentes" className="btn-secundario">Inadimplentes</Link>
          <Link href="/financeiro/despesas" className="btn-secundario">Despesas</Link>
          <Link href="/financeiro/relatorio" className="btn-secundario">Relatório</Link>
          <Link href="/financeiro/notas" className="btn-secundario">Notas fiscais</Link>
          <Link href="/financeiro/comissoes" className="btn-secundario">Comissões</Link>
          <Link href="/financeiro/planos" className="btn-secundario">Planos</Link>
          <Link href="/financeiro/configuracoes" className="btn-secundario">Configurações</Link>
        </div>
      </div>
      <Suspense>
        <Conteudo searchParams={searchParams as Promise<Busca>} />
      </Suspense>
    </>
  );
}
