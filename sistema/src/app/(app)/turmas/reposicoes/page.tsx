import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { validadeReposicaoDias } from "@/lib/configuracoes";
import { dataBR } from "@/lib/datas";
import { creditosEmAberto } from "@/lib/reposicoes";
import { validadeAction } from "../actions";
import { FormValidade } from "../formulario";

async function Conteudo() {
  await exigirPermissao("turmas:gerenciar");
  const [creditos, dias] = await Promise.all([creditosEmAberto(db), validadeReposicaoDias(db)]);
  return (
    <>
      {creditos.length === 0 ? (
        <p className="vazio mt-6 max-w-md">Nenhum crédito de reposição em aberto.</p>
      ) : (
        <ul className="lista mt-6 max-w-md">
          {creditos.map((c) => (
            <li key={c.id} className="flex flex-col gap-0.5 px-4 py-3">
              <Link href={`/clientes/${c.clienteId}`} className="link">
                {c.nome}
              </Link>
              <span className="texto-suave">
                Falta em {dataBR(c.dataFalta)} · {c.turmaOrigem}
              </span>
              <span className="texto-suave">Válido até {dataBR(c.validaAte)}</span>
            </li>
          ))}
        </ul>
      )}
      <h2 className="subtitulo mt-10">Validade</h2>
      <FormValidade action={validadeAction} dias={dias} />
    </>
  );
}

export default function Reposicoes() {
  return (
    <>
      <Link href="/turmas" className="link text-sm">
        ‹ Grade
      </Link>
      <h1 className="titulo">Reposições em aberto</h1>
      <p className="texto-suave mt-1">Para encaixar, abra a aula na grade e escolha a aluna.</p>
      <Suspense>
        <Conteudo />
      </Suspense>
    </>
  );
}
