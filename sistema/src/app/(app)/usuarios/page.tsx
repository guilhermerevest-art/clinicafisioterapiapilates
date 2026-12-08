import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { listarUsuarios } from "@/lib/usuarios";

async function Lista() {
  await exigirPermissao("usuarios:gerenciar");
  const lista = await listarUsuarios(db);
  return (
    <ul className="mt-6 divide-y divide-tinta/10 rounded border border-tinta/10 bg-white">
      {lista.map((u) => (
        <li key={u.id}>
          <Link href={`/usuarios/${u.id}`} className="flex flex-col px-4 py-3 hover:bg-fundo">
            <span className="font-medium">
              {u.nome}
              {!u.ativo && <span className="ml-2 text-xs text-tinta/60">(inativo)</span>}
            </span>
            <span className="text-sm text-tinta/70">
              {u.email} · {u.papeis.join(", ")}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Usuarios() {
  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="font-marca text-3xl">Usuários</h1>
        <Link href="/usuarios/novo" className="rounded bg-dourado px-4 py-2 text-sm font-medium text-white hover:bg-dourado-claro">
          Novo usuário
        </Link>
      </div>
      <Suspense>
        <Lista />
      </Suspense>
    </>
  );
}
