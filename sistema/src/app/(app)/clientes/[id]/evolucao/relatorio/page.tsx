import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarCliente } from "@/lib/clientes";
import { dataBR, hojeISO } from "@/lib/datas";
import { evolucaoDoCliente, podeVerEvolucao, seriesDaEvolucao, veEvolucao } from "@/lib/evolucao";
import { registrarAcesso } from "@/lib/prontuario";
import { Grafico } from "../../../../evolucao/grafico";
import { BotaoImprimir } from "../../horarios/imprimir";
import { CartaoAvaliacao } from "../avaliacao";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  const eu = await exigirPermissao("clientes:ver");
  const { id } = await params;
  if (!UUID.test(id) || !veEvolucao(eu) || !(await podeVerEvolucao(db, eu, id))) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  await registrarAcesso(db, eu.id, id);
  const avs = await evolucaoDoCliente(db, id);
  const series = seriesDaEvolucao(avs);
  return (
    <div className="max-w-3xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/clientes/${id}/evolucao`} className="link text-sm">
          ‹ Avaliações e evolução
        </Link>
        <BotaoImprimir />
      </div>
      <header className="border-b border-tinta/10 pb-4">
        <p className="font-marca text-xl">Rute Barcelos Fisioterapia &amp; Pilates</p>
        <h1 className="titulo mt-2">Relatório de evolução</h1>
        <p className="mt-1">{c.nome}</p>
        <p className="texto-suave">Emitido em {dataBR(hojeISO())}</p>
      </header>
      {avs.length === 0 ? (
        <p className="vazio mt-6">Nenhuma avaliação registrada.</p>
      ) : (
        <>
          {series.length > 0 && (
            <section className="mt-6">
              <h2 className="subtitulo mb-3">Acompanhamento dos testes</h2>
              <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
                {series.map((s) => (
                  <Grafico key={s.chave} serie={s} />
                ))}
              </div>
            </section>
          )}
          <section className="mt-6 flex flex-col gap-4">
            <h2 className="subtitulo">Avaliações</h2>
            {avs.map((a) => (
              <CartaoAvaliacao key={a.id} a={a} />
            ))}
          </section>
        </>
      )}
      <p className="texto-suave mt-8 border-t border-tinta/10 pt-4">
        Este relatório é um registro individual do acompanhamento, de uso pessoal do aluno. Os valores descrevem as medidas feitas em cada
        avaliação e não representam promessa ou garantia de resultado. Documento com dado de saúde: guarde com cuidado.
      </p>
    </div>
  );
}

export default function Relatorio({ params }: PageProps<"/clientes/[id]/evolucao/relatorio">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
