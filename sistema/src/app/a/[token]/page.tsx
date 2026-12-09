import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Marca } from "@/app/marca";
import { db } from "@/db";
import { aceitar, buscarAceitePublico } from "@/lib/aceites";
import { dataHoraBR } from "@/lib/datas";
import { logarErro } from "@/lib/erros-db";

// Página pública (sem login) aberta pelo link do WhatsApp: o cliente lê o contrato ou termo e aceita.
export const metadata: Metadata = { title: "Documento para aceite", robots: { index: false, follow: false }, referrer: "no-referrer" };

const ERROS: Record<string, string> = {
  "Link inválido": "invalido",
  "Este documento já foi aceito": "aceito",
  "Este link expirou": "expirou",
  "Marque que leu e concorda": "concordo",
  "Digite seu nome completo": "nome",
};
const TEXTO_ERRO: Record<string, string> = {
  invalido: "Link inválido. Confira a última mensagem ou fale com a clínica.",
  aceito: "Este documento já foi aceito.",
  expirou: "Este link expirou. Peça um novo à clínica.",
  concordo: "Marque a caixa dizendo que leu e concorda.",
  nome: "Digite seu nome completo, como está no cadastro da clínica.",
  falhou: "Não foi possível registrar agora. Tente de novo ou fale com a clínica.",
};

async function confirmar(token: string, f: FormData) {
  "use server";
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip");
  let erro: string | null = null;
  try {
    await aceitar(db, token, { nome: f.get("nome"), concordo: f.get("concordo") === "on", ip, navegador: h.get("user-agent") });
  } catch (e) {
    erro = (e instanceof Error && ERROS[e.message]) || "falhou";
    if (erro === "falhou") logarErro("Falha ao registrar aceite", e);
  }
  redirect(`/a/${token}${erro ? `?erro=${erro}` : ""}`);
}

async function Conteudo({ params, searchParams }: PageProps<"/a/[token]">) {
  await connection(); // sempre na hora: o aceite muda a página
  const { token } = await params;
  const { erro } = (await searchParams) as { erro?: string };
  const d = await buscarAceitePublico(db, token);
  if (!d) return <p className="aviso-erro">{TEXTO_ERRO.invalido}</p>;
  return (
    <>
      <p className="texto-suave">Olá, {d.primeiroNome}!</p>
      <h1 className="subtitulo mt-1">{d.titulo}</h1>
      <div className="mt-4 max-h-[60vh] overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-tinta/10 bg-white p-3 text-sm leading-relaxed" tabIndex={0}>
        {d.texto}
      </div>
      {erro && TEXTO_ERRO[erro] && (
        <p role="alert" className="aviso-erro mt-4">
          {TEXTO_ERRO[erro]}
        </p>
      )}
      {d.aceitoEm ? (
        <p role="status" className="aviso-ok mt-4">
          Aceito em {dataHoraBR(d.aceitoEm)}. Obrigada! Se quiser uma cópia, peça à clínica.
        </p>
      ) : d.expirado ? (
        <p className="aviso-erro mt-4">{TEXTO_ERRO.expirou}</p>
      ) : (
        <form action={confirmar.bind(null, token)} className="formulario mt-4">
          <label className="campo">
            Seu nome completo
            <input name="nome" required autoComplete="name" className="entrada" />
          </label>
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input type="checkbox" name="concordo" required className="caixa mt-1" />
            Li o documento acima e concordo com ele.
          </label>
          <button type="submit" className="btn-primario w-full">Aceitar</button>
          <p className="texto-suave text-xs">Ao aceitar, guardamos a data e a hora, o seu nome e o endereço de internet do aparelho, como comprovante.</p>
        </form>
      )}
    </>
  );
}

export default function AceitePublico(props: PageProps<"/a/[token]">) {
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
