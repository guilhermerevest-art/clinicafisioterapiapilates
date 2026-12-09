import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, check, customType, date, index, integer, jsonb, pgTable, primaryKey, real, smallint, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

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
  // Legado: texto livre de antes da anamnese estruturada (tabela anamneses, migration 0020). Não é mais escrito.
  anamnesePilates: text("anamnese_pilates"),
  aceitaWhatsapp: boolean("aceita_whatsapp").notNull().default(true),
  consentimentoEm: timestamp("consentimento_em", { withTimezone: true }).notNull(),
  consentimentoVersao: text("consentimento_versao").notNull(),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  // Foto para reconhecimento na recepção; listas nunca selecionam esta coluna (ver lib/clientes.ts).
  foto: bytea("foto"),
  fotoEm: timestamp("foto_em", { withTimezone: true }),
  asaasClienteId: text("asaas_cliente_id").unique(),
  // Check-in pelo rosto (LGPD art. 11: dado sensível, consentimento próprio e revogável).
  // Guarda só o descritor numérico (128 números), nunca uma foto; apagado ao revogar.
  biometriaConsentimentoEm: timestamp("biometria_consentimento_em", { withTimezone: true }),
  biometriaDescritor: real("biometria_descritor").array(),
  // ID da aluna no Wellhub (Gympass ID, aparece no app dela). TotalPass identifica pelo CPF.
  gympassId: text("gympass_id").unique(),
  // Etapa 9: prazo de reavaliação só deste aluno, em meses; null = padrão da clínica.
  reavaliacaoMeses: smallint("reavaliacao_meses"),
  // Etapa 12: dados pessoais apagados a pedido do titular (LGPD art. 18). Cadastro travado depois disso.
  anonimizadoEm: timestamp("anonimizado_em", { withTimezone: true }),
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
    // Sessões marcadas juntas ("toda segunda e quarta, 10 sessões") têm o mesmo serie_id.
    serieId: uuid("serie_id"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("atendimentos_tipo_check", sql`${t.tipo} IN ('consulta','sessao')`),
    check("atendimentos_status_check", sql`${t.status} IN ('agendado','confirmado','realizado','faltou','cancelado')`),
    check("atendimentos_fim_check", sql`${t.fim} > ${t.inicio}`),
    check("atendimentos_pacote_check", sql`${t.pacoteId} IS NULL OR ${t.status} IN ('realizado','faltou')`),
    index("atendimentos_profissional_data_idx").on(t.profissionalId, t.data),
    index("atendimentos_pacote_idx").on(t.pacoteId),
    index("atendimentos_serie_idx").on(t.serieId),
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

// ---------- Financeiro (etapa 5a) ----------

// Catálogo. Mudar o preço daqui não muda plano já contratado (o valor fica em planos_cliente).
// avulso: servico = consulta | sessao (preço do atendimento avulso de fisio) | aula | outro.
export const planos = pgTable(
  "planos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nome: text("nome").notNull(),
    tipo: text("tipo").notNull(),
    valorCentavos: integer("valor_centavos").notNull(),
    vezesSemana: smallint("vezes_semana"),
    sessoes: integer("sessoes"),
    validadeDias: integer("validade_dias"),
    servico: text("servico"),
    ativo: boolean("ativo").notNull().default(true),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("planos_tipo_check", sql`${t.tipo} IN ('mensalidade_pilates','pacote_fisio','avulso')`),
    check("planos_valor_check", sql`${t.valorCentavos} >= 0`),
    check("planos_servico_check", sql`${t.servico} IS NULL OR ${t.servico} IN ('consulta','sessao','aula','outro')`),
  ],
);

// Plano de mensalidade contratado. Um ativo/pausado por aluna (índice parcial).
export const planosCliente = pgTable(
  "planos_cliente",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    planoId: uuid("plano_id").notNull().references(() => planos.id),
    inicio: date("inicio").notNull(),
    fim: date("fim"),
    valorCentavos: integer("valor_centavos").notNull(),
    motivoValor: text("motivo_valor"),
    diaVencimento: smallint("dia_vencimento").notNull(),
    formaPilates: text("forma_pilates").notNull().default("mensalidade"),
    formaPrevista: text("forma_prevista"),
    maxCobrancas: integer("max_cobrancas"),
    status: text("status").notNull().default("ativo"),
    motivoCancelamento: text("motivo_cancelamento"),
    asaasAssinaturaId: text("asaas_assinatura_id").unique(),
    asaasTipo: text("asaas_tipo"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("planos_cliente_status_check", sql`${t.status} IN ('ativo','pausado','cancelado','encerrado')`),
    check("planos_cliente_forma_check", sql`${t.formaPilates} IN ('mensalidade','gympass','totalpass')`),
    check("planos_cliente_dia_check", sql`${t.diaVencimento} BETWEEN 1 AND 28`),
    check("planos_cliente_valor_check", sql`${t.valorCentavos} >= 0`),
    check("planos_cliente_fim_check", sql`${t.fim} IS NULL OR ${t.fim} >= ${t.inicio}`),
    check("planos_cliente_asaas_check", sql`${t.asaasTipo} IS NULL OR ${t.asaasTipo} IN ('CREDIT_CARD','PIX','BOLETO','UNDEFINED')`),
    uniqueIndex("planos_cliente_vigente_unique").on(t.clienteId).where(sql`status IN ('ativo','pausado')`),
  ],
);

export const pausasPlano = pgTable(
  "pausas_plano",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planoClienteId: uuid("plano_cliente_id").notNull().references(() => planosCliente.id),
    inicio: date("inicio").notNull(),
    fim: date("fim").notNull(),
    motivo: text("motivo").notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("pausas_plano_fim_check", sql`${t.fim} >= ${t.inicio}`)],
);

// Status (em aberto, parcial, pago) é calculado pelos pagamentos não estornados; só o cancelamento é guardado.
export const cobrancas = pgTable(
  "cobrancas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    descricao: text("descricao").notNull(),
    origem: text("origem").notNull(),
    centroCusto: text("centro_custo").notNull().default("geral"),
    planoClienteId: uuid("plano_cliente_id").references(() => planosCliente.id),
    competencia: date("competencia"),
    pacoteId: uuid("pacote_id").references(() => pacotes.id),
    parcela: smallint("parcela"),
    atendimentoId: uuid("atendimento_id").references(() => atendimentos.id).unique(),
    valorCentavos: integer("valor_centavos").notNull(),
    descontoCentavos: integer("desconto_centavos").notNull().default(0),
    vencimento: date("vencimento").notNull(),
    observacao: text("observacao"),
    canceladaEm: timestamp("cancelada_em", { withTimezone: true }),
    motivoCancelamento: text("motivo_cancelamento"),
    asaasPagamentoId: text("asaas_pagamento_id").unique(),
    asaasLink: text("asaas_link"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("cobrancas_origem_check", sql`${t.origem} IN ('mensalidade','pacote','atendimento','manual')`),
    check("cobrancas_centro_check", sql`${t.centroCusto} IN ('pilates','fisio','geral')`),
    check("cobrancas_valor_check", sql`${t.valorCentavos} > 0 AND ${t.descontoCentavos} >= 0 AND ${t.descontoCentavos} < ${t.valorCentavos}`),
    check("cobrancas_cancelada_check", sql`(${t.canceladaEm} IS NULL) = (${t.motivoCancelamento} IS NULL)`),
    unique("cobrancas_plano_competencia_unique").on(t.planoClienteId, t.competencia),
    unique("cobrancas_pacote_parcela_unique").on(t.pacoteId, t.parcela),
    index("cobrancas_cliente_idx").on(t.clienteId),
    index("cobrancas_vencimento_idx").on(t.vencimento),
  ],
);

// Recebimento. Estorno marca o pagamento (nada é apagado); pagamento estornado deixa de quitar.
export const pagamentos = pgTable(
  "pagamentos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    valorCentavos: integer("valor_centavos").notNull(),
    data: date("data").notNull(),
    forma: text("forma").notNull(),
    observacao: text("observacao"),
    registradoPor: uuid("registrado_por").references(() => usuarios.id),
    asaasPagamentoId: text("asaas_pagamento_id").unique(),
    estornadoEm: timestamp("estornado_em", { withTimezone: true }),
    motivoEstorno: text("motivo_estorno"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("pagamentos_valor_check", sql`${t.valorCentavos} > 0`),
    check("pagamentos_forma_check", sql`${t.forma} IN ('dinheiro','pix','cartao_debito','cartao_credito','transferencia','boleto')`),
    check("pagamentos_estorno_check", sql`(${t.estornadoEm} IS NULL) = (${t.motivoEstorno} IS NULL)`),
    index("pagamentos_data_idx").on(t.data),
  ],
);

export const pagamentoCobrancas = pgTable(
  "pagamento_cobrancas",
  {
    pagamentoId: uuid("pagamento_id").notNull().references(() => pagamentos.id),
    cobrancaId: uuid("cobranca_id").notNull().references(() => cobrancas.id),
    valorCentavos: integer("valor_centavos").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.pagamentoId, t.cobrancaId] }),
    check("pagamento_cobrancas_valor_check", sql`${t.valorCentavos} > 0`),
    index("pagamento_cobrancas_cobranca_idx").on(t.cobrancaId),
  ],
);

// Webhook do Asaas: entrega pelo menos uma vez; o id do evento garante que cada um é tratado uma vez só.
export const eventosAsaas = pgTable("eventos_asaas", {
  id: text("id").primaryKey(),
  evento: text("evento").notNull(),
  recebidoEm: timestamp("recebido_em", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Financeiro: despesas e comissões (etapa 5b) ----------

export const categoriasDespesa = pgTable("categorias_despesa", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull().unique(),
  ativa: boolean("ativa").notNull().default(true),
});

// Conta fixa (ex.: aluguel todo dia 5): gera a despesa "a pagar" de cada mês.
export const despesasRecorrentes = pgTable(
  "despesas_recorrentes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    descricao: text("descricao").notNull(),
    categoriaId: uuid("categoria_id").notNull().references(() => categoriasDespesa.id),
    centroCusto: text("centro_custo").notNull().default("geral"),
    valorCentavos: integer("valor_centavos").notNull(),
    dia: smallint("dia").notNull(),
    inicio: date("inicio").notNull(),
    fim: date("fim"),
    ativa: boolean("ativa").notNull().default(true),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("despesas_recorrentes_centro_check", sql`${t.centroCusto} IN ('pilates','fisio','geral')`),
    check("despesas_recorrentes_valor_check", sql`${t.valorCentavos} > 0`),
    check("despesas_recorrentes_dia_check", sql`${t.dia} BETWEEN 1 AND 28`),
  ],
);

// Despesa "a pagar" até ter pagoEm. Parcelada: mesmo grupoId, parcela/totalParcelas.
// Comissão paga: comissaoDe + competencia (uma por profissional e mês).
export const despesas = pgTable(
  "despesas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    descricao: text("descricao").notNull(),
    categoriaId: uuid("categoria_id").notNull().references(() => categoriasDespesa.id),
    centroCusto: text("centro_custo").notNull().default("geral"),
    valorCentavos: integer("valor_centavos").notNull(),
    vencimento: date("vencimento").notNull(),
    pagoEm: date("pago_em"),
    forma: text("forma"),
    recorrenteId: uuid("recorrente_id").references(() => despesasRecorrentes.id),
    grupoId: uuid("grupo_id"),
    parcela: smallint("parcela"),
    totalParcelas: smallint("total_parcelas"),
    comissaoDe: uuid("comissao_de").references(() => usuarios.id),
    competencia: date("competencia"),
    observacao: text("observacao"),
    canceladaEm: timestamp("cancelada_em", { withTimezone: true }),
    motivoCancelamento: text("motivo_cancelamento"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("despesas_centro_check", sql`${t.centroCusto} IN ('pilates','fisio','geral')`),
    check("despesas_valor_check", sql`${t.valorCentavos} > 0`),
    check("despesas_forma_check", sql`${t.forma} IS NULL OR ${t.forma} IN ('dinheiro','pix','cartao_debito','cartao_credito','transferencia','boleto')`),
    check("despesas_pago_check", sql`(${t.pagoEm} IS NULL) = (${t.forma} IS NULL)`),
    check("despesas_cancelada_check", sql`(${t.canceladaEm} IS NULL) = (${t.motivoCancelamento} IS NULL)`),
    unique("despesas_recorrente_vencimento_unique").on(t.recorrenteId, t.vencimento),
    unique("despesas_comissao_unique").on(t.comissaoDe, t.competencia),
    index("despesas_vencimento_idx").on(t.vencimento),
    index("despesas_pago_idx").on(t.pagoEm),
  ],
);

// Regra de comissão: por aula dada (valor fixo) ou por atendimento realizado (fixo ou % do valor do atendimento).
export const regrasComissao = pgTable(
  "regras_comissao",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profissionalId: uuid("profissional_id").notNull().references(() => usuarios.id),
    base: text("base").notNull(),
    tipo: text("tipo").notNull(),
    // fixo: centavos; percentual: centésimos de ponto percentual (1500 = 15%).
    valor: integer("valor").notNull(),
    ativa: boolean("ativa").notNull().default(true),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("regras_comissao_base_check", sql`${t.base} IN ('aula','atendimento')`),
    check("regras_comissao_tipo_check", sql`${t.tipo} IN ('fixo','percentual') AND (${t.base} = 'atendimento' OR ${t.tipo} = 'fixo')`),
    check("regras_comissao_valor_check", sql`${t.valor} > 0 AND (${t.tipo} = 'fixo' OR ${t.valor} <= 10000)`),
    uniqueIndex("regras_comissao_ativa_unique").on(t.profissionalId, t.base).where(sql`ativa`),
  ],
);

// WhatsApp (etapa 6). Toda mensagem fica registrada. "chave" garante que a mesma mensagem automática
// (ex.: lembrete do atendimento X) não sai duas vezes; envio manual (cartão, recibo) não tem chave.
export const mensagensWhatsapp = pgTable(
  "mensagens_whatsapp",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Cliente ou interessado (aula experimental, etapa 11): sempre um dos dois.
    clienteId: uuid("cliente_id").references(() => clientes.id),
    interessadoId: uuid("interessado_id").references((): AnyPgColumn => interessados.id, { onDelete: "cascade" }),
    tipo: text("tipo").notNull(),
    chave: text("chave").unique(),
    telefone: text("telefone").notNull(),
    texto: text("texto").notNull(),
    status: text("status").notNull().default("pendente"),
    erro: text("erro"),
    tentativas: integer("tentativas").notNull().default(1),
    evolutionId: text("evolution_id"),
    enviadoPor: uuid("enviado_por").references(() => usuarios.id),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
    enviadaEm: timestamp("enviada_em", { withTimezone: true }),
  },
  (t) => [
    check("mensagens_whatsapp_status_check", sql`${t.status} IN ('pendente','enviada','falhou')`),
    check("mensagens_whatsapp_destino_check", sql`(${t.clienteId} IS NULL) <> (${t.interessadoId} IS NULL)`),
    index("mensagens_whatsapp_cliente_idx").on(t.clienteId, t.criadoEm),
    index("mensagens_whatsapp_criado_idx").on(t.criadoEm),
  ],
);

// Link de confirmação do lembrete: só o hash do token fica no banco; a URL não leva dado do paciente.
export const confirmacoes = pgTable(
  "confirmacoes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    atendimentoId: uuid("atendimento_id").references(() => atendimentos.id),
    horarioId: uuid("horario_id").references(() => turmaHorarios.id, { onDelete: "cascade" }),
    data: date("data").notNull(),
    expiraEm: timestamp("expira_em", { withTimezone: true }).notNull(),
    resposta: text("resposta"),
    respondidoEm: timestamp("respondido_em", { withTimezone: true }),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("confirmacoes_alvo_check", sql`(${t.atendimentoId} IS NULL) <> (${t.horarioId} IS NULL)`),
    check("confirmacoes_resposta_check", sql`${t.resposta} IS NULL OR ${t.resposta} IN ('confirmo','remarcar')`),
    index("confirmacoes_atendimento_idx").on(t.atendimentoId),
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

// Etapa 8: "já falei com ela" no bloco de faltas do painel. Tira o cliente da lista
// até ele faltar de novo (ou sumir de novo, depois do contato).
export const contatosFalta = pgTable(
  "contatos_falta",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    usuarioId: uuid("usuario_id").notNull().references(() => usuarios.id),
    meio: text("meio").notNull(),
    observacao: text("observacao"),
    em: timestamp("em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("contatos_falta_cliente_idx").on(t.clienteId, t.em),
    check("contatos_falta_meio_check", sql`${t.meio} IN ('whatsapp','manual')`),
  ],
);

// ---------- Evolução do aluno (etapa 9) ----------

// Catálogo editável pela admin. Teste desativado some das novas avaliações e continua nas antigas.
export const testesCatalogo = pgTable(
  "testes_catalogo",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nome: text("nome").notNull(),
    unidade: text("unidade"),
    tipo: text("tipo").notNull().default("numero"),
    temLado: boolean("tem_lado").notNull().default(false),
    ordem: integer("ordem").notNull().default(0),
    ativo: boolean("ativo").notNull().default(true),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("testes_catalogo_tipo_check", sql`${t.tipo} IN ('numero','texto')`)],
);

// Avaliação assinada (nome e CREFITO gravados). Não é editada: correção vira adendo.
export const avaliacoesFuncionais = pgTable(
  "avaliacoes_funcionais",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    data: date("data").notNull(),
    nivel: text("nivel"),
    objetivos: text("objetivos"),
    observacoes: text("observacoes"),
    proximaReavaliacao: date("proxima_reavaliacao").notNull(),
    // Migration 0020: avaliação do cliente (Pilates ou Fisio) com exame físico estruturado.
    tipo: text("tipo").notNull().default("pilates"),
    exame: jsonb("exame").$type<Record<string, string | number>>(),
    profissionalId: uuid("profissional_id").notNull().references(() => usuarios.id),
    profissionalNome: text("profissional_nome").notNull(),
    profissionalCrefito: text("profissional_crefito").notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("avaliacoes_funcionais_cliente_idx").on(t.clienteId, t.data),
    check("avaliacoes_funcionais_nivel_check", sql`${t.nivel} IS NULL OR ${t.nivel} IN ('iniciante','intermediario','avancado')`),
    check("avaliacoes_funcionais_tipo_check", sql`${t.tipo} IN ('pilates','fisio')`),
  ],
);

export const medidasAvaliacao = pgTable(
  "medidas_avaliacao",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    avaliacaoId: uuid("avaliacao_id").notNull().references(() => avaliacoesFuncionais.id),
    testeId: uuid("teste_id").notNull().references(() => testesCatalogo.id),
    lado: text("lado"),
    valorNumero: real("valor_numero"),
    valorTexto: text("valor_texto"),
  },
  (t) => [
    unique("medidas_avaliacao_unique").on(t.avaliacaoId, t.testeId, t.lado).nullsNotDistinct(),
    check("medidas_avaliacao_lado_check", sql`${t.lado} IS NULL OR ${t.lado} IN ('direito','esquerdo')`),
    check("medidas_avaliacao_valor_check", sql`${t.valorNumero} IS NOT NULL OR ${t.valorTexto} IS NOT NULL`),
  ],
);

export const adendosAvaliacao = pgTable(
  "adendos_avaliacao",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    avaliacaoId: uuid("avaliacao_id").notNull().references(() => avaliacoesFuncionais.id),
    profissionalId: uuid("profissional_id").notNull().references(() => usuarios.id),
    profissionalNome: text("profissional_nome").notNull(),
    profissionalCrefito: text("profissional_crefito").notNull(),
    texto: text("texto").notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("adendos_avaliacao_idx").on(t.avaliacaoId, t.criadoEm)],
);

// Frases prontas da profissional para escrever a evolução da Fisio mais rápido.
export const frasesProntas = pgTable(
  "frases_prontas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    usuarioId: uuid("usuario_id").notNull().references(() => usuarios.id),
    texto: text("texto").notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("frases_prontas_usuario_idx").on(t.usuarioId)],
);

// ---------- Relatórios (etapa 10) ----------

// Quem baixou qual relatório (CSV com dados de clientes sai do sistema: fica registrado, LGPD).
export const exportacoes = pgTable(
  "exportacoes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    usuarioId: uuid("usuario_id").notNull().references(() => usuarios.id),
    tipo: text("tipo").notNull(),
    de: date("de").notNull(),
    ate: date("ate").notNull(),
    // Etapa 12: exportação dos dados de um cliente (direito de acesso do titular).
    clienteId: uuid("cliente_id").references(() => clientes.id),
    em: timestamp("em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("exportacoes_em_idx").on(t.em)],
);

// ---------- Interessados e aula experimental (etapa 11) ----------

// Quem ainda não é cliente. Quem não vira cliente é apagado depois do prazo configurado (LGPD).
export const interessados = pgTable(
  "interessados",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nome: text("nome").notNull(),
    telefone: text("telefone").notNull(),
    origem: text("origem").notNull(),
    interesse: text("interesse").notNull().default("pilates"),
    observacao: text("observacao"),
    aceitaWhatsapp: boolean("aceita_whatsapp").notNull().default(true),
    consentimentoEm: timestamp("consentimento_em", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("novo"),
    motivoNaoSeguiu: text("motivo_nao_seguiu"),
    clienteId: uuid("cliente_id").references(() => clientes.id),
    criadoPor: uuid("criado_por").notNull().references(() => usuarios.id),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
    encerradoEm: timestamp("encerrado_em", { withTimezone: true }),
  },
  (t) => [
    check("interessados_origem_check", sql`${t.origem} IN ('instagram','site','indicacao','gympass','totalpass','passou_na_frente','outro')`),
    check("interessados_interesse_check", sql`${t.interesse} IN ('pilates','fisio','os_dois')`),
    check("interessados_status_check", sql`${t.status} IN ('novo','virou_cliente','nao_seguiu')`),
    index("interessados_criado_idx").on(t.criadoEm),
  ],
);

// Aula experimental numa aula real da turma: ocupa uma vaga naquela data.
export const aulasExperimentais = pgTable(
  "aulas_experimentais",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    interessadoId: uuid("interessado_id").notNull().references(() => interessados.id, { onDelete: "cascade" }),
    horarioId: uuid("horario_id").notNull().references(() => turmaHorarios.id),
    data: date("data").notNull(),
    status: text("status").notNull().default("marcada"),
    criadoPor: uuid("criado_por").notNull().references(() => usuarios.id),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("aulas_experimentais_status_check", sql`${t.status} IN ('marcada','veio','faltou','cancelada')`),
    index("aulas_experimentais_horario_data_idx").on(t.horarioId, t.data),
    uniqueIndex("aulas_experimentais_ativa_unique").on(t.interessadoId, t.horarioId, t.data).where(sql`status <> 'cancelada'`),
    index("aulas_experimentais_interessado_idx").on(t.interessadoId),
  ],
);

// ---------- LGPD (etapa 12) ----------

// Histórico de aceites e revogações: termo de uso de dados, biometria e WhatsApp.
export const consentimentos = pgTable(
  "consentimentos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    tipo: text("tipo").notNull(),
    acao: text("acao").notNull(),
    versao: text("versao"),
    registradoPor: uuid("registrado_por").references(() => usuarios.id),
    em: timestamp("em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("consentimentos_tipo_check", sql`${t.tipo} IN ('termo','biometria','whatsapp')`),
    check("consentimentos_acao_check", sql`${t.acao} IN ('aceite','revogacao')`),
    index("consentimentos_cliente_idx").on(t.clienteId, t.em),
  ],
);

// ---------- Exercícios para casa (etapa 13) ----------

// Catálogo da clínica. Vídeo é um link (YouTube, Drive…): o sistema não guarda arquivo.
export const exerciciosCatalogo = pgTable("exercicios_catalogo", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  descricao: text("descricao"),
  seriesPadrao: text("series_padrao"),
  videoUrl: text("video_url"),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

// Prescrição assinada (nome e CREFITO gravados) e não editada: mudar = nova prescrição, que encerra a anterior.
// O paciente abre pelo link com token (só o hash fica aqui), sem login e sem dado na URL.
export const prescricoesExercicio = pgTable(
  "prescricoes_exercicio",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    profissionalId: uuid("profissional_id").notNull().references(() => usuarios.id),
    profissionalNome: text("profissional_nome").notNull(),
    profissionalCrefito: text("profissional_crefito").notNull(),
    orientacoes: text("orientacoes"),
    inicio: date("inicio").notNull(),
    validaAte: date("valida_ate").notNull(),
    tokenHash: text("token_hash").unique(),
    encerradaEm: timestamp("encerrada_em", { withTimezone: true }),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("prescricoes_exercicio_validade_check", sql`${t.validaAte} >= ${t.inicio}`),
    index("prescricoes_exercicio_cliente_idx").on(t.clienteId, t.criadoEm),
  ],
);

// Itens copiados do catálogo na hora da prescrição: editar o catálogo não muda o que foi assinado.
export const itensPrescricao = pgTable(
  "itens_prescricao",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    prescricaoId: uuid("prescricao_id").notNull().references(() => prescricoesExercicio.id),
    exercicioId: uuid("exercicio_id").references(() => exerciciosCatalogo.id),
    nome: text("nome").notNull(),
    descricao: text("descricao"),
    series: text("series"),
    videoUrl: text("video_url"),
    ordem: integer("ordem").notNull().default(0),
  },
  (t) => [index("itens_prescricao_idx").on(t.prescricaoId, t.ordem)],
);

// "Fiz hoje" do paciente: um por dia.
export const feitosExercicio = pgTable(
  "feitos_exercicio",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    prescricaoId: uuid("prescricao_id").notNull().references(() => prescricoesExercicio.id),
    data: date("data").notNull(),
    em: timestamp("em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("feitos_exercicio_dia_unique").on(t.prescricaoId, t.data)],
);

// ---------- Nota fiscal de serviço pelo Asaas ----------

// Uma nota por pagamento. A emissão é assíncrona no Asaas: agendada -> autorizada (ou erro), avisada pelo webhook.
export const notasFiscais = pgTable(
  "notas_fiscais",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pagamentoId: uuid("pagamento_id").notNull().references(() => pagamentos.id).unique(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    valorCentavos: integer("valor_centavos").notNull(),
    status: text("status").notNull().default("pendente"),
    asaasNotaId: text("asaas_nota_id").unique(),
    numero: text("numero"),
    pdfUrl: text("pdf_url"),
    xmlUrl: text("xml_url"),
    erro: text("erro"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("notas_fiscais_status_check", sql`${t.status} IN ('pendente','agendada','autorizada','erro','cancelando','cancelada')`),
    index("notas_fiscais_status_idx").on(t.status),
  ],
);

// ---------- Aceite eletrônico de documentos ----------

// Contrato ou termo enviado por link. O texto exato fica gravado (com o hash) no momento do envio;
// o aceite guarda quando, de onde (IP e navegador) e o nome digitado. Nada é editado depois do aceite.
export const aceitesDocumento = pgTable(
  "aceites_documento",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    tipo: text("tipo").notNull(),
    titulo: text("titulo").notNull(),
    texto: text("texto").notNull(),
    hash: text("hash").notNull(),
    tokenHash: text("token_hash").unique(),
    expiraEm: timestamp("expira_em", { withTimezone: true }).notNull(),
    criadoPor: uuid("criado_por").references(() => usuarios.id),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
    aceitoEm: timestamp("aceito_em", { withTimezone: true }),
    aceitoNome: text("aceito_nome"),
    aceitoIp: text("aceito_ip"),
    aceitoNavegador: text("aceito_navegador"),
    substituidoEm: timestamp("substituido_em", { withTimezone: true }),
  },
  (t) => [
    check("aceites_documento_tipo_check", sql`${t.tipo} IN ('contrato','termo')`),
    check("aceites_documento_aceite_check", sql`(${t.aceitoEm} IS NULL) = (${t.aceitoNome} IS NULL)`),
    index("aceites_documento_cliente_idx").on(t.clienteId, t.criadoEm),
  ],
);

// Google Agenda (etapa 14). Uma conta Google por usuária; o refresh token fica cifrado (AES-GCM, chave derivada do AUTH_SECRET).
// agendaId é a agenda secundária que o sistema cria na conta dela; só ela recebe eventos.
export const googleContas = pgTable("google_contas", {
  usuarioId: uuid("usuario_id").primaryKey().references(() => usuarios.id, { onDelete: "cascade" }),
  email: text("email"),
  refreshTokenCifrado: text("refresh_token_cifrado").notNull(),
  agendaId: text("agenda_id"),
  conectadoEm: timestamp("conectado_em", { withTimezone: true }).notNull().defaultNow(),
  sincronizadoEm: timestamp("sincronizado_em", { withTimezone: true }),
  erro: text("erro"),
});

// Evento já enviado: chave "atd:<atendimento>" ou "aula:<horário>:<data>"; hash do conteúdo enviado evita reenvio.
export const googleEventos = pgTable(
  "google_eventos",
  {
    usuarioId: uuid("usuario_id").notNull().references(() => googleContas.usuarioId, { onDelete: "cascade" }),
    chave: text("chave").notNull(),
    eventoId: text("evento_id").notNull(),
    hash: text("hash").notNull(),
    data: date("data").notNull(),
  },
  (t) => [primaryKey({ columns: [t.usuarioId, t.chave] }), index("google_eventos_data_idx").on(t.usuarioId, t.data)],
);

// ---------- Anamnese estruturada (migration 0020) ----------

// Cada salvamento é uma versão nova (histórico); a mais recente é a atual. Dado de saúde:
// acesso pela ficha do cliente com log em acessos_prontuario. autorId nulo = importada do texto antigo.
export const anamneses = pgTable(
  "anamneses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clienteId: uuid("cliente_id").notNull().references(() => clientes.id),
    dados: jsonb("dados").$type<Record<string, string | number | string[]>>().notNull(),
    autorId: uuid("autor_id").references(() => usuarios.id),
    autorNome: text("autor_nome").notNull(),
    autorCrefito: text("autor_crefito"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("anamneses_cliente_idx").on(t.clienteId, t.criadoEm)],
);
