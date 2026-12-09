import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { expediente, faltaSemAvisoDesconta } from "@/lib/configuracoes";
import { ROTULO_DIA } from "@/lib/dias";
import { pode } from "@/lib/permissoes";
import { salvarExpedienteAction, salvarFaltaAction } from "../actions";
import { FormExpediente, FormFalta } from "./formularios";

async function Conteudo() {
  const eu = await exigirPermissao("agenda:ver");
  if (!pode(eu.papeis, "agenda:todas")) forbidden();
  const [exp, desconta] = await Promise.all([expediente(db), faltaSemAvisoDesconta(db)]);
  return (
    <>
      <Link href="/agenda" className="link text-sm">
        ‹ Agenda
      </Link>
      <h1 className="titulo">Configurações da agenda</h1>
      <h2 className="subtitulo mt-6">Expediente</h2>
      <FormExpediente action={salvarExpedienteAction} atual={exp} dias={Object.entries(ROTULO_DIA).map(([n, r]) => [Number(n), r])} />
      <h2 className="subtitulo mt-10">Pacotes</h2>
      <FormFalta action={salvarFaltaAction} desconta={desconta} />
    </>
  );
}

export default function Configuracoes() {
  return (
    <Suspense>
      <Conteudo />
    </Suspense>
  );
}
