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
        <p className="mt-6 text-sm text-tinta/70">Nenhum crédito de reposição em aberto.</p>
      ) : (
        <ul className="mt-6 flex max-w-md flex-col divide-y divide-tinta/10 rounded border border-tinta/10 bg-white">
          {creditos.map((c) => (
            <li key={c.id} className="flex flex-col gap-0.5 px-4 py-3">
              <Link href={`/clientes/${c.clienteId}`} className="flex min-h-11 items-center font-medium underline">
                {c.nome}
              </Link>
              <span className="text-sm text-tinta/70">
                Falta em {dataBR(c.dataFalta)} · {c.turmaOrigem}
              </span>
              <span className="text-sm text-tinta/70">Válido até {dataBR(c.validaAte)}</span>
            </li>
          ))}
        </ul>
      )}
      <h2 className="mt-10 font-marca text-2xl">Validade</h2>
      <FormValidade action={validadeAction} dias={dias} />
    </>
  );
}

export default function Reposicoes() {
  return (
    <>
      <Link href="/turmas" className="inline-flex min-h-11 items-center text-sm underline">
        ‹ Grade
      </Link>
      <h1 className="font-marca text-3xl">Reposições em aberto</h1>
      <p className="mt-1 text-sm text-tinta/70">Para encaixar, abra a aula na grade e escolha a aluna.</p>
      <Suspense>
        <Conteudo />
      </Suspense>
    </>
  );
}
