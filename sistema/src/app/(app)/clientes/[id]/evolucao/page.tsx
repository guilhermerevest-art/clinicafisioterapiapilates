import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarCliente } from "@/lib/clientes";
import { dataBR, hojeISO } from "@/lib/datas";
import { evolucaoDoCliente, podeVerEvolucao, prazoReavaliacaoPadrao, seriesDaEvolucao, veEvolucao } from "@/lib/evolucao";
import { pode } from "@/lib/permissoes";
import { registrarAcesso } from "@/lib/prontuario";
import { adendoAvaliacaoAction, prazoClienteAction } from "../../../evolucao/actions";
import { FormAdendoAvaliacao, FormPrazo } from "../../../evolucao/formularios";
import { Grafico } from "../../../evolucao/grafico";
import { CartaoAvaliacao } from "./avaliacao";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  const eu = await exigirPermissao("clientes:ver");
  const { id } = await params;
  if (!UUID.test(id) || !veEvolucao(eu) || !(await podeVerEvolucao(db, eu, id))) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  await registrarAcesso(db, eu.id, id);
  const [avs, padrao] = await Promise.all([evolucaoDoCliente(db, id), prazoReavaliacaoPadrao(db)]);
  const series = seriesDaEvolucao(avs);
  const proxima = avs[0]?.proximaReavaliacao;
  const vencida = proxima && proxima <= hojeISO();
  return (
    <>
      <Link href={`/clientes/${id}?aba=avaliacoes`} className="link text-sm">
        ‹ {c.nome}
      </Link>
      <div className="cabecalho">
        <div className="min-w-0">
          <h1 className="titulo">Avaliações e evolução</h1>
          <p className="texto-suave">{c.nome}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {avs.length > 0 && (
            <Link href={`/clientes/${id}/evolucao/relatorio`} className="btn-secundario">
              Relatório para o aluno
            </Link>
          )}
          <Link href={`/clientes/${id}/evolucao/nova`} className="btn-primario">
            Nova avaliação
          </Link>
        </div>
      </div>
      {proxima && (
        <p className={`mb-4 max-w-2xl ${vencida ? "aviso-erro" : "texto-suave"}`}>
          {vencida ? "Reavaliação vencida desde" : "Próxima reavaliação em"} {dataBR(proxima)}.
        </p>
      )}
      {avs.length === 0 ? (
        <p className="vazio max-w-2xl">Nenhuma avaliação ainda. Comece pela primeira avaliação para acompanhar a evolução.</p>
      ) : (
        <>
          {series.length > 0 && (
            <section className="mb-6">
              <h2 className="subtitulo mb-3">Gráficos</h2>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {series.map((s) => (
                  <Grafico key={s.chave} serie={s} />
                ))}
              </div>
            </section>
          )}
          <div className="flex max-w-2xl flex-col gap-4">
            {avs.map((a) => (
              <CartaoAvaliacao key={a.id} a={a}>
                <FormAdendoAvaliacao action={adendoAvaliacaoAction.bind(null, id, a.id)} />
              </CartaoAvaliacao>
            ))}
          </div>
        </>
      )}
      <section className="mt-10 max-w-md">
        <h2 className="subtitulo">Prazo de reavaliação deste aluno</h2>
        <p className="texto-suave mt-1">Em meses. Deixe vazio para usar o padrão da clínica ({padrao}). Vale a partir da próxima avaliação.</p>
        <div className="mt-3">
          <FormPrazo action={prazoClienteAction.bind(null, id)} meses={c.reavaliacaoMeses ?? null} padrao={padrao} rotulo="Meses" />
        </div>
        {pode(eu.papeis, "prontuario:todos") && (
          <p className="mt-4">
            <Link href="/evolucao/configuracoes" className="link">
              Testes e prazo padrão da clínica
            </Link>
          </p>
        )}
      </section>
    </>
  );
}

export default function Evolucao({ params }: PageProps<"/clientes/[id]/evolucao">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
