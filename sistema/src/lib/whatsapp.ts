import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import {
  atendimentos,
  aulasExperimentais,
  clientes,
  cobrancas,
  pacotes,
  planos,
  planosCliente,
  configuracoes,
  confirmacoes,
  interessados,
  listaEspera,
  mensagensWhatsapp,
  prescricoesExercicio,
  turmaHorarios,
  turmas,
  usuarios,
} from "@/db/schema";
import { criarAceite, ROTULO_DOCUMENTO, type TipoDocumento } from "./aceites";
import { mudarStatusAtendimento } from "./atendimentos";
import { alunasDaAula, marcarPresenca } from "./aulas";
import { listarCobrancas, listarPagamentos, ROTULO_FORMA_RECEBIMENTO, type FormaRecebimento } from "./cobrancas";
import { dataBR, dataPorExtenso, diaDaSemana, hojeISO, somarDias } from "./datas";
import { NOME_DIA } from "./dias";
import { reais } from "./dinheiro";
import { filaDaTurma } from "./espera";
import { novoLink } from "./exercicios";
import { logarErro } from "./erros-db";
import { semAula } from "./feriados";
import { horariosDaAluna } from "./matriculas";
import { listarTurmas } from "./turmas";
import { responsavelDaClinica } from "./usuarios";

// ---------- Evolution API ----------

/** Envia um texto; devolve o id da mensagem na Evolution. Injetável nos testes. */
export type Enviar = (numero: string, texto: string) => Promise<{ id: string | null }>;

export class ErroWhatsapp extends Error {}

export const whatsappConfigurado = () =>
  Boolean(process.env.EVOLUTION_API_URL && process.env.EVOLUTION_INSTANCIA && process.env.EVOLUTION_API_KEY);

/** Cliente da Evolution API v2 (POST /message/sendText/{instância}); null se faltar variável de ambiente. */
export function apiEvolution(): Enviar | null {
  const url = process.env.EVOLUTION_API_URL?.replace(/\/+$/, "");
  const instancia = process.env.EVOLUTION_INSTANCIA;
  const chave = process.env.EVOLUTION_API_KEY;
  if (!url || !instancia || !chave) return null;
  return async (numero, texto) => {
    const r = await fetch(`${url}/message/sendText/${encodeURIComponent(instancia)}`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: chave },
      body: JSON.stringify({ number: numero, text: texto, linkPreview: false }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new ErroWhatsapp(`Evolution respondeu ${r.status}`);
    const j = (await r.json().catch(() => ({}))) as { key?: { id?: string } };
    return { id: j.key?.id ?? null };
  };
}

// ---------- Modelos de texto ----------

export const TIPOS = [
  "lembrete_atendimento",
  "lembrete_aula",
  "vencimento",
  "atraso",
  "vaga_espera",
  "cartao_horarios",
  "recibo",
  "falta",
  "sumido",
  "lembrete_experimental",
  "exercicios",
  "plano_acabando",
  "documento",
] as const;
export type TipoMensagem = (typeof TIPOS)[number];

const ASSINATURA = "Rute Barcelos Fisioterapia & Pilates";

export const MODELOS: Record<TipoMensagem, { rotulo: string; variaveis: string[]; padrao: string }> = {
  lembrete_atendimento: {
    rotulo: "Lembrete de atendimento (véspera, 18h)",
    variaveis: ["nome", "data", "hora", "profissional", "link"],
    padrao: `Olá, {nome}! Lembrete do seu atendimento de fisioterapia amanhã, {data}, às {hora}, com {profissional}.\nToque no link para confirmar ou pedir para remarcar: {link}\n${ASSINATURA}`,
  },
  lembrete_aula: {
    rotulo: "Lembrete de aula de Pilates (véspera, 18h)",
    variaveis: ["nome", "data", "hora", "turma", "link"],
    padrao: `Olá, {nome}! Lembrete da sua aula de Pilates amanhã, {data}, às {hora} ({turma}).\nToque no link para confirmar ou avisar que não poderá vir: {link}\n${ASSINATURA}`,
  },
  vencimento: {
    rotulo: "Aviso de vencimento (3 dias antes, 9h)",
    variaveis: ["nome", "descricao", "valor", "vencimento", "link_pagamento"],
    padrao: `Olá, {nome}! Passando para lembrar que {descricao}, de {valor}, vence em {vencimento}.\n{link_pagamento}\n${ASSINATURA}`,
  },
  atraso: {
    rotulo: "Aviso de atraso (1 e 5 dias depois, 9h)",
    variaveis: ["nome", "descricao", "valor", "vencimento", "dias", "link_pagamento"],
    padrao: `Olá, {nome}! Consta em aberto {descricao}, de {valor}, que venceu em {vencimento}. Se você já pagou, por favor desconsidere.\n{link_pagamento}\n${ASSINATURA}`,
  },
  vaga_espera: {
    rotulo: "Vaga aberta (1ª da lista de espera)",
    variaveis: ["nome", "turma"],
    padrao: `Olá, {nome}! Abriu uma vaga na turma de Pilates {turma}, que você estava esperando. Se ainda tiver interesse, responda esta mensagem.\n${ASSINATURA}`,
  },
  cartao_horarios: {
    rotulo: "Cartão de horários",
    variaveis: ["nome", "horarios"],
    padrao: `Olá, {nome}! Seus horários de Pilates:\n{horarios}\n${ASSINATURA}`,
  },
  recibo: {
    rotulo: "Recibo de pagamento",
    variaveis: ["nome", "valor", "data", "forma", "referente", "responsavel"],
    padrao: `Olá, {nome}! Recebemos {valor} em {data} ({forma}), referente a: {referente}.\n{responsavel}\nObrigada!`,
  },
  falta: {
    rotulo: "Sentimos sua falta (enviada do painel)",
    variaveis: ["nome", "data", "aula"],
    padrao: `Olá, {nome}! Sentimos sua falta em {data} ({aula}). Está tudo bem? Se quiser, vemos um horário para repor. É só responder esta mensagem.\n${ASSINATURA}`,
  },
  sumido: {
    rotulo: "Faz tempo que não vem (enviada do painel)",
    variaveis: ["nome"],
    padrao: `Olá, {nome}! Faz alguns dias que não te vemos no Pilates. Está tudo bem? Se precisar, ajustamos seu horário. É só responder esta mensagem.\n${ASSINATURA}`,
  },
  exercicios: {
    rotulo: "Exercícios para casa (enviada da ficha)",
    variaveis: ["nome", "profissional", "link", "validade"],
    padrao: `Olá, {nome}! Seus exercícios para fazer em casa, passados por {profissional}, estão neste link (vale até {validade}): {link}\nQuando fizer, toque em "Fiz hoje". Qualquer dúvida ou desconforto, fale com a gente.\n${ASSINATURA}`,
  },
  plano_acabando: {
    rotulo: "Plano ou pacote acabando (9h)",
    variaveis: ["nome", "detalhe"],
    padrao: `Olá, {nome}! Passando para avisar que {detalhe}. Se quiser renovar ou tirar alguma dúvida, é só responder esta mensagem.\n${ASSINATURA}`,
  },
  documento: {
    rotulo: "Documento para aceite (enviado da ficha)",
    variaveis: ["nome", "documento", "link"],
    padrao: `Olá, {nome}! Segue o {documento} da clínica para você ler e aceitar pelo celular: {link}\nQualquer dúvida, é só responder esta mensagem.\n${ASSINATURA}`,
  },
  lembrete_experimental: {
    rotulo: "Lembrete da aula experimental (véspera, 18h)",
    variaveis: ["nome", "data", "hora", "turma"],
    padrao: `Olá, {nome}! Lembrete da sua aula experimental de Pilates amanhã, {data}, às {hora} ({turma}). Venha com roupa confortável. Se não puder vir, é só responder esta mensagem.\n${ASSINATURA}`,
  },
};

const chaveModelo = (t: TipoMensagem) => `whatsapp_modelo:${t}`;

export async function modelos(db: Db): Promise<Record<TipoMensagem, string>> {
  const rs = await db
    .select()
    .from(configuracoes)
    .where(inArray(configuracoes.chave, TIPOS.map(chaveModelo)));
  const salvo = new Map(rs.map((r) => [r.chave, r.valor]));
  return Object.fromEntries(TIPOS.map((t) => [t, salvo.get(chaveModelo(t)) ?? MODELOS[t].padrao])) as Record<TipoMensagem, string>;
}

/** Texto vazio volta ao modelo padrão. */
export async function definirModelo(db: Db, tipo: unknown, texto: unknown): Promise<void> {
  const t = TIPOS.find((x) => x === tipo);
  if (!t) throw new Error("Modelo não encontrado");
  const v = typeof texto === "string" ? texto.replace(/\r\n/g, "\n").trim() : "";
  if (v.length > 1000) throw new Error("Texto muito longo");
  if (!v) {
    await db.delete(configuracoes).where(eq(configuracoes.chave, chaveModelo(t)));
    return;
  }
  const desconhecida = [...v.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).find((n) => !MODELOS[t].variaveis.includes(n));
  if (desconhecida) throw new Error(`Variável desconhecida: {${desconhecida}}`);
  if (MODELOS[t].variaveis.includes("link") && !v.includes("{link}")) throw new Error("O lembrete precisa do {link} de confirmação");
  await db
    .insert(configuracoes)
    .values({ chave: chaveModelo(t), valor: v })
    .onConflictDoUpdate({ target: configuracoes.chave, set: { valor: v } });
}

/** Troca {variavel} pelo valor; a linha que só tinha variável vazia some. */
export function renderizar(modelo: string, vars: Record<string, string>): string {
  return modelo
    .split("\n")
    .flatMap((l) => {
      const r = l.replace(/\{(\w+)\}/g, (m, n: string) => (n in vars ? vars[n] : m));
      return /\{\w+\}/.test(l) && !r.trim() ? [] : [r];
    })
    .join("\n")
    .trim();
}

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0];

// ---------- Envio e registro ----------

export type Resultado = "enviada" | "falhou" | "repetida" | "bloqueada";
const MAX_TENTATIVAS = 3;

type Mensagem = {
  /** Cliente ou interessado (aula experimental): um dos dois. */
  clienteId?: string;
  interessadoId?: string;
  tipo: TipoMensagem;
  /** Mensagem automática: a mesma chave nunca sai duas vezes (só reenvia se falhou, até 3 tentativas). */
  chave?: string;
  texto: string | (() => Promise<string>);
  enviadoPor?: string;
};

/** Registra e envia. Cliente inativo ou que não quer WhatsApp: não envia nem registra ("bloqueada"). */
export async function enviarMensagem(db: Db, api: Enviar | null, m: Mensagem): Promise<Resultado> {
  const [c] = m.clienteId
    ? await db
        .select({ telefone: clientes.telefone, aceita: clientes.aceitaWhatsapp, ativo: clientes.ativo })
        .from(clientes)
        .where(eq(clientes.id, m.clienteId))
    : m.interessadoId
      ? await db
          .select({ telefone: interessados.telefone, aceita: interessados.aceitaWhatsapp, ativo: sql<boolean>`true` })
          .from(interessados)
          .where(eq(interessados.id, m.interessadoId))
      : [];
  if (!c) throw new Error("Cliente não encontrado");
  if (!c.aceita || !c.ativo) return "bloqueada";

  const destino = m.clienteId ? { clienteId: m.clienteId } : { interessadoId: m.interessadoId! };
  const base = { ...destino, tipo: m.tipo, telefone: c.telefone, texto: "", enviadoPor: m.enviadoPor ?? null };
  let id: string | undefined;
  if (m.chave) {
    // Reserva a chave antes de enviar: duas rodadas ao mesmo tempo não mandam duas vezes.
    [{ id } = { id: undefined }] = await db
      .insert(mensagensWhatsapp)
      .values({ ...base, chave: m.chave })
      .onConflictDoUpdate({
        target: mensagensWhatsapp.chave,
        set: { status: "pendente", erro: null, tentativas: sql`${mensagensWhatsapp.tentativas} + 1` },
        setWhere: sql`${mensagensWhatsapp.status} = 'falhou' AND ${mensagensWhatsapp.tentativas} < ${MAX_TENTATIVAS}`,
      })
      .returning({ id: mensagensWhatsapp.id });
    if (!id) return "repetida";
  } else {
    [{ id }] = await db.insert(mensagensWhatsapp).values(base).returning({ id: mensagensWhatsapp.id });
  }

  const falhar = async (erro: string): Promise<Resultado> => {
    await db.update(mensagensWhatsapp).set({ status: "falhou", erro }).where(eq(mensagensWhatsapp.id, id!));
    return "falhou";
  };
  let texto: string;
  try {
    texto = typeof m.texto === "string" ? m.texto : await m.texto();
  } catch (e) {
    logarErro("Falha ao montar mensagem de WhatsApp", e);
    return falhar("Erro ao montar o texto");
  }
  await db.update(mensagensWhatsapp).set({ texto }).where(eq(mensagensWhatsapp.id, id));
  if (!api) return falhar("WhatsApp não configurado");
  try {
    const r = await api(c.telefone, texto);
    await db
      .update(mensagensWhatsapp)
      .set({ status: "enviada", evolutionId: r.id, enviadaEm: new Date() })
      .where(eq(mensagensWhatsapp.id, id));
    return "enviada";
  } catch (e) {
    logarErro("Falha ao enviar WhatsApp", e);
    return falhar(e instanceof ErroWhatsapp ? e.message : "Falha de conexão com a Evolution");
  }
}

export type MensagemLinha = typeof mensagensWhatsapp.$inferSelect & { clienteNome: string };

/** Nome de quem recebeu: cliente ou interessado (aula experimental). */

export async function listarMensagens(db: Db, f: { clienteId?: string; limite?: number } = {}): Promise<MensagemLinha[]> {
  const rs = await db
    .select({ m: mensagensWhatsapp, clienteNome: sql<string>`coalesce(${clientes.nome}, ${interessados.nome} || ' (interessado)')` })
    .from(mensagensWhatsapp)
    .leftJoin(clientes, eq(clientes.id, mensagensWhatsapp.clienteId))
    .leftJoin(interessados, eq(interessados.id, mensagensWhatsapp.interessadoId))
    .where(f.clienteId ? eq(mensagensWhatsapp.clienteId, f.clienteId) : undefined)
    .orderBy(desc(mensagensWhatsapp.criadoEm))
    .limit(f.limite ?? 100);
  return rs.map((r) => ({ ...r.m, clienteNome: r.clienteNome }));
}

// ---------- Link de confirmação ----------

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const TOKEN = /^[A-Za-z0-9_-]{32}$/;

/** Fim do dia do compromisso em São Paulo (sem horário de verão desde 2019). */
const fimDoDia = (data: string) => new Date(`${data}T23:59:59-03:00`);

async function criarConfirmacao(
  db: Db,
  alvo: { clienteId: string; data: string } & ({ atendimentoId: string } | { horarioId: string }),
): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  await db.insert(confirmacoes).values({ ...alvo, tokenHash: hash(token), expiraEm: fimDoDia(alvo.data) });
  return token;
}

export type Confirmacao = {
  tipo: "atendimento" | "aula";
  primeiroNome: string;
  data: string;
  hora: string;
  rotulo: string;
  resposta: "confirmo" | "remarcar" | null;
  expirada: boolean;
  /** Atendimento que já não está agendado (cancelado, reagendado…): não aceita resposta. */
  indisponivel: boolean;
};

export async function buscarConfirmacao(db: Db, token: string, agora = new Date()): Promise<Confirmacao | null> {
  if (!TOKEN.test(token)) return null;
  const [c] = await db
    .select({ c: confirmacoes, nome: clientes.nome })
    .from(confirmacoes)
    .innerJoin(clientes, eq(clientes.id, confirmacoes.clienteId))
    .where(eq(confirmacoes.tokenHash, hash(token)));
  if (!c) return null;
  const base = {
    primeiroNome: primeiroNome(c.nome),
    data: c.c.data,
    resposta: c.c.resposta as Confirmacao["resposta"],
    expirada: c.c.expiraEm <= agora,
  };
  if (c.c.atendimentoId) {
    const [a] = await db
      .select({ data: atendimentos.data, inicio: atendimentos.inicio, status: atendimentos.status, prof: usuarios.nome })
      .from(atendimentos)
      .innerJoin(usuarios, eq(usuarios.id, atendimentos.profissionalId))
      .where(eq(atendimentos.id, c.c.atendimentoId));
    return {
      ...base,
      tipo: "atendimento",
      hora: a.inicio.slice(0, 5),
      rotulo: `Fisioterapia com ${primeiroNome(a.prof)}`,
      indisponivel: a.data !== c.c.data || !["agendado", "confirmado"].includes(a.status),
    };
  }
  const [h] = await db
    .select({ inicio: turmaHorarios.inicio, turma: turmas.nome })
    .from(turmaHorarios)
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(eq(turmaHorarios.id, c.c.horarioId!));
  return { ...base, tipo: "aula", hora: h.inicio.slice(0, 5), rotulo: `Pilates, ${h.turma}`, indisponivel: false };
}

/**
 * "Confirmo": atendimento agendado vira confirmado. "Preciso remarcar": na aula de Pilates registra falta
 * justificada (gera reposição); no atendimento fica o pedido para a recepção remarcar. Só uma resposta por link.
 */
export async function responderConfirmacao(db: Db, token: string, resposta: unknown, agora = new Date()): Promise<void> {
  const r = resposta === "confirmo" || resposta === "remarcar" ? resposta : null;
  if (!r) throw new Error("Resposta inválida");
  const info = await buscarConfirmacao(db, token, agora);
  if (!info) throw new Error("Link inválido");
  if (info.resposta) throw new Error("Este link já foi respondido");
  if (info.expirada) throw new Error("Este link expirou");
  if (info.indisponivel) throw new Error("Este horário mudou. Fale com a clínica");
  const [c] = await db
    .update(confirmacoes)
    .set({ resposta: r, respondidoEm: agora })
    .where(and(eq(confirmacoes.tokenHash, hash(token)), isNull(confirmacoes.resposta)))
    .returning();
  if (!c) throw new Error("Este link já foi respondido");
  try {
    if (c.atendimentoId && r === "confirmo") {
      const [a] = await db.select({ status: atendimentos.status }).from(atendimentos).where(eq(atendimentos.id, c.atendimentoId));
      if (a.status === "agendado") await mudarStatusAtendimento(db, c.atendimentoId, "confirmado");
    }
    if (c.horarioId && r === "remarcar") {
      const [t] = await db
        .select({ professoraId: turmas.professoraId })
        .from(turmaHorarios)
        .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
        .where(eq(turmaHorarios.id, c.horarioId));
      await marcarPresenca(db, {
        horarioId: c.horarioId,
        data: c.data,
        clienteId: c.clienteId,
        status: "falta_justificada",
        registradoPor: t.professoraId,
      });
    }
  } catch (e) {
    await db.update(confirmacoes).set({ resposta: null, respondidoEm: null }).where(eq(confirmacoes.id, c.id));
    throw e;
  }
}

/** Atendimentos de hoje em diante cuja paciente pediu para remarcar e que continuam marcados. */
export async function pedidosDeRemarcacao(db: Db, hoje = hojeISO()) {
  return db
    .select({
      atendimentoId: atendimentos.id,
      clienteId: clientes.id,
      clienteNome: clientes.nome,
      data: atendimentos.data,
      inicio: atendimentos.inicio,
      respondidoEm: confirmacoes.respondidoEm,
    })
    .from(confirmacoes)
    .innerJoin(atendimentos, eq(atendimentos.id, confirmacoes.atendimentoId))
    .innerJoin(clientes, eq(clientes.id, confirmacoes.clienteId))
    .where(
      and(
        eq(confirmacoes.resposta, "remarcar"),
        gte(atendimentos.data, hoje),
        sql`${atendimentos.data} = ${confirmacoes.data}`,
        inArray(atendimentos.status, ["agendado", "confirmado"]),
      ),
    )
    .orderBy(asc(atendimentos.data), asc(atendimentos.inicio));
}

/** Última resposta ao lembrete do atendimento (para a tela do atendimento). */
export async function respostaDoAtendimento(db: Db, atendimentoId: string, data: string) {
  const [r] = await db
    .select({ resposta: confirmacoes.resposta, em: confirmacoes.respondidoEm })
    .from(confirmacoes)
    .where(and(eq(confirmacoes.atendimentoId, atendimentoId), eq(confirmacoes.data, data), sql`${confirmacoes.resposta} IS NOT NULL`))
    .orderBy(desc(confirmacoes.respondidoEm))
    .limit(1);
  return r ?? null;
}

// ---------- Rodadas automáticas ----------

export type Contagem = Record<Resultado, number>;
const zerada = (): Contagem => ({ enviada: 0, falhou: 0, repetida: 0, bloqueada: 0 });
const somar = (c: Contagem, r: Resultado) => {
  c[r] += 1;
};

/** Cron das 18h: lembrete com link para as aulas e atendimentos de amanhã, e aviso de vaga à 1ª da fila. */
export async function enviarLembretes(db: Db, api: Enviar | null, opts: { base: string; hoje?: string }): Promise<Contagem> {
  const hoje = opts.hoje ?? hojeISO();
  const amanha = somarDias(hoje, 1);
  const ms = await modelos(db);
  const cont = zerada();
  const link = (t: string) => `${opts.base.replace(/\/+$/, "")}/c/${t}`;

  const ats = await db
    .select({ a: atendimentos, nome: clientes.nome, prof: usuarios.nome })
    .from(atendimentos)
    .innerJoin(clientes, eq(clientes.id, atendimentos.clienteId))
    .innerJoin(usuarios, eq(usuarios.id, atendimentos.profissionalId))
    .where(and(eq(atendimentos.data, amanha), inArray(atendimentos.status, ["agendado", "confirmado"])))
    .orderBy(asc(atendimentos.inicio));
  for (const { a, nome, prof } of ats) {
    somar(
      cont,
      await enviarMensagem(db, api, {
        clienteId: a.clienteId,
        tipo: "lembrete_atendimento",
        chave: `lembrete:atendimento:${a.id}:${a.data}:${a.inicio}`,
        texto: async () =>
          renderizar(ms.lembrete_atendimento, {
            nome: primeiroNome(nome),
            data: dataPorExtenso(a.data),
            hora: a.inicio.slice(0, 5),
            profissional: primeiroNome(prof),
            link: link(await criarConfirmacao(db, { clienteId: a.clienteId, data: a.data, atendimentoId: a.id })),
          }),
      }),
    );
  }

  const hs = await db
    .select({ h: turmaHorarios, turma: turmas.nome })
    .from(turmaHorarios)
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(and(eq(turmas.ativa, true), eq(turmaHorarios.diaSemana, diaDaSemana(amanha))))
    .orderBy(asc(turmaHorarios.inicio));
  for (const { h, turma } of hs) {
    if (await semAula(db, h.turmaId, amanha)) continue; // feriado ou dia bloqueado: sem lembrete
    for (const al of await alunasDaAula(db, h.id, amanha)) {
      if (al.status === "falta_justificada") continue;
      somar(
        cont,
        await enviarMensagem(db, api, {
          clienteId: al.clienteId,
          tipo: "lembrete_aula",
          chave: `lembrete:aula:${h.id}:${amanha}:${al.clienteId}`,
          texto: async () =>
            renderizar(ms.lembrete_aula, {
              nome: primeiroNome(al.nome),
              data: dataPorExtenso(amanha),
              hora: h.inicio.slice(0, 5),
              turma,
              link: link(await criarConfirmacao(db, { clienteId: al.clienteId, data: amanha, horarioId: h.id })),
            }),
        }),
      );
    }
  }

  // Aula experimental de amanhã: lembrete para o interessado (sem link; ele responde a mensagem).
  const exps = await db
    .select({ id: aulasExperimentais.id, interessadoId: aulasExperimentais.interessadoId, nome: interessados.nome, inicio: turmaHorarios.inicio, turma: turmas.nome, turmaId: turmas.id })
    .from(aulasExperimentais)
    .innerJoin(interessados, eq(interessados.id, aulasExperimentais.interessadoId))
    .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulasExperimentais.horarioId))
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(and(eq(aulasExperimentais.data, amanha), eq(aulasExperimentais.status, "marcada")));
  for (const e of exps) {
    if (await semAula(db, e.turmaId, amanha)) continue;
    somar(
      cont,
      await enviarMensagem(db, api, {
        interessadoId: e.interessadoId,
        tipo: "lembrete_experimental",
        chave: `lembrete:experimental:${e.id}:${amanha}`,
        texto: renderizar(ms.lembrete_experimental, { nome: primeiroNome(e.nome), data: dataPorExtenso(amanha), hora: e.inicio.slice(0, 5), turma: e.turma }),
      }),
    );
  }

  for (const t of await listarTurmas(db, {})) {
    if (t.matriculadas >= t.capacidade) continue;
    const [primeira] = await filaDaTurma(db, t.id);
    if (primeira) somar(cont, await avisarVaga(db, api, primeira.id, ms));
  }
  return cont;
}

/** Exercícios para casa: gera um link novo (o anterior para de valer) e envia. */
export async function enviarExercicios(db: Db, api: Enviar | null, prescricaoId: string, base: string, enviadoPor: string): Promise<Resultado> {
  const [p] = await db
    .select({ clienteId: prescricoesExercicio.clienteId, nome: clientes.nome, prof: prescricoesExercicio.profissionalNome, validaAte: prescricoesExercicio.validaAte })
    .from(prescricoesExercicio)
    .innerJoin(clientes, eq(clientes.id, prescricoesExercicio.clienteId))
    .where(eq(prescricoesExercicio.id, prescricaoId));
  if (!p) throw new Error("Prescrição não encontrada");
  const [c] = await db.select({ aceita: clientes.aceitaWhatsapp }).from(clientes).where(eq(clientes.id, p.clienteId));
  if (!c?.aceita) throw new Error("Cliente não quer receber WhatsApp");
  const token = await novoLink(db, prescricaoId);
  const ms = await modelos(db);
  return exigirEnvio(
    await enviarMensagem(db, api, {
      clienteId: p.clienteId,
      tipo: "exercicios",
      enviadoPor,
      texto: renderizar(ms.exercicios, {
        nome: primeiroNome(p.nome),
        profissional: primeiroNome(p.prof),
        link: `${base.replace(/\/+$/, "")}/e/${token}`,
        validade: dataBR(p.validaAte),
      }),
    }),
  );
}

/** Documento para aceite (contrato ou termo): gera o link (substitui o pendente) e envia. */
export async function enviarDocumento(db: Db, api: Enviar | null, p: { clienteId: string; tipo: unknown; base: string; enviadoPor: string }): Promise<Resultado> {
  const [c] = await db.select({ nome: clientes.nome, aceita: clientes.aceitaWhatsapp }).from(clientes).where(eq(clientes.id, p.clienteId));
  if (!c) throw new Error("Cliente não encontrado");
  if (!c.aceita) throw new Error("Cliente não quer receber WhatsApp");
  const { token } = await criarAceite(db, { clienteId: p.clienteId, tipo: p.tipo, criadoPor: p.enviadoPor });
  const ms = await modelos(db);
  return exigirEnvio(
    await enviarMensagem(db, api, {
      clienteId: p.clienteId,
      tipo: "documento",
      enviadoPor: p.enviadoPor,
      texto: renderizar(ms.documento, {
        nome: primeiroNome(c.nome),
        documento: ROTULO_DOCUMENTO[p.tipo as TipoDocumento].toLowerCase(),
        link: `${p.base.replace(/\/+$/, "")}/a/${token}`,
      }),
    }),
  );
}

/** Aviso de vaga à pessoa da fila (uma vez por entrada na fila). */
export async function avisarVaga(db: Db, api: Enviar | null, listaEsperaId: string, ms?: Record<TipoMensagem, string>, enviadoPor?: string) {
  const [f] = await db
    .select({ clienteId: listaEspera.clienteId, nome: clientes.nome, turma: turmas.nome, saiu: listaEspera.saiuEm })
    .from(listaEspera)
    .innerJoin(clientes, eq(clientes.id, listaEspera.clienteId))
    .innerJoin(turmas, eq(turmas.id, listaEspera.turmaId))
    .where(eq(listaEspera.id, listaEsperaId));
  if (!f || f.saiu) throw new Error("Registro da lista de espera não encontrado");
  const modelo = (ms ?? (await modelos(db))).vaga_espera;
  return enviarMensagem(db, api, {
    clienteId: f.clienteId,
    tipo: "vaga_espera",
    chave: `vaga:${listaEsperaId}`,
    texto: renderizar(modelo, { nome: primeiroNome(f.nome), turma: f.turma }),
    enviadoPor,
  });
}

/** Cron das 9h: aviso 3 dias antes do vencimento e 1 e 5 dias depois, só de cobrança com saldo. */
export async function enviarAvisosCobranca(db: Db, api: Enviar | null, hoje = hojeISO()): Promise<Contagem> {
  const ms = await modelos(db);
  const cont = zerada();
  const alvos = [
    { venc: somarDias(hoje, 3), tipo: "vencimento" as const, sufixo: "vence3" },
    { venc: somarDias(hoje, -1), tipo: "atraso" as const, sufixo: "atraso1" },
    { venc: somarDias(hoje, -5), tipo: "atraso" as const, sufixo: "atraso5" },
  ];
  for (const a of alvos) {
    const cs = await listarCobrancas(db, { de: a.venc, ate: a.venc, status: "abertas" }, hoje);
    for (const c of cs) {
      if (c.saldoCentavos <= 0) continue;
      somar(
        cont,
        await enviarMensagem(db, api, {
          clienteId: c.clienteId,
          tipo: a.tipo,
          chave: `cobranca:${c.id}:${a.sufixo}`,
          texto: renderizar(ms[a.tipo], {
            nome: primeiroNome(c.clienteNome),
            descricao: c.descricao,
            valor: reais(c.saldoCentavos),
            vencimento: dataBR(c.vencimento),
            dias: String(c.diasAtraso),
            link_pagamento: c.asaasLink ? `Para pagar: ${c.asaasLink}` : "",
          }),
        }),
      );
    }
  }
  return cont;
}

/**
 * Cron das 9h: avisa o cliente quando o pacote de fisio chega à última sessão ou vence em até 7 dias, e quando o
 * plano de Pilates com data de término termina em até 7 dias. Cada aviso sai uma vez (chave por pacote/plano).
 */
export async function enviarAvisosPlano(db: Db, api: Enviar | null, hoje = hojeISO()): Promise<Contagem> {
  const ms = await modelos(db);
  const cont = zerada();
  const limite = somarDias(hoje, 7);
  const usadas = sql<number>`(SELECT count(*)::int FROM ${atendimentos} WHERE ${atendimentos.pacoteId} = ${pacotes.id})`;
  const ps = await db
    .select({ id: pacotes.id, clienteId: pacotes.clienteId, nome: clientes.nome, sessoes: pacotes.sessoes, usadas, validoAte: pacotes.validoAte })
    .from(pacotes)
    .innerJoin(clientes, eq(clientes.id, pacotes.clienteId))
    .where(and(eq(clientes.ativo, true), sql`${pacotes.inicio} <= ${hoje}`, sql`(${pacotes.validoAte} IS NULL OR ${pacotes.validoAte} >= ${hoje})`, sql`${pacotes.sessoes} - ${usadas} >= 1`));
  const avisos: { clienteId: string; nome: string; chave: string; detalhe: string }[] = [];
  for (const p of ps) {
    const saldo = p.sessoes - p.usadas;
    if (saldo === 1) {
      avisos.push({ clienteId: p.clienteId, nome: p.nome, chave: `pacote_ultima:${p.id}`, detalhe: "seu pacote de fisioterapia está na última sessão" });
    } else if (p.validoAte && p.validoAte <= limite) {
      avisos.push({
        clienteId: p.clienteId,
        nome: p.nome,
        chave: `pacote_validade:${p.id}`,
        detalhe: `as ${saldo} sessões que restam no seu pacote de fisioterapia valem até ${dataBR(p.validoAte)}`,
      });
    }
  }
  // Plano com número de meses: avisa quando a última mensalidade é gerada. Plano com data de término: 7 dias antes.
  const geradas = sql<number>`(SELECT count(*)::int FROM ${cobrancas} WHERE ${cobrancas.planoClienteId} = ${planosCliente.id} AND ${cobrancas.canceladaEm} IS NULL)`;
  const ultimoVenc = sql<string | null>`(SELECT max(${cobrancas.vencimento})::text FROM ${cobrancas} WHERE ${cobrancas.planoClienteId} = ${planosCliente.id} AND ${cobrancas.canceladaEm} IS NULL)`;
  const pcs = await db
    .select({
      id: planosCliente.id,
      clienteId: planosCliente.clienteId,
      nome: clientes.nome,
      plano: planos.nome,
      fim: planosCliente.fim,
      max: planosCliente.maxCobrancas,
      geradas,
      ultimoVenc,
    })
    .from(planosCliente)
    .innerJoin(planos, eq(planos.id, planosCliente.planoId))
    .innerJoin(clientes, eq(clientes.id, planosCliente.clienteId))
    .where(
      and(
        eq(clientes.ativo, true),
        eq(planosCliente.status, "ativo"),
        sql`(${planosCliente.fim} BETWEEN ${hoje} AND ${limite} OR (${planosCliente.maxCobrancas} IS NOT NULL AND ${geradas} >= ${planosCliente.maxCobrancas}))`,
      ),
    );
  for (const pc of pcs) {
    const detalhe =
      pc.max !== null && pc.geradas >= pc.max && pc.ultimoVenc
        ? `a última mensalidade do seu plano ${pc.plano} vence em ${dataBR(pc.ultimoVenc)}`
        : `seu plano ${pc.plano} termina em ${dataBR(pc.fim!)}`;
    if (pc.max !== null && pc.geradas >= pc.max && pc.ultimoVenc && pc.ultimoVenc < hoje) continue; // já passou: não avisa tarde
    avisos.push({ clienteId: pc.clienteId, nome: pc.nome, chave: `plano_fim:${pc.id}`, detalhe });
  }
  for (const a of avisos) {
    somar(
      cont,
      await enviarMensagem(db, api, {
        clienteId: a.clienteId,
        tipo: "plano_acabando",
        chave: a.chave,
        texto: renderizar(ms.plano_acabando, { nome: primeiroNome(a.nome), detalhe: a.detalhe }),
      }),
    );
  }
  return cont;
}

// ---------- Envios manuais ----------

function exigirEnvio(r: Resultado): Resultado {
  if (r === "bloqueada") throw new Error("Cliente não quer receber WhatsApp");
  return r;
}

export async function enviarCartaoHorarios(db: Db, api: Enviar | null, clienteId: string, enviadoPor: string, hoje = hojeISO()) {
  const [c] = await db.select({ nome: clientes.nome }).from(clientes).where(eq(clientes.id, clienteId));
  if (!c) throw new Error("Cliente não encontrado");
  const hs = await horariosDaAluna(db, clienteId, hoje);
  if (!hs.length) throw new Error("A aluna não tem turmas ativas");
  const horarios = hs
    .map((h) => `• ${NOME_DIA[h.diaSemana]}, ${h.inicio.slice(0, 5)}–${h.fim.slice(0, 5)}, ${h.turmaNome} (prof. ${primeiroNome(h.professoraNome)})`)
    .join("\n");
  const ms = await modelos(db);
  return exigirEnvio(
    await enviarMensagem(db, api, {
      clienteId,
      tipo: "cartao_horarios",
      texto: renderizar(ms.cartao_horarios, { nome: primeiroNome(c.nome), horarios }),
      enviadoPor,
    }),
  );
}

export async function enviarRecibo(db: Db, api: Enviar | null, pagamentoId: string, enviadoPor: string) {
  const [p] = await listarPagamentos(db, { id: pagamentoId });
  if (!p) throw new Error("Pagamento não encontrado");
  if (p.estornadoEm) throw new Error("Pagamento estornado");
  const [resp, ms] = await Promise.all([responsavelDaClinica(db), modelos(db)]);
  return exigirEnvio(
    await enviarMensagem(db, api, {
      clienteId: p.clienteId,
      tipo: "recibo",
      texto: renderizar(ms.recibo, {
        nome: primeiroNome(p.clienteNome),
        valor: reais(p.valorCentavos),
        data: dataBR(p.data),
        forma: ROTULO_FORMA_RECEBIMENTO[p.forma as FormaRecebimento].toLowerCase(),
        referente: p.cobrancas.map((c) => c.descricao).join("; "),
        responsavel: resp ? `${resp.nome}, fisioterapeuta, CREFITO ${resp.crefito}` : ASSINATURA,
      }),
      enviadoPor,
    }),
  );
}

/** Mensagem manual do bloco de faltas do painel (etapa 8). */
export async function enviarAvisoFalta(
  db: Db,
  api: Enviar | null,
  p: { clienteId: string; tipo: "falta" | "sumido"; data?: string; aula?: string; enviadoPor: string },
) {
  const [c] = await db.select({ nome: clientes.nome }).from(clientes).where(eq(clientes.id, p.clienteId));
  if (!c) throw new Error("Cliente não encontrado");
  const ms = await modelos(db);
  return exigirEnvio(
    await enviarMensagem(db, api, {
      clienteId: p.clienteId,
      tipo: p.tipo,
      texto: renderizar(ms[p.tipo], { nome: primeiroNome(c.nome), data: p.data ? dataBR(p.data).slice(0, 5) : "", aula: p.aula ?? "" }),
      enviadoPor: p.enviadoPor,
    }),
  );
}
