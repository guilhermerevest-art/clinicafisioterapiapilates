import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarCliente, clienteDaProfessora } from "@/lib/clientes";
import { dataBR, hojeISO } from "@/lib/datas";
import { NOME_DIA } from "@/lib/dias";
import { horariosDaAluna, ROTULO_FORMA } from "@/lib/matriculas";
import { pode } from "@/lib/permissoes";
import { BotaoImprimir } from "./imprimir";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  const eu = await exigirPermissao("clientes:ver");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  if (!pode(eu.papeis, "clientes:editar") && !(await clienteDaProfessora(db, id, eu.id))) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  const hoje = hojeISO();
  const linhas = await horariosDaAluna(db, id, hoje);
  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      <Link href={`/clientes/${id}`} className="inline-flex min-h-11 items-center text-sm underline print:hidden">
        ← Voltar à ficha
      </Link>
      <section className="rounded border border-tinta/30 p-4">
        <div className="flex items-center gap-3">
          <Image src="/logo-rtb-marca.svg" alt="" width={40} height={40} />
          <p className="font-marca text-lg leading-tight">Rute Barcelos Fisioterapia &amp; Pilates</p>
        </div>
        <h1 className="mt-4 break-words font-marca text-2xl">{c.nome}</h1>
        <p className="text-sm text-tinta/60">Cartão de horários</p>
        {linhas.length === 0 ? (
          <p className="mt-4 text-sm">Sem turmas ativas.</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2 text-sm">
            {linhas.map((l, i) => (
              <li key={i} className="break-words">
                {NOME_DIA[l.diaSemana]} · {l.inicio.slice(0, 5)}–{l.fim.slice(0, 5)} · {l.turmaNome} · Prof.{" "}
                {l.professoraNome.split(" ")[0]}
                <span className="block text-xs text-tinta/60">{ROTULO_FORMA[l.formaPagamento]}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-xs text-tinta/60">Emitido em {dataBR(hoje)}</p>
      </section>
      <BotaoImprimir />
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
