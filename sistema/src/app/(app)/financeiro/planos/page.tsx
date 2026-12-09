import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { descricaoValor, listarPlanos, ROTULO_SERVICO, ROTULO_TIPO_PLANO, type TipoPlano } from "@/lib/planos";
import { criarPlanoAction, planoAtivoAction } from "../actions";
import { FormFinanceiro } from "../form";
import { camposPlano } from "./campos";

async function Lista() {
  await exigirPermissao("financeiro:ver");
  const lista = await listarPlanos(db, { incluirInativos: true });
  if (lista.length === 0) return <p className="vazio">Nenhum plano cadastrado.</p>;
  return (
    <ul className="lista">
      {lista.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href={`/financeiro/planos/${p.id}`} className="min-w-0 flex-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado-escuro">
            <span className="block font-medium">
              {p.nome}
              {!p.ativo && <span className="selo selo-neutro ml-2">inativo</span>}
            </span>
            <span className="texto-suave block">
              {ROTULO_TIPO_PLANO[p.tipo as TipoPlano]} · {descricaoValor(p)}
              {p.vezesSemana ? ` · ${p.vezesSemana}x/semana` : ""}
              {p.sessoes ? ` · ${p.sessoes} sessões` : ""}
              {p.servico ? ` · ${ROTULO_SERVICO[p.servico as keyof typeof ROTULO_SERVICO]}` : ""}
            </span>
          </Link>
          <form action={planoAtivoAction.bind(null, p.id, !p.ativo)}>
            <button type="submit" className="btn-secundario">{p.ativo ? "Desativar" : "Ativar"}</button>
          </form>
        </li>
      ))}
    </ul>
  );
}

export default function Planos() {
  return (
    <>
      <Link href="/financeiro" className="link text-sm">‹ Financeiro</Link>
      <div className="cabecalho">
        <h1 className="titulo">Planos</h1>
      </div>
      <p className="texto-suave mb-4">
        Mudar o preço aqui não muda o que a cliente já contratou. O preço dos planos avulsos de consulta e sessão é cobrado
        sozinho quando um atendimento sem pacote fica como realizado.
      </p>
      <Suspense>
        <Lista />
      </Suspense>
      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Novo plano</h2>
        <FormFinanceiro action={criarPlanoAction} botao="Criar plano" ok="Plano criado." className="formulario mt-3" campos={camposPlano()} />
      </section>
    </>
  );
}
