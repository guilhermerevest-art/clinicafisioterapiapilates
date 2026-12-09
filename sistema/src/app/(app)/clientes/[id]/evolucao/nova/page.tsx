import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarCliente } from "@/lib/clientes";
import { hojeISO } from "@/lib/datas";
import { listarTestes, NIVEIS, podeVerEvolucao, ROTULO_NIVEL, veEvolucao } from "@/lib/evolucao";
import { novaAvaliacaoAction } from "../../../../evolucao/actions";
import { FormAvaliacao } from "../../../../evolucao/formularios";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  const eu = await exigirPermissao("clientes:ver");
  const { id } = await params;
  if (!UUID.test(id) || !veEvolucao(eu) || !(await podeVerEvolucao(db, eu, id))) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  const testes = await listarTestes(db, { soAtivos: true });
  return (
    <>
      <Link href={`/clientes/${id}/evolucao`} className="link text-sm">
        ‹ Avaliações e evolução
      </Link>
      <div className="cabecalho">
        <div className="min-w-0">
          <h1 className="titulo">Nova avaliação</h1>
          <p className="texto-suave">{c.nome}</p>
        </div>
      </div>
      {!eu.crefito ? (
        <p className="aviso-erro max-w-md">Cadastre o seu CREFITO em Usuários para assinar avaliações.</p>
      ) : (
        <>
          <p className="texto-suave mb-4">
            Assina: {eu.nome} · CREFITO {eu.crefito}
          </p>
          <FormAvaliacao
            action={novaAvaliacaoAction.bind(null, id)}
            hoje={hojeISO()}
            tipoPadrao={eu.papeis.includes("fisioterapeuta") && !eu.papeis.includes("professora") ? "fisio" : "pilates"}
            niveis={NIVEIS.map((n) => ({ valor: n, rotulo: ROTULO_NIVEL[n] }))}
            testes={testes.map((t) => ({ id: t.id, nome: t.nome, unidade: t.unidade, tipo: t.tipo, temLado: t.temLado }))}
          />
        </>
      )}
    </>
  );
}

export default function NovaAvaliacao({ params }: PageProps<"/clientes/[id]/evolucao/nova">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
