import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import {
  buscarAtendimento,
  DURACOES,
  podeAcessarAtendimento,
  ROTULO_STATUS,
  ROTULO_TIPO,
  sessoesDaSerie,
  STATUS_ATENDIMENTO,
  type StatusAtendimento,
} from "@/lib/atendimentos";
import { buscarCliente } from "@/lib/clientes";
import { dataBR, dataPorExtenso, dataReal, minutos } from "@/lib/datas";
import { pacotesDoCliente } from "@/lib/pacotes";
import { pode } from "@/lib/permissoes";
import { podeVerProntuario, registroDoAtendimento } from "@/lib/prontuario";
import { respostaDoAtendimento } from "@/lib/whatsapp";
import { Avatar } from "../../clientes/avatar";
import { cancelarSerieAction, mudarStatusAction, reagendarAction } from "../actions";
import { mensagemSegura } from "../erros";
import { seloStatus } from "../selo-status";
import { FormReagendar } from "../status";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Busca = { erro?: unknown; serie?: unknown; pulados?: unknown };

async function Conteudo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Busca> }) {
  const eu = await exigirPermissao("agenda:ver");
  const { id } = await params;
  const b = await searchParams;
  const erro = mensagemSegura(b.erro);
  const serieNova = b.serie === "1";
  // Só datas válidas: o resto do parâmetro é ignorado.
  const pulados = typeof b.pulados === "string" ? b.pulados.split(",").filter(dataReal).slice(0, 40) : [];
  if (!UUID.test(id)) notFound();
  const a = await buscarAtendimento(db, id);
  if (!a || !podeAcessarAtendimento(eu, a)) notFound();
  const [c, pacotes, registro, verProntuario, resposta, serie] = await Promise.all([
    buscarCliente(db, a.clienteId),
    pacotesDoCliente(db, a.clienteId),
    registroDoAtendimento(db, a.id),
    podeVerProntuario(db, eu, a.clienteId),
    respostaDoAtendimento(db, a.id, a.data),
    a.serieId ? sessoesDaSerie(db, a.serieId) : Promise.resolve([]),
  ]);
  const seguintesAbertas = serie.filter((s) => s.data >= a.data && (s.status === "agendado" || s.status === "confirmado")).length;
  const podeRegistrar =
    verProntuario && !registro && a.status === "realizado" && eu.papeis.includes("fisioterapeuta") &&
    (a.profissionalId === eu.id || pode(eu.papeis, "prontuario:todos"));
  const pacote = a.pacoteId ? pacotes.find((p) => p.id === a.pacoteId) : undefined;
  const inicio = a.inicio.slice(0, 5);
  const fim = a.fim.slice(0, 5);
  const reagendavel = a.status === "agendado" || a.status === "confirmado";

  return (
    <>
      <Link href={`/agenda?semana=${a.data}`} className="link text-sm">
        ‹ Agenda
      </Link>
      <div className="flex items-center gap-4">
        {c && <Avatar clienteId={c.id} nome={c.nome} temFoto={c.temFoto} fotoEm={c.fotoEm} tamanho={64} />}
        <h1 className="titulo min-w-0">{a.clienteNome}</h1>
      </div>
      <Link href={`/clientes/${a.clienteId}`} className="link text-sm">
        Ficha da cliente
      </Link>
      <dl className="cartao mt-2 flex max-w-md flex-col gap-1 p-4 text-sm">
        <div><dt className="inline text-tinta/60">Profissional: </dt><dd className="inline">{a.profissionalNome}</dd></div>
        <div><dt className="inline text-tinta/60">Data: </dt><dd className="inline">{dataPorExtenso(a.data)}</dd></div>
        <div><dt className="inline text-tinta/60">Horário: </dt><dd className="inline">{inicio}–{fim}</dd></div>
        <div><dt className="inline text-tinta/60">Tipo: </dt><dd className="inline">{ROTULO_TIPO[a.tipo as keyof typeof ROTULO_TIPO]}</dd></div>
        <div><dt className="inline text-tinta/60">Status: </dt><dd className="inline"><span className={seloStatus(a.status)}>{ROTULO_STATUS[a.status as StatusAtendimento]}</span></dd></div>
        {a.observacao && <div className="whitespace-pre-wrap"><dt className="inline text-tinta/60">Observação: </dt><dd className="inline">{a.observacao}</dd></div>}
      </dl>
      {resposta && reagendavel && (
        <p role="status" className={`mt-3 max-w-md ${resposta.resposta === "remarcar" ? "aviso-erro" : "aviso-ok"}`}>
          {resposta.resposta === "remarcar"
            ? "A paciente pediu pelo WhatsApp para remarcar este horário."
            : "A paciente confirmou pelo link do WhatsApp."}
        </p>
      )}
      {pacote && (
        <p className="mt-3 text-sm">
          Descontado do pacote: {pacote.saldo} de {pacote.sessoes} sessões restantes
        </p>
      )}
      {!a.pacoteId && a.tipo === "sessao" && a.status === "realizado" && <p className="mt-3 text-sm">Avulso</p>}

      {verProntuario && (registro || podeRegistrar) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {registro ? (
            <Link prefetch={false} href={`/clientes/${a.clienteId}/prontuario`} className="btn-secundario">
              Ver no prontuário
            </Link>
          ) : (
            <Link href={`/clientes/${a.clienteId}/prontuario/registrar/${a.id}`} className="btn-primario">
              {a.tipo === "consulta" ? "Registrar avaliação" : "Registrar evolução"}
            </Link>
          )}
        </div>
      )}

      {serieNova && (
        <p role="status" className="aviso-ok mt-4 max-w-md">
          {serie.length} sessões marcadas.
          {pulados.length > 0 && ` Não deu para marcar em ${pulados.map((d) => dataBR(d).slice(0, 5)).join(", ")} (conflito na agenda ou feriado).`}
        </p>
      )}
      {serie.length > 0 && (
        <section className="mt-4 max-w-md">
          <h2 className="subtitulo">Sessões desta série</h2>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {serie.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/agenda/${s.id}`}
                  aria-current={s.id === a.id ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center rounded-lg border px-3 ${s.id === a.id ? "border-escuro bg-escuro text-fundo" : "border-tinta/15"} ${s.status === "cancelado" ? "line-through opacity-60" : ""}`}
                >
                  {dataBR(s.data).slice(0, 5)}
                </Link>
              </li>
            ))}
          </ul>
          {seguintesAbertas > 0 && reagendavel && (
            <details className="mt-3">
              <summary className="link cursor-pointer text-sm">Cancelar esta e as próximas ({seguintesAbertas})</summary>
              <form action={cancelarSerieAction.bind(null, id)} className="mt-2">
                <p className="texto-suave text-sm">Só as sessões agendadas ou confirmadas a partir de {dataBR(a.data)} são canceladas.</p>
                <button type="submit" className="btn-perigo mt-2">Cancelar {seguintesAbertas} sessões</button>
              </form>
            </details>
          )}
        </section>
      )}

      {erro && (
        <p role="alert" className="aviso-erro mt-4 max-w-md">
          {erro}
        </p>
      )}
      <h2 className="subtitulo mt-6">Status</h2>
      <div className="mt-3 grid max-w-md grid-cols-2 gap-2">
        {STATUS_ATENDIMENTO.map((s) => (
          <form key={s} action={mudarStatusAction.bind(null, id, s)}>
            <button
              type="submit"
              disabled={a.status === s}
              aria-pressed={a.status === s}
              className={`btn-secundario w-full px-2 ${
                a.status === s ? "border-escuro bg-escuro text-fundo hover:bg-escuro disabled:opacity-100" : ""
              }`}
            >
              {a.status === s && (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4 shrink-0">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              )}
              {ROTULO_STATUS[s]}
            </button>
          </form>
        ))}
      </div>

      {reagendavel && (
        <>
          <h2 className="subtitulo mt-8">Reagendar</h2>
          <FormReagendar
            action={reagendarAction.bind(null, id)}
            inicial={{ data: a.data, inicio, duracaoMin: minutos(fim) - minutos(inicio) }}
            duracoes={DURACOES}
          />
        </>
      )}
    </>
  );
}

export default function Atendimento({ params, searchParams }: PageProps<"/agenda/[id]">) {
  return (
    <Suspense>
      <Conteudo params={params} searchParams={searchParams as Promise<Busca>} />
    </Suspense>
  );
}
