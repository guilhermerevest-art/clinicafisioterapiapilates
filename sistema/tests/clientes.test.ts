import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { buscarClientes, criarCliente, definirClienteAtivo, editarCliente } from "@/lib/clientes";
import { criarDbTeste } from "./helpers/db";

let db: Db;
beforeEach(async () => {
  db = await criarDbTeste();
});

const base = { nome: "Maria Conceição", telefone: "(34) 98423-5356", aceitaWhatsapp: true, consentimento: true };

test("cria com consentimento e versão do termo", async () => {
  const c = await criarCliente(db, base);
  expect(c.telefone).toBe("5534984235356");
  expect(c.consentimentoVersao).toBe("2026-12");
  expect(c.consentimentoEm).toBeInstanceOf(Date);
});
test("sem consentimento não cria", async () => {
  await expect(criarCliente(db, { ...base, consentimento: false })).rejects.toThrow("É preciso o consentimento do cliente");
});
test("busca sem acento e por parte do nome", async () => {
  await criarCliente(db, base);
  await criarCliente(db, { ...base, nome: "Ana Paula" });
  await criarCliente(db, { ...base, nome: "Mariana" });
  expect((await buscarClientes(db, { busca: "conceicao" })).map((c) => c.nome)).toEqual(["Maria Conceição"]);
  expect((await buscarClientes(db, { busca: "ana" })).map((c) => c.nome)).toEqual(["Ana Paula", "Mariana"]);
});
test("busca por telefone", async () => {
  await criarCliente(db, base);
  expect((await buscarClientes(db, { busca: "98423" })).length).toBeGreaterThan(0);
});
test("busca com menos de 3 dígitos não casa telefone", async () => {
  await criarCliente(db, base);
  expect(await buscarClientes(db, { busca: "55" })).toHaveLength(0);
});
test("% e _ na busca são literais", async () => {
  await criarCliente(db, base);
  expect(await buscarClientes(db, { busca: "%" })).toHaveLength(0);
  expect(await buscarClientes(db, { busca: "_" })).toHaveLength(0);
});
test("inativo some da busca padrão", async () => {
  const c = await criarCliente(db, { ...base, nome: "Zuleica" });
  await definirClienteAtivo(db, c.id, false);
  expect(await buscarClientes(db, { busca: "zuleica" })).toHaveLength(0);
  expect(await buscarClientes(db, { busca: "zuleica", incluirInativos: true })).toHaveLength(1);
});
test("CPF duplicado", async () => {
  await criarCliente(db, { ...base, nome: "Aa", cpf: "529.982.247-25" });
  await expect(criarCliente(db, { ...base, nome: "Bb", cpf: "52998224725" })).rejects.toThrow("CPF já cadastrado");
});
test("CPF inválido e nascimento futuro", async () => {
  await expect(criarCliente(db, { ...base, cpf: "111.111.111-11" })).rejects.toThrow("CPF inválido");
  await expect(criarCliente(db, { ...base, nascimento: "2999-01-01" })).rejects.toThrow("Data de nascimento inválida");
});
test("data impossível e campos vazios têm mensagem própria", async () => {
  await expect(criarCliente(db, { ...base, nascimento: "2023-02-30" })).rejects.toThrow("Data de nascimento inválida");
  await expect(criarCliente(db, { ...base, nome: "" })).rejects.toThrow("Informe o nome");
  await expect(criarCliente(db, { ...base, telefone: "" })).rejects.toThrow("Telefone inválido");
});
test("edita sem mexer no consentimento e permite manter o próprio CPF", async () => {
  const c = await criarCliente(db, { ...base, cpf: "529.982.247-25" });
  const e = await editarCliente(db, c.id, { ...base, consentimento: undefined, nome: "Maria Silva", cpf: "52998224725", nascimento: "1980-05-10" });
  expect(e.nomeBusca).toBe("maria silva");
  expect(e.nascimento).toBe("1980-05-10");
  expect(e.consentimentoEm).toEqual(c.consentimentoEm);
});
