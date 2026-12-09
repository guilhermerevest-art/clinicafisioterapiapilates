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
          className="entrada sm:w-72"
        />
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" name="inativos" value="1" defaultChecked={inativos === "1"} className="caixa" />
          Mostrar inativos
        </label>
        <button type="submit" className="btn-secundario">
          Buscar
        </button>
      </form>
      {lista.length === 0 ? (
        <p className="vazio mt-6">Nenhum cliente encontrado.</p>
      ) : (
        <ul className="lista mt-6">
          {lista.map((c) => {
            const conteudo = (
              <>
                <Avatar clienteId={c.id} nome={c.nome} temFoto={c.temFoto} fotoEm={c.fotoEm} tamanho={40} />
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">
                    {c.nome}
                    {!c.ativo && <span className="selo selo-neutro ml-2">(inativo)</span>}
                  </span>
                  <span className="texto-suave">{formatarTelefone(c.telefone)}</span>
                </span>
              </>
            );
            return (
              <li key={c.id}>
                <Link href={`/clientes/${c.id}`} className="item-lista">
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
  return (
    <span className="flex flex-wrap gap-2">
      {pode(eu.papeis, "interessados:gerenciar") && (
        <Link href="/interessados" className="btn-secundario">
          Interessados
        </Link>
      )}
      {pode(eu.papeis, "clientes:editar") && (
        <Link href="/clientes/novo" className="btn-primario">
          Novo cliente
        </Link>
      )}
    </span>
  );
}

export default function Clientes({ searchParams }: PageProps<"/clientes">) {
  return (
    <>
      <div className="cabecalho">
        <h1 className="titulo">Clientes</h1>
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
