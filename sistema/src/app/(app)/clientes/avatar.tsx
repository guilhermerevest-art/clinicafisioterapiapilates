const iniciais = (nome: string) => {
  const p = nome.trim().split(/\s+/);
  return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
};

export const urlDaFoto = (clienteId: string, fotoEm: Date) => `/api/clientes/${clienteId}/foto?v=${fotoEm.getTime()}`;

// Decorativo (alt=""): o nome sempre aparece ao lado.
export function Avatar({
  clienteId,
  nome,
  temFoto,
  fotoEm,
  tamanho,
}: {
  clienteId: string;
  nome: string;
  temFoto: boolean;
  fotoEm: Date | null;
  tamanho: number;
}) {
  const estilo = { width: tamanho, height: tamanho };
  if (temFoto && fotoEm) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- foto privada: next/image a passaria pelo otimizador/cache do servidor
      <img
        src={urlDaFoto(clienteId, fotoEm)}
        alt=""
        width={tamanho}
        height={tamanho}
        loading="lazy"
        style={estilo}
        className="shrink-0 rounded-full object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden
      style={{ ...estilo, fontSize: tamanho * 0.4 }}
      className="flex shrink-0 items-center justify-center rounded-full bg-dourado/20 font-medium text-tinta"
    >
      {iniciais(nome)}
    </span>
  );
}
