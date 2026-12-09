import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { dataBR, dataHoraBR, hojeISO } from "@/lib/datas";
import { formatarTelefone } from "@/lib/texto";
import { listarMensagens, MODELOS, modelos, pedidosDeRemarcacao, TIPOS, whatsappConfigurado } from "@/lib/whatsapp";
import { FormFinanceiro } from "../financeiro/form";
import { modeloAction } from "./actions";

const SELO: Record<string, string> = { enviada: "selo selo-ok", falhou: "selo selo-alerta", pendente: "selo selo-neutro" };
const ROTULO_STATUS: Record<string, string> = { enviada: "Enviada", falhou: "Falhou", pendente: "Enviando" };

async function Conteudo() {
  await exigirPermissao("whatsapp:gerenciar");
  const [ms, pedidos, log] = await Promise.all([modelos(db), pedidosDeRemarcacao(db, hojeISO()), listarMensagens(db, { limite: 100 })]);
  return (
    <>
      {whatsappConfigurado() ? (
        <p className="aviso-ok max-w-2xl">Evolution API ligada. Lembretes às 18h e avisos de cobrança às 9h (crontab da VPS).</p>
      ) : (
        <p className="aviso-erro max-w-2xl">
          WhatsApp desligado. Cadastre EVOLUTION_API_URL, EVOLUTION_INSTANCIA, EVOLUTION_API_KEY e APP_URL nas variáveis da Vercel.
          Até lá as mensagens ficam registradas como “falhou”.
        </p>
      )}

      <h2 className="subtitulo mt-8">Pedidos para remarcar ({pedidos.length})</h2>
      {pedidos.length === 0 ? (
        <p className="vazio mt-3 max-w-2xl">Nenhum pedido pendente.</p>
      ) : (
        <ul className="lista mt-3 max-w-2xl">
          {pedidos.map((p) => (
            <li key={p.atendimentoId}>
              <Link href={`/agenda/${p.atendimentoId}`} className="item-lista">
                <span className="min-w-0 break-words font-medium">{p.clienteNome}</span>
                <span className="texto-suave shrink-0">
                  {dataBR(p.data).slice(0, 5)} {p.inicio.slice(0, 5)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h2 className="subtitulo mt-8">Modelos de mensagem</h2>
      <p className="texto-suave mt-1 max-w-2xl">
        As palavras entre chaves são trocadas na hora do envio. Apague o texto e salve para voltar ao modelo original.
      </p>
      <div className="mt-3 flex max-w-2xl flex-col gap-3">
        {TIPOS.map((t) => (
          <details key={t} className="cartao p-4">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium">{MODELOS[t].rotulo}</summary>
            <FormFinanceiro
              action={modeloAction.bind(null, t)}
              botao="Salvar modelo"
              ok="Modelo salvo."
              className="formulario mt-2"
              campos={[
                {
                  nome: "texto",
                  rotulo: "Texto",
                  tipo: "area",
                  padrao: ms[t],
                  ajuda: `Variáveis: ${MODELOS[t].variaveis.map((v) => `{${v}}`).join(" ")}`,
                },
              ]}
            />
          </details>
        ))}
      </div>

      <h2 className="subtitulo mt-8">Mensagens enviadas</h2>
      {log.length === 0 ? (
        <p className="vazio mt-3 max-w-2xl">Nenhuma mensagem ainda.</p>
      ) : (
        <ul className="lista mt-3 max-w-2xl">
          {log.map((m) => (
            <li key={m.id} className="flex flex-col gap-1 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={m.clienteId ? `/clientes/${m.clienteId}` : `/interessados/${m.interessadoId}`} className="link min-w-0 break-words">
                  {m.clienteNome}
                </Link>
                <span className={SELO[m.status]}>{ROTULO_STATUS[m.status]}</span>
              </div>
              <p className="texto-suave text-xs">
                {MODELOS[m.tipo as keyof typeof MODELOS]?.rotulo ?? m.tipo} · {dataHoraBR(m.criadoEm)} · {formatarTelefone(m.telefone)}
                {m.tentativas > 1 && ` · ${m.tentativas} tentativas`}
              </p>
              {m.erro && <p className="text-sm text-red-800">{m.erro}</p>}
              <details>
                <summary className="link cursor-pointer text-sm">Ver texto</summary>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm">{m.texto}</p>
              </details>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function WhatsApp() {
  return (
    <>
      <div className="cabecalho">
        <h1 className="titulo">WhatsApp</h1>
      </div>
      <Suspense>
        <Conteudo />
      </Suspense>
    </>
  );
}
