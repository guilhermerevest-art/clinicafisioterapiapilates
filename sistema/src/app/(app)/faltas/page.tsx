import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { limiteReposicoesMes } from "@/lib/configuracoes";
import { alunosSumidos, chamadasPendentes, configFaltas, escopoDe, faltasRecentes } from "@/lib/faltas";
import { pode } from "@/lib/permissoes";
import { FormFinanceiro } from "../financeiro/form";
import { configFaltasAction } from "./actions";
import { AvisoPendencias, ListaFaltosos, ListaSumidos } from "./lista";

async function Conteudo() {
  const eu = await exigirPermissao("clientes:ver");
  const escopo = escopoDe(eu);
  const admin = pode(eu.papeis, "turmas:gerenciar");
  const cfg = await configFaltas(db);
  const [faltas, sumidosTodos, pendencias, limite] = await Promise.all([
    faltasRecentes(db, escopo, undefined, cfg),
    alunosSumidos(db, escopo, undefined, cfg),
    chamadasPendentes(db, escopo),
    admin ? limiteReposicoesMes(db) : Promise.resolve(0),
  ]);
  const sumidos = sumidosTodos.filter((s) => !faltas.some((f) => f.clienteId === s.clienteId));
  return (
    <>
      <AvisoPendencias itens={pendencias} />
      <section className="cartao mt-4 max-w-2xl p-4 sm:p-5">
        <h2 className="subtitulo">Faltaram nos últimos {cfg.janelaDias} dias</h2>
        <p className="texto-suave mt-1">
          Em destaque: {cfg.seguidas} faltas seguidas ou {cfg.noMes} no mês. &quot;Já falei&quot; tira da lista até a próxima falta.
        </p>
        <div className="mt-3">
          {faltas.length ? <ListaFaltosos itens={faltas} /> : <p className="texto-suave">Ninguém faltou nesse período.</p>}
        </div>
      </section>
      {escopo.pilates && (
        <section className="cartao mt-4 max-w-2xl p-4 sm:p-5">
          <h2 className="subtitulo">Sem vir há {cfg.sumidoDias} dias ou mais</h2>
          <p className="texto-suave mt-1">Alunas de Pilates com matrícula ativa e nenhuma presença no período.</p>
          <div className="mt-3">
            {sumidos.length ? <ListaSumidos itens={sumidos} /> : <p className="texto-suave">Nenhuma aluna sumida.</p>}
          </div>
        </section>
      )}
      {admin && (
        <section className="mt-10 max-w-md">
          <h2 className="subtitulo">Configurar alertas</h2>
          <FormFinanceiro
            action={configFaltasAction}
            botao="Salvar"
            ok="Alertas salvos."
            className="formulario mt-4"
            campos={[
              { nome: "janelaDias", rotulo: "Mostrar faltas dos últimos (dias)", tipo: "numero", padrao: String(cfg.janelaDias), min: 1, max: 60, obrigatorio: true },
              { nome: "seguidas", rotulo: "Destacar a partir de quantas faltas seguidas", tipo: "numero", padrao: String(cfg.seguidas), min: 1, max: 20, obrigatorio: true },
              { nome: "noMes", rotulo: "Destacar a partir de quantas faltas no mês", tipo: "numero", padrao: String(cfg.noMes), min: 1, max: 31, obrigatorio: true },
              { nome: "sumidoDias", rotulo: "Aluna sumida depois de quantos dias sem vir", tipo: "numero", padrao: String(cfg.sumidoDias), min: 3, max: 120, obrigatorio: true },
              {
                nome: "limiteReposicoes",
                rotulo: "Reposições por aluna no mês (0 = sem limite)",
                tipo: "numero",
                padrao: String(limite),
                min: 0,
                max: 31,
                obrigatorio: true,
                ajuda: "Falta justificada além do limite não gera crédito de reposição. A validade do crédito fica em Turmas › Reposições.",
              },
            ]}
          />
        </section>
      )}
    </>
  );
}

export default function Faltas() {
  return (
    <>
      <Link href="/" className="link text-sm">
        ‹ Início
      </Link>
      <h1 className="titulo">Faltas</h1>
      <Suspense>
        <Conteudo />
      </Suspense>
    </>
  );
}
