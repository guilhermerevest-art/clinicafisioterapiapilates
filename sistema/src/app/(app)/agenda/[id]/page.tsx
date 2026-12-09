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
  STATUS_ATENDIMENTO,
  type StatusAtendimento,
} from "@/lib/atendimentos";
import { buscarCliente } from "@/lib/clientes";
import { dataPorExtenso, minutos } from "@/lib/datas";
import { pacotesDoCliente } from "@/lib/pacotes";
import { Avatar } from "../../clientes/avatar";
import { mudarStatusAction, reagendarAction } from "../actions";
import { mensagemSegura } from "../erros";
import { FormReagendar } from "../status";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Conteudo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: unknown }> }) {
  const eu = await exigirPermissao("agenda:ver");
  const { id } = await params;
  const erro = mensagemSegura((await searchParams).erro);
  if (!UUID.test(id)) notFound();
  const a = await buscarAtendimento(db, id);
  if (!a || !podeAcessarAtendimento(eu, a)) notFound();
  const [c, pacotes] = await Promise.all([buscarCliente(db, a.clienteId), pacotesDoCliente(db, a.clienteId)]);
  const pacote = a.pacoteId ? pacotes.find((p) => p.id === a.pacoteId) : undefined;
  const inicio = a.inicio.slice(0, 5);
  const fim = a.fim.slice(0, 5);
  const reagendavel = a.status === "agendado" || a.status === "confirmado";

  return (
    <>
      <Link href={`/agenda?semana=${a.data}`} className="inline-flex min-h-11 items-center text-sm underline">
        ‹ Agenda
      </Link>
      <div className="flex items-center gap-4">
        {c && <Avatar clienteId={c.id} nome={c.nome} temFoto={c.temFoto} fotoEm={c.fotoEm} tamanho={64} />}
        <h1 className="min-w-0 break-words font-marca text-3xl">{a.clienteNome}</h1>
      </div>
      <Link href={`/clientes/${a.clienteId}`} className="inline-flex min-h-11 items-center text-sm underline">
        Ficha da cliente
      </Link>
      <dl className="mt-2 flex max-w-md flex-col gap-1 text-sm">
        <div><dt className="inline text-tinta/60">Profissional: </dt><dd className="inline">{a.profissionalNome}</dd></div>
        <div><dt className="inline text-tinta/60">Data: </dt><dd className="inline">{dataPorExtenso(a.data)}</dd></div>
        <div><dt className="inline text-tinta/60">Horário: </dt><dd className="inline">{inicio}–{fim}</dd></div>
        <div><dt className="inline text-tinta/60">Tipo: </dt><dd className="inline">{ROTULO_TIPO[a.tipo as keyof typeof ROTULO_TIPO]}</dd></div>
        <div><dt className="inline text-tinta/60">Status: </dt><dd className="inline font-medium">{ROTULO_STATUS[a.status as StatusAtendimento]}</dd></div>
        {a.observacao && <div className="whitespace-pre-wrap"><dt className="inline text-tinta/60">Observação: </dt><dd className="inline">{a.observacao}</dd></div>}
      </dl>
      {pacote && (
        <p className="mt-3 text-sm">
          Descontado do pacote: {pacote.saldo} de {pacote.sessoes} sessões restantes
        </p>
      )}
      {!a.pacoteId && a.tipo === "sessao" && a.status === "realizado" && <p className="mt-3 text-sm">Avulso</p>}

      {erro && (
        <p role="alert" className="mt-4 max-w-md rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {erro}
        </p>
      )}
      <h2 className="mt-6 font-marca text-2xl">Status</h2>
      <div className="mt-3 grid max-w-md grid-cols-2 gap-2">
        {STATUS_ATENDIMENTO.map((s) => (
          <form key={s} action={mudarStatusAction.bind(null, id, s)}>
            <button
              type="submit"
              disabled={a.status === s}
              aria-pressed={a.status === s}
              className={`min-h-11 w-full rounded border px-2 text-sm font-medium disabled:opacity-60 ${
                a.status === s ? "border-dourado bg-dourado text-white" : "border-tinta/30 bg-white hover:bg-tinta/5"
              }`}
            >
              {ROTULO_STATUS[s]}
            </button>
          </form>
        ))}
      </div>

      {reagendavel && (
        <>
          <h2 className="mt-8 font-marca text-2xl">Reagendar</h2>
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
      <Conteudo params={params} searchParams={searchParams as Promise<{ erro?: unknown }>} />
    </Suspense>
  );
}
