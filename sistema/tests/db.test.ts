import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { criarDbTeste } from "./helpers/db";

test("migrations criam as tabelas", async () => {
  const db = await criarDbTeste();
  const r = await db.execute(sql`select count(*)::int as n from usuarios`);
  expect(r.rows[0].n).toBe(0);
  const c = await db.execute(sql`select count(*)::int as n from clientes`);
  expect(c.rows[0].n).toBe(0);
});
