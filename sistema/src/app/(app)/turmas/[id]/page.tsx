import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarClientes } from "@/lib/clientes";
import { hojeISO } from "@/lib/datas";
import { ROTULO_DIA } from "@/lib/dias";
import { matriculasDaTurma } from "@/lib/matriculas";
import { buscarTurma, listarProfessoras } from "@/lib/turmas";
import {
  adicionarHorarioAction,
  editarTurmaAction,
  encerrarMatriculaAction,
  formaAction,
  matricularAction,
  removerHorarioAction,
  turmaAtivaAction,
} from "../actions";
import { BotaoAcao, FormEncerrar, FormHorario, FormMatricular, FormTurma, FormaSelect } from "../formulario";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermissao("turmas:gerenciar");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const t = await buscarTurma(db, id);
  if (!t) notFound();
  const hoje = hojeISO();
  const [professoras, matriculas, clientes] = await Promise.all([
    listarProfessoras(db),
    matriculasDaTurma(db, id, hoje),
    buscarClientes(db, {}),
  ]);
  // Professora atual pode ter sido desativada: mantém no select para não trocar sem querer.
  if (!professoras.some((p) => p.id === t.professoraId)) professoras.push({ id: t.professoraId, nome: t.professoraNome });
  const h2 = "font-marca text-2xl";
  return (
    <>
      <h1 className="font-marca text-3xl">
        {t.nome}
        {!t.ativa && <span className="ml-2 text-base text-tinta/60">(inativa)</span>}
      </h1>
      <FormTurma
        action={editarTurmaAction.bind(null, id)}
        professoras={professoras}
        inicial={{ nome: t.nome, professoraId: t.professoraId, capacidade: t.capacidade }}
      />

      <h2 className={`${h2} mt-10`}>Horários</h2>
      {t.horarios.length === 0 ? (
        <p className="mt-3 text-sm text-tinta/70">Nenhum horário.</p>
      ) : (
        <ul className="mt-3 flex max-w-md flex-col divide-y divide-tinta/10 rounded border border-tinta/10 bg-white">
          {t.horarios.map((h) => (
            <li key={h.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span>
                {ROTULO_DIA[h.diaSemana]} {h.inicio.slice(0, 5)}–{h.fim.slice(0, 5)}
              </span>
              <BotaoAcao action={removerHorarioAction.bind(null, h.id, id)} rotulo="Remover" />
            </li>
          ))}
        </ul>
      )}
      <FormHorario action={adicionarHorarioAction.bind(null, id)} />

      <h2 className={`${h2} mt-10`}>
        Alunas ({t.matriculadas}/{t.capacidade})
      </h2>
      {matriculas.length === 0 ? (
        <p className="mt-3 text-sm text-tinta/70">Nenhuma aluna matriculada hoje.</p>
      ) : (
        <ul className="mt-3 flex max-w-md flex-col divide-y divide-tinta/10 rounded border border-tinta/10 bg-white">
          {matriculas.map((m) => (
            <li key={m.id} className="flex flex-col gap-3 px-4 py-3">
              <Link href={`/clientes/${m.clienteId}`} className="flex min-h-11 items-center font-medium underline">
                {m.nome}
              </Link>
              <FormaSelect action={formaAction.bind(null, m.id, id)} forma={m.formaPagamento} />
              <FormEncerrar action={encerrarMatriculaAction.bind(null, m.id, id)} hoje={hoje} />
            </li>
          ))}
        </ul>
      )}

      {t.ativa && (
        <>
          <h2 className={`${h2} mt-10`}>Matricular aluna</h2>
          <FormMatricular
            action={matricularAction.bind(null, id)}
            clientes={clientes.map((c) => ({ id: c.id, nome: c.nome }))}
            hoje={hoje}
          />
        </>
      )}

      <div className="mt-10 max-w-md">
        <BotaoAcao action={turmaAtivaAction.bind(null, id, !t.ativa)} rotulo={t.ativa ? "Desativar turma" : "Reativar turma"} />
      </div>
    </>
  );
}

export default function Turma({ params }: PageProps<"/turmas/[id]">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
