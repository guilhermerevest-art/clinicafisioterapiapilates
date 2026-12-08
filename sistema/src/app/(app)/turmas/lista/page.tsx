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
          <input type="checkbox" name="inativas" value="1" defaultChecked={inativas === "1"} className="size-5" />
          Mostrar inativas
        </label>
        <button type="submit" className="min-h-11 rounded border border-tinta/30 px-4 py-2 text-sm hover:bg-tinta/5">
          Filtrar
        </button>
      </form>
      {lista.length === 0 ? (
        <p className="mt-6 text-sm text-tinta/70">Nenhuma turma cadastrada.</p>
      ) : (
        <ul className="mt-6 flex flex-col divide-y divide-tinta/10 rounded border border-tinta/10 bg-white">
          {lista.map((t) => (
            <li key={t.id}>
              <Link href={`/turmas/${t.id}`} className="flex min-h-11 flex-col gap-0.5 px-4 py-3 hover:bg-fundo">
                <span className="font-medium">
                  {t.nome}
                  {!t.ativa && <span className="ml-2 text-xs text-tinta/60">(inativa)</span>}
                </span>
                <span className="text-sm text-tinta/70">{t.professoraNome}</span>
                <span className="text-sm text-tinta/70">{resumoHorarios(t.horarios) || "Sem horários"}</span>
                <span className="text-sm text-tinta/70">{t.matriculadas}/{t.capacidade} alunas</span>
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
    <Link href="/turmas/nova" className="inline-flex min-h-11 items-center rounded bg-dourado px-4 py-2 text-sm font-medium text-white hover:bg-dourado-claro">
      Nova turma
    </Link>
  );
}

export default function Turmas({ searchParams }: PageProps<"/turmas/lista">) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-marca text-3xl">Turmas</h1>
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
