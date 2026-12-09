import { alertasDaAnamnese, SECOES_ANAMNESE, textoDoCampo, type DadosAnamnese } from "@/lib/anamnese-campos";
import { dataHoraBR } from "@/lib/datas";

/** Pontos de atenção (restrições, condições, gestação, dor forte). Nada se não houver. */
export function AlertasAnamnese({ dados }: { dados: DadosAnamnese }) {
  const alertas = alertasDaAnamnese(dados);
  if (!alertas.length) return null;
  return (
    <div role="note" className="rounded-lg border border-dourado/50 bg-dourado/10 px-3 py-2">
      <p className="text-sm font-medium text-dourado-escuro">Atenção</p>
      <ul className="mt-1 list-disc pl-5 text-sm">
        {alertas.map((a, i) => (
          <li key={i} className="whitespace-pre-wrap break-words">
            {a}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Leitura de uma versão da anamnese, só com as seções preenchidas. */
export function VerAnamnese({ dados, autorNome, autorCrefito, criadoEm }: { dados: DadosAnamnese; autorNome: string; autorCrefito: string | null; criadoEm: Date }) {
  const condicoes = Array.isArray(dados.condicoes) ? dados.condicoes : [];
  return (
    <div className="flex flex-col gap-4">
      <p className="texto-suave">
        Preenchida por {autorNome}
        {autorCrefito ? ` · CREFITO ${autorCrefito}` : ""} · {dataHoraBR(criadoEm)}
      </p>
      <AlertasAnamnese dados={dados} />
      {SECOES_ANAMNESE.map((sec) => {
        const campos = sec.campos.filter((c) => textoDoCampo(dados, c.chave));
        const comCondicoes = sec.titulo === "Saúde" && condicoes.length > 0;
        if (!campos.length && !comCondicoes) return null;
        return (
          <section key={sec.titulo}>
            <h3 className="text-sm font-medium text-tinta/70">{sec.titulo}</h3>
            <dl className="mt-1 divide-y divide-tinta/5">
              {comCondicoes && (
                <div className="py-1.5">
                  <dt className="text-sm">Doenças e condições</dt>
                  <dd className="break-words">{condicoes.join(", ")}</dd>
                </div>
              )}
              {campos.map((c) => (
                <div key={c.chave} className="py-1.5">
                  <dt className="text-sm">{c.rotulo}</dt>
                  <dd className="whitespace-pre-wrap break-words">{textoDoCampo(dados, c.chave)}</dd>
                </div>
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
