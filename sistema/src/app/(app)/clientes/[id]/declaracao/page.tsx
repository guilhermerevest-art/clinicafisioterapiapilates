import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { buscarCliente, podeVerCliente } from "@/lib/clientes";
import { dataBR, dataPorExtenso, hojeISO } from "@/lib/datas";
import { comparecimentos, dadosDeclaracao } from "@/lib/declaracoes";
import { BotaoImprimir } from "../horarios/imprimir";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SERVICO = { fisio: "atendimento de fisioterapia", pilates: "aula de Pilates" } as const;

async function Conteudo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ item?: unknown }> }) {
  const eu = await exigirPermissao("clientes:ver");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  if (!(await podeVerCliente(db, eu, id))) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  const item = (await searchParams).item;
  const hoje = hojeISO();

  if (typeof item === "string") {
    const d = await dadosDeclaracao(db, id, item, hoje);
    if (!d) notFound();
    const { cliente, item: x } = d;
    return (
      <>
        <Link href={`/clientes/${id}/declaracao`} className="link text-sm print:hidden">‹ Escolher outra data</Link>
        <section className="cartao mt-2 max-w-2xl p-6 print:border-0 print:shadow-none">
          <header className="border-b border-tinta/10 pb-4">
            <p className="font-marca text-2xl">Rute Barcelos</p>
            <p className="texto-suave">Fisioterapia &amp; Pilates</p>
          </header>
          <h1 className="font-marca mt-6 text-center text-3xl">Declaração de comparecimento</h1>
          <p className="mt-6 leading-relaxed">
            Declaro, para os devidos fins, que <strong>{cliente.nome}</strong>
            {cliente.cpf && <>, CPF {cliente.cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4")}</>}, esteve presente nesta
            clínica em {dataPorExtenso(x.data)}, das {x.inicio} às {x.fim}, para {SERVICO[x.servico]}.
          </p>
          <p className="mt-8">{dataPorExtenso(hoje)}.</p>
          <footer className="mt-14 text-center text-sm">
            <div className="mx-auto w-72 border-t border-tinta/40 pt-2">
              <p>{x.profissionalNome}</p>
              <p className="texto-suave">
                {x.profissionalCrefito ? `Fisioterapeuta · CREFITO ${x.profissionalCrefito}` : "Rute Barcelos Fisioterapia & Pilates"}
              </p>
            </div>
          </footer>
        </section>
        <div className="mt-4 print:hidden">
          <BotaoImprimir />
        </div>
      </>
    );
  }

  const lista = await comparecimentos(db, id, hoje);
  return (
    <>
      <Link href={`/clientes/${id}`} className="link text-sm">‹ {c.nome}</Link>
      <div className="cabecalho">
        <h1 className="titulo">Declaração de comparecimento</h1>
      </div>
      <p className="texto-suave">Escolha o dia. A declaração não leva diagnóstico, só data, horário e profissional.</p>
      {lista.length === 0 ? (
        <p className="vazio mt-4">Nenhum atendimento realizado ou aula com presença nos últimos 6 meses.</p>
      ) : (
        <ul className="lista mt-4">
          {lista.map((x) => (
            <li key={x.chave}>
              <Link href={`/clientes/${id}/declaracao?item=${x.chave}`} className="item-lista justify-between">
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">{dataBR(x.data)} · {x.inicio}–{x.fim}</span>
                  <span className="texto-suave break-words">{x.servico === "fisio" ? "Fisioterapia" : "Pilates"} · {x.profissionalNome}</span>
                </span>
                <span aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function Declaracao({ params, searchParams }: PageProps<"/clientes/[id]/declaracao">) {
  return (
    <Suspense>
      <Conteudo params={params} searchParams={searchParams as Promise<{ item?: unknown }>} />
    </Suspense>
  );
}
