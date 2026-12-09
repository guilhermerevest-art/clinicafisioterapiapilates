import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { criarCliente } from "@/lib/clientes";
import { criarUsuario } from "@/lib/usuarios";
import { adicionarHorario, criarTurma } from "@/lib/turmas";
import { adicionarDiaSemAula } from "@/lib/feriados";
import { criarAtendimento } from "@/lib/atendimentos";
import { definirExpediente, expediente } from "@/lib/configuracoes";
import { horariosVagos } from "@/lib/horarios-vagos";
import { agoraHHMM } from "@/lib/datas";
import { criarDbTeste } from "./helpers/db";

const SEG = "2026-12-14";
const TER = "2026-12-15";

let db: Db;
let rute: { id: string };
let cliente: { id: string };

beforeEach(async () => {
  db = await criarDbTeste();
  rute = await criarUsuario(db, { nome: "Rute", email: "rute@x.com", senha: "12345678", crefito: "2-2", papeis: ["fisioterapeuta", "professora"] });
  cliente = await criarCliente(db, { nome: "Ana", telefone: "11999990000", aceitaWhatsapp: false, consentimento: true });
  await definirExpediente(db, { abre: "08:00", fecha: "12:00", dias: [1, 2, 3, 4, 5] });
}, 60000);

const buscar = (o: Record<string, unknown> = {}) =>
  horariosVagos(db, { profissionalId: rute.id, duracaoMin: 60, de: SEG, ate: SEG, hoje: "2026-12-13", agora: "09:00", ...o } as Parameters<typeof horariosVagos>[1]);
const inicios = (l: { inicio: string }[]) => l.map((x) => x.inicio);

test("expediente padrão e validação", async () => {
  const limpo = await criarDbTeste();
  expect(await expediente(limpo)).toEqual({ abre: "07:00", fecha: "20:00", dias: [1, 2, 3, 4, 5] });
  await expect(definirExpediente(db, { abre: "08:00", fecha: "08:00", dias: [1] })).rejects.toThrow("Horário inválido");
  await expect(definirExpediente(db, { abre: "08:00", fecha: "12:00", dias: [] })).rejects.toThrow("Escolha ao menos um dia");
  await expect(definirExpediente(db, { abre: "08:00", fecha: "12:00", dias: [7] })).rejects.toThrow("Dia inválido");
  await definirExpediente(db, { abre: "09:00", fecha: "10:00", dias: [3, 1, 3] });
  expect(await expediente(db)).toEqual({ abre: "09:00", fecha: "10:00", dias: [1, 3] });
}, 60000);

test("agoraHHMM tem formato HH:MM", () => {
  expect(agoraHHMM()).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
});

test("pula horário com atendimento", async () => {
  await criarAtendimento(db, { clienteId: cliente.id, profissionalId: rute.id, data: SEG, inicio: "09:00", duracaoMin: 60, tipo: "sessao" });
  const l = await buscar();
  expect(inicios(l)).toEqual(["08:00", "10:00", "10:30", "11:00"]);
  expect(l[0]).toEqual({ data: SEG, inicio: "08:00", fim: "09:00" });
});

test("pula aula de Pilates da profissional, menos em dia sem aula da turma", async () => {
  const t = await criarTurma(db, { nome: "Turma Rute", professoraId: rute.id, capacidade: 4 });
  await adicionarHorario(db, t.id, { diaSemana: 2, inicio: "08:00", fim: "09:00" });
  const sem = inicios(await buscar({ de: TER, ate: TER }));
  expect(sem).not.toContain("08:00");
  expect(sem).not.toContain("08:30");
  expect(sem).toContain("09:00");
  await adicionarDiaSemAula(db, { data: TER, turmaId: t.id, motivo: "Recesso" });
  expect(inicios(await buscar({ de: TER, ate: TER }))).toContain("08:00");
});

test("dia sem aula da clínica toda e dia fora do expediente ficam vazios", async () => {
  await adicionarDiaSemAula(db, { data: "2026-12-16", motivo: "Feriado" });
  const l = await buscar({ de: SEG, ate: "2026-12-19" });
  expect(new Set(l.map((x) => x.data))).toEqual(new Set([SEG, TER, "2026-12-17", "2026-12-18"]));
  expect(l.map((x) => x.data)).toEqual([...l.map((x) => x.data)].sort());
});

test("hoje não oferece horário que já passou", async () => {
  expect(inicios(await buscar({ de: SEG, ate: SEG, hoje: SEG, agora: "10:15" }))).toEqual(["10:30", "11:00"]);
});

test("valida duração e período", async () => {
  await expect(buscar({ duracaoMin: 40 })).rejects.toThrow("Duração inválida");
  await expect(buscar({ de: TER, ate: SEG })).rejects.toThrow("Período inválido");
  await expect(buscar({ de: "2026-12-14", ate: "2027-01-14" })).rejects.toThrow("Período inválido");
  await expect(buscar({ de: "2026-12-14", ate: "2027-01-13" })).resolves.toBeDefined();
  await expect(buscar({ de: "2026-02-30" })).rejects.toThrow("Período inválido");
});
