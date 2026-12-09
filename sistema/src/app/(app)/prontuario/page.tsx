import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { dataBR } from "@/lib/datas";
import { pode } from "@/lib/permissoes";
import { listarPacientes } from "@/lib/prontuario";

async function Lista() {
  const eu = await exigirPermissao("prontuario:ver");
  const lista = await listarPacientes(db, eu);
  if (lista.length === 0) return <p className="vazio mt-6">Nenhum paciente com atendimento ainda.</p>;
  return (
    <ul className="lista mt-6">
      {lista.map((p) => (
        <li key={p.id}>
          <Link prefetch={false} href={`/clientes/${p.id}/prontuario`} className="item-lista justify-between">
            <span className="flex min-w-0 flex-col">
              <span className="font-medium">
                {p.nome}
                {!p.ativo && <span className="selo selo-neutro ml-2">(inativo)</span>}
              </span>
              <span className="texto-suave">{p.ultimoAtendimento ? `Último atendimento: ${dataBR(p.ultimoAtendimento)}` : ""}</span>
            </span>
            {p.pendentes > 0 && (
              <span className="selo selo-ouro">
                {p.pendentes} a registrar
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function Cabecalho() {
  const eu = await exigirPermissao("prontuario:ver");
  const todos = pode(eu.papeis, "prontuario:todos");
  return (
    <div className="cabecalho">
      <div>
        <h1 className="titulo">{todos ? "Pacientes" : "Meus pacientes"}</h1>
        <p className="texto-suave">Prontuários de quem tem ou já teve atendimento{todos ? "" : " com você"}.</p>
      </div>
      {todos && (
        <Link href="/prontuario/acessos" className="btn-secundario">
          Log de acesso
        </Link>
      )}
    </div>
  );
}

export default function Pacientes() {
  return (
    <>
      <Suspense>
        <Cabecalho />
      </Suspense>
      <Suspense>
        <Lista />
      </Suspense>
    </>
  );
}
