import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { listarTestes, prazoReavaliacaoPadrao } from "@/lib/evolucao";
import { criarTesteAction, editarTesteAction, prazoPadraoAction } from "../actions";
import { FormPrazo, FormTeste } from "../formularios";

async function Conteudo() {
  await exigirPermissao("prontuario:todos");
  const [testes, prazo] = await Promise.all([listarTestes(db), prazoReavaliacaoPadrao(db)]);
  return (
    <>
      <section className="max-w-md">
        <h2 className="subtitulo">Prazo de reavaliação</h2>
        <p className="texto-suave mt-1">Padrão da clínica, em meses. Cada aluno pode ter um prazo próprio na tela de evolução dele.</p>
        <div className="mt-3">
          <FormPrazo action={prazoPadraoAction} meses={prazo} rotulo="Meses" />
        </div>
      </section>
      <section className="mt-10 max-w-2xl">
        <h2 className="subtitulo">Testes da avaliação</h2>
        <p className="texto-suave mt-1">
          Teste desativado some das novas avaliações e continua nas antigas. Testes de número entram no gráfico de evolução.
        </p>
        <ul className="mt-4 flex flex-col gap-3">
          {testes.map((t) => (
            <li key={t.id}>
              <details className="cartao p-4">
                <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 font-medium break-words">
                    {t.nome}
                    {t.unidade ? ` (${t.unidade})` : ""}
                  </span>
                  <span className="flex gap-1">
                    <span className="selo selo-neutro">{t.tipo === "numero" ? "Número" : "Texto"}</span>
                    {t.temLado && <span className="selo selo-neutro">D/E</span>}
                    {!t.ativo && <span className="selo selo-alerta">Inativo</span>}
                  </span>
                </summary>
                <div className="mt-3">
                  <FormTeste action={editarTesteAction.bind(null, t.id)} inicial={t} />
                </div>
              </details>
            </li>
          ))}
        </ul>
        <h3 className="subtitulo mt-8">Novo teste</h3>
        <div className="mt-3">
          <FormTeste action={criarTesteAction} />
        </div>
      </section>
    </>
  );
}

export default function ConfiguracoesEvolucao() {
  return (
    <>
      <h1 className="titulo">Evolução do aluno</h1>
      <p className="texto-suave mt-1 mb-6">Testes da avaliação e prazo de reavaliação.</p>
      <Suspense>
        <Conteudo />
      </Suspense>
    </>
  );
}
