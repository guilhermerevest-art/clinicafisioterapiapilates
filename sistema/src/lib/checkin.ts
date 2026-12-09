import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { aulas, checkins, checkinsPlataforma, clientes, consentimentos, matriculas, reposicoes, turmaHorarios, turmas } from "@/db/schema";
import { marcarPresenca } from "./aulas";
import { diaDaSemana, hojeISO, minutos } from "./datas";
import { semAula } from "./feriados";
import { ativaEm } from "./matriculas";
import { plataformasReais, type Plataforma, type Plataformas } from "./plataformas";

// ---------- Biometria (descritor do rosto) ----------

export const DESCRITOR_TAMANHO = 128;
/** Distância euclidiana máxima para considerar o mesmo rosto (padrão do face-api: 0,6; aqui mais rígido). */
export const LIMIAR_ROSTO = 0.5;
/** A 2ª pessoa mais parecida precisa estar pelo menos isto mais longe, senão não arrisca. */
export const MARGEM_ROSTO = 0.06;

export function validarDescritor(d: unknown): number[] {
  if (!Array.isArray(d) || d.length !== DESCRITOR_TAMANHO || !d.every((v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 2))
    throw new Error("Descritor do rosto inválido");
  return d as number[];
}

export async function salvarBiometria(db: Db, clienteId: string, descritor: unknown): Promise<void> {
  const d = validarDescritor(descritor);
  const r = await db
    .update(clientes)
    .set({ biometriaDescritor: d, biometriaConsentimentoEm: new Date() })
    .where(eq(clientes.id, clienteId))
    .returning({ id: clientes.id });
  if (r.length === 0) throw new Error("Cliente não encontrado");
  await db.insert(consentimentos).values({ clienteId, tipo: "biometria", acao: "aceite" });
}

/** Revogação do consentimento: apaga o descritor e a data. */
export async function revogarBiometria(db: Db, clienteId: string): Promise<void> {
  const r = await db
    .update(clientes)
    .set({ biometriaDescritor: null, biometriaConsentimentoEm: null })
    .where(and(eq(clientes.id, clienteId), isNotNull(clientes.biometriaConsentimentoEm)))
    .returning({ id: clientes.id });
  if (r.length) await db.insert(consentimentos).values({ clienteId, tipo: "biometria", acao: "revogacao" });
}

const distancia = (a: number[], b: number[]) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0));

/** Compara com as alunas ativas que consentiram. Devolve quem é só se a semelhança for clara. */
export async function reconhecer(db: Db, descritor: unknown): Promise<{ clienteId: string; distancia: number } | null> {
  const d = validarDescritor(descritor);
  const todas = await db
    .select({ id: clientes.id, descritor: clientes.biometriaDescritor })
    .from(clientes)
    .where(and(eq(clientes.ativo, true), isNotNull(clientes.biometriaDescritor)));
  const ordenadas = todas
    .filter((c) => c.descritor?.length === DESCRITOR_TAMANHO)
    .map((c) => ({ clienteId: c.id, distancia: distancia(d, c.descritor!) }))
    .sort((a, b) => a.distancia - b.distancia);
  const [melhor, segunda] = ordenadas;
  if (!melhor || melhor.distancia > LIMIAR_ROSTO) return null;
  if (segunda && segunda.distancia - melhor.distancia < MARGEM_ROSTO) return null;
  return melhor;
}

// ---------- Aula do momento ----------

/** Janela do check-in: de 45 min antes do início até o fim da aula. */
export const ANTECEDENCIA_MIN = 45;

export const agoraMinutosSP = () =>
  minutos(
    new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
      new Date(),
    ),
  );

type AulaDoMomento = { horarioId: string; turmaNome: string; inicio: string; forma: string | null };

export async function aulaDoMomento(db: Db, clienteId: string, data: string, agoraMin: number): Promise<AulaDoMomento | null> {
  const dia = diaDaSemana(data);
  const daMatricula = await db
    .select({
      horarioId: turmaHorarios.id,
      turmaId: turmas.id,
      turmaNome: turmas.nome,
      inicio: turmaHorarios.inicio,
      fim: turmaHorarios.fim,
      forma: matriculas.formaPagamento,
    })
    .from(matriculas)
    .innerJoin(turmas, eq(turmas.id, matriculas.turmaId))
    .innerJoin(turmaHorarios, eq(turmaHorarios.turmaId, turmas.id))
    .where(and(eq(matriculas.clienteId, clienteId), eq(turmas.ativa, true), eq(turmaHorarios.diaSemana, dia), ativaEm(data)));
  const daReposicao = await db
    .select({
      horarioId: turmaHorarios.id,
      turmaId: turmas.id,
      turmaNome: turmas.nome,
      inicio: turmaHorarios.inicio,
      fim: turmaHorarios.fim,
      forma: sql<string | null>`NULL`,
    })
    .from(reposicoes)
    .innerJoin(aulas, eq(aulas.id, reposicoes.aulaId))
    .innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
    .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(and(eq(reposicoes.clienteId, clienteId), eq(aulas.data, data)));

  const candidatas = [...daMatricula, ...daReposicao]
    .filter((h) => agoraMin >= minutos(h.inicio) - ANTECEDENCIA_MIN && agoraMin <= minutos(h.fim))
    .sort((a, b) => Math.abs(agoraMin - minutos(a.inicio)) - Math.abs(agoraMin - minutos(b.inicio)));
  for (const h of candidatas) {
    if (await semAula(db, h.turmaId, data)) continue;
    return { horarioId: h.horarioId, turmaNome: h.turmaNome, inicio: h.inicio, forma: h.forma };
  }
  return null;
}

async function plataformaVigente(db: Db, clienteId: string, data: string): Promise<Plataforma | null> {
  const [m] = await db
    .select({ forma: matriculas.formaPagamento })
    .from(matriculas)
    .where(and(eq(matriculas.clienteId, clienteId), ativaEm(data), inArray(matriculas.formaPagamento, ["gympass", "totalpass"])))
    .orderBy(asc(matriculas.inicio))
    .limit(1);
  return (m?.forma as Plataforma | undefined) ?? null;
}

// ---------- Check-in ----------

export type StatusPlataforma = "aguardando_app" | "validado" | "erro" | "sem_credenciais";

export type ResultadoCheckin = {
  checkinId: string;
  primeiroNome: string;
  aula: { turmaNome: string; inicio: string } | null;
  repetido: boolean;
  plataforma: Plataforma | null;
  plataformaStatus: StatusPlataforma | null;
};

type Entrada = { clienteId: string; origem: "rosto" | "manual"; registradoPor: string };

export async function fazerCheckin(db: Db, e: Entrada, plat: Plataformas = plataformasReais): Promise<ResultadoCheckin> {
  const [c] = await db
    .select({ nome: clientes.nome, ativo: clientes.ativo })
    .from(clientes)
    .where(eq(clientes.id, e.clienteId));
  if (!c || !c.ativo) throw new Error("Cliente não encontrado");

  const data = hojeISO();
  const aula = await aulaDoMomento(db, e.clienteId, data, agoraMinutosSP());
  let aulaId: string | null = null;
  if (aula) {
    await marcarPresenca(db, { horarioId: aula.horarioId, data, clienteId: e.clienteId, status: "presente", registradoPor: e.registradoPor });
    const [a] = await db.select({ id: aulas.id }).from(aulas).where(and(eq(aulas.horarioId, aula.horarioId), eq(aulas.data, data)));
    aulaId = a.id;
  }
  const plataforma =
    aula?.forma === "gympass" || aula?.forma === "totalpass" ? aula.forma : await plataformaVigente(db, e.clienteId, data);

  const [novo] = await db
    .insert(checkins)
    .values({
      clienteId: e.clienteId,
      data,
      aulaId,
      origem: e.origem,
      plataforma,
      plataformaStatus: plataforma ? "aguardando_app" : null,
      registradoPor: e.registradoPor,
    })
    .onConflictDoNothing()
    .returning({ id: checkins.id });
  const [registro] = novo
    ? [{ id: novo.id, plataformaStatus: plataforma ? ("aguardando_app" as StatusPlataforma) : null }]
    : await db
        .select({ id: checkins.id, plataformaStatus: checkins.plataformaStatus })
        .from(checkins)
        .where(
          and(eq(checkins.clienteId, e.clienteId), eq(checkins.data, data), aulaId ? eq(checkins.aulaId, aulaId) : isNull(checkins.aulaId)),
        );

  let status = registro.plataformaStatus as StatusPlataforma | null;
  if (plataforma && status !== "validado") status = await validarCheckin(db, registro.id, plat);

  return {
    checkinId: registro.id,
    primeiroNome: c.nome.split(/\s+/)[0],
    aula: aula ? { turmaNome: aula.turmaNome, inicio: aula.inicio } : null,
    repetido: !novo,
    plataforma,
    plataformaStatus: status,
  };
}

/** Check-ins do app ainda válidos: recebidos nas últimas 3 horas e não expirados. */
const JANELA_APP_MS = 3 * 60 * 60 * 1000;

async function marcar(db: Db, checkinId: string, status: StatusPlataforma, detalhe: string | null) {
  await db.update(checkins).set({ plataformaStatus: status, plataformaDetalhe: detalhe }).where(eq(checkins.id, checkinId));
  return status;
}

/** Tenta casar o check-in da clínica com um check-in feito no app e validá-lo na plataforma. */
export async function validarCheckin(db: Db, checkinId: string, plat: Plataformas = plataformasReais): Promise<StatusPlataforma> {
  const [ck] = await db
    .select({ plataforma: checkins.plataforma, gympassId: clientes.gympassId, cpf: clientes.cpf })
    .from(checkins)
    .innerJoin(clientes, eq(clientes.id, checkins.clienteId))
    .where(eq(checkins.id, checkinId));
  const plataforma = ck?.plataforma as Plataforma | null;
  if (!plataforma) throw new Error("Check-in sem plataforma");

  const chave = plataforma === "gympass" ? ck.gympassId : ck.cpf;
  if (!chave) return marcar(db, checkinId, "erro", plataforma === "gympass" ? "Cadastro sem Gympass ID" : "Cadastro sem CPF");
  if (!plat.configurada(plataforma)) return marcar(db, checkinId, "sem_credenciais", null);

  const agora = new Date();
  return db.transaction(async (tx) => {
    // SKIP LOCKED: se o webhook e o tablet tentarem ao mesmo tempo, só um valida.
    const [pendente] = await tx
      .select()
      .from(checkinsPlataforma)
      .where(
        and(
          eq(checkinsPlataforma.plataforma, plataforma),
          eq(checkinsPlataforma.chave, chave),
          isNull(checkinsPlataforma.validadoEm),
          gte(checkinsPlataforma.recebidoEm, new Date(agora.getTime() - JANELA_APP_MS)),
          or(isNull(checkinsPlataforma.expiraEm), gte(checkinsPlataforma.expiraEm, agora)),
        ),
      )
      .orderBy(desc(checkinsPlataforma.recebidoEm))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!pendente) return marcar(tx as unknown as Db, checkinId, "aguardando_app", null);

    const r =
      plataforma === "gympass"
        ? await plat.validarGympass(chave)
        : pendente.confirmacaoUrl
          ? await plat.confirmarTotalpass(pendente.confirmacaoUrl)
          : ({ ok: false, detalhe: "Check-in do TotalPass sem endereço de confirmação" } as const);
    if (!r.ok) return marcar(tx as unknown as Db, checkinId, "erro", r.detalhe);
    await tx
      .update(checkinsPlataforma)
      .set({ validadoEm: new Date(), checkinId })
      .where(eq(checkinsPlataforma.id, pendente.id));
    return marcar(tx as unknown as Db, checkinId, "validado", null);
  });
}

export type CheckinRecebido = {
  plataforma: Plataforma;
  chave: string;
  confirmacaoUrl?: string | null;
  expiraEm?: Date | null;
  payload: unknown;
};

/**
 * Check-in feito no app (webhook). Se a aluna já passou pelo tablet hoje e o check-in dela
 * está esperando o app, valida na hora.
 */
export async function registrarCheckinPlataforma(db: Db, r: CheckinRecebido, plat: Plataformas = plataformasReais): Promise<void> {
  await db.insert(checkinsPlataforma).values({
    plataforma: r.plataforma,
    chave: r.chave,
    confirmacaoUrl: r.confirmacaoUrl ?? null,
    expiraEm: r.expiraEm ?? null,
    payload: r.payload,
  });
  const daAluna = r.plataforma === "gympass" ? eq(clientes.gympassId, r.chave) : eq(clientes.cpf, r.chave);
  const [ck] = await db
    .select({ id: checkins.id })
    .from(checkins)
    .innerJoin(clientes, eq(clientes.id, checkins.clienteId))
    .where(
      and(
        daAluna,
        eq(checkins.data, hojeISO()),
        eq(checkins.plataforma, r.plataforma),
        inArray(checkins.plataformaStatus, ["aguardando_app", "erro"]),
      ),
    )
    .orderBy(desc(checkins.em))
    .limit(1);
  if (ck) await validarCheckin(db, ck.id, plat);
}

export type CheckinDoDia = {
  id: string;
  clienteId: string;
  nome: string;
  em: Date;
  origem: string;
  turmaNome: string | null;
  inicio: string | null;
  plataforma: Plataforma | null;
  plataformaStatus: StatusPlataforma | null;
  plataformaDetalhe: string | null;
};

export async function checkinsDoDia(db: Db, data: string): Promise<CheckinDoDia[]> {
  const r = await db
    .select({
      id: checkins.id,
      clienteId: checkins.clienteId,
      nome: clientes.nome,
      em: checkins.em,
      origem: checkins.origem,
      turmaNome: turmas.nome,
      inicio: turmaHorarios.inicio,
      plataforma: checkins.plataforma,
      plataformaStatus: checkins.plataformaStatus,
      plataformaDetalhe: checkins.plataformaDetalhe,
    })
    .from(checkins)
    .innerJoin(clientes, eq(clientes.id, checkins.clienteId))
    .leftJoin(aulas, eq(aulas.id, checkins.aulaId))
    .leftJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId))
    .leftJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
    .where(eq(checkins.data, data))
    .orderBy(desc(checkins.em));
  return r as CheckinDoDia[];
}
