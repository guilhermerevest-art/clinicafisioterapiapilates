import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { aceitesDoCliente, modelosDocumento, ROTULO_DOCUMENTO, TIPOS_DOCUMENTO, VARIAVEIS_DOCUMENTO, type TipoDocumento } from "@/lib/aceites";
import { buscarCliente, podeVerCliente } from "@/lib/clientes";
import { dataHoraBR } from "@/lib/datas";
import { pode } from "@/lib/permissoes";
import { FormFinanceiro } from "../../../financeiro/form";
import { enviarDocumentoAction, gerarLinkAction, modeloDocumentoAction } from "./actions";
import { FormLink } from "./link";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function situacao(a: { aceitoEm: Date | null; substituidoEm: Date | null; expiraEm: Date; tokenHash: string | null }) {
  if (a.aceitoEm) return { texto: `Aceito em ${dataHoraBR(a.aceitoEm)}`, classe: "selo-ok" };
  if (a.substituidoEm) return { texto: "Substituído por um link mais novo", classe: "selo-neutro" };
  if (!a.tokenHash || a.expiraEm < new Date()) return { texto: "Link vencido", classe: "selo-neutro" };
  return { texto: "Aguardando aceite", classe: "selo-ouro" };
}

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  const eu = await exigirPermissao("clientes:editar");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  if (!(await podeVerCliente(db, eu, id))) notFound();
  const c = await buscarCliente(db, id);
  if (!c) notFound();
  const admin = pode(eu.papeis, "usuarios:gerenciar");
  const [aceites, modelos] = await Promise.all([aceitesDoCliente(db, id), admin ? modelosDocumento(db) : null]);
  const bloqueado = !!c.anonimizadoEm || !c.ativo;
  return (
    <>
      <Link href={`/clientes/${id}`} className="link text-sm">‹ {c.nome}</Link>
      <div className="cabecalho">
        <h1 className="titulo">Documentos</h1>
        <Link href={`/clientes/${id}/declaracao`} className="btn-secundario">Declaração de comparecimento</Link>
      </div>

      {!c.cpf && !bloqueado && <p className="aviso-erro">Cadastre o CPF do cliente para enviar contrato ou termo.</p>}
      {!bloqueado && c.cpf && (
        <div className="grid gap-4 sm:grid-cols-2">
          {TIPOS_DOCUMENTO.map((t) => (
            <section key={t} className="cartao flex flex-col gap-3 p-4">
              <h2 className="subtitulo">{ROTULO_DOCUMENTO[t]}</h2>
              <p className="texto-suave text-sm">O cliente lê no celular e aceita digitando o nome. O link vale 30 dias; um link novo cancela o anterior.</p>
              {c.aceitaWhatsapp && (
                <FormFinanceiro
                  action={enviarDocumentoAction.bind(null, id, t)}
                  campos={[]}
                  botao="Enviar pelo WhatsApp"
                  ok="Enviado pelo WhatsApp."
                  className="flex flex-col gap-2"
                />
              )}
              <FormLink action={gerarLinkAction.bind(null, id, t)} />
            </section>
          ))}
        </div>
      )}

      <section className="mt-8">
        <h2 className="subtitulo">Histórico</h2>
        {aceites.length === 0 ? (
          <p className="vazio mt-2">Nenhum documento enviado.</p>
        ) : (
          <ul className="lista mt-2">
            {aceites.map((a) => {
              const s = situacao(a);
              return (
                <li key={a.id}>
                  <Link href={`/clientes/${id}/documentos/${a.id}`} className="item-lista flex-wrap items-start justify-between gap-2">
                    <span className="flex min-w-0 flex-col">
                      <span className="font-medium break-words">{a.titulo}</span>
                      <span className="texto-suave">Enviado em {dataHoraBR(a.criadoEm)}{a.criadoPorNome ? ` por ${a.criadoPorNome}` : ""}</span>
                    </span>
                    <span className={`selo ${s.classe}`}>{s.texto}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {modelos && (
        <section className="mt-8">
          <h2 className="subtitulo">Modelos (só a administração)</h2>
          <p className="texto-suave text-sm">
            Vale para os próximos envios; o que já foi enviado não muda. Variáveis: {VARIAVEIS_DOCUMENTO.map((v) => `{${v}}`).join(", ")}.
            Peça a um advogado para revisar o texto.
          </p>
          {TIPOS_DOCUMENTO.map((t: TipoDocumento) => (
            <details key={t} className="mt-3">
              <summary className="link inline-flex min-h-11 cursor-pointer items-center">{ROTULO_DOCUMENTO[t]}</summary>
              <FormFinanceiro
                action={modeloDocumentoAction.bind(null, t)}
                botao="Salvar modelo"
                ok="Modelo salvo."
                className="formulario mt-2"
                campos={[{ nome: "texto", rotulo: "Texto", tipo: "area", padrao: modelos[t], obrigatorio: true }]}
              />
            </details>
          ))}
        </section>
      )}
    </>
  );
}

export default function Documentos({ params }: PageProps<"/clientes/[id]/documentos">) {
  return (
    <Suspense>
      <Conteudo params={params} />
    </Suspense>
  );
}
