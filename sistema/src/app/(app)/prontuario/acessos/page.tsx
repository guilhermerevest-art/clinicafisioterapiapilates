import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { dataHoraBR } from "@/lib/datas";
import { listarAcessos } from "@/lib/prontuario";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Lista({ searchParams }: { searchParams: Promise<{ cliente?: unknown }> }) {
  await exigirPermissao("prontuario:todos");
  const c = (await searchParams).cliente;
  const clienteId = typeof c === "string" && UUID.test(c) ? c : undefined;
  const lista = await listarAcessos(db, { clienteId, limite: 300 });
  return (
    <>
      {clienteId && (
        <p className="mb-4 text-sm">
          Só de {lista[0]?.clienteNome ?? "uma cliente"}.{" "}
          <Link href="/prontuario/acessos" className="link">
            Ver todos
          </Link>
        </p>
      )}
      {lista.length === 0 ? (
        <p className="vazio">Nenhum acesso registrado.</p>
      ) : (
        <ul className="lista">
          {lista.map((a) => (
            <li key={a.id} className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 px-4 py-3 text-sm">
              <span className="min-w-0">
                <span className="font-medium">{a.usuarioNome}</span> abriu o prontuário de{" "}
                <Link href={`/prontuario/acessos?cliente=${a.clienteId}`} className="font-medium text-dourado-escuro underline-offset-4 hover:underline">
                  {a.clienteNome}
                </Link>
              </span>
              <span className="texto-suave">{dataHoraBR(a.em)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="texto-suave mt-3">Mostra os 300 acessos mais recentes.</p>
    </>
  );
}

export default function Acessos({ searchParams }: PageProps<"/prontuario/acessos">) {
  return (
    <>
      <Link href="/prontuario" className="link text-sm">
        ‹ Pacientes
      </Link>
      <div className="cabecalho">
        <h1 className="titulo">Log de acesso ao prontuário</h1>
      </div>
      <Suspense>
        <Lista searchParams={searchParams as Promise<{ cliente?: unknown }>} />
      </Suspense>
    </>
  );
}
