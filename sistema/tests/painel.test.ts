import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { criarAtendimento, mudarStatusAtendimento } from "@/lib/atendimentos";
import { marcarPresenca } from "@/lib/aulas";
import { criarCliente, definirClienteAtivo } from "@/lib/clientes";
import { adicionarDiaSemAula } from "@/lib/feriados";
import { matricular } from "@/lib/matriculas";
import { criarPacote } from "@/lib/pacotes";
import { aniversariantesDaSemana, atendimentosDoDia, aulasDoDia, pacotesAcabando, reposicoesVencendo } from "@/lib/painel";
import { adicionarHorario, criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let prof: { id: string };
let fisio: { id: string };

beforeEach(async () => {
  db = await criarDbTeste();
  prof = await criarUsuario(db, { nome: "Paula", email: "p@x.com", senha: "12345678", papeis: ["professora"] });
  fisio = await criarUsuario(db, { nome: "Rute", email: "r@x.com", senha: "12345678", crefito: "1-F", papeis: ["fisioterapeuta"] });
}, 60000);

const cliente = (nome: string, nascimento?: string) =>
  criarCliente(db, { nome, nascimento, telefone: "34999990000", aceitaWhatsapp: true, consentimento: true });

test("aniversariantes da semana, inclusive virando o ano, sem inativos", async () => {
  await cliente("Ana", "1990-12-30");
  await cliente("Bia", "1985-01-02");
  await cliente("Carla", "1990-01-10");
  const d = await cliente("Dani", "2000-12-29");
  await definirClienteAtivo(db, d.id, false);
  // 2027-12-27 é segunda: semana vai até 2028-01-02.
  const r = await aniversariantesDaSemana(db, "2027-12-29");
  expect(r.map((x) => [x.nome, x.dia, x.idade])).toEqual([["Ana", "2027-12-30", 37], ["Bia", "2028-01-02", 43]]);
});

test("29/02 aparece em 28/02 nos anos não bissextos", async () => {
  await cliente("Leap", "2000-02-29");
  expect((await aniversariantesDaSemana(db, "2027-02-28")).map((x) => x.dia)).toEqual(["2027-02-28"]);
});

test("aulas do dia com ocupação e feriado; filtro da professora", async () => {
  const t = await criarTurma(db, { nome: "Turma 1", professoraId: prof.id, capacidade: 4 });
  await adicionarHorario(db, t.id, { diaSemana: 2, inicio: "08:00", fim: "09:00" });
  const a = await cliente("Ana");
  await matricular(db, { clienteId: a.id, turmaId: t.id, inicio: "2027-01-01", formaPagamento: "mensalidade" });
  const [aula] = await aulasDoDia(db, "2027-03-02");
  expect([aula.turmaNome, aula.ocupadas, aula.capacidade, aula.semAula]).toEqual(["Turma 1", 1, 4, null]);
  expect(await aulasDoDia(db, "2027-03-02", fisio.id)).toEqual([]);
  expect(await aulasDoDia(db, "2027-03-03")).toEqual([]);
  await adicionarDiaSemAula(db, { data: "2027-03-09", motivo: "Recesso" });
  expect((await aulasDoDia(db, "2027-03-09"))[0].semAula).toBe("Recesso");
});

test("pacotes com 1 ou 2 sessões restantes", async () => {
  const a = await cliente("Ana");
  const b = await cliente("Bia");
  await criarPacote(db, { clienteId: a.id, sessoes: 3, valor: "300,00", inicio: "2026-11-01" });
  await criarPacote(db, { clienteId: b.id, sessoes: 10, valor: "900,00", inicio: "2026-11-01" });
  expect(await pacotesAcabando(db, "2026-11-20")).toEqual([]);
  const at = await criarAtendimento(db, { clienteId: a.id, profissionalId: fisio.id, data: "2026-11-10", inicio: "10:00", duracaoMin: 60, tipo: "sessao" });
  await mudarStatusAtendimento(db, at.id, "realizado", "2026-11-20");
  const r = await pacotesAcabando(db, "2026-11-20");
  expect(r.map((p) => [p.nome, p.saldo, p.sessoes])).toEqual([["Ana", 2, 3]]);
  expect(await atendimentosDoDia(db, "2026-11-10")).toHaveLength(1);
  expect(await atendimentosDoDia(db, "2026-11-10", prof.id)).toHaveLength(0);
});

test("créditos de reposição que vencem em até 7 dias", async () => {
  const t = await criarTurma(db, { nome: "Turma 1", professoraId: prof.id, capacidade: 4 });
  const h = await adicionarHorario(db, t.id, { diaSemana: 2, inicio: "08:00", fim: "09:00" });
  const a = await cliente("Ana");
  await matricular(db, { clienteId: a.id, turmaId: t.id, inicio: "2027-01-01", formaPagamento: "mensalidade" });
  await marcarPresenca(db, { horarioId: h.id, data: "2027-03-02", clienteId: a.id, status: "falta_justificada", registradoPor: prof.id });
  // validade padrão de 30 dias: vence em 2027-04-01
  expect(await reposicoesVencendo(db, "2027-03-20")).toEqual([]);
  expect((await reposicoesVencendo(db, "2027-03-26")).map((c) => c.validaAte)).toEqual(["2027-04-01"]);
  expect(await reposicoesVencendo(db, "2027-04-02")).toEqual([]);
});
