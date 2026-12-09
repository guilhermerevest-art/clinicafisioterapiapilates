import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarInteressado } from "@/lib/interessados";
import { pode } from "@/lib/permissoes";
import { formatarTelefone } from "@/lib/texto";
import { str } from "../../financeiro/ui";
import { criarAction, criarDeInteressadoAction } from "../actions";
import { FormCliente } from "../formulario";

async function Form({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  const eu = await exigirPermissao("clientes:editar");
  const id = str((await searchParams).interessado);
  // Vindo de "Virou cliente" no interessado: nome e telefone já preenchidos.
  const i = id && pode(eu.papeis, "interessados:gerenciar") ? await buscarInteressado(db, id) : null;
  const de = i?.status === "novo" ? i : null;
  return (
    <div className="cartao mt-6 max-w-md p-4 sm:p-6">
      {de && <p className="aviso-ok mb-4">Cadastro de {de.nome}, que veio dos interessados. Peça o aceite do termo de consentimento do cliente.</p>}
      <FormCliente
        action={de ? criarDeInteressadoAction.bind(null, de.id) : criarAction}
        criando
        inicial={
          de
            ? {
                nome: de.nome,
                telefone: formatarTelefone(de.telefone),
                cpf: null,
                nascimento: null,
                email: null,
                endereco: null,
                contatoEmergencia: null,
                observacoes: null,
                anamnesePilates: null,
                aceitaWhatsapp: de.aceitaWhatsapp,
                gympassId: null,
              }
            : undefined
        }
      />
    </div>
  );
}

export default function NovoCliente({ searchParams }: PageProps<"/clientes/novo">) {
  return (
    <>
      <h1 className="titulo">Novo cliente</h1>
      <Suspense>
        <Form searchParams={searchParams as Promise<Record<string, unknown>>} />
      </Suspense>
    </>
  );
}
