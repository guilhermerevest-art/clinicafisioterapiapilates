import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarCliente, clienteDaProfessora } from "@/lib/clientes";
import { pode } from "@/lib/permissoes";
import { formatarTelefone } from "@/lib/texto";
import { ativoAction, editarAction } from "../actions";
import { BotaoAtivo, FormCliente } from "../formulario";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Dado({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  return (
    <div>
      <dt className="text-tinta/60">{rotulo}</dt>
      <dd className="whitespace-pre-wrap">{valor || "—"}</dd>
    </div>
  );
}

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  const eu = await exigirPermissao("clientes:ver");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  if (!pode(eu.papeis, "clientes:editar") && !(await clienteDaProfessora(db, id, eu.id))) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  const nascimento = c.nascimento ? c.nascimento.split("-").reverse().join("/") : null;
  return (
    <>
      <h1 className="font-marca text-3xl">{c.nome}</h1>
      {pode(eu.papeis, "clientes:editar") ? (
        <>
          <FormCliente action={editarAction.bind(null, id)} inicial={{ ...c, telefone: formatarTelefone(c.telefone) }} />
          <BotaoAtivo action={ativoAction.bind(null, id, !c.ativo)} ativo={c.ativo} />
        </>
      ) : (
        <dl className="mt-6 flex max-w-md flex-col gap-3 text-sm">
          <Dado rotulo="Telefone" valor={formatarTelefone(c.telefone)} />
          <Dado rotulo="Data de nascimento" valor={nascimento} />
          <Dado rotulo="Contato de emergência" valor={c.contatoEmergencia} />
          <Dado rotulo="Observações" valor={c.observacoes} />
          <Dado rotulo="Anamnese de Pilates" valor={c.anamnesePilates} />
          <Dado rotulo="Situação" valor={c.ativo ? "Ativo" : "Inativo"} />
        </dl>
      )}
    </>
  );
}

export default function EditarCliente({ params }: PageProps<"/clientes/[id]">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
