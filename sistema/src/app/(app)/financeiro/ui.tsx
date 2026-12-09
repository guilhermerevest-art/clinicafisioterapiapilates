import Link from "next/link";
import type { CobrancaLinha } from "@/lib/cobrancas";
import { ROTULO_STATUS_COBRANCA } from "@/lib/cobrancas";
import { dataBR } from "@/lib/datas";
import { reais } from "@/lib/dinheiro";

export function SeloCobranca({ c }: { c: CobrancaLinha }) {
  if (c.atrasada) return <span className="selo selo-alerta">Em atraso · {c.diasAtraso} d</span>;
  const classe = { pago: "selo-ok", parcial: "selo-ouro", em_aberto: "selo-neutro", cancelada: "selo-neutro line-through" }[c.status];
  return <span className={`selo ${classe}`}>{ROTULO_STATUS_COBRANCA[c.status]}</span>;
}

export function ListaCobrancas({ lista, mostrarCliente = true, vazio = "Nenhuma cobrança." }: { lista: CobrancaLinha[]; mostrarCliente?: boolean; vazio?: string }) {
  if (lista.length === 0) return <p className="vazio">{vazio}</p>;
  return (
    <ul className="lista">
      {lista.map((c) => (
        <li key={c.id}>
          <Link href={`/financeiro/cobrancas/${c.id}`} className="item-lista items-start justify-between">
            <span className="flex min-w-0 flex-col">
              <span className="font-medium break-words">{mostrarCliente ? c.clienteNome : c.descricao}</span>
              <span className="texto-suave break-words">
                {mostrarCliente ? `${c.descricao} · ` : ""}vence {dataBR(c.vencimento)}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <span className="font-medium tabular-nums">{reais(c.status === "parcial" || c.atrasada ? c.saldoCentavos : c.devidoCentavos)}</span>
              <SeloCobranca c={c} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Total({ rotulo, valor, destaque }: { rotulo: string; valor: number; destaque?: "alerta" | "ok" }) {
  return (
    <div className="cartao p-4">
      <p className="texto-suave">{rotulo}</p>
      <p className={`mt-1 font-marca text-3xl tabular-nums ${destaque === "alerta" && valor > 0 ? "text-red-800" : destaque === "ok" ? "text-green-800" : "text-tinta"}`}>
        {reais(valor)}
      </p>
    </div>
  );
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const str = (v: unknown) => (typeof v === "string" ? v : undefined);
