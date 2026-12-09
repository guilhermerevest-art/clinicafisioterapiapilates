import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { dataBR, hojeISO } from "@/lib/datas";
import { listarInteressados, prazoInteressados, ROTULO_INTERESSE, ROTULO_ORIGEM, ROTULO_STATUS_EXPERIMENTAL, ROTULO_STATUS_INTERESSADO, type Origem } from "@/lib/interessados";
import { pode } from "@/lib/permissoes";
import { formatarTelefone } from "@/lib/texto";
import { FormFinanceiro } from "../financeiro/form";
import { str } from "../financeiro/ui";
import { prazoAction } from "./actions";

async function Conteudo({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const eu = await exigirPermissao("interessados:gerenciar");
  const encerrados = str((await searchParams).ver) === "encerrados";
  const hoje = hojeISO();
  const [lista, prazo] = await Promise.all([listarInteressados(db, { encerrados }, hoje), prazoInteressados(db)]);
  return (
    <>
      <nav aria-label="Filtro" className="flex flex-wrap gap-2">
        <Link href="/interessados" aria-current={!encerrados ? "page" : undefined} className={!encerrados ? "btn-primario" : "btn-secundario"}>
          Em contato
        </Link>
        <Link href="/interessados?ver=encerrados" aria-current={encerrados ? "page" : undefined} className={encerrados ? "btn-primario" : "btn-secundario"}>
          Encerrados
        </Link>
      </nav>

      {lista.length === 0 ? (
        <p className="vazio mt-4">{encerrados ? "Ninguém encerrado." : "Nenhum interessado em contato. Cadastre quem pediu informação ou quer fazer aula experimental."}</p>
      ) : (
        <ul className="lista mt-4">
          {lista.map((i) => (
            <li key={i.id}>
              <Link href={`/interessados/${i.id}`} className="item-lista items-start justify-between">
                <span className="flex min-w-0 flex-col">
                  <span className="break-words font-medium">{i.nome}</span>
                  <span className="texto-suave">
                    {ROTULO_INTERESSE[i.interesse as keyof typeof ROTULO_INTERESSE]} · {ROTULO_ORIGEM[i.origem as Origem]} · {formatarTelefone(i.telefone)}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  {i.proxima ? (
                    <span className="selo selo-ouro">Experimental {dataBR(i.proxima.data).slice(0, 5)} {i.proxima.inicio.slice(0, 5)}</span>
                  ) : i.status !== "novo" ? (
                    <span className={`selo ${i.status === "virou_cliente" ? "selo-ok" : "selo-neutro"}`}>{ROTULO_STATUS_INTERESSADO[i.status]}</span>
                  ) : i.ultimaStatus ? (
                    <span className={`selo ${i.ultimaStatus === "faltou" ? "selo-alerta" : "selo-neutro"}`}>Experimental: {ROTULO_STATUS_EXPERIMENTAL[i.ultimaStatus].toLowerCase()}</span>
                  ) : (
                    <span className="selo selo-neutro">Sem aula marcada</span>
                  )}
                  <span className="text-xs text-tinta/60">desde {dataBR(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(i.criadoEm)).slice(0, 5)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Guarda dos dados (LGPD)</h2>
        <p className="texto-suave">
          Quem não vira cliente é apagado {prazo} dias depois do último movimento (cadastro ou encerramento). Quem vira cliente passa a ter os dados no cadastro de clientes.
        </p>
        {pode(eu.papeis, "usuarios:gerenciar") && (
          <FormFinanceiro
            action={prazoAction}
            campos={[{ nome: "dias", rotulo: "Apagar depois de (dias)", tipo: "numero", padrao: String(prazo), min: 30, max: 730, obrigatorio: true }]}
            botao="Salvar prazo"
            ok="Prazo salvo."
            classeBotao="btn-secundario"
          />
        )}
      </section>
    </>
  );
}

export default function Interessados({ searchParams }: PageProps<"/interessados">) {
  return (
    <>
      <Link href="/clientes" className="link text-sm">‹ Clientes</Link>
      <div className="cabecalho">
        <h1 className="titulo">Interessados</h1>
        <Link href="/interessados/novo" className="btn-primario">Novo interessado</Link>
      </div>
      <Suspense>
        <Conteudo searchParams={searchParams as Promise<Record<string, unknown>>} />
      </Suspense>
    </>
  );
}
