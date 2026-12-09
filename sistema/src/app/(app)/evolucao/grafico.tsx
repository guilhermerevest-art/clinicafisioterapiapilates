import { dataBR } from "@/lib/datas";
import type { Serie } from "@/lib/evolucao";

const fmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** Linha simples por teste. Sem cores de "bom/ruim": o gráfico só mostra o registro, sem juízo de resultado. */
export function Grafico({ serie }: { serie: Serie }) {
  const L = 300;
  const A = 110;
  const m = { x: 12, y: 18 };
  const vs = serie.pontos.map((p) => p.valor);
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const faixa = max - min || 1;
  const xs = serie.pontos.map((_, i) => m.x + (i * (L - 2 * m.x)) / Math.max(1, serie.pontos.length - 1));
  const ys = serie.pontos.map((p) => A - m.y - ((p.valor - min) / faixa) * (A - 2 * m.y));
  const un = serie.unidade ? ` ${serie.unidade}` : "";
  const primeiro = serie.pontos[0];
  const ultimo = serie.pontos[serie.pontos.length - 1];
  return (
    <figure className="cartao p-4 break-inside-avoid">
      <figcaption className="text-sm font-medium">{serie.nome}</figcaption>
      <svg
        viewBox={`0 0 ${L} ${A}`}
        className="mt-2 h-auto w-full"
        role="img"
        aria-label={`${serie.nome}: ${serie.pontos.map((p) => `${dataBR(p.data)} ${fmt.format(p.valor)}${un}`).join("; ")}`}
      >
        <polyline points={xs.map((x, i) => `${x},${ys[i]}`).join(" ")} fill="none" className="stroke-dourado-escuro" strokeWidth={2} />
        {xs.map((x, i) => (
          <g key={i}>
            <circle cx={x} cy={ys[i]} r={3.5} className="fill-dourado-escuro" />
            <text x={x} y={ys[i] - 7} textAnchor={i === 0 ? "start" : i === xs.length - 1 ? "end" : "middle"} className="fill-tinta text-[10px]">
              {fmt.format(serie.pontos[i].valor)}
            </text>
          </g>
        ))}
      </svg>
      <p className="texto-suave mt-1 flex justify-between tabular-nums">
        <span>{dataBR(primeiro.data)}</span>
        <span>{dataBR(ultimo.data)}</span>
      </p>
    </figure>
  );
}
