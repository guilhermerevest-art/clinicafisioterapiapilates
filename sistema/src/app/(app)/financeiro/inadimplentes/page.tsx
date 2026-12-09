import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { inadimplentes } from "@/lib/cobrancas";
import { reais } from "@/lib/dinheiro";

async function Lista() {
  await exigirPermissao("financeiro:ver");
  const lista = await inadimplentes(db);
  if (lista.length === 0) return <p className="vazio">Ninguém em atraso.</p>;
  const total = lista.reduce((s, i) => s + i.totalCentavos, 0);
  return (
    <>
      <p className="mb-3 text-sm">
        {lista.length} {lista.length === 1 ? "cliente" : "clientes"} · {reais(total)} em atraso
      </p>
      <ul className="lista">
        {lista.map((i) => (
          <li key={i.clienteId}>
            <Link href={`/clientes/${i.clienteId}/financeiro`} className="item-lista justify-between">
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">{i.clienteNome}</span>
                <span className="texto-suave">
                  {i.cobrancas} {i.cobrancas === 1 ? "cobrança" : "cobranças"} · há {i.diasAtraso} {i.diasAtraso === 1 ? "dia" : "dias"}
                </span>
              </span>
              <span className="shrink-0 font-medium tabular-nums text-red-800">{reais(i.totalCentavos)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function Inadimplentes() {
  return (
    <>
      <Link href="/financeiro" className="link text-sm">‹ Financeiro</Link>
      <div className="cabecalho">
        <h1 className="titulo">Inadimplentes</h1>
      </div>
      <Suspense>
        <Lista />
      </Suspense>
    </>
  );
}
