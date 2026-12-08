import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { criarCliente, definirClienteAtivo } from "@/lib/clientes";
import { entrarNaEspera, filaDaTurma, sairDaEspera } from "@/lib/espera";
import { matricular } from "@/lib/matriculas";
import { criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let turmaId: string;

beforeEach(async () => {
  db = await criarDbTeste();
  const prof = await criarUsuario(db, { nome: "Paula", email: "paula@x.com", senha: "12345678", papeis: ["professora"] });
  turmaId = (await criarTurma(db, { nome: "T", professoraId: prof.id, capacidade: 5 })).id;
}, 60000);

const cliente = (nome: string) =>
  criarCliente(db, { nome, telefone: "(34) 98423-5356", aceitaWhatsapp: true, consentimento: true });
const msg = (p: Promise<unknown>) => p.then(() => "ok", (e: Error) => e.message);
const matr = (clienteId: string) => matricular(db, { clienteId, turmaId, inicio: "2027-01-10", formaPagamento: "mensalidade" });

test("fila ordena por chegada, com posição", async () => {
  const [a, b] = [await cliente("Aluna A"), await cliente("Aluna B")];
  await entrarNaEspera(db, b.id, turmaId);
  await entrarNaEspera(db, a.id, turmaId);
  const f = await filaDaTurma(db, turmaId);
  expect(f.map((x) => [x.nome, x.posicao])).toEqual([["Aluna B", 1], ["Aluna A", 2]]);
});

test("recusa duplicada, turma inexistente, cliente inativo e já matriculada", async () => {
  const [a, b] = [await cliente("Aluna A"), await cliente("Aluna B")];
  await entrarNaEspera(db, a.id, turmaId);
  expect(await msg(entrarNaEspera(db, a.id, turmaId))).toBe("Aluna já está na lista de espera");
  expect(await msg(entrarNaEspera(db, a.id, "00000000-0000-4000-8000-000000000000"))).toBe("Turma não encontrada");
  await definirClienteAtivo(db, b.id, false);
  expect(await msg(entrarNaEspera(db, b.id, turmaId))).toBe("Cliente inativo");
  const c = await cliente("Aluna C");
  await matr(c.id);
  expect(await msg(entrarNaEspera(db, c.id, turmaId))).toBe("Aluna já matriculada nesta turma");
});

test("matricular tira da fila", async () => {
  const a = await cliente("Aluna A");
  await entrarNaEspera(db, a.id, turmaId);
  await matr(a.id);
  expect(await filaDaTurma(db, turmaId)).toEqual([]);
});

test("desistência tira da fila e libera reentrada; id fechado dá erro", async () => {
  const a = await cliente("Aluna A");
  await entrarNaEspera(db, a.id, turmaId);
  const [{ id }] = await filaDaTurma(db, turmaId);
  await sairDaEspera(db, id, "desistiu");
  expect(await filaDaTurma(db, turmaId)).toEqual([]);
  expect(await msg(sairDaEspera(db, id, "desistiu"))).toBe("Registro da lista de espera não encontrado");
  await entrarNaEspera(db, a.id, turmaId);
  expect(await filaDaTurma(db, turmaId)).toHaveLength(1);
});
