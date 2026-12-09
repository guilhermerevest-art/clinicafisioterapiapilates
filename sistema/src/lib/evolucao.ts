import { and, asc, desc, eq, exists, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import {
  adendosAvaliacao,
  atendimentos,
  avaliacoesFuncionais,
  clientes,
  configuracoes,
  frasesProntas,
  medidasAvaliacao,
  testesCatalogo,
  usuarios,
} from "@/db/schema";
import { CAMPOS_EXAME, imc, TIPOS_AVALIACAO } from "./avaliacao-campos";
import { daProfessora } from "./clientes";
import { dataReal, hojeISO, somarDias } from "./datas";
import { pode, type Papel } from "./permissoes";

// Etapa 9: plano de evolução do aluno. Dado de saúde: mesmas regras do prontuário
// (acesso restrito, log de abertura, nada é editado depois de assinado).

type Usuario = { id: string; papeis: Papel[] };
const uuid = z.uuid();

function validar<T>(schema: z.ZodType<T>, dados: unknown): T {
  const r = schema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues[0].message);
  return r.data;
}

// ---------- Datas ----------

/** Soma meses; dia que não existe no mês de destino vira o último dia dele (31/01 + 1 = 28/02). */
export function somarMeses(data: string, n: number): string {
  const [a, m, d] = data.split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  const ano = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
}

// ---------- Prazo de reavaliação ----------

const CHAVE_PRAZO = "reavaliacao_meses";
const meses = (msg: string) => z.coerce.number({ error: msg }).int(msg).min(1, msg).max(24, msg);

export async function prazoReavaliacaoPadrao(db: Db): Promise<number> {
  const [r] = await db.select({ valor: configuracoes.valor }).from(configuracoes).where(eq(configuracoes.chave, CHAVE_PRAZO));
  const n = r ? Number(r.valor) : NaN;
  return Number.isInteger(n) && n >= 1 ? n : 3;
}

export async function definirPrazoReavaliacaoPadrao(db: Db, valor: unknown): Promise<void> {
  const v = String(validar(meses("Prazo inválido"), valor === "" || valor === null ? NaN : valor));
  await db.insert(configuracoes).values({ chave: CHAVE_PRAZO, valor: v }).onConflictDoUpdate({ target: configuracoes.chave, set: { valor: v } });
}

/** Prazo só deste aluno; vazio volta ao padrão da clínica. */
export async function definirPrazoDoCliente(db: Db, clienteId: string, valor: unknown): Promise<void> {
  if (!uuid.safeParse(clienteId).success) throw new Error("Cliente não encontrado");
  const v = valor === "" || valor === null || valor === undefined ? null : validar(meses("Prazo inválido"), valor);
  const r = await db.update(clientes).set({ reavaliacaoMeses: v }).where(eq(clientes.id, clienteId)).returning({ id: clientes.id });
  if (!r.length) throw new Error("Cliente não encontrado");
}

// ---------- Acesso ----------

function pacienteDe(profissionalId: string) {
  return exists(
    sql`(SELECT 1 FROM ${atendimentos} WHERE ${atendimentos.clienteId} = ${clientes.id} AND ${atendimentos.profissionalId} = ${profissionalId})`,
  );
}

/** Quem pode ver os clientes do usuário: admin todos; fisioterapeuta os pacientes; professora as alunas. */
function vinculoCom(u: Usuario) {
  const conds = [];
  if (u.papeis.includes("fisioterapeuta")) conds.push(pacienteDe(u.id));
  if (u.papeis.includes("professora")) conds.push(daProfessora(u.id));
  if (!conds.length) return sql`false`;
  return conds.length === 1 ? conds[0] : sql`(${conds[0]} OR ${conds[1]})`;
}

export function veEvolucao(u: Usuario): boolean {
  return pode(u.papeis, "prontuario:todos") || u.papeis.includes("fisioterapeuta") || u.papeis.includes("professora");
}

export async function podeVerEvolucao(db: Db, u: Usuario, clienteId: string): Promise<boolean> {
  if (!veEvolucao(u) || !uuid.safeParse(clienteId).success) return false;
  if (pode(u.papeis, "prontuario:todos")) return true;
  const r = await db
    .select({ id: clientes.id })
    .from(clientes)
    .where(and(eq(clientes.id, clienteId), vinculoCom(u)));
  return r.length > 0;
}

async function assinatura(db: Db, autorId: string) {
  const [a] = await db
    .select({ nome: usuarios.nome, crefito: usuarios.crefito, ativo: usuarios.ativo })
    .from(usuarios)
    .where(eq(usuarios.id, autorId));
  if (!a || !a.ativo) throw new Error("Usuário inativo");
  if (!a.crefito?.trim()) throw new Error("Cadastre o CREFITO antes de registrar");
  return { profissionalId: autorId, profissionalNome: a.nome, profissionalCrefito: a.crefito.trim() };
}

// ---------- Catálogo de testes ----------

export type Teste = typeof testesCatalogo.$inferSelect;

export async function listarTestes(db: Db, opts: { soAtivos?: boolean } = {}): Promise<Teste[]> {
  return db
    .select()
    .from(testesCatalogo)
    .where(opts.soAtivos ? eq(testesCatalogo.ativo, true) : undefined)
    .orderBy(asc(testesCatalogo.ordem), asc(testesCatalogo.nome));
}

const testeSchema = z.object({
  nome: z.string({ error: "Informe o nome do teste" }).trim().min(1, "Informe o nome do teste").max(80, "Nome muito longo"),
  unidade: z.string().trim().max(20, "Unidade muito longa").optional(),
  temLado: z.boolean().optional(),
  ordem: z.coerce.number({ error: "Ordem inválida" }).int("Ordem inválida").min(0, "Ordem inválida").max(999, "Ordem inválida").optional(),
});

export async function criarTeste(db: Db, dados: unknown): Promise<Teste> {
  const d = validar(testeSchema.extend({ tipo: z.enum(["numero", "texto"], { error: "Tipo inválido" }) }), dados);
  const [t] = await db
    .insert(testesCatalogo)
    .values({ nome: d.nome, unidade: d.unidade || null, tipo: d.tipo, temLado: d.temLado ?? false, ordem: d.ordem ?? 0 })
    .returning();
  return t;
}

/** O tipo não muda depois de criado, para não quebrar as medidas já gravadas. */
export async function editarTeste(db: Db, id: string, dados: unknown): Promise<void> {
  if (!uuid.safeParse(id).success) throw new Error("Teste não encontrado");
  const d = validar(testeSchema.extend({ ativo: z.boolean().optional() }), dados);
  const r = await db
    .update(testesCatalogo)
    .set({ nome: d.nome, unidade: d.unidade || null, temLado: d.temLado ?? false, ordem: d.ordem ?? 0, ativo: d.ativo ?? true })
    .where(eq(testesCatalogo.id, id))
    .returning({ id: testesCatalogo.id });
  if (!r.length) throw new Error("Teste não encontrado");
}

// ---------- Avaliações ----------

export const NIVEIS = ["iniciante", "intermediario", "avancado"] as const;
export type Nivel = (typeof NIVEIS)[number];
export const ROTULO_NIVEL: Record<Nivel, string> = { iniciante: "Iniciante", intermediario: "Intermediário", avancado: "Avançado" };
export const LADOS = ["direito", "esquerdo"] as const;
export type Lado = (typeof LADOS)[number];

/** Nome do campo do formulário para a medida de um teste (e lado). */
export const campoMedida = (testeId: string, lado?: Lado | null) => `m:${testeId}:${lado ?? "-"}`;

const LIMITE = 5000;
const opcional = z.string().trim().max(LIMITE, "Texto muito longo").optional();
const avaliacaoSchema = z.object({
  data: z.string({ error: "Data inválida" }).refine(dataReal, "Data inválida"),
  tipo: z.enum(TIPOS_AVALIACAO, { error: "Tipo de avaliação inválido" }).optional(),
  nivel: z.enum(NIVEIS, { error: "Nível inválido" }).optional(),
  objetivos: opcional,
  exame: z.record(z.string(), z.string()).optional(),
  observacoes: opcional,
  medidas: z.record(z.string(), z.string()).optional(),
});

/** "12,5" e "12.5" valem; vazio é "não medido". */
function numero(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  if (!/^-?\d+(\.\d+)?$/.test(t)) return NaN;
  return Number(t);
}

export type Avaliacao = typeof avaliacoesFuncionais.$inferSelect;

/** Exame físico: só campos conhecidos e preenchidos; números com vírgula ou ponto, dentro da faixa do campo. */
export function validarExame(bruto: Record<string, string> | undefined): Record<string, string | number> | null {
  const e: Record<string, string | number> = {};
  for (const c of CAMPOS_EXAME) {
    const v = bruto?.[c.chave]?.trim() ?? "";
    if (!v) continue;
    if (c.tipo === "numero") {
      const n = numero(v);
      if (n === null || Number.isNaN(n) || n < c.min || n > c.max) throw new Error(`${c.rotulo}: valor inválido`);
      e[c.chave] = n;
    } else {
      if (v.length > LIMITE) throw new Error(`${c.rotulo}: texto muito longo`);
      e[c.chave] = v;
    }
  }
  return Object.keys(e).length ? e : null;
}

export async function registrarAvaliacao(db: Db, autor: Usuario, clienteId: string, dados: unknown, hoje = hojeISO()): Promise<Avaliacao> {
  if (!(await podeVerEvolucao(db, autor, clienteId))) throw new Error("Cliente não encontrado");
  const d = validar(avaliacaoSchema, dados);
  if (d.data > hoje) throw new Error("A data não pode ser futura");
  const ass = await assinatura(db, autor.id);
  const testes = await listarTestes(db, { soAtivos: true });
  const medidas: { testeId: string; lado: Lado | null; valorNumero: number | null; valorTexto: string | null }[] = [];
  for (const t of testes) {
    for (const lado of t.temLado ? LADOS : [null]) {
      const bruto = d.medidas?.[campoMedida(t.id, lado)]?.trim() ?? "";
      if (!bruto) continue;
      if (t.tipo === "texto") {
        if (bruto.length > 500) throw new Error(`${t.nome}: texto muito longo`);
        medidas.push({ testeId: t.id, lado, valorNumero: null, valorTexto: bruto });
      } else {
        const n = numero(bruto);
        if (n === null || Number.isNaN(n) || Math.abs(n) > 100000) throw new Error(`${t.nome}: valor inválido`);
        medidas.push({ testeId: t.id, lado, valorNumero: n, valorTexto: null });
      }
    }
  }
  const exame = validarExame(d.exame);
  if (!medidas.length && !exame && !d.objetivos && !d.observacoes) throw new Error("Preencha ao menos um teste, o exame, os objetivos ou as observações");
  const [c] = await db.select({ meses: clientes.reavaliacaoMeses }).from(clientes).where(eq(clientes.id, clienteId));
  const prazo = c?.meses ?? (await prazoReavaliacaoPadrao(db));
  return db.transaction(async (tx) => {
    const [a] = await tx
      .insert(avaliacoesFuncionais)
      .values({
        clienteId,
        data: d.data,
        tipo: d.tipo ?? "pilates",
        nivel: d.nivel ?? null,
        objetivos: d.objetivos || null,
        exame,
        observacoes: d.observacoes || null,
        proximaReavaliacao: somarMeses(d.data, prazo),
        ...ass,
      })
      .returning();
    if (medidas.length) await tx.insert(medidasAvaliacao).values(medidas.map((m) => ({ ...m, avaliacaoId: a.id })));
    return a;
  });
}

export async function adicionarAdendoAvaliacao(db: Db, autor: Usuario, avaliacaoId: string, texto: unknown): Promise<void> {
  if (!uuid.safeParse(avaliacaoId).success) throw new Error("Avaliação não encontrada");
  const t = validar(z.string({ error: "Escreva o adendo" }).trim().min(1, "Escreva o adendo").max(LIMITE, "Texto muito longo"), texto);
  const [a] = await db.select({ clienteId: avaliacoesFuncionais.clienteId }).from(avaliacoesFuncionais).where(eq(avaliacoesFuncionais.id, avaliacaoId));
  if (!a || !(await podeVerEvolucao(db, autor, a.clienteId))) throw new Error("Avaliação não encontrada");
  const ass = await assinatura(db, autor.id);
  await db.insert(adendosAvaliacao).values({ avaliacaoId, texto: t, ...ass });
}

export type Medida = { testeId: string; nome: string; unidade: string | null; tipo: string; lado: string | null; valorNumero: number | null; valorTexto: string | null; ordem: number };
export type AvaliacaoCompleta = Avaliacao & { medidas: Medida[]; adendos: (typeof adendosAvaliacao.$inferSelect)[] };

/** Avaliações do cliente, mais recentes primeiro. Quem chama confere o acesso e grava o log. */
export async function evolucaoDoCliente(db: Db, clienteId: string): Promise<AvaliacaoCompleta[]> {
  const avs = await db
    .select()
    .from(avaliacoesFuncionais)
    .where(eq(avaliacoesFuncionais.clienteId, clienteId))
    .orderBy(desc(avaliacoesFuncionais.data), desc(avaliacoesFuncionais.criadoEm));
  if (!avs.length) return [];
  const ids = avs.map((a) => a.id);
  const [ms, ads] = await Promise.all([
    db
      .select({
        avaliacaoId: medidasAvaliacao.avaliacaoId,
        testeId: medidasAvaliacao.testeId,
        nome: testesCatalogo.nome,
        unidade: testesCatalogo.unidade,
        tipo: testesCatalogo.tipo,
        ordem: testesCatalogo.ordem,
        lado: medidasAvaliacao.lado,
        valorNumero: medidasAvaliacao.valorNumero,
        valorTexto: medidasAvaliacao.valorTexto,
      })
      .from(medidasAvaliacao)
      .innerJoin(testesCatalogo, eq(testesCatalogo.id, medidasAvaliacao.testeId))
      .where(inArray(medidasAvaliacao.avaliacaoId, ids))
      .orderBy(asc(testesCatalogo.ordem), asc(testesCatalogo.nome), asc(medidasAvaliacao.lado)),
    db.select().from(adendosAvaliacao).where(inArray(adendosAvaliacao.avaliacaoId, ids)).orderBy(asc(adendosAvaliacao.criadoEm)),
  ]);
  return avs.map((a) => ({
    ...a,
    medidas: ms.filter((m) => m.avaliacaoId === a.id).map((m) => ({
      testeId: m.testeId,
      nome: m.nome,
      unidade: m.unidade,
      tipo: m.tipo,
      ordem: m.ordem,
      lado: m.lado,
      valorNumero: m.valorNumero,
      valorTexto: m.valorTexto,
    })),
    adendos: ads.filter((x) => x.avaliacaoId === a.id),
  }));
}

export type Serie = { chave: string; nome: string; unidade: string | null; pontos: { data: string; valor: number }[] };

/** Uma série por teste numérico (e lado), em ordem de data, para o gráfico. Só entra quem tem 2 pontos ou mais. */
export function seriesDaEvolucao(avs: AvaliacaoCompleta[]): Serie[] {
  const mapa = new Map<string, Serie & { ordem: number }>();
  // Do exame: peso, IMC e dor entram antes dos testes do catálogo.
  const doExame: [string, string, string | null, (a: AvaliacaoCompleta) => number | null][] = [
    ["exame:peso", "Peso", "kg", (a) => (typeof a.exame?.peso === "number" ? a.exame.peso : null)],
    ["exame:imc", "IMC", null, (a) => imc(a.exame)],
    ["exame:eva", "Dor (EVA)", "0 a 10", (a) => (typeof a.exame?.eva === "number" ? a.exame.eva : null)],
  ];
  for (const a of [...avs].sort((x, y) => x.data.localeCompare(y.data))) {
    doExame.forEach(([chave, nome, unidade, ler], i) => {
      const v = ler(a);
      if (v === null) return;
      const s = mapa.get(chave) ?? { chave, nome, unidade, ordem: -100 + i, pontos: [] };
      s.pontos.push({ data: a.data, valor: v });
      mapa.set(chave, s);
    });
    for (const m of a.medidas) {
      if (m.valorNumero === null) continue;
      const chave = `${m.testeId}:${m.lado ?? "-"}`;
      const s = mapa.get(chave) ?? {
        chave,
        nome: m.lado ? `${m.nome} (${m.lado})` : m.nome,
        unidade: m.unidade,
        ordem: m.ordem,
        pontos: [],
      };
      s.pontos.push({ data: a.data, valor: m.valorNumero });
      mapa.set(chave, s);
    }
  }
  return [...mapa.values()]
    .filter((s) => s.pontos.length >= 2)
    .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"))
    .map((s) => ({ chave: s.chave, nome: s.nome, unidade: s.unidade, pontos: s.pontos }));
}

// ---------- Reavaliação vencida (painel) ----------

export type Reavaliacao = { clienteId: string; nome: string; proxima: string };

/** Clientes ativos cuja última avaliação pede reavaliação até a data limite (padrão: hoje + 7 dias). */
export async function reavaliacoesPendentes(db: Db, u: Usuario, hoje = hojeISO(), dias = 7): Promise<Reavaliacao[]> {
  if (!veEvolucao(u)) return [];
  const ultima = db
    .selectDistinctOn([avaliacoesFuncionais.clienteId], {
      clienteId: avaliacoesFuncionais.clienteId,
      proxima: avaliacoesFuncionais.proximaReavaliacao,
    })
    .from(avaliacoesFuncionais)
    .orderBy(avaliacoesFuncionais.clienteId, desc(avaliacoesFuncionais.data), desc(avaliacoesFuncionais.criadoEm))
    .as("ultima");
  const rs = await db
    .select({ clienteId: clientes.id, nome: clientes.nome, proxima: ultima.proxima })
    .from(ultima)
    .innerJoin(clientes, eq(clientes.id, ultima.clienteId))
    .where(
      and(
        eq(clientes.ativo, true),
        lte(ultima.proxima, somarDias(hoje, dias)),
        pode(u.papeis, "prontuario:todos") ? undefined : vinculoCom(u),
      ),
    )
    .orderBy(asc(ultima.proxima), asc(clientes.nome));
  return rs;
}

// ---------- Frases prontas (evolução da Fisio) ----------

export type Frase = { id: string; texto: string };

export async function listarFrases(db: Db, usuarioId: string): Promise<Frase[]> {
  return db
    .select({ id: frasesProntas.id, texto: frasesProntas.texto })
    .from(frasesProntas)
    .where(eq(frasesProntas.usuarioId, usuarioId))
    .orderBy(asc(frasesProntas.texto));
}

export async function adicionarFrase(db: Db, usuarioId: string, texto: unknown): Promise<void> {
  const t = validar(z.string({ error: "Escreva a frase" }).trim().min(1, "Escreva a frase").max(500, "Frase muito longa"), texto);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(frasesProntas).where(eq(frasesProntas.usuarioId, usuarioId));
  if (n >= 50) throw new Error("Limite de 50 frases");
  await db.insert(frasesProntas).values({ usuarioId, texto: t });
}

export async function removerFrase(db: Db, usuarioId: string, id: string): Promise<void> {
  if (!uuid.safeParse(id).success) return;
  await db.delete(frasesProntas).where(and(eq(frasesProntas.id, id), eq(frasesProntas.usuarioId, usuarioId)));
}
