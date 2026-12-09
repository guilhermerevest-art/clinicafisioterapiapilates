import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { asaasConfigurado } from "@/lib/asaas";
import { dataBR, hojeISO, somarDias } from "@/lib/datas";
import { reais } from "@/lib/dinheiro";
import { configNota, listarNotas, pagamentosSemNota, ROTULO_STATUS_NOTA, type StatusNota } from "@/lib/notas-fiscais";
import { cancelarNotaAction, emitirNotaAction } from "../actions";
import { FormFinanceiro } from "../form";

const SELO: Record<StatusNota, string> = {
  pendente: "selo-neutro",
  agendada: "selo-ouro",
  autorizada: "selo-ok",
  erro: "selo-alerta",
  cancelando: "selo-neutro",
  cancelada: "selo-neutro line-through",
};

async function Conteudo() {
  await exigirPermissao("financeiro:ver");
  const cfg = await configNota(db);
  const asaas = asaasConfigurado();
  const configurada = !!cfg.servicoNome && !!(cfg.servicoId || cfg.servicoCodigo);
  const [notas, semNota] = await Promise.all([listarNotas(db), pagamentosSemNota(db, cfg.desde ?? somarDias(hojeISO(), -30))]);
  return (
    <>
      {!asaas ? (
        <p className="aviso-erro">O Asaas não está ligado. Sem ele, o sistema não emite notas.</p>
      ) : !configurada ? (
        <p className="aviso-erro">
          Falta configurar o serviço da nota. <Link href="/financeiro/configuracoes" className="underline">Ir para as configurações</Link>
        </p>
      ) : cfg.ligada ? (
        <p className="aviso-ok">Emissão automática ligada desde {cfg.desde ? dataBR(cfg.desde) : "—"}: todo pagamento recebido vira nota.</p>
      ) : (
        <p className="texto-suave">Emissão automática desligada. Dá para emitir à mão abaixo.</p>
      )}

      <section className="mt-6">
        <h2 className="subtitulo">Pagamentos sem nota</h2>
        <p className="texto-suave text-sm">{cfg.ligada ? "Saem sozinhos em alguns minutos (ou no cron das 9h)." : "Dos últimos 30 dias."}</p>
        {semNota.length === 0 ? (
          <p className="vazio mt-2">Nenhum.</p>
        ) : (
          <ul className="lista mt-2">
            {semNota.map((p) => (
              <li key={p.id} className="item-lista flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 flex-col">
                  <Link href={`/financeiro/recibo/${p.id}`} className="font-medium break-words underline-offset-2 hover:underline">{p.clienteNome}</Link>
                  <span className="texto-suave">{dataBR(p.data)} · {reais(p.valorCentavos)}</span>
                </span>
                {asaas && configurada && (
                  <FormFinanceiro action={emitirNotaAction.bind(null, p.id)} campos={[]} botao="Emitir nota" ok="Nota enviada ao Asaas." classeBotao="btn-secundario" className="flex flex-col gap-2" />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="subtitulo">Notas</h2>
        {notas.length === 0 ? (
          <p className="vazio mt-2">Nenhuma nota ainda.</p>
        ) : (
          <ul className="lista mt-2">
            {notas.map((n) => (
              <li key={n.id} className="item-lista flex-col items-stretch gap-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium break-words">{n.clienteNome}</span>
                    <span className="texto-suave">
                      Pagamento de {dataBR(n.pagamentoData)} · {reais(n.valorCentavos)}
                      {n.numero && ` · nº ${n.numero}`}
                    </span>
                  </span>
                  <span className={`selo ${SELO[n.status as StatusNota]}`}>{ROTULO_STATUS_NOTA[n.status as StatusNota]}</span>
                </div>
                {n.erro && <p className="aviso-erro text-sm break-words">{n.erro}</p>}
                {n.pagamentoEstornado && (n.status === "agendada" || n.status === "autorizada") && (
                  <p className="aviso-erro text-sm">O pagamento foi estornado: cancele esta nota.</p>
                )}
                <div className="flex flex-wrap items-start gap-2">
                  {n.pdfUrl && (
                    <a href={n.pdfUrl} target="_blank" rel="noopener noreferrer" className="btn-secundario">Abrir PDF</a>
                  )}
                  {n.status === "erro" && !n.pagamentoEstornado && asaas && configurada && (
                    <FormFinanceiro action={emitirNotaAction.bind(null, n.pagamentoId)} campos={[]} botao="Tentar de novo" ok="Nota enviada ao Asaas." classeBotao="btn-secundario" className="flex flex-col gap-2" />
                  )}
                  {(n.status === "agendada" || n.status === "autorizada" || n.status === "erro" || n.status === "pendente") && asaas && (
                    <details>
                      <summary className="link inline-flex min-h-11 cursor-pointer items-center text-sm">Cancelar nota</summary>
                      <FormFinanceiro action={cancelarNotaAction.bind(null, n.id)} campos={[]} botao="Confirmar cancelamento" ok="Cancelamento pedido ao Asaas." classeBotao="btn-perigo" className="mt-2 flex flex-col gap-2" />
                    </details>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export default function Notas() {
  return (
    <>
      <Link href="/financeiro" className="link text-sm">‹ Financeiro</Link>
      <div className="cabecalho">
        <h1 className="titulo">Notas fiscais</h1>
      </div>
      <Suspense>
        <Conteudo />
      </Suspense>
    </>
  );
}
