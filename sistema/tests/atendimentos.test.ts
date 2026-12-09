import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { atendimentos, clientes, diasSemAula, turmas } from "@/db/schema";
import { criarCliente } from "@/lib/clientes";
import { criarUsuario } from "@/lib/usuarios";
import { adicionarHorario, criarTurma } from "@/lib/turmas";
import { adicionarDiaSemAula } from "@/lib/feriados";
import {
  criarAtendimento, listarAgenda, mudarStatusAtendimento, podeAcessarAtendimento, reagendarAtendimento,
} from "@/lib/atendimentos";
import { criarPacote, pacotesDoCliente } from "@/lib/pacotes";
import { definirFaltaSemAvisoDesconta } from "@/lib/configuracoes";
import { criarDbTeste } from "./helpers/db";

const SEG = "2026-12-14";
const TER = "2026-12-15";

let db: Db;
let fisio: { id: string };
let rute: { id: string };
let cliente: { id: string };
let turmaId: string;

beforeEach(async () => {
  db = await criarDbTeste();
  fisio = await criarUsuario(db, { nome: "Fabi", email: "fabi@x.com", senha: "12345678", crefito: "1-1", papeis: ["fisioterapeuta"] });
  rute = await criarUsuario(db, { nome: "Rute", email: "rute@x.com", senha: "12345678", crefito: "2-2", papeis: ["fisioterapeuta", "professora"] });
  cliente = await criarCliente(db, { nome: "Ana", telefone: "11999990000", aceitaWhatsapp: false, consentimento: true });
  const t = await criarTurma(db, { nome: "Turma Rute", professoraId: rute.id, capacidade: 4 });
  turmaId = t.id;
  await adicionarHorario(db, t.id, { diaSemana: 1, inicio: "08:00", fim: "09:00" });
}, 60000);

const novo = (o: Record<string, unknown> = {}) => ({
  clienteId: cliente.id, profissionalId: fisio.id, data: SEG, inicio: "10:00", duracaoMin: 60, tipo: "sessao", ...o,
});

test("cria atendimento e lista na agenda do dia", async () => {
  const a = await criarAtendimento(db, novo());
  expect(a.fim).toBe("11:00");
  expect(a.status).toBe("agendado");
  const l = await listarAgenda(db, { de: SEG, ate: SEG });
  expect(l).toHaveLength(1);
  expect(l[0]).toMatchObject({ id: a.id, clienteNome: "Ana", profissionalNome: "Fabi" });
});

test("recusa sobreposição com outro atendimento da mesma profissional", async () => {
  await criarAtendimento(db, novo());
  await expect(criarAtendimento(db, novo({ inicio: "10:30", duracaoMin: 30 }))).rejects.toThrow("Profissional já tem atendimento nesse horário");
});

test("encostar não é sobrepor", async () => {
  await criarAtendimento(db, novo());
  await criarAtendimento(db, novo({ inicio: "11:00" }));
  expect(await listarAgenda(db, { de: SEG, ate: SEG })).toHaveLength(2);
});

test("outra profissional no mesmo horário pode", async () => {
  await criarAtendimento(db, novo());
  await criarAtendimento(db, novo({ profissionalId: rute.id }));
});

test("atendimento cancelado não ocupa o horário", async () => {
  const a = await criarAtendimento(db, novo());
  await db.update(atendimentos).set({ status: "cancelado" }).where(eq(atendimentos.id, a.id));
  await criarAtendimento(db, novo());
});

test("recusa horário da aula de Pilates da própria profissional", async () => {
  await expect(criarAtendimento(db, novo({ profissionalId: rute.id, inicio: "08:30", duracaoMin: 30 }))).rejects.toThrow(
    "Profissional tem aula de Pilates nesse horário",
  );
  await criarAtendimento(db, novo({ profissionalId: rute.id, data: TER, inicio: "08:30", duracaoMin: 30 }));
});

test("aula de turma inativa ou em dia sem aula não bloqueia", async () => {
  await adicionarDiaSemAula(db, { data: SEG, turmaId, motivo: "Reforma" });
  await criarAtendimento(db, novo({ profissionalId: rute.id, inicio: "08:30", duracaoMin: 30 }));
  await db.delete(diasSemAula);
  await db.update(turmas).set({ ativa: false }).where(eq(turmas.id, turmaId));
  await criarAtendimento(db, novo({ profissionalId: rute.id, inicio: "08:00", duracaoMin: 30 }));
});

test("cliente inativa e profissional sem papel de fisio são recusadas", async () => {
  await db.update(clientes).set({ ativo: false }).where(eq(clientes.id, cliente.id));
  await expect(criarAtendimento(db, novo())).rejects.toThrow("Cliente inativo");
  await db.update(clientes).set({ ativo: true }).where(eq(clientes.id, cliente.id));
  const prof = await criarUsuario(db, { nome: "Paula", email: "paula@x.com", senha: "12345678", papeis: ["professora"] });
  await expect(criarAtendimento(db, novo({ profissionalId: prof.id }))).rejects.toThrow("Profissional inválida");
});

test("cliente inexistente ou id malformado", async () => {
  await expect(criarAtendimento(db, novo({ clienteId: "00000000-0000-4000-8000-000000000000" }))).rejects.toThrow("Cliente não encontrado");
  await expect(criarAtendimento(db, novo({ clienteId: "x" }))).rejects.toThrow("Cliente não encontrado");
});

test("duração fora da lista e horário que passa da meia-noite são recusados", async () => {
  await expect(criarAtendimento(db, novo({ duracaoMin: 40 }))).rejects.toThrow("Duração inválida");
  await expect(criarAtendimento(db, novo({ inicio: "23:30", duracaoMin: 60 }))).rejects.toThrow("Horário inválido");
  await expect(criarAtendimento(db, novo({ data: "2026-02-30" }))).rejects.toThrow("Data inválida");
  await expect(criarAtendimento(db, novo({ tipo: "x" }))).rejects.toThrow("Tipo inválido");
});

test("reagendar ignora o próprio horário e volta para agendado", async () => {
  const a = await criarAtendimento(db, novo());
  await db.update(atendimentos).set({ status: "confirmado" }).where(eq(atendimentos.id, a.id));
  await reagendarAtendimento(db, a.id, { data: SEG, inicio: "10:30", duracaoMin: 60 });
  const [r] = await db.select().from(atendimentos).where(eq(atendimentos.id, a.id));
  expect(r).toMatchObject({ status: "agendado", inicio: "10:30", fim: "11:30" });
});

test("reagendar só agendado ou confirmado", async () => {
  const a = await criarAtendimento(db, novo());
  await db.update(atendimentos).set({ status: "realizado" }).where(eq(atendimentos.id, a.id));
  await expect(reagendarAtendimento(db, a.id, { data: SEG, inicio: "12:00", duracaoMin: 60 })).rejects.toThrow(
    "Só dá para reagendar atendimento agendado ou confirmado",
  );
  await expect(reagendarAtendimento(db, "00000000-0000-4000-8000-000000000000", { data: SEG, inicio: "12:00", duracaoMin: 60 })).rejects.toThrow(
    "Atendimento não encontrado",
  );
});

test("reagendar recusa conflito com outro atendimento", async () => {
  await criarAtendimento(db, novo());
  const b = await criarAtendimento(db, novo({ inicio: "14:00" }));
  await expect(reagendarAtendimento(db, b.id, { data: SEG, inicio: "10:30", duracaoMin: 30 })).rejects.toThrow(
    "Profissional já tem atendimento nesse horário",
  );
});

test("listarAgenda filtra por profissional e ordena por data e início", async () => {
  await criarAtendimento(db, novo({ data: TER, inicio: "09:00" }));
  await criarAtendimento(db, novo({ inicio: "15:00" }));
  await criarAtendimento(db, novo({ inicio: "07:00" }));
  await criarAtendimento(db, novo({ profissionalId: rute.id, inicio: "16:00" }));
  const f = await listarAgenda(db, { de: SEG, ate: TER, profissionalId: fisio.id });
  expect(f.map((x) => `${x.data} ${x.inicio}`)).toEqual([`${SEG} 07:00`, `${SEG} 15:00`, `${TER} 09:00`]);
  expect(await listarAgenda(db, { de: SEG, ate: TER })).toHaveLength(4);
});

test("podeAcessarAtendimento", () => {
  expect(podeAcessarAtendimento({ id: "a", papeis: ["admin"] }, { profissionalId: "b" })).toBe(true);
  expect(podeAcessarAtendimento({ id: "a", papeis: ["fisioterapeuta"] }, { profissionalId: "a" })).toBe(true);
  expect(podeAcessarAtendimento({ id: "a", papeis: ["fisioterapeuta"] }, { profissionalId: "b" })).toBe(false);
});

// --- pacotes e mudança de status ---
const HOJE = "2026-12-20";
const pac = (o: Record<string, unknown> = {}) => ({ clienteId: cliente.id, sessoes: 10, valor: "800,00", inicio: "2026-12-01", ...o });
const pacoteDe = async (id: string) => (await db.select().from(atendimentos).where(eq(atendimentos.id, id)))[0].pacoteId;
const saldoDe = async (id: string) => (await pacotesDoCliente(db, cliente.id, HOJE)).find((p) => p.id === id)!.saldo;

test("sessão realizada desconta do pacote vigente mais antigo", async () => {
  const b = await criarPacote(db, pac({ inicio: "2026-12-05" }));
  const a = await criarPacote(db, pac());
  const x = await criarAtendimento(db, novo());
  await mudarStatusAtendimento(db, x.id, "realizado", HOJE);
  expect(await pacoteDe(x.id)).toBe(a.id);
  expect(await saldoDe(b.id)).toBe(10);
});

test("pula pacote vencido, ainda não iniciado ou sem saldo", async () => {
  await criarPacote(db, pac({ validoAte: "2026-12-10" }));
  await criarPacote(db, pac({ inicio: "2026-12-15" }));
  const cheio = await criarPacote(db, pac({ sessoes: 1, inicio: "2026-12-02" }));
  const bom = await criarPacote(db, pac({ inicio: "2026-12-06" }));
  const x = await criarAtendimento(db, novo({ inicio: "09:00" }));
  const y = await criarAtendimento(db, novo({ inicio: "10:00" }));
  await mudarStatusAtendimento(db, x.id, "realizado", HOJE);
  expect(await pacoteDe(x.id)).toBe(cheio.id);
  await mudarStatusAtendimento(db, y.id, "realizado", HOJE);
  expect(await pacoteDe(y.id)).toBe(bom.id);
});

test("sem pacote vigente fica avulso", async () => {
  const x = await criarAtendimento(db, novo());
  await mudarStatusAtendimento(db, x.id, "realizado", HOJE);
  const [r] = await db.select().from(atendimentos).where(eq(atendimentos.id, x.id));
  expect(r.pacoteId).toBeNull();
  expect(r.status).toBe("realizado");
});

test("consulta realizada não desconta", async () => {
  await criarPacote(db, pac());
  const x = await criarAtendimento(db, novo({ tipo: "consulta" }));
  await mudarStatusAtendimento(db, x.id, "realizado", HOJE);
  expect(await pacoteDe(x.id)).toBeNull();
});

test("falta desconta só com a configuração ligada", async () => {
  const p = await criarPacote(db, pac());
  const x = await criarAtendimento(db, novo({ inicio: "09:00" }));
  await mudarStatusAtendimento(db, x.id, "faltou", HOJE);
  expect(await pacoteDe(x.id)).toBeNull();
  await definirFaltaSemAvisoDesconta(db, true);
  const y = await criarAtendimento(db, novo({ inicio: "10:00" }));
  await mudarStatusAtendimento(db, y.id, "faltou", HOJE);
  expect(await pacoteDe(y.id)).toBe(p.id);
});

test("voltar para agendado ou cancelar devolve a sessão", async () => {
  const p = await criarPacote(db, pac());
  const x = await criarAtendimento(db, novo({ inicio: "09:00" }));
  const y = await criarAtendimento(db, novo({ inicio: "10:00" }));
  await mudarStatusAtendimento(db, x.id, "realizado", HOJE);
  await mudarStatusAtendimento(db, y.id, "realizado", HOJE);
  expect(await saldoDe(p.id)).toBe(8);
  await mudarStatusAtendimento(db, x.id, "agendado", HOJE);
  await mudarStatusAtendimento(db, y.id, "cancelado", HOJE);
  expect(await pacoteDe(x.id)).toBeNull();
  expect(await pacoteDe(y.id)).toBeNull();
  expect(await saldoDe(p.id)).toBe(10);
});

test("reativar cancelado recusa horário já ocupado por outro atendimento", async () => {
  const a = await criarAtendimento(db, novo());
  await mudarStatusAtendimento(db, a.id, "cancelado", HOJE);
  await criarAtendimento(db, novo());
  await expect(mudarStatusAtendimento(db, a.id, "agendado", HOJE)).rejects.toThrow("Profissional já tem atendimento nesse horário");
});

test("reativar cancelado sem conflito funciona", async () => {
  const a = await criarAtendimento(db, novo());
  await mudarStatusAtendimento(db, a.id, "cancelado", HOJE);
  await mudarStatusAtendimento(db, a.id, "agendado", HOJE);
  expect((await listarAgenda(db, { de: SEG, ate: SEG }))[0].status).toBe("agendado");
});

test("reativar cancelado recusa horário da aula de Pilates da profissional", async () => {
  const a = await criarAtendimento(db, novo({ profissionalId: rute.id, data: TER, inicio: "08:30", duracaoMin: 30 }));
  await mudarStatusAtendimento(db, a.id, "cancelado", HOJE);
  await adicionarHorario(db, turmaId, { diaSemana: 2, inicio: "08:00", fim: "09:00" });
  await expect(mudarStatusAtendimento(db, a.id, "agendado", HOJE)).rejects.toThrow("Profissional tem aula de Pilates nesse horário");
});

test("realizado duas vezes não desconta duas vezes", async () => {
  const p = await criarPacote(db, pac());
  const x = await criarAtendimento(db, novo());
  await mudarStatusAtendimento(db, x.id, "realizado", HOJE);
  await mudarStatusAtendimento(db, x.id, "realizado", HOJE);
  expect(await saldoDe(p.id)).toBe(9);
});

test("não marca realizado nem falta no futuro", async () => {
  const x = await criarAtendimento(db, novo({ data: "2026-12-21" }));
  const msg = "Não dá para marcar atendimento futuro como realizado ou falta";
  await expect(mudarStatusAtendimento(db, x.id, "realizado", HOJE)).rejects.toThrow(msg);
  await expect(mudarStatusAtendimento(db, x.id, "faltou", HOJE)).rejects.toThrow(msg);
  await mudarStatusAtendimento(db, x.id, "confirmado", HOJE);
});

test("status inválido e id inválido", async () => {
  const x = await criarAtendimento(db, novo());
  await expect(mudarStatusAtendimento(db, x.id, "xis", HOJE)).rejects.toThrow("Status inválido");
  await expect(mudarStatusAtendimento(db, "lixo", "realizado", HOJE)).rejects.toThrow("Atendimento não encontrado");
  await expect(reagendarAtendimento(db, "lixo", { data: SEG, inicio: "12:00", duracaoMin: 60 })).rejects.toThrow("Atendimento não encontrado");
});
