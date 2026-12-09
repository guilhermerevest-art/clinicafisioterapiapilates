import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { listarExercicios } from "@/lib/exercicios";
import { FormFinanceiro, type Campo } from "../financeiro/form";
import { criarExercicioAction, editarExercicioAction } from "./actions";

const campos = (e?: { nome: string; descricao: string | null; seriesPadrao: string | null; videoUrl: string | null; ativo: boolean }): Campo[] => [
  { nome: "nome", rotulo: "Nome", obrigatorio: true, padrao: e?.nome },
  { nome: "descricao", rotulo: "Como fazer (opcional)", tipo: "area", padrao: e?.descricao ?? "" },
  { nome: "seriesPadrao", rotulo: "Séries e repetições (opcional)", padrao: e?.seriesPadrao ?? "", ajuda: "Ex.: 3 x 10, 3 x 30 s" },
  { nome: "videoUrl", rotulo: "Link do vídeo (opcional)", padrao: e?.videoUrl ?? "", ajuda: "YouTube, Google Drive… começando com https://" },
  ...(e ? [{ nome: "ativo", rotulo: "Ativo (aparece para prescrever)", tipo: "caixa" as const, padrao: e.ativo ? "on" : "" }] : []),
];

async function Conteudo() {
  await exigirPermissao("prontuario:ver");
  const lista = await listarExercicios(db, { inativos: true });
  return (
    <>
      <section className="cartao p-4 sm:p-6">
        <h2 className="subtitulo">Novo exercício</h2>
        <FormFinanceiro action={criarExercicioAction} campos={campos()} botao="Adicionar" ok="Exercício adicionado." />
      </section>
      <h2 className="subtitulo mt-8">Catálogo</h2>
      {lista.length === 0 ? (
        <p className="vazio mt-3">Nenhum exercício ainda.</p>
      ) : (
        <ul className="lista mt-3">
          {lista.map((e) => (
            <li key={e.id}>
              <details className="group px-4 py-3">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block break-words font-medium">{e.nome}</span>
                    <span className="texto-suave">
                      {e.seriesPadrao ?? "Sem séries padrão"}
                      {e.videoUrl ? " · com vídeo" : ""}
                    </span>
                  </span>
                  {!e.ativo && <span className="selo selo-neutro shrink-0">Inativo</span>}
                </summary>
                <div className="mt-3">
                  <FormFinanceiro action={editarExercicioAction.bind(null, e.id)} campos={campos(e)} botao="Salvar" ok="Salvo." classeBotao="btn-secundario" />
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function Exercicios() {
  return (
    <>
      <div className="cabecalho">
        <div>
          <h1 className="titulo">Exercícios para casa</h1>
          <p className="texto-suave">Catálogo usado nas prescrições. Mudar aqui não altera o que já foi prescrito.</p>
        </div>
      </div>
      <Suspense>
        <Conteudo />
      </Suspense>
    </>
  );
}
