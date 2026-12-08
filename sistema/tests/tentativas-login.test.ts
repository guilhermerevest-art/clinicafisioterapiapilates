import { beforeAll, beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { tentativasLogin, usuarios } from "@/db/schema";
import bcrypt from "bcryptjs";
import { autenticarComLimite, ipDaRequisicao } from "@/lib/tentativas-login";
import { criarDbTeste } from "./helpers/db";

let db: Db;
const t0 = new Date("2026-12-08T12:00:00Z");
const min = (n: number) => new Date(t0.getTime() + n * 60_000);

// Custo 4: bcrypt.compare lê o custo do próprio hash. E-mail inexistente cai no hash falso de custo 12
// (lento com a suíte em paralelo), então os laços longos usam usuários reais com senha errada.
beforeAll(async () => {
  db = await criarDbTeste();
  const senhaHash = await bcrypt.hash("segredo123", 4);
  const emails = ["rute@clinica.com", "a@x.com", "b@x.com", "outro@x.com", ...Array.from({ length: 20 }, (_, i) => `outro${i}@x.com`)];
  await db.insert(usuarios).values(emails.map((email) => ({ nome: email, email, senhaHash, papeis: ["admin" as const] })));
}, 60000);

beforeEach(async () => {
  await db.delete(tentativasLogin);
});

test("5 senhas erradas bloqueiam o e-mail, mesmo com a senha certa", async () => {
  for (let i = 0; i < 5; i++) expect(await autenticarComLimite(db, "rute@clinica.com", "errada", "10.0.0.1", t0)).toBeNull();
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.1", min(1))).toBe("bloqueado");
});

test("e-mail sem cadastro é bloqueado do mesmo jeito", async () => {
  for (let i = 0; i < 5; i++) expect(await autenticarComLimite(db, "nao@existe.com", "x", "10.0.0.2", t0)).toBeNull();
  expect(await autenticarComLimite(db, "nao@existe.com", "x", "10.0.0.2", min(1))).toBe("bloqueado");
});

test("o bloqueio acaba 15 minutos depois da última falha", async () => {
  for (let i = 0; i < 5; i++) await autenticarComLimite(db, "rute@clinica.com", "errada", "10.0.0.3", t0);
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.3", min(14))).toBe("bloqueado");
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.3", min(16))).toMatchObject({ email: "rute@clinica.com" });
});

test("tentativas durante o bloqueio não prolongam o bloqueio", async () => {
  for (let i = 0; i < 5; i++) await autenticarComLimite(db, "rute@clinica.com", "errada", "10.0.0.4", t0);
  for (let i = 0; i < 5; i++) expect(await autenticarComLimite(db, "rute@clinica.com", "errada", "10.0.0.4", min(10))).toBe("bloqueado");
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.4", min(16))).toMatchObject({ email: "rute@clinica.com" });
});

test("login certo zera as falhas do e-mail", async () => {
  for (let i = 0; i < 4; i++) await autenticarComLimite(db, "rute@clinica.com", "errada", "10.0.0.5", t0);
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.5", t0)).toMatchObject({ email: "rute@clinica.com" });
  for (let i = 0; i < 4; i++) await autenticarComLimite(db, "rute@clinica.com", "errada", "10.0.0.5", min(1));
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.5", min(1))).toMatchObject({ email: "rute@clinica.com" });
});

test("e-mail com maiúsculas e espaços conta no mesmo contador", async () => {
  for (let i = 0; i < 5; i++) await autenticarComLimite(db, i % 2 ? " Rute@Clinica.com " : "rute@clinica.com", "errada", "10.0.0.6", t0);
  expect(await autenticarComLimite(db, "RUTE@clinica.com", "segredo123", "10.0.0.6", min(1))).toBe("bloqueado");
});

test("20 falhas do mesmo IP bloqueiam qualquer e-mail desse IP", async () => {
  for (let i = 0; i < 20; i++) await autenticarComLimite(db, `outro${i}@x.com`, "x", "10.0.0.7", t0);
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.7", min(1))).toBe("bloqueado");
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.8", min(1))).toMatchObject({ email: "rute@clinica.com" });
});

test("login certo não apaga as falhas anteriores do IP", async () => {
  for (let i = 0; i < 19; i++) await autenticarComLimite(db, `outro${i}@x.com`, "x", "10.0.0.10", t0);
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.10", min(1))).toMatchObject({ email: "rute@clinica.com" });
  expect(await autenticarComLimite(db, "outro@x.com", "x", "10.0.0.10", min(2))).toBeNull();
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.10", min(3))).toBe("bloqueado");
});

test("falhas com mais de 15 minutos são apagadas", async () => {
  await autenticarComLimite(db, "a@x.com", "x", "10.0.0.9", t0);
  await autenticarComLimite(db, "b@x.com", "x", "10.0.0.9", min(16));
  expect(await db.select().from(tentativasLogin)).toHaveLength(2); // só as duas chaves da falha nova
});

test("ipDaRequisicao usa o primeiro IP do x-forwarded-for", () => {
  expect(ipDaRequisicao(new Headers({ "x-forwarded-for": " 203.0.113.5 , 10.0.0.1" }))).toBe("203.0.113.5");
  expect(ipDaRequisicao(new Headers())).toBe("desconhecido");
  expect(ipDaRequisicao(new Headers({ "x-forwarded-for": ", 1.2.3.4" }))).toBe("desconhecido");
});
