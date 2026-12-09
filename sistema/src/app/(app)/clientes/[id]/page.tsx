import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarCliente, podeVerCliente } from "@/lib/clientes";
import { dataBR, hojeISO } from "@/lib/datas";
import { reais } from "@/lib/dinheiro";
import { pacotesDoCliente } from "@/lib/pacotes";
import { pode } from "@/lib/permissoes";
import { formatarTelefone } from "@/lib/texto";
import { criarPacoteAction } from "../../agenda/actions";
import { ativoAction, editarAction } from "../actions";
import { Avatar, urlDaFoto } from "../avatar";
import { BotaoAtivo, FormCliente } from "../formulario";
import { FormPacote } from "./pacotes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Dado({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  return (
    <div>
      <dt className="text-tinta/60">{rotulo}</dt>
      <dd className="whitespace-pre-wrap">{valor || "—"}</dd>
    </div>
  );
}

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  const eu = await exigirPermissao("clientes:ver");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  if (!(await podeVerCliente(db, eu, id))) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  const nascimento = c.nascimento ? c.nascimento.split("-").reverse().join("/") : null;
  const verPacotes = pode(eu.papeis, "agenda:ver");
  const pacotes = verPacotes ? await pacotesDoCliente(db, id) : [];
  return (
    <>
      <div className="flex items-center gap-4">
        <Avatar clienteId={c.id} nome={c.nome} temFoto={c.temFoto} fotoEm={c.fotoEm} tamanho={96} />
        <h1 className="min-w-0 break-words font-marca text-3xl">{c.nome}</h1>
      </div>
      <Link href={`/clientes/${id}/horarios`} className="mt-4 inline-flex min-h-11 items-center text-sm underline">
        Cartão de horários
      </Link>
      {pode(eu.papeis, "agenda:ver") && (
        <Link href={`/agenda/novo?clienteId=${id}`} className="inline-flex min-h-11 items-center text-sm underline">
          Agendar atendimento
        </Link>
      )}
      {pode(eu.papeis, "clientes:editar") ? (
        <>
          <FormCliente
            action={editarAction.bind(null, id)}
            inicial={{ ...c, telefone: formatarTelefone(c.telefone) }}
            fotoAtual={c.temFoto && c.fotoEm ? urlDaFoto(c.id, c.fotoEm) : null}
          />
          <BotaoAtivo action={ativoAction.bind(null, id, !c.ativo)} ativo={c.ativo} />
        </>
      ) : (
        <dl className="mt-6 flex max-w-md flex-col gap-3 text-sm">
          <Dado rotulo="Telefone" valor={formatarTelefone(c.telefone)} />
          <Dado rotulo="Data de nascimento" valor={nascimento} />
          <Dado rotulo="Contato de emergência" valor={c.contatoEmergencia} />
          <Dado rotulo="Observações" valor={c.observacoes} />
          <Dado rotulo="Anamnese de Pilates" valor={c.anamnesePilates} />
          <Dado rotulo="Situação" valor={c.ativo ? "Ativo" : "Inativo"} />
        </dl>
      )}
      {verPacotes && (
        <section className="mt-8 max-w-md">
          <h2 className="font-marca text-2xl">Pacotes de fisio</h2>
          {pacotes.length === 0 ? (
            <p className="mt-2 text-sm text-tinta/60">Nenhum pacote</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2 text-sm">
              {pacotes.map((p) => (
                <li key={p.id} className="rounded border border-tinta/20 px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      {p.saldo} de {p.sessoes} sessões restantes
                    </span>
                    <span className="rounded bg-tinta/10 px-2 py-0.5 text-xs">{p.vigente ? "Vigente" : p.inicio > hojeISO() ? "A iniciar" : "Encerrado"}</span>
                  </div>
                  <div className="text-tinta/60">
                    {reais(p.valorCentavos)} · início {dataBR(p.inicio)} · {p.validoAte ? "válido até " + dataBR(p.validoAte) : "sem validade"}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {pode(eu.papeis, "pacotes:gerenciar") && <FormPacote action={criarPacoteAction.bind(null, id)} hoje={hojeISO()} />}
        </section>
      )}
    </>
  );
}

export default function EditarCliente({ params }: PageProps<"/clientes/[id]">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
