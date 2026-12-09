import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { DURACOES, listarFisioterapeutas } from "@/lib/atendimentos";
import { dataPorExtenso, dataReal, hojeISO, somarDias } from "@/lib/datas";
import { horariosVagos } from "@/lib/horarios-vagos";
import { pode } from "@/lib/permissoes";

// Parâmetro repetido chega como array: só string vale.
type Busca = { profissionalId?: unknown; duracao?: unknown; de?: unknown; ate?: unknown };
const str = (v: unknown) => (typeof v === "string" ? v : "");
const ERROS = new Set(["Duração inválida", "Período inválido"]);

const campo = "entrada";

async function Conteudo({ searchParams }: { searchParams: Promise<Busca> }) {
  const eu = await exigirPermissao("agenda:ver");
  const b = await searchParams;
  const todas = pode(eu.papeis, "agenda:todas");
  const fisios = await listarFisioterapeutas(db);
  // Sem agenda:todas o parâmetro é ignorado: cada uma vê só a própria agenda.
  const padrao = fisios.some((f) => f.id === eu.id) ? eu.id : (fisios[0]?.id ?? "");
  const pedida = str(b.profissionalId);
  const profissionalId = todas ? (fisios.some((f) => f.id === pedida) ? pedida : padrao) : eu.id;
  const hoje = hojeISO();
  const de = dataReal(str(b.de)) ? str(b.de) : hoje;
  const ate = str(b.ate) || somarDias(de, 6);
  const duracao = DURACOES.includes(Number(str(b.duracao))) ? Number(str(b.duracao)) : 60;

  let vagas: Awaited<ReturnType<typeof horariosVagos>> = [];
  let erro: string | null = null;
  if (profissionalId) {
    try {
      vagas = await horariosVagos(db, { profissionalId, duracaoMin: duracao, de, ate });
    } catch (e) {
      if (e instanceof Error && ERROS.has(e.message)) erro = e.message;
      else throw e;
    }
  }
  const dias = Map.groupBy(vagas, (v) => v.data);

  return (
    <>
      <Link href="/agenda" className="link text-sm">
        ‹ Agenda
      </Link>
      <h1 className="titulo">Horários vagos</h1>
      {todas && fisios.length === 0 ? (
        <p className="vazio mt-4 max-w-md">Nenhuma fisioterapeuta ativa.</p>
      ) : (
        <form method="get" className="formulario mt-4">
          {todas && (
            <label className="campo">
              Profissional
              <select name="profissionalId" defaultValue={profissionalId} className={campo}>
                {fisios.map((f) => (
                  <option key={f.id} value={f.id}>{f.nome}</option>
                ))}
              </select>
            </label>
          )}
          <label className="campo">
            Duração
            <select name="duracao" defaultValue={String(duracao)} className={campo}>
              {DURACOES.map((d) => (
                <option key={d} value={d}>{d} min</option>
              ))}
            </select>
          </label>
          <label className="campo">
            De
            <input name="de" type="date" required defaultValue={de} className={campo} />
          </label>
          <label className="campo">
            Até
            <input name="ate" type="date" required defaultValue={ate} className={campo} />
          </label>
          <button type="submit" className="btn-primario">
            Buscar
          </button>
        </form>
      )}
      {erro && (
        <p role="alert" className="aviso-erro mt-4 max-w-md">
          {erro}
        </p>
      )}
      {profissionalId && !erro && vagas.length === 0 && <p className="vazio mt-6 max-w-md">Nenhum horário livre no período</p>}
      {[...dias].map(([data, lista]) => (
        <section key={data} className="mt-6">
          <h2 className="font-marca text-xl leading-tight text-tinta">{dataPorExtenso(data)}</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {lista.map((v) => {
              const q = new URLSearchParams({ profissionalId, data, inicio: v.inicio, duracao: String(duracao) });
              return (
                <li key={v.inicio}>
                  <Link
                    href={`/agenda/novo?${q}`}
                    className="btn-secundario min-w-16 px-3"
                  >
                    {v.inicio}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

export default function HorariosVagos({ searchParams }: PageProps<"/agenda/horarios-vagos">) {
  return (
    <Suspense>
      <Conteudo searchParams={searchParams as Promise<Busca>} />
    </Suspense>
  );
}
