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
