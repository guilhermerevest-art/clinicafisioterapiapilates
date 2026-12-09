// Exame físico estruturado da avaliação do cliente (Pilates ou Fisio). Sem import de banco:
// o formulário (componente de cliente) também lê este arquivo.

export const TIPOS_AVALIACAO = ["pilates", "fisio"] as const;
export type TipoAvaliacao = (typeof TIPOS_AVALIACAO)[number];
export const ROTULO_TIPO_AVALIACAO: Record<TipoAvaliacao, string> = { pilates: "Pilates", fisio: "Fisioterapia" };

export type CampoExame =
  | { chave: string; rotulo: string; tipo: "numero"; unidade?: string; min: number; max: number }
  | { chave: string; rotulo: string; tipo: "linha" | "texto"; ajuda?: string };
export type SecaoExame = { titulo: string; campos: CampoExame[] };

export const SECOES_EXAME: SecaoExame[] = [
  {
    titulo: "Sinais vitais e medidas",
    campos: [
      { chave: "pa", rotulo: "Pressão arterial", tipo: "linha", ajuda: "Ex.: 120/80" },
      { chave: "fc", rotulo: "Frequência cardíaca", tipo: "numero", unidade: "bpm", min: 20, max: 250 },
      { chave: "spo2", rotulo: "Saturação", tipo: "numero", unidade: "%", min: 50, max: 100 },
      { chave: "peso", rotulo: "Peso", tipo: "numero", unidade: "kg", min: 2, max: 400 },
      { chave: "altura", rotulo: "Altura", tipo: "numero", unidade: "cm", min: 40, max: 250 },
    ],
  },
  {
    titulo: "Dor",
    campos: [
      { chave: "eva", rotulo: "Dor hoje (EVA)", tipo: "numero", unidade: "0 a 10", min: 0, max: 10 },
      { chave: "dorLocal", rotulo: "Onde dói", tipo: "linha" },
    ],
  },
  {
    titulo: "Avaliação postural",
    campos: [
      { chave: "posturaAnterior", rotulo: "Vista anterior", tipo: "texto" },
      { chave: "posturaLateral", rotulo: "Vista lateral", tipo: "texto" },
      { chave: "posturaPosterior", rotulo: "Vista posterior", tipo: "texto" },
    ],
  },
  {
    titulo: "Exame físico",
    campos: [
      { chave: "palpacao", rotulo: "Inspeção e palpação", tipo: "texto" },
      { chave: "adm", rotulo: "Amplitude de movimento", tipo: "texto" },
      { chave: "forca", rotulo: "Força muscular", tipo: "texto" },
      { chave: "flexibilidade", rotulo: "Flexibilidade", tipo: "texto" },
      { chave: "equilibrio", rotulo: "Equilíbrio, marcha e coordenação", tipo: "texto" },
      { chave: "respiracao", rotulo: "Padrão respiratório e core", tipo: "texto" },
      { chave: "testesEspeciais", rotulo: "Testes especiais", tipo: "texto", ajuda: "Teste e resultado (ex.: Lasègue positivo à direita)." },
    ],
  },
  {
    titulo: "Conclusão",
    campos: [
      { chave: "diagnostico", rotulo: "Diagnóstico cinésio-funcional", tipo: "texto" },
      { chave: "plano", rotulo: "Plano de tratamento ou de aulas", tipo: "texto" },
      { chave: "frequencia", rotulo: "Frequência sugerida", tipo: "linha", ajuda: "Ex.: 2x por semana" },
    ],
  },
];

export const CAMPOS_EXAME = SECOES_EXAME.flatMap((s) => s.campos);

/** IMC com peso (kg) e altura (cm), arredondado em 1 casa; null se faltar um dos dois. */
export function imc(exame: Record<string, string | number> | null | undefined): number | null {
  const p = Number(exame?.peso);
  const a = Number(exame?.altura) / 100;
  if (!p || !a) return null;
  return Math.round((p / (a * a)) * 10) / 10;
}
