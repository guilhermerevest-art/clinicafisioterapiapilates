// Valores enviados, para reexibir o formulário após erro. Nunca inclui a senha.
export function valoresDe(f: FormData): Record<string, string[]> {
  const v: Record<string, string[]> = {};
  for (const k of new Set(f.keys())) {
    if (k === "senha" || k.startsWith("$ACTION")) continue;
    v[k] = f.getAll(k).map(String);
  }
  return v;
}
