import { beforeAll, expect, test } from "vitest";
import type { Db } from "@/db";
import { autenticar, criarUsuario, definirAtivo, editarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let adminId: string;
let outroId: string;
let anaId: string;

beforeAll(async () => {
  db = await criarDbTeste();
  adminId = (await criarUsuario(db, { nome: "Rute", email: "rute@clinica.com", senha: "12345678", papeis: ["admin"] })).id;
  outroId = (await criarUsuario(db, { nome: "Outro", email: "outro@x.com", senha: "12345678", papeis: ["professora"] })).id;
  anaId = (await criarUsuario(db, { nome: "Ana", email: "ana@x.com", senha: "12345678", papeis: ["professora"] })).id;
}, 60000);

test("cria com e-mail normalizado e recusa duplicado", async () => {
  await criarUsuario(db, { nome: "Cris", email: "Cris@X.com", senha: "12345678", papeis: ["professora"] });
  await expect(criarUsuario(db, { nome: "Cris 2", email: "cris@x.com", senha: "12345678", papeis: ["professora"] }))
    .rejects.toThrow("E-mail já cadastrado");
});
test("recusa sem papel", async () => {
  await expect(criarUsuario(db, { nome: "Bia", email: "b@x.com", senha: "12345678", papeis: [] })).rejects.toThrow();
});
test("não desativa a si mesma", async () => {
  await expect(definirAtivo(db, adminId, adminId, false)).rejects.toThrow("Você não pode desativar a si mesma");
});
test("não desativa o último admin", async () => {
  await expect(definirAtivo(db, outroId, adminId, false)).rejects.toThrow("Não é possível remover o último admin ativo");
});
test("não remove papel do último admin", async () => {
  await expect(editarUsuario(db, outroId, adminId, { nome: "Rute", email: "rute@clinica.com", papeis: ["fisioterapeuta"] }))
    .rejects.toThrow("Não é possível remover o último admin ativo");
});
test("editar sem senha mantém a senha", async () => {
  await editarUsuario(db, adminId, anaId, { nome: "Ana", email: "ana@x.com", senha: "", papeis: ["professora"] });
  expect(await autenticar(db, "ana@x.com", "12345678")).not.toBeNull();
});
test("desativado não autentica", async () => {
  await definirAtivo(db, adminId, anaId, false);
  expect(await autenticar(db, "ana@x.com", "12345678")).toBeNull();
});
