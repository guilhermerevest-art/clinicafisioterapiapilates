import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { criarAction } from "../actions";
import { FormUsuario } from "../formulario";

async function Form() {
  await exigirPermissao("usuarios:gerenciar");
  return <FormUsuario action={criarAction} />;
}

export default function NovoUsuario() {
  return (
    <>
      <h1 className="font-marca text-3xl">Novo usuário</h1>
      <Suspense>
        <Form />
      </Suspense>
    </>
  );
}
