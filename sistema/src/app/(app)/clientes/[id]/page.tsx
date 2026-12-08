import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarCliente } from "@/lib/clientes";
import { formatarTelefone } from "@/lib/texto";
import { ativoAction, editarAction } from "../actions";
import { BotaoAtivo, FormCliente } from "../formulario";

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermissao("clientes:editar");
  const { id } = await params;
  // id inválido (não é uuid) faz o banco recusar; trata como não encontrado.
  const c = await buscarCliente(db, id).catch(() => null);
  if (!c) notFound();
  return (
    <>
      <h1 className="font-marca text-3xl">{c.nome}</h1>
      <FormCliente action={editarAction.bind(null, id)} inicial={{ ...c, telefone: formatarTelefone(c.telefone) }} />
      <BotaoAtivo action={ativoAction.bind(null, id, !c.ativo)} ativo={c.ativo} />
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
