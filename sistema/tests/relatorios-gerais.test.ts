import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { checkins, exportacoes, mensagensWhatsapp } from "@/db/schema";
import { criarAtendimento, mudarStatusAtendimento } from "@/lib/atendimentos";
import { marcarPresenca } from "@/lib/aulas";
import { criarCliente } from "@/lib/clientes";
import { encerrarMatricula, matricular } from "@/lib/matriculas";
import {
  frequencia,
  periodoDe,
  registrarExportacao,
  relatorioAlunos,
  relatorioFisio,
  relatorioPlataformas,
  relatorioWhatsapp,
} from "@/lib/relatorios-gerais";
import { adicionarHorario, criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let prof: { id: string };
let prof2: { id: string };
let fisio: { id: string };
let turma: { id: string };
let horario: { id: string };
const tudo = { pilates: true, fisio: true } as const;
const nov = { de: "2026-11-01", ate: "2026-11-30" };

beforeEach(async () => {
  db = await criarDbTeste();
  prof = await criarUsuario(db, { nome: "Paula", email: "p@x.com", senha: "12345678", papeis: ["professora"] });
  prof2 = await criarUsuario(db, { nome: "Lia", email: "l@x.com", senha: "12345678", papeis: ["professora"] });
  fisio = await criarUsuario(db, { nome: "Rute", email: "r@x.com", senha: "12345678", crefito: "1-F", papeis: ["fisioterapeuta"] });
  turma = await criarTurma(db, { nome: "Terça 8h", professoraId: prof.id, capacidade: 4 });
  horario = await adicionarHorario(db, turma.id, { diaSemana: 2, inicio: "08:00", fim: "09:00" });
}, 60000);

const cliente = (nome: string) => criarCliente(db, { nome, telefone: "34999990000", aceitaWhatsapp: true, consentimento: true });
const aluna = async (nome: string, inicio = "2026-09-01") => {
  const c = await cliente(nome);
  const m = await matricular(db, { clienteId: c.id, turmaId: turma.id, inicio, formaPagamento: "mensalidade" });
  return { ...c, matriculaId: m.id };
};
const marcar = (clienteId: string, data: string, status: string) =>
  marcarPresenca(db, { horarioId: horario.id, data, clienteId, status, registradoPor: prof.id });

test("período: padrão é o mês até hoje; inválido ou invertido volta ao padrão; máximo 2 anos", () => {
  expect(periodoDe(undefined, undefined, "2026-12-09")).toEqual({ de: "2026-12-01", ate: "2026-12-09" });
  expect(periodoDe("2026-11-01", "2026-10-01", "2026-12-09")).toEqual({ de: "2026-12-01", ate: "2026-12-09" });
  expect(periodoDe("2026-02-30", "2026-03-01", "2026-12-09").de).toBe("2026-12-01");
  expect(periodoDe("2020-01-01", "2026-01-01")).toEqual({ de: "2020-01-01", ate: "2022-01-01" });
});

test("frequência: taxa por turma, horário e aluna; ocupação; escopo da professora", async () => {
  const a = await aluna("Ana");
  const b = await aluna("Bia");
  await marcar(a.id, "2026-11-03", "presente");
  await marcar(a.id, "2026-11-10", "falta");
  await marcar(b.id, "2026-11-03", "presente");
  await marcar(b.id, "2026-11-10", "presente");
  await marcar(a.id, "2026-10-27", "falta"); // fora do período
  const f = (await frequencia(db, tudo, nov))!;
  expect(f.total).toMatchObject({ presentes: 3, faltas: 1, justificadas: 0, taxaPresenca: 75 });
  expect(f.porTurma).toMatchObject([{ nome: "Terça 8h", taxaPresenca: 75 }]);
  expect(f.porHorario[0].nome).toBe("Ter 08:00 · Terça 8h");
  expect(f.porAluno.map((x) => [x.nome, x.faltas, x.taxaPresenca])).toEqual([["Ana", 1, 50], ["Bia", 0, 100]]);
  expect(f.ocupacao).toMatchObject([{ turma: "Terça 8h", professora: "Paula", alunas: 2, capacidade: 4, taxa: 50 }]);
  const outra = (await frequencia(db, { pilates: prof2.id, fisio: false }, nov))!;
  expect(outra.total.presentes).toBe(0);
  expect(outra.ocupacao).toEqual([]);
  expect(await frequencia(db, { pilates: false, fisio: fisio.id }, nov)).toBeNull();
});

test("alunos: ativos no fim, novos, saídas e permanência média", async () => {
  await aluna("Antiga", "2026-05-01");
  const nova = await aluna("Nova", "2026-11-10");
  const saiu = await aluna("Saiu", "2026-08-01");
  await encerrarMatricula(db, saiu.matriculaId, "2026-11-20");
  const r = await relatorioAlunos(db, nov);
  expect(r.ativosNoFim).toBe(2);
  expect(r.novos.map((x) => x.nome)).toEqual(["Nova"]);
  expect(r.saidas.map((x) => [x.nome, x.fim])).toEqual([["Saiu", "2026-11-20"]]);
  expect(r.permanenciaMediaMeses).toBeGreaterThan(3);
  expect(r.listaEspera).toBe(0);
  expect(nova.id).toBeTruthy();
});

test("Fisio: realizados, faltas e taxa por profissional; fisio só vê os próprios", async () => {
  const c = await cliente("Carla");
  const a1 = await criarAtendimento(db, { clienteId: c.id, profissionalId: fisio.id, data: "2026-11-18", inicio: "10:00", duracaoMin: 60, tipo: "sessao" });
  const a2 = await criarAtendimento(db, { clienteId: c.id, profissionalId: fisio.id, data: "2026-11-19", inicio: "10:00", duracaoMin: 60, tipo: "sessao" });
  await criarAtendimento(db, { clienteId: c.id, profissionalId: fisio.id, data: "2026-11-20", inicio: "10:00", duracaoMin: 60, tipo: "consulta" });
  await mudarStatusAtendimento(db, a1.id, "realizado", "2026-11-18");
  await mudarStatusAtendimento(db, a2.id, "faltou", "2026-11-19");
  const r = (await relatorioFisio(db, tudo, nov))!;
  expect(r.porProfissional).toMatchObject([{ nome: "Rute", agendados: 3, realizados: 1, faltas: 1, taxaFalta: 50 }]);
  const so = (await relatorioFisio(db, { pilates: false, fisio: prof.id }, nov))!;
  expect(so.porProfissional).toEqual([]);
  expect(await relatorioFisio(db, { pilates: true, fisio: false }, nov)).toBeNull();
});

test("Gympass/TotalPass, WhatsApp e registro da exportação", async () => {
  const c = await cliente("Gabi");
  await db.insert(checkins).values([
    { clienteId: c.id, data: "2026-11-03", origem: "manual", plataforma: "gympass", plataformaStatus: "validado", registradoPor: prof.id },
    { clienteId: c.id, data: "2026-11-05", origem: "manual", plataforma: "gympass", plataformaStatus: "erro", registradoPor: prof.id },
    { clienteId: c.id, data: "2026-11-06", origem: "manual", registradoPor: prof.id },
  ]);
  expect(await relatorioPlataformas(db, nov)).toMatchObject([{ plataforma: "gympass", nome: "Gabi", checkins: 2, validados: 1 }]);
  await db.insert(mensagensWhatsapp).values([
    { clienteId: c.id, tipo: "lembrete", telefone: "x", texto: "x", status: "enviada", criadoEm: new Date("2026-11-10T15:00:00Z") },
    { clienteId: c.id, tipo: "lembrete", telefone: "x", texto: "x", status: "falhou", criadoEm: new Date("2026-11-10T15:00:00Z") },
    { clienteId: c.id, tipo: "lembrete", telefone: "x", texto: "x", status: "enviada", criadoEm: new Date("2026-12-01T02:00:00Z") }, // 30/11 em SP
  ]);
  const w = await relatorioWhatsapp(db, nov);
  expect(w.porTipo).toEqual([{ tipo: "lembrete", enviadas: 2, falharam: 1 }]);
  expect(w.confirmacoes.enviadas).toBe(0);
  await registrarExportacao(db, prof.id, "frequencia", nov);
  expect(await db.select().from(exportacoes)).toMatchObject([{ tipo: "frequencia", de: "2026-11-01", ate: "2026-11-30" }]);
});
