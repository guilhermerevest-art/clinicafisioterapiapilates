import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { criarAtendimento, mudarStatusAtendimento } from "@/lib/atendimentos";
import { criarCliente } from "@/lib/clientes";
import { comparecimentos, dadosDeclaracao } from "@/lib/declaracoes";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let ana: { id: string };
let fisio: { id: string };

beforeEach(async () => {
  db = await criarDbTeste();
  ana = await criarCliente(db, { nome: "Ana Souza", cpf: "529.982.247-25", telefone: "(34) 99999-0000", aceitaWhatsapp: false, consentimento: true });
  fisio = await criarUsuario(db, { nome: "Rute Barcelos", email: "r@x.com", senha: "12345678", crefito: "399441-F", papeis: ["fisioterapeuta"] });
}, 60000);

test("lista só atendimentos realizados e monta a declaração", async () => {
  const a = await criarAtendimento(db, { clienteId: ana.id, profissionalId: fisio.id, data: "2027-03-02", inicio: "10:00", duracaoMin: 45, tipo: "sessao" });
  await criarAtendimento(db, { clienteId: ana.id, profissionalId: fisio.id, data: "2027-03-03", inicio: "10:00", duracaoMin: 45, tipo: "sessao" });
  await mudarStatusAtendimento(db, a.id, "realizado", "2027-03-10");
  const l = await comparecimentos(db, ana.id, "2027-03-10");
  expect(l).toEqual([{ chave: `a-${a.id}`, data: "2027-03-02", inicio: "10:00", fim: "10:45", servico: "fisio", profissionalNome: "Rute Barcelos", profissionalCrefito: "399441-F" }]);
  const d = await dadosDeclaracao(db, ana.id, `a-${a.id}`, "2027-03-10");
  expect(d?.cliente.nome).toBe("Ana Souza");
  expect(await dadosDeclaracao(db, ana.id, "a-00000000-0000-0000-0000-000000000000", "2027-03-10")).toBeNull();
});
