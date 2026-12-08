import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarClientes } from "@/lib/clientes";
import { pode } from "@/lib/permissoes";
import { formatarTelefone } from "@/lib/texto";
import { Avatar } from "./avatar";

async function Lista({ searchParams }: { searchParams: Promise<{ q?: string; inativos?: string }> }) {
  const eu = await exigirPermissao("clientes:ver");
  const { q = "", inativos } = await searchParams;
  // Professora (sem clientes:editar) só vê as próprias alunas; nunca passar id vazio.
  const professoraId = pode(eu.papeis, "clientes:editar") ? undefined : eu.id;
  const lista = await buscarClientes(db, { busca: q, incluirInativos: inativos === "1", professoraId });
  return (
    <>
      <form className="mt-6 flex flex-wrap items-center gap-3">
        <input
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Buscar por nome ou telefone"
          className="w-72 rounded border border-tinta/20 bg-white px-3 py-2 outline-none focus:border-dourado"
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="inativos" value="1" defaultChecked={inativos === "1"} />
          Mostrar inativos
        </label>
        <button type="submit" className="rounded border border-tinta/30 px-4 py-2 text-sm hover:bg-tinta/5">
          Buscar
        </button>
      </form>
      {lista.length === 0 ? (
        <p className="mt-6 text-sm text-tinta/70">Nenhum cliente encontrado.</p>
      ) : (
        <ul className="mt-6 divide-y divide-tinta/10 rounded border border-tinta/10 bg-white">
          {lista.map((c) => {
            const conteudo = (
              <>
                <Avatar clienteId={c.id} nome={c.nome} temFoto={c.temFoto} fotoEm={c.fotoEm} tamanho={40} />
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">
                    {c.nome}
                    {!c.ativo && <span className="ml-2 text-xs text-tinta/60">(inativo)</span>}
                  </span>
                  <span className="text-sm text-tinta/70">{formatarTelefone(c.telefone)}</span>
                </span>
              </>
            );
            return (
              <li key={c.id}>
                <Link href={`/clientes/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-fundo">
                  {conteudo}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

async function BotaoNovo() {
  const eu = await exigirPermissao("clientes:ver");
  if (!pode(eu.papeis, "clientes:editar")) return null;
  return (
    <Link href="/clientes/novo" className="rounded bg-dourado px-4 py-2 text-sm font-medium text-white hover:bg-dourado-claro">
      Novo cliente
    </Link>
  );
}

export default function Clientes({ searchParams }: PageProps<"/clientes">) {
  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="font-marca text-3xl">Clientes</h1>
        <Suspense>
          <BotaoNovo />
        </Suspense>
      </div>
      <Suspense>
        <Lista searchParams={searchParams as Promise<{ q?: string; inativos?: string }>} />
      </Suspense>
    </>
  );
}
