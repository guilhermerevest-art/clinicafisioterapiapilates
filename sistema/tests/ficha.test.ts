import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { criarAtendimento } from "@/lib/atendimentos";
import { marcarPresenca } from "@/lib/aulas";
import { criarCliente } from "@/lib/clientes";
import { registrarAvaliacao } from "@/lib/evolucao";
import { atendimentosDoCliente, pilatesDoCliente, ultimaAvaliacao } from "@/lib/ficha";
import { matricular } from "@/lib/matriculas";
import { adicionarHorario, criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let prof: { id: string };
let fisio: { id: string };
let fisio2: { id: string };
let horario: { id: string };
let turma: { id: string };

beforeEach(async () => {
  db = await criarDbTeste();
  prof = await criarUsuario(db, { nome: "Paula", email: "p@x.com", senha: "12345678", crefito: "2-F", papeis: ["professora"] });
  fisio = await criarUsuario(db, { nome: "Rute", email: "r@x.com", senha: "12345678", crefito: "1-F", papeis: ["fisioterapeuta"] });
  fisio2 = await criarUsuario(db, { nome: "Bia", email: "b@x.com", senha: "12345678", crefito: "3-F", papeis: ["fisioterapeuta"] });
  turma = await criarTurma(db, { nome: "Terça 8h", professoraId: prof.id, capacidade: 4 });
  horario = await adicionarHorario(db, turma.id, { diaSemana: 2, inicio: "08:00", fim: "09:00" });
}, 60000);

const cliente = (nome: string) => criarCliente(db, { nome, telefone: "34999990000", aceitaWhatsapp: true, consentimento: true });

test("Pilates na ficha: matrícula, frequência por período e últimas aulas", async () => {
  const c = await cliente("Ana");
  await matricular(db, { clienteId: c.id, turmaId: turma.id, inicio: "2026-09-01", formaPagamento: "mensalidade" });
  const marcar = (data: string, status: string) => marcarPresenca(db, { horarioId: horario.id, data, clienteId: c.id, status, registradoPor: prof.id });
  await marcar("2026-09-15", "presente"); // fora dos 30 dias, dentro dos 90
  await marcar("2026-11-17", "presente");
  await marcar("2026-11-24", "falta");
  await marcar("2026-12-01", "presente");
  const p = await pilatesDoCliente(db, c.id, "2026-12-03");
  expect(p.matriculas.map((m) => [m.turma, m.professora, m.vigente])).toEqual([["Terça 8h", "Paula", true]]);
  expect(p.freq30).toEqual({ presente: 2, falta: 1, justificada: 0, taxa: 67 });
  expect(p.freq90).toEqual({ presente: 3, falta: 1, justificada: 0, taxa: 75 });
  expect(p.ultimas.map((u) => [u.data, u.status])).toEqual([
    ["2026-12-01", "presente"],
    ["2026-11-24", "falta"],
    ["2026-11-17", "presente"],
    ["2026-09-15", "presente"],
  ]);
  const vazio = await pilatesDoCliente(db, (await cliente("Bia")).id, "2026-12-03");
  expect(vazio.freq30.taxa).toBeNull();
});

test("agenda na ficha: mais novos primeiro; filtro por profissional", async () => {
  const c = await cliente("Carla");
  await criarAtendimento(db, { clienteId: c.id, profissionalId: fisio.id, data: "2026-11-18", inicio: "10:00", duracaoMin: 60, tipo: "consulta" });
  await criarAtendimento(db, { clienteId: c.id, profissionalId: fisio2.id, data: "2026-12-20", inicio: "09:00", duracaoMin: 60, tipo: "sessao" });
  expect((await atendimentosDoCliente(db, c.id)).map((a) => [a.data, a.profissional])).toEqual([
    ["2026-12-20", "Bia"],
    ["2026-11-18", "Rute"],
  ]);
  expect((await atendimentosDoCliente(db, c.id, { profissionalId: fisio.id })).map((a) => a.data)).toEqual(["2026-11-18"]);
  expect(await atendimentosDoCliente(db, "nao-e-uuid")).toEqual([]);
});

test("última avaliação traz só datas e tipo", async () => {
  const c = await cliente("Dora");
  await matricular(db, { clienteId: c.id, turmaId: turma.id, inicio: "2026-09-01", formaPagamento: "mensalidade" });
  expect(await ultimaAvaliacao(db, c.id)).toBeNull();
  await registrarAvaliacao(db, { id: prof.id, papeis: ["professora"] }, c.id, { data: "2026-12-01", tipo: "fisio", objetivos: "x" }, "2026-12-09");
  expect(await ultimaAvaliacao(db, c.id)).toEqual({ data: "2026-12-01", tipo: "fisio", proximaReavaliacao: "2027-03-01" });
});
