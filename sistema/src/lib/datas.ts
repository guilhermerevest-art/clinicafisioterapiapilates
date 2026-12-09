import { z } from "zod";

export const hojeISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

// Round-trip rejeita datas impossíveis como 2023-02-30.
export const dataReal = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

// Meio-dia UTC: o dia da semana de uma data pura não depende de fuso.
const utc = (data: string) => new Date(`${data}T12:00:00Z`);

/** 1 = segunda … 7 = domingo. */
export const diaDaSemana = (data: string) => utc(data).getUTCDay() || 7;

export function somarDias(data: string, n: number): string {
  const d = utc(data);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const segundaDaSemana = (data: string) => somarDias(data, 1 - diaDaSemana(data));

export const dataISO = (msg: string) => z.string({ error: msg }).refine(dataReal, msg);

const fmtSemana = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" });
const fmtDiaMes = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });

/** "quarta, 09/12" */
export const dataPorExtenso = (data: string) =>
  `${fmtSemana.format(utc(data)).replace("-feira", "")}, ${fmtDiaMes.format(utc(data))}`;

/** "07:30" → 450 */
export const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** 450 → "07:30" */
export const paraHHMM = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** "09/12/2026" */
export const dataBR = (data: string) => data.split("-").reverse().join("/");

const fmtHora = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Hora atual em São Paulo, "HH:MM" (meia-noite = "00:00"). */
export const agoraHHMM = () => fmtHora.format(new Date());

const fmtDataHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});

/** Instante em São Paulo: "09/12/2026, 14:30". */
export const dataHoraBR = (d: Date) => fmtDataHora.format(d);
