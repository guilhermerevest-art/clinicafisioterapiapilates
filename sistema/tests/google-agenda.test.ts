import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { googleContas, googleEventos, usuarios } from "@/db/schema";
import { criarCliente } from "@/lib/clientes";
import { criarUsuario } from "@/lib/usuarios";
import { adicionarHorario, criarTurma, definirTurmaAtiva } from "@/lib/turmas";
import { adicionarDiaSemAula } from "@/lib/feriados";
import { criarAtendimento, mudarStatusAtendimento, reagendarAtendimento } from "@/lib/atendimentos";
import {
  type ApiGoogle, type CorpoEvento, AgendaSumiu, ConexaoExpirada, cifrar, decifrar, desconectar, ocupadoNoGoogle,
  salvarConta, sincronizarConta, sincronizarTodas,
} from "@/lib/google-agenda";
import { criarDbTeste } from "./helpers/db";

process.env.AUTH_SECRET ??= "segredo-de-teste-com-tamanho-suficiente";

const HOJE = "2026-12-14"; // segunda
const SEG = "2026-12-14";
const QUA = "2026-12-16";

/** Google de mentira: guarda as agendas e os eventos em memória. */
function fakeGoogle() {
  const agendas = new Map<string, Map<string, CorpoEvento>>();
  const log: string[] = [];
  const f = {
    agendas,
    log,
    expirar: false,
    ocupados: [] as { inicio: string; fim: string }[],
    ultimaConsulta: null as null | { de: string; ate: string },
    api: null as unknown as ApiGoogle,
  };
  f.api = {
    async acesso(rt) {
      if (f.expirar) throw new ConexaoExpirada("x");
      return "tok-" + rt;
    },
    async criarAgenda() {
      const id = `cal${agendas.size + 1}@group.calendar.google.com`;
      agendas.set(id, new Map());
      log.push("criarAgenda");
      return id;
    },
    async apagarAgenda(_t, id) {
      agendas.delete(id);
      log.push("apagarAgenda");
    },
    async gravarEvento(_t, agendaId, eventoId, corpo) {
      const a = agendas.get(agendaId);
      if (!a) throw new AgendaSumiu();
      a.set(eventoId, corpo);
      log.push("gravar");
    },
    async apagarEvento(_t, agendaId, eventoId) {
      agendas.get(agendaId)?.delete(eventoId);
      log.push("apagar");
    },
    async ocupado(_t, de, ate) {
      f.ultimaConsulta = { de, ate };
      return f.ocupados;
    },
    async revogar() {
      log.push("revogar");
    },
  };
  return f;
}

let db: Db;
let fisio: { id: string };
let rute: { id: string };
let cliente: { id: string };
let g: ReturnType<typeof fakeGoogle>;

const eventos = () => [...g.agendas.values()].flatMap((a) => [...a.values()]);
const titulos = () => eventos().map((e) => `${e.start.dateTime} ${e.summary}`).sort();
const sync = (id = fisio.id) => sincronizarConta(db, g.api, id, { hoje: HOJE, base: "https://sis.exemplo" });

beforeEach(async () => {
  db = await criarDbTeste();
  g = fakeGoogle();
  fisio = await criarUsuario(db, { nome: "Fabi", email: "fabi@x.com", senha: "12345678", crefito: "1-1", papeis: ["fisioterapeuta"] });
  rute = await criarUsuario(db, { nome: "Rute", email: "rute@x.com", senha: "12345678", crefito: "2-2", papeis: ["fisioterapeuta", "professora"] });
  cliente = await criarCliente(db, { nome: "Ana Souza", telefone: "11999990000", aceitaWhatsapp: false, consentimento: true });
  await salvarConta(db, fisio.id, "rt-fabi", "fabi@gmail.com");
}, 60000);

const novo = (o: Record<string, unknown> = {}) => ({
  clienteId: cliente.id, profissionalId: fisio.id, data: SEG, inicio: "10:00", duracaoMin: 60, tipo: "sessao", observacao: "dor lombar", ...o,
});

test("cifra e decifra o refresh token; o banco não guarda o token puro", async () => {
  const c = cifrar("abc");
  expect(c).not.toContain("abc");
  expect(decifrar(c)).toBe("abc");
  const [conta] = await db.select().from(googleContas).where(eq(googleContas.usuarioId, fisio.id));
  expect(conta.refreshTokenCifrado).not.toContain("rt-fabi");
  expect(decifrar(conta.refreshTokenCifrado)).toBe("rt-fabi");
});

test("cria a agenda da clínica e envia o atendimento sem observação nem diagnóstico", async () => {
  await criarAtendimento(db, novo());
  const r = await sync();
  expect(r).toMatchObject({ gravados: 1, apagados: 0, falhas: 0 });
  expect(g.log.filter((x) => x === "criarAgenda")).toHaveLength(1);
  const [e] = eventos();
  expect(e.summary).toBe("Fisio: Ana Souza (Sessão)");
  expect(e.start).toEqual({ dateTime: "2026-12-14T10:00:00", timeZone: "America/Sao_Paulo" });
  expect(e.end.dateTime).toBe("2026-12-14T11:00:00");
  expect(JSON.stringify(e)).not.toContain("lombar");
  expect(e.description).toContain("https://sis.exemplo/agenda/");
});

test("sem mudança não reenvia nada; reagendar atualiza; cancelar apaga", async () => {
  const a = await criarAtendimento(db, novo());
  await sync();
  g.log.length = 0;
  expect(await sync()).toMatchObject({ gravados: 0, apagados: 0 });
  expect(g.log).toEqual([]);

  await reagendarAtendimento(db, a.id, { data: QUA, inicio: "15:00", duracaoMin: 45 });
  expect(await sync()).toMatchObject({ gravados: 1, apagados: 0 });
  expect(titulos()).toEqual(["2026-12-16T15:00:00 Fisio: Ana Souza (Sessão)"]);

  await mudarStatusAtendimento(db, a.id, "cancelado");
  expect(await sync()).toMatchObject({ gravados: 0, apagados: 1 });
  expect(eventos()).toHaveLength(0);
});

test("aulas de Pilates da professora viram eventos, menos feriado e turma desativada", async () => {
  await salvarConta(db, rute.id, "rt-rute", null);
  const t = await criarTurma(db, { nome: "Manhã", professoraId: rute.id, capacidade: 4 });
  await adicionarHorario(db, t.id, { diaSemana: 1, inicio: "08:00", fim: "09:00" }); // segundas
  await adicionarDiaSemAula(db, { data: "2026-12-21", motivo: "Recesso" });
  await sync(rute.id);
  const t1 = titulos();
  expect(t1[0]).toBe("2026-12-14T08:00:00 Pilates: Manhã");
  expect(t1.some((x) => x.startsWith("2026-12-21"))).toBe(false);
  expect(t1.length).toBeGreaterThan(10); // ~13 segundas em 90 dias, menos o recesso
  expect(eventos()[0].description).not.toMatch(/Ana/);

  await definirTurmaAtiva(db, t.id, false);
  await sync(rute.id);
  expect(eventos()).toHaveLength(0);
});

test("atendimento de outra profissional não vai para a agenda da Fabi", async () => {
  await criarAtendimento(db, novo({ profissionalId: rute.id }));
  await sync();
  expect(eventos()).toHaveLength(0);
});

test("trocar o nome do cliente atualiza o título", async () => {
  await criarAtendimento(db, novo());
  await sync();
  const { clientes } = await import("@/db/schema");
  await db.update(clientes).set({ nome: "Ana S. Lima" }).where(eq(clientes.id, cliente.id));
  expect(await sync()).toMatchObject({ gravados: 1 });
  expect(eventos()[0].summary).toBe("Fisio: Ana S. Lima (Sessão)");
});

test("agenda apagada no Google: esquece os vínculos e recria na rodada seguinte", async () => {
  await criarAtendimento(db, novo());
  await sync();
  g.agendas.clear();
  await criarAtendimento(db, novo({ inicio: "14:00" }));
  await sync(); // descobre que sumiu
  expect(await db.select().from(googleEventos)).toHaveLength(0);
  expect(await sync()).toMatchObject({ gravados: 2 });
  expect(g.agendas.size).toBe(1);
});

test("conexão expirada marca erro e não quebra", async () => {
  g.expirar = true;
  expect(await sync()).toBe("expirada");
  const [c] = await db.select().from(googleContas).where(eq(googleContas.usuarioId, fisio.id));
  expect(c.erro).toMatch(/Conecte de novo/);
});

test("sincronizarTodas pula usuária inativa e sem API não faz nada", async () => {
  await criarAtendimento(db, novo());
  expect(await sincronizarTodas(db, null)).toBe(0);
  await db.update(usuarios).set({ ativo: false }).where(eq(usuarios.id, fisio.id));
  expect(await sincronizarTodas(db, g.api, { hoje: HOJE })).toBe(0);
  await db.update(usuarios).set({ ativo: true }).where(eq(usuarios.id, fisio.id));
  expect(await sincronizarTodas(db, g.api, { hoje: HOJE })).toBe(1);
  expect(eventos()).toHaveLength(1);
});

test("livre/ocupado: avisa se o Google tem compromisso; sem conta ou com erro, não bloqueia", async () => {
  expect(await ocupadoNoGoogle(db, g.api, fisio.id, SEG, "10:00", "11:00")).toBe(false);
  expect(g.ultimaConsulta).toEqual({ de: "2026-12-14T10:00:00-03:00", ate: "2026-12-14T11:00:00-03:00" });
  g.ocupados = [{ inicio: "2026-12-14T10:30:00-03:00", fim: "2026-12-14T11:30:00-03:00" }];
  expect(await ocupadoNoGoogle(db, g.api, fisio.id, SEG, "10:00", "11:00")).toBe(true);
  expect(await ocupadoNoGoogle(db, g.api, rute.id, SEG, "10:00", "11:00")).toBe(false); // sem conta
  expect(await ocupadoNoGoogle(db, null, fisio.id, SEG, "10:00", "11:00")).toBe(false);
  g.expirar = true;
  expect(await ocupadoNoGoogle(db, g.api, fisio.id, SEG, "10:00", "11:00")).toBe(false);
});

test("desconectar apaga a agenda no Google, revoga e esquece a conta", async () => {
  await criarAtendimento(db, novo());
  await sync();
  await desconectar(db, g.api, fisio.id);
  expect(g.agendas.size).toBe(0);
  expect(g.log).toContain("revogar");
  expect(await db.select().from(googleContas)).toHaveLength(0);
  expect(await db.select().from(googleEventos)).toHaveLength(0);
});
