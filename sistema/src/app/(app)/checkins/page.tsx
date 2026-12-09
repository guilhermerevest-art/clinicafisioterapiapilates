import { and, asc, eq } from "drizzle-orm";
import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { db } from "@/db";
import { clientes, matriculas } from "@/db/schema";
import { checkinsDoDia, type StatusPlataforma } from "@/lib/checkin";
import { dataPorExtenso, hojeISO } from "@/lib/datas";
import { ativaEm } from "@/lib/matriculas";
import { plataformasReais } from "@/lib/plataformas";
import { checkinManualAction, revalidarAction } from "./actions";
import { FormCheckinManual } from "./formulario";

const PLATAFORMA = { gympass: "Gympass", totalpass: "TotalPass" } as const;
const STATUS: Record<StatusPlataforma, { rotulo: string; selo: string }> = {
  validado: { rotulo: "validado", selo: "selo-ok" },
  aguardando_app: { rotulo: "falta check-in no app", selo: "selo-ouro" },
  erro: { rotulo: "não validou", selo: "selo-alerta" },
  sem_credenciais: { rotulo: "integração desligada", selo: "selo-neutro" },
};

const hora = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

async function Conteudo() {
  await exigirPermissao("checkin:fazer");
  const hoje = hojeISO();
  const [lista, alunas] = await Promise.all([
    checkinsDoDia(db, hoje),
    db
      .selectDistinct({ id: clientes.id, nome: clientes.nome })
      .from(clientes)
      .innerJoin(matriculas, eq(matriculas.clienteId, clientes.id))
      .where(and(eq(clientes.ativo, true), ativaEm(hoje)))
      .orderBy(asc(clientes.nome)),
  ]);
  const desligadas = (["gympass", "totalpass"] as const).filter((p) => !plataformasReais.configurada(p));
  return (
    <>
      <p className="texto-suave mt-1 capitalize">{dataPorExtenso(hoje)}</p>
      {desligadas.length > 0 && (
        <p className="texto-suave mt-2 text-sm">
          Integração ainda sem credenciais: {desligadas.map((p) => PLATAFORMA[p]).join(" e ")}. Até lá o check-in marca só a presença.
        </p>
      )}
      {lista.length === 0 ? (
        <p className="vazio mt-6 max-w-xl">Nenhum check-in hoje.</p>
      ) : (
        <ul className="lista mt-6 max-w-xl">
          {lista.map((c) => (
            <li key={c.id} className="flex flex-col gap-1 px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <Link href={`/clientes/${c.clienteId}`} className="link">
                  {c.nome}
                </Link>
                <span className="texto-suave text-sm">{hora(c.em)}</span>
              </div>
              <span className="texto-suave text-sm">
                {c.turmaNome ? `${c.turmaNome}, ${c.inicio}` : "Sem aula no horário: presença do dia"} ·{" "}
                {c.origem === "rosto" ? "pelo rosto" : "manual"}
              </span>
              {c.plataforma && c.plataformaStatus && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className={`selo ${STATUS[c.plataformaStatus].selo}`}>
                    {PLATAFORMA[c.plataforma]}: {STATUS[c.plataformaStatus].rotulo}
                  </span>
                  {c.plataformaDetalhe && <span className="texto-suave">{c.plataformaDetalhe}</span>}
                  {(c.plataformaStatus === "aguardando_app" || c.plataformaStatus === "erro") && (
                    <form action={revalidarAction.bind(null, c.id)}>
                      <button type="submit" className="link">
                        Tentar validar de novo
                      </button>
                    </form>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <h2 className="subtitulo mt-10">Check-in manual</h2>
      <p className="texto-suave text-sm">Para quem não usa o reconhecimento facial.</p>
      <FormCheckinManual action={checkinManualAction} alunas={alunas} />
    </>
  );
}

export default function Checkins() {
  return (
    <>
      <div className="cabecalho">
        <h1 className="titulo">Check-ins de hoje</h1>
        <Link href="/checkin" className="link">
          Abrir a tela do tablet
        </Link>
      </div>
      <Suspense>
        <Conteudo />
      </Suspense>
    </>
  );
}
