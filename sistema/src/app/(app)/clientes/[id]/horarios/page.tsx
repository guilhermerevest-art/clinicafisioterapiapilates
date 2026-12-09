import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarCliente, podeVerCliente } from "@/lib/clientes";
import { dataBR, hojeISO } from "@/lib/datas";
import { NOME_DIA } from "@/lib/dias";
import { horariosDaAluna, ROTULO_FORMA } from "@/lib/matriculas";
import { Marca } from "@/app/marca";
import { pode } from "@/lib/permissoes";
import { cartaoAction } from "../../../whatsapp/actions";
import { FormFinanceiro } from "../../../financeiro/form";
import { BotaoImprimir } from "./imprimir";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  const eu = await exigirPermissao("clientes:ver");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  if (!(await podeVerCliente(db, eu, id))) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  const hoje = hojeISO();
  const linhas = await horariosDaAluna(db, id, hoje);
  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      <Link href={`/clientes/${id}`} className="link print:hidden">
        ← Voltar à ficha
      </Link>
      <section className="cartao p-4 print:border-tinta/30 sm:p-6">
        <Marca pequena />
        <h1 className="subtitulo mt-4 break-words">{c.nome}</h1>
        <p className="texto-suave">Cartão de horários</p>
        {linhas.length === 0 ? (
          <p className="vazio mt-4 print:border-0 print:py-0">Sem turmas ativas.</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2 text-sm">
            {linhas.map((l, i) => (
              <li key={i} className="break-words">
                {NOME_DIA[l.diaSemana]} · {l.inicio.slice(0, 5)}–{l.fim.slice(0, 5)} · {l.turmaNome} · Prof.{" "}
                {l.professoraNome.split(" ")[0]}
                <span className="texto-suave block text-xs">{ROTULO_FORMA[l.formaPagamento]}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="texto-suave mt-4 text-xs">Emitido em {dataBR(hoje)}</p>
      </section>
      <BotaoImprimir />
      {linhas.length > 0 && pode(eu.papeis, "whatsapp:gerenciar") && c.aceitaWhatsapp && (
        <FormFinanceiro
          action={cartaoAction.bind(null, id)}
          campos={[]}
          botao="Enviar pelo WhatsApp"
          ok="Cartão enviado pelo WhatsApp."
          classeBotao="btn-secundario"
          className="flex flex-col gap-2 print:hidden"
        />
      )}
    </div>
  );
}

export default function Horarios({ params }: PageProps<"/clientes/[id]/horarios">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
