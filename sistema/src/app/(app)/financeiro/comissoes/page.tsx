import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { FORMAS_RECEBIMENTO, mesAnterior, proximoMes, ROTULO_FORMA_RECEBIMENTO } from "@/lib/cobrancas";
import { dataBR, hojeISO } from "@/lib/datas";
import { reais } from "@/lib/dinheiro";
import { rotuloMes } from "@/lib/planos";
import { comissoesDoMes, listarRegras, ROTULO_BASE } from "@/lib/relatorios";
import { listarUsuarios } from "@/lib/usuarios";
import { desativarRegraAction, pagarComissaoAction, regraComissaoAction } from "../despesas-actions";
import { FormFinanceiro } from "../form";
import { str } from "../ui";

const reaisTexto = (c: number) => (c / 100).toFixed(2).replace(".", ",");

async function Conteudo({ searchParams }: { searchParams: Promise<{ mes?: unknown }> }) {
  await exigirPermissao("financeiro:ver");
  const hoje = hojeISO();
  const m = str((await searchParams).mes);
  const mes = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : mesAnterior(hoje.slice(0, 7));
  const [linhas, regras, usuarios] = await Promise.all([comissoesDoMes(db, mes), listarRegras(db), listarUsuarios(db)]);
  const profissionais = usuarios.filter((u) => u.ativo && (u.papeis.includes("fisioterapeuta") || u.papeis.includes("professora")));
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/financeiro/comissoes?mes=${mesAnterior(mes)}`} aria-label="Mês anterior" className="btn-secundario">‹</Link>
        <span className="min-w-24 text-center font-medium capitalize">{rotuloMes(mes)}</span>
        <Link href={`/financeiro/comissoes?mes=${proximoMes(mes)}`} aria-label="Próximo mês" className="btn-secundario">›</Link>
      </div>
      <h2 className="subtitulo mt-6 mb-3">Relatório do mês</h2>
      {linhas.length === 0 ? (
        <p className="vazio">Nenhuma regra de comissão cadastrada.</p>
      ) : (
        <ul className="lista">
          {linhas.map((l) => (
            <li key={l.profissionalId} className="px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-medium">{l.profissionalNome}</span>
                  <span className="texto-suave block">
                    {l.aulas} {l.aulas === 1 ? "aula dada" : "aulas dadas"} · {l.atendimentos} {l.atendimentos === 1 ? "atendimento" : "atendimentos"}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="font-medium tabular-nums">{reais(l.valorCentavos)}</span>
                  {l.paga ? <span className="selo selo-ok">Paga {l.paga.pagoEm ? dataBR(l.paga.pagoEm) : ""}</span> : <span className="selo selo-neutro">A pagar</span>}
                </span>
              </div>
              {!l.paga && l.valorCentavos > 0 && (
                <details className="mt-1">
                  <summary className="link cursor-pointer text-sm">Pagar comissão</summary>
                  <FormFinanceiro
                    action={pagarComissaoAction.bind(null, l.profissionalId, mes)}
                    botao="Registrar pagamento"
                    ok="Comissão paga e lançada nas despesas."
                    className="formulario mt-2"
                    campos={[
                      { nome: "valor", rotulo: "Valor (R$)", tipo: "dinheiro", obrigatorio: true, padrao: reaisTexto(l.valorCentavos) },
                      { nome: "pagoEm", rotulo: "Data", tipo: "data", obrigatorio: true, padrao: hoje },
                      { nome: "forma", rotulo: "Forma", tipo: "selecao", padrao: "pix", opcoes: FORMAS_RECEBIMENTO.map((f) => ({ valor: f, rotulo: ROTULO_FORMA_RECEBIMENTO[f] })) },
                    ]}
                  />
                </details>
              )}
            </li>
          ))}
        </ul>
      )}

      <h2 className="subtitulo mt-8 mb-3">Regras</h2>
      {regras.length > 0 && (
        <ul className="lista mb-4">
          {regras.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span className="min-w-0">
                <span className="block font-medium">{r.profissionalNome}</span>
                <span className="texto-suave block">
                  {ROTULO_BASE[r.base as keyof typeof ROTULO_BASE]}: {r.tipo === "fixo" ? reais(r.valor) : `${(r.valor / 100).toLocaleString("pt-BR")}% do valor`}
                </span>
              </span>
              <form action={desativarRegraAction.bind(null, r.id)}>
                <button type="submit" className="btn-secundario">Remover</button>
              </form>
            </li>
          ))}
        </ul>
      )}
      <section className="cartao p-4 sm:p-6">
        <h3 className="font-medium">Nova regra</h3>
        <p className="texto-suave mt-1">Aula dada: aula com ao menos uma aluna presente. Percentual: sobre o valor do atendimento avulso, ou do pacote dividido pelas sessões.</p>
        <FormFinanceiro
          action={regraComissaoAction}
          botao="Salvar regra"
          ok="Regra salva."
          className="formulario mt-3"
          campos={[
            { nome: "profissionalId", rotulo: "Profissional", tipo: "selecao", obrigatorio: true, opcoes: [{ valor: "", rotulo: "Escolha..." }, ...profissionais.map((u) => ({ valor: u.id, rotulo: u.nome }))] },
            { nome: "base", rotulo: "Base", tipo: "selecao", padrao: "aula", opcoes: [{ valor: "aula", rotulo: ROTULO_BASE.aula }, { valor: "atendimento", rotulo: ROTULO_BASE.atendimento }] },
            { nome: "tipo", rotulo: "Tipo", tipo: "selecao", padrao: "fixo", opcoes: [{ valor: "fixo", rotulo: "Valor fixo (R$)" }, { valor: "percentual", rotulo: "Percentual (%), só atendimento" }] },
            { nome: "valor", rotulo: "Valor", tipo: "dinheiro", obrigatorio: true, ajuda: "R$ por aula/atendimento, ou % (ex.: 30)." },
          ]}
        />
      </section>
    </>
  );
}

export default function Comissoes({ searchParams }: PageProps<"/financeiro/comissoes">) {
  return (
    <>
      <Link href="/financeiro" className="link text-sm">‹ Financeiro</Link>
      <div className="cabecalho">
        <h1 className="titulo">Comissões</h1>
      </div>
      <Suspense>
        <Conteudo searchParams={searchParams as Promise<{ mes?: unknown }>} />
      </Suspense>
    </>
  );
}
