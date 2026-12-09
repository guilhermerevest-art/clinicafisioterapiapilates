const FORMATO = /^(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;

/** "1.200,50" → 120050. Vazio, negativo, letras ou mais de 2 casas → null. */
export function centavos(texto: string): number | null {
  const m = FORMATO.exec(texto.trim());
  if (!m) return null;
  const reais = Number(m[1].replaceAll(".", ""));
  const c = Number((m[2] ?? "").padEnd(2, "0"));
  const total = reais * 100 + c;
  return Number.isSafeInteger(total) && total <= 2147483647 ? total : null; // int4 do Postgres
}

const fmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const reais = (c: number): string => fmt.format(c / 100).replace(/\s/g, " ");
