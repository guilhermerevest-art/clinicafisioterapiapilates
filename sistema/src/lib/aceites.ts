import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { aceitesDocumento, clientes, configuracoes, planos, planosCliente, usuarios } from "@/db/schema";
import { dataBR } from "./datas";
import { reais } from "./dinheiro";
import { semAcento } from "./texto";
import { responsavelDaClinica } from "./usuarios";

/**
 * Aceite eletrônico (assinatura eletrônica simples, Lei 14.063/2020): o cliente abre o link, lê o texto e aceita
 * digitando o nome. Fica gravado o texto exato (com hash SHA-256), data e hora, IP e navegador. O texto é
 * congelado no envio: mudar o modelo depois não muda o que já foi enviado ou aceito.
 */
export const TIPOS_DOCUMENTO = ["contrato", "termo"] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];
export const ROTULO_DOCUMENTO: Record<TipoDocumento, string> = {
  contrato: "Contrato de prestação de serviços",
  termo: "Termo de consentimento para o tratamento",
};
export const VARIAVEIS_DOCUMENTO = ["nome", "cpf", "plano", "valor", "responsavel", "crefito", "data"];

const CLINICA = "Rute Barcelos Fisioterapia & Pilates";

export const MODELO_PADRAO: Record<TipoDocumento, string> = {
  contrato: `CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE FISIOTERAPIA E PILATES

Contratante: {nome}, CPF {cpf}.
Contratada: ${CLINICA}, responsável técnica {responsavel}, fisioterapeuta, CREFITO {crefito}.

1. Objeto. Prestação de serviços de fisioterapia e/ou aulas de Pilates, conforme o plano contratado: {plano}, no valor de {valor}.

2. Aulas e atendimentos. As aulas de Pilates têm até 4 alunos por turma, nos horários combinados. Faltas avisadas com antecedência podem ser repostas conforme as regras de reposição da clínica. Faltas sem aviso não geram reposição.

3. Pagamento. O pagamento é feito até o dia de vencimento combinado. Em caso de atraso, podem incidir multa e juros nos limites da lei.

4. Cancelamento. O contratante pode cancelar o plano a qualquer momento, avisando a clínica. Mensalidades já vencidas continuam devidas.

5. Saúde. O contratante se compromete a informar condições de saúde, dores, cirurgias e mudanças no seu estado. A fisioterapia não garante resultado específico: cada organismo responde de um jeito.

6. Dados pessoais. Os dados são tratados conforme a Lei Geral de Proteção de Dados (LGPD), apenas para a prestação dos serviços e obrigações legais.

Aceito em {data}.`,
  termo: `TERMO DE CONSENTIMENTO PARA O TRATAMENTO

Eu, {nome}, CPF {cpf}, declaro que:

1. Fui informado(a) pela fisioterapeuta {responsavel} (CREFITO {crefito}) sobre a avaliação, os objetivos e as técnicas do tratamento de fisioterapia e/ou Pilates.

2. Entendo que podem ocorrer desconfortos passageiros, como cansaço ou dor muscular leve, e que devo avisar a profissional se sentir qualquer dor diferente do habitual.

3. Sei que o tratamento não garante um resultado específico e que a minha participação (frequência e exercícios em casa) faz parte dele.

4. Informei corretamente meu histórico de saúde e vou avisar sobre qualquer mudança.

5. Posso tirar dúvidas e desistir do tratamento a qualquer momento.

Aceito em {data}.`,
};

const chaveModelo = (t: TipoDocumento) => `documento_modelo:${t}`;

export async function modelosDocumento(db: Db): Promise<Record<TipoDocumento, string>> {
  const rs = await db.select().from(configuracoes).where(inArray(configuracoes.chave, TIPOS_DOCUMENTO.map(chaveModelo)));
  return Object.fromEntries(TIPOS_DOCUMENTO.map((t) => [t, rs.find((r) => r.chave === chaveModelo(t))?.valor ?? MODELO_PADRAO[t]])) as Record<TipoDocumento, string>;
}

export async function definirModeloDocumento(db: Db, tipo: unknown, texto: unknown): Promise<void> {
  const t = TIPOS_DOCUMENTO.find((x) => x === tipo);
  if (!t) throw new Error("Documento inválido");
  const v = typeof texto === "string" ? texto.trim() : "";
  if (v.length < 20) throw new Error("Texto muito curto");
  if (v.length > 20000) throw new Error("Texto muito longo");
  const valor = v === MODELO_PADRAO[t] ? MODELO_PADRAO[t] : v;
  await db.insert(configuracoes).values({ chave: chaveModelo(t), valor }).onConflictDoUpdate({ target: configuracoes.chave, set: { valor } });
}

const preencher = (modelo: string, vars: Record<string, string>) => modelo.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const TOKEN = /^[A-Za-z0-9_-]{32}$/;
const uuidOk = (id: string) => z.uuid().safeParse(id).success;
const VALIDADE_DIAS = 30;
const formatarCpf = (cpf: string) => cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");

/**
 * Gera o documento com os dados do cliente e um link novo (vale 30 dias). Um pendente anterior do mesmo tipo é
 * substituído (o link antigo para de valer). "{data}" fica para o momento do aceite.
 */
export async function criarAceite(db: Db, p: { clienteId: string; tipo: unknown; criadoPor: string }, agora = new Date()): Promise<{ id: string; token: string }> {
  const tipo = TIPOS_DOCUMENTO.find((x) => x === p.tipo);
  if (!tipo) throw new Error("Documento inválido");
  if (!uuidOk(p.clienteId)) throw new Error("Cliente não encontrado");
  const [c] = await db.select({ nome: clientes.nome, cpf: clientes.cpf, ativo: clientes.ativo, anon: clientes.anonimizadoEm }).from(clientes).where(eq(clientes.id, p.clienteId));
  if (!c || c.anon) throw new Error("Cliente não encontrado");
  if (!c.ativo) throw new Error("Cliente inativo");
  if (!c.cpf) throw new Error("Cadastre o CPF do cliente antes");
  const [modelos, resp, [plano]] = await Promise.all([
    modelosDocumento(db),
    responsavelDaClinica(db),
    db
      .select({ nome: planos.nome, valor: planosCliente.valorCentavos })
      .from(planosCliente)
      .innerJoin(planos, eq(planos.id, planosCliente.planoId))
      .where(and(eq(planosCliente.clienteId, p.clienteId), inArray(planosCliente.status, ["ativo", "pausado"]))),
  ]);
  const texto = preencher(modelos[tipo], {
    nome: c.nome,
    cpf: formatarCpf(c.cpf),
    plano: plano?.nome ?? "conforme combinado com a clínica",
    valor: plano ? `${reais(plano.valor)} por mês` : "conforme tabela da clínica",
    responsavel: resp?.nome ?? CLINICA,
    crefito: resp?.crefito ?? "—",
  });
  const token = randomBytes(24).toString("base64url");
  const id = await db.transaction(async (tx) => {
    await tx
      .update(aceitesDocumento)
      .set({ substituidoEm: agora, tokenHash: null })
      .where(and(eq(aceitesDocumento.clienteId, p.clienteId), eq(aceitesDocumento.tipo, tipo), isNull(aceitesDocumento.aceitoEm), isNull(aceitesDocumento.substituidoEm)));
    const [a] = await tx
      .insert(aceitesDocumento)
      .values({
        clienteId: p.clienteId,
        tipo,
        titulo: ROTULO_DOCUMENTO[tipo],
        texto,
        hash: hash(texto),
        tokenHash: hash(token),
        expiraEm: new Date(agora.getTime() + VALIDADE_DIAS * 86_400_000),
        criadoPor: p.criadoPor,
        criadoEm: agora,
      })
      .returning({ id: aceitesDocumento.id });
    return a.id;
  });
  return { id, token };
}

async function porToken(db: Db, token: string) {
  if (!TOKEN.test(token)) return null;
  const [r] = await db
    .select({ a: aceitesDocumento, nome: clientes.nome })
    .from(aceitesDocumento)
    .innerJoin(clientes, eq(clientes.id, aceitesDocumento.clienteId))
    .where(eq(aceitesDocumento.tokenHash, hash(token)));
  return r ?? null;
}

/** Texto final: "{data}" vira a data do aceite (ou "na data do aceite" enquanto pendente). */
const diaSP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
export const textoFinal = (texto: string, aceitoEm: Date | null) =>
  texto.replaceAll("{data}", aceitoEm ? dataBR(diaSP.format(aceitoEm)) : "na data do aceite");

export type AceitePublico = { titulo: string; texto: string; primeiroNome: string; aceitoEm: Date | null; expirado: boolean };

export async function buscarAceitePublico(db: Db, token: string, agora = new Date()): Promise<AceitePublico | null> {
  const r = await porToken(db, token);
  if (!r) return null;
  return {
    titulo: r.a.titulo,
    texto: textoFinal(r.a.texto, r.a.aceitoEm),
    primeiroNome: r.nome.trim().split(/\s+/)[0],
    aceitoEm: r.a.aceitoEm,
    expirado: !r.a.aceitoEm && r.a.expiraEm < agora,
  };
}

/** Aceite pelo link. Exige o nome completo (com o primeiro nome do cadastro) e a caixa de concordância. */
export async function aceitar(db: Db, token: string, p: { nome: unknown; concordo: boolean; ip: string | null; navegador: string | null }, agora = new Date()): Promise<void> {
  const r = await porToken(db, token);
  if (!r) throw new Error("Link inválido");
  if (r.a.aceitoEm) throw new Error("Este documento já foi aceito");
  if (r.a.expiraEm < agora) throw new Error("Este link expirou");
  if (!p.concordo) throw new Error("Marque que leu e concorda");
  const nome = typeof p.nome === "string" ? p.nome.trim().replace(/\s+/g, " ") : "";
  const primeiro = semAcento(r.nome.trim().split(/\s+/)[0]);
  if (nome.split(" ").length < 2 || nome.length > 200 || semAcento(nome.split(" ")[0]) !== primeiro) {
    throw new Error("Digite seu nome completo");
  }
  const ok = await db
    .update(aceitesDocumento)
    .set({ aceitoEm: agora, aceitoNome: nome, aceitoIp: p.ip?.slice(0, 64) ?? null, aceitoNavegador: p.navegador?.slice(0, 300) ?? null })
    .where(and(eq(aceitesDocumento.id, r.a.id), isNull(aceitesDocumento.aceitoEm)))
    .returning({ id: aceitesDocumento.id });
  if (!ok.length) throw new Error("Este documento já foi aceito");
}

export type AceiteLinha = typeof aceitesDocumento.$inferSelect & { criadoPorNome: string | null };

export async function aceitesDoCliente(db: Db, clienteId: string): Promise<AceiteLinha[]> {
  if (!uuidOk(clienteId)) return [];
  const rs = await db
    .select({ a: aceitesDocumento, criadoPorNome: usuarios.nome })
    .from(aceitesDocumento)
    .leftJoin(usuarios, eq(usuarios.id, aceitesDocumento.criadoPor))
    .where(eq(aceitesDocumento.clienteId, clienteId))
    .orderBy(desc(aceitesDocumento.criadoEm));
  return rs.map((r) => ({ ...r.a, criadoPorNome: r.criadoPorNome }));
}

export async function buscarAceite(db: Db, id: string): Promise<AceiteLinha | null> {
  if (!uuidOk(id)) return null;
  const [r] = await db
    .select({ a: aceitesDocumento, criadoPorNome: usuarios.nome })
    .from(aceitesDocumento)
    .leftJoin(usuarios, eq(usuarios.id, aceitesDocumento.criadoPor))
    .where(eq(aceitesDocumento.id, id));
  return r ? { ...r.a, criadoPorNome: r.criadoPorNome } : null;
}

/** Confere se o texto guardado bate com o hash (integridade). */
export const integro = (a: { texto: string; hash: string }) => hash(a.texto) === a.hash;
