// Corrida entre dois cadastros com o mesmo valor único: o índice barra (23505), também aninhado em cause.
export const violacaoUnica = (e: unknown): boolean => {
  const c = e as { code?: string; cause?: unknown } | null;
  return c?.code === "23505" || (!!c?.cause && violacaoUnica(c.cause));
};

// Loga só campos seguros: message/params/stack de erros do Drizzle trazem CPF, anamnese e hashes.
export function logarErro(contexto: string, e: unknown) {
  const x = e as { name?: string; code?: string; cause?: { code?: string } } | null;
  console.error(contexto, { name: x?.name, code: x?.cause?.code ?? x?.code });
}
