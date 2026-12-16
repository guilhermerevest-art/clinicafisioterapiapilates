import { beforeEach, describe, expect, test } from "vitest";
import type { Db } from "@/db";
import { eq } from "drizzle-orm";
import { atendimentos, aulas, matriculas, reposicoes, usuarios } from "@/db/schema";
import { criarCliente } from "@/lib/clientes";
import { hojeISO, segundaDaSemana, somarDias } from "@/lib/datas";
import { criarUsuario } from "@/lib/usuarios";
import {
  adicionarHorario, buscarHorario, buscarTurma, criarTurma, criarTurmaComHorario, definirTurmaAtiva, editarTurma,
  listarProfessoras, listarTurmas, podeAcessarTurma, removerHorario,
} from "@/lib/turmas";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let prof: { id: string; nome: string };
let fisio: { id: string };

beforeEach(async () => {
  db = await criarDbTeste();
  prof = await criarUsuario(db, { nome: "Paula", email: "paula@x.com", senha: "12345678", papeis: ["professora"] });
  fisio = await criarUsuario(db, { nome: "Fabi", email: "fabi@x.com", senha: "12345678", crefito: "1-1", papeis: ["fisioterapeuta"] });
}, 60000);

const matricular = async (turmaId: string, n: number) => {
  for (let i = 0; i < n; i++) {
    const c = await criarCliente(db, { nome: `Aluna ${i}`, telefone: "11999990000", aceitaWhatsapp: false, consentimento: true });
    await db.insert(matriculas).values({ clienteId: c.id, turmaId, inicio: "2020-01-01", formaPagamento: "mensalidade" });
  }
};

test("cria turma com horários seg e qua 07:00–08:00", async () => {
  const t = await criarTurma(db, { nome: "Turma 1", professoraId: prof.id, capacidade: "4" });
  await adicionarHorario(db, t.id, { diaSemana: "3", inicio: "07:00", fim: "08:00" });
  await adicionarHorario(db, t.id, { diaSemana: "1", inicio: "07:00", fim: "08:00" });
  const d = await buscarTurma(db, t.id);
  expect(d!.capacidade).toBe(4);
  expect(d!.horarios.map((h) => h.diaSemana)).toEqual([1, 3]);
  expect(d!.professoraNome).toBe(prof.nome);
  expect(d!.matriculadas).toBe(0);
  expect(await listarProfessoras(db)).toEqual([{ id: prof.id, nome: prof.nome }]);
  expect((await listarTurmas(db, { professoraId: prof.id })).length).toBe(1);
  const h = await buscarHorario(db, d!.horarios[0].id);
  expect(h!.turma.id).toBe(t.id);
});
test("validações", async () => {
  await expect(criarTurma(db, { nome: "", professoraId: prof.id, capacidade: 4 })).rejects.toThrow("Informe o nome da turma");
  await expect(criarTurma(db, { nome: "T", professoraId: prof.id, capacidade: 0 })).rejects.toThrow("Capacidade inválida");
  await expect(criarTurma(db, { nome: "T", professoraId: fisio.id, capacidade: 4 })).rejects.toThrow("Professora inválida");
  const t = await criarTurma(db, { nome: "T", professoraId: prof.id, capacidade: 4 });
  await expect(adicionarHorario(db, t.id, { diaSemana: 7, inicio: "07:00", fim: "08:00" })).rejects.toThrow("Dia da semana inválido");
  await expect(adicionarHorario(db, t.id, { diaSemana: 1, inicio: "08:00", fim: "07:00" })).rejects.toThrow("Horário inválido");
  await expect(adicionarHorario(db, t.id, { diaSemana: 1, inicio: "7:00", fim: "08:00" })).rejects.toThrow("Horário inválido");
  await expect(adicionarHorario(db, "00000000-0000-0000-0000-000000000000", { diaSemana: 1, inicio: "07:00", fim: "08:00" })).rejects.toThrow("Turma não encontrada");
});
const CHOQUE = "Já existe outra turma nesse dia e horário";
test("duas turmas não podem ter o mesmo dia e hora (nem sobreposto)", async () => {
  const a = await criarTurma(db, { nome: "A", professoraId: prof.id, capacidade: 4 });
  const b = await criarTurma(db, { nome: "B", professoraId: prof.id, capacidade: 4 });
  await adicionarHorario(db, a.id, { diaSemana: 1, inicio: "07:00", fim: "08:00" });
  await expect(adicionarHorario(db, b.id, { diaSemana: 1, inicio: "07:00", fim: "08:00" })).rejects.toThrow(CHOQUE);
  await expect(adicionarHorario(db, b.id, { diaSemana: 1, inicio: "07:30", fim: "08:30" })).rejects.toThrow(CHOQUE);
  await adicionarHorario(db, b.id, { diaSemana: 1, inicio: "08:00", fim: "09:00" }); // encostado pode
  await adicionarHorario(db, b.id, { diaSemana: 2, inicio: "07:00", fim: "08:00" }); // outro dia pode
});
test("vale também entre professoras diferentes", async () => {
  const outra = await criarUsuario(db, { nome: "Outra", email: "o@x.com", senha: "12345678", papeis: ["professora"] });
  const a = await criarTurma(db, { nome: "A", professoraId: prof.id, capacidade: 4 });
  const b = await criarTurma(db, { nome: "B", professoraId: outra.id, capacidade: 4 });
  await adicionarHorario(db, a.id, { diaSemana: 2, inicio: "09:00", fim: "10:00" });
  await expect(adicionarHorario(db, b.id, { diaSemana: 2, inicio: "09:00", fim: "10:00" })).rejects.toThrow(CHOQUE);
});
test("a mesma turma não repete horário, mesmo inativa", async () => {
  const t = await criarTurma(db, { nome: "A", professoraId: prof.id, capacidade: 4 });
  await adicionarHorario(db, t.id, { diaSemana: 1, inicio: "07:00", fim: "08:00" });
  await expect(adicionarHorario(db, t.id, { diaSemana: 1, inicio: "07:00", fim: "08:00" })).rejects.toThrow("A turma já tem esse horário");
  await definirTurmaAtiva(db, t.id, false);
  await expect(adicionarHorario(db, t.id, { diaSemana: 1, inicio: "07:30", fim: "08:30" })).rejects.toThrow("A turma já tem esse horário");
});
test("turma nova nasce com horário obrigatório e checado", async () => {
  const dados = { nome: "Nova", professoraId: prof.id, capacidade: "4" };
  await expect(criarTurmaComHorario(db, dados, { diaSemana: "", inicio: "", fim: "" })).rejects.toThrow("Dia da semana inválido");
  await expect(criarTurmaComHorario(db, dados, { diaSemana: "1", inicio: "", fim: "" })).rejects.toThrow("Horário inválido");
  const t = await criarTurmaComHorario(db, dados, { diaSemana: "1", inicio: "07:00", fim: "08:00" });
  expect((await buscarTurma(db, t.id))!.horarios.map((h) => [h.diaSemana, h.inicio, h.fim])).toEqual([[1, "07:00", "08:00"]]);
  await expect(criarTurmaComHorario(db, { ...dados, nome: "Outra" }, { diaSemana: "1", inicio: "07:00", fim: "08:00" })).rejects.toThrow(CHOQUE);
  expect((await listarTurmas(db, {})).length).toBe(1); // a recusada não ficou salva
});
test("não remove o último horário nem reativa turma sem horário", async () => {
  const MSG = "A turma precisa ter pelo menos um horário";
  const t = await criarTurmaComHorario(db, { nome: "A", professoraId: prof.id, capacidade: 4 }, { diaSemana: 1, inicio: "07:00", fim: "08:00" });
  const [h] = (await buscarTurma(db, t.id))!.horarios;
  await expect(removerHorario(db, h.id)).rejects.toThrow(MSG);
  const vazia = await criarTurma(db, { nome: "Vazia", professoraId: prof.id, capacidade: 4 });
  await definirTurmaAtiva(db, vazia.id, false);
  await expect(definirTurmaAtiva(db, vazia.id, true)).rejects.toThrow(MSG);
});
test("reativar turma checa choque com as ativas", async () => {
  const a = await criarTurma(db, { nome: "A", professoraId: prof.id, capacidade: 4 });
  await adicionarHorario(db, a.id, { diaSemana: 1, inicio: "07:00", fim: "08:00" });
  await definirTurmaAtiva(db, a.id, false);
  const b = await criarTurmaComHorario(db, { nome: "B", professoraId: prof.id, capacidade: 4 }, { diaSemana: 1, inicio: "07:00", fim: "08:00" });
  await expect(definirTurmaAtiva(db, a.id, true)).rejects.toThrow(CHOQUE);
  expect(b.ativa).toBe(true);
});
test("turma inativa não conta para conflito", async () => {
  const a = await criarTurma(db, { nome: "A", professoraId: prof.id, capacidade: 4 });
  const b = await criarTurma(db, { nome: "B", professoraId: prof.id, capacidade: 4 });
  await adicionarHorario(db, a.id, { diaSemana: 1, inicio: "07:00", fim: "08:00" });
  await definirTurmaAtiva(db, a.id, false);
  await adicionarHorario(db, b.id, { diaSemana: 1, inicio: "07:00", fim: "08:00" });
  expect((await listarTurmas(db, {})).map((t) => t.nome)).toEqual(["B"]);
  expect((await listarTurmas(db, { incluirInativas: true })).length).toBe(2);
});
test("não reduz capacidade abaixo das matriculadas", async () => {
  const t = await criarTurma(db, { nome: "A", professoraId: prof.id, capacidade: 4 });
  await matricular(t.id, 2);
  expect((await buscarTurma(db, t.id))!.matriculadas).toBe(2);
  await expect(editarTurma(db, t.id, { nome: "A", professoraId: prof.id, capacidade: 1 })).rejects.toThrow("Capacidade menor que o número de alunas matriculadas");
  expect((await editarTurma(db, t.id, { nome: "A2", professoraId: prof.id, capacidade: 2 })).nome).toBe("A2");
});
test("remover horário sem aulas; com aula registrada recusa", async () => {
  const t = await criarTurma(db, { nome: "A", professoraId: prof.id, capacidade: 4 });
  const h1 = await adicionarHorario(db, t.id, { diaSemana: 1, inicio: "07:00", fim: "08:00" });
  const h2 = await adicionarHorario(db, t.id, { diaSemana: 3, inicio: "07:00", fim: "08:00" });
  await db.insert(aulas).values({ horarioId: h2.id, data: "2026-12-09" });
  await removerHorario(db, h1.id);
  await adicionarHorario(db, t.id, { diaSemana: 5, inicio: "07:00", fim: "08:00" });
  await expect(removerHorario(db, h2.id)).rejects.toThrow("Horário já tem aulas registradas");
  await expect(removerHorario(db, h1.id)).rejects.toThrow("Horário não encontrado");
});
test("adicionarHorario concorrente em turmas de professoras diferentes: só um passa", async () => {
  const outra = await criarUsuario(db, { nome: "Outra", email: "o@x.com", senha: "12345678", papeis: ["professora"] });
  const a = await criarTurma(db, { nome: "A", professoraId: prof.id, capacidade: 4 });
  const b = await criarTurma(db, { nome: "B", professoraId: outra.id, capacidade: 4 });
  const h = { diaSemana: 1, inicio: "07:00", fim: "08:00" };
  const r = await Promise.allSettled([adicionarHorario(db, a.id, h), adicionarHorario(db, b.id, h)]);
  expect(r.filter((x) => x.status === "fulfilled").length).toBe(1);
  const rej = r.find((x) => x.status === "rejected") as PromiseRejectedResult;
  expect(rej.reason.message).toBe(CHOQUE);
});
test("renomear turma de professora desativada funciona", async () => {
  const t = await criarTurma(db, { nome: "A", professoraId: prof.id, capacidade: 4 });
  await db.update(usuarios).set({ ativo: false }).where(eq(usuarios.id, prof.id));
  expect((await editarTurma(db, t.id, { nome: "A2", professoraId: prof.id, capacidade: 4 })).nome).toBe("A2");
});
test("desativar turma exige matrículas encerradas e sem encaixes futuros", async () => {
  const erro = "Encerre as matrículas e desfaça os encaixes antes";
  const t = await criarTurma(db, { nome: "A", professoraId: prof.id, capacidade: 4 });
  const c = await criarCliente(db, { nome: "Ana", telefone: "11999990000", aceitaWhatsapp: false, consentimento: true });
  const [m] = await db
    .insert(matriculas)
    .values({ clienteId: c.id, turmaId: t.id, inicio: "2999-01-01", formaPagamento: "mensalidade" })
    .returning();
  await expect(definirTurmaAtiva(db, t.id, false)).rejects.toThrow(erro); // começa no futuro: conta
  await db.update(matriculas).set({ inicio: "2020-01-01", fim: "2020-02-01" }).where(eq(matriculas.id, m.id));

  const outra = await criarTurma(db, { nome: "B", professoraId: prof.id, capacidade: 4 });
  const hOrig = await adicionarHorario(db, outra.id, { diaSemana: 1, inicio: "08:00", fim: "09:00" });
  const h = await adicionarHorario(db, t.id, { diaSemana: 2, inicio: "08:00", fim: "09:00" });
  const [orig, passada, futura] = await db
    .insert(aulas)
    .values([{ horarioId: hOrig.id, data: "2020-01-06" }, { horarioId: h.id, data: "2020-01-07" }, { horarioId: h.id, data: "2999-01-07" }])
    .returning();
  const [r] = await db
    .insert(reposicoes)
    .values({ clienteId: c.id, origemAulaId: orig.id, validaAte: "2999-02-01", aulaId: futura.id })
    .returning();
  await expect(definirTurmaAtiva(db, t.id, false)).rejects.toThrow(erro);
  await db.update(reposicoes).set({ aulaId: passada.id }).where(eq(reposicoes.id, r.id));
  await definirTurmaAtiva(db, t.id, false);
  expect((await buscarTurma(db, t.id))!.ativa).toBe(false);
});
test("matrícula que começa no futuro conta em matriculadas e no piso da capacidade", async () => {
  const t = await criarTurma(db, { nome: "A", professoraId: prof.id, capacidade: 4 });
  await matricular(t.id, 1);
  const c = await criarCliente(db, { nome: "Futura", telefone: "11999990000", aceitaWhatsapp: false, consentimento: true });
  await db.insert(matriculas).values({ clienteId: c.id, turmaId: t.id, inicio: "2999-01-01", formaPagamento: "mensalidade" });
  expect((await buscarTurma(db, t.id))!.matriculadas).toBe(2);
  await expect(editarTurma(db, t.id, { nome: "A", professoraId: prof.id, capacidade: 1 })).rejects.toThrow(
    "Capacidade menor que o número de alunas matriculadas",
  );
});
test("podeAcessarTurma", () => {
  expect(podeAcessarTurma({ id: "x", papeis: ["professora"] }, { professoraId: "x" })).toBe(true);
  expect(podeAcessarTurma({ id: "x", papeis: ["professora"] }, { professoraId: "y" })).toBe(false);
  expect(podeAcessarTurma({ id: "x", papeis: ["admin"] }, { professoraId: "y" })).toBe(true);
});

// Rute é fisio e professora; datas derivadas do "hoje" real
describe("horário de turma contra atendimento de fisio", () => {
  const segFutura = () => somarDias(segundaDaSemana(hojeISO()), 7);
  const segPassada = () => somarDias(segundaDaSemana(hojeISO()), -7);
  const MSG = "Professora tem atendimento de fisio nesse horário";
  let rute: { id: string };
  let cli: { id: string };

  beforeEach(async () => {
    rute = await criarUsuario(db, { nome: "Rute", email: "rute@x.com", senha: "12345678", crefito: "2-2", papeis: ["fisioterapeuta", "professora"] });
    cli = await criarCliente(db, { nome: "Paciente", telefone: "11999990001", aceitaWhatsapp: false, consentimento: true });
  });
  const atender = (data: string, status = "agendado") =>
    db.insert(atendimentos).values({ clienteId: cli.id, profissionalId: rute.id, data, inicio: "08:30", fim: "09:00", tipo: "sessao", status });

  test("horário de turma sobre atendimento futuro da professora é recusado", async () => {
    await atender(segFutura());
    const t = await criarTurma(db, { nome: "T", professoraId: rute.id, capacidade: 4 });
    await expect(adicionarHorario(db, t.id, { diaSemana: 1, inicio: "08:00", fim: "09:00" })).rejects.toThrow(MSG);
    await adicionarHorario(db, t.id, { diaSemana: 1, inicio: "09:00", fim: "10:00" }); // encostado pode
    await adicionarHorario(db, t.id, { diaSemana: 2, inicio: "08:00", fim: "09:00" }); // outro dia pode
  });
  test("atendimento passado ou cancelado não bloqueia", async () => {
    await atender(segPassada());
    await atender(segFutura(), "cancelado");
    const t = await criarTurma(db, { nome: "T", professoraId: rute.id, capacidade: 4 });
    await adicionarHorario(db, t.id, { diaSemana: 1, inicio: "08:00", fim: "09:00" });
  });
  test("reativar turma e trocar professora também checam a agenda de fisio", async () => {
    const t = await criarTurma(db, { nome: "T", professoraId: prof.id, capacidade: 4 });
    await adicionarHorario(db, t.id, { diaSemana: 1, inicio: "08:00", fim: "09:00" });
    await atender(segFutura());
    await expect(editarTurma(db, t.id, { nome: "T", professoraId: rute.id, capacidade: 4 })).rejects.toThrow(MSG);
    await definirTurmaAtiva(db, t.id, false);
    await editarTurma(db, t.id, { nome: "T", professoraId: rute.id, capacidade: 4 }); // inativa: sem checagem
    await expect(definirTurmaAtiva(db, t.id, true)).rejects.toThrow(MSG);
  });
});
