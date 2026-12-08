import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarUsuario } from "@/lib/usuarios";
import { ativoAction, editarAction } from "../actions";
import { BotaoAtivo, FormUsuario } from "../formulario";

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermissao("usuarios:gerenciar");
  const { id } = await params;
  // id inválido (não é uuid) faz o banco recusar; trata como não encontrado.
  const u = await buscarUsuario(db, id).catch(() => null);
  if (!u) notFound();
  return (
    <>
      <h1 className="font-marca text-3xl">{u.nome}</h1>
      <FormUsuario action={editarAction.bind(null, id)} inicial={u} />
      <BotaoAtivo action={ativoAction.bind(null, id, !u.ativo)} ativo={u.ativo} />
    </>
  );
}

export default function EditarUsuario({ params }: PageProps<"/usuarios/[id]">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
