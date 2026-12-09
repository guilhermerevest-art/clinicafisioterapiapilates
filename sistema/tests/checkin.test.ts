import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Db } from "@/db";
import { checkins, clientes } from "@/db/schema";
import { alunasDaAula } from "@/lib/aulas";
import {
  checkinsDoDia,
  fazerCheckin,
  reconhecer,
  registrarCheckinPlataforma,
  revogarBiometria,
  salvarBiometria,
} from "@/lib/checkin";
import { buscarCliente, criarCliente } from "@/lib/clientes";
import { matricular } from "@/lib/matriculas";
import { assinaturaWellhubValida, urlTotalpassConfiavel, type Plataformas } from "@/lib/plataformas";
import { adicionarHorario, criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import { createHmac } from "node:crypto";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let prof: { id: string };
let qua: { id: string };
let turmaId: string;

const cliente = (nome: string, extra: Record<string, unknown> = {}) =>
  criarCliente(db, { nome, telefone: "(34) 98423-5356", aceitaWhatsapp: true, consentimento: true, ...extra });

// Descritor "base" com uma assinatura por aluna: vetores bem distantes entre si.
const rosto = (k: number, ruido = 0) => Array.from({ length: 128 }, (_, i) => (i === k ? 0.9 : 0) + ruido);

function plataformasFalsas(configurada = true) {
  const chamadas: string[] = [];
  const p: Plataformas = {
    configurada: () => configurada,
    validarGympass: async (id) => {
      chamadas.push(`gympass:${id}`);
      return { ok: true };
    },
    confirmarTotalpass: async (url) => {
      chamadas.push(`totalpass:${url}`);
      return { ok: true };
    },
  };
  return { p, chamadas };
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // Quarta, 09/12/2026, 06:40 em São Paulo (09:40 UTC).
  vi.setSystemTime(new Date("2026-12-09T09:40:00Z"));
  db = await criarDbTeste();
  prof = await criarUsuario(db, { nome: "Paula", email: "paula@x.com", senha: "12345678", papeis: ["professora"] });
  const t = await criarTurma(db, { nome: "Manhã", professoraId: prof.id, capacidade: 4 });
  turmaId = t.id;
  qua = await adicionarHorario(db, t.id, { diaSemana: "3", inicio: "07:00", fim: "08:00" });
});

afterEach(() => vi.useRealTimers());

test("reconhece só quem consentiu e com semelhança clara", async () => {
  const ana = await cliente("Ana Souza");
  const bia = await cliente("Bia Lima");
  await salvarBiometria(db, ana.id, rosto(0));
  await salvarBiometria(db, bia.id, rosto(1));
  expect((await reconhecer(db, rosto(0, 0.01)))?.clienteId).toBe(ana.id);
  expect(await reconhecer(db, rosto(5))).toBeNull(); // ninguém parecido
  await revogarBiometria(db, ana.id);
  expect(await reconhecer(db, rosto(0, 0.01))).toBeNull();
  expect((await buscarCliente(db, ana.id))?.temBiometria).toBe(false);
  await expect(salvarBiometria(db, bia.id, [1, 2, 3])).rejects.toThrow("Descritor do rosto inválido");
});

test("mensalidade: marca presença na aula do momento", async () => {
  const ana = await cliente("Ana Souza");
  await matricular(db, { clienteId: ana.id, turmaId, inicio: "2026-12-01", formaPagamento: "mensalidade" });
  const { p, chamadas } = plataformasFalsas();
  const r = await fazerCheckin(db, { clienteId: ana.id, origem: "rosto", registradoPor: prof.id }, p);
  expect(r).toMatchObject({ primeiroNome: "Ana", aula: { inicio: "07:00" }, plataforma: null, repetido: false });
  const lista = await alunasDaAula(db, qua.id, "2026-12-09");
  expect(lista.find((a) => a.clienteId === ana.id)?.status).toBe("presente");
  expect(chamadas).toEqual([]);
  const deNovo = await fazerCheckin(db, { clienteId: ana.id, origem: "rosto", registradoPor: prof.id }, p);
  expect(deNovo.repetido).toBe(true);
});

test("fora do horário de aula: só registra a presença do dia", async () => {
  vi.setSystemTime(new Date("2026-12-09T15:00:00Z")); // 12:00
  const ana = await cliente("Ana Souza");
  await matricular(db, { clienteId: ana.id, turmaId, inicio: "2026-12-01", formaPagamento: "mensalidade" });
  const r = await fazerCheckin(db, { clienteId: ana.id, origem: "rosto", registradoPor: prof.id }, plataformasFalsas().p);
  expect(r.aula).toBeNull();
  const [ck] = await checkinsDoDia(db, "2026-12-09");
  expect(ck).toMatchObject({ nome: "Ana Souza", turmaNome: null });
});

test("Gympass: valida quando o check-in do app já chegou", async () => {
  const ana = await cliente("Ana Souza", { gympassId: "1234567890123" });
  await matricular(db, { clienteId: ana.id, turmaId, inicio: "2026-12-01", formaPagamento: "gympass" });
  const { p, chamadas } = plataformasFalsas();
  await registrarCheckinPlataforma(db, { plataforma: "gympass", chave: "1234567890123", payload: {} }, p);
  const r = await fazerCheckin(db, { clienteId: ana.id, origem: "rosto", registradoPor: prof.id }, p);
  expect(r.plataformaStatus).toBe("validado");
  expect(chamadas).toEqual(["gympass:1234567890123"]);
});

test("Gympass: espera o app e valida quando o webhook chega depois", async () => {
  const ana = await cliente("Ana Souza", { gympassId: "1234567890123" });
  await matricular(db, { clienteId: ana.id, turmaId, inicio: "2026-12-01", formaPagamento: "gympass" });
  const { p, chamadas } = plataformasFalsas();
  const r = await fazerCheckin(db, { clienteId: ana.id, origem: "rosto", registradoPor: prof.id }, p);
  expect(r.plataformaStatus).toBe("aguardando_app");
  await registrarCheckinPlataforma(db, { plataforma: "gympass", chave: "1234567890123", payload: {} }, p);
  const [ck] = await db.select().from(checkins).where(eq(checkins.id, r.checkinId));
  expect(ck.plataformaStatus).toBe("validado");
  expect(chamadas).toHaveLength(1);
  // Um segundo webhook não valida de novo.
  await registrarCheckinPlataforma(db, { plataforma: "gympass", chave: "1234567890123", payload: {} }, p);
  expect(chamadas).toHaveLength(1);
});

test("TotalPass: casa pelo CPF e confirma no endereço recebido", async () => {
  const ana = await cliente("Ana Souza", { cpf: "529.982.247-25" });
  await matricular(db, { clienteId: ana.id, turmaId, inicio: "2026-12-01", formaPagamento: "totalpass" });
  const { p, chamadas } = plataformasFalsas();
  const url = "https://gym-service-api.totalpass.com/webhook_confirmations/abc";
  await registrarCheckinPlataforma(db, { plataforma: "totalpass", chave: "52998224725", confirmacaoUrl: url, payload: {} }, p);
  const r = await fazerCheckin(db, { clienteId: ana.id, origem: "rosto", registradoPor: prof.id }, p);
  expect(r.plataformaStatus).toBe("validado");
  expect(chamadas).toEqual([`totalpass:${url}`]);
});

test("sem credenciais ou sem Gympass ID: presença marcada, plataforma pendente", async () => {
  const ana = await cliente("Ana Souza");
  await matricular(db, { clienteId: ana.id, turmaId, inicio: "2026-12-01", formaPagamento: "gympass" });
  const r = await fazerCheckin(db, { clienteId: ana.id, origem: "rosto", registradoPor: prof.id }, plataformasFalsas().p);
  expect(r.plataformaStatus).toBe("erro");
  await db.update(clientes).set({ gympassId: "999" }).where(eq(clientes.id, ana.id));
  vi.setSystemTime(new Date("2026-12-09T15:00:00Z"));
  const r2 = await fazerCheckin(db, { clienteId: ana.id, origem: "rosto", registradoPor: prof.id }, plataformasFalsas(false).p);
  expect(r2.plataformaStatus).toBe("sem_credenciais");
});

test("assinatura do Wellhub e endereço do TotalPass", () => {
  const corpo = '{"event_type":"checkin"}';
  const sig = createHmac("sha1", "segredo").update(corpo).digest("hex").toUpperCase();
  expect(assinaturaWellhubValida(corpo, sig, "segredo")).toBe(true);
  expect(assinaturaWellhubValida(corpo, sig, "outro")).toBe(false);
  expect(assinaturaWellhubValida(corpo, null, "segredo")).toBe(false);
  expect(urlTotalpassConfiavel("https://gym-service-api.totalpass.com/x")).toBe(true);
  expect(urlTotalpassConfiavel("https://totalpass.com.evil.io/x")).toBe(false);
  expect(urlTotalpassConfiavel("http://gym-service-api.totalpass.com/x")).toBe(false);
});
