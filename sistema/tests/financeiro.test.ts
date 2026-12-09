import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { cobrancas, planosCliente } from "@/db/schema";
import { criarCliente } from "@/lib/clientes";
import { criarUsuario } from "@/lib/usuarios";
import { criarAtendimento, mudarStatusAtendimento } from "@/lib/atendimentos";
import { criarPacote } from "@/lib/pacotes";
import {
  cancelarCobranca,
  criarCobrancaManual,
  definirMultaEJuros,
  editarCobranca,
  estornarPagamento,
  inadimplentes,
  listarCobrancas,
  multaEJuros,
  registrarPagamento,
  resumoDoMes,
  saldoAtualizado,
} from "@/lib/cobrancas";
import {
  cancelarPlano,
  contratarPlano,
  criarPlano,
  editarPlano,
  gerarMensalidades,
  pausarPlano,
  planosDoCliente,
  proporcional,
  trocarPlano,
} from "@/lib/planos";
import { assinarNoAsaas, cobrarNoAsaas, processarWebhookAsaas, type Api } from "@/lib/asaas";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let ana: { id: string };
let bia: { id: string };
let plano2x: { id: string };
let plano3x: { id: string };

beforeEach(async () => {
  db = await criarDbTeste();
  ana = await criarCliente(db, { nome: "Ana", telefone: "34999990000", cpf: "52998224725", aceitaWhatsapp: true, consentimento: true });
  bia = await criarCliente(db, { nome: "Bia", telefone: "34999990001", aceitaWhatsapp: true, consentimento: true });
  plano2x = await criarPlano(db, { nome: "Pilates 2x", tipo: "mensalidade_pilates", valor: "300,00", vezesSemana: "2" });
  plano3x = await criarPlano(db, { nome: "Pilates 3x", tipo: "mensalidade_pilates", valor: "400,00", vezesSemana: "3" });
}, 60000);

const manual = (o: Record<string, unknown> = {}) =>
  criarCobrancaManual(db, { clienteId: ana.id, descricao: "Taxa", valor: "100,00", vencimento: "2026-12-10", centroCusto: "geral", ...o });

test("pagamento parcial, quitação de várias cobranças e estorno", async () => {
  const a = await manual({ vencimento: "2026-12-05" });
  const b = await manual({ vencimento: "2026-12-20", desconto: "10,00" });
  const p1 = await registrarPagamento(db, { clienteId: ana.id, valor: "40,00", data: "2026-12-06", forma: "pix", cobrancaIds: [b.id, a.id] });
  let l = await listarCobrancas(db, {}, "2026-12-09");
  expect(l.map((c) => [c.status, c.saldoCentavos])).toEqual([["parcial", 6000], ["em_aberto", 9000]]); // vence primeiro, recebe primeiro
  await expect(registrarPagamento(db, { clienteId: ana.id, valor: "200,00", data: "2026-12-06", forma: "pix", cobrancaIds: [a.id, b.id] })).rejects.toThrow("Valor maior que o devido");
  await registrarPagamento(db, { clienteId: ana.id, valor: "150,00", data: "2026-12-07", forma: "dinheiro", cobrancaIds: [a.id, b.id] });
  l = await listarCobrancas(db, {}, "2026-12-09");
  expect(l.map((c) => c.status)).toEqual(["pago", "pago"]);
  await estornarPagamento(db, p1.id, "Pix devolvido");
  l = await listarCobrancas(db, {}, "2026-12-09");
  expect(l.map((c) => [c.status, c.saldoCentavos])).toEqual([["parcial", 4000], ["pago", 0]]);
  await expect(estornarPagamento(db, p1.id, "de novo")).rejects.toThrow("Pagamento já estornado");
});

test("cobrança de outra cliente, edição e cancelamento", async () => {
  const a = await manual();
  await expect(registrarPagamento(db, { clienteId: bia.id, valor: "10,00", data: "2026-12-06", forma: "pix", cobrancaIds: [a.id] })).rejects.toThrow("Cobrança de outro cliente");
  await editarCobranca(db, a.id, { descricao: "Taxa nova", valor: "120,00", vencimento: "2026-12-15" });
  await expect(editarCobranca(db, a.id, { descricao: "x", valor: "10,00", desconto: "10,00", vencimento: "2026-12-15" })).rejects.toThrow("Desconto maior que o valor");
  await registrarPagamento(db, { clienteId: ana.id, valor: "10,00", data: "2026-12-06", forma: "pix", cobrancaIds: [a.id] });
  await expect(editarCobranca(db, a.id, { descricao: "x", valor: "10,00", vencimento: "2026-12-15" })).rejects.toThrow("Só dá para editar cobrança em aberto");
  await expect(cancelarCobranca(db, a.id, "x")).rejects.toThrow("Cobrança com pagamento: estorne o pagamento antes");
  const b = await manual();
  await expect(cancelarCobranca(db, b.id, "")).rejects.toThrow("Informe o motivo");
  await cancelarCobranca(db, b.id, "Lançada errado");
  expect((await listarCobrancas(db, { status: "cancelada" }))[0]).toMatchObject({ id: b.id, motivoCancelamento: "Lançada errado", saldoCentavos: 0 });
});

test("inadimplentes, resumo do mês e multa/juros (desligados por padrão)", async () => {
  await manual({ vencimento: "2026-11-30" });
  await manual({ vencimento: "2026-12-05", valor: "50,00" });
  await manual({ vencimento: "2026-12-20" });
  await registrarPagamento(db, { clienteId: ana.id, valor: "30,00", data: "2026-12-01", forma: "pix", cobrancaIds: [(await listarCobrancas(db))[0].id] });
  const i = await inadimplentes(db, "2026-12-09");
  expect(i).toEqual([{ clienteId: ana.id, clienteNome: "Ana", cobrancas: 2, totalCentavos: 12000, diasAtraso: 9 }]);
  expect(await resumoDoMes(db, "2026-12", "2026-12-09")).toEqual({ recebidoCentavos: 3000, aReceberCentavos: 15000, emAtrasoCentavos: 12000 });
  const [atrasada] = await listarCobrancas(db, { status: "atrasada" }, "2026-12-09");
  expect(saldoAtualizado(atrasada, await multaEJuros(db))).toBe(7000);
  await definirMultaEJuros(db, { multa: "2", juros: "1" });
  expect(saldoAtualizado(atrasada, await multaEJuros(db))).toBe(7000 + 140 + 21); // 2% + 1% ao mês por 9 dias
  await expect(definirMultaEJuros(db, { multa: "5", juros: "1" })).rejects.toThrow("Percentual inválido");
});

test("contratar plano: proporcional do 1º mês, motivo do desconto e um plano por aluna", async () => {
  expect(proporcional(30000, "2026-12-17")).toBe(14516); // 15 de 31 dias
  await expect(contratarPlano(db, { clienteId: ana.id, planoId: plano2x.id, inicio: "2026-12-17", valor: "250,00", diaVencimento: "10", formaPilates: "mensalidade" }))
    .rejects.toThrow("Informe o motivo do valor diferente do catálogo");
  const pc = await contratarPlano(db, {
    clienteId: ana.id, planoId: plano2x.id, inicio: "2026-12-17", valor: "300,00", diaVencimento: "10", formaPilates: "mensalidade",
    primeiraValor: "145,16", primeiraVencimento: "2026-12-17",
  });
  const [c] = await listarCobrancas(db, { clienteId: ana.id });
  expect(c).toMatchObject({ valorCentavos: 14516, competencia: "2026-12-01", vencimento: "2026-12-17", planoClienteId: pc.id });
  expect(c.descricao).toContain("proporcional");
  await expect(contratarPlano(db, { clienteId: ana.id, planoId: plano3x.id, inicio: "2026-12-20", valor: "400,00", diaVencimento: "10", formaPilates: "mensalidade" }))
    .rejects.toThrow("A cliente já tem plano de Pilates ativo");
  // Mudar o catálogo não muda o contratado.
  await editarPlano(db, plano2x.id, { nome: "Pilates 2x", tipo: "mensalidade_pilates", valor: "350,00", vezesSemana: "2" });
  expect((await planosDoCliente(db, ana.id))[0].valorCentavos).toBe(30000);
});

test("cron gera mensalidade 7 dias antes, uma vez só, respeitando pausa, limite e Gympass", async () => {
  const pc = await contratarPlano(db, { clienteId: ana.id, planoId: plano2x.id, inicio: "2026-11-01", valor: "300,00", diaVencimento: "10", formaPilates: "mensalidade", maxCobrancas: "3" });
  await contratarPlano(db, { clienteId: bia.id, planoId: plano2x.id, inicio: "2026-11-01", valor: "300,00", diaVencimento: "10", formaPilates: "gympass" });
  expect(await gerarMensalidades(db, "2026-11-02")).toBe(0); // 10/11 ainda está a mais de 7 dias
  expect(await gerarMensalidades(db, "2026-11-03")).toBe(1);
  expect(await gerarMensalidades(db, "2026-11-03")).toBe(0); // idempotente
  await pausarPlano(db, pc.id, { inicio: "2026-12-01", fim: "2026-12-31", motivo: "Férias" });
  expect(await gerarMensalidades(db, "2026-12-05")).toBe(0);
  expect(await gerarMensalidades(db, "2027-01-05")).toBe(1); // janeiro
  expect(await gerarMensalidades(db, "2027-02-05")).toBe(1); // fevereiro: 3ª e última
  expect(await gerarMensalidades(db, "2027-03-05")).toBe(0);
  const l = await listarCobrancas(db, {});
  expect(l.map((c) => [c.clienteNome, c.vencimento, c.valorCentavos])).toEqual([
    ["Ana", "2026-11-10", 30000], ["Ana", "2027-01-10", 30000], ["Ana", "2027-02-10", 30000],
  ]);
});

test("troca de plano não cobra duas vezes no mês e cancelamento para a geração", async () => {
  const pc = await contratarPlano(db, { clienteId: ana.id, planoId: plano2x.id, inicio: "2026-11-01", valor: "300,00", diaVencimento: "5", formaPilates: "mensalidade" });
  expect(await gerarMensalidades(db, "2026-12-01")).toBe(2); // nov e dez
  const novo = await trocarPlano(db, pc.id, { data: "2026-12-15", planoId: plano3x.id, valor: "400,00", diaVencimento: "5", formaPilates: "mensalidade" });
  const ps = await planosDoCliente(db, ana.id);
  expect(ps.map((p) => [p.planoNome, p.status, p.fim])).toEqual([["Pilates 3x", "ativo", null], ["Pilates 2x", "encerrado", "2026-12-14"]]);
  expect(await gerarMensalidades(db, "2027-01-01")).toBe(1);
  expect((await listarCobrancas(db, {})).at(-1)).toMatchObject({ valorCentavos: 40000, vencimento: "2027-01-05" });
  await cancelarPlano(db, novo.id, { data: "2027-01-20", motivo: "Mudou de cidade" });
  expect(await gerarMensalidades(db, "2027-02-01")).toBe(0);
});

test("atendimento avulso realizado gera cobrança pelo preço do catálogo; com pacote, não", async () => {
  const fisio = await criarUsuario(db, { nome: "Fabi", email: "f@x.com", senha: "12345678", crefito: "1-F", papeis: ["fisioterapeuta"] });
  const a = await criarAtendimento(db, { clienteId: ana.id, profissionalId: fisio.id, data: "2026-12-07", inicio: "10:00", duracaoMin: 60, tipo: "consulta" });
  await mudarStatusAtendimento(db, a.id, "realizado", "2026-12-09");
  expect(await listarCobrancas(db, {})).toHaveLength(0); // sem preço no catálogo
  await mudarStatusAtendimento(db, a.id, "agendado", "2026-12-09");
  await criarPlano(db, { nome: "Consulta", tipo: "avulso", valor: "180,00", servico: "consulta" });
  await mudarStatusAtendimento(db, a.id, "realizado", "2026-12-09");
  let [c] = await listarCobrancas(db, {});
  expect(c).toMatchObject({ origem: "atendimento", valorCentavos: 18000, vencimento: "2026-12-07", centroCusto: "fisio" });
  await mudarStatusAtendimento(db, a.id, "faltou", "2026-12-09");
  [c] = await listarCobrancas(db, {});
  expect(c.status).toBe("cancelada");

  await criarPlano(db, { nome: "Sessão", tipo: "avulso", valor: "120,00", servico: "sessao" });
  await criarPacote(db, { clienteId: bia.id, sessoes: 10, valor: "1.000,00", inicio: "2026-12-01" }, { parcelas: "3", primeiroVencimento: "2026-12-10" });
  const s = await criarAtendimento(db, { clienteId: bia.id, profissionalId: fisio.id, data: "2026-12-07", inicio: "12:00", duracaoMin: 60, tipo: "sessao" });
  await mudarStatusAtendimento(db, s.id, "realizado", "2026-12-09");
  const daBia = await listarCobrancas(db, { clienteId: bia.id });
  expect(daBia.map((x) => [x.origem, x.valorCentavos, x.vencimento])).toEqual([
    ["pacote", 33334, "2026-12-10"], ["pacote", 33333, "2027-01-10"], ["pacote", 33333, "2027-02-10"],
  ]);
});

function apiFalsa() {
  const chamadas: [string, string, unknown][] = [];
  let n = 0;
  const api: Api = async (metodo, caminho, corpo) => {
    chamadas.push([metodo, caminho, corpo]);
    n += 1;
    if (caminho === "/customers") return { id: "cus_1" };
    if (caminho === "/payments") return { id: `pay_${n}`, invoiceUrl: `https://asaas.test/i/${n}` };
    if (caminho === "/subscriptions") return { id: "sub_1" };
    return {};
  };
  return { api, chamadas };
}

test("Asaas: cobrança avulsa pede CPF, cria cliente uma vez e guarda o link", async () => {
  const { api, chamadas } = apiFalsa();
  const semCpf = await criarCobrancaManual(db, { clienteId: bia.id, descricao: "Taxa", valor: "50,00", vencimento: "2026-12-20", centroCusto: "geral" });
  await expect(cobrarNoAsaas(db, semCpf.id, "PIX", api, "2026-12-09")).rejects.toThrow("Cadastre o CPF do cliente para cobrar pelo Asaas");
  const a = await manual({ vencimento: "2026-12-01" });
  const link = await cobrarNoAsaas(db, a.id, "PIX", api, "2026-12-09");
  expect(link).toMatch(/^https:\/\/asaas\.test/);
  expect(chamadas[1]).toEqual(["POST", "/payments", expect.objectContaining({ customer: "cus_1", value: 100, dueDate: "2026-12-09", externalReference: a.id })]);
  await expect(cobrarNoAsaas(db, a.id, "PIX", api, "2026-12-09")).rejects.toThrow("Cobrança já está no Asaas");
  const b = await manual();
  await cobrarNoAsaas(db, b.id, "BOLETO", api, "2026-12-09");
  expect(chamadas.filter((c) => c[1] === "/customers")).toHaveLength(1);
});

test("Asaas: assinatura gera mensalidades pelo webhook, baixa uma vez e estorna no chargeback", async () => {
  const { api, chamadas } = apiFalsa();
  const pc = await contratarPlano(db, { clienteId: ana.id, planoId: plano2x.id, inicio: "2026-12-01", valor: "300,00", diaVencimento: "10", formaPilates: "mensalidade" });
  expect(await gerarMensalidades(db, "2026-12-03")).toBe(1); // dezembro gerado aqui
  await assinarNoAsaas(db, pc.id, "CREDIT_CARD", api, "2026-12-09");
  expect(chamadas.at(-1)).toEqual(["POST", "/subscriptions", expect.objectContaining({ nextDueDate: "2027-01-10", cycle: "MONTHLY", value: 300, billingType: "CREDIT_CARD" })]);
  expect(await gerarMensalidades(db, "2027-01-05")).toBe(0); // agora quem gera é o Asaas

  const pay = { id: "pay_jan", customer: "cus_1", subscription: "sub_1", value: 300, dueDate: "2027-01-10", billingType: "CREDIT_CARD", invoiceUrl: "https://asaas.test/jan" };
  // Fora de ordem: CONFIRMED antes de CREATED.
  expect(await processarWebhookAsaas(db, { id: "evt_2", event: "PAYMENT_CONFIRMED", payment: { ...pay, confirmedDate: "2027-01-08" } }, "2027-01-08")).toBe("ok");
  expect(await processarWebhookAsaas(db, { id: "evt_1", event: "PAYMENT_CREATED", payment: pay }, "2027-01-08")).toBe("ok");
  expect(await processarWebhookAsaas(db, { id: "evt_2", event: "PAYMENT_CONFIRMED", payment: pay }, "2027-01-08")).toBe("repetido");
  expect(await processarWebhookAsaas(db, { id: "evt_3", event: "PAYMENT_RECEIVED", payment: { ...pay, paymentDate: "2027-02-08" } }, "2027-02-08")).toBe("ok");
  let jan = (await listarCobrancas(db, { clienteId: ana.id }, "2027-02-08")).find((c) => c.competencia === "2027-01-01")!;
  expect(jan).toMatchObject({ status: "pago", pagoCentavos: 30000, asaasPagamentoId: "pay_jan" });
  expect(await processarWebhookAsaas(db, { id: "evt_4", event: "PAYMENT_CHARGEBACK_REQUESTED", payment: pay }, "2027-02-08")).toBe("ok");
  jan = (await listarCobrancas(db, { clienteId: ana.id }, "2027-02-08")).find((c) => c.competencia === "2027-01-01")!;
  expect(jan.status).toBe("em_aberto");
  expect(await processarWebhookAsaas(db, { nada: 1 })).toBe("ignorado");
  const [linha] = await db.select().from(planosCliente).where(eq(planosCliente.id, pc.id));
  expect(linha.asaasTipo).toBe("CREDIT_CARD");
  expect((await db.select().from(cobrancas)).length).toBe(2);
});
