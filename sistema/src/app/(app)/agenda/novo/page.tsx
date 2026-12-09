import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { DURACOES, listarFisioterapeutas, ROTULO_TIPO } from "@/lib/atendimentos";
import { buscarClientes } from "@/lib/clientes";
import { hojeISO } from "@/lib/datas";
import { ROTULO_DIA } from "@/lib/dias";
import { pode } from "@/lib/permissoes";
import { criarAtendimentoAction } from "../actions";
import { FormNovoAtendimento } from "../formulario";

// Parâmetro repetido chega como array: só string vale.
type Busca = { clienteId?: unknown; profissionalId?: unknown; data?: unknown; inicio?: unknown; duracao?: unknown };
const str = (v: unknown) => (typeof v === "string" ? v : "");

async function Conteudo({ searchParams }: { searchParams: Promise<Busca> }) {
  const eu = await exigirPermissao("agenda:ver");
  const b = await searchParams;
  const todas = pode(eu.papeis, "agenda:todas");
  // buscarClientes sem busca devolve só as ativas, por nome.
  const [clientes, profissionais] = await Promise.all([buscarClientes(db, {}), todas ? listarFisioterapeutas(db) : undefined]);
  const duracao = Number(str(b.duracao));
  return (
    <>
      <Link href="/agenda" className="link text-sm">
        ‹ Agenda
      </Link>
      <h1 className="titulo">Novo atendimento</h1>
      <FormNovoAtendimento
        action={criarAtendimentoAction}
        clientes={clientes.map((c) => ({ id: c.id, nome: c.nome }))}
        profissionais={profissionais}
        duracoes={DURACOES}
        tipos={ROTULO_TIPO}
        dias={ROTULO_DIA}
        inicial={{
          clienteId: str(b.clienteId),
          profissionalId: str(b.profissionalId),
          data: str(b.data) || hojeISO(),
          inicio: str(b.inicio),
          duracaoMin: DURACOES.includes(duracao) ? duracao : 60,
        }}
      />
    </>
  );
}

export default function NovoAtendimento({ searchParams }: PageProps<"/agenda/novo">) {
  return (
    <Suspense>
      <Conteudo searchParams={searchParams as Promise<Busca>} />
    </Suspense>
  );
}
