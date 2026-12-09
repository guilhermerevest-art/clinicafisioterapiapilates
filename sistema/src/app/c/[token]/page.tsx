import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Marca } from "@/app/marca";
import { db } from "@/db";
import { dataPorExtenso } from "@/lib/datas";
import { logarErro } from "@/lib/erros-db";
import { sincronizarGoogleDepois } from "@/lib/google-depois";
import { buscarConfirmacao, responderConfirmacao } from "@/lib/whatsapp";

// Página pública (sem login) aberta pelo link do lembrete. A URL só tem o token aleatório.
export const metadata: Metadata = { title: "Confirmação", robots: { index: false, follow: false }, referrer: "no-referrer" };

const ERROS: Record<string, string> = {
  "Este link expirou": "expirou",
  "Este link já foi respondido": "respondido",
  "Este horário mudou. Fale com a clínica": "mudou",
};
const TEXTO_ERRO: Record<string, string> = {
  expirou: "Este link expirou.",
  respondido: "Este link já foi respondido.",
  mudou: "Este horário mudou. Fale com a clínica pelo WhatsApp.",
  falhou: "Não foi possível registrar agora. Tente de novo ou fale com a clínica.",
};

async function responder(token: string, resposta: "confirmo" | "remarcar") {
  "use server";
  let erro: string | null = null;
  try {
    await responderConfirmacao(db, token, resposta);
    sincronizarGoogleDepois();
  } catch (e) {
    erro = (e instanceof Error && ERROS[e.message]) || "falhou";
    if (erro === "falhou") logarErro("Falha ao responder confirmação", e);
  }
  redirect(`/c/${token}${erro ? `?erro=${erro}` : ""}`);
}

async function Conteudo({ params, searchParams }: PageProps<"/c/[token]">) {
  await connection(); // página sempre na hora: o link expira e a resposta muda
  const { token } = await params;
  const { erro } = (await searchParams) as { erro?: string };
  const c = await buscarConfirmacao(db, token);
  if (!c) {
    return <p className="aviso-erro">Link inválido. Confira a mensagem ou fale com a clínica.</p>;
  }
  const quando = `${dataPorExtenso(c.data)}, às ${c.hora}`;
  return (
    <>
      <p className="texto-suave">Olá, {c.primeiroNome}!</p>
      <h1 className="subtitulo mt-1">{c.tipo === "aula" ? "Sua aula" : "Seu atendimento"}</h1>
      <p className="mt-2 text-lg">{quando}</p>
      <p className="texto-suave">{c.rotulo}</p>
      {erro && TEXTO_ERRO[erro] && (
        <p role="alert" className="aviso-erro mt-4">
          {TEXTO_ERRO[erro]}
        </p>
      )}
      {c.resposta ? (
        <p role="status" className="aviso-ok mt-4">
          {c.resposta === "confirmo"
            ? "Presença confirmada. Até lá!"
            : c.tipo === "aula"
              ? "Tudo certo, registramos que você não vem. Você ganhou uma reposição: combine o novo horário com a clínica."
              : "Recebemos seu pedido. A clínica vai falar com você para remarcar."}
        </p>
      ) : c.expirada ? (
        <p className="aviso-erro mt-4">Este link expirou. Fale com a clínica pelo WhatsApp.</p>
      ) : c.indisponivel ? (
        <p className="aviso-erro mt-4">Este horário mudou. Fale com a clínica pelo WhatsApp.</p>
      ) : (
        <div className="mt-6 flex flex-col gap-3">
          <form action={responder.bind(null, token, "confirmo")}>
            <button type="submit" className="btn-primario w-full">
              Confirmo
            </button>
          </form>
          <form action={responder.bind(null, token, "remarcar")}>
            <button type="submit" className="btn-secundario w-full">
              {c.tipo === "aula" ? "Não vou poder ir" : "Preciso remarcar"}
            </button>
          </form>
          {c.tipo === "aula" && <p className="texto-suave text-sm">Avisando antes, a falta vira crédito de reposição.</p>}
        </div>
      )}
    </>
  );
}

export default function Confirmar(props: PageProps<"/c/[token]">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-fundo px-4 py-12 sm:px-6">
      <Marca />
      <section className="cartao mt-8 w-full max-w-sm p-6">
        <Suspense>
          <Conteudo {...props} />
        </Suspense>
      </section>
    </main>
  );
}
