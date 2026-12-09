import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { dataBR, hojeISO } from "@/lib/datas";
import { listarDiasSemAula } from "@/lib/feriados";
import { listarTurmas } from "@/lib/turmas";
import { adicionarDiaSemAulaAction, carregarFeriadosAction, removerDiaSemAulaAction } from "../actions";
import { BotaoAcao, FormDiaSemAula } from "../formulario";

const botaoSec = "btn-secundario";

async function Conteudo({ searchParams }: { searchParams: Promise<{ ano?: string }> }) {
  await exigirPermissao("turmas:gerenciar");
  const { ano: a } = await searchParams;
  const atual = Number(hojeISO().slice(0, 4));
  const n = /^\d{4}$/.test(a ?? "") ? Number(a) : atual;
  const ano = n >= 2000 && n <= 2100 ? n : atual;
  const [dias, turmas] = await Promise.all([
    listarDiasSemAula(db, `${ano}-01-01`, `${ano}-12-31`),
    listarTurmas(db, {}),
  ]);

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link href={`/turmas/feriados?ano=${Math.max(2000, ano - 1)}`} aria-label="Ano anterior" className={botaoSec}>‹</Link>
        <span className="min-w-16 text-center font-medium">{ano}</span>
        <Link href={`/turmas/feriados?ano=${Math.min(2100, ano + 1)}`} aria-label="Próximo ano" className={botaoSec}>›</Link>
      </div>

      <div className="mt-4 max-w-md">
        <BotaoAcao action={carregarFeriadosAction.bind(null, ano)} rotulo={`Carregar feriados nacionais de ${ano}`} />
      </div>

      {dias.length === 0 ? (
        <p className="vazio mt-6 max-w-md">Nenhum dia sem aula em {ano}.</p>
      ) : (
        <ul className="lista mt-6 max-w-md">
          {dias.map((d) => (
            <li key={d.id} className="flex flex-col gap-2 px-4 py-3">
              <div className="flex flex-col">
                <span className="font-medium">{dataBR(d.data)} · {d.motivo}</span>
                <span className="texto-suave">{d.turmaNome ?? "Clínica toda"}</span>
              </div>
              <BotaoAcao action={removerDiaSemAulaAction.bind(null, d.id)} rotulo="Remover" />
            </li>
          ))}
        </ul>
      )}

      <h2 className="subtitulo mt-10">Bloquear um dia</h2>
      <FormDiaSemAula action={adicionarDiaSemAulaAction} turmas={turmas.map((t) => ({ id: t.id, nome: t.nome }))} ano={ano} />
    </>
  );
}

export default function Feriados({ searchParams }: PageProps<"/turmas/feriados">) {
  return (
    <>
      <Link href="/turmas" className="link text-sm">
        ‹ Grade
      </Link>
      <h1 className="titulo">Feriados e dias sem aula</h1>
      <Suspense>
        <Conteudo searchParams={searchParams as Promise<{ ano?: string }>} />
      </Suspense>
    </>
  );
}
