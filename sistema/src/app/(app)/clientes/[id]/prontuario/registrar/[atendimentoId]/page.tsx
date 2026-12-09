import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarAtendimento } from "@/lib/atendimentos";
import { dataPorExtenso } from "@/lib/datas";
import { pode } from "@/lib/permissoes";
import { listarFrases } from "@/lib/evolucao";
import { CAMPOS_AVALIACAO, podeVerProntuario, registroDoAtendimento } from "@/lib/prontuario";
import { adicionarFraseAction, registrarAction, removerFraseAction } from "../../../../../prontuario/actions";
import { FormRegistro, GerenciarFrases } from "../../../../../prontuario/formularios";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Conteudo({ params }: { params: Promise<{ id: string; atendimentoId: string }> }) {
  const eu = await exigirPermissao("prontuario:ver");
  const { id, atendimentoId } = await params;
  if (!UUID.test(id) || !UUID.test(atendimentoId)) notFound();
  if (!(await podeVerProntuario(db, eu, id))) notFound();
  const a = await buscarAtendimento(db, atendimentoId);
  if (!a || a.clienteId !== id) notFound();
  if (a.profissionalId !== eu.id && !pode(eu.papeis, "prontuario:todos")) notFound();
  if (await registroDoAtendimento(db, atendimentoId)) redirect(`/clientes/${id}/prontuario`);
  const tipo = a.tipo === "consulta" ? "avaliacao" : "evolucao";
  const caminho = `/clientes/${id}/prontuario/registrar/${atendimentoId}`;
  const frases = tipo === "evolucao" ? await listarFrases(db, eu.id) : [];

  return (
    <>
      <Link prefetch={false} href={`/clientes/${id}/prontuario`} className="link text-sm">
        ‹ Prontuário
      </Link>
      <div className="cabecalho">
        <div className="min-w-0">
          <h1 className="titulo">{tipo === "avaliacao" ? "Avaliação" : "Evolução"}</h1>
          <p className="texto-suave">
            {a.clienteNome} · {dataPorExtenso(a.data)}, {a.inicio.slice(0, 5)}
          </p>
        </div>
      </div>
      {a.status !== "realizado" ? (
        <p className="aviso-erro max-w-md">
          Marque o atendimento como realizado antes de registrar.{" "}
          <Link href={`/agenda/${a.id}`} className="font-medium underline">
            Abrir atendimento
          </Link>
        </p>
      ) : !eu.papeis.includes("fisioterapeuta") || !eu.crefito ? (
        <p className="aviso-erro max-w-md">Só fisioterapeuta com CREFITO cadastrado registra no prontuário.</p>
      ) : (
        <>
          <p className="texto-suave mb-4">
            Assina: {eu.nome} · CREFITO {eu.crefito}
          </p>
          <FormRegistro action={registrarAction.bind(null, id, atendimentoId)} tipo={tipo} campos={CAMPOS_AVALIACAO} frases={frases} />
          {tipo === "evolucao" && (
            <GerenciarFrases
              frases={frases}
              adicionar={adicionarFraseAction.bind(null, caminho)}
              remover={Object.fromEntries(frases.map((fr) => [fr.id, removerFraseAction.bind(null, caminho, fr.id)]))}
            />
          )}
        </>
      )}
    </>
  );
}

export default function Registrar({ params }: PageProps<"/clientes/[id]/prontuario/registrar/[atendimentoId]">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
