import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { gradeDaSemana } from "@/lib/aulas";
import { dataBR, dataPorExtenso, hojeISO, segundaDaSemana, somarDias } from "@/lib/datas";
import { buscarInteressado, ROTULO_INTERESSE, ROTULO_ORIGEM, ROTULO_STATUS_EXPERIMENTAL, ROTULO_STATUS_INTERESSADO, type Origem } from "@/lib/interessados";
import { formatarTelefone } from "@/lib/texto";
import { FormFinanceiro } from "../../financeiro/form";
import { excluirAction, marcarExperimentalAction, naoSeguiuAction, reabrirAction, statusExperimentalAction } from "../actions";

const NOME_DIA_CURTO = ["", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Aulas com vaga de hoje até o fim da semana que vem. */
async function aulasComVaga(hoje: string) {
  const seg = segundaDaSemana(hoje);
  const [a, b] = await Promise.all([gradeDaSemana(db, seg, {}), gradeDaSemana(db, somarDias(seg, 7), {})]);
  return [...a, ...b]
    .filter((c) => c.data >= hoje && !c.cheia && !c.semAula)
    .sort((x, y) => x.data.localeCompare(y.data) || x.inicio.localeCompare(y.inicio));
}

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermissao("interessados:gerenciar");
  const { id } = await params;
  const i = await buscarInteressado(db, id);
  if (!i) notFound();
  const hoje = hojeISO();
  const caminho = `/interessados/${id}`;
  const aberto = i.status === "novo";
  const temMarcada = i.experimentais.some((e) => e.status === "marcada" && e.data >= hoje);
  const vagas = aberto && !temMarcada ? await aulasComVaga(hoje) : [];
  return (
    <>
      <div className="cabecalho">
        <div className="min-w-0">
          <h1 className="titulo break-words">{i.nome}</h1>
          <p className="texto-suave">
            {ROTULO_INTERESSE[i.interesse as keyof typeof ROTULO_INTERESSE]} · veio por {ROTULO_ORIGEM[i.origem as Origem]} · {formatarTelefone(i.telefone)}
            {!i.aceitaWhatsapp && " · não quer WhatsApp"}
          </p>
        </div>
        <span className={`selo ${i.status === "virou_cliente" ? "selo-ok" : i.status === "nao_seguiu" ? "selo-neutro" : "selo-ouro"}`}>
          {ROTULO_STATUS_INTERESSADO[i.status]}
        </span>
      </div>
      {i.observacao && <p className="cartao p-4 text-sm whitespace-pre-line">{i.observacao}</p>}
      {i.status === "nao_seguiu" && i.motivoNaoSeguiu && <p className="texto-suave mt-2">Motivo: {i.motivoNaoSeguiu}</p>}
      {i.status === "virou_cliente" && i.clienteId && (
        <p className="mt-2">
          <Link href={`/clientes/${i.clienteId}`} className="link">Abrir cadastro de cliente ›</Link>
        </p>
      )}

      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Aula experimental</h2>
        {i.experimentais.length === 0 && <p className="texto-suave">Nenhuma marcada ainda.</p>}
        <ul className="flex flex-col">
          {i.experimentais.map((e) => (
            <li key={e.id} className="border-b border-tinta/5 py-2 last:border-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="capitalize">{dataPorExtenso(e.data)}</span>, {e.inicio.slice(0, 5)} · {e.turma}
                </span>
                <span className={`selo ${e.status === "veio" ? "selo-ok" : e.status === "faltou" ? "selo-alerta" : e.status === "marcada" ? "selo-ouro" : "selo-neutro"}`}>
                  {ROTULO_STATUS_EXPERIMENTAL[e.status]}
                </span>
              </div>
              {e.status === "marcada" && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {e.data <= hoje && (
                    <>
                      <FormFinanceiro action={statusExperimentalAction.bind(null, e.id, "veio", caminho)} campos={[]} botao="Veio" classeBotao="btn-secundario" className="flex" />
                      <FormFinanceiro action={statusExperimentalAction.bind(null, e.id, "faltou", caminho)} campos={[]} botao="Faltou" classeBotao="btn-secundario" className="flex" />
                    </>
                  )}
                  <FormFinanceiro action={statusExperimentalAction.bind(null, e.id, "cancelada", caminho)} campos={[]} botao="Desmarcar" classeBotao="btn-secundario" className="flex" />
                </div>
              )}
            </li>
          ))}
        </ul>
        {aberto && !temMarcada && (
          <div className="mt-4 border-t border-tinta/10 pt-4">
            {vagas.length === 0 ? (
              <p className="texto-suave">Nenhuma aula de Pilates com vaga até o fim da semana que vem.</p>
            ) : (
              <FormFinanceiro
                action={marcarExperimentalAction.bind(null, id)}
                botao="Marcar aula experimental"
                ok="Aula experimental marcada."
                campos={[
                  {
                    nome: "aula",
                    rotulo: "Aula com vaga",
                    tipo: "selecao",
                    obrigatorio: true,
                    ajuda: i.aceitaWhatsapp ? "Na véspera, às 18h, sai um lembrete pelo WhatsApp." : "Não quer WhatsApp: avise por outro meio.",
                    opcoes: vagas.map((v) => ({
                      valor: `${v.horarioId}|${v.data}`,
                      rotulo: `${NOME_DIA_CURTO[v.diaSemana]} ${dataBR(v.data).slice(0, 5)} ${v.inicio.slice(0, 5)} · ${v.turmaNome} (${v.capacidade - v.ocupadas} ${v.capacidade - v.ocupadas === 1 ? "vaga" : "vagas"})`,
                    })),
                  },
                ]}
              />
            )}
          </div>
        )}
      </section>

      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Desfecho</h2>
        {aberto ? (
          <>
            <p className="texto-suave">Se decidiu começar, crie o cadastro de cliente já com nome e telefone preenchidos.</p>
            <Link href={`/clientes/novo?interessado=${id}`} className="btn-primario mt-3">Virou cliente</Link>
            <div className="mt-4 border-t border-tinta/10 pt-4">
              <FormFinanceiro
                action={naoSeguiuAction.bind(null, id)}
                botao="Não seguiu"
                classeBotao="btn-secundario"
                campos={[{ nome: "motivo", rotulo: "Motivo (opcional)", ajuda: "Ex.: preço, horário, distância." }]}
              />
            </div>
          </>
        ) : i.status === "nao_seguiu" ? (
          <form action={reabrirAction.bind(null, id)}>
            <button type="submit" className="btn-secundario">Voltou a procurar: reabrir</button>
          </form>
        ) : (
          <p className="texto-suave">Virou cliente.</p>
        )}
        {i.status !== "virou_cliente" && (
          <div className="mt-4 border-t border-tinta/10 pt-4">
            <p className="texto-suave">Apagar agora os dados desta pessoa (a pedido dela, por exemplo).</p>
            <FormFinanceiro action={excluirAction.bind(null, id)} campos={[]} botao="Apagar dados" classeBotao="btn-secundario mt-2" className="flex" />
          </div>
        )}
      </section>
    </>
  );
}

export default function Interessado({ params }: PageProps<"/interessados/[id]">) {
  return (
    <>
      <Link href="/interessados" className="link text-sm">‹ Interessados</Link>
      <Suspense>
        <Conteudo params={params} />
      </Suspense>
    </>
  );
}
