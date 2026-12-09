import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { listarUsuarios } from "@/lib/usuarios";

async function Lista() {
  await exigirPermissao("usuarios:gerenciar");
  const lista = await listarUsuarios(db);
  return (
    <ul className="lista mt-6">
      {lista.map((u) => (
        <li key={u.id}>
          <Link href={`/usuarios/${u.id}`} className="item-lista flex-col items-start gap-1">
            <span className="font-medium">
              {u.nome}
              {!u.ativo && <span className="selo selo-neutro ml-2">(inativo)</span>}
            </span>
            <span className="texto-suave">
              {u.email} ·{" "}
              {u.papeis.map((p) => (
                <span key={p} className="selo selo-ouro mr-1">{p}</span>
              ))}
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
      <div className="cabecalho">
        <h1 className="titulo">Usuários</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/usuarios/novo" className="btn-primario">
            Novo usuário
          </Link>
          <Link href="/whatsapp" className="btn-secundario">
            WhatsApp
          </Link>
          <Link href="/lgpd" className="btn-secundario">
            LGPD
          </Link>
        </div>
      </div>
      <Suspense>
        <Lista />
      </Suspense>
    </>
  );
}
