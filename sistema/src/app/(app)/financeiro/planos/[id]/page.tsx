import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarPlano, ROTULO_TIPO_PLANO, type TipoPlano } from "@/lib/planos";
import { editarPlanoAction } from "../../actions";
import { FormFinanceiro } from "../../form";
import { UUID } from "../../ui";
import { camposPlano } from "../campos";

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermissao("financeiro:ver");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const p = await buscarPlano(db, id);
  if (!p) notFound();
  return (
    <>
      <div className="cabecalho">
        <div>
          <h1 className="titulo">{p.nome}</h1>
          <p className="texto-suave">{ROTULO_TIPO_PLANO[p.tipo as TipoPlano]}</p>
        </div>
      </div>
      <FormFinanceiro action={editarPlanoAction.bind(null, id)} botao="Salvar" campos={camposPlano(p)} />
    </>
  );
}

export default function EditarPlano({ params }: PageProps<"/financeiro/planos/[id]">) {
  return (
    <>
      <Link href="/financeiro/planos" className="link text-sm">‹ Planos</Link>
      <Suspense>
        <Conteudo params={params} />
      </Suspense>
    </>
  );
}
