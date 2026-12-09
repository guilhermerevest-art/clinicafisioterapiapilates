import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { criarAction } from "../actions";
import { FormUsuario } from "../formulario";

async function Form() {
  await exigirPermissao("usuarios:gerenciar");
  return (
    <div className="cartao mt-6 max-w-md p-4 sm:p-6">
      <FormUsuario action={criarAction} />
    </div>
  );
}

export default function NovoUsuario() {
  return (
    <>
      <h1 className="titulo">Novo usuário</h1>
      <Suspense>
        <Form />
      </Suspense>
    </>
  );
}
