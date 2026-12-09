import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { criarAtendimento, mudarStatusAtendimento } from "@/lib/atendimentos";
import { criarCliente } from "@/lib/clientes";
import { criarPacote } from "@/lib/pacotes";
import { contratarPlano, criarPlano, gerarMensalidades } from "@/lib/planos";
import { criarUsuario } from "@/lib/usuarios";
import { enviarAvisosPlano, type Enviar } from "@/lib/whatsapp";
import { criarDbTeste } from "./helpers/db";

const HOJE = "2027-03-10";

let db: Db;
let enviadas: string[];
let api: Enviar;
let ana: { id: string };
let fisio: { id: string };

beforeEach(async () => {
  db = await criarDbTeste();
  enviadas = [];
  api = async (_n, texto) => {
    enviadas.push(texto);
    return { id: null };
  };
  ana = await criarCliente(db, { nome: "Ana Souza", telefone: "(34) 99999-0000", aceitaWhatsapp: true, consentimento: true });
  fisio = await criarUsuario(db, { nome: "Rute", email: "rute@x.com", senha: "12345678", crefito: "1-F", papeis: ["fisioterapeuta"] });
}, 60000);

async function sessaoRealizada(data: string) {
  const a = await criarAtendimento(db, { clienteId: ana.id, profissionalId: fisio.id, data, inicio: "10:00", duracaoMin: 60, tipo: "sessao" });
  await mudarStatusAtendimento(db, a.id, "realizado", HOJE);
}

test("avisa uma vez quando o pacote chega à última sessão", async () => {
  await criarPacote(db, { clienteId: ana.id, sessoes: 2, valor: "200,00", inicio: "2027-03-01" });
  await sessaoRealizada("2027-03-02");
  expect(await enviarAvisosPlano(db, api, HOJE)).toMatchObject({ enviada: 1 });
  expect(enviadas[0]).toContain("Olá, Ana! Passando para avisar que seu pacote de fisioterapia está na última sessão");
  expect(await enviarAvisosPlano(db, api, HOJE)).toMatchObject({ enviada: 0, repetida: 1 });
});

test("avisa validade do pacote em até 7 dias e não avisa pacote com folga", async () => {
  await criarPacote(db, { clienteId: ana.id, sessoes: 5, valor: "500,00", inicio: "2027-03-01", validoAte: "2027-03-17" });
  await criarPacote(db, { clienteId: ana.id, sessoes: 5, valor: "500,00", inicio: "2027-03-01", validoAte: "2027-04-30" });
  expect(await enviarAvisosPlano(db, api, HOJE)).toMatchObject({ enviada: 1 });
  expect(enviadas[0]).toContain("as 5 sessões que restam no seu pacote de fisioterapia valem até 17/03/2027");
});

test("avisa quando sai a última mensalidade do plano com número de meses", async () => {
  const plano = await criarPlano(db, { nome: "Pilates 2x", tipo: "mensalidade_pilates", valor: "300,00", vezesSemana: "2" });
  await contratarPlano(db, { clienteId: ana.id, planoId: plano.id, inicio: "2027-02-01", valor: "300,00", diaVencimento: "15", formaPilates: "mensalidade", maxCobrancas: "2" });
  await gerarMensalidades(db, "2027-02-10");
  expect(await enviarAvisosPlano(db, api, "2027-02-10")).toMatchObject({ enviada: 0 });
  await gerarMensalidades(db, HOJE);
  expect(await enviarAvisosPlano(db, api, HOJE)).toMatchObject({ enviada: 1 });
  expect(enviadas[0]).toContain("a última mensalidade do seu plano Pilates 2x vence em 15/03/2027");
  expect(await enviarAvisosPlano(db, api, "2027-03-11")).toMatchObject({ enviada: 0, repetida: 1 });
});
