import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { alunasDaAula, vagasNaData } from "@/lib/aulas";
import { semAula } from "@/lib/feriados";
import { experimentaisDaAula, ROTULO_STATUS_EXPERIMENTAL } from "@/lib/interessados";
import { dataBR, dataPorExtenso, dataReal, diaDaSemana, hojeISO, segundaDaSemana } from "@/lib/datas";
import { matriculasVigentes, ROTULO_FORMA } from "@/lib/matriculas";
import { buscarClientes } from "@/lib/clientes";
import { pode } from "@/lib/permissoes";
import { creditosEmAberto } from "@/lib/reposicoes";
import { buscarHorario, podeAcessarTurma } from "@/lib/turmas";
import { Avatar } from "../../../../clientes/avatar";
import { desfazerEncaixeAction, encaixarAction, matricularDaAulaAction, presencaAction } from "../../../actions";
import { BotaoAcao, FormEncaixe, FormMatricular } from "../../../formulario";
import { Presenca } from "../../botoes";
import { FormFinanceiro } from "../../../../financeiro/form";
import { statusExperimentalAction } from "../../../../interessados/actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Conteudo({ params }: { params: Promise<{ horarioId: string; data: string }> }) {
  const eu = await exigirPermissao("turmas:ver");
  const { horarioId, data } = await params;
  if (!UUID.test(horarioId) || !dataReal(data)) notFound();
  const h = await buscarHorario(db, horarioId);
  if (!h || diaDaSemana(data) !== h.diaSemana) notFound();
  if (!podeAcessarTurma(eu, h.turma)) forbidden();

  const hoje = hojeISO();
  const admin = pode(eu.papeis, "turmas:gerenciar");
  const verFicha = pode(eu.papeis, "clientes:editar");
  const [alunas, { capacidade, ocupadas, vagas }, bloqueio, experimentais] = await Promise.all([
    alunasDaAula(db, horarioId, data),
    vagasNaData(db, horarioId, data),
    semAula(db, h.turmaId, data),
    experimentaisDaAula(db, horarioId, data),
  ]);
  const caminho = `/turmas/aula/${horarioId}/${data}`;
  const verInteressado = pode(eu.papeis, "interessados:gerenciar");
  const podeEncaixar = !bloqueio && admin && h.turma.ativa && vagas > 0 && data >= hoje;
  const creditos = podeEncaixar
    ? (await creditosEmAberto(db, { data })).filter(
        (c) => c.turmaOrigemId !== h.turmaId && !alunas.some((a) => a.clienteId === c.clienteId),
      )
    : [];

  // Matricular daqui: a aluna entra na turma (todos os horários dela) a partir da data escolhida.
  // Início padrão = a data desta aula, ou hoje se a aula já passou.
  const podeMatricular = admin && h.turma.ativa;
  const inicioPadrao = data >= hoje ? data : hoje;
  const { livres, turmaCheia } = podeMatricular
    ? await (async () => {
        const [clientes, vigentes] = await Promise.all([buscarClientes(db, {}), matriculasVigentes(db, h.turmaId, inicioPadrao)]);
        const ja = new Set(vigentes.map((m) => m.clienteId));
        return {
          livres: clientes.filter((c) => !ja.has(c.id)).map((c) => ({ id: c.id, nome: c.nome })),
          turmaCheia: vigentes.length >= h.turma.capacidade,
        };
      })()
    : { livres: [], turmaCheia: false };

  return (
    <>
      <Link href={`/turmas?semana=${segundaDaSemana(data)}`} className="link text-sm">
        ‹ Grade da semana
      </Link>
      <h1 className="titulo">{h.turma.nome}</h1>
      <p className="texto-suave mt-1">
        {dataPorExtenso(data)} · {h.inicio.slice(0, 5)}–{h.fim.slice(0, 5)}
      </p>
      <p className="mt-1 text-sm font-medium">
        {ocupadas}/{capacidade} {vagas <= 0 ? <strong>(cheia)</strong> : `(${vagas} ${vagas === 1 ? "vaga" : "vagas"})`}
      </p>
      {bloqueio && (
        <p role="status" className="mt-3 rounded-lg border border-tinta/20 bg-tinta/5 px-3 py-2 text-sm">
          Sem aula nesta data — {bloqueio}.
        </p>
      )}
      {!bloqueio && data > hoje && <p className="texto-suave mt-3">Aula futura: só dá para registrar falta justificada.</p>}

      {alunas.length === 0 ? (
        <p className="vazio mt-6 max-w-md">Nenhuma aluna nesta aula.</p>
      ) : (
        <ul className="lista mt-6 max-w-md">
          {alunas.map((a) => (
            <li key={a.clienteId} className="flex flex-col gap-2 px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-2">
                {/* Professora só acessa a foto de aluna com vínculo vigente (clienteDaProfessora): garantido de hoje em diante. */}
                <Avatar
                  clienteId={a.clienteId}
                  nome={a.nome}
                  temFoto={a.temFoto && (verFicha || data >= hoje)}
                  fotoEm={a.fotoEm}
                  tamanho={48}
                />
                {verFicha || a.tipo === "matricula" ? (
                  <Link href={`/clientes/${a.clienteId}`} className="link">
                    {a.nome}
                  </Link>
                ) : (
                  <span className="flex min-h-11 items-center font-medium">{a.nome}</span>
                )}
                {a.formaPagamento && <span className="texto-suave">{ROTULO_FORMA[a.formaPagamento]}</span>}
                {a.tipo === "reposicao" && (
                  <span className="selo selo-ouro">Reposição</span>
                )}
              </div>
              {!bloqueio && (
              <Presenca
                acoes={{
                  presente: presencaAction.bind(null, horarioId, data, a.clienteId, "presente"),
                  falta: presencaAction.bind(null, horarioId, data, a.clienteId, "falta"),
                  falta_justificada: presencaAction.bind(null, horarioId, data, a.clienteId, "falta_justificada"),
                }}
                status={a.status}
                futura={data > hoje}
                tipo={a.tipo}
              />
              )}
              {/* Sem checar bloqueio: reposição presa num feriado novo precisa poder ser desfeita. */}
              {admin && a.reposicaoId && !a.status && (
                <BotaoAcao action={desfazerEncaixeAction.bind(null, a.reposicaoId, horarioId, data)} rotulo="Desfazer encaixe" />
              )}
            </li>
          ))}
        </ul>
      )}

      {experimentais.length > 0 && (
        <>
          <h2 className="subtitulo mt-8">Aula experimental</h2>
          <ul className="lista mt-3 max-w-md">
            {experimentais.map((e) => (
              <li key={e.id} className="flex flex-col gap-2 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {verInteressado ? (
                    <Link href={`/interessados/${e.interessadoId}`} className="link">{e.nome}</Link>
                  ) : (
                    <span className="font-medium">{e.nome}</span>
                  )}
                  <span className={`selo ${e.status === "veio" ? "selo-ok" : e.status === "faltou" ? "selo-alerta" : "selo-ouro"}`}>
                    {e.status === "marcada" ? "Experimental" : ROTULO_STATUS_EXPERIMENTAL[e.status]}
                  </span>
                </div>
                {e.status === "marcada" && !bloqueio && data <= hoje && verInteressado && (
                  <div className="flex flex-wrap gap-2">
                    <FormFinanceiro action={statusExperimentalAction.bind(null, e.id, "veio", caminho)} campos={[]} botao="Veio" classeBotao="btn-secundario" className="flex" />
                    <FormFinanceiro action={statusExperimentalAction.bind(null, e.id, "faltou", caminho)} campos={[]} botao="Faltou" classeBotao="btn-secundario" className="flex" />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {podeMatricular && (
        <>
          <h2 className="subtitulo mt-10">Adicionar aluna à turma</h2>
          <p className="texto-suave mt-1 max-w-md text-sm">
            Matricula a aluna em {h.turma.nome}: ela passa a aparecer em todas as aulas da turma a partir do início.{" "}
            <Link href={`/turmas/${h.turmaId}`} className="link">Ver turma</Link>
          </p>
          {turmaCheia ? (
            <p className="vazio mt-3 max-w-md">
              Turma cheia. Para uma aula só, use o encaixe de reposição; senão, coloque a aluna na lista de espera da turma.
            </p>
          ) : livres.length === 0 ? (
            <p className="vazio mt-3 max-w-md">Nenhuma aluna disponível para matricular.</p>
          ) : (
            <FormMatricular
              action={matricularDaAulaAction.bind(null, h.turmaId, horarioId, data)}
              clientes={livres}
              hoje={inicioPadrao}
            />
          )}
        </>
      )}

      {podeEncaixar && (
        <>
          <h2 className="subtitulo mt-10">Encaixar reposição</h2>
          {creditos.length === 0 ? (
            <p className="vazio mt-3 max-w-md">Nenhum crédito de reposição válido para esta data.</p>
          ) : (
            <FormEncaixe
              action={encaixarAction.bind(null, horarioId, data)}
              creditos={creditos.map((c) => ({
                id: c.id,
                rotulo: `${c.nome} (falta ${dataBR(c.dataFalta)}, ${c.turmaOrigem})`,
              }))}
            />
          )}
        </>
      )}
    </>
  );
}

export default function Aula({ params }: PageProps<"/turmas/aula/[horarioId]/[data]">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
