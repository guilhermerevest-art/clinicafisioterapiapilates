import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { gradeDaSemana, type CelulaGrade } from "@/lib/aulas";
import { dataBR, dataReal, hojeISO, segundaDaSemana, somarDias } from "@/lib/datas";
import { ROTULO_DIA } from "@/lib/dias";
import { podeUsarGoogle } from "@/lib/google-agenda";
import { pode } from "@/lib/permissoes";

type Busca = { semana?: string; dia?: string };

const RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado-escuro focus-visible:ring-offset-2 focus-visible:ring-offset-fundo";
const hm = (t: string) => t.slice(0, 5);
const linkAula = (c: CelulaGrade) => `/turmas/aula/${c.horarioId}/${c.data}`;
const botaoSec = "btn-secundario";

function Ocupacao({ c }: { c: CelulaGrade }) {
  return (
    <span className="whitespace-nowrap">
      {c.ocupadas}/{c.capacidade}
      {c.cheia && <strong className="ml-1 text-xs uppercase">cheia</strong>}
    </span>
  );
}

function SemAula({ c, className }: { c: CelulaGrade; className: string }) {
  return (
    <div className={`flex min-h-11 flex-col justify-center cartao bg-tinta/5 text-tinta/60 ${className}`}>
      <span className="text-sm">{c.turmaNome}</span>
      <span className="text-xs">sem aula — {c.semAula}</span>
    </div>
  );
}

async function Grade({ searchParams }: { searchParams: Promise<Busca> }) {
  const eu = await exigirPermissao("turmas:ver");
  const { semana: s, dia: d } = await searchParams;
  const hoje = hojeISO();
  const semana = segundaDaSemana(s && dataReal(s) ? s : hoje);
  // Professora "pura" vê só as turmas dela; nunca passar id vazio (o filtro abriria).
  const celulas = await gradeDaSemana(db, semana, pode(eu.papeis, "turmas:gerenciar") ? {} : { professoraId: eu.id });

  const dias = [1, 2, 3, 4, 5, ...(celulas.some((c) => c.diaSemana === 6) ? [6] : [])];
  const dataDo = (n: number) => somarDias(semana, n - 1);
  const naSemana = (x: string) => dias.some((n) => dataDo(n) === x);
  const dia = d && dataReal(d) && naSemana(d) ? d : naSemana(hoje) ? hoje : semana;
  const faixas = [...new Set(celulas.map((c) => `${hm(c.inicio)}–${hm(c.fim)}`))];
  const faixa = (c: CelulaGrade) => `${hm(c.inicio)}–${hm(c.fim)}`;

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link href={`/turmas?semana=${somarDias(semana, -7)}`} aria-label="Semana anterior" className={botaoSec}>‹</Link>
        <Link href="/turmas" className={botaoSec}>Hoje</Link>
        <Link href={`/turmas?semana=${somarDias(semana, 7)}`} aria-label="Próxima semana" className={botaoSec}>›</Link>
        <span className="texto-suave">
          {dataBR(semana)} a {dataBR(dataDo(dias[dias.length - 1]))}
        </span>
      </div>

      {celulas.length === 0 ? (
        <p className="vazio mt-6">Nenhuma aula nesta semana.</p>
      ) : (
        <>
          {/* Celular: chips dos dias + cartões do dia escolhido. */}
          <div className="md:hidden">
            <nav aria-label="Dias da semana" className={`mt-4 grid gap-1 ${dias.length === 6 ? "grid-cols-6" : "grid-cols-5"}`}>
              {dias.map((n) => (
                <Link
                  key={n}
                  href={`/turmas?semana=${semana}&dia=${dataDo(n)}`}
                  aria-current={dataDo(n) === dia ? "date" : undefined}
                  className={`btn-secundario min-w-0 flex-col gap-0 px-0 text-xs ${
                    dataDo(n) === dia ? "border-escuro bg-escuro text-fundo hover:bg-escuro" : ""
                  }`}
                >
                  <span className="font-medium">{ROTULO_DIA[n]}</span>
                  <span>{dataDo(n).slice(8)}</span>
                </Link>
              ))}
            </nav>
            <ul className="mt-4 flex flex-col gap-2">
              {celulas.filter((c) => c.data === dia).map((c) => (
                <li key={c.horarioId}>
                  {c.semAula ? (
                    <SemAula c={c} className="px-4 py-3" />
                  ) : (
                  <Link
                    href={linkAula(c)}
                    className={`cartao flex min-h-11 items-center justify-between gap-3 px-4 py-3 transition-colors motion-reduce:transition-none ${RING} ${
                      c.cheia ? "border-escuro bg-escuro text-fundo" : "hover:bg-fundo"
                    }`}
                  >
                    <span className="flex flex-col">
                      <span className="font-medium">{faixa(c)}</span>
                      <span className="text-sm">{c.turmaNome}</span>
                    </span>
                    <Ocupacao c={c} />
                  </Link>
                  )}
                </li>
              ))}
              {!celulas.some((c) => c.data === dia) && <li className="vazio">Nenhuma aula neste dia.</li>}
            </ul>
          </div>

          {/* md+: tabela faixa de horário × dia. */}
          <div className="mt-6 hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th className="p-2 text-left font-medium text-tinta/70">Horário</th>
                  {dias.map((n) => (
                    <th key={n} className={`p-2 text-left font-medium ${dataDo(n) === hoje ? "text-dourado-escuro" : ""}`}>
                      {ROTULO_DIA[n]} {dataDo(n).slice(8)}/{dataDo(n).slice(5, 7)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {faixas.map((f) => (
                  <tr key={f} className="border-t border-tinta/10">
                    <th className="whitespace-nowrap p-2 text-left font-medium">{f}</th>
                    {dias.map((n) => (
                      <td key={n} className="p-1 align-top">
                        {celulas
                          .filter((c) => c.diaSemana === n && faixa(c) === f)
                          .map((c) =>
                            c.semAula ? (
                              <SemAula key={c.horarioId} c={c} className="mb-1 px-2 py-1" />
                            ) : (
                            <Link
                              key={c.horarioId}
                              href={linkAula(c)}
                              className={`cartao mb-1 flex min-h-11 items-center justify-between gap-2 px-2 py-1 transition-colors motion-reduce:transition-none ${RING} ${
                                c.cheia ? "border-escuro bg-escuro text-fundo" : "hover:bg-fundo"
                              }`}
                            >
                              <span>{c.turmaNome}</span>
                              <Ocupacao c={c} />
                            </Link>
                            ),
                          )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

async function LinksAdmin() {
  const eu = await exigirPermissao("turmas:ver");
  const checkins = pode(eu.papeis, "checkin:fazer") && (
    <Link href="/checkins" className={botaoSec}>Check-ins de hoje</Link>
  );
  const google = podeUsarGoogle(eu.papeis) && <Link href="/google-agenda" className={botaoSec}>Google Agenda</Link>;
  if (!pode(eu.papeis, "turmas:gerenciar"))
    return checkins || google ? <div className="flex flex-wrap gap-2">{checkins}{google}</div> : null;
  return (
    <div className="flex flex-wrap gap-2">
      {checkins}
      <Link href="/turmas/lista" className={botaoSec}>Gerenciar turmas</Link>
      <Link href="/turmas/reposicoes" className={botaoSec}>Reposições</Link>
      <Link href="/turmas/feriados" className={botaoSec}>Feriados</Link>
      {google}
    </div>
  );
}

export default function Turmas({ searchParams }: PageProps<"/turmas">) {
  return (
    <>
      <div className="cabecalho">
        <h1 className="titulo">Pilates</h1>
        <Suspense>
          <LinksAdmin />
        </Suspense>
      </div>
      <Suspense>
        <Grade searchParams={searchParams as Promise<Busca>} />
      </Suspense>
    </>
  );
}
