import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarAceite, integro, textoFinal } from "@/lib/aceites";
import { podeVerCliente } from "@/lib/clientes";
import { dataHoraBR } from "@/lib/datas";
import { BotaoImprimir } from "../../horarios/imprimir";

async function Conteudo({ params }: { params: Promise<{ id: string; aceiteId: string }> }) {
  const eu = await exigirPermissao("clientes:editar");
  const { id, aceiteId } = await params;
  const a = await buscarAceite(db, aceiteId);
  if (!a || a.clienteId !== id || !(await podeVerCliente(db, eu, id))) notFound();
  return (
    <>
      <Link href={`/clientes/${id}/documentos`} className="link text-sm print:hidden">‹ Documentos</Link>
      <section className="cartao mt-2 max-w-2xl p-6 print:border-0 print:shadow-none">
        <header className="border-b border-tinta/10 pb-4">
          <p className="font-marca text-2xl">Rute Barcelos</p>
          <p className="texto-suave">Fisioterapia &amp; Pilates</p>
        </header>
        <div className="mt-6 whitespace-pre-wrap break-words text-sm leading-relaxed">{textoFinal(a.texto, a.aceitoEm)}</div>
        <dl className="mt-8 flex flex-col gap-1 border-t border-tinta/10 pt-4 text-xs">
          <p className="font-medium">Registro do aceite eletrônico</p>
          {a.aceitoEm ? (
            <>
              <div><dt className="inline text-tinta/60">Aceito em: </dt><dd className="inline">{dataHoraBR(a.aceitoEm)} (horário de Brasília)</dd></div>
              <div><dt className="inline text-tinta/60">Nome digitado: </dt><dd className="inline">{a.aceitoNome}</dd></div>
              <div><dt className="inline text-tinta/60">IP: </dt><dd className="inline">{a.aceitoIp ?? "não informado"}</dd></div>
              <div className="break-words"><dt className="inline text-tinta/60">Navegador: </dt><dd className="inline">{a.aceitoNavegador ?? "não informado"}</dd></div>
            </>
          ) : (
            <p>Ainda não aceito.</p>
          )}
          <div><dt className="inline text-tinta/60">Enviado em: </dt><dd className="inline">{dataHoraBR(a.criadoEm)}{a.criadoPorNome ? ` por ${a.criadoPorNome}` : ""}</dd></div>
          <div className="break-all"><dt className="inline text-tinta/60">Código de integridade (SHA-256): </dt><dd className="inline font-mono">{a.hash}</dd></div>
          {!integro(a) && <p className="aviso-erro">O texto guardado não confere com o código de integridade.</p>}
        </dl>
      </section>
      <div className="mt-4 print:hidden">
        <BotaoImprimir />
      </div>
    </>
  );
}

export default function Comprovante({ params }: PageProps<"/clientes/[id]/documentos/[aceiteId]">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
