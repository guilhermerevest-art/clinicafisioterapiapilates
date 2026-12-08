import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { clientes, matriculas, turmaHorarios, turmas } from "@/db/schema";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

test("migrations criam as tabelas", async () => {
  const db = await criarDbTeste();
  const r = await db.execute(sql`select count(*)::int as n from usuarios`);
  expect(r.rows[0].n).toBe(0);
  const c = await db.execute(sql`select count(*)::int as n from clientes`);
  expect(c.rows[0].n).toBe(0);
});

test("constraints do Pilates", async () => {
  const db = await criarDbTeste();
  const prof = await criarUsuario(db, { nome: "Profa Teste", email: "profa@teste.com", senha: "senha-forte-1", papeis: ["professora"] });
  await expect(db.insert(turmas).values({ nome: "T", professoraId: prof.id, capacidade: 0 })).rejects.toThrow();
  const [t] = await db.insert(turmas).values({ nome: "T", professoraId: prof.id, capacidade: 4 }).returning();
  const h = { turmaId: t.id, diaSemana: 1, inicio: "08:00", fim: "09:00" };
  await expect(db.insert(turmaHorarios).values({ ...h, fim: "08:00" })).rejects.toThrow();
  await expect(db.insert(turmaHorarios).values({ ...h, diaSemana: 7 })).rejects.toThrow();
  await db.insert(turmaHorarios).values(h);
  const [c] = await db
    .insert(clientes)
    .values({ nome: "C", nomeBusca: "c", telefone: "1", consentimentoEm: new Date(), consentimentoVersao: "x" })
    .returning();
  const m = { clienteId: c.id, turmaId: t.id, inicio: "2026-12-07", formaPagamento: "mensalidade" };
  await expect(db.insert(matriculas).values({ ...m, formaPagamento: "pix" })).rejects.toThrow();
  await expect(db.insert(matriculas).values({ ...m, fim: "2026-12-06" })).rejects.toThrow();
  await db.insert(matriculas).values(m);
});
