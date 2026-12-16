import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { listarProfessoras } from "@/lib/turmas";
import { criarTurmaAction } from "../actions";
import { FormTurma } from "../formulario";

async function Conteudo() {
  await exigirPermissao("turmas:gerenciar");
  return (
    <div className="cartao mt-6 max-w-md p-4 sm:p-6">
      <FormTurma action={criarTurmaAction} professoras={await listarProfessoras(db)} comHorario />
    </div>
  );
}

export default function NovaTurma() {
  return (
    <>
      <h1 className="titulo">Nova turma</h1>
      <Suspense>
        <Conteudo />
      </Suspense>
    </>
  );
}
