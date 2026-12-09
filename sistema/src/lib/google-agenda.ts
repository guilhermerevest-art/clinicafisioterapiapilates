import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gte, inArray, lt, lte, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { atendimentos, clientes, diasSemAula, googleContas, googleEventos, turmaHorarios, turmas, usuarios } from "@/db/schema";
import { diaDaSemana, hojeISO, somarDias } from "./datas";
import { logarErro } from "./erros-db";
import type { Papel } from "./permissoes";

// Mão única: o sistema é a agenda oficial e só ESCREVE numa agenda secundária que ele mesmo cria na conta
// Google da profissional ("Clínica Rute Barcelos"). Do Google só lê "ocupado/livre" da agenda principal,
// para avisar ao marcar Fisio. Nada de diagnóstico, observação ou prontuário vai para o Google (LGPD):
// só nome do cliente, tipo de atendimento e link para o sistema.

export const ESCOPOS = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.app.created",
  "https://www.googleapis.com/auth/calendar.freebusy",
];
export const NOME_AGENDA = "Clínica Rute Barcelos";
const FUSO = "America/Sao_Paulo";
const OFFSET = "-03:00"; // Brasil sem horário de verão desde 2019
export const DIAS_A_FRENTE = 90;
const DIAS_GUARDAR_HISTORICO = 30;
const MAX_ESCRITAS_POR_RODADA = 300;
const PARALELO = 4;

export const COOKIE_ESTADO = "google_oauth_estado";

/** Quem tem agenda própria no sistema: fisioterapeuta (atendimentos) e professora (aulas). */
export const podeUsarGoogle = (papeis: Papel[]) => papeis.includes("fisioterapeuta") || papeis.includes("professora");

export const googleConfigurado = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.AUTH_SECRET);

// ---------- Cifra do refresh token ----------

function chave(): Buffer {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET ausente");
  return createHash("sha256").update("google-agenda:" + s).digest();
}

export function cifrar(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave(), iv);
  const corpo = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), corpo].map((b) => b.toString("base64url")).join(".");
}

export function decifrar(cifrado: string): string {
  const [iv, tag, corpo] = cifrado.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", chave(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(corpo), d.final()]).toString("utf8");
}

// ---------- API do Google (injetável nos testes) ----------

export class ErroGoogle extends Error {
  constructor(public status: number, msg: string) {
    super(msg);
  }
}
/** A pessoa revogou o acesso ou a conexão expirou: precisa conectar de novo. */
export class ConexaoExpirada extends Error {}

export type CorpoEvento = {
  summary: string;
  description: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
};
export type Intervalo = { inicio: string; fim: string }; // ISO com fuso

export interface ApiGoogle {
  acesso(refreshToken: string): Promise<string>;
  criarAgenda(token: string, nome: string): Promise<string>;
  apagarAgenda(token: string, agendaId: string): Promise<void>;
  /** Grava o evento com id fixo: atualiza se já existe (até apagado), cria se não. */
  gravarEvento(token: string, agendaId: string, eventoId: string, corpo: CorpoEvento, existe: boolean): Promise<void>;
  apagarEvento(token: string, agendaId: string, eventoId: string): Promise<void>;
  ocupado(token: string, de: string, ate: string): Promise<Intervalo[]>;
  revogar(refreshToken: string): Promise<void>;
}

const CAL = "https://www.googleapis.com/calendar/v3";

async function chamar(token: string, metodo: string, url: string, corpo?: unknown): Promise<Response> {
  const r = await fetch(url, {
    method: metodo,
    headers: { authorization: `Bearer ${token}`, ...(corpo ? { "content-type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  return r;
}

async function ok(r: Response, contexto: string): Promise<Response> {
  if (r.ok) return r;
  if (r.status === 401) throw new ConexaoExpirada(contexto);
  throw new ErroGoogle(r.status, `${contexto}: Google respondeu ${r.status}`);
}

export function apiGoogle(): ApiGoogle | null {
  const id = process.env.GOOGLE_CLIENT_ID;
  const segredo = process.env.GOOGLE_CLIENT_SECRET;
  if (!id || !segredo) return null;
  const ev = (agendaId: string, eventoId = "") =>
    `${CAL}/calendars/${encodeURIComponent(agendaId)}/events${eventoId ? "/" + encodeURIComponent(eventoId) : ""}`;
  return {
    async acesso(refreshToken) {
      const r = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: id, client_secret: segredo, refresh_token: refreshToken, grant_type: "refresh_token" }),
        signal: AbortSignal.timeout(15_000),
      });
      if (r.status === 400 || r.status === 401) throw new ConexaoExpirada("token");
      await ok(r, "token");
      return ((await r.json()) as { access_token: string }).access_token;
    },
    async criarAgenda(token, nome) {
      const r = await ok(await chamar(token, "POST", `${CAL}/calendars`, { summary: nome, timeZone: FUSO }), "criar agenda");
      return ((await r.json()) as { id: string }).id;
    },
    async apagarAgenda(token, agendaId) {
      const r = await chamar(token, "DELETE", `${CAL}/calendars/${encodeURIComponent(agendaId)}`);
      if (r.status !== 404 && r.status !== 410) await ok(r, "apagar agenda");
    },
    async gravarEvento(token, agendaId, eventoId, corpo, existe) {
      const completo = { ...corpo, id: eventoId, status: "confirmed" };
      if (existe) {
        const r = await chamar(token, "PUT", ev(agendaId, eventoId), completo);
        if (r.status !== 404) return void (await ok(r, "atualizar evento"));
      }
      const r = await chamar(token, "POST", ev(agendaId), completo);
      if (r.status === 409) {
        // Id já usado (evento apagado antes): PUT com status confirmed traz de volta.
        return void (await ok(await chamar(token, "PUT", ev(agendaId, eventoId), completo), "atualizar evento"));
      }
      if (r.status === 404) throw new AgendaSumiu();
      await ok(r, "criar evento");
    },
    async apagarEvento(token, agendaId, eventoId) {
      const r = await chamar(token, "DELETE", ev(agendaId, eventoId));
      if (r.status !== 404 && r.status !== 410) await ok(r, "apagar evento");
    },
    async ocupado(token, de, ate) {
      const r = await ok(
        await chamar(token, "POST", `${CAL}/freeBusy`, { timeMin: de, timeMax: ate, timeZone: FUSO, items: [{ id: "primary" }] }),
        "freeBusy",
      );
      const j = (await r.json()) as { calendars?: Record<string, { busy?: { start: string; end: string }[] }> };
      return (j.calendars?.primary?.busy ?? []).map((b) => ({ inicio: b.start, fim: b.end }));
    },
    async revogar(refreshToken) {
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: refreshToken }),
        signal: AbortSignal.timeout(15_000),
      }).catch(() => undefined);
    },
  };
}

/** A agenda secundária foi apagada pela pessoa no Google. */
export class AgendaSumiu extends Error {}

// ---------- OAuth ----------

export const urlRetorno = (base: string) => `${base.replace(/\/+$/, "")}/api/google/retorno`;

export function urlAutorizacao(base: string, estado: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: urlRetorno(base),
    response_type: "code",
    scope: ESCOPOS.join(" "),
    access_type: "offline",
    prompt: "consent", // garante refresh_token mesmo se já autorizou antes
    include_granted_scopes: "false",
    state: estado,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

/** Troca o código do OAuth pelo refresh token; devolve também o e-mail da conta (do id_token). */
export async function trocarCodigo(base: string, codigo: string): Promise<{ refreshToken: string; email: string | null; escopos: string[] }> {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: codigo,
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: urlRetorno(base),
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new ErroGoogle(r.status, "troca do código falhou");
  const j = (await r.json()) as { refresh_token?: string; id_token?: string; scope?: string };
  if (!j.refresh_token) throw new ErroGoogle(400, "Google não devolveu refresh_token");
  let email: string | null = null;
  try {
    // id_token veio direto do Google por TLS: só lemos o e-mail, sem precisar validar a assinatura.
    const payload = JSON.parse(Buffer.from((j.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8"));
    email = typeof payload.email === "string" ? payload.email : null;
  } catch {
    email = null;
  }
  return { refreshToken: j.refresh_token, email, escopos: (j.scope ?? "").split(" ") };
}

// ---------- Conta ----------

export type ContaGoogle = { email: string | null; conectadoEm: Date; sincronizadoEm: Date | null; erro: string | null; eventos: number };

export async function contaGoogle(db: Db, usuarioId: string): Promise<ContaGoogle | null> {
  const [c] = await db
    .select({
      email: googleContas.email,
      conectadoEm: googleContas.conectadoEm,
      sincronizadoEm: googleContas.sincronizadoEm,
      erro: googleContas.erro,
      eventos: sql<number>`(select count(*)::int from ${googleEventos} e where e.usuario_id = ${googleContas.usuarioId} and e.data >= ${hojeISO()})`,
    })
    .from(googleContas)
    .where(eq(googleContas.usuarioId, usuarioId));
  return c ?? null;
}

export async function salvarConta(db: Db, usuarioId: string, refreshToken: string, email: string | null): Promise<void> {
  const cifrado = cifrar(refreshToken);
  // Reconectar mantém a agenda e os eventos já enviados (os ids são os mesmos).
  await db
    .insert(googleContas)
    .values({ usuarioId, email, refreshTokenCifrado: cifrado })
    .onConflictDoUpdate({ target: googleContas.usuarioId, set: { email, refreshTokenCifrado: cifrado, erro: null, conectadoEm: new Date() } });
}

/** Desconecta: apaga a agenda criada no Google (some com todos os eventos), revoga o acesso e esquece a conta. */
export async function desconectar(db: Db, api: ApiGoogle | null, usuarioId: string): Promise<void> {
  const [c] = await db.select().from(googleContas).where(eq(googleContas.usuarioId, usuarioId));
  if (!c) return;
  if (api) {
    try {
      const rt = decifrar(c.refreshTokenCifrado);
      if (c.agendaId) {
        const token = await api.acesso(rt);
        await api.apagarAgenda(token, c.agendaId);
      }
      await api.revogar(rt);
    } catch (e) {
      logarErro("Google: falha ao limpar na desconexão", e); // segue: a conta sai do sistema de qualquer jeito
    }
  }
  await db.delete(googleContas).where(eq(googleContas.usuarioId, usuarioId));
}

// ---------- O que deveria estar no Google ----------

export type EventoDesejado = { data: string; corpo: CorpoEvento };

const quando = (data: string, hhmm: string) => ({ dateTime: `${data}T${hhmm.slice(0, 5)}:00`, timeZone: FUSO });
const ROTULO_STATUS: Record<string, string> = { agendado: "Agendado", confirmado: "Confirmado", realizado: "Realizado", faltou: "Faltou" };

export async function eventosDesejados(db: Db, usuarioId: string, de: string, ate: string, base: string): Promise<Map<string, EventoDesejado>> {
  const m = new Map<string, EventoDesejado>();
  const link = (caminho: string) => (base ? `\n\nAbrir no sistema: ${base.replace(/\/+$/, "")}${caminho}` : "");

  const atds = await db
    .select({ id: atendimentos.id, data: atendimentos.data, inicio: atendimentos.inicio, fim: atendimentos.fim, tipo: atendimentos.tipo, status: atendimentos.status, cliente: clientes.nome })
    .from(atendimentos)
    .innerJoin(clientes, eq(clientes.id, atendimentos.clienteId))
    .where(and(eq(atendimentos.profissionalId, usuarioId), gte(atendimentos.data, de), lte(atendimentos.data, ate), ne(atendimentos.status, "cancelado")))
    .orderBy(asc(atendimentos.data), asc(atendimentos.inicio));
  for (const a of atds) {
    const tipo = a.tipo === "consulta" ? "Consulta" : "Sessão";
    m.set(`atd:${a.id}`, {
      data: a.data,
      corpo: {
        summary: `Fisio: ${a.cliente} (${tipo})`,
        description: `Situação: ${ROTULO_STATUS[a.status] ?? a.status}${link(`/agenda/${a.id}`)}`,
        start: quando(a.data, a.inicio),
        end: quando(a.data, a.fim),
      },
    });
  }

  const hs = await db
    .select({ id: turmaHorarios.id, turmaId: turmas.id, turma: turmas.nome, dia: turmaHorarios.diaSemana, inicio: turmaHorarios.inicio, fim: turmaHorarios.fim })
    .from(turmaHorarios)
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(and(eq(turmas.professoraId, usuarioId), eq(turmas.ativa, true)));
  if (hs.length) {
    const bloqueios = await db
      .select({ data: diasSemAula.data, turmaId: diasSemAula.turmaId })
      .from(diasSemAula)
      .where(and(gte(diasSemAula.data, de), lte(diasSemAula.data, ate)));
    const bloqueado = (data: string, turmaId: string) => bloqueios.some((b) => b.data === data && (b.turmaId === null || b.turmaId === turmaId));
    for (let d = de; d <= ate; d = somarDias(d, 1)) {
      const dia = diaDaSemana(d);
      for (const h of hs) {
        if (h.dia !== dia || bloqueado(d, h.turmaId)) continue;
        m.set(`aula:${h.id}:${d}`, {
          data: d,
          corpo: { summary: `Pilates: ${h.turma}`, description: `Aula de Pilates${link("/turmas")}`, start: quando(d, h.inicio), end: quando(d, h.fim) },
        });
      }
    }
  }
  return m;
}

// ---------- Sincronização ----------

const hashDe = (c: CorpoEvento) => createHash("sha256").update(JSON.stringify(c)).digest("hex").slice(0, 32);
/** Id fixo por agenda+chave (só 0-9a-f, aceito pelo Google): criar de novo nunca duplica. */
export const idEvento = (agendaId: string, chave: string) => "rb" + createHash("sha256").update(agendaId + "|" + chave).digest("hex").slice(0, 40);

export type Resultado = { gravados: number; apagados: number; falhas: number; pendentes: number } | "ocupado" | "sem-conta" | "expirada";

async function emLotes<T>(itens: T[], fn: (x: T) => Promise<void>) {
  for (let i = 0; i < itens.length; i += PARALELO) await Promise.all(itens.slice(i, i + PARALELO).map(fn));
}

/**
 * Deixa a agenda do Google da usuária igual ao sistema de hoje até DIAS_A_FRENTE: cria/atualiza o que mudou
 * e apaga o que saiu (cancelado, reagendado, turma desativada, feriado). O passado não é mexido.
 * Uma rodada por usuária de cada vez (advisory lock); idempotente.
 */
export async function sincronizarConta(db: Db, api: ApiGoogle, usuarioId: string, opts: { hoje?: string; base?: string } = {}): Promise<Resultado> {
  const hoje = opts.hoje ?? hojeISO();
  const ate = somarDias(hoje, DIAS_A_FRENTE);
  const base = opts.base ?? process.env.APP_URL ?? "";
  return db.transaction(async (tx) => {
    const trava = await tx.execute(sql`select pg_try_advisory_xact_lock(hashtext(${"google:" + usuarioId})) as ok`);
    const linhas = (trava as unknown as { rows: { ok: boolean }[] }).rows;
    if (!linhas[0]?.ok) return "ocupado";
    const [c] = await tx.select().from(googleContas).where(eq(googleContas.usuarioId, usuarioId));
    if (!c) return "sem-conta";
    const erro = async (msg: string) => tx.update(googleContas).set({ erro: msg }).where(eq(googleContas.usuarioId, usuarioId));

    let token: string;
    try {
      token = await api.acesso(decifrar(c.refreshTokenCifrado));
    } catch (e) {
      if (e instanceof ConexaoExpirada) {
        await erro("A conexão com o Google expirou ou foi removida. Conecte de novo.");
        return "expirada";
      }
      throw e;
    }

    let agendaId = c.agendaId;
    if (!agendaId) {
      agendaId = await api.criarAgenda(token, NOME_AGENDA);
      await tx.update(googleContas).set({ agendaId }).where(eq(googleContas.usuarioId, usuarioId));
    }

    const desejados = await eventosDesejados(tx as unknown as Db, usuarioId, hoje, ate, base);
    const existentes = await tx.select().from(googleEventos).where(and(eq(googleEventos.usuarioId, usuarioId), gte(googleEventos.data, hoje)));
    const porChave = new Map(existentes.map((e) => [e.chave, e]));

    type Gravar = { chave: string; ev: EventoDesejado; hash: string; existe: boolean };
    const gravar: Gravar[] = [];
    for (const [chave, ev] of desejados) {
      const hash = hashDe(ev.corpo);
      const atual = porChave.get(chave);
      if (atual?.hash === hash && atual.data === ev.data) continue;
      gravar.push({ chave, ev, hash, existe: !!atual });
    }
    const apagar = existentes.filter((e) => !desejados.has(e.chave));
    const total = gravar.length + apagar.length;
    const fila = [...apagar.map((e) => ({ apagar: e })), ...gravar.map((g) => ({ gravar: g }))].slice(0, MAX_ESCRITAS_POR_RODADA);

    let gravados = 0, apagados = 0, falhas = 0;
    let sumiu = false;
    let expirou = false;
    await emLotes(fila, async (item) => {
      if (sumiu || expirou) return;
      try {
        if ("apagar" in item) {
          await api.apagarEvento(token, agendaId, item.apagar.eventoId);
          await tx.delete(googleEventos).where(and(eq(googleEventos.usuarioId, usuarioId), eq(googleEventos.chave, item.apagar.chave)));
          apagados++;
        } else {
          const g = item.gravar;
          const eventoId = idEvento(agendaId, g.chave);
          await api.gravarEvento(token, agendaId, eventoId, g.ev.corpo, g.existe);
          await tx
            .insert(googleEventos)
            .values({ usuarioId, chave: g.chave, eventoId, hash: g.hash, data: g.ev.data })
            .onConflictDoUpdate({ target: [googleEventos.usuarioId, googleEventos.chave], set: { eventoId, hash: g.hash, data: g.ev.data } });
          gravados++;
        }
      } catch (e) {
        if (e instanceof AgendaSumiu) sumiu = true;
        else if (e instanceof ConexaoExpirada) expirou = true;
        else {
          falhas++;
          logarErro("Google: falha ao gravar evento", e);
        }
      }
    });

    if (sumiu) {
      // Apagaram a agenda no Google: esquece tudo; a próxima rodada cria uma nova e reenvia.
      await tx.delete(googleEventos).where(eq(googleEventos.usuarioId, usuarioId));
      await tx.update(googleContas).set({ agendaId: null, erro: null }).where(eq(googleContas.usuarioId, usuarioId));
      return { gravados: 0, apagados: 0, falhas: 0, pendentes: desejados.size };
    }
    if (expirou) {
      await erro("A conexão com o Google expirou ou foi removida. Conecte de novo.");
      return "expirada";
    }

    // Histórico antigo só ocupa espaço: o evento continua no Google, a gente só esquece o vínculo.
    await tx.delete(googleEventos).where(and(eq(googleEventos.usuarioId, usuarioId), lt(googleEventos.data, somarDias(hoje, -DIAS_GUARDAR_HISTORICO))));
    await tx
      .update(googleContas)
      .set({ sincronizadoEm: new Date(), erro: falhas ? `${falhas} evento(s) não foram enviados; nova tentativa na próxima sincronização.` : null })
      .where(eq(googleContas.usuarioId, usuarioId));
    return { gravados, apagados, falhas, pendentes: total - fila.length };
  });
}

/** Sincroniza todas as contas conectadas de usuárias ativas (cron e depois de mudanças na agenda). */
export async function sincronizarTodas(db: Db, api: ApiGoogle | null, opts: { hoje?: string; base?: string } = {}): Promise<number> {
  if (!api) return 0;
  const contas = await db
    .select({ id: googleContas.usuarioId })
    .from(googleContas)
    .innerJoin(usuarios, eq(usuarios.id, googleContas.usuarioId))
    .where(eq(usuarios.ativo, true));
  let n = 0;
  for (const c of contas) {
    try {
      const r = await sincronizarConta(db, api, c.id, opts);
      if (typeof r === "object") n++;
    } catch (e) {
      logarErro("Google: sincronização falhou", e);
      await db.update(googleContas).set({ erro: "Não deu para falar com o Google. Nova tentativa na próxima sincronização." }).where(eq(googleContas.usuarioId, c.id));
    }
  }
  return n;
}

/** Usuárias com conta Google conectada, entre os ids dados. */
export async function comGoogle(db: Db, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rs = await db.select({ id: googleContas.usuarioId }).from(googleContas).where(inArray(googleContas.usuarioId, ids));
  return new Set(rs.map((r) => r.id));
}

// ---------- Livre/ocupado ----------

/**
 * A agenda principal do Google da profissional tem compromisso que cruza o horário?
 * Sem conta, sem API ou com o Google fora do ar devolve false: o Google nunca impede de marcar.
 */
export async function ocupadoNoGoogle(db: Db, api: ApiGoogle | null, usuarioId: string, data: string, inicio: string, fim: string): Promise<boolean> {
  if (!api) return false;
  const [c] = await db.select({ rt: googleContas.refreshTokenCifrado }).from(googleContas).where(eq(googleContas.usuarioId, usuarioId));
  if (!c) return false;
  try {
    const token = await api.acesso(decifrar(c.rt));
    const busy = await api.ocupado(token, `${data}T${inicio.slice(0, 5)}:00${OFFSET}`, `${data}T${fim.slice(0, 5)}:00${OFFSET}`);
    return busy.length > 0;
  } catch (e) {
    logarErro("Google: consulta de livre/ocupado falhou", e);
    return false;
  }
}
