import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarAnamnese, podeVerAnamnese } from "@/lib/anamnese";
import { buscarCliente } from "@/lib/clientes";
import { registrarAcesso } from "@/lib/prontuario";
import { salvarAnamneseAction } from "./actions";
import { FormAnamnese } from "./formulario";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  const eu = await exigirPermissao("clientes:ver");
  const { id } = await params;
  if (!UUID.test(id) || !(await podeVerAnamnese(db, eu, id))) notFound();
  const c = await buscarCliente(db, id);
  if (!c || c.anonimizadoEm) notFound();
  await registrarAcesso(db, eu.id, id);
  const atual = await buscarAnamnese(db, id);
  return (
    <>
      <Link href={`/clientes/${id}?aba=anamnese`} className="link text-sm">
        ‹ {c.nome}
      </Link>
      <div className="cabecalho">
        <div className="min-w-0">
          <h1 className="titulo">{atual ? "Atualizar anamnese" : "Anamnese"}</h1>
          <p className="texto-suave">{c.nome}</p>
        </div>
      </div>
      <FormAnamnese action={salvarAnamneseAction.bind(null, id)} inicial={atual?.dados ?? null} />
    </>
  );
}

export default function PaginaAnamnese({ params }: PageProps<"/clientes/[id]/anamnese">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
