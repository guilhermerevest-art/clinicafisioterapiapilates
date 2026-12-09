import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarCliente, podeVerCliente } from "@/lib/clientes";
import { dataBR, hojeISO } from "@/lib/datas";
import { reais } from "@/lib/dinheiro";
import { podeVerEvolucao } from "@/lib/evolucao";
import { pacotesDoCliente } from "@/lib/pacotes";
import { pode } from "@/lib/permissoes";
import { podeVerProntuario } from "@/lib/prontuario";
import { formatarTelefone } from "@/lib/texto";
import { criarPacoteAction } from "../../agenda/actions";
import { ativoAction, editarAction } from "../actions";
import { Avatar, urlDaFoto } from "../avatar";
import { BotaoAtivo, FormCliente } from "../formulario";
import { Biometria } from "./biometria";
import { FormPacote } from "./pacotes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Dado({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  return (
    <div>
      <dt className="texto-suave">{rotulo}</dt>
      <dd className="whitespace-pre-wrap break-words">{valor || "—"}</dd>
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
  const [pacotes, verProntuario, verEvolucao] = await Promise.all([
    verPacotes ? pacotesDoCliente(db, id) : Promise.resolve([]),
    podeVerProntuario(db, eu, id),
    podeVerEvolucao(db, eu, id),
  ]);
  return (
    <>
      <div className="cabecalho">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar clienteId={c.id} nome={c.nome} temFoto={c.temFoto} fotoEm={c.fotoEm} tamanho={96} />
          <h1 className="titulo min-w-0">{c.nome}</h1>
        </div>
        <div className="flex flex-wrap gap-x-4">
          {verProntuario && (
            <Link prefetch={false} href={`/clientes/${id}/prontuario`} className="link">
              Prontuário
            </Link>
          )}
          {verProntuario && (
            <Link prefetch={false} href={`/clientes/${id}/exercicios`} className="link">
              Exercícios para casa
            </Link>
          )}
          {verEvolucao && (
            <Link prefetch={false} href={`/clientes/${id}/evolucao`} className="link">
              Evolução
            </Link>
          )}
          {pode(eu.papeis, "financeiro:ver") && (
            <Link href={`/clientes/${id}/financeiro`} className="link">
              Financeiro
            </Link>
          )}
          <Link href={`/clientes/${id}/horarios`} className="link">
            Cartão de horários
          </Link>
          {pode(eu.papeis, "clientes:editar") ? (
            <Link href={`/clientes/${id}/documentos`} className="link">
              Documentos
            </Link>
          ) : (
            <Link href={`/clientes/${id}/declaracao`} className="link">
              Declaração
            </Link>
          )}
          {pode(eu.papeis, "usuarios:gerenciar") && (
            <Link href={`/clientes/${id}/lgpd`} className="link">
              Dados e LGPD
            </Link>
          )}
          {pode(eu.papeis, "agenda:ver") && (
            <Link href={`/agenda/novo?clienteId=${id}`} className="link">
              Agendar atendimento
            </Link>
          )}
        </div>
      </div>
      {c.anonimizadoEm && (
        <p role="status" className="mb-4 rounded-lg border border-tinta/20 bg-tinta/5 px-3 py-2 text-sm">
          Dados pessoais apagados a pedido do cliente em {c.anonimizadoEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}. O cadastro não pode mais ser editado.
        </p>
      )}
      {pode(eu.papeis, "clientes:editar") && !c.anonimizadoEm ? (
        <div className="cartao p-4 sm:p-6">
          <FormCliente
            action={editarAction.bind(null, id)}
            inicial={{ ...c, telefone: formatarTelefone(c.telefone) }}
            fotoAtual={c.temFoto && c.fotoEm ? urlDaFoto(c.id, c.fotoEm) : null}
          />
          <BotaoAtivo action={ativoAction.bind(null, id, !c.ativo)} ativo={c.ativo} />
        </div>
      ) : (
        <dl className="cartao grid gap-x-6 gap-y-3 p-4 text-sm sm:grid-cols-2 sm:p-6">
          <Dado rotulo="Telefone" valor={formatarTelefone(c.telefone)} />
          <Dado rotulo="Data de nascimento" valor={nascimento} />
          <Dado rotulo="Contato de emergência" valor={c.contatoEmergencia} />
          <Dado rotulo="Observações" valor={c.observacoes} />
          <Dado rotulo="Anamnese de Pilates" valor={c.anamnesePilates} />
          <Dado rotulo="Situação" valor={c.ativo ? "Ativo" : "Inativo"} />
        </dl>
      )}
      {pode(eu.papeis, "clientes:editar") && !c.anonimizadoEm && (
        <Biometria
          clienteId={c.id}
          cadastrada={c.temBiometria}
          em={c.biometriaConsentimentoEm ? c.biometriaConsentimentoEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null}
          fotoUrl={c.temFoto && c.fotoEm ? urlDaFoto(c.id, c.fotoEm) : null}
        />
      )}
      {verPacotes && (
        <section className="cartao mt-6 p-4 sm:p-6">
          <h2 className="subtitulo">Pacotes de fisio</h2>
          {pacotes.length === 0 ? (
            <p className="vazio mt-2">Nenhum pacote</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2 text-sm">
              {pacotes.map((p) => (
                <li key={p.id} className="rounded-lg border border-tinta/10 px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      {p.saldo} de {p.sessoes} sessões restantes
                    </span>
                    <span className={`selo ${p.vigente ? "selo-ok" : p.inicio > hojeISO() ? "selo-ouro" : "selo-neutro"}`}>{p.vigente ? "Vigente" : p.inicio > hojeISO() ? "A iniciar" : "Encerrado"}</span>
                  </div>
                  <div className="texto-suave">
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
