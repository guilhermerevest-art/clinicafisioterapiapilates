import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { dataBR, hojeISO, somarDias } from "@/lib/datas";
import { reais } from "@/lib/dinheiro";
import { escopoDe, type Escopo } from "@/lib/faltas";
import { pode } from "@/lib/permissoes";
import { MODELOS, type TipoMensagem } from "@/lib/whatsapp";
import { ROTULO_ORIGEM, type Origem } from "@/lib/interessados";
import {
  frequencia,
  periodoDe,
  relatorioAlunos,
  relatorioFisio,
  relatorioInteressados,
  relatorioPlataformas,
  relatorioWhatsapp,
  type LinhaFrequencia,
  type Periodo,
} from "@/lib/relatorios-gerais";
import { str } from "../financeiro/ui";
import { ABAS, abasDe, percentual, type Aba } from "./abas";

const rotuloTipo = (t: string) => (MODELOS[t as TipoMensagem]?.rotulo ?? t).replace(/ \(.*\)$/, "");

function Numero({ rotulo, valor, detalhe }: { rotulo: string; valor: string | number; detalhe?: string }) {
  return (
    <div className="cartao p-4">
      <p className="texto-suave">{rotulo}</p>
      <p className="font-marca text-3xl tabular-nums">{valor}</p>
      {detalhe && <p className="text-xs text-tinta/60">{detalhe}</p>}
    </div>
  );
}

function Tabela({ titulo, colunas, linhas, vazio = "Nada no período." }: { titulo: string; colunas: string[]; linhas: (string | number)[][]; vazio?: string }) {
  return (
    <section className="cartao mt-6 p-4 sm:p-6">
      <h2 className="subtitulo">{titulo}</h2>
      {linhas.length === 0 ? (
        <p className="texto-suave mt-2">{vazio}</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                {colunas.map((c, i) => (
                  <th key={c} className={`p-2 font-medium text-tinta/70 ${i === 0 ? "text-left" : "text-right"}`}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, j) => (
                <tr key={j} className="border-t border-tinta/10">
                  {l.map((v, i) => (
                    <td key={i} className={`p-2 ${i === 0 ? "text-left" : "text-right tabular-nums whitespace-nowrap"}`}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const linhasFreq = (ls: LinhaFrequencia[]) => ls.map((l) => [l.nome, l.presentes, l.faltas + l.justificadas, percentual(l.taxaPresenca)]);
const COLS_FREQ = ["", "Presenças", "Faltas", "Presença"];

async function Frequencia({ escopo, p }: { escopo: Escopo; p: Periodo }) {
  const f = await frequencia(db, escopo, p);
  if (!f) return null;
  const ordenados = [...f.porHorario].filter((h) => h.taxaPresenca !== null).sort((a, b) => b.taxaPresenca! - a.taxaPresenca!);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Numero rotulo="Presença" valor={percentual(f.total.taxaPresenca)} />
        <Numero rotulo="Presenças" valor={f.total.presentes} />
        <Numero rotulo="Faltas" valor={f.total.faltas + f.total.justificadas} detalhe={f.total.justificadas ? `${f.total.justificadas} com aviso` : undefined} />
        <Numero rotulo="Horário com mais presença" valor={ordenados[0] ? percentual(ordenados[0].taxaPresenca) : "—"} detalhe={ordenados[0]?.nome} />
      </div>
      <Tabela
        titulo="Ocupação das turmas"
        colunas={["Turma", "Alunas", "Vagas", "Ocupação"]}
        linhas={f.ocupacao.map((o) => [`${o.turma} · ${o.professora}`, o.alunas, o.capacidade, percentual(o.taxa)])}
        vazio="Nenhuma turma ativa."
      />
      <Tabela titulo="Por turma" colunas={COLS_FREQ} linhas={linhasFreq(f.porTurma)} />
      <Tabela titulo="Por horário" colunas={COLS_FREQ} linhas={linhasFreq(f.porHorario)} />
      <Tabela titulo="Por aluna (quem mais faltou primeiro)" colunas={COLS_FREQ} linhas={linhasFreq(f.porAluno)} />
    </>
  );
}

async function Fisio({ escopo, p }: { escopo: Escopo; p: Periodo }) {
  const r = await relatorioFisio(db, escopo, p);
  if (!r) return null;
  const t = r.porProfissional.reduce((s, x) => ({ realizados: s.realizados + x.realizados, faltas: s.faltas + x.faltas, cancelados: s.cancelados + x.cancelados }), { realizados: 0, faltas: 0, cancelados: 0 });
  const tf = t.realizados + t.faltas ? Math.round((t.faltas / (t.realizados + t.faltas)) * 1000) / 10 : null;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Numero rotulo="Atendimentos realizados" valor={t.realizados} />
        <Numero rotulo="Faltas" valor={t.faltas} detalhe={`taxa de falta ${percentual(tf)}`} />
        <Numero rotulo="Cancelados" valor={t.cancelados} />
        <Numero rotulo="Sessões de pacote" valor={r.sessoesDePacote} />
      </div>
      {escopo.fisio === true && (
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Numero rotulo="Pacotes vendidos" valor={r.pacotesVendidos} />
          <Numero rotulo="Valor dos pacotes" valor={reais(r.valorPacotesCentavos)} />
        </div>
      )}
      <Tabela
        titulo="Por profissional"
        colunas={["", "Agendados", "Realizados", "Faltas", "Cancelados", "Taxa de falta"]}
        linhas={r.porProfissional.map((x) => [x.nome, x.agendados, x.realizados, x.faltas, x.cancelados, percentual(x.taxaFalta)])}
      />
    </>
  );
}

async function Alunos({ p }: { p: Periodo }) {
  const [r, ri] = await Promise.all([relatorioAlunos(db, p), relatorioInteressados(db, p)]);
  const soma = (k: "novos" | "experimentais" | "vieram" | "viraramClientes") => ri.porOrigem.reduce((s, x) => s + x[k], 0);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Numero rotulo={`Ativas em ${dataBR(p.ate)}`} valor={r.ativosNoFim} />
        <Numero rotulo="Entraram" valor={r.novos.length} />
        <Numero rotulo="Saíram" valor={r.saidas.length} />
        <Numero rotulo="Permanência média" valor={r.permanenciaMediaMeses === null ? "—" : `${r.permanenciaMediaMeses.toLocaleString("pt-BR")} meses`} detalhe="das ativas" />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Numero rotulo="Na lista de espera" valor={r.listaEspera} detalhe="hoje" />
      </div>
      <Tabela titulo="Entraram no Pilates" colunas={["Aluna", "Início"]} linhas={r.novos.map((x) => [x.nome, dataBR(x.inicio)])} />
      <Tabela titulo="Saíram do Pilates" colunas={["Aluna", "Última aula"]} linhas={r.saidas.map((x) => [x.nome, dataBR(x.fim)])} />
      <Tabela titulo="Planos cancelados, por motivo" colunas={["Motivo", "Planos"]} linhas={r.cancelamentos.map((x) => [x.motivo, x.quantidade])} />

      <h2 className="subtitulo mt-10">Interessados e aula experimental</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Numero rotulo="Novos interessados" valor={soma("novos")} />
        <Numero rotulo="Aulas experimentais" valor={soma("experimentais")} detalhe={`${soma("vieram")} vieram`} />
        <Numero rotulo="Viraram clientes" valor={soma("viraramClientes")} />
      </div>
      <Tabela
        titulo="Por origem"
        colunas={["Origem", "Novos", "Experimentais", "Vieram", "Viraram clientes", "Não seguiram"]}
        linhas={ri.porOrigem.map((x) => [ROTULO_ORIGEM[x.origem as Origem] ?? x.origem, x.novos, x.experimentais, x.vieram, x.viraramClientes, x.naoSeguiram])}
      />
      <Tabela titulo="Por que não seguiram" colunas={["Motivo", "Pessoas"]} linhas={ri.motivos.map((x) => [x.motivo, x.quantidade])} />
    </>
  );
}

async function Plataformas({ p }: { p: Periodo }) {
  const ls = await relatorioPlataformas(db, p);
  const nome = { gympass: "Gympass", totalpass: "TotalPass" } as Record<string, string>;
  const soma = (pl: string) => ls.filter((l) => l.plataforma === pl).reduce((s, l) => s + l.checkins, 0);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Numero rotulo="Check-ins Gympass" valor={soma("gympass")} />
        <Numero rotulo="Check-ins TotalPass" valor={soma("totalpass")} />
      </div>
      <p className="texto-suave mt-3">Para conferir o repasse das plataformas. &quot;Validados&quot; são os confirmados no app da plataforma.</p>
      <Tabela
        titulo="Por aluna"
        colunas={["Aluna", "Plataforma", "Check-ins", "Validados"]}
        linhas={ls.map((l) => [l.nome, nome[l.plataforma] ?? l.plataforma, l.checkins, l.validados])}
      />
    </>
  );
}

async function Whatsapp({ p }: { p: Periodo }) {
  const w = await relatorioWhatsapp(db, p);
  const c = w.confirmacoes;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Numero rotulo="Mensagens enviadas" valor={w.porTipo.reduce((s, x) => s + x.enviadas, 0)} />
        <Numero rotulo="Confirmaram" valor={c.confirmou} detalhe={`de ${c.enviadas} lembretes com link`} />
        <Numero rotulo="Pediram para remarcar" valor={c.remarcar} />
        <Numero rotulo="Sem resposta" valor={c.semResposta} />
      </div>
      <Tabela
        titulo="Por tipo de mensagem"
        colunas={["Tipo", "Enviadas", "Falharam"]}
        linhas={w.porTipo.map((x) => [rotuloTipo(x.tipo), x.enviadas, x.falharam])}
      />
    </>
  );
}

function atalhos(hoje: string) {
  const mes = hoje.slice(0, 7);
  const ini = `${mes}-01`;
  const fimAnt = somarDias(ini, -1);
  const iniAnt = `${fimAnt.slice(0, 7)}-01`;
  const tres = (() => {
    const [y, m] = mes.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 3, 1));
    return d.toISOString().slice(0, 10);
  })();
  return [
    { rotulo: "Este mês", de: ini, ate: hoje },
    { rotulo: "Mês passado", de: iniAnt, ate: fimAnt },
    { rotulo: "Últimos 3 meses", de: tres, ate: hoje },
    { rotulo: "Este ano", de: `${hoje.slice(0, 4)}-01-01`, ate: hoje },
  ];
}

async function Conteudo({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const eu = await exigirPermissao("clientes:ver");
  const sp = await searchParams;
  const hoje = hojeISO();
  const escopo = escopoDe(eu);
  const admin = pode(eu.papeis, "financeiro:ver");
  const minhas = abasDe(escopo, admin);
  if (minhas.length === 0) return <p className="vazio">Você não tem relatórios disponíveis.</p>;
  const pedida = str(sp.aba);
  const aba: Aba = minhas.find((a) => a === pedida) ?? minhas[0];
  const p = periodoDe(str(sp.de), str(sp.ate), hoje);
  const q = (x: Partial<{ aba: string; de: string; ate: string }>) =>
    `/relatorios?${new URLSearchParams({ aba, de: p.de, ate: p.ate, ...x })}`;

  return (
    <>
      <nav aria-label="Relatórios" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex gap-2">
          {ABAS.filter((a) => minhas.includes(a.id)).map((a) => (
            <li key={a.id} className="shrink-0">
              <Link href={q({ aba: a.id })} aria-current={a.id === aba ? "page" : undefined} className={a.id === aba ? "btn-primario" : "btn-secundario"}>
                {a.rotulo}
              </Link>
            </li>
          ))}
          {admin && (
            <li className="shrink-0">
              <Link href="/financeiro/relatorio" className="btn-secundario">Financeiro ›</Link>
            </li>
          )}
        </ul>
      </nav>

      <section className="cartao mt-4 p-4">
        <form action="/relatorios" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="aba" value={aba} />
          <label className="flex flex-col text-sm">
            De
            <input type="date" name="de" defaultValue={p.de} className="campo mt-1" required />
          </label>
          <label className="flex flex-col text-sm">
            Até
            <input type="date" name="ate" defaultValue={p.ate} className="campo mt-1" required />
          </label>
          <button type="submit" className="btn-secundario">Ver</button>
          {admin && (
            <a href={`/relatorios/exportar?${new URLSearchParams({ aba, de: p.de, ate: p.ate })}`} className="btn-secundario">
              Baixar CSV
            </a>
          )}
        </form>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {atalhos(hoje).map((a) => (
            <Link key={a.rotulo} href={q({ de: a.de, ate: a.ate })} className="link inline-flex min-h-11 items-center">
              {a.rotulo}
            </Link>
          ))}
        </div>
        <p className="texto-suave mt-1">
          {dataBR(p.de)} a {dataBR(p.ate)}
          {(escopo.pilates !== true && aba === "frequencia") || (escopo.fisio !== true && aba === "fisio") ? " · só os seus números" : ""}
        </p>
      </section>

      <div className="mt-6">
        {aba === "frequencia" && <Frequencia escopo={escopo} p={p} />}
        {aba === "fisio" && <Fisio escopo={escopo} p={p} />}
        {aba === "alunos" && <Alunos p={p} />}
        {aba === "plataformas" && <Plataformas p={p} />}
        {aba === "whatsapp" && <Whatsapp p={p} />}
      </div>
    </>
  );
}

export default function Relatorios({ searchParams }: PageProps<"/relatorios">) {
  return (
    <>
      <div className="cabecalho">
        <h1 className="titulo">Relatórios</h1>
      </div>
      <Suspense>
        <Conteudo searchParams={searchParams as Promise<Record<string, unknown>>} />
      </Suspense>
    </>
  );
}
