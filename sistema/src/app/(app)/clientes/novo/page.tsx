import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { criarAction } from "../actions";
import { FormCliente } from "../formulario";

async function Form() {
  await exigirPermissao("clientes:editar");
  return <FormCliente action={criarAction} />;
}

export default function NovoCliente() {
  return (
    <>
      <h1 className="font-marca text-3xl">Novo cliente</h1>
      <Suspense>
        <Form />
      </Suspense>
    </>
  );
}
