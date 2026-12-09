import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { listarPagamentos, ROTULO_FORMA_RECEBIMENTO, type FormaRecebimento } from "@/lib/cobrancas";
import { dataBR } from "@/lib/datas";
import { reais } from "@/lib/dinheiro";
import { notaDoPagamento, ROTULO_STATUS_NOTA, type StatusNota } from "@/lib/notas-fiscais";
import { responsavelDaClinica } from "@/lib/usuarios";
import { BotaoImprimir } from "../../../clientes/[id]/horarios/imprimir";
import { reciboAction } from "../../../whatsapp/actions";
import { estornarAction } from "../../actions";
import { FormFinanceiro } from "../../form";
import { UUID } from "../../ui";

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermissao("financeiro:ver");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [[p], resp, nota] = await Promise.all([listarPagamentos(db, { id }), responsavelDaClinica(db), notaDoPagamento(db, id)]);
  if (!p) notFound();
  return (
    <>
      <Link href={`/clientes/${p.clienteId}/financeiro`} className="link text-sm print:hidden">‹ Financeiro de {p.clienteNome}</Link>
      <section className="cartao mt-2 max-w-2xl p-6 print:border-tinta/30">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-tinta/10 pb-4">
          <div>
            <p className="font-marca text-2xl">Rute Barcelos</p>
            <p className="texto-suave">Fisioterapia &amp; Pilates</p>
          </div>
          <h1 className="font-marca text-3xl">Recibo</h1>
        </header>
        {p.estornadoEm && (
          <p role="status" className="aviso-erro mt-4">
            Pagamento estornado. Motivo: {p.motivoEstorno}
          </p>
        )}
        <p className="mt-4 leading-relaxed">
          Recebi de <strong>{p.clienteNome}</strong> a quantia de <strong>{reais(p.valorCentavos)}</strong>, em{" "}
          {dataBR(p.data)}, por {ROTULO_FORMA_RECEBIMENTO[p.forma as FormaRecebimento].toLowerCase()}, referente a:
        </p>
        <ul className="mt-3 flex flex-col gap-1 text-sm">
          {p.cobrancas.map((c) => (
            <li key={c.id} className="flex justify-between gap-3 border-b border-dashed border-tinta/10 py-1">
              <span className="min-w-0 break-words">{c.descricao}</span>
              <span className="shrink-0 tabular-nums">{reais(c.valorCentavos)}</span>
            </li>
          ))}
        </ul>
        <footer className="mt-10 text-center text-sm">
          <div className="mx-auto w-64 border-t border-tinta/40 pt-2">
            {resp ? (
              <>
                <p>{resp.nome}</p>
                <p className="texto-suave">Fisioterapeuta · CREFITO {resp.crefito}</p>
              </>
            ) : (
              <p>Rute Barcelos Fisioterapia &amp; Pilates</p>
            )}
          </div>
        </footer>
      </section>
      <div className="mt-4 flex flex-wrap items-start gap-2 print:hidden">
        <BotaoImprimir />
        {!p.estornadoEm && (
          <FormFinanceiro
            action={reciboAction.bind(null, id)}
            campos={[]}
            botao="Enviar pelo WhatsApp"
            ok="Recibo enviado pelo WhatsApp."
            classeBotao="btn-secundario"
            className="flex flex-col gap-2"
          />
        )}
      </div>
      <p className="mt-4 text-sm print:hidden">
        Nota fiscal:{" "}
        {nota ? (
          <>
            {ROTULO_STATUS_NOTA[nota.status as StatusNota]}
            {nota.numero && ` (nº ${nota.numero})`}
            {nota.pdfUrl && (
              <>
                {" · "}
                <a href={nota.pdfUrl} target="_blank" rel="noopener noreferrer" className="link">Abrir PDF</a>
              </>
            )}
          </>
        ) : (
          "ainda não emitida"
        )}
        {" · "}
        <Link href="/financeiro/notas" className="link">Notas fiscais</Link>
      </p>
      {!p.estornadoEm && (
        <details className="mt-6 print:hidden">
          <summary className="link cursor-pointer text-sm">Estornar pagamento</summary>
          <FormFinanceiro
            action={estornarAction.bind(null, id, p.clienteId)}
            botao="Estornar"
            ok="Pagamento estornado. As cobranças voltaram a ficar em aberto."
            classeBotao="btn-perigo"
            className="formulario mt-2"
            campos={[{ nome: "motivo", rotulo: "Motivo", obrigatorio: true, ajuda: "O pagamento não é apagado: fica marcado como estornado." }]}
          />
        </details>
      )}
    </>
  );
}

export default function Recibo({ params }: PageProps<"/financeiro/recibo/[id]">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
