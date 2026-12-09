import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { clientes, cobrancas, consentimentos, exportacoes, mensagensWhatsapp } from "@/db/schema";
import { revogarBiometria, salvarBiometria } from "@/lib/checkin";
import { buscarCliente, criarCliente, definirClienteAtivo, editarCliente, TERMO_VERSAO } from "@/lib/clientes";
import { criarAtendimento } from "@/lib/atendimentos";
import {
  anonimizarCliente,
  clientesComTermoAntigo,
  dadosDoCliente,
  historicoConsentimentos,
  motivosParaGuardar,
  registrarExportacaoCliente,
  renovarTermo,
  resumoLgpd,
} from "@/lib/lgpd";
import { criarUsuario } from "@/lib/usuarios";
import { eq } from "drizzle-orm";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let adm: { id: string };

beforeEach(async () => {
  db = await criarDbTeste();
  adm = await criarUsuario(db, { nome: "Adm", email: "a@x.com", senha: "12345678", crefito: "1-F", papeis: ["admin"] });
}, 60000);

const novo = (nome = "Ana Souza", extra: Record<string, unknown> = {}) =>
  criarCliente(db, { nome, telefone: "34999990000", email: "ana@x.com", observacoes: "Prefere manhã", aceitaWhatsapp: true, consentimento: true, ...extra });
const erro = (p: Promise<unknown>) => p.then(() => "ok", (e: Error) => e.message);
const descritor = Array.from({ length: 128 }, (_, i) => i / 1000);

test("histórico de consentimento: termo, WhatsApp e biometria", async () => {
  const c = await novo();
  await editarCliente(db, c.id, { nome: "Ana Souza", telefone: "34999990000", aceitaWhatsapp: false });
  await salvarBiometria(db, c.id, descritor);
  await revogarBiometria(db, c.id);
  await revogarBiometria(db, c.id); // segunda vez não registra de novo
  const h = await historicoConsentimentos(db, c.id);
  expect(h.map((x) => `${x.tipo}:${x.acao}`).sort()).toEqual(
    ["biometria:aceite", "biometria:revogacao", "termo:aceite", "whatsapp:aceite", "whatsapp:revogacao"].sort(),
  );
  expect(h.find((x) => x.tipo === "termo")!.versao).toBe(TERMO_VERSAO);
});

test("termo antigo aparece na lista e some ao renovar", async () => {
  const c = await novo();
  await db.update(clientes).set({ consentimentoVersao: "2025-01" }).where(eq(clientes.id, c.id));
  expect((await clientesComTermoAntigo(db)).map((x) => x.nome)).toEqual(["Ana Souza"]);
  expect((await resumoLgpd(db)).termoAntigo).toBe(1);
  await renovarTermo(db, c.id, adm.id);
  expect(await clientesComTermoAntigo(db)).toEqual([]);
  const h = await historicoConsentimentos(db, c.id);
  expect(h[0]).toMatchObject({ tipo: "termo", acao: "aceite", versao: TERMO_VERSAO, registradoPorNome: "Adm" });
});

test("cópia dos dados: tem cadastro e mensagens; saúde só com permissão; sem foto nem descritor", async () => {
  const c = await novo();
  await salvarBiometria(db, c.id, descritor);
  await db.insert(mensagensWhatsapp).values({ clienteId: c.id, tipo: "falta", telefone: "x", texto: "Olá, Ana", status: "enviada" });
  const d = (await dadosDoCliente(db, c.id, { comSaude: false }))!;
  expect(d.cadastro).toMatchObject({ nome: "Ana Souza", email: "ana@x.com", temBiometria: true, temFoto: false });
  expect(d.cadastro).not.toHaveProperty("biometriaDescritor");
  expect(d.cadastro).not.toHaveProperty("foto");
  expect(d.comunicacao.mensagensWhatsapp).toHaveLength(1);
  expect(typeof d.saude).toBe("string");
  const s = (await dadosDoCliente(db, c.id, { comSaude: true }))!;
  expect(s.saude).toMatchObject({ prontuario: [], evolucaoPilates: [] });
  await registrarExportacaoCliente(db, adm.id, c.id, "2026-12-09");
  expect(await db.select().from(exportacoes)).toMatchObject([{ tipo: "dados_cliente", clienteId: c.id }]);
  expect(await dadosDoCliente(db, "nao-e-uuid", { comSaude: true })).toBeNull();
});

test("anonimizar: só inativo; sem registro obrigatório o nome também sai; cadastro trava", async () => {
  const c = await novo();
  await db.insert(mensagensWhatsapp).values({ clienteId: c.id, tipo: "falta", telefone: "x", texto: "Olá, Ana" });
  expect(await erro(anonimizarCliente(db, c.id, adm.id))).toBe("Inative o cliente antes");
  await definirClienteAtivo(db, c.id, false);
  expect(await anonimizarCliente(db, c.id, adm.id)).toEqual({ guardouIdentificacao: false });
  const x = (await buscarCliente(db, c.id))!;
  expect(x.nome).toMatch(/^Cliente anonimizado /);
  expect([x.telefone, x.email, x.observacoes, x.cpf, x.aceitaWhatsapp]).toEqual(["", null, null, null, false]);
  expect(x.anonimizadoEm).not.toBeNull();
  expect(await db.select().from(mensagensWhatsapp)).toEqual([]);
  expect(await erro(anonimizarCliente(db, c.id, adm.id))).toBe("Cliente já anonimizado");
  expect(await erro(definirClienteAtivo(db, c.id, true))).toBe("Cliente anonimizado: cadastro travado");
  expect(await erro(editarCliente(db, c.id, { nome: "Ana", telefone: "34999990000", aceitaWhatsapp: true }))).toBe("Cliente anonimizado: cadastro travado");
  expect((await db.select().from(consentimentos).where(eq(consentimentos.acao, "revogacao"))).map((r) => r.tipo)).toContain("termo");
});

test("anonimizar com financeiro: guarda nome e CPF; atendimento futuro impede", async () => {
  const c = await novo("Bia Lima", { cpf: "529.982.247-25" });
  await db.insert(cobrancas).values({ clienteId: c.id, descricao: "Mensalidade", origem: "manual", valorCentavos: 10000, vencimento: "2026-11-10" });
  expect(await motivosParaGuardar(db, c.id)).toEqual(["registros financeiros"]);
  const fisio = await criarUsuario(db, { nome: "Rute", email: "r@x.com", senha: "12345678", crefito: "2-F", papeis: ["fisioterapeuta"] });
  await criarAtendimento(db, { clienteId: c.id, profissionalId: fisio.id, data: "2099-01-05", inicio: "10:00", duracaoMin: 60, tipo: "sessao" });
  await definirClienteAtivo(db, c.id, false);
  expect(await erro(anonimizarCliente(db, c.id, adm.id))).toBe("Cliente tem atendimento marcado");
  await db.execute(`UPDATE atendimentos SET status = 'cancelado'`);
  expect(await anonimizarCliente(db, c.id, adm.id)).toEqual({ guardouIdentificacao: true });
  const x = (await buscarCliente(db, c.id))!;
  expect([x.nome, x.cpf, x.telefone, x.email]).toEqual(["Bia Lima", "52998224725", "", null]);
  expect((await resumoLgpd(db)).anonimizados).toBe(1);
});
