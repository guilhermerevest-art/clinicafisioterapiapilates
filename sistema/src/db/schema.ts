import { sql } from "drizzle-orm";
import { boolean, check, customType, date, index, integer, jsonb, pgTable, real, smallint, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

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
  // Check-in pelo rosto (LGPD art. 11: dado sensível, consentimento próprio e revogável).
  // Guarda só o descritor numérico (128 números), nunca uma foto; apagado ao revogar.
  biometriaConsentimentoEm: timestamp("biometria_consentimento_em", { withTimezone: true }),
  biometriaDescritor: real("biometria_descritor").array(),
  // ID da aluna no Wellhub (Gympass ID, aparece no app dela). TotalPass identifica pelo CPF.
  gympassId: text("gympass_id").unique(),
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

// Chegada da aluna (rosto no tablet ou marcação manual). aulaId null = sem aula no momento: só presença do dia.
// plataformaStatus: situação do check-in no Wellhub/TotalPass para quem paga por lá.
export const checkins = pgTable(
  "checkins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    data: date("data").notNull(),
    aulaId: uuid("aula_id").references(() => aulas.id),
    origem: text("origem").notNull(),
    plataforma: text("plataforma"),
    plataformaStatus: text("plataforma_status"),
    plataformaDetalhe: text("plataforma_detalhe"),
    registradoPor: uuid("registrado_por").notNull().references(() => usuarios.id),
    em: timestamp("em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("checkins_cliente_data_aula_unique").on(t.clienteId, t.data, t.aulaId).nullsNotDistinct(),
    check("checkins_origem_check", sql`${t.origem} IN ('rosto','manual')`),
    check("checkins_plataforma_check", sql`${t.plataforma} IS NULL OR ${t.plataforma} IN ('gympass','totalpass')`),
    check(
      "checkins_plataforma_status_check",
      sql`${t.plataformaStatus} IS NULL OR ${t.plataformaStatus} IN ('aguardando_app','validado','erro','sem_credenciais')`,
    ),
  ],
);

// Check-ins que a aluna fez no app do Wellhub/TotalPass, recebidos por webhook e ainda por validar.
// chave: Gympass ID (Wellhub) ou CPF (TotalPass). confirmacaoUrl: endereço de confirmação do TotalPass.
export const checkinsPlataforma = pgTable(
  "checkins_plataforma",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    plataforma: text("plataforma").notNull(),
    chave: text("chave").notNull(),
    confirmacaoUrl: text("confirmacao_url"),
    expiraEm: timestamp("expira_em", { withTimezone: true }),
    payload: jsonb("payload").notNull(),
    recebidoEm: timestamp("recebido_em", { withTimezone: true }).notNull().defaultNow(),
    validadoEm: timestamp("validado_em", { withTimezone: true }),
    checkinId: uuid("checkin_id").references(() => checkins.id),
  },
  (t) => [
    index("checkins_plataforma_chave_idx").on(t.plataforma, t.chave, t.recebidoEm),
    check("checkins_plataforma_plataforma_check", sql`${t.plataforma} IN ('gympass','totalpass')`),
  ],
);
