import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { criarCliente } from "@/lib/clientes";
import { criarUsuario } from "@/lib/usuarios";
import { criarAtendimento, mudarStatusAtendimento } from "@/lib/atendimentos";
import { criarPacote, pacotesDoCliente } from "@/lib/pacotes";
import { criarDbTeste } from "./helpers/db";

const HOJE = "2026-12-20";
let db: Db;
let fisio: { id: string };
let cliente: { id: string };

beforeEach(async () => {
  db = await criarDbTeste();
  fisio = await criarUsuario(db, { nome: "Fabi", email: "fabi@x.com", senha: "12345678", crefito: "1-1", papeis: ["fisioterapeuta"] });
  cliente = await criarCliente(db, { nome: "Ana", telefone: "11999990000", aceitaWhatsapp: false, consentimento: true });
}, 60000);

const pac = (o: Record<string, unknown> = {}) => ({
  clienteId: cliente.id, sessoes: 10, valor: "800,00", inicio: "2026-12-01", ...o,
});

test("cria pacote e calcula saldo", async () => {
  const p = await criarPacote(db, pac());
  expect(p.valorCentavos).toBe(80000);
  for (const inicio of ["10:00", "11:00"]) {
    const a = await criarAtendimento(db, { clienteId: cliente.id, profissionalId: fisio.id, data: "2026-12-14", inicio, duracaoMin: 60, tipo: "sessao" });
    await mudarStatusAtendimento(db, a.id, "realizado", HOJE);
  }
  const [r] = await pacotesDoCliente(db, cliente.id, HOJE);
  expect(r).toMatchObject({ id: p.id, usadas: 2, saldo: 8, vigente: true });
});

test("valida sessões, valor, validade e cliente", async () => {
  await expect(criarPacote(db, pac({ sessoes: 0 }))).rejects.toThrow("Número de sessões inválido");
  await expect(criarPacote(db, pac({ sessoes: 101 }))).rejects.toThrow("Número de sessões inválido");
  await expect(criarPacote(db, pac({ valor: "abc" }))).rejects.toThrow("Valor inválido");
  await expect(criarPacote(db, pac({ inicio: "x" }))).rejects.toThrow("Data de início inválida");
  await expect(criarPacote(db, pac({ validoAte: "2026-11-30" }))).rejects.toThrow("Validade inválida");
  await expect(criarPacote(db, pac({ clienteId: "00000000-0000-4000-8000-000000000000" }))).rejects.toThrow("Cliente não encontrado");
});

test("vencido, não iniciado ou sem saldo não é vigente", async () => {
  await criarPacote(db, pac({ validoAte: "2026-12-10" }));
  await criarPacote(db, pac({ inicio: "2026-12-25" }));
  await criarPacote(db, pac({ sessoes: 1, inicio: "2026-12-02" }));
  const a = await criarAtendimento(db, { clienteId: cliente.id, profissionalId: fisio.id, data: "2026-12-14", inicio: "10:00", duracaoMin: 60, tipo: "sessao" });
  await mudarStatusAtendimento(db, a.id, "realizado", HOJE);
  expect((await pacotesDoCliente(db, cliente.id, HOJE)).filter((p) => p.vigente)).toHaveLength(0);
  await criarPacote(db, pac());
  expect((await pacotesDoCliente(db, cliente.id, HOJE)).filter((p) => p.vigente)).toHaveLength(1);
});
