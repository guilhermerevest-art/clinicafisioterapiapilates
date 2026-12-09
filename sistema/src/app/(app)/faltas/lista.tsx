import Link from "next/link";
import { dataBR } from "@/lib/datas";
import type { Faltoso, Pendencia, Sumido } from "@/lib/faltas";
import { FormFinanceiro } from "../financeiro/form";
import { contatoAction, whatsappFaltaAction } from "./actions";

function Acoes({ clienteId, aceitaWhatsapp }: { clienteId: string; aceitaWhatsapp: boolean }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {aceitaWhatsapp && (
        <FormFinanceiro
          action={whatsappFaltaAction.bind(null, clienteId)}
          campos={[]}
          botao="WhatsApp"
          classeBotao="btn-secundario"
          className="flex flex-col gap-2"
        />
      )}
      <FormFinanceiro
        action={contatoAction.bind(null, clienteId)}
        campos={[]}
        botao="Já falei"
        classeBotao="btn-secundario"
        className="flex flex-col gap-2"
      />
    </div>
  );
}

function Reposicao({ f }: { f: Faltoso }) {
  if (f.reposicaoMarcada) return <span className="selo selo-ok">Reposição em {dataBR(f.reposicaoMarcada).slice(0, 5)}</span>;
  if (f.creditoAte) return <span className="selo selo-ouro">Crédito até {dataBR(f.creditoAte).slice(0, 5)}</span>;
  return null;
}

export function ListaFaltosos({ itens, acoes = true }: { itens: Faltoso[]; acoes?: boolean }) {
  return (
    <ul className="flex flex-col">
      {itens.map((f) => (
        <li key={f.clienteId} className="border-b border-tinta/5 py-2">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <Link href={`/clientes/${f.clienteId}`} className="link min-w-0 break-words">
              {f.nome}
            </Link>
            <span className="flex flex-wrap gap-1">
              {f.seguidas > 1 && <span className="selo selo-alerta">{f.seguidas} seguidas</span>}
              {f.noMes > 1 && <span className={`selo ${f.alerta ? "selo-alerta" : "selo-neutro"}`}>{f.noMes} no mês</span>}
              <Reposicao f={f} />
            </span>
          </div>
          <p className="texto-suave">
            {dataBR(f.ultima.data).slice(0, 5)} · {f.ultima.onde}
            {f.ultima.justificada ? " · avisou" : ""}
          </p>
          {acoes && <Acoes clienteId={f.clienteId} aceitaWhatsapp={f.aceitaWhatsapp} />}
        </li>
      ))}
    </ul>
  );
}

export function ListaSumidos({ itens, acoes = true }: { itens: Sumido[]; acoes?: boolean }) {
  return (
    <ul className="flex flex-col">
      {itens.map((s) => (
        <li key={s.clienteId} className="border-b border-tinta/5 py-2">
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <Link href={`/clientes/${s.clienteId}`} className="link min-w-0 break-words">
              {s.nome}
            </Link>
            <span className="texto-suave tabular-nums">
              {s.ultimaPresenca ? `Última aula ${dataBR(s.ultimaPresenca).slice(0, 5)}` : "Nenhuma presença"}
            </span>
          </div>
          {acoes && <Acoes clienteId={s.clienteId} aceitaWhatsapp={s.aceitaWhatsapp} />}
        </li>
      ))}
    </ul>
  );
}

export function AvisoPendencias({ itens }: { itens: Pendencia[] }) {
  if (!itens.length) return null;
  return (
    <div role="status" className="mt-4 max-w-2xl rounded-lg border border-dourado/40 bg-dourado/10 px-3 py-2 text-sm">
      <p className="font-medium">Chamada não lançada</p>
      <ul className="mt-1 flex flex-col">
        {itens.map((p) =>
          p.tipo === "aula" ? (
            <li key={p.horarioId}>
              <Link href={`/turmas/aula/${p.horarioId}/${p.data}`} className="link">
                {p.inicio.slice(0, 5)} {p.turmaNome}: {p.semMarcar === 1 ? "1 aluna sem marcar" : `${p.semMarcar} alunas sem marcar`}
              </Link>
            </li>
          ) : (
            <li key={p.id}>
              <Link href={`/agenda/${p.id}`} className="link">
                {p.inicio.slice(0, 5)} {p.nome}: atendimento sem status
              </Link>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
