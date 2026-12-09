import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { CENTROS, ROTULO_CENTRO, type Centro } from "@/lib/cobrancas";
import { dataBR, hojeISO } from "@/lib/datas";
import { listarCategorias, listarRecorrentes } from "@/lib/despesas";
import { reais } from "@/lib/dinheiro";
import { categoriaAtivaAction, criarCategoriaAction, criarRecorrenteAction, encerrarRecorrenteAction, renomearCategoriaAction } from "../../despesas-actions";
import { FormFinanceiro } from "../../form";

async function Conteudo() {
  await exigirPermissao("financeiro:ver");
  const [fixas, cats, todas] = await Promise.all([listarRecorrentes(db), listarCategorias(db), listarCategorias(db, true)]);
  return (
    <>
      <h2 className="subtitulo mb-3">Contas fixas</h2>
      <p className="texto-suave mb-3">Geram a conta “a pagar” de cada mês, 30 dias antes do vencimento.</p>
      {fixas.length === 0 ? (
        <p className="vazio">Nenhuma conta fixa.</p>
      ) : (
        <ul className="lista">
          {fixas.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span className="min-w-0">
                <span className="block font-medium">
                  {r.descricao}
                  {!r.ativa && <span className="selo selo-neutro ml-2">encerrada</span>}
                </span>
                <span className="texto-suave block">
                  {reais(r.valorCentavos)} todo dia {r.dia} · {r.categoriaNome} · {ROTULO_CENTRO[r.centroCusto as Centro]} · desde {dataBR(r.inicio)}
                  {r.fim && ` até ${dataBR(r.fim)}`}
                </span>
              </span>
              {r.ativa && (
                <form action={encerrarRecorrenteAction.bind(null, r.id)}>
                  <button type="submit" className="btn-secundario">Encerrar</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      <section className="cartao mt-4 p-4 sm:p-6">
        <h3 className="font-medium">Nova conta fixa</h3>
        <FormFinanceiro
          action={criarRecorrenteAction}
          botao="Criar conta fixa"
          ok="Conta fixa criada."
          className="formulario mt-3"
          campos={[
            { nome: "descricao", rotulo: "Descrição", obrigatorio: true, ajuda: "Ex.: aluguel, internet, contador" },
            { nome: "categoriaId", rotulo: "Categoria", tipo: "selecao", obrigatorio: true, opcoes: [{ valor: "", rotulo: "Escolha..." }, ...cats.map((c) => ({ valor: c.id, rotulo: c.nome }))] },
            { nome: "centroCusto", rotulo: "Centro de custo", tipo: "selecao", padrao: "geral", opcoes: CENTROS.map((c) => ({ valor: c, rotulo: ROTULO_CENTRO[c] })) },
            { nome: "valor", rotulo: "Valor mensal (R$)", tipo: "dinheiro", obrigatorio: true },
            { nome: "dia", rotulo: "Dia do vencimento", tipo: "numero", min: 1, max: 28, obrigatorio: true, padrao: "5" },
            { nome: "inicio", rotulo: "Começa em", tipo: "data", obrigatorio: true, padrao: hojeISO() },
            { nome: "fim", rotulo: "Termina em (opcional)", tipo: "data" },
          ]}
        />
      </section>

      <h2 className="subtitulo mt-8 mb-3">Categorias</h2>
      <ul className="lista">
        {todas.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <details className="min-w-0 flex-1">
              <summary className="cursor-pointer font-medium">
                {c.nome}
                {!c.ativa && <span className="selo selo-neutro ml-2">inativa</span>}
              </summary>
              <FormFinanceiro action={renomearCategoriaAction.bind(null, c.id)} botao="Renomear" ok="Categoria renomeada." classeBotao="btn-secundario" className="formulario mt-2" campos={[{ nome: "nome", rotulo: "Novo nome", obrigatorio: true, padrao: c.nome }]} />
            </details>
            <form action={categoriaAtivaAction.bind(null, c.id, !c.ativa)}>
              <button type="submit" className="btn-secundario">{c.ativa ? "Desativar" : "Ativar"}</button>
            </form>
          </li>
        ))}
      </ul>
      <section className="cartao mt-4 p-4 sm:p-6">
        <FormFinanceiro action={criarCategoriaAction} botao="Criar categoria" ok="Categoria criada." className="formulario" campos={[{ nome: "nome", rotulo: "Nova categoria", obrigatorio: true }]} />
      </section>
    </>
  );
}

export default function Fixas() {
  return (
    <>
      <Link href="/financeiro/despesas" className="link text-sm">‹ Despesas</Link>
      <div className="cabecalho">
        <h1 className="titulo">Contas fixas e categorias</h1>
      </div>
      <Suspense>
        <Conteudo />
      </Suspense>
    </>
  );
}
