import { eq } from "drizzle-orm";
import { beforeAll, expect, test } from "vitest";
import type { Db } from "@/db";
import { usuarios } from "@/db/schema";
import { hashSenha } from "@/lib/senha";
import { autenticar, usuarioDaSessao } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let id: string;

beforeAll(async () => {
  db = await criarDbTeste();
  const [u] = await db
    .insert(usuarios)
    .values({
      nome: "Rute",
      email: "rute@clinica.com",
      senhaHash: await hashSenha("segredo123"),
      papeis: ["admin"],
    })
    .returning({ id: usuarios.id });
  id = u.id;
}, 60000);

test("aceita e-mail com maiúsculas e espaços", async () => {
  expect(await autenticar(db, "  Rute@Clinica.com ", "segredo123")).toMatchObject({ email: "rute@clinica.com" });
});
test("senha errada → null", async () => expect(await autenticar(db, "rute@clinica.com", "x")).toBeNull());
test("e-mail inexistente → null", async () => expect(await autenticar(db, "x@y.com", "segredo123")).toBeNull());
test("e-mail inexistente (caminho do hash falso) → null", async () =>
  expect(await autenticar(db, "nao@existe.com", "segredo123")).toBeNull());
test("não retorna senha_hash", async () => {
  const u = await autenticar(db, "rute@clinica.com", "segredo123");
  expect(u).not.toHaveProperty("senha_hash");
  expect(u).not.toHaveProperty("senhaHash");
});
test("usuário desativado: autenticar e usuarioDaSessao → null", async () => {
  expect(await usuarioDaSessao(db, id)).not.toBeNull();
  await db.update(usuarios).set({ ativo: false }).where(eq(usuarios.id, id));
  expect(await autenticar(db, "rute@clinica.com", "segredo123")).toBeNull();
  expect(await usuarioDaSessao(db, id)).toBeNull();
});
