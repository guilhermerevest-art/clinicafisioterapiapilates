import { sql } from "drizzle-orm";
import { boolean, check, customType, date, index, integer, pgTable, smallint, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export const usuarios = pgTable("usuarios", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  email: text("email").notNull().unique(),
  senhaHash: text("senha_hash").notNull(),
  crefito: text("crefito"),
  papeis: text("papeis").array().notNull(),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const clientes = pgTable("clientes", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  nomeBusca: text("nome_busca").notNull(),
  cpf: text("cpf").unique(),
  nascimento: date("nascimento"),
  telefone: text("telefone").notNull(),
  email: text("email"),
  endereco: text("endereco"),
  contatoEmergencia: text("contato_emergencia"),
  observacoes: text("observacoes"),
  anamnesePilates: text("anamnese_pilates"),
  aceitaWhatsapp: boolean("aceita_whatsapp").notNull().default(true),
  consentimentoEm: timestamp("consentimento_em", { withTimezone: true }).notNull(),
  consentimentoVersao: text("consentimento_versao").notNull(),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  // Foto para reconhecimento na recepção; listas nunca selecionam esta coluna (ver lib/clientes.ts).
  foto: bytea("foto"),
  fotoEm: timestamp("foto_em", { withTimezone: true }),
});

export const turmas = pgTable(
  "turmas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nome: text("nome").notNull(),
    professoraId: uuid("professora_id").notNull().references(() => usuarios.id),
    capacidade: integer("capacidade").notNull(),
    ativa: boolean("ativa").notNull().default(true),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("turmas_capacidade_check", sql`${t.capacidade} > 0`)],
);

// diaSemana: 1 = segunda … 6 = sábado; inicio/fim "HH:MM".
export const turmaHorarios = pgTable(
  "turma_horarios",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    turmaId: uuid("turma_id").notNull().references(() => turmas.id, { onDelete: "cascade" }),
    diaSemana: smallint("dia_semana").notNull(),
    inicio: text("inicio").notNull(),
    fim: text("fim").notNull(),
  },
  (t) => [
    check("turma_horarios_dia_check", sql`${t.diaSemana} BETWEEN 1 AND 6`),
    check("turma_horarios_fim_check", sql`${t.fim} > ${t.inicio}`),
  ],
);

export const matriculas = pgTable(
  "matriculas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    turmaId: uuid("turma_id").notNull().references(() => turmas.id),
    inicio: date("inicio").notNull(),
    fim: date("fim"),
    formaPagamento: text("forma_pagamento").notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("matriculas_forma_check", sql`${t.formaPagamento} IN ('mensalidade','gympass','totalpass')`),
    check("matriculas_fim_check", sql`${t.fim} IS NULL OR ${t.fim} >= ${t.inicio}`),
  ],
);

export const aulas = pgTable(
  "aulas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    horarioId: uuid("horario_id").notNull().references(() => turmaHorarios.id),
    data: date("data").notNull(),
  },
  (t) => [unique("aulas_horario_data_unique").on(t.horarioId, t.data)],
);

export const presencas = pgTable(
  "presencas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    aulaId: uuid("aula_id").notNull().references(() => aulas.id),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    status: text("status").notNull(),
    registradoPor: uuid("registrado_por").notNull().references(() => usuarios.id),
    registradoEm: timestamp("registrado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("presencas_status_check", sql`${t.status} IN ('presente','falta','falta_justificada')`),
    unique("presencas_aula_cliente_unique").on(t.aulaId, t.clienteId),
  ],
);

export const reposicoes = pgTable(
  "reposicoes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    origemAulaId: uuid("origem_aula_id").notNull().references(() => aulas.id),
    validaAte: date("valida_ate").notNull(),
    aulaId: uuid("aula_id").references(() => aulas.id),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("reposicoes_origem_cliente_unique").on(t.origemAulaId, t.clienteId)],
);

// turmaId null = clínica toda. NULLS NOT DISTINCT: um só bloqueio geral por data.
export const diasSemAula = pgTable(
  "dias_sem_aula",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    data: date("data").notNull(),
    turmaId: uuid("turma_id").references(() => turmas.id),
    motivo: text("motivo").notNull(),
  },
  (t) => [unique("dias_sem_aula_data_turma_unique").on(t.data, t.turmaId).nullsNotDistinct()],
);

export const configuracoes = pgTable("configuracoes", {
  chave: text("chave").primaryKey(),
  valor: text("valor").notNull(),
});

export const listaEspera = pgTable(
  "lista_espera",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    turmaId: uuid("turma_id").notNull().references(() => turmas.id),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
    saiuEm: timestamp("saiu_em", { withTimezone: true }),
    motivoSaida: text("motivo_saida"),
  },
  (t) => [
    uniqueIndex("lista_espera_ativa_unique").on(t.clienteId, t.turmaId).where(sql`saiu_em IS NULL`),
    check("lista_espera_motivo_check", sql`${t.motivoSaida} IS NULL OR ${t.motivoSaida} IN ('matriculada','desistiu')`),
  ],
);

export const tentativasLogin = pgTable(
  "tentativas_login",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chave: text("chave").notNull(),
    criadaEm: timestamp("criada_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("tentativas_login_chave_idx").on(t.chave, t.criadaEm)],
);

export const pacotes = pgTable(
  "pacotes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    sessoes: integer("sessoes").notNull(),
    valorCentavos: integer("valor_centavos").notNull(),
    inicio: date("inicio").notNull(),
    validoAte: date("valido_ate"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("pacotes_sessoes_check", sql`${t.sessoes} > 0`),
    check("pacotes_valor_check", sql`${t.valorCentavos} >= 0`),
    check("pacotes_validade_check", sql`${t.validoAte} IS NULL OR ${t.validoAte} >= ${t.inicio}`),
  ],
);

// inicio/fim "HH:MM". Só atendimento realizado ou faltou fica ligado a pacote.
export const atendimentos = pgTable(
  "atendimentos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    profissionalId: uuid("profissional_id").notNull().references(() => usuarios.id),
    data: date("data").notNull(),
    inicio: text("inicio").notNull(),
    fim: text("fim").notNull(),
    tipo: text("tipo").notNull(),
    status: text("status").notNull().default("agendado"),
    pacoteId: uuid("pacote_id").references(() => pacotes.id),
    observacao: text("observacao"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("atendimentos_tipo_check", sql`${t.tipo} IN ('consulta','sessao')`),
    check("atendimentos_status_check", sql`${t.status} IN ('agendado','confirmado','realizado','faltou','cancelado')`),
    check("atendimentos_fim_check", sql`${t.fim} > ${t.inicio}`),
    check("atendimentos_pacote_check", sql`${t.pacoteId} IS NULL OR ${t.status} IN ('realizado','faltou')`),
    index("atendimentos_profissional_data_idx").on(t.profissionalId, t.data),
    index("atendimentos_pacote_idx").on(t.pacoteId),
  ],
);

// Prontuário (etapa 4). Avaliação liga-se a uma consulta; evolução, a uma sessão (um registro por atendimento).
// Nome e CREFITO da profissional são copiados na assinatura: o registro não muda se o cadastro mudar.
// Conteúdo nunca é editado nem apagado (gatilho na migration 0008); correção vira adendo, e o registro só é arquivado.
export const registrosProntuario = pgTable(
  "registros_prontuario",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    atendimentoId: uuid("atendimento_id").notNull().references(() => atendimentos.id).unique(),
    tipo: text("tipo").notNull(),
    profissionalId: uuid("profissional_id").notNull().references(() => usuarios.id),
    profissionalNome: text("profissional_nome").notNull(),
    profissionalCrefito: text("profissional_crefito").notNull(),
    // Avaliação
    queixaPrincipal: text("queixa_principal"),
    historico: text("historico"),
    exameFisico: text("exame_fisico"),
    diagnostico: text("diagnostico"),
    objetivos: text("objetivos"),
    planoTratamento: text("plano_tratamento"),
    // Evolução
    texto: text("texto"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
    arquivadoEm: timestamp("arquivado_em", { withTimezone: true }),
    arquivadoPor: uuid("arquivado_por").references(() => usuarios.id),
    motivoArquivo: text("motivo_arquivo"),
  },
  (t) => [
    check("registros_prontuario_tipo_check", sql`${t.tipo} IN ('avaliacao','evolucao')`),
    check(
      "registros_prontuario_conteudo_check",
      sql`(${t.tipo} = 'evolucao' AND ${t.texto} IS NOT NULL) OR (${t.tipo} = 'avaliacao' AND ${t.queixaPrincipal} IS NOT NULL)`,
    ),
    check(
      "registros_prontuario_arquivo_check",
      sql`(${t.arquivadoEm} IS NULL) = (${t.arquivadoPor} IS NULL) AND (${t.arquivadoEm} IS NULL) = (${t.motivoArquivo} IS NULL)`,
    ),
    index("registros_prontuario_cliente_idx").on(t.clienteId, t.criadoEm),
  ],
);

export const adendosProntuario = pgTable(
  "adendos_prontuario",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    registroId: uuid("registro_id").notNull().references(() => registrosProntuario.id),
    profissionalId: uuid("profissional_id").notNull().references(() => usuarios.id),
    profissionalNome: text("profissional_nome").notNull(),
    profissionalCrefito: text("profissional_crefito").notNull(),
    texto: text("texto").notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("adendos_prontuario_registro_idx").on(t.registroId, t.criadoEm)],
);

// Cada abertura de prontuário: quem, quando, de qual cliente.
export const acessosProntuario = pgTable(
  "acessos_prontuario",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    usuarioId: uuid("usuario_id").notNull().references(() => usuarios.id),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    em: timestamp("em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("acessos_prontuario_em_idx").on(t.em), index("acessos_prontuario_cliente_idx").on(t.clienteId, t.em)],
);
