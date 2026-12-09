import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { TERMO_VERSAO } from "@/lib/clientes";
import { dataBR } from "@/lib/datas";
import { clientesComTermoAntigo, resumoLgpd, ultimasExportacoes } from "@/lib/lgpd";

const quando = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const ROTULO_EXPORT: Record<string, string> = {
  dados_cliente: "Cópia dos dados do cliente",
  frequencia: "Relatório de frequência",
  fisio: "Relatório da Fisio",
  alunos: "Relatório de alunos",
  plataformas: "Relatório Gympass/TotalPass",
  whatsapp: "Relatório de WhatsApp",
};

function Numero({ rotulo, valor, detalhe }: { rotulo: string; valor: number; detalhe?: string }) {
  return (
    <div className="cartao p-4">
      <p className="texto-suave">{rotulo}</p>
      <p className="font-marca text-3xl tabular-nums">{valor}</p>
      {detalhe && <p className="text-xs text-tinta/60">{detalhe}</p>}
    </div>
  );
}

async function Conteudo() {
  await exigirPermissao("usuarios:gerenciar");
  const [r, antigos, exps] = await Promise.all([resumoLgpd(db), clientesComTermoAntigo(db), ultimasExportacoes(db)]);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Numero rotulo="Clientes ativos" valor={r.ativos} />
        <Numero rotulo="Com termo antigo" valor={r.termoAntigo} detalhe={`versão atual ${TERMO_VERSAO}`} />
        <Numero rotulo="Com rosto cadastrado" valor={r.biometria} />
        <Numero rotulo="Não querem WhatsApp" valor={r.semWhatsapp} />
        <Numero rotulo="Inativos" valor={r.inativos} detalhe="podem pedir para apagar" />
        <Numero rotulo="Dados apagados" valor={r.anonimizados} />
      </div>

      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Aceitaram uma versão antiga do termo</h2>
        {antigos.length === 0 ? (
          <p className="texto-suave mt-1">Todos os ativos aceitaram a versão atual.</p>
        ) : (
          <ul className="mt-2 flex flex-col">
            {antigos.map((c) => (
              <li key={c.id}>
                <Link href={`/clientes/${c.id}/lgpd`} className="flex min-h-11 items-center justify-between gap-3 border-b border-tinta/5 py-1">
                  <span className="min-w-0 break-words">{c.nome}</span>
                  <span className="selo selo-neutro shrink-0">versão {c.versao}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Exportações recentes</h2>
        <p className="texto-suave">Cada CSV de relatório e cada cópia de dados de cliente fica registrada.</p>
        {exps.length === 0 ? (
          <p className="texto-suave mt-2">Nenhuma exportação ainda.</p>
        ) : (
          <ul className="mt-2 flex flex-col text-sm">
            {exps.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-x-3 border-b border-tinta/5 py-2 last:border-0">
                <span className="min-w-0 break-words">
                  {ROTULO_EXPORT[e.tipo] ?? e.tipo}
                  {e.cliente ? `: ${e.cliente}` : e.tipo !== "dados_cliente" ? ` (${dataBR(e.de)} a ${dataBR(e.ate)})` : ""}
                </span>
                <span className="texto-suave">{quando(e.em)} · {e.usuario}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cartao mt-6 p-4 sm:p-6">
        <h2 className="subtitulo">Pedidos do cliente</h2>
        <p className="texto-suave">
          Na ficha do cliente, em &quot;Dados e LGPD&quot;, você baixa a cópia dos dados, registra o aceite do termo atual e apaga os dados pessoais de quem saiu e pediu. Quem pode abrir o prontuário fica registrado no próprio prontuário.
        </p>
      </section>
    </>
  );
}

export default function Lgpd() {
  return (
    <>
      <Link href="/usuarios" className="link text-sm">‹ Usuários</Link>
      <div className="cabecalho">
        <h1 className="titulo">Dados pessoais (LGPD)</h1>
      </div>
      <Suspense>
        <Conteudo />
      </Suspense>
    </>
  );
}
