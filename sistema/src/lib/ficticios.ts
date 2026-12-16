import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, eq, gte, isNull, like, lte, sql } from "drizzle-orm";
import type { Db } from "@/db";
import {
  acessosProntuario,
  atendimentos,
  aulas,
  anamneses,
  avaliacoesFuncionais,
  categoriasDespesa,
  checkins,
  clientes,
  cobrancas,
  consentimentos,
  contatosFalta,
  despesas,
  despesasRecorrentes,
  diasSemAula,
  frasesProntas,
  listaEspera,
  matriculas,
  medidasAvaliacao,
  pacotes,
  pagamentoCobrancas,
  pagamentos,
  planos,
  planosCliente,
  presencas,
  registrosProntuario,
  regrasComissao,
  reposicoes,
  testesCatalogo,
  turmaHorarios,
  turmas,
  usuarios,
} from "@/db/schema";
import { agoraHHMM, diaDaSemana, hojeISO, somarDias } from "./datas";
import { feriadosNacionais } from "./feriados";
import { proximoMes } from "./cobrancas";
import { rotuloMes, vencimentoNaCompetencia } from "./planos";
import { hashSenha } from "./senha";
import { semAcento } from "./texto";

/**
 * Massa de dados fictícios para testar o sistema (de 30 dias atrás a 30 dias à frente).
 *
 * Como tudo fica marcado, para poder ser apagado depois sem tocar nos dados reais:
 * - clientes e profissionais: e-mail @exemplo.test (domínio reservado, nunca existe de verdade);
 * - turmas: da professora fictícia; atendimentos, cobranças, pagamentos etc.: do cliente ou profissional fictício;
 * - planos do catálogo, contas fixas e despesas: "(fictício)" no nome/descrição ou na observação.
 *
 * Segurança: clientes com aceitaWhatsapp = false (nenhum lembrete, aviso ou cobrança sai pelo WhatsApp),
 * telefone com DDD 00 (não existe), nenhum id do Asaas, planos do catálogo inativos (não mudam o preço
 * avulso da clínica) e profissionais com senha aleatória descartada (ninguém entra com elas).
 */
export const DOMINIO_FICTICIO = "exemplo.test";
export const MARCA = "(fictício)";
const OBS = `${MARCA} Dado de teste gerado pelo script de dados fictícios.`;

// ---------- Sorteio reproduzível ----------

function gerador(semente: number) {
  let s = semente >>> 0;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    r,
    int: (min: number, max: number) => min + Math.floor(r() * (max - min + 1)),
    item: <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)],
    chance: (p: number) => r() < p,
  };
}

const quando = (data: string, hhmm = "12:00") => new Date(`${data}T${hhmm}:00-03:00`);

// ---------- Nomes ----------

const NOMES_F = [
  "Ana Paula", "Beatriz", "Camila", "Daniela", "Eduarda", "Fernanda", "Gabriela", "Helena", "Isabela", "Juliana",
  "Larissa", "Mariana", "Natália", "Patrícia", "Renata", "Sabrina", "Tatiane", "Vanessa", "Aline", "Bruna",
  "Carolina", "Débora", "Elaine", "Flávia", "Giovana", "Lívia", "Luciana", "Márcia", "Priscila", "Rafaela",
];
const NOMES_M = ["Carlos", "Diego", "Eduardo", "Fábio", "Gustavo", "Henrique", "João Pedro", "Lucas", "Marcelo", "Rodrigo"];
const SOBRENOMES = [
  "Silva", "Santos", "Oliveira", "Souza", "Rodrigues", "Ferreira", "Alves", "Pereira", "Lima", "Gomes",
  "Costa", "Ribeiro", "Martins", "Carvalho", "Almeida", "Lopes", "Soares", "Fernandes", "Vieira", "Barbosa",
  "Rocha", "Dias", "Nascimento", "Andrade", "Moreira", "Nunes", "Marques", "Machado", "Mendes", "Freitas",
];

const QUEIXAS = [
  ["Dor lombar há 3 meses, piora ao ficar sentada", "Lombalgia mecânica inespecífica"],
  ["Dor no ombro direito ao elevar o braço", "Síndrome do impacto do ombro direito"],
  ["Dor no joelho esquerdo ao subir escadas", "Síndrome da dor femoropatelar à esquerda"],
  ["Pós-operatório de reconstrução do LCA (8 semanas)", "Pós-operatório de LCA, joelho direito"],
  ["Dor cervical e cefaleia no fim do dia", "Cervicalgia tensional"],
  ["Entorse de tornozelo há 3 semanas, ainda com inchaço", "Entorse lateral de tornozelo, grau II"],
  ["Dor no calcanhar ao levantar pela manhã", "Fascite plantar"],
  ["Formigamento na mão direita à noite", "Síndrome do túnel do carpo, leve"],
];
const EVOLUCOES = [
  "Paciente relata melhora da dor (EVA 4/10). Realizados mobilização articular, alongamentos e fortalecimento de core. Boa tolerância.",
  "Sem queixas novas. Progressão de carga nos exercícios de fortalecimento. Orientada a manter os exercícios em casa.",
  "Relata dor leve após atividade no fim de semana (EVA 5/10). Liberação miofascial, TENS por 20 min e exercícios ativos.",
  "Boa evolução da amplitude de movimento. Treino de propriocepção e equilíbrio unipodal. Sem dor durante a sessão.",
  "Dor 2/10. Mantido o plano. Exercícios funcionais com elástico e treino de marcha. Paciente motivada.",
  "Chegou com rigidez matinal. Terapia manual, alongamento e crioterapia ao final. Reforçadas orientações posturais.",
];
const FRASES = [
  "Paciente sem queixas novas desde a última sessão.",
  "Boa tolerância aos exercícios propostos.",
  "Orientado(a) a manter os exercícios domiciliares.",
  "Realizada crioterapia por 15 minutos ao final da sessão.",
  "Progressão de carga nos exercícios de fortalecimento.",
];

// ---------- Estrutura fixa ----------

// Turmas de Pilates (até 4 alunos). prof: 0 = Camila (fisio e Pilates), 1 = Bianca (só Pilates).
const TURMAS = [
  { nome: "Pilates 7h · seg e qua", prof: 0, dias: [1, 3], inicio: "07:00", fim: "08:00", alunos: 4 },
  { nome: "Pilates 8h · seg e qua", prof: 1, dias: [1, 3], inicio: "08:00", fim: "09:00", alunos: 4 },
  { nome: "Pilates 9h · ter e qui", prof: 1, dias: [2, 4], inicio: "09:00", fim: "10:00", alunos: 4 },
  { nome: "Pilates 17h · seg e qua", prof: 1, dias: [1, 3], inicio: "17:00", fim: "18:00", alunos: 4 },
  { nome: "Pilates 18h · ter e qui", prof: 1, dias: [2, 4], inicio: "18:00", fim: "19:00", alunos: 4 },
  { nome: "Pilates 19h · seg, qua e sex", prof: 1, dias: [1, 3, 5], inicio: "19:00", fim: "20:00", alunos: 3 },
  { nome: "Pilates sábado 9h", prof: 1, dias: [6], inicio: "09:00", fim: "10:00", alunos: 3 },
] as const;

const N_PILATES = TURMAS.reduce((s, t) => s + t.alunos, 0); // 26
const N_FISIO = 12;
const N_ESPERA = 2;
// Horários fixos de fisio da Camila: par de dias × hora (sessão de 45 min).
const PARES_FISIO = [[1, 3], [2, 4]] as const;
const HORAS_FISIO = ["08:00", "09:00", "10:00", "11:00", "14:00", "15:00", "16:00", "17:00"];
const HORAS_CONSULTA = ["12:00", "13:00", "18:00"];

export type ResumoFicticios = Record<string, number>;

export async function existemFicticios(db: Db): Promise<boolean> {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(clientes)
    .where(like(clientes.email, `%@${DOMINIO_FICTICIO}`));
  const [{ u }] = await db
    .select({ u: sql<number>`count(*)::int` })
    .from(usuarios)
    .where(like(usuarios.email, `%@${DOMINIO_FICTICIO}`));
  return n + u > 0;
}

/** Cria a massa de dados. Recusa se já houver dados fictícios (apague antes para recriar). */
export async function criarFicticios(db: Db, hoje = hojeISO(), semente = 20261209, agora = hoje === hojeISO() ? agoraHHMM() : "00:00"): Promise<ResumoFicticios> {
  if (await existemFicticios(db)) throw new Error("Já existem dados fictícios neste banco. Apague antes de criar de novo.");
  const g = gerador(semente);
  const ini = somarDias(hoje, -30);
  const fimJanela = somarDias(hoje, 30);
  const senhaDescartada = await hashSenha(randomBytes(32).toString("hex"));

  // Dias sem aula: feriados nacionais e bloqueios gerais já cadastrados na clínica.
  const anos = [...new Set([ini.slice(0, 4), fimJanela.slice(0, 4)].map(Number))];
  const semAula = new Set(anos.flatMap((a) => feriadosNacionais(a).map((f) => f.data)));
  for (const d of await db
    .select({ data: diasSemAula.data })
    .from(diasSemAula)
    .where(and(isNull(diasSemAula.turmaId), gte(diasSemAula.data, ini), lte(diasSemAula.data, fimJanela))))
    semAula.add(d.data);

  const datas: string[] = [];
  for (let d = ini; d <= fimJanela; d = somarDias(d, 1)) datas.push(d);
  const passado = datas.filter((d) => d <= hoje);
  // Aula ou atendimento que já terminou (hoje conta até a hora em que o script roda).
  const jaPassou = (d: string, fim: string) => d < hoje || (d === hoje && fim <= agora);

  return db.transaction(async (tx) => {
    const n: ResumoFicticios = {};
    const inserir = async <T>(nome: string, tabela: Parameters<typeof tx.insert>[0], linhas: T[]) => {
      for (let i = 0; i < linhas.length; i += 500)
        await tx.insert(tabela).values(linhas.slice(i, i + 500) as never);
      n[nome] = (n[nome] ?? 0) + linhas.length;
    };

    // ---------- Profissionais ----------
    const profs = [
      { id: randomUUID(), nome: "Camila Duarte", email: `camila.duarte@${DOMINIO_FICTICIO}`, crefito: "FICT-0001", papeis: ["fisioterapeuta", "professora"] },
      { id: randomUUID(), nome: "Bianca Moreira", email: `bianca.moreira@${DOMINIO_FICTICIO}`, crefito: "FICT-0002", papeis: ["professora"] },
    ];
    await inserir(
      "usuarios",
      usuarios,
      profs.map((p) => ({ ...p, senhaHash: senhaDescartada, criadoEm: quando(somarDias(hoje, -240)) })),
    );
    const [camila, bianca] = profs;

    // ---------- Clientes ----------
    const total = N_PILATES + N_FISIO + N_ESPERA;
    const usados = new Set<string>();
    const cls = Array.from({ length: total }, (_, i) => {
      const fisio = i >= N_PILATES && i < N_PILATES + N_FISIO;
      const homem = fisio ? g.chance(0.4) : g.chance(0.12);
      const lista = homem ? NOMES_M : NOMES_F;
      const livres = lista.filter((x) => !usados.has(x));
      const primeiro = g.item(livres.length ? livres : lista);
      usados.add(primeiro);
      const s1 = g.item(SOBRENOMES);
      let s2 = g.item(SOBRENOMES);
      while (s2 === s1) s2 = g.item(SOBRENOMES);
      const nome = `${primeiro} ${s1} ${s2}`;
      const partes = semAcento(nome).replace(/[^a-z ]/g, "").split(" ");
      const email = `${partes[0]}.${partes.at(-1)}${i + 1}@${DOMINIO_FICTICIO}`;
      const criado = somarDias(hoje, -g.int(35, 300));
      return {
        id: randomUUID(),
        nome,
        nomeBusca: semAcento(nome),
        nascimento: `${g.int(1956, 2003)}-${String(g.int(1, 12)).padStart(2, "0")}-${String(g.int(1, 28)).padStart(2, "0")}`,
        // DDD 00 não existe: nenhum número real é usado.
        telefone: `55009${String(i + 1).padStart(8, "0")}`,
        email,
        endereco: `Rua ${g.item(["das Acácias", "dos Ipês", "Goiás", "Bahia", "Tiradentes", "XV de Novembro"])}, ${g.int(10, 1900)} · Uberlândia/MG`,
        observacoes: OBS,
        aceitaWhatsapp: false,
        consentimentoEm: quando(criado),
        consentimentoVersao: "2026-12",
        criadoEm: quando(criado),
      };
    });
    await inserir("clientes", clientes, cls);
    // Termo aceito no cadastro e WhatsApp recusado (histórico da LGPD coerente com o cadastro).
    await inserir("consentimentos", consentimentos, cls.flatMap((c) => [
      { clienteId: c.id, tipo: "termo", acao: "aceite", versao: "2026-12", em: c.consentimentoEm },
      { clienteId: c.id, tipo: "whatsapp", acao: "revogacao", em: c.consentimentoEm },
    ]));
    const pilatesCl = cls.slice(0, N_PILATES);
    const fisioCl = [...cls.slice(N_PILATES, N_PILATES + N_FISIO), cls[3], cls[11]]; // 2 alunas de Pilates também fazem fisio
    const esperaCl = cls.slice(N_PILATES + N_FISIO);

    // ---------- Catálogo de planos (inativos: não aparecem para novos contratos nem mudam preço avulso) ----------
    const plano = (nome: string, tipo: string, valor: number, extra: Record<string, unknown> = {}) => ({
      id: randomUUID(), nome: `${nome} ${MARCA}`, tipo, valorCentavos: valor, ativo: false, ...extra,
    });
    const pl = {
      p1: plano("Pilates 1x por semana", "mensalidade_pilates", 18000, { vezesSemana: 1 }),
      p2: plano("Pilates 2x por semana", "mensalidade_pilates", 28000, { vezesSemana: 2 }),
      p3: plano("Pilates 3x por semana", "mensalidade_pilates", 36000, { vezesSemana: 3 }),
      pac: plano("Pacote 10 sessões de fisioterapia", "pacote_fisio", 120000, { sessoes: 10, validadeDias: 90 }),
      cons: plano("Consulta de fisioterapia", "avulso", 18000, { servico: "consulta" }),
      sess: plano("Sessão avulsa de fisioterapia", "avulso", 13000, { servico: "sessao" }),
    };
    await inserir("planos", planos, Object.values(pl));

    // ---------- Turmas, horários e matrículas ----------
    const turmasRows = TURMAS.map((t) => ({ id: randomUUID(), nome: t.nome, professoraId: profs[t.prof].id, capacidade: 4, criadoEm: quando(somarDias(hoje, -240)) }));
    await inserir("turmas", turmas, turmasRows);
    const horarios = TURMAS.flatMap((t, ti) => t.dias.map((dia) => ({ id: randomUUID(), turmaId: turmasRows[ti].id, diaSemana: dia, inicio: t.inicio, fim: t.fim })));
    await inserir("turma_horarios", turmaHorarios, horarios);

    type Mat = { clienteIdx: number; turmaIdx: number; inicio: string; fim: string | null; forma: string };
    const mats: Mat[] = [];
    let k = 0;
    TURMAS.forEach((t, ti) => {
      for (let j = 0; j < t.alunos; j++, k++) {
        const recente = k === 7 || k === 18; // duas alunas novas, entraram há poucos dias
        const inicio = recente ? somarDias(hoje, -g.int(8, 14)) : somarDias(hoje, -g.int(45, 300));
        const forma = k % 9 === 4 ? "gympass" : k % 13 === 6 ? "totalpass" : "mensalidade";
        mats.push({ clienteIdx: k, turmaIdx: ti, inicio, fim: k === 21 ? somarDias(hoje, -12) : null, forma });
      }
    });
    await inserir(
      "matriculas",
      matriculas,
      mats.map((m) => ({ id: randomUUID(), clienteId: cls[m.clienteIdx].id, turmaId: turmasRows[m.turmaIdx].id, inicio: m.inicio, fim: m.fim, formaPagamento: m.forma, criadoEm: quando(m.inicio) })),
    );

    // Lista de espera nas turmas cheias de fim de tarde.
    await inserir("lista_espera", listaEspera, [
      { clienteId: esperaCl[0].id, turmaId: turmasRows[3].id, criadoEm: quando(somarDias(hoje, -9)) },
      { clienteId: esperaCl[1].id, turmaId: turmasRows[4].id, criadoEm: quando(somarDias(hoje, -4)) },
    ]);

    // ---------- Aulas passadas, presenças, reposições e check-ins ----------
    const sumidas = new Set([2, 13]); // faltaram as últimas aulas (aparecem no bloco de faltas do painel)
    const aulasRows: { id: string; horarioId: string; data: string }[] = [];
    const presRows: { aulaId: string; clienteId: string; status: string; registradoPor: string; registradoEm: Date }[] = [];
    const checkRows: (typeof checkins.$inferInsert)[] = [];
    const repRows: (typeof reposicoes.$inferInsert)[] = [];
    const ocupacao = new Map<string, number>(); // aulaId → alunos
    const repostas = new Set<string>(); // "aulaId|clienteId" das reposições encaixadas
    const aulasPorTurma = new Map<number, { id: string; data: string; fim: string }[]>();
    const ultimasDatas = new Map<number, string[]>(); // cliente → datas de aula (para as sumidas)
    for (const m of mats) ultimasDatas.set(m.clienteIdx, []);
    for (const d of passado) {
      if (semAula.has(d)) continue;
      TURMAS.forEach((t, ti) => {
        if (!t.dias.includes(diaDaSemana(d) as never) || !jaPassou(d, t.fim)) return;
        const h = horarios.find((x) => x.turmaId === turmasRows[ti].id && x.diaSemana === diaDaSemana(d))!;
        const aula = { id: randomUUID(), horarioId: h.id, data: d };
        aulasRows.push(aula);
        aulasPorTurma.set(ti, [...(aulasPorTurma.get(ti) ?? []), { id: aula.id, data: d, fim: t.fim }]);
        const ativas = mats.filter((m) => m.turmaIdx === ti && m.inicio <= d && (!m.fim || m.fim >= d));
        ocupacao.set(aula.id, ativas.length);
        for (const m of ativas) ultimasDatas.get(m.clienteIdx)!.push(d);
      });
    }
    // Faltas recentes das "sumidas": as 3 últimas aulas de cada uma.
    const faltasSumidas = new Set<string>();
    for (const idx of sumidas) for (const d of ultimasDatas.get(idx)!.slice(-3)) faltasSumidas.add(`${idx}|${d}`);

    for (const a of aulasRows) {
      const ti = turmasRows.findIndex((t) => t.id === horarios.find((h) => h.id === a.horarioId)!.turmaId);
      const t = TURMAS[ti];
      const ativas = mats.filter((m) => m.turmaIdx === ti && m.inicio <= a.data && (!m.fim || m.fim >= a.data));
      for (const m of ativas) {
        const c = cls[m.clienteIdx];
        const sorte = g.r();
        const status = faltasSumidas.has(`${m.clienteIdx}|${a.data}`) ? "falta" : sorte < 0.84 ? "presente" : sorte < 0.94 ? "falta" : "falta_justificada";
        presRows.push({ aulaId: a.id, clienteId: c.id, status, registradoPor: profs[t.prof].id, registradoEm: quando(a.data, t.fim) });
        if (status === "presente" && a.data >= somarDias(hoje, -14)) {
          const plataforma = m.forma === "mensalidade" ? null : m.forma;
          checkRows.push({
            clienteId: c.id, data: a.data, aulaId: a.id, origem: "manual",
            plataforma, plataformaStatus: plataforma ? "validado" : null,
            registradoPor: profs[t.prof].id, em: quando(a.data, t.inicio),
          });
        }
        if (status === "falta_justificada") {
          const rep = { clienteId: c.id, origemAulaId: a.id, validaAte: somarDias(a.data, 30), aulaId: null as string | null, criadoEm: quando(a.data, t.fim) };
          // Metade já foi reposta numa turma com vaga, até 10 dias depois.
          if (g.chance(0.5)) {
            // Nunca numa aula em que ela já está (matriculada na turma ou com outra reposição lá).
            const matriculadaEm = (ti2: number, d: string) => mats.some((o) => o.clienteIdx === m.clienteIdx && o.turmaIdx === ti2 && o.inicio <= d && (!o.fim || o.fim >= d));
            const destino = [5, 6]
              .flatMap((x) => (aulasPorTurma.get(x) ?? []).map((au) => ({ ...au, ti: x })))
              .find(
                (x) =>
                  x.data > a.data &&
                  x.data <= somarDias(a.data, 10) &&
                  (ocupacao.get(x.id) ?? 0) < 4 &&
                  !matriculadaEm(x.ti, x.data) &&
                  !repostas.has(`${x.id}|${c.id}`),
              );
            if (destino) {
              repostas.add(`${destino.id}|${c.id}`);
              rep.aulaId = destino.id;
              ocupacao.set(destino.id, (ocupacao.get(destino.id) ?? 0) + 1);
              presRows.push({ aulaId: destino.id, clienteId: c.id, status: "presente", registradoPor: bianca.id, registradoEm: quando(destino.data, destino.fim) });
            }
          }
          repRows.push(rep);
        }
      }
    }
    await inserir("aulas", aulas, aulasRows);
    await inserir("presencas", presencas, presRows);
    await inserir("reposicoes", reposicoes, repRows);
    await inserir("checkins", checkins, checkRows);
    await inserir("contatos_falta", contatosFalta, [
      { clienteId: cls[13].id, usuarioId: bianca.id, meio: "manual", observacao: `${MARCA} Liguei, está gripada e volta semana que vem.`, em: quando(somarDias(hoje, -1), "10:30") },
    ]);

    // ---------- Financeiro do Pilates: planos contratados, mensalidades e recebimentos ----------
    const cobRows: (typeof cobrancas.$inferInsert & { id: string })[] = [];
    const pagRows: (typeof pagamentos.$inferInsert & { id: string })[] = [];
    const pcRows: (typeof planosCliente.$inferInsert & { id: string })[] = [];
    const ligacoes: { pagamentoId: string; cobrancaId: string; valorCentavos: number }[] = [];
    const FORMAS = ["pix", "pix", "pix", "cartao_credito", "cartao_debito", "dinheiro"] as const;
    const pagar = (cob: { id: string; clienteId: string; valorCentavos: number; vencimento: string }, data: string, quem: string) => {
      const id = randomUUID();
      pagRows.push({ id, clienteId: cob.clienteId, valorCentavos: cob.valorCentavos, data, forma: g.item(FORMAS), registradoPor: quem, observacao: MARCA, criadoEm: quando(data, "15:00") });
      ligacoes.push({ pagamentoId: id, cobrancaId: cob.id, valorCentavos: cob.valorCentavos });
    };
    const talvezPagar = (cob: { id: string; clienteId: string; valorCentavos: number; vencimento: string }, quem: string, pInadimplente = 0.15) => {
      if (cob.vencimento < hoje) {
        if (!g.chance(pInadimplente)) {
          const d = somarDias(cob.vencimento, g.int(-4, 3));
          pagar(cob, d < hoje ? d : somarDias(hoje, -1), quem);
        }
      } else if (cob.vencimento <= somarDias(hoje, 5) && g.chance(0.3)) pagar(cob, somarDias(hoje, -g.int(0, 2)), quem);
    };

    for (const m of mats.filter((x) => x.forma === "mensalidade")) {
      const c = cls[m.clienteIdx];
      const vezes = TURMAS[m.turmaIdx].dias.length;
      const p = vezes === 1 ? pl.p1 : vezes === 2 ? pl.p2 : pl.p3;
      const dia = g.item([5, 10, 15, 20]);
      // Início do plano dentro da janela: o cron não gera mensalidades antigas para trás.
      const inicioPlano = m.inicio > ini ? m.inicio : somarDias(ini, -g.int(0, 5));
      const encerrado = m.fim !== null;
      const desconto = g.chance(0.15);
      const pc = {
        id: randomUUID(), clienteId: c.id, planoId: p.id, inicio: inicioPlano, fim: m.fim,
        valorCentavos: desconto ? p.valorCentavos - 3000 : p.valorCentavos,
        motivoValor: desconto ? "Desconto para pagamento no Pix" : null,
        diaVencimento: dia, formaPilates: "mensalidade", formaPrevista: "pix",
        status: encerrado ? "encerrado" : "ativo", criadoEm: quando(inicioPlano),
      };
      pcRows.push(pc);
      for (let mes = inicioPlano.slice(0, 7); mes <= fimJanela.slice(0, 7); mes = proximoMes(mes)) {
        const venc = vencimentoNaCompetencia(mes, dia);
        if (venc < inicioPlano) continue;
        if (venc > fimJanela || (pc.fim && venc > pc.fim)) break;
        const cob = {
          id: randomUUID(), clienteId: c.id, descricao: `${p.nome} · ${rotuloMes(mes)}`, origem: "mensalidade",
          centroCusto: "pilates", planoClienteId: pc.id, competencia: `${mes}-01`, valorCentavos: pc.valorCentavos,
          vencimento: venc, observacao: MARCA, criadoEm: quando(somarDias(venc, -7), "09:00"),
        };
        cobRows.push(cob);
        talvezPagar(cob, camila.id, sumidas.has(m.clienteIdx) ? 0.6 : 0.12);
      }
    }

    // ---------- Fisioterapia: consultas, sessões, pacotes, prontuário ----------
    const atdRows: (typeof atendimentos.$inferInsert & { id: string })[] = [];
    const pacRows: (typeof pacotes.$inferInsert & { id: string })[] = [];
    const regRows: (typeof registrosProntuario.$inferInsert)[] = [];
    const ocupado = new Set<string>(); // "data|hora" da Camila
    TURMAS.forEach((t) => {
      if (t.prof === 0) for (const d of datas) if (t.dias.includes(diaDaSemana(d) as never)) ocupado.add(`${d}|${t.inicio}`);
    });
    const statusPassado = () => {
      const x = g.r();
      return x < 0.86 ? "realizado" : x < 0.93 ? "faltou" : "cancelado";
    };
    const statusFuturo = (d: string) => (d <= somarDias(hoje, 1) && g.chance(0.6) ? "confirmado" : "agendado");
    const diaUtil = (d: string) => diaDaSemana(d) <= 5 && !semAula.has(d);

    fisioCl.forEach((c, i) => {
      const par = PARES_FISIO[i % 2];
      const hora = HORAS_FISIO[Math.floor(i / 2) % HORAS_FISIO.length];
      const avulso = i % 5 === 4; // alguns pagam por sessão, sem pacote
      // Consulta inicial espalhada pela janela (alguns começaram antes e chegam com pacote em andamento).
      const antes = i < 5;
      let dConsulta = antes ? somarDias(ini, -g.int(5, 20)) : somarDias(ini, g.int(0, 50));
      while (!diaUtil(dConsulta)) dConsulta = somarDias(dConsulta, 1);
      const queixa = QUEIXAS[i % QUEIXAS.length];

      const horaConsulta = HORAS_CONSULTA.find((h) => !ocupado.has(`${dConsulta}|${h}`)) ?? "19:00";
      ocupado.add(`${dConsulta}|${horaConsulta}`);
      const fimHora = (h: string) => `${h.slice(0, 2)}:45`; // sessão de 45 min
      const fimConsulta = (h: string) => `${String(Number(h.slice(0, 2)) + 1).padStart(2, "0")}:00`; // consulta de 1 h
      const consulta = {
        id: randomUUID(), clienteId: c.id, profissionalId: camila.id, data: dConsulta, inicio: horaConsulta, fim: fimConsulta(horaConsulta),
        tipo: "consulta", status: jaPassou(dConsulta, fimConsulta(horaConsulta)) ? "realizado" : statusFuturo(dConsulta), observacao: MARCA, criadoEm: quando(somarDias(dConsulta, -3)),
      };
      if (consulta.data >= ini) atdRows.push(consulta);
      if (consulta.status === "realizado" && consulta.data >= ini) {
        regRows.push({
          clienteId: c.id, atendimentoId: consulta.id, tipo: "avaliacao", profissionalId: camila.id, profissionalNome: camila.nome, profissionalCrefito: camila.crefito,
          queixaPrincipal: queixa[0], historico: "Sem cirurgias prévias relevantes. Pratica caminhada 2x por semana.",
          exameFisico: "Dor à palpação na região referida, ADM levemente reduzida, força grau 4 nos músculos avaliados.",
          diagnostico: queixa[1], objetivos: "Reduzir a dor, recuperar amplitude de movimento e retornar às atividades sem limitação.",
          planoTratamento: "2 sessões por semana: terapia manual, cinesioterapia e orientações domiciliares. Reavaliar em 10 sessões.",
          criadoEm: quando(dConsulta, `${horaConsulta.slice(0, 2)}:55`),
        });
        const cob = {
          id: randomUUID(), clienteId: c.id, descricao: `Consulta de fisioterapia · ${dConsulta.split("-").reverse().join("/")}`, origem: "atendimento",
          centroCusto: "fisio", atendimentoId: consulta.id, valorCentavos: pl.cons.valorCentavos, vencimento: dConsulta, observacao: MARCA, criadoEm: quando(dConsulta, "13:00"),
        };
        cobRows.push(cob);
        talvezPagar(cob, camila.id, 0.05);
      }

      // Pacote contratado na consulta (à vista ou em 2x).
      const novoPacote = (data: string) => {
        const pac = {
          id: randomUUID(), clienteId: c.id, sessoes: 10, valorCentavos: pl.pac.valorCentavos, inicio: data,
          validoAte: somarDias(data, 90), criadoEm: quando(data, "13:00"),
        };
        pacRows.push(pac);
        const parcelas = g.chance(0.5) ? 2 : 1;
        for (let p = 1; p <= parcelas; p++) {
          const venc = p === 1 ? data : vencimentoNaCompetencia(proximoMes(data.slice(0, 7)), Number(data.slice(8)));
          const cob = {
            id: randomUUID(), clienteId: c.id, descricao: `Pacote de 10 sessões${parcelas > 1 ? ` · parcela ${p}/${parcelas}` : ""}`, origem: "pacote",
            centroCusto: "fisio", pacoteId: pac.id, parcela: p, valorCentavos: pac.valorCentavos / parcelas, vencimento: venc, observacao: MARCA, criadoEm: quando(data, "13:00"),
          };
          cobRows.push(cob);
          talvezPagar(cob, camila.id, 0.08);
        }
        return pac;
      };
      let pacote = avulso ? null : novoPacote(dConsulta);
      // Quem acaba o pacote no passado renova; alguns recebem alta depois de 10 sessões.
      const renova = i % 3 !== 2;

      // Sessões 2x por semana (avulsos: 1x) até a alta (10 sessões) ou o fim da janela.
      let usadas = 0;
      for (let d = somarDias(dConsulta, 1); d <= fimJanela && (renova || usadas < 10); d = somarDias(d, 1)) {
        if (!par.includes(diaDaSemana(d) as never) || !diaUtil(d)) continue;
        if (avulso && diaDaSemana(d) !== par[0]) continue;
        if (ocupado.has(`${d}|${hora}`)) continue;
        if (d < ini) {
          usadas = Math.min(usadas + 1, 10); // sessões feitas antes da janela (não entram no banco)
          continue;
        }
        ocupado.add(`${d}|${hora}`);
        const passou = jaPassou(d, fimHora(hora));
        if (pacote && usadas >= 10 && passou) {
          pacote = novoPacote(d);
          usadas = 0;
        }
        const status = passou ? statusPassado() : statusFuturo(d);
        const usaPacote = pacote && usadas < 10 && (status === "realizado" || status === "faltou");
        const a = {
          id: randomUUID(), clienteId: c.id, profissionalId: camila.id, data: d, inicio: hora, fim: fimHora(hora), tipo: "sessao",
          status, pacoteId: usaPacote && pacote ? pacote.id : null, observacao: status === "cancelado" ? `${MARCA} Desmarcou por imprevisto no trabalho.` : MARCA,
          criadoEm: quando(dConsulta, "13:00"),
        };
        atdRows.push(a);
        if (status !== "cancelado") usadas += 1;
        if (status === "realizado") {
          regRows.push({
            clienteId: c.id, atendimentoId: a.id, tipo: "evolucao", profissionalId: camila.id, profissionalNome: camila.nome, profissionalCrefito: camila.crefito,
            texto: g.item(EVOLUCOES), criadoEm: quando(d, fimHora(hora)),
          });
          if (avulso) {
            const cob = {
              id: randomUUID(), clienteId: c.id, descricao: `Sessão de fisioterapia · ${d.split("-").reverse().join("/")}`, origem: "atendimento",
              centroCusto: "fisio", atendimentoId: a.id, valorCentavos: pl.sess.valorCentavos, vencimento: d, observacao: MARCA, criadoEm: quando(d, fimHora(hora)),
            };
            cobRows.push(cob);
            talvezPagar(cob, camila.id, 0.1);
          }
        }
      }
    });

    await inserir("pacotes", pacotes, pacRows);
    await inserir("atendimentos", atendimentos, atdRows);
    await inserir("registros_prontuario", registrosProntuario, regRows);
    await inserir("acessos_prontuario", acessosProntuario, regRows.map((r) => ({ usuarioId: camila.id, clienteId: r.clienteId, em: r.criadoEm })));
    await inserir("planos_cliente", planosCliente, pcRows);
    await inserir("cobrancas", cobrancas, cobRows);
    await inserir("pagamentos", pagamentos, pagRows);
    await inserir("pagamento_cobrancas", pagamentoCobrancas, ligacoes);

    // ---------- Anamnese estruturada ----------
    const PERFIS: Record<string, string | number | string[]>[] = [
      { queixaPrincipal: "Quer melhorar a postura e o condicionamento.", objetivos: "Postura e disposição", liberacaoMedica: "Não precisa" },
      { queixaPrincipal: "Dor lombar ao ficar muito tempo sentada.", dorIntensidade: 6, dorLocal: "Lombar", condicoes: ["Hérnia de disco"], restricoes: "Hérnia L4-L5: evitar flexão com carga.", posturaTrabalho: "Sentado" },
      { queixaPrincipal: "Indicação do cardiologista para atividade leve.", condicoes: ["Hipertensão"], medicamentos: "Losartana 50 mg", liberacaoMedica: "Tem" },
      { queixaPrincipal: "Dor no joelho ao subir escada.", dorIntensidade: 4, dorLocal: "Joelho direito", diagnosticoMedico: "Condromalácia patelar leve" },
      { queixaPrincipal: "Preparação para o parto.", gestante: "Sim", gestacaoDetalhe: "20 semanas", liberacaoMedica: "Tem", restricoes: "Evitar decúbito dorsal prolongado." },
    ];
    await inserir("anamneses", anamneses, cls.slice(0, N_PILATES + N_FISIO).map((c, i) => ({
      clienteId: c.id,
      dados: { ...g.item(PERFIS), profissao: g.item(["Professora", "Administradora", "Dentista", "Aposentada", "Vendedora", "Engenheira"]), sono: g.item(["Bom", "Regular", "Ruim"]), tabagismo: "Não", observacoes: MARCA },
      autorId: camila.id,
      autorNome: camila.nome,
      autorCrefito: camila.crefito,
      criadoEm: quando(somarDias(hoje, -g.int(30, 200)), i % 2 ? "09:00" : "15:00"),
    })));

    // ---------- Evolução do aluno (Pilates): avaliações funcionais ----------
    const testes = await tx.select().from(testesCatalogo).where(eq(testesCatalogo.ativo, true)).orderBy(asc(testesCatalogo.ordem));
    const avRows: (typeof avaliacoesFuncionais.$inferInsert & { id: string })[] = [];
    const medRows: (typeof medidasAvaliacao.$inferInsert)[] = [];
    const valorTeste = (nome: string, unidade: string | null, melhora: number) => {
      const n = semAcento(nome);
      if (n.includes("dor")) return Math.max(0, g.int(3, 7) - melhora * 2);
      if (unidade === "cm") return g.int(-5, 15) + melhora * 3;
      if (unidade === "s") return g.int(20, 60) + melhora * 10;
      if (unidade?.startsWith("rep")) return g.int(10, 20) + melhora * 3;
      return g.int(1, 10);
    };
    pilatesCl.slice(0, 12).forEach((c, i) => {
      const nAval = i < 5 ? 2 : 1; // algumas com reavaliação feita (dá para comparar)
      const dataPrimeira = nAval === 2 ? somarDias(hoje, -g.int(95, 120)) : i < 8 ? somarDias(hoje, -g.int(100, 130)) : somarDias(hoje, -g.int(3, 28));
      for (let a = 0; a < nAval; a++) {
        const data = a === 0 ? dataPrimeira : somarDias(hoje, -g.int(2, 25));
        const prox = somarDias(data, 90); // 3 meses; as antigas sem reavaliação já estão vencidas
        const av = {
          id: randomUUID(), clienteId: c.id, data, nivel: a === 0 ? "iniciante" : "intermediario",
          objetivos: g.item(["Fortalecer o core e melhorar a postura", "Aliviar dor lombar", "Ganhar flexibilidade", "Condicionamento e equilíbrio"]),
          observacoes: MARCA, proximaReavaliacao: prox, tipo: "pilates",
          exame: { peso: 58 + ((i * 5) % 27) - a, altura: 152 + ((i * 7) % 26), eva: Math.max(0, g.int(2, 6) - a * 2), plano: "Pilates 2x por semana com foco em core e mobilidade.", frequencia: "2x por semana" }, profissionalId: camila.id, profissionalNome: camila.nome, profissionalCrefito: camila.crefito,
          criadoEm: quando(data, "10:00"),
        };
        avRows.push(av);
        for (const t of testes) {
          const lados = t.temLado ? (["direito", "esquerdo"] as const) : [null];
          for (const lado of lados)
            medRows.push(
              t.tipo === "texto"
                ? { avaliacaoId: av.id, testeId: t.id, lado, valorTexto: a === 0 ? "Anteriorização de cabeça e ombros protusos." : "Melhora do alinhamento de ombros." }
                : { avaliacaoId: av.id, testeId: t.id, lado, valorNumero: valorTeste(t.nome, t.unidade, a) },
            );
        }
      }
    });
    await inserir("avaliacoes_funcionais", avaliacoesFuncionais, avRows);
    await inserir("medidas_avaliacao", medidasAvaliacao, medRows);
    await inserir("frases_prontas", frasesProntas, FRASES.map((texto) => ({ usuarioId: camila.id, texto })));

    // ---------- Despesas ----------
    const cats = await tx.select().from(categoriasDespesa);
    const cat = (nome: string) => (cats.find((c) => c.nome === nome) ?? cats.find((c) => c.nome === "Outros") ?? cats[0])?.id;
    if (!cat("Outros")) throw new Error("Nenhuma categoria de despesa cadastrada");

    const recorrentes = [
      { descricao: "Aluguel da sala", categoria: "Aluguel", centro: "geral", valor: 250000, dia: 5 },
      { descricao: "Energia elétrica", categoria: "Outros", centro: "geral", valor: 38000, dia: 12 },
      { descricao: "Internet", categoria: "Outros", centro: "geral", valor: 12000, dia: 15 },
      { descricao: "Contador", categoria: "Impostos", centro: "geral", valor: 45000, dia: 20 },
    ].map((r) => ({
      id: randomUUID(), descricao: `${r.descricao} ${MARCA}`, categoriaId: cat(r.categoria)!, centroCusto: r.centro,
      valorCentavos: r.valor, dia: r.dia, inicio: ini, criadoEm: quando(ini),
    }));
    await inserir("despesas_recorrentes", despesasRecorrentes, recorrentes);

    const despRows: (typeof despesas.$inferInsert)[] = [];
    const pagaSePassou = (venc: string) =>
      venc < hoje && g.chance(0.92) ? { pagoEm: somarDias(venc, -g.int(0, 2)), forma: g.item(["pix", "boleto", "transferencia"] as const) } : { pagoEm: null, forma: null };
    for (const r of recorrentes)
      for (let mes = ini.slice(0, 7); mes <= fimJanela.slice(0, 7); mes = proximoMes(mes)) {
        const venc = vencimentoNaCompetencia(mes, r.dia);
        if (venc < r.inicio || venc > fimJanela) continue;
        despRows.push({ descricao: r.descricao, categoriaId: r.categoriaId, centroCusto: r.centroCusto, valorCentavos: r.valorCentavos, vencimento: venc, recorrenteId: r.id, ...pagaSePassou(venc) });
      }
    const avulsas = [
      { descricao: "Bolas suíças e faixas elásticas", categoria: "Materiais", centro: "pilates", valor: 28990, dia: -22 },
      { descricao: "Impulsionamento no Instagram", categoria: "Marketing", centro: "geral", valor: 15000, dia: -15 },
      { descricao: "Manutenção do ar-condicionado", categoria: "Outros", centro: "geral", valor: 22000, dia: -6 },
      { descricao: "DAS Simples Nacional", categoria: "Impostos", centro: "geral", valor: 31240, dia: 10 },
      { descricao: "Gel, eletrodos e material de consumo", categoria: "Materiais", centro: "fisio", valor: 17450, dia: 8 },
      { descricao: "Material gráfico (cartões de visita)", categoria: "Marketing", centro: "geral", valor: 9800, dia: 18 },
    ];
    for (const a of avulsas) {
      const venc = somarDias(hoje, a.dia);
      despRows.push({ descricao: a.descricao, categoriaId: cat(a.categoria)!, centroCusto: a.centro, valorCentavos: a.valor, vencimento: venc, observacao: OBS, ...pagaSePassou(venc) });
    }
    // Reformer parcelado em 3x (uma parcela já paga, as outras a vencer).
    const grupo = randomUUID();
    for (let p = 1; p <= 3; p++) {
      const venc = somarDias(hoje, -20 + (p - 1) * 30);
      despRows.push({
        descricao: "Reformer novo", categoriaId: cat("Equipamentos")!, centroCusto: "pilates", valorCentavos: 180000, vencimento: venc,
        grupoId: grupo, parcela: p, totalParcelas: 3, observacao: OBS, ...(venc < hoje ? { pagoEm: venc, forma: "boleto" as const } : { pagoEm: null, forma: null }),
      });
    }
    // Comissão da Bianca do mês passado, paga no início deste mês.
    const mesPassado = somarDias(`${hoje.slice(0, 7)}-01`, -1).slice(0, 7);
    const aulasBianca = aulasRows.filter((a) => a.data.startsWith(mesPassado) && turmasRows.some((t) => t.professoraId === bianca.id && horarios.some((h) => h.id === a.horarioId && h.turmaId === t.id))).length;
    if (aulasBianca > 0) {
      const venc = `${hoje.slice(0, 7)}-05`;
      despRows.push({
        descricao: `Comissão de Bianca Moreira · ${rotuloMes(mesPassado)}`, categoriaId: cat("Comissão")!, centroCusto: "pilates",
        valorCentavos: aulasBianca * 2500, vencimento: venc, comissaoDe: bianca.id, competencia: `${mesPassado}-01`, observacao: OBS,
        ...(venc < hoje ? { pagoEm: venc, forma: "pix" as const } : { pagoEm: null, forma: null }),
      });
    }
    await inserir("despesas", despesas, despRows);
    await inserir("regras_comissao", regrasComissao, [
      { profissionalId: bianca.id, base: "aula", tipo: "fixo", valor: 2500 },
      { profissionalId: camila.id, base: "atendimento", tipo: "percentual", valor: 4000 },
    ]);
    return n;
  });
}

// ---------- Apagar ----------

// Ordem de exclusão (filhos antes dos pais). f_c = clientes, f_u = profissionais, f_t = turmas fictícias.
const APAGAR: [string, string][] = [
  ["checkins_plataforma", `checkin_id IN (SELECT id FROM checkins WHERE cliente_id IN (SELECT id FROM f_c) OR registrado_por IN (SELECT id FROM f_u) OR aula_id IN (SELECT id FROM f_a))`],
  ["checkins", `cliente_id IN (SELECT id FROM f_c) OR registrado_por IN (SELECT id FROM f_u) OR aula_id IN (SELECT id FROM f_a)`],
  ["feitos_exercicio", `prescricao_id IN (SELECT id FROM f_px)`],
  ["itens_prescricao", `prescricao_id IN (SELECT id FROM f_px)`],
  ["prescricoes_exercicio", `id IN (SELECT id FROM f_px)`],
  ["aulas_experimentais", `horario_id IN (SELECT id FROM f_h) OR criado_por IN (SELECT id FROM f_u) OR interessado_id IN (SELECT id FROM f_i)`],
  ["confirmacoes", `cliente_id IN (SELECT id FROM f_c) OR atendimento_id IN (SELECT id FROM f_at) OR horario_id IN (SELECT id FROM f_h)`],
  ["mensagens_whatsapp", `cliente_id IN (SELECT id FROM f_c) OR enviado_por IN (SELECT id FROM f_u) OR interessado_id IN (SELECT id FROM f_i)`],
  ["interessados", `id IN (SELECT id FROM f_i)`],
  ["consentimentos", `cliente_id IN (SELECT id FROM f_c) OR registrado_por IN (SELECT id FROM f_u)`],
  ["contatos_falta", `cliente_id IN (SELECT id FROM f_c) OR usuario_id IN (SELECT id FROM f_u)`],
  ["medidas_avaliacao", `avaliacao_id IN (SELECT id FROM f_av)`],
  ["adendos_avaliacao", `avaliacao_id IN (SELECT id FROM f_av) OR profissional_id IN (SELECT id FROM f_u)`],
  ["avaliacoes_funcionais", `id IN (SELECT id FROM f_av)`],
  ["frases_prontas", `usuario_id IN (SELECT id FROM f_u)`],
  ["exportacoes", `usuario_id IN (SELECT id FROM f_u) OR cliente_id IN (SELECT id FROM f_c)`],
  ["notas_fiscais", `cliente_id IN (SELECT id FROM f_c) OR pagamento_id IN (SELECT id FROM f_pg)`],
  ["pagamento_cobrancas", `pagamento_id IN (SELECT id FROM f_pg) OR cobranca_id IN (SELECT id FROM f_cb)`],
  ["pagamentos", `id IN (SELECT id FROM f_pg)`],
  ["cobrancas", `id IN (SELECT id FROM f_cb)`],
  ["pausas_plano", `plano_cliente_id IN (SELECT id FROM planos_cliente WHERE cliente_id IN (SELECT id FROM f_c))`],
  ["planos_cliente", `cliente_id IN (SELECT id FROM f_c)`],
  ["planos", `nome LIKE '%${MARCA}' AND NOT EXISTS (SELECT 1 FROM planos_cliente pc WHERE pc.plano_id = planos.id)`],
  ["acessos_prontuario", `cliente_id IN (SELECT id FROM f_c) OR usuario_id IN (SELECT id FROM f_u)`],
  ["adendos_prontuario", `registro_id IN (SELECT id FROM f_rp) OR profissional_id IN (SELECT id FROM f_u)`],
  ["registros_prontuario", `id IN (SELECT id FROM f_rp)`],
  ["atendimentos", `id IN (SELECT id FROM f_at)`],
  ["pacotes", `cliente_id IN (SELECT id FROM f_c)`],
  ["reposicoes", `cliente_id IN (SELECT id FROM f_c) OR origem_aula_id IN (SELECT id FROM f_a) OR aula_id IN (SELECT id FROM f_a)`],
  ["presencas", `cliente_id IN (SELECT id FROM f_c) OR aula_id IN (SELECT id FROM f_a) OR registrado_por IN (SELECT id FROM f_u)`],
  ["lista_espera", `cliente_id IN (SELECT id FROM f_c) OR turma_id IN (SELECT id FROM f_t)`],
  ["matriculas", `cliente_id IN (SELECT id FROM f_c) OR turma_id IN (SELECT id FROM f_t)`],
  ["aulas", `id IN (SELECT id FROM f_a)`],
  ["dias_sem_aula", `turma_id IN (SELECT id FROM f_t)`],
  ["turma_horarios", `id IN (SELECT id FROM f_h)`],
  ["turmas", `id IN (SELECT id FROM f_t)`],
  ["despesas", `observacao LIKE '${MARCA}%' OR recorrente_id IN (SELECT id FROM despesas_recorrentes WHERE descricao LIKE '%${MARCA}') OR comissao_de IN (SELECT id FROM f_u)`],
  ["despesas_recorrentes", `descricao LIKE '%${MARCA}'`],
  ["regras_comissao", `profissional_id IN (SELECT id FROM f_u)`],
  ["aceites_documento", `cliente_id IN (SELECT id FROM f_c) OR criado_por IN (SELECT id FROM f_u)`],
  ["anamneses", `cliente_id IN (SELECT id FROM f_c) OR autor_id IN (SELECT id FROM f_u)`],
  ["clientes", `id IN (SELECT id FROM f_c)`],
  ["usuarios", `id IN (SELECT id FROM f_u)`],
];

const CONJUNTOS: [string, string][] = [
  ["f_c", `SELECT id FROM clientes WHERE email LIKE '%@${DOMINIO_FICTICIO}'`],
  ["f_u", `SELECT id FROM usuarios WHERE email LIKE '%@${DOMINIO_FICTICIO}'`],
  ["f_t", `SELECT id FROM turmas WHERE professora_id IN (SELECT id FROM f_u)`],
  ["f_h", `SELECT id FROM turma_horarios WHERE turma_id IN (SELECT id FROM f_t)`],
  ["f_a", `SELECT id FROM aulas WHERE horario_id IN (SELECT id FROM f_h)`],
  ["f_px", `SELECT id FROM prescricoes_exercicio WHERE cliente_id IN (SELECT id FROM f_c) OR profissional_id IN (SELECT id FROM f_u)`],
  ["f_i", `SELECT id FROM interessados WHERE cliente_id IN (SELECT id FROM f_c) OR criado_por IN (SELECT id FROM f_u)`],
  ["f_at", `SELECT id FROM atendimentos WHERE cliente_id IN (SELECT id FROM f_c) OR profissional_id IN (SELECT id FROM f_u)`],
  ["f_av", `SELECT id FROM avaliacoes_funcionais WHERE cliente_id IN (SELECT id FROM f_c) OR profissional_id IN (SELECT id FROM f_u)`],
  ["f_rp", `SELECT id FROM registros_prontuario WHERE cliente_id IN (SELECT id FROM f_c) OR atendimento_id IN (SELECT id FROM f_at) OR profissional_id IN (SELECT id FROM f_u)`],
  ["f_pg", `SELECT id FROM pagamentos WHERE cliente_id IN (SELECT id FROM f_c) OR registrado_por IN (SELECT id FROM f_u)`],
  ["f_cb", `SELECT id FROM cobrancas WHERE cliente_id IN (SELECT id FROM f_c) OR atendimento_id IN (SELECT id FROM f_at) OR pacote_id IN (SELECT id FROM pacotes WHERE cliente_id IN (SELECT id FROM f_c)) OR plano_cliente_id IN (SELECT id FROM planos_cliente WHERE cliente_id IN (SELECT id FROM f_c))`],
];

// Prontuário real nunca pode ser apagado (gatilhos da migration 0008). Para os dados fictícios, os gatilhos
// ficam desligados só dentro desta transação: outras conexões nunca os veem desligados (o ALTER só vale
// no commit, e eles são religados antes dele), e o DELETE só alcança registros de clientes/profissionais fictícios.
const GATILHOS: [string, string][] = [
  ["acessos_prontuario", "acessos_prontuario_imutavel"],
  ["adendos_prontuario", "adendos_prontuario_imutavel"],
  ["registros_prontuario", "registros_prontuario_imutavel"],
];

type Execucao = { rows?: unknown[] } | unknown[];
const linhas = (r: Execucao) => (Array.isArray(r) ? r : (r.rows ?? [])) as Record<string, unknown>[];

/** Apaga tudo o que o script criou (e o que o sistema gerou a partir disso). Não toca em dados reais. */
export async function apagarFicticios(db: Db): Promise<ResumoFicticios> {
  return db.transaction(async (tx) => {
    const n: ResumoFicticios = {};
    for (const [nome, consulta] of CONJUNTOS) await tx.execute(sql.raw(`CREATE TEMP TABLE ${nome} ON COMMIT DROP AS ${consulta}`));
    for (const [tabela, gatilho] of GATILHOS) await tx.execute(sql.raw(`ALTER TABLE ${tabela} DISABLE TRIGGER ${gatilho}`));
    for (const [tabela, onde] of APAGAR) {
      const r = await tx.execute(sql.raw(`WITH x AS (DELETE FROM ${tabela} WHERE ${onde} RETURNING 1) SELECT count(*)::int AS n FROM x`));
      const qtd = Number(linhas(r as Execucao)[0]?.n ?? 0);
      if (qtd) n[tabela] = qtd;
    }
    for (const [tabela, gatilho] of GATILHOS) await tx.execute(sql.raw(`ALTER TABLE ${tabela} ENABLE TRIGGER ${gatilho}`));
    return n;
  });
}

