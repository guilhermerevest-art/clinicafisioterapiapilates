import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarAnamnese } from "@/lib/anamnese";
import { buscarCliente } from "@/lib/clientes";
import { dataBR, dataHoraBR } from "@/lib/datas";
import { pode } from "@/lib/permissoes";
import {
  atendimentosSemRegistro,
  CAMPOS_AVALIACAO,
  contarArquivados,
  podeVerProntuario,
  prontuarioDoCliente,
  registrarAcesso,
  ROTULO_REGISTRO,
  type RegistroCompleto,
} from "@/lib/prontuario";
import { adendoAction, arquivarAction } from "../../../prontuario/actions";
import { FormAdendo, FormArquivar } from "../../../prontuario/formularios";
import { AlertasAnamnese } from "../anamnese/ver";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Assinatura({ nome, crefito, em }: { nome: string; crefito: string; em: Date }) {
  return (
    <p className="texto-suave">
      {nome} · CREFITO {crefito} · {dataHoraBR(em)}
    </p>
  );
}

function Registro({ r, clienteId, podeArquivar }: { r: RegistroCompleto; clienteId: string; podeArquivar: boolean }) {
  const arquivado = !!r.arquivadoEm;
  return (
    <article className={`cartao p-4 sm:p-6 ${arquivado ? "opacity-70" : ""}`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="subtitulo">
          {ROTULO_REGISTRO[r.tipo as keyof typeof ROTULO_REGISTRO]} · {dataBR(r.atendimentoData)}
        </h2>
        {arquivado && <span className="selo selo-neutro">Arquivado</span>}
      </header>
      <Assinatura nome={r.profissionalNome} crefito={r.profissionalCrefito} em={r.criadoEm} />
      {r.tipo === "evolucao" ? (
        <p className="mt-3 whitespace-pre-wrap break-words">{r.texto}</p>
      ) : (
        <dl className="mt-3 flex flex-col gap-3">
          {CAMPOS_AVALIACAO.filter(([k]) => r[k]).map(([k, rotulo]) => (
            <div key={k}>
              <dt className="text-sm font-medium text-tinta/70">{rotulo}</dt>
              <dd className="whitespace-pre-wrap break-words">{r[k]}</dd>
            </div>
          ))}
        </dl>
      )}
      {r.adendos.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2 border-l-2 border-dourado/40 pl-3">
          {r.adendos.map((a) => (
            <li key={a.id}>
              <p className="text-sm font-medium text-dourado-escuro">Adendo</p>
              <p className="whitespace-pre-wrap break-words">{a.texto}</p>
              <Assinatura nome={a.profissionalNome} crefito={a.profissionalCrefito} em={a.criadoEm} />
            </li>
          ))}
        </ul>
      )}
      {arquivado ? (
        <p className="texto-suave mt-3">
          Arquivado em {dataHoraBR(r.arquivadoEm!)}. Motivo: {r.motivoArquivo}
        </p>
      ) : (
        <>
          <FormAdendo action={adendoAction.bind(null, clienteId, r.id)} />
          {podeArquivar && <FormArquivar action={arquivarAction.bind(null, clienteId, r.id)} />}
        </>
      )}
    </article>
  );
}

async function Conteudo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ arquivados?: unknown }> }) {
  const eu = await exigirPermissao("prontuario:ver");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  if (!(await podeVerProntuario(db, eu, id))) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  // Log de acesso (LGPD): toda abertura do prontuário fica registrada.
  await registrarAcesso(db, eu.id, id);
  const verArquivados = (await searchParams).arquivados === "1";
  const anamnese = await buscarAnamnese(db, id);
  const [registros, pendentes, arquivados] = await Promise.all([
    prontuarioDoCliente(db, id, { incluirArquivados: verArquivados }),
    atendimentosSemRegistro(db, eu, id),
    contarArquivados(db, id),
  ]);
  const todos = pode(eu.papeis, "prontuario:todos");

  return (
    <>
      <Link href={`/clientes/${id}`} className="link text-sm">
        ‹ Ficha da cliente
      </Link>
      <div className="cabecalho">
        <div className="min-w-0">
          <h1 className="titulo">Prontuário</h1>
          <p className="texto-suave">{c.nome}</p>
        </div>
        <Link prefetch={false} href={`/clientes/${id}/exercicios`} className="btn-secundario">
          Exercícios para casa
        </Link>
      </div>

      <section className="cartao mb-6 flex flex-col gap-2 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Anamnese</h2>
          <Link href={`/clientes/${id}?aba=anamnese`} className="link text-sm">
            {anamnese ? "Ver anamnese completa" : "Preencher anamnese"}
          </Link>
        </div>
        {anamnese && <AlertasAnamnese dados={anamnese.dados} />}
      </section>

      {pendentes.length > 0 && (
        <section className="mb-6">
          <h2 className="subtitulo">A registrar</h2>
          <ul className="lista mt-3">
            {pendentes.map((p) => (
              <li key={p.id}>
                <Link href={`/clientes/${id}/prontuario/registrar/${p.id}`} className="item-lista justify-between">
                  <span className="min-w-0">
                    <span className="font-medium">
                      {p.tipo === "consulta" ? "Avaliação" : "Evolução"} · {dataBR(p.data)} {p.inicio.slice(0, 5)}
                    </span>
                    <span className="texto-suave block">{p.profissionalNome}</span>
                  </span>
                  <span className="selo selo-ouro">Registrar</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {registros.length === 0 ? (
        <p className="vazio">Nenhum registro no prontuário.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {registros.map((r) => (
            <Registro key={r.id} r={r} clienteId={id} podeArquivar={todos || r.profissionalId === eu.id} />
          ))}
        </div>
      )}
      {arquivados > 0 && (
        <Link href={`/clientes/${id}/prontuario${verArquivados ? "" : "?arquivados=1"}`} className="link mt-4 text-sm">
          {verArquivados ? "Esconder arquivados" : `Mostrar arquivados (${arquivados})`}
        </Link>
      )}
    </>
  );
}

export default function Prontuario({ params, searchParams }: PageProps<"/clientes/[id]/prontuario">) {
  return (
    <Suspense>
      <Conteudo params={params} searchParams={searchParams as Promise<{ arquivados?: unknown }>} />
    </Suspense>
  );
}
