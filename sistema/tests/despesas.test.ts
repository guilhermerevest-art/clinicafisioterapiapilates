import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { criarCliente } from "@/lib/clientes";
import { criarUsuario } from "@/lib/usuarios";
import { criarAtendimento, mudarStatusAtendimento } from "@/lib/atendimentos";
import { adicionarHorario, criarTurma } from "@/lib/turmas";
import { matricular } from "@/lib/matriculas";
import { marcarPresenca } from "@/lib/aulas";
import { criarCobrancaManual, registrarPagamento } from "@/lib/cobrancas";
import { contratarPlano, criarPlano } from "@/lib/planos";
import {
  cancelarDespesa,
  criarCategoria,
  criarDespesa,
  criarRecorrente,
  desfazerPagamentoDespesa,
  gerarContasFixas,
  listarCategorias,
  listarDespesas,
  pagarDespesa,
} from "@/lib/despesas";
import { comissoesDoMes, definirRegraComissao, painelDoMes, pagarComissao, paraCsv } from "@/lib/relatorios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let aluguel: string;
let equipamentos: string;

beforeEach(async () => {
  db = await criarDbTeste();
  const cats = await listarCategorias(db);
  aluguel = cats.find((c) => c.nome === "Aluguel")!.id;
  equipamentos = cats.find((c) => c.nome === "Equipamentos")!.id;
}, 60000);

test("categorias padrão e editáveis", async () => {
  expect((await listarCategorias(db)).map((c) => c.nome)).toEqual(["Aluguel", "Comissão", "Equipamentos", "Impostos", "Marketing", "Materiais", "Outros"]);
  await criarCategoria(db, "Limpeza");
  await expect(criarCategoria(db, "Limpeza")).rejects.toThrow("Categoria já existe");
});

test("despesa parcelada, paga, desfeita e cancelada", async () => {
  const ps = await criarDespesa(db, { descricao: "Reformer", categoriaId: equipamentos, centroCusto: "pilates", valor: "1.000,00", vencimento: "2026-12-31", parcelas: "3" });
  expect(ps.map((p) => [p.descricao, p.valorCentavos, p.vencimento])).toEqual([
    ["Reformer (1/3)", 33334, "2026-12-31"],
    ["Reformer (2/3)", 33333, "2027-01-28"],
    ["Reformer (3/3)", 33333, "2027-02-28"],
  ]);
  await pagarDespesa(db, ps[0].id, { pagoEm: "2026-12-09", forma: "pix" }, "2026-12-09");
  await expect(pagarDespesa(db, ps[0].id, { pagoEm: "2026-12-09", forma: "pix" }, "2026-12-09")).rejects.toThrow("Despesa já paga");
  await expect(cancelarDespesa(db, ps[0].id, "x")).rejects.toThrow("Despesa paga: desfaça o pagamento antes");
  await desfazerPagamentoDespesa(db, ps[0].id);
  await cancelarDespesa(db, ps[0].id, "Lançada em dobro");
  const l = await listarDespesas(db, {}, "2027-01-30");
  expect(l.map((x) => x.situacao)).toEqual(["cancelada", "atrasada", "a_pagar"]);
  await expect(criarDespesa(db, { descricao: "x", categoriaId: aluguel, centroCusto: "geral", valor: "10,00", vencimento: "2026-12-01", parcelas: "2", pagaHoje: true, forma: "pix" }))
    .rejects.toThrow("Parcelada não pode ser lançada já paga");
});

test("conta fixa gera a despesa do mês até 30 dias antes, uma vez só", async () => {
  await criarRecorrente(db, { descricao: "Aluguel sala", categoriaId: aluguel, centroCusto: "geral", valor: "2.000,00", dia: "5", inicio: "2026-12-01" }, "2026-12-01");
  expect(await gerarContasFixas(db, "2026-12-01")).toBe(0); // já gerou dezembro ao criar
  expect(await gerarContasFixas(db, "2026-12-06")).toBe(1); // janeiro (05/01 está a 30 dias)
  expect(await gerarContasFixas(db, "2026-12-06")).toBe(0);
  expect((await listarDespesas(db)).map((d) => d.vencimento)).toEqual(["2026-12-05", "2027-01-05"]);
});

test("comissão por aula dada e por atendimento, paga uma vez e no painel do mês", async () => {
  const rute = await criarUsuario(db, { nome: "Rute", email: "r@x.com", senha: "12345678", crefito: "1-F", papeis: ["admin", "fisioterapeuta", "professora"] });
  const paula = await criarUsuario(db, { nome: "Paula", email: "p@x.com", senha: "12345678", papeis: ["professora"] });
  const ana = await criarCliente(db, { nome: "Ana", telefone: "34999990000", aceitaWhatsapp: true, consentimento: true });
  const bia = await criarCliente(db, { nome: "Bia", telefone: "34999990001", aceitaWhatsapp: true, consentimento: true });
  const t = await criarTurma(db, { nome: "T1", professoraId: paula.id, capacidade: 4 });
  const h = await adicionarHorario(db, t.id, { diaSemana: 1, inicio: "07:00", fim: "08:00" });
  await matricular(db, { clienteId: ana.id, turmaId: t.id, inicio: "2026-11-01", formaPagamento: "mensalidade" });
  await matricular(db, { clienteId: bia.id, turmaId: t.id, inicio: "2026-11-01", formaPagamento: "gympass" });
  for (const data of ["2026-11-02", "2026-11-09"]) await marcarPresenca(db, { horarioId: h.id, data, clienteId: ana.id, status: "presente", registradoPor: paula.id });
  await marcarPresenca(db, { horarioId: h.id, data: "2026-11-16", clienteId: ana.id, status: "falta", registradoPor: paula.id }); // sem presente: não conta
  await criarPlano(db, { nome: "Consulta", tipo: "avulso", valor: "200,00", servico: "consulta" });
  const a = await criarAtendimento(db, { clienteId: ana.id, profissionalId: rute.id, data: "2026-11-10", inicio: "10:00", duracaoMin: 60, tipo: "consulta" });
  await mudarStatusAtendimento(db, a.id, "realizado", "2026-12-09");

  await definirRegraComissao(db, { profissionalId: paula.id, base: "aula", tipo: "fixo", valor: "40,00" });
  await expect(definirRegraComissao(db, { profissionalId: paula.id, base: "aula", tipo: "percentual", valor: "10" })).rejects.toThrow("Comissão por aula é valor fixo");
  await definirRegraComissao(db, { profissionalId: rute.id, base: "atendimento", tipo: "percentual", valor: "30" });
  const c = await comissoesDoMes(db, "2026-11");
  expect(c.map((x) => [x.profissionalNome, x.aulas, x.atendimentos, x.valorCentavos])).toEqual([["Paula", 2, 0, 8000], ["Rute", 0, 1, 6000]]);

  await pagarComissao(db, { profissionalId: paula.id, mes: "2026-11", valor: "80,00", pagoEm: "2026-12-05", forma: "pix" }, "2026-12-09");
  await expect(pagarComissao(db, { profissionalId: paula.id, mes: "2026-11", valor: "80,00", pagoEm: "2026-12-05", forma: "pix" }, "2026-12-09")).rejects.toThrow("Comissão do mês já paga");
  expect((await comissoesDoMes(db, "2026-11"))[0].paga).toMatchObject({ valorCentavos: 8000, pagoEm: "2026-12-05" });

  // Painel de dezembro: recebido, despesas pagas, comissão e alunas por forma.
  const plano = await criarPlano(db, { nome: "P2", tipo: "mensalidade_pilates", valor: "300,00", vezesSemana: "2" });
  await contratarPlano(db, { clienteId: ana.id, planoId: plano.id, inicio: "2026-12-01", valor: "300,00", diaVencimento: "5", formaPilates: "mensalidade" });
  const cob = await criarCobrancaManual(db, { clienteId: ana.id, descricao: "Mensal", valor: "300,00", vencimento: "2026-12-05", centroCusto: "pilates" });
  await registrarPagamento(db, { clienteId: ana.id, valor: "200,00", data: "2026-12-06", forma: "pix", cobrancaIds: [cob.id] }, { hoje: "2026-12-09" });
  const d = await criarDespesa(db, { descricao: "Aluguel", categoriaId: aluguel, centroCusto: "geral", valor: "50,00", vencimento: "2026-12-05", pagaHoje: true, forma: "pix" }, "2026-12-07");
  expect(d).toHaveLength(1);
  const p = await painelDoMes(db, "2026-12", "2026-12-09");
  expect(p.recebidoTotal).toBe(20000);
  expect(p.recebidoPorForma.pix).toBe(20000);
  expect(p.recebidoPorCentro).toEqual({ pilates: 20000, fisio: 0, geral: 0 });
  expect(p.despesasPorCategoria).toEqual([{ nome: "Comissão", valorCentavos: 8000 }, { nome: "Aluguel", valorCentavos: 5000 }]);
  expect(p.comissoes).toBe(8000);
  expect(p.resultado).toBe(20000 - 13000);
  expect(p.alunasPorForma).toEqual({ mensalidade: 1, gympass: 1, totalpass: 0 });
});

test("CSV com ponto e vírgula, aspas e proteção contra fórmula", () => {
  expect(paraCsv(["a", "b"], [["=SOMA(1)", 'diz "oi"']])).toBe('﻿"a";"b"\r\n"\'=SOMA(1)";"diz ""oi"""\r\n');
});
