import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarCliente } from "@/lib/clientes";
import { dataBR, hojeISO, somarDias } from "@/lib/datas";
import { listarExercicios, prescricoesDoCliente, VALIDADES, type PrescricaoCompleta } from "@/lib/exercicios";
import { podeVerProntuario, registrarAcesso } from "@/lib/prontuario";
import { FormFinanceiro } from "../../../financeiro/form";
import { encerrarPrescricaoAction, enviarExerciciosAction, prescreverAction } from "../../../exercicios/actions";
import { FormPrescricao } from "./form";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Quantos dias marcou "fiz" nos últimos 7 dias. */
function ultimos7(p: PrescricaoCompleta, hoje: string) {
  const desde = somarDias(hoje, -6);
  return p.feitos.filter((d) => d >= desde && d <= hoje).length;
}

function Prescricao({ p, clienteId, hoje, aceitaWhatsapp, travado }: { p: PrescricaoCompleta; clienteId: string; hoje: string; aceitaWhatsapp: boolean; travado: boolean }) {
  return (
    <article className="cartao p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">
          {dataBR(p.inicio)} até {dataBR(p.validaAte)}
        </h3>
        {p.vigente ? <span className="selo selo-ok">Em uso</span> : <span className="selo selo-neutro">{p.encerradaEm ? "Encerrada" : "Vencida"}</span>}
      </header>
      <p className="texto-suave">
        {p.profissionalNome} · CREFITO {p.profissionalCrefito}
      </p>
      <ol className="mt-3 flex list-decimal flex-col gap-1 pl-5 text-sm">
        {p.itens.map((i) => (
          <li key={i.id} className="break-words">
            {i.nome}
            {i.series ? <span className="texto-suave"> · {i.series}</span> : null}
          </li>
        ))}
      </ol>
      {p.orientacoes && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{p.orientacoes}</p>}
      <p className="mt-3 text-sm">
        Marcou que fez: <strong>{p.feitos.length}</strong> {p.feitos.length === 1 ? "dia" : "dias"}
        {p.vigente ? ` (${ultimos7(p, hoje)} nos últimos 7)` : ""}
        {p.feitos.length > 0 ? <span className="texto-suave"> · último em {dataBR(p.feitos[p.feitos.length - 1])}</span> : null}
      </p>
      {p.vigente && !travado && (
        <div className="mt-3 flex flex-wrap gap-2">
          {aceitaWhatsapp && (
            <FormFinanceiro action={enviarExerciciosAction.bind(null, clienteId, p.id)} campos={[]} botao="Enviar link de novo" ok="Link enviado." classeBotao="btn-secundario" className="flex flex-col gap-2" />
          )}
          <FormFinanceiro action={encerrarPrescricaoAction.bind(null, clienteId, p.id)} campos={[]} botao="Encerrar" ok="Encerrada." classeBotao="btn-secundario" className="flex flex-col gap-2" />
        </div>
      )}
    </article>
  );
}

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  const eu = await exigirPermissao("prontuario:ver");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  if (!(await podeVerProntuario(db, eu, id))) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  // Prescrição faz parte do prontuário: abertura fica registrada (LGPD).
  await registrarAcesso(db, eu.id, id);
  const hoje = hojeISO();
  const [prescricoes, catalogo] = await Promise.all([prescricoesDoCliente(db, id, hoje), listarExercicios(db)]);
  const travado = !!c.anonimizadoEm || !c.ativo;
  return (
    <>
      <Link href={`/clientes/${id}`} className="link text-sm">
        ‹ Ficha da cliente
      </Link>
      <div className="cabecalho">
        <div className="min-w-0">
          <h1 className="titulo">Exercícios para casa</h1>
          <p className="texto-suave">{c.nome}</p>
        </div>
      </div>

      {!travado && (
        <section className="cartao p-4 sm:p-6">
          <h2 className="subtitulo">Nova prescrição</h2>
          <p className="texto-suave mb-3">
            A anterior em uso é encerrada. O cliente recebe um link com os exercícios, os vídeos e um botão para marcar o dia em que fez.
            {!c.aceitaWhatsapp && " Este cliente não quer receber WhatsApp: use “Enviar” depois que ele mudar de ideia, ou oriente pessoalmente."}
          </p>
          {catalogo.length === 0 ? (
            <p className="vazio">
              O catálogo está vazio. <Link href="/exercicios" className="link">Cadastre exercícios</Link> primeiro.
            </p>
          ) : (
            <FormPrescricao action={prescreverAction.bind(null, id)} exercicios={catalogo} validades={VALIDADES} aceitaWhatsapp={c.aceitaWhatsapp} />
          )}
          <p className="mt-3 text-sm">
            <Link href="/exercicios" className="link">
              Editar catálogo de exercícios
            </Link>
          </p>
        </section>
      )}

      <h2 className="subtitulo mt-8">Histórico</h2>
      {prescricoes.length === 0 ? (
        <p className="vazio mt-3">Nenhuma prescrição ainda.</p>
      ) : (
        <div className="mt-3 flex flex-col gap-4">
          {prescricoes.map((p) => (
            <Prescricao key={p.id} p={p} clienteId={id} hoje={hoje} aceitaWhatsapp={c.aceitaWhatsapp} travado={travado} />
          ))}
        </div>
      )}
    </>
  );
}

export default function ExerciciosCliente(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense>
      <Conteudo {...props} />
    </Suspense>
  );
}
