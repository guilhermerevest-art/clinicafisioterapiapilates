import type { Plano } from "@/lib/planos";
import { ROTULO_SERVICO, ROTULO_TIPO_PLANO, SERVICOS, TIPOS_PLANO } from "@/lib/planos";
import type { Campo } from "../form";

const reaisTexto = (c: number) => (c / 100).toFixed(2).replace(".", ",");

export function camposPlano(p?: Plano): Campo[] {
  return [
    p
      ? { nome: "tipo", rotulo: "", tipo: "oculto", padrao: p.tipo }
      : { nome: "tipo", rotulo: "Tipo", tipo: "selecao", padrao: "mensalidade_pilates", opcoes: TIPOS_PLANO.map((t) => ({ valor: t, rotulo: ROTULO_TIPO_PLANO[t] })) },
    { nome: "nome", rotulo: "Nome", obrigatorio: true, padrao: p?.nome ?? "", ajuda: "Ex.: Pilates 2x por semana" },
    { nome: "valor", rotulo: "Valor (R$)", tipo: "dinheiro", obrigatorio: true, padrao: p ? reaisTexto(p.valorCentavos) : "", ajuda: "Mensalidade: valor por mês. Pacote: valor total." },
    ...(!p || p.tipo === "mensalidade_pilates" ? [{ nome: "vezesSemana", rotulo: "Vezes por semana (mensalidade)", tipo: "numero" as const, min: 1, max: 7, padrao: p?.vezesSemana ? String(p.vezesSemana) : "" }] : []),
    ...(!p || p.tipo === "pacote_fisio"
      ? [
          { nome: "sessoes", rotulo: "Sessões (pacote)", tipo: "numero" as const, min: 1, max: 100, padrao: p?.sessoes ? String(p.sessoes) : "" },
          { nome: "validadeDias", rotulo: "Validade em dias (pacote, opcional)", tipo: "numero" as const, min: 1, max: 730, padrao: p?.validadeDias ? String(p.validadeDias) : "" },
        ]
      : []),
    ...(!p || p.tipo === "avulso"
      ? [{ nome: "servico", rotulo: "Serviço (avulso)", tipo: "selecao" as const, padrao: p?.servico ?? "", opcoes: [{ valor: "", rotulo: "—" }, ...SERVICOS.map((s) => ({ valor: s, rotulo: ROTULO_SERVICO[s] }))] }]
      : []),
  ];
}
