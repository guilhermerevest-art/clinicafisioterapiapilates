import { beforeEach, expect, test } from "vitest";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { registrosProntuario, usuarios } from "@/db/schema";
import { criarCliente } from "@/lib/clientes";
import { criarUsuario } from "@/lib/usuarios";
import { criarAtendimento, mudarStatusAtendimento } from "@/lib/atendimentos";
import type { Papel } from "@/lib/permissoes";
import {
  adicionarAdendo,
  arquivarRegistro,
  atendimentosSemRegistro,
  listarAcessos,
  listarPacientes,
  podeVerProntuario,
  prontuarioDoCliente,
  registrarAcesso,
  registrarNoProntuario,
} from "@/lib/prontuario";
import { criarDbTeste } from "./helpers/db";

const DIA = "2026-12-07";
const HOJE = "2026-12-09";

type U = { id: string; papeis: Papel[] };
let db: Db;
let fabi: U;
let gabi: U;
let admin: U;
let prof: U;
let ana: { id: string };
let bia: { id: string };

async function atendimento(clienteId: string, profissionalId: string, tipo: "consulta" | "sessao", inicio = "10:00", realizado = true) {
  const a = await criarAtendimento(db, { clienteId, profissionalId, data: DIA, inicio, duracaoMin: 60, tipo });
  if (realizado) await mudarStatusAtendimento(db, a.id, "realizado", HOJE);
  return a;
}

beforeEach(async () => {
  db = await criarDbTeste();
  fabi = await criarUsuario(db, { nome: "Fabi", email: "fabi@x.com", senha: "12345678", crefito: "111-F", papeis: ["fisioterapeuta"] });
  gabi = await criarUsuario(db, { nome: "Gabi", email: "gabi@x.com", senha: "12345678", crefito: "222-F", papeis: ["fisioterapeuta"] });
  admin = await criarUsuario(db, { nome: "Rute", email: "rute@x.com", senha: "12345678", crefito: "333-F", papeis: ["admin", "fisioterapeuta"] });
  prof = await criarUsuario(db, { nome: "Paula", email: "paula@x.com", senha: "12345678", papeis: ["professora"] });
  ana = await criarCliente(db, { nome: "Ana", telefone: "11999990000", aceitaWhatsapp: false, consentimento: true });
  bia = await criarCliente(db, { nome: "Bia", telefone: "11999990001", aceitaWhatsapp: false, consentimento: true });
}, 60000);

test("acesso: fisio só aos seus pacientes, admin a todos, professora a nenhum", async () => {
  await atendimento(ana.id, fabi.id, "consulta", "10:00", false);
  expect(await podeVerProntuario(db, fabi, ana.id)).toBe(true);
  expect(await podeVerProntuario(db, gabi, ana.id)).toBe(false);
  expect(await podeVerProntuario(db, admin, bia.id)).toBe(true);
  expect(await podeVerProntuario(db, prof, ana.id)).toBe(false);
  expect(await podeVerProntuario(db, fabi, "nao-e-uuid")).toBe(false);
});

test("avaliação na consulta e evolução na sessão, com nome e CREFITO copiados", async () => {
  const c = await atendimento(ana.id, fabi.id, "consulta", "08:00");
  const s = await atendimento(ana.id, fabi.id, "sessao", "10:00");
  const av = await registrarNoProntuario(db, fabi, c.id, { queixaPrincipal: "Dor lombar", objetivos: "" });
  expect(av).toMatchObject({ tipo: "avaliacao", queixaPrincipal: "Dor lombar", objetivos: null, profissionalCrefito: "111-F" });
  const ev = await registrarNoProntuario(db, fabi, s.id, { texto: "Melhora da mobilidade" });
  expect(ev).toMatchObject({ tipo: "evolucao", texto: "Melhora da mobilidade", profissionalNome: "Fabi" });
  // Mudar o cadastro depois não muda o registro.
  await db.update(usuarios).set({ crefito: "999-F" }).where(eq(usuarios.id, fabi.id));
  const lista = await prontuarioDoCliente(db, ana.id);
  expect(lista.map((r) => r.profissionalCrefito)).toEqual(["111-F", "111-F"]);
  expect(lista[0].tipo).toBe("evolucao"); // mais novo primeiro
});

test("recusa registro sem atendimento realizado, duplicado ou de outra profissional", async () => {
  const aberto = await atendimento(ana.id, fabi.id, "sessao", "08:00", false);
  await expect(registrarNoProntuario(db, fabi, aberto.id, { texto: "x" })).rejects.toThrow("Marque o atendimento como realizado antes de registrar");
  const s = await atendimento(ana.id, fabi.id, "sessao", "10:00");
  await expect(registrarNoProntuario(db, gabi, s.id, { texto: "x" })).rejects.toThrow("Atendimento não encontrado");
  await expect(registrarNoProntuario(db, fabi, s.id, { texto: "   " })).rejects.toThrow("Escreva a evolução");
  await registrarNoProntuario(db, fabi, s.id, { texto: "ok" });
  await expect(registrarNoProntuario(db, fabi, s.id, { texto: "de novo" })).rejects.toThrow("Este atendimento já tem registro no prontuário");
  // Admin fisio registra atendimento de outra profissional.
  const s2 = await atendimento(ana.id, fabi.id, "sessao", "12:00");
  await expect(registrarNoProntuario(db, admin, s2.id, { texto: "pela admin" })).resolves.toMatchObject({ profissionalNome: "Rute" });
});

test("exige fisioterapeuta com CREFITO", async () => {
  const s = await atendimento(ana.id, fabi.id, "sessao");
  await expect(registrarNoProntuario(db, prof, s.id, { texto: "x" })).rejects.toThrow("Só fisioterapeuta registra no prontuário");
  await db.update(usuarios).set({ crefito: null }).where(eq(usuarios.id, fabi.id));
  await expect(registrarNoProntuario(db, fabi, s.id, { texto: "x" })).rejects.toThrow("Cadastre o CREFITO antes de registrar");
});

test("registro não é editado nem apagado, nem pelo banco", async () => {
  const s = await atendimento(ana.id, fabi.id, "sessao");
  const r = await registrarNoProntuario(db, fabi, s.id, { texto: "original" });
  await expect(db.update(registrosProntuario).set({ texto: "mudado" }).where(eq(registrosProntuario.id, r.id))).rejects.toThrow();
  await expect(db.delete(registrosProntuario).where(eq(registrosProntuario.id, r.id))).rejects.toThrow();
  await expect(db.execute(sql`DELETE FROM acessos_prontuario`)).resolves.toBeDefined(); // tabela vazia: nada a bloquear
  await registrarAcesso(db, fabi.id, ana.id);
  await expect(db.execute(sql`DELETE FROM acessos_prontuario`)).rejects.toThrow();
  // Atendimento com registro não deixa de ser realizado.
  await expect(mudarStatusAtendimento(db, s.id, "cancelado", HOJE)).rejects.toThrow("Atendimento com registro no prontuário continua realizado");
});

test("adendo corrige sem mudar o original; arquivar esconde e trava", async () => {
  const s = await atendimento(ana.id, fabi.id, "sessao");
  const r = await registrarNoProntuario(db, fabi, s.id, { texto: "original" });
  await adicionarAdendo(db, fabi, r.id, "Correção: lado direito");
  await expect(adicionarAdendo(db, gabi, r.id, "intrusa")).rejects.toThrow("Registro não encontrado");
  let [x] = await prontuarioDoCliente(db, ana.id);
  expect(x.texto).toBe("original");
  expect(x.adendos.map((a) => a.texto)).toEqual(["Correção: lado direito"]);

  await expect(arquivarRegistro(db, gabi, r.id, "x")).rejects.toThrow("Registro não encontrado");
  await expect(arquivarRegistro(db, fabi, r.id, "")).rejects.toThrow("Informe o motivo");
  await arquivarRegistro(db, fabi, r.id, "Paciente errada");
  expect(await prontuarioDoCliente(db, ana.id)).toHaveLength(0);
  [x] = await prontuarioDoCliente(db, ana.id, { incluirArquivados: true });
  expect(x).toMatchObject({ motivoArquivo: "Paciente errada", arquivadoPor: fabi.id });
  await expect(arquivarRegistro(db, admin, r.id, "de novo")).rejects.toThrow("Registro já arquivado");
  await expect(adicionarAdendo(db, fabi, r.id, "depois")).rejects.toThrow("Registro arquivado não recebe adendo");
});

test("meus pacientes e pendências", async () => {
  const s = await atendimento(ana.id, fabi.id, "sessao", "08:00");
  await atendimento(ana.id, fabi.id, "sessao", "10:00");
  await atendimento(bia.id, gabi.id, "sessao", "10:00");
  await registrarNoProntuario(db, fabi, s.id, { texto: "ok" });
  expect(await listarPacientes(db, fabi)).toEqual([{ id: ana.id, nome: "Ana", ativo: true, ultimoAtendimento: DIA, pendentes: 1 }]);
  expect((await listarPacientes(db, admin)).map((p) => p.nome)).toEqual(["Ana", "Bia"]);
  expect(await listarPacientes(db, prof)).toEqual([]);
  expect(await atendimentosSemRegistro(db, fabi, ana.id)).toHaveLength(1);
  expect(await atendimentosSemRegistro(db, gabi, ana.id)).toHaveLength(0);
});

test("log de acesso guarda quem e de quem, mais novo primeiro", async () => {
  await registrarAcesso(db, fabi.id, ana.id);
  await registrarAcesso(db, fabi.id, ana.id); // recarregou: não duplica
  await registrarAcesso(db, admin.id, bia.id);
  const todos = await listarAcessos(db);
  expect(todos.map((a) => [a.usuarioNome, a.clienteNome])).toEqual([["Rute", "Bia"], ["Fabi", "Ana"]]);
  expect((await listarAcessos(db, { clienteId: ana.id })).map((a) => a.usuarioNome)).toEqual(["Fabi"]);
});
