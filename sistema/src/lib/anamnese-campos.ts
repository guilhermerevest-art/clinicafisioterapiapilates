// Definição da anamnese estruturada: uma lista só, usada pelo formulário, pela validação e pela leitura.
// Sem import de banco: o formulário (componente de cliente) também lê este arquivo.

export type TipoCampo = "texto" | "linha" | "escolha" | "eva";
export type CampoAnamnese = {
  chave: string;
  rotulo: string;
  tipo: TipoCampo;
  opcoes?: readonly string[];
  ajuda?: string;
};
export type SecaoAnamnese = { titulo: string; campos: CampoAnamnese[] };

export const CONDICOES = [
  "Hipertensão",
  "Diabetes",
  "Doença cardíaca",
  "Marcapasso ou stent",
  "Asma ou doença respiratória",
  "Osteoporose ou osteopenia",
  "Artrose",
  "Hérnia de disco",
  "Escoliose",
  "Labirintite ou tontura",
  "Epilepsia ou convulsão",
  "Trombose ou varizes",
  "Câncer (atual ou tratado)",
  "Doença reumática",
  "Fibromialgia",
  "Doença da tireoide",
  "Ansiedade ou depressão",
  "Incontinência urinária",
  "Prótese ou pino",
] as const;

const SIM_NAO = ["Não", "Sim"] as const;

export const SECOES_ANAMNESE: SecaoAnamnese[] = [
  {
    titulo: "Queixa e objetivo",
    campos: [
      { chave: "queixaPrincipal", rotulo: "Queixa principal", tipo: "texto", ajuda: "O que trouxe o cliente, nas palavras dele." },
      { chave: "inicioQueixa", rotulo: "Desde quando", tipo: "linha" },
      { chave: "historiaAtual", rotulo: "Como começou e como evoluiu", tipo: "texto" },
      { chave: "diagnosticoMedico", rotulo: "Diagnóstico médico", tipo: "linha" },
      { chave: "encaminhadoPor", rotulo: "Encaminhado por", tipo: "linha", ajuda: "Médico, indicação, internet…" },
      { chave: "objetivos", rotulo: "Objetivos do cliente", tipo: "texto" },
    ],
  },
  {
    titulo: "Dor",
    campos: [
      { chave: "dorIntensidade", rotulo: "Intensidade da dor (EVA 0 a 10)", tipo: "eva" },
      { chave: "dorLocal", rotulo: "Onde dói", tipo: "linha" },
      { chave: "dorTipo", rotulo: "Como é a dor", tipo: "linha", ajuda: "Pontada, queimação, choque, peso, formigamento…" },
      { chave: "dorPiora", rotulo: "O que piora", tipo: "linha" },
      { chave: "dorMelhora", rotulo: "O que melhora", tipo: "linha" },
      { chave: "dorHorario", rotulo: "Quando dói mais", tipo: "linha", ajuda: "Ao acordar, fim do dia, à noite, ao movimentar…" },
    ],
  },
  {
    titulo: "Saúde",
    campos: [
      { chave: "condicoesOutras", rotulo: "Outras doenças ou detalhes", tipo: "texto" },
      { chave: "gestante", rotulo: "Gestante", tipo: "escolha", opcoes: ["Não", "Sim", "Pós-parto (até 1 ano)"] },
      { chave: "gestacaoDetalhe", rotulo: "Semanas de gestação ou tempo de pós-parto", tipo: "linha" },
      { chave: "cirurgias", rotulo: "Cirurgias (qual e quando)", tipo: "texto" },
      { chave: "lesoes", rotulo: "Fraturas, entorses e lesões", tipo: "texto" },
      { chave: "medicamentos", rotulo: "Medicamentos em uso", tipo: "texto" },
      { chave: "alergias", rotulo: "Alergias", tipo: "linha" },
      { chave: "exames", rotulo: "Exames recentes (imagem, laboratório)", tipo: "texto" },
      { chave: "historicoFamiliar", rotulo: "Doenças na família", tipo: "linha" },
      { chave: "tratamentosAnteriores", rotulo: "Tratamentos anteriores (fisio, Pilates, outros)", tipo: "texto" },
    ],
  },
  {
    titulo: "Hábitos e rotina",
    campos: [
      { chave: "profissao", rotulo: "Profissão", tipo: "linha" },
      { chave: "posturaTrabalho", rotulo: "Postura no trabalho", tipo: "escolha", opcoes: ["Sentado", "Em pé", "Alterna", "Carrega peso", "Não trabalha fora"] },
      { chave: "atividadeFisica", rotulo: "Atividade física (qual e quantas vezes)", tipo: "linha" },
      { chave: "sono", rotulo: "Sono", tipo: "escolha", opcoes: ["Bom", "Regular", "Ruim"] },
      { chave: "sonoHoras", rotulo: "Horas de sono por noite", tipo: "linha" },
      { chave: "tabagismo", rotulo: "Fuma", tipo: "escolha", opcoes: ["Não", "Sim", "Ex-fumante"] },
      { chave: "alcool", rotulo: "Bebida alcoólica", tipo: "escolha", opcoes: ["Não", "Socialmente", "Frequente"] },
      { chave: "estresse", rotulo: "Nível de estresse", tipo: "escolha", opcoes: ["Baixo", "Médio", "Alto"] },
    ],
  },
  {
    titulo: "Para as aulas e sessões",
    campos: [
      { chave: "experienciaPilates", rotulo: "Já fez Pilates", tipo: "escolha", opcoes: SIM_NAO },
      { chave: "liberacaoMedica", rotulo: "Liberação médica", tipo: "escolha", opcoes: ["Não precisa", "Tem", "Pendente"] },
      { chave: "restricoes", rotulo: "Restrições e cuidados", tipo: "texto", ajuda: "Aparece em destaque no topo da anamnese." },
      { chave: "observacoes", rotulo: "Observações", tipo: "texto" },
    ],
  },
];

export const CAMPOS_ANAMNESE = SECOES_ANAMNESE.flatMap((s) => s.campos);

/** Dados de uma versão: textos por chave, a dor como número e as condições como lista. */
export type DadosAnamnese = Record<string, string | number | string[]>;

export function textoDoCampo(d: DadosAnamnese, chave: string): string {
  const v = d[chave];
  if (v === undefined || v === null || v === "") return "";
  return Array.isArray(v) ? v.join(", ") : String(v);
}

/** Pontos de atenção para quem atende: restrições, condições marcadas, gestação, dor forte e liberação pendente. */
export function alertasDaAnamnese(d: DadosAnamnese): string[] {
  const a: string[] = [];
  const cond = Array.isArray(d.condicoes) ? d.condicoes : [];
  if (cond.length) a.push(cond.join(", "));
  if (d.gestante === "Sim") a.push(`Gestante${d.gestacaoDetalhe ? ` (${d.gestacaoDetalhe})` : ""}`);
  if (d.gestante === "Pós-parto (até 1 ano)") a.push(`Pós-parto${d.gestacaoDetalhe ? ` (${d.gestacaoDetalhe})` : ""}`);
  if (typeof d.dorIntensidade === "number" && d.dorIntensidade >= 7) a.push(`Dor forte (EVA ${d.dorIntensidade})`);
  if (d.liberacaoMedica === "Pendente") a.push("Liberação médica pendente");
  if (typeof d.restricoes === "string" && d.restricoes) a.push(d.restricoes);
  return a;
}
