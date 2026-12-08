import { beforeAll, expect, test } from "vitest";
import type { Db } from "@/db";
import { autenticar, buscarUsuario, criarUsuario, definirAtivo, editarUsuario } from "@/lib/usuarios";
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
  await expect(criarUsuario(db, { nome: "Bia", email: "b@x.com", senha: "12345678", papeis: [] }))
    .rejects.toThrow("Escolha ao menos um papel");
});
test("não desativa a si mesma", async () => {
  await expect(definirAtivo(db, adminId, adminId, false)).rejects.toThrow("Você não pode desativar a si mesma");
});
test("não desativa o último admin", async () => {
  await expect(definirAtivo(db, outroId, adminId, false)).rejects.toThrow("Não é possível remover o último admin ativo");
});
test("não remove papel do último admin", async () => {
  await expect(editarUsuario(db, outroId, adminId, { nome: "Rute", email: "rute@clinica.com", crefito: "CREFITO-4 1", papeis: ["fisioterapeuta"] }))
    .rejects.toThrow("Não é possível remover o último admin ativo");
});
test("editar sem senha mantém a senha", async () => {
  await editarUsuario(db, adminId, anaId, { nome: "Ana", email: "ana@x.com", senha: "", papeis: ["professora"] });
  expect(await autenticar(db, "ana@x.com", "12345678")).not.toBeNull();
});
test("fisioterapeuta exige CREFITO", async () => {
  await expect(criarUsuario(db, { nome: "Fi", email: "fi@x.com", senha: "12345678", papeis: ["fisioterapeuta"] }))
    .rejects.toThrow("CREFITO é obrigatório para fisioterapeuta");
  await expect(
    criarUsuario(db, { nome: "Fi", email: "fi@x.com", senha: "12345678", crefito: "CREFITO-4 1234-F", papeis: ["fisioterapeuta"] }),
  ).resolves.toMatchObject({ crefito: "CREFITO-4 1234-F" });
});
test("e-mail duplicado na edição é recusado", async () => {
  await expect(editarUsuario(db, adminId, anaId, { nome: "Ana", email: "OUTRO@x.com", papeis: ["professora"] }))
    .rejects.toThrow("E-mail já cadastrado");
});
test("e-mail é gravado normalizado", async () => {
  const u = await criarUsuario(db, { nome: "Dani", email: "  Dani@X.COM ", senha: "12345678", papeis: ["professora"] });
  expect((await buscarUsuario(db, u.id))?.email).toBe("dani@x.com");
});
test("definirAtivo em id inexistente", async () => {
  await expect(definirAtivo(db, adminId, "00000000-0000-0000-0000-000000000000", false)).rejects.toThrow("Usuário não encontrado");
});
test("rebaixar admin com outro admin ativo funciona", async () => {
  const b = await criarUsuario(db, { nome: "Beto", email: "beto@x.com", senha: "12345678", papeis: ["admin"] });
  await editarUsuario(db, adminId, b.id, { nome: "Beto", email: "beto@x.com", papeis: ["professora"] });
  expect((await buscarUsuario(db, b.id))?.papeis).toEqual(["professora"]);
});
test("corrida no mesmo e-mail vira mensagem de domínio", async () => {
  const novo = () => criarUsuario(db, { nome: "Zed", email: "zed@x.com", senha: "12345678", papeis: ["professora"] });
  const r = await Promise.allSettled([novo(), novo()]);
  const falhas = r.filter((x) => x.status === "rejected");
  expect(falhas).toHaveLength(1);
  expect((falhas[0] as PromiseRejectedResult).reason.message).toBe("E-mail já cadastrado");
});
test("desativado não autentica", async () => {
  await definirAtivo(db, adminId, anaId, false);
  expect(await autenticar(db, "ana@x.com", "12345678")).toBeNull();
});
