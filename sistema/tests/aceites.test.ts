import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { aceitar, aceitesDoCliente, buscarAceitePublico, criarAceite, definirModeloDocumento, integro, textoFinal } from "@/lib/aceites";
import { criarCliente } from "@/lib/clientes";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let ana: { id: string };
let admin: { id: string };
const AGORA = new Date("2027-03-10T12:00:00-03:00");

beforeEach(async () => {
  db = await criarDbTeste();
  ana = await criarCliente(db, { nome: "Ana Souza", cpf: "529.982.247-25", telefone: "(34) 99999-0000", aceitaWhatsapp: true, consentimento: true });
  admin = await criarUsuario(db, { nome: "Rute Barcelos", email: "r@x.com", senha: "12345678", crefito: "399441-F", papeis: ["admin", "fisioterapeuta"] });
}, 60000);

const ok = { nome: "Ana Souza", concordo: true, ip: "1.2.3.4", navegador: "Teste" };

test("gera o texto com os dados do cliente e grava o aceite com IP e hash", async () => {
  const { id, token } = await criarAceite(db, { clienteId: ana.id, tipo: "contrato", criadoPor: admin.id }, AGORA);
  const pub = await buscarAceitePublico(db, token, AGORA);
  expect(pub?.texto).toContain("Contratante: Ana Souza, CPF 529.982.247-25.");
  expect(pub?.texto).toContain("Rute Barcelos, fisioterapeuta, CREFITO 399441-F");
  expect(pub?.texto).toContain("Aceito em na data do aceite.");
  await aceitar(db, token, ok, AGORA);
  const [a] = await aceitesDoCliente(db, ana.id);
  expect(a).toMatchObject({ id, aceitoNome: "Ana Souza", aceitoIp: "1.2.3.4", aceitoNavegador: "Teste" });
  expect(integro(a)).toBe(true);
  expect(textoFinal(a.texto, a.aceitoEm)).toContain("Aceito em 10/03/2027.");
  await expect(aceitar(db, token, ok, AGORA)).rejects.toThrow("Este documento já foi aceito");
});

test("exige nome completo, concordância e link dentro do prazo", async () => {
  const { token } = await criarAceite(db, { clienteId: ana.id, tipo: "termo", criadoPor: admin.id }, AGORA);
  await expect(aceitar(db, token, { ...ok, concordo: false }, AGORA)).rejects.toThrow("Marque que leu e concorda");
  await expect(aceitar(db, token, { ...ok, nome: "Ana" }, AGORA)).rejects.toThrow("Digite seu nome completo");
  await expect(aceitar(db, token, { ...ok, nome: "Maria Souza" }, AGORA)).rejects.toThrow("Digite seu nome completo");
  await expect(aceitar(db, token, ok, new Date("2027-04-20T12:00:00-03:00"))).rejects.toThrow("Este link expirou");
  await aceitar(db, token, { ...ok, nome: "ana  souza" }, AGORA);
});

test("link novo substitui o pendente; modelo editado não muda o já enviado", async () => {
  const a1 = await criarAceite(db, { clienteId: ana.id, tipo: "contrato", criadoPor: admin.id }, AGORA);
  await definirModeloDocumento(db, "contrato", "Novo contrato de {nome}, valendo a partir de hoje.");
  const a2 = await criarAceite(db, { clienteId: ana.id, tipo: "contrato", criadoPor: admin.id }, AGORA);
  expect(await buscarAceitePublico(db, a1.token, AGORA)).toBeNull();
  expect((await buscarAceitePublico(db, a2.token, AGORA))?.texto).toBe("Novo contrato de Ana Souza, valendo a partir de hoje.");
  const lista = await aceitesDoCliente(db, ana.id);
  expect(lista.find((x) => x.id === a1.id)?.texto).toContain("CONTRATO DE PRESTAÇÃO");
});

test("cliente sem CPF não recebe documento", async () => {
  const bia = await criarCliente(db, { nome: "Bia Lima", telefone: "(34) 99999-0001", aceitaWhatsapp: true, consentimento: true });
  await expect(criarAceite(db, { clienteId: bia.id, tipo: "contrato", criadoPor: admin.id })).rejects.toThrow("Cadastre o CPF do cliente antes");
});
