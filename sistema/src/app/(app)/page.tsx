import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { ROTULO_STATUS, type StatusAtendimento } from "@/lib/atendimentos";
import { listarCobrancas } from "@/lib/cobrancas";
import { dataBR, dataPorExtenso, hojeISO } from "@/lib/datas";
import { reavaliacoesPendentes } from "@/lib/evolucao";
import { alunosSumidos, chamadasPendentes, configFaltas, escopoDe, faltasRecentes } from "@/lib/faltas";
import { reais } from "@/lib/dinheiro";
import { experimentaisProximas } from "@/lib/interessados";
import { aniversariantesDaSemana, atendimentosDoDia, aulasDoDia, pacotesAcabando, reposicoesVencendo } from "@/lib/painel";
import { pode } from "@/lib/permissoes";
import { pedidosDeRemarcacao } from "@/lib/whatsapp";
import { seloStatus } from "./agenda/selo-status";
import { BotaoInstalar } from "./botao-instalar";
import { AvisoPendencias, ListaFaltosos, ListaSumidos } from "./faltas/lista";

const nada = Promise.resolve(null);

function Bloco({ titulo, href, rotuloLink, children }: { titulo: string; href?: string; rotuloLink?: string; children: React.ReactNode }) {
  return (
    <section className="cartao flex min-w-0 flex-col p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="subtitulo">{titulo}</h2>
        {href && (
          <Link href={href} className="link text-sm">
            {rotuloLink ?? "Ver tudo"}
          </Link>
        )}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const Vazio = ({ children }: { children: React.ReactNode }) => <p className="texto-suave text-sm">{children}</p>;

async function Painel() {
  const eu = await exigirPermissao("clientes:ver");
  const hoje = hojeISO();
  const p = (a: Parameters<typeof pode>[1]) => pode(eu.papeis, a);
  const escopo = escopoDe(eu);
  const veFaltas = Boolean(escopo.pilates || escopo.fisio);
  const cfg = await configFaltas(db);
  const [aulas, ats, aniversarios, vencidas, pacotes, reposicoes, remarcar, faltas, sumidosTodos, pendencias, reavaliacoes, experimentais] = await Promise.all([
    p("turmas:ver") ? aulasDoDia(db, hoje, p("turmas:gerenciar") ? undefined : eu.id) : nada,
    p("agenda:ver") ? atendimentosDoDia(db, hoje, p("agenda:todas") ? undefined : eu.id) : nada,
    aniversariantesDaSemana(db, hoje, p("clientes:editar") ? undefined : eu.id),
    p("financeiro:ver") ? listarCobrancas(db, { status: "atrasada", origem: "mensalidade" }, hoje) : nada,
    p("pacotes:gerenciar") ? pacotesAcabando(db, hoje) : nada,
    p("turmas:gerenciar") ? reposicoesVencendo(db, hoje) : nada,
    p("whatsapp:gerenciar") ? pedidosDeRemarcacao(db, hoje) : nada,
    veFaltas ? faltasRecentes(db, escopo, hoje, cfg) : nada,
    veFaltas ? alunosSumidos(db, escopo, hoje, cfg) : nada,
    veFaltas ? chamadasPendentes(db, escopo, hoje) : nada,
    reavaliacoesPendentes(db, eu, hoje),
    experimentaisProximas(db, escopo, hoje, 7),
  ]);
  const sumidos = sumidosTodos?.filter((s) => !faltas?.some((f) => f.clienteId === s.clienteId)) ?? null;
  const totalVencido = vencidas?.reduce((s, c) => s + c.saldoCentavos, 0) ?? 0;

  return (
    <>
      <p className="texto-suave mt-1 first-letter:uppercase">{dataPorExtenso(hoje)}</p>
      {remarcar && remarcar.length > 0 && (
        <Link href="/whatsapp" className="aviso-erro mt-4 block max-w-2xl font-medium">
          {remarcar.length === 1 ? "1 paciente pediu" : `${remarcar.length} pacientes pediram`} para remarcar pelo WhatsApp. Ver pedidos
        </Link>
      )}
      {pendencias && <AvisoPendencias itens={pendencias} />}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {faltas && sumidos && (
          <Bloco titulo="Faltaram" href="/faltas" rotuloLink="Ver lista">
            {faltas.length + sumidos.length === 0 && <Vazio>Ninguém faltou nos últimos {cfg.janelaDias} dias.</Vazio>}
            {faltas.length > 0 && <ListaFaltosos itens={faltas.slice(0, 5)} />}
            {sumidos.length > 0 && faltas.length < 5 && (
              <>
                <h3 className={`text-sm font-medium text-tinta/60 ${faltas.length ? "mt-4" : ""}`}>Sem vir há {cfg.sumidoDias} dias</h3>
                <ListaSumidos itens={sumidos.slice(0, 5 - faltas.length)} />
              </>
            )}
            {faltas.length + sumidos.length > 5 && (
              <p className="texto-suave mt-2">
                <Link href="/faltas" className="link">
                  Mais {faltas.length + sumidos.length - 5} na lista de faltas
                </Link>
              </p>
            )}
          </Bloco>
        )}
        {(aulas || ats) && (
          <Bloco titulo="Hoje">
            {(aulas?.length ?? 0) + (ats?.length ?? 0) === 0 && <Vazio>Nada marcado para hoje.</Vazio>}
            {aulas && aulas.length > 0 && (
              <>
                <h3 className="text-sm font-medium text-tinta/60">Pilates</h3>
                <ul className="mt-1 flex flex-col">
                  {aulas.map((a) => (
                    <li key={a.horarioId}>
                      <Link href={`/turmas/aula/${a.horarioId}/${hoje}`} className="flex min-h-11 items-center justify-between gap-3 border-b border-tinta/5 py-1">
                        <span className="min-w-0 break-words">
                          <span className="tabular-nums">{a.inicio.slice(0, 5)}</span> {a.turmaNome}
                        </span>
                        {a.semAula ? (
                          <span className="selo selo-neutro shrink-0">Sem aula</span>
                        ) : (
                          <span className="texto-suave shrink-0 tabular-nums">
                            {a.ocupadas}/{a.capacidade}
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {ats && ats.length > 0 && (
              <>
                <h3 className={`text-sm font-medium text-tinta/60 ${aulas?.length ? "mt-4" : ""}`}>Fisioterapia</h3>
                <ul className="mt-1 flex flex-col">
                  {ats.map((a) => (
                    <li key={a.id}>
                      <Link href={`/agenda/${a.id}`} className="flex min-h-11 items-center justify-between gap-3 border-b border-tinta/5 py-1">
                        <span className="min-w-0 break-words">
                          <span className="tabular-nums">{a.inicio.slice(0, 5)}</span> {a.nome}
                        </span>
                        <span className={`${seloStatus(a.status)} shrink-0`}>{ROTULO_STATUS[a.status as StatusAtendimento]}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Bloco>
        )}

        {experimentais.length > 0 && (
          <Bloco titulo="Aulas experimentais" href={p("interessados:gerenciar") ? "/interessados" : undefined} rotuloLink="Interessados">
            <ul className="flex flex-col">
              {experimentais.map((e) => (
                <li key={e.id}>
                  <Link prefetch={false} href={`/turmas/aula/${e.horarioId}/${e.data}`} className="flex min-h-11 items-center justify-between gap-3 border-b border-tinta/5 py-1">
                    <span className="min-w-0 break-words">{e.nome}</span>
                    <span className={`selo shrink-0 ${e.data === hoje ? "selo-ouro" : "selo-neutro"}`}>
                      {e.data === hoje ? "Hoje" : dataBR(e.data).slice(0, 5)} {e.inicio.slice(0, 5)} · {e.turma}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Bloco>
        )}

        {reavaliacoes.length > 0 && (
          <Bloco titulo="Reavaliações">
            <ul className="flex flex-col">
              {reavaliacoes.slice(0, 8).map((r) => (
                <li key={r.clienteId}>
                  <Link prefetch={false} href={`/clientes/${r.clienteId}/evolucao`} className="flex min-h-11 items-center justify-between gap-3 border-b border-tinta/5 py-1">
                    <span className="min-w-0 break-words">{r.nome}</span>
                    <span className={`selo shrink-0 ${r.proxima <= hoje ? "selo-alerta" : "selo-neutro"}`}>
                      {r.proxima <= hoje ? `Vencida ${dataBR(r.proxima).slice(0, 5)}` : `Até ${dataBR(r.proxima).slice(0, 5)}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {reavaliacoes.length > 8 && <p className="texto-suave mt-2">E mais {reavaliacoes.length - 8}.</p>}
          </Bloco>
        )}

        <Bloco titulo="Aniversários da semana">
          {aniversarios.length === 0 ? (
            <Vazio>Ninguém faz aniversário esta semana.</Vazio>
          ) : (
            <ul className="flex flex-col">
              {aniversarios.map((a) => (
                <li key={a.id}>
                  <Link href={`/clientes/${a.id}`} className="flex min-h-11 items-center justify-between gap-3 border-b border-tinta/5 py-1">
                    <span className="min-w-0 break-words">{a.nome}</span>
                    <span className={`shrink-0 text-sm tabular-nums ${a.dia === hoje ? "font-semibold text-dourado" : "texto-suave"}`}>
                      {a.dia === hoje ? "Hoje" : dataBR(a.dia).slice(0, 5)} · {a.idade} anos
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Bloco>

        {vencidas && (
          <Bloco titulo="Mensalidades vencidas" href="/financeiro/inadimplentes" rotuloLink="Inadimplentes">
            {vencidas.length === 0 ? (
              <Vazio>Nenhuma mensalidade vencida.</Vazio>
            ) : (
              <>
                <p className="text-sm">
                  {vencidas.length} {vencidas.length === 1 ? "mensalidade" : "mensalidades"} · <strong>{reais(totalVencido)}</strong>
                </p>
                <ul className="mt-1 flex flex-col">
                  {vencidas.slice(0, 5).map((c) => (
                    <li key={c.id}>
                      <Link href={`/financeiro/cobrancas/${c.id}`} className="flex min-h-11 items-center justify-between gap-3 border-b border-tinta/5 py-1">
                        <span className="min-w-0 break-words">{c.clienteNome}</span>
                        <span className="texto-suave shrink-0 text-sm tabular-nums">
                          {reais(c.saldoCentavos)} · {c.diasAtraso}d
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Bloco>
        )}

        {pacotes && (
          <Bloco titulo="Pacotes acabando">
            {pacotes.length === 0 ? (
              <Vazio>Nenhum pacote com 2 sessões ou menos.</Vazio>
            ) : (
              <ul className="flex flex-col">
                {pacotes.map((x) => (
                  <li key={x.id}>
                    <Link href={`/clientes/${x.clienteId}`} className="flex min-h-11 items-center justify-between gap-3 border-b border-tinta/5 py-1">
                      <span className="min-w-0 break-words">{x.nome}</span>
                      <span className="selo selo-alerta shrink-0">
                        {x.saldo === 1 ? "1 sessão" : `${x.saldo} sessões`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Bloco>
        )}

        {reposicoes && (
          <Bloco titulo="Reposições vencendo" href="/turmas/reposicoes">
            {reposicoes.length === 0 ? (
              <Vazio>Nenhum crédito vence nos próximos 7 dias.</Vazio>
            ) : (
              <ul className="flex flex-col">
                {reposicoes.map((r) => (
                  <li key={r.id}>
                    <Link href={`/clientes/${r.clienteId}`} className="flex min-h-11 items-center justify-between gap-3 border-b border-tinta/5 py-1">
                      <span className="min-w-0 break-words">{r.nome}</span>
                      <span className="texto-suave shrink-0 text-sm tabular-nums">até {dataBR(r.validaAte).slice(0, 5)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Bloco>
        )}
      </div>
    </>
  );
}

export default function Inicio() {
  return (
    <>
      <h1 className="titulo">Início</h1>
      <Suspense>
        <Painel />
      </Suspense>
      <div className="mt-6 md:hidden">
        <BotaoInstalar className="btn-secundario" />
      </div>
    </>
  );
}
