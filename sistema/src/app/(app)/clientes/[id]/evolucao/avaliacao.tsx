import { imc, ROTULO_TIPO_AVALIACAO, SECOES_EXAME, type TipoAvaliacao } from "@/lib/avaliacao-campos";
import { dataBR, dataHoraBR } from "@/lib/datas";
import { ROTULO_NIVEL, type AvaliacaoCompleta, type Nivel } from "@/lib/evolucao";

const fmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

function Assinatura({ nome, crefito, em }: { nome: string; crefito: string; em: Date }) {
  return (
    <p className="texto-suave">
      {nome} · CREFITO {crefito} · {dataHoraBR(em)}
    </p>
  );
}

/** Exame físico estruturado, só as seções preenchidas. */
function Exame({ exame }: { exame: Record<string, string | number> | null }) {
  if (!exame) return null;
  const valorImc = imc(exame);
  return (
    <>
      {SECOES_EXAME.map((sec) => {
        const preenchidos = sec.campos.filter((c) => exame[c.chave] !== undefined && exame[c.chave] !== "");
        if (!preenchidos.length) return null;
        return (
          <div key={sec.titulo} className="mt-3">
            <p className="text-sm font-medium text-tinta/70">{sec.titulo}</p>
            <dl className="divide-y divide-tinta/5">
              {preenchidos.map((c) => {
                const v = exame[c.chave];
                const txt = typeof v === "number" ? `${fmt.format(v)}${c.tipo === "numero" && c.unidade && c.unidade !== "0 a 10" ? ` ${c.unidade}` : ""}` : v;
                return c.tipo === "texto" ? (
                  <div key={c.chave} className="py-1.5">
                    <dt className="text-sm">{c.rotulo}</dt>
                    <dd className="whitespace-pre-wrap break-words">{txt}</dd>
                  </div>
                ) : (
                  <div key={c.chave} className="flex flex-wrap justify-between gap-x-4 py-1.5">
                    <dt className="min-w-0 text-sm">{c.rotulo}</dt>
                    <dd className="text-sm font-medium tabular-nums break-words">{txt}</dd>
                  </div>
                );
              })}
              {sec.campos.some((c) => c.chave === "altura") && valorImc !== null && (
                <div className="flex flex-wrap justify-between gap-x-4 py-1.5">
                  <dt className="min-w-0 text-sm">IMC</dt>
                  <dd className="text-sm font-medium tabular-nums">{fmt.format(valorImc)}</dd>
                </div>
              )}
            </dl>
          </div>
        );
      })}
    </>
  );
}

/** Uma avaliação assinada, com medidas e adendos. Usada na tela e no relatório. */
export function CartaoAvaliacao({ a, children }: { a: AvaliacaoCompleta; children?: React.ReactNode }) {
  return (
    <article className="cartao p-4 break-inside-avoid sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="subtitulo">
          Avaliação {ROTULO_TIPO_AVALIACAO[a.tipo as TipoAvaliacao] ?? ""} · {dataBR(a.data)}
        </h2>
        {a.nivel && <span className="selo selo-ouro">{ROTULO_NIVEL[a.nivel as Nivel]}</span>}
      </header>
      <Assinatura nome={a.profissionalNome} crefito={a.profissionalCrefito} em={a.criadoEm} />
      {a.objetivos && (
        <div className="mt-3">
          <p className="text-sm font-medium text-tinta/70">Objetivos combinados</p>
          <p className="whitespace-pre-wrap break-words">{a.objetivos}</p>
        </div>
      )}
      <Exame exame={a.exame} />
      {a.medidas.length > 0 && a.exame && <p className="mt-3 text-sm font-medium text-tinta/70">Testes</p>}
      {a.medidas.length > 0 && (
        <dl className={`${a.exame ? "mt-1" : "mt-3"} divide-y divide-tinta/5`}>
          {a.medidas.map((m) => (
            <div key={`${m.testeId}:${m.lado}`} className="flex flex-wrap justify-between gap-x-4 py-1.5">
              <dt className="min-w-0 text-sm">
                {m.nome}
                {m.lado ? ` (${m.lado})` : ""}
              </dt>
              <dd className="text-sm font-medium tabular-nums break-words">
                {m.valorNumero !== null ? `${fmt.format(m.valorNumero)}${m.unidade ? ` ${m.unidade}` : ""}` : m.valorTexto}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {a.observacoes && (
        <div className="mt-3">
          <p className="text-sm font-medium text-tinta/70">Observações</p>
          <p className="whitespace-pre-wrap break-words">{a.observacoes}</p>
        </div>
      )}
      <p className="texto-suave mt-3">Próxima reavaliação: {dataBR(a.proximaReavaliacao)}</p>
      {a.adendos.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2 border-l-2 border-dourado/40 pl-3">
          {a.adendos.map((ad) => (
            <li key={ad.id}>
              <p className="text-sm font-medium text-dourado-escuro">Adendo</p>
              <p className="whitespace-pre-wrap break-words">{ad.texto}</p>
              <Assinatura nome={ad.profissionalNome} crefito={ad.profissionalCrefito} em={ad.criadoEm} />
            </li>
          ))}
        </ul>
      )}
      {children}
    </article>
  );
}
