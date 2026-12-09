import { forbidden, redirect } from "next/navigation";
import { Suspense } from "react";
import { usuarioAtual } from "@/auth";
import { db } from "@/db";
import { dataHoraBR } from "@/lib/datas";
import { contaGoogle, DIAS_A_FRENTE, googleConfigurado, NOME_AGENDA, podeUsarGoogle } from "@/lib/google-agenda";
import { desconectarAction, sincronizarAgoraAction } from "./actions";

type Busca = Record<string, unknown>;

const ERROS: Record<string, string> = {
  config: "O Google Agenda ainda não foi configurado no sistema. Fale com quem cuida do sistema.",
  estado: "O retorno do Google não bateu com o pedido. Tente conectar de novo.",
  negado: "A conexão foi cancelada no Google.",
  permissoes: "Faltou marcar as permissões de agenda na tela do Google. Conecte de novo e deixe todas marcadas.",
  troca: "Não deu para concluir a conexão com o Google. Tente de novo.",
  expirada: "A conexão com o Google expirou ou foi removida. Conecte de novo.",
  google: "Não deu para falar com o Google agora. Tente de novo em alguns minutos.",
};
const OKS: Record<string, string> = {
  ok: "Conta conectada. Os horários começam a aparecer no seu Google Agenda em instantes.",
  sincronizado: "Sincronizado.",
  sincronizando: "Já tem uma sincronização em andamento. Atualize a página daqui a pouco.",
  pendentes: "Parte dos eventos foi enviada; o restante vai na próxima sincronização.",
  desconectado: "Conta desconectada. A agenda da clínica foi removida do seu Google.",
};

async function Conteudo({ searchParams }: { searchParams: Promise<Busca> }) {
  const eu = await usuarioAtual();
  if (!eu) redirect("/login");
  if (!podeUsarGoogle(eu.papeis)) forbidden();
  const b = await searchParams;
  const erro = Object.keys(ERROS).find((k) => b.erro === k);
  const ok = Object.keys(OKS).find((k) => b[k] === "1");
  const conta = await contaGoogle(db, eu.id);
  const configurado = googleConfigurado();

  return (
    <>
      <h1 className="titulo">Google Agenda</h1>
      <p className="mt-2 max-w-prose text-sm text-tinta/80">
        Conecte sua conta Google para ver seus atendimentos de Fisio e suas aulas de Pilates no Google Agenda do celular.
        O sistema cria lá uma agenda separada, “{NOME_AGENDA}”, e mantém os próximos {DIAS_A_FRENTE} dias sempre atualizados:
        o que você marcar, remarcar ou cancelar aqui muda lá sozinho.
      </p>
      <p className="mt-2 max-w-prose text-sm text-tinta/80">
        No Google vai só o nome do cliente e o tipo de atendimento, nunca diagnóstico ou anotações. Ao marcar um atendimento, o sistema
        também avisa se você já tem um compromisso no seu Google naquele horário. Mudanças feitas direto no Google não voltam para o sistema.
      </p>

      {erro && <p role="alert" className="aviso-erro mt-4">{ERROS[erro]}</p>}
      {!erro && ok && <p role="status" className="aviso-ok mt-4">{OKS[ok]}</p>}

      {conta ? (
        <div className="cartao mt-6 max-w-md">
          <p className="font-medium">Conectado{conta.email ? ` como ${conta.email}` : ""}</p>
          <p className="mt-1 text-sm text-tinta/70">
            {conta.sincronizadoEm ? `Última sincronização: ${dataHoraBR(conta.sincronizadoEm)}` : "Primeira sincronização em andamento."}
            {` · ${conta.eventos} evento(s) daqui pra frente`}
          </p>
          {conta.erro && <p role="alert" className="aviso-erro mt-3">{conta.erro}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <form action={sincronizarAgoraAction}>
              <button type="submit" className="btn-secundario">Sincronizar agora</button>
            </form>
            {conta.erro?.includes("Conecte de novo") && (
              <a href="/api/google/conectar" className="btn-primario">Conectar de novo</a>
            )}
            <form action={desconectarAction}>
              <button type="submit" className="btn-perigo">Desconectar</button>
            </form>
          </div>
        </div>
      ) : configurado ? (
        <a href="/api/google/conectar" className="btn-primario mt-6 inline-flex">Conectar com o Google</a>
      ) : (
        <p className="aviso-erro mt-6">{ERROS.config}</p>
      )}
    </>
  );
}

export default function GoogleAgenda({ searchParams }: PageProps<"/google-agenda">) {
  return (
    <Suspense>
      <Conteudo searchParams={searchParams as Promise<Busca>} />
    </Suspense>
  );
}
