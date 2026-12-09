import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { resumoHorarios } from "@/lib/dias";
import { pode } from "@/lib/permissoes";
import { listarTurmas } from "@/lib/turmas";

async function Lista({ searchParams }: { searchParams: Promise<{ inativas?: string }> }) {
  await exigirPermissao("turmas:gerenciar");
  const { inativas } = await searchParams;
  const lista = await listarTurmas(db, { incluirInativas: inativas === "1" });
  return (
    <>
      <form className="mt-6 flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" name="inativas" value="1" defaultChecked={inativas === "1"} className="caixa" />
          Mostrar inativas
        </label>
        <button type="submit" className="btn-secundario">
          Filtrar
        </button>
      </form>
      {lista.length === 0 ? (
        <p className="vazio mt-6">Nenhuma turma cadastrada.</p>
      ) : (
        <ul className="lista mt-6">
          {lista.map((t) => (
            <li key={t.id}>
              <Link href={`/turmas/${t.id}`} className="item-lista flex-col items-start gap-0.5">
                <span className="font-medium">
                  {t.nome}
                  {!t.ativa && <span className="selo selo-neutro ml-2">(inativa)</span>}
                </span>
                <span className="texto-suave">{t.professoraNome}</span>
                <span className="texto-suave">{resumoHorarios(t.horarios) || "Sem horários"}</span>
                <span className="texto-suave">{t.matriculadas}/{t.capacidade} alunas</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

async function BotaoNova() {
  const eu = await exigirPermissao("turmas:ver");
  if (!pode(eu.papeis, "turmas:gerenciar")) return null;
  return (
    <Link href="/turmas/nova" className="btn-primario">
      Nova turma
    </Link>
  );
}

export default function Turmas({ searchParams }: PageProps<"/turmas/lista">) {
  return (
    <>
      <div className="cabecalho">
        <h1 className="titulo">Turmas</h1>
        <Suspense>
          <BotaoNova />
        </Suspense>
      </div>
      <Suspense>
        <Lista searchParams={searchParams as Promise<{ inativas?: string }>} />
      </Suspense>
    </>
  );
}
