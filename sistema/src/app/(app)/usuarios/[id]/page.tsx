import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarUsuario } from "@/lib/usuarios";
import { ativoAction, editarAction } from "../actions";
import { BotaoAtivo, FormUsuario } from "../formulario";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermissao("usuarios:gerenciar");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const u = await buscarUsuario(db, id);
  if (!u) notFound();
  return (
    <>
      <h1 className="titulo">{u.nome}</h1>
      <div className="cartao mt-6 max-w-md p-4 sm:p-6">
        <FormUsuario action={editarAction.bind(null, id)} inicial={u} />
      </div>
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
