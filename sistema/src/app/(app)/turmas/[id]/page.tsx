import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarClientes } from "@/lib/clientes";
import { dataBR, hojeISO } from "@/lib/datas";
import { ROTULO_DIA } from "@/lib/dias";
import { filaDaTurma } from "@/lib/espera";
import { matriculasVigentes } from "@/lib/matriculas";
import { buscarTurma, listarProfessoras } from "@/lib/turmas";
import {
  adicionarHorarioAction,
  editarTurmaAction,
  encerrarMatriculaAction,
  entrarNaEsperaAction,
  formaAction,
  matricularAction,
  removerHorarioAction,
  removerMatriculaAction,
  sairDaEsperaAction,
  turmaAtivaAction,
} from "../actions";
import {
  BotaoAcao,
  FormEncerrar,
  FormEspera,
  FormHorario,
  FormMatricular,
  FormMatricularDaFila,
  FormTurma,
  FormaSelect,
} from "../formulario";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermissao("turmas:gerenciar");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const t = await buscarTurma(db, id);
  if (!t) notFound();
  const hoje = hojeISO();
  const [professoras, matriculas, clientes, fila] = await Promise.all([
    listarProfessoras(db),
    matriculasVigentes(db, id, hoje),
    buscarClientes(db, {}),
    filaDaTurma(db, id),
  ]);
  // Quem já está matriculada (hoje ou a partir de data futura) ou na fila não aparece nos selects.
  const ocupadas = new Set([...matriculas.map((m) => m.clienteId), ...fila.map((f) => f.clienteId)]);
  const livres = clientes.filter((c) => !ocupadas.has(c.id)).map((c) => ({ id: c.id, nome: c.nome }));
  // Professora atual pode ter sido desativada: mantém no select para não trocar sem querer.
  if (!professoras.some((p) => p.id === t.professoraId)) professoras.push({ id: t.professoraId, nome: t.professoraNome });
  const h2 = "subtitulo";
  return (
    <>
      <h1 className="titulo">
        {t.nome}
        {!t.ativa && <span className="selo selo-neutro ml-2 align-middle">(inativa)</span>}
      </h1>
      <div className="cartao mt-6 max-w-md p-4 sm:p-6">
        <FormTurma
          action={editarTurmaAction.bind(null, id)}
          professoras={professoras}
          inicial={{ nome: t.nome, professoraId: t.professoraId, capacidade: t.capacidade }}
        />
      </div>

      <h2 className={`${h2} mt-10`}>Horários</h2>
      {t.horarios.length === 0 ? (
        <p role="alert" className="aviso-erro mt-3 max-w-md">
          Esta turma está sem horário. Adicione pelo menos um dia e hora abaixo.
        </p>
      ) : (
        <ul className="lista mt-3 max-w-md">
          {t.horarios.map((h) => (
            <li key={h.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span>
                {ROTULO_DIA[h.diaSemana]} {h.inicio.slice(0, 5)}–{h.fim.slice(0, 5)}
              </span>
              {t.horarios.length > 1 && <BotaoAcao action={removerHorarioAction.bind(null, h.id, id)} rotulo="Remover" />}
            </li>
          ))}
        </ul>
      )}
      <FormHorario action={adicionarHorarioAction.bind(null, id)} />

      <h2 className={`${h2} mt-10`}>
        Alunas ({t.matriculadas}/{t.capacidade})
      </h2>
      {matriculas.length === 0 ? (
        <p className="vazio mt-3 max-w-md">Nenhuma aluna matriculada.</p>
      ) : (
        <ul className="lista mt-3 max-w-md">
          {matriculas.map((m) => (
            <li key={m.id} className="flex flex-col gap-3 px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-2">
                <Link href={`/clientes/${m.clienteId}`} className="link">
                  {m.nome}
                </Link>
                {m.inicio > hoje && <span className="texto-suave">a partir de {dataBR(m.inicio).slice(0, 5)}</span>}
                {m.fim && <span className="texto-suave">encerra em {dataBR(m.fim).slice(0, 5)} (último dia)</span>}
              </div>
              <FormaSelect action={formaAction.bind(null, m.id, id)} forma={m.formaPagamento} />
              <FormEncerrar
                action={encerrarMatriculaAction.bind(null, m.id, id)}
                padrao={m.fim ?? (m.inicio > hoje ? m.inicio : hoje)}
                minimo={m.inicio}
              />
              <BotaoAcao action={removerMatriculaAction.bind(null, m.id, id)} rotulo="Remover (matrícula por engano)" />
            </li>
          ))}
        </ul>
      )}

      <h2 className={`${h2} mt-10`}>Lista de espera ({fila.length})</h2>
      {t.matriculadas < t.capacidade && fila.length > 0 && (
        <p role="status" className="mt-3 max-w-md rounded-lg border border-dourado bg-dourado/10 px-4 py-3 font-medium">
          Vaga aberta — 1ª da fila: {fila[0].nome}
        </p>
      )}
      {fila.length === 0 ? (
        <p className="vazio mt-3 max-w-md">Ninguém na fila.</p>
      ) : (
        <ul className="lista mt-3 max-w-md">
          {fila.map((f) => (
            <li key={f.id} className="flex flex-col gap-3 px-4 py-3">
              <div className="flex min-h-11 items-center justify-between gap-3">
                <Link href={`/clientes/${f.clienteId}`} className="link">
                  {f.posicao}º {f.nome}
                </Link>
                <span className="texto-suave">
                  desde {f.desde.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                </span>
              </div>
              {t.ativa && <FormMatricularDaFila action={matricularAction.bind(null, id)} clienteId={f.clienteId} hoje={hoje} />}
              <BotaoAcao action={sairDaEsperaAction.bind(null, f.id, id)} rotulo="Remover" />
            </li>
          ))}
        </ul>
      )}
      {t.ativa && <FormEspera action={entrarNaEsperaAction.bind(null, id)} clientes={livres} />}

      {t.ativa && (
        <>
          <h2 className={`${h2} mt-10`}>Matricular aluna</h2>
          <FormMatricular
            action={matricularAction.bind(null, id)}
            clientes={livres}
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
