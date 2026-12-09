import Link from "next/link";
import { buscarAnamnese, versoesDaAnamnese } from "@/lib/anamnese";
import { ROTULO_TIPO_AVALIACAO, type TipoAvaliacao } from "@/lib/avaliacao-campos";
import { ROTULO_STATUS, ROTULO_TIPO, type StatusAtendimento } from "@/lib/atendimentos";
import { listarCobrancas } from "@/lib/cobrancas";
import { dataBR, dataHoraBR, hojeISO } from "@/lib/datas";
import { resumoHorarios } from "@/lib/dias";
import { reais } from "@/lib/dinheiro";
import { evolucaoDoCliente } from "@/lib/evolucao";
import { prescricoesDoCliente } from "@/lib/exercicios";
import { atendimentosDoCliente, pilatesDoCliente, ultimaAvaliacao, type AtendimentoDaFicha, type Frequencia } from "@/lib/ficha";
import { historicoConsentimentos, ROTULO_CONSENTIMENTO } from "@/lib/lgpd";
import { horariosDaAluna, ROTULO_FORMA, type FormaPagamento } from "@/lib/matriculas";
import { pacotesDoCliente } from "@/lib/pacotes";
import { planosDoCliente } from "@/lib/planos";
import { prontuarioDoCliente } from "@/lib/prontuario";
import { db } from "@/db";
import { AlertasAnamnese, VerAnamnese } from "./anamnese/ver";
import { CartaoAvaliacao } from "./evolucao/avaliacao";

// Abas da ficha do cliente. Cada aba busca só o que mostra; a página confere a permissão antes de chamar.

const ROTULO_PRESENCA: Record<string, string> = { presente: "Presente", falta: "Falta", falta_justificada: "Falta justificada" };
const SELO_PRESENCA: Record<string, string> = { presente: "selo-ok", falta: "selo-alerta", falta_justificada: "selo-neutro" };

function Bloco({ titulo, acao, children }: { titulo: string; acao?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="cartao p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="subtitulo">{titulo}</h2>
        {acao}
      </div>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 py-1.5">
      <dt className="texto-suave">{rotulo}</dt>
      <dd className="min-w-0 text-right font-medium break-words">{children}</dd>
    </div>
  );
}

const textoFreq = (f: Frequencia) =>
  f.taxa === null ? "Sem chamadas" : `${f.taxa}% · ${f.presente} presença${f.presente === 1 ? "" : "s"}, ${f.falta + f.justificada} falta${f.falta + f.justificada === 1 ? "" : "s"}`;

// ---------- Resumo ----------

export async function AbaResumo({
  id,
  telefone,
  nascimento,
  ver,
}: {
  id: string;
  telefone: string;
  nascimento: string | null;
  ver: { agenda: boolean; agendaDeQuem?: string; financeiro: boolean; evolucao: boolean };
}) {
  const hoje = hojeISO();
  const [horarios, pilates, ats, pacs, cobs, aval, versoes] = await Promise.all([
    horariosDaAluna(db, id, hoje),
    pilatesDoCliente(db, id, hoje),
    ver.agenda ? atendimentosDoCliente(db, id, { profissionalId: ver.agendaDeQuem, limite: 60 }) : Promise.resolve([]),
    ver.agenda ? pacotesDoCliente(db, id) : Promise.resolve([]),
    ver.financeiro ? listarCobrancas(db, { clienteId: id, status: "abertas" }) : Promise.resolve([]),
    ver.evolucao ? ultimaAvaliacao(db, id) : Promise.resolve(null),
    versoesDaAnamnese(db, id),
  ]);
  const idade = nascimento ? Math.floor((Date.parse(hoje) - Date.parse(nascimento)) / (365.25 * 86400000)) : null;
  const turmasAtuais = [...new Set(horarios.map((h) => h.turmaNome))];
  const proximo = [...ats].reverse().find((a) => a.data >= hoje && (a.status === "agendado" || a.status === "confirmado"));
  const pacote = pacs.find((p) => p.vigente);
  const aberto = cobs.reduce((s, c) => s + c.saldoCentavos, 0);
  const atrasadas = cobs.filter((c) => c.atrasada);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Bloco titulo="Contato">
        <dl className="text-sm">
          <Linha rotulo="Telefone">{telefone || "—"}</Linha>
          <Linha rotulo="Idade">{idade !== null ? `${idade} anos` : "—"}</Linha>
          <Linha rotulo="Anamnese">
            {versoes[0] ? (
              <Link href={`?aba=anamnese`} className="link min-h-0">
                {`Atualizada em ${dataHoraBR(versoes[0].criadoEm).slice(0, 10)}`}
              </Link>
            ) : (
              <Link href={`/clientes/${id}/anamnese`} className="link min-h-0">
                Preencher
              </Link>
            )}
          </Linha>
        </dl>
      </Bloco>
      <Bloco titulo="Pilates">
        <dl className="text-sm">
          <Linha rotulo="Turma">{turmasAtuais.length ? turmasAtuais.join(", ") : "Sem turma"}</Linha>
          {horarios.length > 0 && <Linha rotulo="Horários">{resumoHorarios(horarios)}</Linha>}
          <Linha rotulo="Frequência (30 dias)">{textoFreq(pilates.freq30)}</Linha>
          {pilates.reposicoesAbertas.length > 0 && <Linha rotulo="Reposições a fazer">{pilates.reposicoesAbertas.length}</Linha>}
        </dl>
      </Bloco>
      {ver.agenda && (
        <Bloco titulo="Fisioterapia">
          <dl className="text-sm">
            <Linha rotulo="Próximo atendimento">{proximo ? `${dataBR(proximo.data)} ${proximo.inicio.slice(0, 5)}` : "Nenhum marcado"}</Linha>
            <Linha rotulo="Pacote">{pacote ? `${pacote.saldo} de ${pacote.sessoes} sessões restantes` : "Sem pacote vigente"}</Linha>
          </dl>
        </Bloco>
      )}
      {ver.financeiro && (
        <Bloco titulo="Financeiro">
          <dl className="text-sm">
            <Linha rotulo="Em aberto">{reais(aberto)}</Linha>
            <Linha rotulo="Em atraso">
              {atrasadas.length ? <span className="selo selo-alerta">{`${atrasadas.length} · ${reais(atrasadas.reduce((s, c) => s + c.saldoCentavos, 0))}`}</span> : "Nada"}
            </Linha>
          </dl>
        </Bloco>
      )}
      {ver.evolucao && (
        <Bloco titulo="Avaliação">
          <dl className="text-sm">
            <Linha rotulo="Última">{aval ? `${dataBR(aval.data)} · ${ROTULO_TIPO_AVALIACAO[aval.tipo as TipoAvaliacao] ?? ""}` : "Nenhuma"}</Linha>
            {aval && (
              <Linha rotulo="Reavaliação">
                {aval.proximaReavaliacao <= hoje ? <span className="selo selo-alerta">{`Vencida (${dataBR(aval.proximaReavaliacao)})`}</span> : dataBR(aval.proximaReavaliacao)}
              </Linha>
            )}
          </dl>
        </Bloco>
      )}
    </div>
  );
}

// ---------- Anamnese ----------

export async function AbaAnamnese({ id, versao, podeEditar }: { id: string; versao?: string; podeEditar: boolean }) {
  const [atual, versoes] = await Promise.all([buscarAnamnese(db, id, versao), versoesDaAnamnese(db, id)]);
  const antiga = !!atual && versoes[0]?.id !== atual.id;
  return (
    <Bloco
      titulo={antiga ? `Anamnese de ${dataHoraBR(atual.criadoEm).slice(0, 10)}` : "Anamnese"}
      acao={
        podeEditar && (
          <Link href={`/clientes/${id}/anamnese`} className="btn-primario">
            {atual ? "Atualizar" : "Preencher anamnese"}
          </Link>
        )
      }
    >
      {antiga && (
        <p className="aviso-erro mb-3">
          Versão antiga.{" "}
          <Link href="?aba=anamnese" className="link min-h-0">
            Ver a atual
          </Link>
        </p>
      )}
      {atual ? (
        <VerAnamnese dados={atual.dados} autorNome={atual.autorNome} autorCrefito={atual.autorCrefito} criadoEm={atual.criadoEm} />
      ) : (
        <p className="vazio">Nenhuma anamnese ainda.</p>
      )}
      {versoes.length > 1 && (
        <details className="mt-4">
          <summary className="link cursor-pointer text-sm">Versões anteriores ({versoes.length - 1})</summary>
          <ul className="mt-2 flex flex-col text-sm">
            {versoes.slice(1).map((v) => (
              <li key={v.id}>
                <Link href={`?aba=anamnese&versao=${v.id}`} className="link">
                  {dataHoraBR(v.criadoEm)} · {v.autorNome}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Bloco>
  );
}

// ---------- Avaliações ----------

export async function AbaAvaliacoes({ id, verEvolucao, verProntuario }: { id: string; verEvolucao: boolean; verProntuario: boolean }) {
  const hoje = hojeISO();
  const [avs, regs, anamnese] = await Promise.all([
    verEvolucao ? evolucaoDoCliente(db, id) : Promise.resolve([]),
    verProntuario ? prontuarioDoCliente(db, id) : Promise.resolve([]),
    buscarAnamnese(db, id),
  ]);
  const avalFisio = regs.filter((r) => r.tipo === "avaliacao");
  const proxima = avs[0]?.proximaReavaliacao;
  return (
    <div className="flex flex-col gap-4">
      {anamnese && <AlertasAnamnese dados={anamnese.dados} />}
      {verEvolucao && (
        <Bloco
          titulo="Avaliações do cliente"
          acao={
            <div className="flex flex-wrap gap-2">
              {avs.length > 0 && (
                <Link href={`/clientes/${id}/evolucao`} className="btn-secundario">
                  Gráficos e histórico
                </Link>
              )}
              <Link href={`/clientes/${id}/evolucao/nova`} className="btn-primario">
                Nova avaliação
              </Link>
            </div>
          }
        >
          {proxima && (
            <p className={`mb-3 ${proxima <= hoje ? "aviso-erro" : "texto-suave"}`}>
              {proxima <= hoje ? "Reavaliação vencida desde" : "Próxima reavaliação em"} {dataBR(proxima)}.
            </p>
          )}
          {avs.length === 0 ? (
            <p className="vazio">Nenhuma avaliação ainda.</p>
          ) : (
            <>
              <CartaoAvaliacao a={avs[0]} />
              {avs.length > 1 && (
                <ul className="mt-3 flex flex-col text-sm">
                  {avs.slice(1).map((a) => (
                    <li key={a.id} className="flex flex-wrap justify-between gap-x-4 border-t border-tinta/5 py-2">
                      <span>
                        {dataBR(a.data)} · {ROTULO_TIPO_AVALIACAO[a.tipo as TipoAvaliacao] ?? ""}
                      </span>
                      <span className="texto-suave">{a.profissionalNome}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Bloco>
      )}
      {verProntuario && (
        <Bloco
          titulo="Avaliações no prontuário de fisio"
          acao={
            <Link prefetch={false} href={`/clientes/${id}/prontuario`} className="link text-sm">
              Abrir prontuário
            </Link>
          }
        >
          <p className="texto-suave mb-2">Registradas na consulta de avaliação, com a queixa, o exame e o plano de tratamento.</p>
          {avalFisio.length === 0 ? (
            <p className="vazio">Nenhuma avaliação no prontuário.</p>
          ) : (
            <ul className="flex flex-col text-sm">
              {avalFisio.map((r) => (
                <li key={r.id} className="border-t border-tinta/5 py-2">
                  <p className="font-medium">
                    {dataBR(r.atendimentoData)} · {r.profissionalNome}
                  </p>
                  {r.queixaPrincipal && <p className="break-words">{r.queixaPrincipal}</p>}
                </li>
              ))}
            </ul>
          )}
        </Bloco>
      )}
    </div>
  );
}

// ---------- Pilates (turma e presenças) ----------

export async function AbaPilates({ id }: { id: string }) {
  const hoje = hojeISO();
  const [p, horarios] = await Promise.all([pilatesDoCliente(db, id, hoje), horariosDaAluna(db, id, hoje)]);
  return (
    <div className="flex flex-col gap-4">
      <Bloco
        titulo="Turma e horários"
        acao={
          <Link href={`/clientes/${id}/horarios`} className="link text-sm">
            Cartão de horários
          </Link>
        }
      >
        {horarios.length > 0 && <p className="mb-2 font-medium">{resumoHorarios(horarios)}</p>}
        {p.matriculas.length === 0 ? (
          <p className="vazio">Nenhuma matrícula.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {p.matriculas.map((m) => (
              <li key={m.id} className="rounded-lg border border-tinta/10 px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{m.turma}</span>
                  <span className={`selo ${m.vigente ? "selo-ok" : "selo-neutro"}`}>{m.vigente ? "Vigente" : "Encerrada"}</span>
                </div>
                <p className="texto-suave">
                  {m.professora} · desde {dataBR(m.inicio)}
                  {m.fim ? ` até ${dataBR(m.fim)}` : ""} · {ROTULO_FORMA[m.formaPagamento as FormaPagamento] ?? m.formaPagamento}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Bloco>
      <Bloco titulo="Presenças e faltas">
        <dl className="text-sm">
          <Linha rotulo="Últimos 30 dias">{textoFreq(p.freq30)}</Linha>
          <Linha rotulo="Últimos 90 dias">{textoFreq(p.freq90)}</Linha>
          <Linha rotulo="Check-ins (30 dias)">{p.checkins30}</Linha>
          <Linha rotulo="Reposições a fazer">
            {p.reposicoesAbertas.length ? `${p.reposicoesAbertas.length} (a 1ª vale até ${dataBR(p.reposicoesAbertas[0].validaAte)})` : "Nenhuma"}
          </Linha>
        </dl>
        {p.ultimas.length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-medium text-tinta/70">Últimas aulas</h3>
            <ul className="mt-1 flex flex-col text-sm">
              {p.ultimas.map((u, i) => (
                <li key={i} className="flex items-center justify-between gap-3 border-t border-tinta/5 py-2">
                  <span className="min-w-0 break-words">
                    {dataBR(u.data)} {u.inicio.slice(0, 5)} · {u.turma}
                  </span>
                  <span className={`selo shrink-0 ${SELO_PRESENCA[u.status] ?? "selo-neutro"}`}>{ROTULO_PRESENCA[u.status] ?? u.status}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Bloco>
    </div>
  );
}

// ---------- Fisio (agenda e pacotes) ----------

function ListaAtendimentos({ lista, vazio }: { lista: AtendimentoDaFicha[]; vazio: string }) {
  if (!lista.length) return <p className="vazio">{vazio}</p>;
  return (
    <ul className="flex flex-col text-sm">
      {lista.map((a) => (
        <li key={a.id}>
          <Link href={`/agenda/${a.id}`} className="flex items-center justify-between gap-3 border-t border-tinta/5 py-2 hover:bg-fundo">
            <span className="min-w-0">
              <span className="block font-medium">
                {dataBR(a.data)} {a.inicio.slice(0, 5)}
              </span>
              <span className="texto-suave block break-words">
                {ROTULO_TIPO[a.tipo as keyof typeof ROTULO_TIPO] ?? a.tipo} · {a.profissional}
              </span>
            </span>
            <span className={`selo shrink-0 ${a.status === "realizado" ? "selo-ok" : a.status === "faltou" ? "selo-alerta" : a.status === "cancelado" ? "selo-neutro" : "selo-ouro"}`}>
              {ROTULO_STATUS[a.status as StatusAtendimento] ?? a.status}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export async function AbaFisio({ id, deQuem, children }: { id: string; deQuem?: string; children?: React.ReactNode }) {
  const hoje = hojeISO();
  const ats = await atendimentosDoCliente(db, id, { profissionalId: deQuem });
  const proximos = ats.filter((a) => a.data >= hoje && a.status !== "cancelado").reverse();
  const anteriores = ats.filter((a) => !proximos.includes(a));
  return (
    <div className="flex flex-col gap-4">
      <Bloco
        titulo="Agenda de fisioterapia"
        acao={
          <Link href={`/agenda/novo?clienteId=${id}`} className="btn-primario">
            Agendar
          </Link>
        }
      >
        {deQuem && <p className="texto-suave mb-2">Mostrando só os atendimentos com você.</p>}
        <h3 className="text-sm font-medium text-tinta/70">Próximos</h3>
        <ListaAtendimentos lista={proximos} vazio="Nenhum atendimento marcado." />
        <h3 className="mt-4 text-sm font-medium text-tinta/70">Anteriores</h3>
        <ListaAtendimentos lista={anteriores} vazio="Nenhum atendimento anterior." />
      </Bloco>
      {children}
    </div>
  );
}

// ---------- Financeiro ----------

export async function AbaFinanceiro({ id }: { id: string }) {
  const [planos, abertas] = await Promise.all([planosDoCliente(db, id), listarCobrancas(db, { clienteId: id, status: "abertas" })]);
  const vigentes = planos.filter((p) => p.status === "ativo" || p.status === "pausado");
  const atrasadas = abertas.filter((c) => c.atrasada);
  return (
    <Bloco
      titulo="Financeiro"
      acao={
        <Link href={`/clientes/${id}/financeiro`} className="btn-secundario">
          Abrir financeiro
        </Link>
      }
    >
      <dl className="text-sm">
        <Linha rotulo="Plano">{vigentes.length ? vigentes.map((p) => `${p.planoNome} (${reais(p.valorCentavos)}/mês)`).join(", ") : "Nenhum plano ativo"}</Linha>
        <Linha rotulo="Em aberto">{reais(abertas.reduce((s, c) => s + c.saldoCentavos, 0))}</Linha>
        <Linha rotulo="Em atraso">{atrasadas.length ? `${atrasadas.length} · ${reais(atrasadas.reduce((s, c) => s + c.saldoCentavos, 0))}` : "Nada"}</Linha>
      </dl>
      {abertas.length > 0 && (
        <ul className="mt-3 flex flex-col text-sm">
          {abertas.map((c) => (
            <li key={c.id}>
              <Link href={`/financeiro/cobrancas/${c.id}`} className="flex items-center justify-between gap-3 border-t border-tinta/5 py-2 hover:bg-fundo">
                <span className="min-w-0 break-words">
                  {c.descricao} · vence {dataBR(c.vencimento)}
                </span>
                <span className={`selo shrink-0 ${c.atrasada ? "selo-alerta" : "selo-neutro"}`}>{reais(c.saldoCentavos)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}

// ---------- Exercícios para casa ----------

export async function AbaExercicios({ id }: { id: string }) {
  const hoje = hojeISO();
  const ps = await prescricoesDoCliente(db, id, hoje);
  return (
    <Bloco
      titulo="Exercícios para casa"
      acao={
        <Link prefetch={false} href={`/clientes/${id}/exercicios`} className="btn-primario">
          Prescrever ou enviar
        </Link>
      }
    >
      {ps.length === 0 ? (
        <p className="vazio">Nenhuma prescrição.</p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {ps.map((p) => (
            <li key={p.id} className="rounded-lg border border-tinta/10 px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {p.itens.length} exercício{p.itens.length === 1 ? "" : "s"} · {dataBR(p.criadoEm.toISOString().slice(0, 10))}
                </span>
                <span className={`selo ${p.vigente ? "selo-ok" : "selo-neutro"}`}>{p.vigente ? "Vigente" : "Encerrada"}</span>
              </div>
              <p className="texto-suave break-words">{p.itens.map((i) => i.nome).join(", ")}</p>
              <p className="texto-suave">
                Feitos: {p.feitos.length} dia{p.feitos.length === 1 ? "" : "s"}
                {p.feitos.length ? ` (último ${dataBR(p.feitos[p.feitos.length - 1])})` : ""} · válida até {dataBR(p.validaAte)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}

// ---------- Consentimentos (LGPD) ----------

export async function AbaConsentimentos({ id, versaoTermo }: { id: string; versaoTermo: string }) {
  const hs = await historicoConsentimentos(db, id);
  return (
    <Bloco
      titulo="Consentimentos"
      acao={
        <Link href={`/clientes/${id}/lgpd`} className="btn-secundario">
          Dados e LGPD
        </Link>
      }
    >
      <p className="texto-suave mb-2">Termo aceito: versão {versaoTermo}.</p>
      {hs.length === 0 ? (
        <p className="vazio">Nenhum registro.</p>
      ) : (
        <ul className="flex flex-col text-sm">
          {hs.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-tinta/5 py-2">
              <span className="min-w-0">
                {ROTULO_CONSENTIMENTO[h.tipo] ?? h.tipo}
                {h.versao ? ` (${h.versao})` : ""}
                <span className="texto-suave block">
                  {dataHoraBR(h.em)}
                  {h.registradoPorNome ? ` · ${h.registradoPorNome}` : ""}
                </span>
              </span>
              <span className={`selo ${h.acao === "aceite" ? "selo-ok" : "selo-neutro"}`}>{h.acao === "aceite" ? "Aceite" : "Revogação"}</span>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}
