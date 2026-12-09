import { and, between, eq, isNull, ne } from "drizzle-orm";
import type { Db } from "@/db";
import { atendimentos, diasSemAula, turmaHorarios, turmas } from "@/db/schema";
import { expediente } from "./configuracoes";
import { agoraHHMM, dataReal, diaDaSemana, hojeISO, minutos, paraHHMM, somarDias } from "./datas";
import { DURACOES } from "./atendimentos";
import { semAula } from "./feriados";

export const PASSO_MIN = 30;
const MAX_DIAS = 31;

type Vaga = { data: string; inicio: string; fim: string };

export async function horariosVagos(
  db: Db,
  opts: { profissionalId: string; duracaoMin: number; de: string; ate: string; hoje?: string; agora?: string },
): Promise<Vaga[]> {
  const { profissionalId, duracaoMin, de, ate } = opts;
  if (!DURACOES.includes(duracaoMin)) throw new Error("Duração inválida");
  if (!dataReal(de) || !dataReal(ate) || de > ate || somarDias(de, MAX_DIAS - 1) < ate) throw new Error("Período inválido");
  const hoje = opts.hoje ?? hojeISO();
  const agora = opts.agora ?? agoraHHMM();

  const exp = await expediente(db);
  // Três consultas para o período todo; o resto é filtro em memória.
  const [ocupados, aulas, geral] = await Promise.all([
    db
      .select({ data: atendimentos.data, inicio: atendimentos.inicio, fim: atendimentos.fim })
      .from(atendimentos)
      .where(and(eq(atendimentos.profissionalId, profissionalId), ne(atendimentos.status, "cancelado"), between(atendimentos.data, de, ate))),
    db
      .select({ turmaId: turmas.id, diaSemana: turmaHorarios.diaSemana, inicio: turmaHorarios.inicio, fim: turmaHorarios.fim })
      .from(turmaHorarios)
      .innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId))
      .where(and(eq(turmas.professoraId, profissionalId), eq(turmas.ativa, true))),
    db.select({ data: diasSemAula.data }).from(diasSemAula).where(and(isNull(diasSemAula.turmaId), between(diasSemAula.data, de, ate))),
  ]);
  const fechados = new Set(geral.map((g) => g.data));

  const vagas: Vaga[] = [];
  for (let data = de; data <= ate; data = somarDias(data, 1)) {
    const dia = diaDaSemana(data);
    if (data < hoje || !exp.dias.includes(dia) || fechados.has(data)) continue;
    const ocupado: { inicio: string; fim: string }[] = ocupados.filter((o) => o.data === data);
    for (const a of aulas.filter((x) => x.diaSemana === dia)) {
      if (!(await semAula(db, a.turmaId, data))) ocupado.push(a);
    }
    for (let ini = minutos(exp.abre); ini + duracaoMin <= minutos(exp.fecha); ini += PASSO_MIN) {
      const inicio = paraHHMM(ini);
      const fim = paraHHMM(ini + duracaoMin);
      if (data === hoje && inicio <= agora) continue;
      if (ocupado.some((o) => o.inicio < fim && o.fim > inicio)) continue;
      vagas.push({ data, inicio, fim });
    }
  }
  return vagas;
}
