import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { criarAction } from "../actions";
import { FormCliente } from "../formulario";

async function Form() {
  await exigirPermissao("clientes:editar");
  return (
    <div className="cartao mt-6 max-w-md p-4 sm:p-6">
      <FormCliente action={criarAction} />
    </div>
  );
}

export default function NovoCliente() {
  return (
    <>
      <h1 className="titulo">Novo cliente</h1>
      <Suspense>
        <Form />
      </Suspense>
    </>
  );
}
