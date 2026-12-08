import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { listarProfessoras } from "@/lib/turmas";
import { criarTurmaAction } from "../actions";
import { FormTurma } from "../formulario";

async function Conteudo() {
  await exigirPermissao("turmas:gerenciar");
  return <FormTurma action={criarTurmaAction} professoras={await listarProfessoras(db)} />;
}

export default function NovaTurma() {
  return (
    <>
      <h1 className="font-marca text-3xl">Nova turma</h1>
      <Suspense>
        <Conteudo />
      </Suspense>
    </>
  );
}
