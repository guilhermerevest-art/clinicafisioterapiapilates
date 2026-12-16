import { sql } from "drizzle-orm";
import { beforeAll, expect, test } from "vitest";
import type { Db } from "@/db";
import { atendimentos, clientes, registrosProntuario, usuarios } from "@/db/schema";
import { criarAtendimento, mudarStatusAtendimento } from "@/lib/atendimentos";
import { criarCliente } from "@/lib/clientes";
import { gerarContasFixas } from "@/lib/despesas";
import { apagarFicticios, criarFicticios, existemFicticios } from "@/lib/ficticios";
import { gerarMensalidades } from "@/lib/planos";
import { enviarAvisosCobranca, enviarLembretes } from "@/lib/whatsapp";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

const HOJE = "2026-12-09";
let db: Db;
let realCliente: { id: string };
let realAtendimento: { id: string };

const contar = async (tabela: string) => {
  const r = (await db.execute(sql.raw(`SELECT count(*)::int AS n FROM ${tabela}`))) as unknown as { rows: { n: number }[] };
  return r.rows[0].n;
};

beforeAll(async () => {
  db = await criarDbTeste();
  // Dados "reais" que não podem ser tocados.
  const rute = await criarUsuario(db, { nome: "Rute", email: "rute@clinica.com", senha: "12345678", crefito: "1-F", papeis: ["admin", "fisioterapeuta"] });
  realCliente = await criarCliente(db, { nome: "Cliente Real", telefone: "34999990000", aceitaWhatsapp: true, consentimento: true });
  realAtendimento = await criarAtendimento(db, { clienteId: realCliente.id, profissionalId: rute.id, data: "2026-12-01", inicio: "10:00", duracaoMin: 45, tipo: "sessao" });
  await mudarStatusAtendimento(db, realAtendimento.id, "realizado", HOJE);
  await db.insert(registrosProntuario).values({
    clienteId: realCliente.id, atendimentoId: realAtendimento.id, tipo: "evolucao", profissionalId: rute.id,
    profissionalNome: "Rute", profissionalCrefito: "1-F", texto: "Evolução real",
  });
}, 120000);

test("cria a massa de dados, sem mensagens nem cobranças extras, e apaga só o que é fictício", async () => {
  const antes = { clientes: await contar("clientes"), usuarios: await contar("usuarios"), registros: await contar("registros_prontuario") };
  const r = await criarFicticios(db, HOJE, undefined, "12:00");
  expect(r.clientes).toBe(40);
  expect(r.turmas).toBe(7);
  expect(r.presencas).toBeGreaterThan(150);
  expect(r.atendimentos).toBeGreaterThan(60);
  expect(r.cobrancas).toBeGreaterThan(40);
  expect(r.pagamentos).toBeGreaterThan(20);
  expect(r.despesas).toBeGreaterThan(10);
  expect(await existemFicticios(db)).toBe(true);
  await expect(criarFicticios(db, HOJE)).rejects.toThrow("Já existem");

  // Turmas nunca passam de 4 alunos por aula.
  const lotadas = (await db.execute(sql`SELECT aula_id FROM presencas GROUP BY aula_id HAVING count(*) > 4`)) as unknown as { rows: unknown[] };
  expect(lotadas.rows).toEqual([]);
  // A fisioterapeuta fictícia não tem dois atendimentos no mesmo horário.
  const choque = (await db.execute(
    sql`SELECT data, inicio FROM atendimentos WHERE status <> 'cancelado' GROUP BY profissional_id, data, inicio HAVING count(*) > 1`,
  )) as unknown as { rows: unknown[] };
  expect(choque.rows).toEqual([]);
  // Datas dentro da janela de 30 dias para trás e 30 para frente.
  const [{ min, max }] = await db
    .select({ min: sql<string>`min(${atendimentos.data})::text`, max: sql<string>`max(${atendimentos.data})::text` })
    .from(atendimentos)
    .where(sql`${atendimentos.observacao} LIKE '(fictício)%'`);
  expect(min >= "2026-11-09").toBe(true);
  expect(max <= "2027-01-08").toBe(true);

  // Os crons não geram nada a mais para os fictícios e nenhum WhatsApp sai para eles.
  expect(await gerarMensalidades(db, HOJE)).toBe(0);
  expect(await gerarContasFixas(db, HOJE)).toBe(0);
  const api = async () => {
    throw new Error("não devia enviar");
  };
  await enviarLembretes(db, api, { base: "http://x", hoje: HOJE });
  await enviarAvisosCobranca(db, api, HOJE);
  expect(await contar("mensagens_whatsapp")).toBe(0);

  // Coisas que o sistema gera depois (nota fiscal, contrato para aceite) também saem junto.
  await db.execute(sql`INSERT INTO notas_fiscais (pagamento_id, cliente_id, valor_centavos)
    SELECT id, cliente_id, 1000 FROM pagamentos WHERE cliente_id IS NOT NULL LIMIT 1`);
  await db.execute(sql`INSERT INTO aceites_documento (cliente_id, tipo, titulo, texto, hash, expira_em)
    SELECT id, 'contrato', 'Contrato', 'texto', 'h', now() FROM clientes WHERE email LIKE '%@exemplo.test' LIMIT 1`);
  expect(await contar("notas_fiscais")).toBe(1);
  expect(await contar("aceites_documento")).toBe(1);

  const apagados = await apagarFicticios(db);
  expect(apagados.notas_fiscais).toBe(1);
  expect(apagados.aceites_documento).toBe(1);
  expect(apagados.clientes).toBe(40);
  expect(apagados.registros_prontuario).toBe(r.registros_prontuario);
  expect(await existemFicticios(db)).toBe(false);
  expect(await contar("clientes")).toBe(antes.clientes);
  expect(await contar("usuarios")).toBe(antes.usuarios);
  expect(await contar("registros_prontuario")).toBe(antes.registros);
  for (const t of ["turmas", "aulas", "presencas", "pacotes", "cobrancas", "pagamentos", "despesas", "despesas_recorrentes", "planos", "avaliacoes_funcionais", "regras_comissao"])
    expect(await contar(t), t).toBe(0);
  expect(await contar("atendimentos")).toBe(1);
  const [u] = await db.select().from(usuarios);
  expect(u.email).toBe("rute@clinica.com");
  const [c] = await db.select().from(clientes);
  expect(c.id).toBe(realCliente.id);

  // A proteção do prontuário real continua ligada depois de apagar.
  await expect(db.execute(sql`DELETE FROM registros_prontuario`)).rejects.toThrow();
  expect(await apagarFicticios(db)).toEqual({});
});
