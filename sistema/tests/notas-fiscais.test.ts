import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { type Api, processarWebhookAsaas } from "@/lib/asaas";
import { criarCliente } from "@/lib/clientes";
import { criarCobrancaManual, estornarPagamento, registrarPagamento } from "@/lib/cobrancas";
import { cancelarNota, configNota, definirConfigNota, emitirNota, emitirNotasPendentes, listarNotas } from "@/lib/notas-fiscais";
import { criarDbTeste } from "./helpers/db";

const HOJE = "2027-03-10";

let db: Db;
let chamadas: { metodo: string; caminho: string; corpo: Record<string, unknown> }[];
let api: Api;
let recusar: string | null;
let ana: { id: string };

beforeEach(async () => {
  db = await criarDbTeste();
  chamadas = [];
  recusar = null;
  api = async (metodo, caminho, corpo) => {
    chamadas.push({ metodo, caminho, corpo: (corpo ?? {}) as Record<string, unknown> });
    if (caminho === "/customers") return { id: "cus_1" };
    if (caminho === "/invoices") {
      if (recusar) {
        const { ErroAsaas } = await import("@/lib/asaas");
        throw new ErroAsaas(recusar);
      }
      return { id: `inv_${chamadas.length}` };
    }
    return {};
  };
  ana = await criarCliente(db, { nome: "Ana Souza", cpf: "529.982.247-25", telefone: "(34) 99999-0000", aceitaWhatsapp: false, consentimento: true });
}, 60000);

const ligar = (o: Record<string, unknown> = {}) =>
  definirConfigNota(db, { ligada: true, servicoId: "", servicoCodigo: "04.08", servicoNome: "Fisioterapia", descricao: "Serviços de fisioterapia", issPct: "2", retemIss: false, ...o }, HOJE);

async function pagar(valor = "150,00", data = HOJE, asaasPagamentoId?: string) {
  const c = await criarCobrancaManual(db, { clienteId: ana.id, descricao: "Sessão avulsa", valor, vencimento: data, centroCusto: "fisio" });
  return registrarPagamento(db, { clienteId: ana.id, valor, data, forma: "pix", cobrancaIds: [c.id] }, { hoje: HOJE, asaasPagamentoId });
}

test("ligar exige serviço e grava a data de início", async () => {
  await expect(ligar({ servicoCodigo: "" })).rejects.toThrow("Para ligar, informe o serviço municipal (código ou ID) e o nome");
  await ligar();
  expect(await configNota(db)).toMatchObject({ ligada: true, desde: HOJE, issPct: 2, servicoCodigo: "04.08" });
});

test("emite nota avulsa para pagamento fora do Asaas e liga à cobrança do Asaas quando houver", async () => {
  await ligar();
  const p1 = await pagar();
  const p2 = await pagar("200,00", HOJE, "pay_9");
  expect(await emitirNotasPendentes(db, api, HOJE)).toBe(2);
  const notas = chamadas.filter((c) => c.caminho === "/invoices").map((c) => c.corpo);
  expect(notas[0]).toMatchObject({ customer: "cus_1", value: 150, municipalServiceCode: "04.08", municipalServiceName: "Fisioterapia", effectiveDate: HOJE, taxes: { iss: 2, retainIss: false } });
  expect(String(notas[0].serviceDescription)).toContain("Sessão avulsa");
  expect(notas[1]).toMatchObject({ payment: "pay_9", value: 200 });
  expect(notas[1].customer).toBeUndefined();
  expect((await listarNotas(db)).map((n) => [n.pagamentoId, n.status])).toEqual(expect.arrayContaining([[p1.id, "agendada"], [p2.id, "agendada"]]));
  // Não emite duas vezes.
  expect(await emitirNotasPendentes(db, api, HOJE)).toBe(0);
});

test("pagamento anterior à data em que ligou não vira nota sozinho", async () => {
  await pagar("100,00", "2027-03-01");
  await ligar();
  expect(await emitirNotasPendentes(db, api, HOJE)).toBe(0);
});

test("desligada não emite", async () => {
  await ligar();
  await definirConfigNota(db, { ligada: false, servicoId: "", servicoCodigo: "04.08", servicoNome: "Fisioterapia", descricao: "x x x", issPct: "2", retemIss: false });
  await pagar();
  expect(await emitirNotasPendentes(db, api, HOJE)).toBe(0);
});

test("erro do Asaas fica gravado e dá para tentar de novo", async () => {
  await ligar();
  const p = await pagar();
  recusar = "Inscrição municipal não informada";
  expect(await emitirNota(db, api, p.id, HOJE)).toBe("erro");
  expect((await listarNotas(db))[0]).toMatchObject({ status: "erro", erro: "Asaas: Inscrição municipal não informada" });
  expect(await emitirNotasPendentes(db, api, HOJE)).toBe(0); // erro não é refeito sozinho
  recusar = null;
  expect(await emitirNota(db, api, p.id, HOJE)).toBe("agendada");
  await expect(emitirNota(db, api, p.id, HOJE)).rejects.toThrow("Este pagamento já tem nota");
});

test("webhook marca autorizada com número e PDF, e cancelamento pede ao Asaas", async () => {
  await ligar();
  await pagar();
  await emitirNotasPendentes(db, api, HOJE);
  const [n] = await listarNotas(db);
  const r = await processarWebhookAsaas(db, {
    id: "evt_1",
    event: "INVOICE_AUTHORIZED",
    invoice: { id: n.asaasNotaId, status: "AUTHORIZED", number: 123, pdfUrl: "https://x/nota.pdf", externalReference: n.id, valorDesconhecido: 1 },
  });
  expect(r).toBe("ok");
  expect((await listarNotas(db))[0]).toMatchObject({ status: "autorizada", numero: "123", pdfUrl: "https://x/nota.pdf" });
  await cancelarNota(db, api, n.id);
  expect(chamadas.at(-1)).toMatchObject({ metodo: "POST", caminho: `/invoices/${n.asaasNotaId}/cancel` });
  expect((await listarNotas(db))[0].status).toBe("cancelando");
  await processarWebhookAsaas(db, { id: "evt_2", event: "INVOICE_CANCELED", invoice: { id: n.asaasNotaId } });
  expect((await listarNotas(db))[0].status).toBe("cancelada");
});

test("pagamento estornado antes de emitir não vira nota", async () => {
  await ligar();
  const p = await pagar();
  await estornarPagamento(db, p.id, "Engano");
  expect(await emitirNotasPendentes(db, api, HOJE)).toBe(0);
  await expect(emitirNota(db, api, p.id, HOJE)).rejects.toThrow("Pagamento estornado");
});

test("cliente sem CPF: nota com erro explicando", async () => {
  await ligar();
  const bia = await criarCliente(db, { nome: "Bia", telefone: "(34) 99999-0001", aceitaWhatsapp: false, consentimento: true });
  const c = await criarCobrancaManual(db, { clienteId: bia.id, descricao: "Sessão", valor: "50,00", vencimento: HOJE, centroCusto: "fisio" });
  const p = await registrarPagamento(db, { clienteId: bia.id, valor: "50,00", data: HOJE, forma: "dinheiro", cobrancaIds: [c.id] }, { hoje: HOJE });
  expect(await emitirNota(db, api, p.id, HOJE)).toBe("erro");
  expect((await listarNotas(db))[0].erro).toBe("Cadastre o CPF do cliente");
});
