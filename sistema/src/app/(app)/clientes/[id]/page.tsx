import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { podeVerAnamnese } from "@/lib/anamnese";
import { buscarCliente, podeVerCliente } from "@/lib/clientes";
import { dataBR, hojeISO } from "@/lib/datas";
import { reais } from "@/lib/dinheiro";
import { podeVerEvolucao } from "@/lib/evolucao";
import { pacotesDoCliente } from "@/lib/pacotes";
import { pode } from "@/lib/permissoes";
import { podeVerProntuario, registrarAcesso } from "@/lib/prontuario";
import { formatarTelefone } from "@/lib/texto";
import { criarPacoteAction } from "../../agenda/actions";
import { ativoAction, editarAction } from "../actions";
import { Avatar, urlDaFoto } from "../avatar";
import { BotaoAtivo, FormCliente } from "../formulario";
import { AbaAnamnese, AbaAvaliacoes, AbaConsentimentos, AbaExercicios, AbaFinanceiro, AbaFisio, AbaPilates, AbaResumo } from "./abas";
import { Biometria } from "./biometria";
import { FormPacote } from "./pacotes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ABAS = [
  ["resumo", "Resumo"],
  ["dados", "Cadastro"],
  ["anamnese", "Anamnese"],
  ["avaliacoes", "Avaliações"],
  ["pilates", "Turma e presenças"],
  ["fisio", "Agenda e pacotes"],
  ["financeiro", "Financeiro"],
  ["exercicios", "Exercícios"],
  ["consentimentos", "Consentimentos"],
] as const;
type Aba = (typeof ABAS)[number][0];

function Dado({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  return (
    <div>
      <dt className="texto-suave">{rotulo}</dt>
      <dd className="whitespace-pre-wrap break-words">{valor || "—"}</dd>
    </div>
  );
}

async function Conteudo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: unknown; versao?: unknown }> }) {
  const eu = await exigirPermissao("clientes:ver");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  if (!(await podeVerCliente(db, eu, id))) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  const sp = await searchParams;
  const [verProntuario, verEvolucao, verAnamnese] = await Promise.all([
    podeVerProntuario(db, eu, id),
    podeVerEvolucao(db, eu, id),
    podeVerAnamnese(db, eu, id),
  ]);
  const verAgenda = pode(eu.papeis, "agenda:ver");
  const visivel: Record<Aba, boolean> = {
    resumo: true,
    dados: true,
    anamnese: verAnamnese,
    avaliacoes: verEvolucao || verProntuario,
    pilates: true,
    fisio: verAgenda,
    financeiro: pode(eu.papeis, "financeiro:ver"),
    exercicios: verProntuario,
    consentimentos: pode(eu.papeis, "usuarios:gerenciar"),
  };
  const pedida = ABAS.find(([k]) => k === sp.aba)?.[0];
  const aba: Aba = pedida && visivel[pedida] ? pedida : "resumo";
  // Dado de saúde: abrir anamnese ou avaliações entra no log de acesso, como o prontuário.
  if (aba === "anamnese" || aba === "avaliacoes") await registrarAcesso(db, eu.id, id);
  const editar = pode(eu.papeis, "clientes:editar") && !c.anonimizadoEm;
  const deQuem = pode(eu.papeis, "agenda:todas") ? undefined : eu.id;
  return (
    <>
      <Link href="/clientes" className="link text-sm">
        ‹ Clientes
      </Link>
      <div className="cabecalho">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar clienteId={c.id} nome={c.nome} temFoto={c.temFoto} fotoEm={c.fotoEm} tamanho={72} />
          <div className="min-w-0">
            <h1 className="titulo break-words">{c.nome}</h1>
            <p className="mt-1 flex flex-wrap gap-2">
              <span className={`selo ${c.ativo ? "selo-ok" : "selo-neutro"}`}>{c.ativo ? "Ativo" : "Inativo"}</span>
              {c.gympassId && <span className="selo selo-neutro">Wellhub</span>}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
        {verProntuario && (
          <Link prefetch={false} href={`/clientes/${id}/prontuario`} className="btn-secundario">
            Prontuário
          </Link>
        )}
        {pode(eu.papeis, "clientes:editar") ? (
          <Link href={`/clientes/${id}/documentos`} className="btn-secundario">
            Documentos
          </Link>
        ) : (
          <Link href={`/clientes/${id}/declaracao`} className="btn-secundario">
            Declaração
          </Link>
        )}
        </div>
      </div>
      {c.anonimizadoEm && (
        <p role="status" className="mb-4 rounded-lg border border-tinta/20 bg-tinta/5 px-3 py-2 text-sm">
          Dados pessoais apagados a pedido do cliente em {c.anonimizadoEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}. O cadastro não pode mais ser editado.
        </p>
      )}
      <nav aria-label="Ficha do cliente" className="-mx-4 mb-4 overflow-x-auto px-4 print:hidden sm:mx-0 sm:px-0">
        <ul className="flex w-max gap-1 border-b border-tinta/10">
          {ABAS.filter(([k]) => visivel[k]).map(([k, rotulo]) => (
            <li key={k}>
              <Link
                href={`/clientes/${id}?aba=${k}`}
                scroll={false}
                aria-current={k === aba ? "page" : undefined}
                className={`-mb-px inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm font-medium ${k === aba ? "border-dourado-escuro text-tinta" : "border-transparent text-tinta/60 hover:text-tinta"}`}
              >
                {rotulo}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {aba === "resumo" && (
        <AbaResumo
          id={id}
          telefone={formatarTelefone(c.telefone)}
          nascimento={c.nascimento}
          ver={{ agenda: verAgenda, agendaDeQuem: deQuem, financeiro: visivel.financeiro, evolucao: verEvolucao }}
        />
      )}
      {aba === "dados" && <AbaDados c={c} editar={editar} />}
      {aba === "anamnese" && <AbaAnamnese id={id} versao={typeof sp.versao === "string" ? sp.versao : undefined} podeEditar={!c.anonimizadoEm} />}
      {aba === "avaliacoes" && <AbaAvaliacoes id={id} verEvolucao={verEvolucao} verProntuario={verProntuario} />}
      {aba === "pilates" && <AbaPilates id={id} />}
      {aba === "fisio" && (
        <AbaFisio id={id} deQuem={deQuem}>
          <Pacotes id={id} gerenciar={pode(eu.papeis, "pacotes:gerenciar")} />
        </AbaFisio>
      )}
      {aba === "financeiro" && <AbaFinanceiro id={id} />}
      {aba === "exercicios" && <AbaExercicios id={id} />}
      {aba === "consentimentos" && <AbaConsentimentos id={id} versaoTermo={c.consentimentoVersao} />}
    </>
  );
}

function AbaDados({ c, editar }: { c: NonNullable<Awaited<ReturnType<typeof buscarCliente>>>; editar: boolean }) {
  const nascimento = c.nascimento ? c.nascimento.split("-").reverse().join("/") : null;
  return (
    <>
      {editar ? (
        <div className="cartao p-4 sm:p-6">
          <FormCliente
            action={editarAction.bind(null, c.id)}
            inicial={{ ...c, telefone: formatarTelefone(c.telefone) }}
            fotoAtual={c.temFoto && c.fotoEm ? urlDaFoto(c.id, c.fotoEm) : null}
          />
          <BotaoAtivo action={ativoAction.bind(null, c.id, !c.ativo)} ativo={c.ativo} />
        </div>
      ) : (
        <dl className="cartao grid gap-x-6 gap-y-3 p-4 text-sm sm:grid-cols-2 sm:p-6">
          <Dado rotulo="Telefone" valor={formatarTelefone(c.telefone)} />
          <Dado rotulo="Data de nascimento" valor={nascimento} />
          <Dado rotulo="Contato de emergência" valor={c.contatoEmergencia} />
          <Dado rotulo="Observações" valor={c.observacoes} />
          <Dado rotulo="Situação" valor={c.ativo ? "Ativo" : "Inativo"} />
        </dl>
      )}
      {editar && (
        <Biometria
          clienteId={c.id}
          cadastrada={c.temBiometria}
          em={c.biometriaConsentimentoEm ? c.biometriaConsentimentoEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null}
          fotoUrl={c.temFoto && c.fotoEm ? urlDaFoto(c.id, c.fotoEm) : null}
        />
      )}
    </>
  );
}

async function Pacotes({ id, gerenciar }: { id: string; gerenciar: boolean }) {
  const pacotes = await pacotesDoCliente(db, id);
  return (
    <section className="cartao p-4 sm:p-6">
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
      {gerenciar && <FormPacote action={criarPacoteAction.bind(null, id)} hoje={hojeISO()} />}
    </section>
  );
}

export default function FichaCliente({ params, searchParams }: PageProps<"/clientes/[id]">) {
  return (
    <Suspense>
      <Conteudo params={params} searchParams={searchParams as Promise<{ aba?: unknown; versao?: unknown }>} />
    </Suspense>
  );
}
