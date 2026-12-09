import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { criarCliente } from "@/lib/clientes";
import { criarUsuario } from "@/lib/usuarios";
import { adicionarDiaSemAula } from "@/lib/feriados";
import { cancelarSerieDaqui, criarAtendimento, criarSerieAtendimentos, listarAgenda, mudarStatusAtendimento, sessoesDaSerie } from "@/lib/atendimentos";
import { criarDbTeste } from "./helpers/db";

const SEG = "2026-12-14";

let db: Db;
let fisio: { id: string };
let cliente: { id: string };

beforeEach(async () => {
  db = await criarDbTeste();
  fisio = await criarUsuario(db, { nome: "Fabi", email: "fabi@x.com", senha: "12345678", crefito: "1-1", papeis: ["fisioterapeuta"] });
  cliente = await criarCliente(db, { nome: "Ana", telefone: "11999990000", aceitaWhatsapp: false, consentimento: true });
}, 60000);

const serie = (o: Record<string, unknown> = {}) => ({
  clienteId: cliente.id, profissionalId: fisio.id, data: SEG, inicio: "10:00", duracaoMin: 60, tipo: "sessao", dias: [1, 3], sessoes: 4, ...o,
});

test("marca as sessões nos dias escolhidos, a partir da data", async () => {
  const r = await criarSerieAtendimentos(db, serie());
  expect(r.criados.map((a) => a.data)).toEqual(["2026-12-14", "2026-12-16", "2026-12-21", "2026-12-23"]);
  expect(r.pulados).toEqual([]);
  expect(new Set(r.criados.map((a) => a.serieId))).toEqual(new Set([r.serieId]));
  expect(await sessoesDaSerie(db, r.serieId)).toHaveLength(4);
});

test("pula dia com conflito e feriado e completa o número de sessões", async () => {
  await criarAtendimento(db, { clienteId: cliente.id, profissionalId: fisio.id, data: "2026-12-16", inicio: "10:30", duracaoMin: 30, tipo: "sessao" });
  await adicionarDiaSemAula(db, { data: "2026-12-21", motivo: "Recesso" });
  const r = await criarSerieAtendimentos(db, serie());
  expect(r.criados.map((a) => a.data)).toEqual(["2026-12-14", "2026-12-23", "2026-12-28", "2026-12-30"]);
  expect(r.pulados).toEqual([
    { data: "2026-12-16", motivo: "Profissional já tem atendimento nesse horário" },
    { data: "2026-12-21", motivo: "Recesso" },
  ]);
});

test("valida dias e quantidade", async () => {
  await expect(criarSerieAtendimentos(db, serie({ dias: [] }))).rejects.toThrow("Escolha ao menos um dia");
  await expect(criarSerieAtendimentos(db, serie({ sessoes: 1 }))).rejects.toThrow("Número de sessões inválido");
  await expect(criarSerieAtendimentos(db, serie({ sessoes: 41 }))).rejects.toThrow("Número de sessões inválido");
});

test("cancela esta e as próximas da série, sem mexer nas anteriores nem nas realizadas", async () => {
  const r = await criarSerieAtendimentos(db, serie({ data: "2026-12-07", dias: [1], sessoes: 4 }));
  const [a1, a2, a3, a4] = r.criados;
  await mudarStatusAtendimento(db, a1.id, "realizado", "2026-12-20");
  await mudarStatusAtendimento(db, a4.id, "confirmado");
  expect(await cancelarSerieDaqui(db, a2.id)).toBe(3);
  const status = Object.fromEntries((await listarAgenda(db, { de: "2026-12-01", ate: "2026-12-31" })).map((a) => [a.id, a.status]));
  expect(status).toEqual({ [a1.id]: "realizado", [a2.id]: "cancelado", [a3.id]: "cancelado", [a4.id]: "cancelado" });
});
