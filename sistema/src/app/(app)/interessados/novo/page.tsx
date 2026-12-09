import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { INTERESSES, ORIGENS, ROTULO_INTERESSE, ROTULO_ORIGEM } from "@/lib/interessados";
import { FormFinanceiro } from "../../financeiro/form";
import { criarInteressadoAction } from "../actions";

async function Form() {
  await exigirPermissao("interessados:gerenciar");
  return (
    <div className="cartao mt-6 max-w-md p-4 sm:p-6">
      <FormFinanceiro
        action={criarInteressadoAction}
        botao="Cadastrar"
        campos={[
          { nome: "nome", rotulo: "Nome", obrigatorio: true },
          { nome: "telefone", rotulo: "Telefone (com DDD)", obrigatorio: true },
          { nome: "interesse", rotulo: "Interesse", tipo: "selecao", padrao: "pilates", opcoes: INTERESSES.map((v) => ({ valor: v, rotulo: ROTULO_INTERESSE[v] })) },
          { nome: "origem", rotulo: "Como conheceu a clínica", tipo: "selecao", padrao: "instagram", opcoes: ORIGENS.map((v) => ({ valor: v, rotulo: ROTULO_ORIGEM[v] })) },
          { nome: "observacao", rotulo: "Observação (opcional)", tipo: "area", ajuda: "Ex.: melhor horário, quem indicou. Não anote dados de saúde aqui." },
          { nome: "aceitaWhatsapp", rotulo: "Aceita receber mensagens por WhatsApp", tipo: "caixa", padrao: "on" },
          { nome: "consentimento", rotulo: "A pessoa autorizou guardar nome e telefone para combinar a aula experimental", tipo: "caixa" },
        ]}
      />
    </div>
  );
}

export default function NovoInteressado() {
  return (
    <>
      <Link href="/interessados" className="link text-sm">‹ Interessados</Link>
      <h1 className="titulo">Novo interessado</h1>
      <Suspense>
        <Form />
      </Suspense>
    </>
  );
}
