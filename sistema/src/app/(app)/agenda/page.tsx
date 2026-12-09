import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { listarAgenda, listarFisioterapeutas, ROTULO_STATUS, type AtendimentoLinha, type StatusAtendimento } from "@/lib/atendimentos";
import { dataBR, dataReal, hojeISO, segundaDaSemana, somarDias } from "@/lib/datas";
import { ROTULO_DIA } from "@/lib/dias";
import { pode } from "@/lib/permissoes";
import { seloStatus } from "./selo-status";

// Parâmetro repetido chega como array: só string vale.
type Busca = { semana?: unknown; dia?: unknown; profissional?: unknown };
const str = (v: unknown) => (typeof v === "string" ? v : undefined);

const rotuloDia = (n: number) => ROTULO_DIA[n] ?? "Dom"; // ROTULO_DIA não tem domingo
const hm =(t: string) => t.slice(0, 5);
const botaoSec = "btn-secundario";
const campo = "entrada";

function Item({ a, mostrarProf, className }: { a: AtendimentoLinha; mostrarProf: boolean; className: string }) {
  const apagado = a.status === "cancelado";
  return (
    <Link
      href={`/agenda/${a.id}`}
      className={`cartao flex min-h-11 min-w-0 break-words flex-col justify-center gap-1 transition-colors hover:bg-fundo focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado-escuro focus-visible:ring-offset-2 focus-visible:ring-offset-fundo motion-reduce:transition-none ${apagado ? "opacity-50" : ""} ${className}`}
    >
      <span className={`font-medium ${apagado ? "line-through" : ""}`}>
        {hm(a.inicio)}–{hm(a.fim)} · {a.clienteNome} · {a.tipo === "sessao" ? "Sessão" : "Consulta"}
      </span>
      <span className="flex flex-wrap items-center gap-x-1 text-xs text-tinta/70">
        <span className={seloStatus(a.status)}>{ROTULO_STATUS[a.status as StatusAtendimento]}</span>
        {mostrarProf && ` · ${a.profissionalNome}`}
      </span>
    </Link>
  );
}

async function Grade({ searchParams }: { searchParams: Promise<Busca> }) {
  const eu = await exigirPermissao("agenda:ver");
  const b = await searchParams;
  const s = str(b.semana);
  const d = str(b.dia);
  const p = str(b.profissional);
  const todas = pode(eu.papeis, "agenda:todas");
  const fisios = todas ? await listarFisioterapeutas(db) : [];
  // Sem agenda:todas o parâmetro é ignorado: nunca chamar listarAgenda sem profissionalId para quem não pode.
  const euFisio = fisios.some((f) => f.id === eu.id);
  const escolhido = !todas ? eu.id : p === "todas" ? "todas" : fisios.find((f) => f.id === p)?.id ?? (euFisio ? eu.id : "todas");

  const hoje = hojeISO();
  const semana = segundaDaSemana(s && dataReal(s) ? s : hoje);
  const atendimentos = await listarAgenda(db, {
    de: semana,
    ate: somarDias(semana, 6),
    ...(escolhido !== "todas" && { profissionalId: escolhido }),
  });

  const dias = [1, 2, 3, 4, 5, ...(atendimentos.some((a) => a.data === somarDias(semana, 5)) ? [6] : []), ...(atendimentos.some((a) => a.data === somarDias(semana, 6)) ? [7] : [])];
  const dataDo = (n: number) => somarDias(semana, n - 1);
  const naSemana = (x: string) => dias.some((n) => dataDo(n) === x);
  const dia = d && dataReal(d) && naSemana(d) ? d : naSemana(hoje) ? hoje : semana;
  const prof = todas ? `&profissional=${escolhido}` : "";
  const href = (sem: string, extra = "") => `/agenda?semana=${sem}${extra}${prof}`;

  return (
    <>
      {todas && (
        <form action="/agenda" className="mt-4 flex max-w-md items-end gap-2">
          <input type="hidden" name="semana" value={semana} />
          <label className="campo min-w-0 flex-1">
            Profissional
            <select name="profissional" defaultValue={escolhido} className={campo}>
              <option value="todas">Todas</option>
              {fisios.map((f) => (
                <option key={f.id} value={f.id}>{f.nome}</option>
              ))}
            </select>
          </label>
          <button type="submit" className={botaoSec}>Ver</button>
        </form>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link href={href(somarDias(semana, -7))} aria-label="Semana anterior" className={botaoSec}>‹</Link>
        <Link href={`/agenda${todas ? `?profissional=${escolhido}` : ""}`} className={botaoSec}>Hoje</Link>
        <Link href={href(somarDias(semana, 7))} aria-label="Próxima semana" className={botaoSec}>›</Link>
        <span className="texto-suave">
          {dataBR(semana)} a {dataBR(dataDo(dias[dias.length - 1]))}
        </span>
      </div>

      {/* Celular: chips dos dias + lista do dia escolhido. */}
      <div className="md:hidden">
        <nav aria-label="Dias da semana" className={`mt-4 grid gap-1 ${dias.length === 5 ? "grid-cols-5" : dias.length === 6 ? "grid-cols-6" : "grid-cols-7"}`}>
          {dias.map((n) => (
            <Link
              key={n}
              href={href(semana, `&dia=${dataDo(n)}`)}
              aria-current={dataDo(n) === dia ? "date" : undefined}
              className={`btn-secundario min-w-0 flex-col gap-0 px-0 text-xs ${
                dataDo(n) === dia ? "border-escuro bg-escuro text-fundo hover:bg-escuro" : ""
              }`}
            >
              <span className="font-medium">{rotuloDia(n)}</span>
              <span>{dataDo(n).slice(8)}</span>
            </Link>
          ))}
        </nav>
        <ul className="mt-4 flex flex-col gap-2">
          {atendimentos.filter((a) => a.data === dia).map((a) => (
            <li key={a.id}>
              <Item a={a} mostrarProf={escolhido === "todas"} className="px-4 py-3" />
            </li>
          ))}
          {!atendimentos.some((a) => a.data === dia) && <li className="vazio">Nenhum atendimento neste dia.</li>}
        </ul>
      </div>

      {/* md+: uma coluna por dia. */}
      <div className="mt-6 hidden gap-2 md:grid" style={{ gridTemplateColumns: `repeat(${dias.length}, minmax(0, 1fr))` }}>
        {dias.map((n) => (
          <section key={n} className="min-w-0">
            <h2 className={`p-2 text-sm font-medium ${dataDo(n) === hoje ? "text-dourado-escuro" : ""}`}>
              {rotuloDia(n)} {dataDo(n).slice(8)}/{dataDo(n).slice(5, 7)}
            </h2>
            <ul className="flex flex-col gap-1">
              {atendimentos.filter((a) => a.data === dataDo(n)).map((a) => (
                <li key={a.id}>
                  <Item a={a} mostrarProf={escolhido === "todas"} className="px-2 py-1 text-sm" />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

async function Links() {
  const eu = await exigirPermissao("agenda:ver");
  return (
    <div className="flex flex-wrap gap-2">
      <Link href="/agenda/novo" className={botaoSec}>Novo atendimento</Link>
      <Link href="/agenda/horarios-vagos" className={botaoSec}>Horários vagos</Link>
      <Link href="/google-agenda" className={botaoSec}>Google Agenda</Link>
      {pode(eu.papeis, "prontuario:ver") && <Link href="/prontuario" className={botaoSec}>{pode(eu.papeis, "prontuario:todos") ? "Pacientes" : "Meus pacientes"}</Link>}
      {pode(eu.papeis, "agenda:todas") && <Link href="/agenda/configuracoes" className={botaoSec}>Configurações</Link>}
    </div>
  );
}

export default function Agenda({ searchParams }: PageProps<"/agenda">) {
  return (
    <>
      <div className="cabecalho">
        <h1 className="titulo">Agenda</h1>
        <Suspense>
          <Links />
        </Suspense>
      </div>
      <Suspense>
        <Grade searchParams={searchParams as Promise<Busca>} />
      </Suspense>
    </>
  );
}
