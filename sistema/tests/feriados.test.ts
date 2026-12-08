import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import {
  adicionarDiaSemAula,
  carregarFeriadosNacionais,
  feriadosNacionais,
  listarDiasSemAula,
  removerDiaSemAula,
  semAula,
} from "@/lib/feriados";
import { criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let t1: string;
let t2: string;

beforeEach(async () => {
  db = await criarDbTeste();
  const prof = await criarUsuario(db, { nome: "Paula", email: "paula@x.com", senha: "12345678", papeis: ["professora"] });
  t1 = (await criarTurma(db, { nome: "Turma 1", professoraId: prof.id, capacidade: 4 })).id;
  t2 = (await criarTurma(db, { nome: "Turma 2", professoraId: prof.id, capacidade: 4 })).id;
}, 60000);

test("feriadosNacionais(2027): móveis pela Páscoa, ordenados", () => {
  const f = feriadosNacionais(2027);
  expect(f).toHaveLength(13);
  expect(f).toContainEqual({ data: "2027-03-26", motivo: "Sexta-feira Santa" });
  expect(f).toContainEqual({ data: "2027-02-08", motivo: "Carnaval" });
  expect(f).toContainEqual({ data: "2027-02-09", motivo: "Carnaval" });
  expect(f).toContainEqual({ data: "2027-05-27", motivo: "Corpus Christi" });
  expect(f).toContainEqual({ data: "2027-12-25", motivo: "Natal" });
  expect(f.map((x) => x.data)).toEqual(f.map((x) => x.data).sort());
});

test("carregarFeriadosNacionais insere só na primeira vez", async () => {
  expect(await carregarFeriadosNacionais(db, 2027)).toBe(13);
  expect(await carregarFeriadosNacionais(db, 2027)).toBe(0);
  expect(await listarDiasSemAula(db, "2027-01-01", "2027-12-31")).toHaveLength(13);
});

test("bloqueio da turma não afeta outra; geral vale para todas", async () => {
  await adicionarDiaSemAula(db, { data: "2026-12-10", turmaId: t1, motivo: "Reforma" });
  expect(await semAula(db, t1, "2026-12-10")).toBe("Reforma");
  expect(await semAula(db, t2, "2026-12-10")).toBeNull();
  await adicionarDiaSemAula(db, { data: "2026-12-10", turmaId: "", motivo: "Recesso" });
  expect(await semAula(db, t2, "2026-12-10")).toBe("Recesso");
});

test("validações e duplicidade", async () => {
  await expect(adicionarDiaSemAula(db, { data: "2026-02-30", motivo: "x" })).rejects.toThrow("Data inválida");
  await expect(adicionarDiaSemAula(db, { data: "2026-12-10", motivo: " " })).rejects.toThrow("Informe o motivo");
  await adicionarDiaSemAula(db, { data: "2026-12-10", motivo: "Recesso" });
  await expect(adicionarDiaSemAula(db, { data: "2026-12-10", motivo: "Outro" })).rejects.toThrow("Dia já bloqueado");
  await adicionarDiaSemAula(db, { data: "2026-12-10", turmaId: t1, motivo: "Da turma" });
  await expect(adicionarDiaSemAula(db, { data: "2026-12-10", turmaId: t1, motivo: "Outra vez" })).rejects.toThrow("Dia já bloqueado");
});

test("remover libera o dia", async () => {
  await adicionarDiaSemAula(db, { data: "2026-12-10", motivo: "Recesso" });
  const [d] = await listarDiasSemAula(db, "2026-12-01", "2026-12-31");
  await removerDiaSemAula(db, d.id);
  expect(await semAula(db, t1, "2026-12-10")).toBeNull();
});
