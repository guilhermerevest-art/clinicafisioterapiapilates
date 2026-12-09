import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Marca } from "@/app/marca";
import { db } from "@/db";
import { dataBR, diaDaSemana } from "@/lib/datas";
import { logarErro } from "@/lib/erros-db";
import { buscarPorToken, marcarFeito } from "@/lib/exercicios";

// Página pública (sem login) aberta pelo link do WhatsApp. A URL só tem o token aleatório.
export const metadata: Metadata = { title: "Exercícios para casa", robots: { index: false, follow: false }, referrer: "no-referrer" };

const SIGLA = ["", "S", "T", "Q", "Q", "S", "S", "D"];

async function fiz(token: string) {
  "use server";
  let erro = false;
  try {
    await marcarFeito(db, token);
  } catch (e) {
    erro = true;
    if (!(e instanceof Error && ["Este link expirou", "Link inválido"].includes(e.message))) logarErro("Falha ao marcar exercício feito", e);
  }
  redirect(`/e/${token}${erro ? "?erro=1" : ""}`);
}

async function Conteudo({ params, searchParams }: PageProps<"/e/[token]">) {
  await connection(); // sempre na hora: o "fiz hoje" e a validade mudam
  const { token } = await params;
  const { erro } = (await searchParams) as { erro?: string };
  const p = await buscarPorToken(db, token);
  if (!p) {
    return <p className="aviso-erro">Link inválido ou substituído por um mais novo. Confira a última mensagem ou fale com a clínica.</p>;
  }
  return (
    <>
      <p className="texto-suave">Olá, {p.primeiroNome}!</p>
      <h1 className="subtitulo mt-1">Seus exercícios para casa</h1>
      <p className="texto-suave text-sm">
        Orientados por {p.profissionalNome}, fisioterapeuta, CREFITO {p.profissionalCrefito}.
      </p>

      {p.expirada ? (
        <p className="aviso-erro mt-4">Este link venceu em {dataBR(p.validaAte)}. Fale com a clínica para receber uma nova orientação.</p>
      ) : (
        <>
          {p.orientacoes && <p className="mt-4 whitespace-pre-wrap break-words rounded-lg bg-tinta/5 p-3 text-sm">{p.orientacoes}</p>}
          <ol className="mt-4 flex flex-col gap-3">
            {p.itens.map((i, n) => (
              <li key={i.id} className="rounded-lg border border-tinta/10 p-3">
                <p className="font-medium">
                  {n + 1}. {i.nome}
                </p>
                {i.series && <p className="text-sm">{i.series}</p>}
                {i.descricao && <p className="texto-suave mt-1 whitespace-pre-wrap break-words text-sm">{i.descricao}</p>}
                {i.videoUrl && (
                  <a href={i.videoUrl} target="_blank" rel="noopener noreferrer" className="link mt-2 inline-flex min-h-11 items-center text-sm">
                    Ver vídeo
                  </a>
                )}
              </li>
            ))}
          </ol>
          <p className="texto-suave mt-3 text-sm">Se sentir dor diferente do normal, pare e avise a clínica.</p>

          {erro && (
            <p role="alert" className="aviso-erro mt-4">
              Não foi possível registrar agora. Tente de novo.
            </p>
          )}
          {p.fezHoje ? (
            <p role="status" className="aviso-ok mt-4">
              Registrado: você fez hoje.
            </p>
          ) : (
            <form action={fiz.bind(null, token)} className="mt-4">
              <button type="submit" className="btn-primario w-full">
                Fiz hoje
              </button>
            </form>
          )}
          <div className="mt-4">
            <p className="texto-suave text-sm">Últimos 7 dias</p>
            <ul className="mt-2 grid grid-cols-7 gap-1 text-center text-xs">
              {p.semana.map((d) => (
                <li key={d.data} title={dataBR(d.data)} className={`rounded-md py-2 ${d.fez ? "bg-dourado text-white" : "bg-tinta/5"}`}>
                  <span className="block">{SIGLA[diaDaSemana(d.data)]}</span>
                  <span className="block font-medium">{d.fez ? "✓" : "·"}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="texto-suave mt-4 text-xs">Link válido até {dataBR(p.validaAte)}.</p>
        </>
      )}
    </>
  );
}

export default function ExerciciosPublico(props: PageProps<"/e/[token]">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-fundo px-4 py-12 sm:px-6">
      <Marca />
      <section className="cartao mt-8 w-full max-w-md p-6">
        <Suspense>
          <Conteudo {...props} />
        </Suspense>
      </section>
    </main>
  );
}
