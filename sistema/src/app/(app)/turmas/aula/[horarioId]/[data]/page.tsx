import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { alunasDaAula, vagasNaData } from "@/lib/aulas";
import { semAula } from "@/lib/feriados";
import { dataBR, dataPorExtenso, dataReal, diaDaSemana, hojeISO, segundaDaSemana } from "@/lib/datas";
import { ROTULO_FORMA } from "@/lib/matriculas";
import { pode } from "@/lib/permissoes";
import { creditosEmAberto } from "@/lib/reposicoes";
import { buscarHorario, podeAcessarTurma } from "@/lib/turmas";
import { Avatar } from "../../../../clientes/avatar";
import { desfazerEncaixeAction, encaixarAction, presencaAction } from "../../../actions";
import { BotaoAcao, FormEncaixe } from "../../../formulario";
import { Presenca } from "../../botoes";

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
  const [alunas, { capacidade, ocupadas, vagas }, bloqueio] = await Promise.all([
    alunasDaAula(db, horarioId, data),
    vagasNaData(db, horarioId, data),
    semAula(db, h.turmaId, data),
  ]);
  const podeEncaixar = !bloqueio && admin && h.turma.ativa && vagas > 0 && data >= hoje;
  const creditos = podeEncaixar
    ? (await creditosEmAberto(db, { data })).filter(
        (c) => c.turmaOrigemId !== h.turmaId && !alunas.some((a) => a.clienteId === c.clienteId),
      )
    : [];

  return (
    <>
      <Link href={`/turmas?semana=${segundaDaSemana(data)}`} className="inline-flex min-h-11 items-center text-sm underline">
        ‹ Grade da semana
      </Link>
      <h1 className="font-marca text-3xl">{h.turma.nome}</h1>
      <p className="mt-1 text-tinta/80">
        {dataPorExtenso(data)} · {h.inicio.slice(0, 5)}–{h.fim.slice(0, 5)}
      </p>
      <p className="mt-1 text-sm">
        {ocupadas}/{capacidade} {vagas <= 0 ? <strong>(cheia)</strong> : `(${vagas} ${vagas === 1 ? "vaga" : "vagas"})`}
      </p>
      {bloqueio && (
        <p role="status" className="mt-3 rounded border border-tinta/20 bg-tinta/5 px-3 py-2 text-sm">
          Sem aula nesta data — {bloqueio}.
        </p>
      )}
      {!bloqueio && data > hoje && <p className="mt-3 text-sm text-tinta/70">Aula futura: só dá para registrar falta justificada.</p>}

      {alunas.length === 0 ? (
        <p className="mt-6 text-sm text-tinta/70">Nenhuma aluna nesta aula.</p>
      ) : (
        <ul className="mt-6 flex max-w-md flex-col divide-y divide-tinta/10 rounded border border-tinta/10 bg-white">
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
                  <Link href={`/clientes/${a.clienteId}`} className="flex min-h-11 items-center font-medium underline">
                    {a.nome}
                  </Link>
                ) : (
                  <span className="flex min-h-11 items-center font-medium">{a.nome}</span>
                )}
                {a.formaPagamento && <span className="text-sm text-tinta/70">{ROTULO_FORMA[a.formaPagamento]}</span>}
                {a.tipo === "reposicao" && (
                  <span className="rounded bg-dourado/20 px-2 py-0.5 text-xs font-medium">Reposição</span>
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

      {podeEncaixar && (
        <>
          <h2 className="mt-10 font-marca text-2xl">Encaixar reposição</h2>
          {creditos.length === 0 ? (
            <p className="mt-3 text-sm text-tinta/70">Nenhum crédito de reposição válido para esta data.</p>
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
