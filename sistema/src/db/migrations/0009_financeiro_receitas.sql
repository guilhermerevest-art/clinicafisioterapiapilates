CREATE TABLE "cobrancas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"descricao" text NOT NULL,
	"origem" text NOT NULL,
	"centro_custo" text DEFAULT 'geral' NOT NULL,
	"plano_cliente_id" uuid,
	"competencia" date,
	"pacote_id" uuid,
	"parcela" smallint,
	"atendimento_id" uuid,
	"valor_centavos" integer NOT NULL,
	"desconto_centavos" integer DEFAULT 0 NOT NULL,
	"vencimento" date NOT NULL,
	"observacao" text,
	"cancelada_em" timestamp with time zone,
	"motivo_cancelamento" text,
	"asaas_pagamento_id" text,
	"asaas_link" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cobrancas_atendimento_id_unique" UNIQUE("atendimento_id"),
	CONSTRAINT "cobrancas_asaas_pagamento_id_unique" UNIQUE("asaas_pagamento_id"),
	CONSTRAINT "cobrancas_plano_competencia_unique" UNIQUE("plano_cliente_id","competencia"),
	CONSTRAINT "cobrancas_pacote_parcela_unique" UNIQUE("pacote_id","parcela"),
	CONSTRAINT "cobrancas_origem_check" CHECK ("cobrancas"."origem" IN ('mensalidade','pacote','atendimento','manual')),
	CONSTRAINT "cobrancas_centro_check" CHECK ("cobrancas"."centro_custo" IN ('pilates','fisio','geral')),
	CONSTRAINT "cobrancas_valor_check" CHECK ("cobrancas"."valor_centavos" > 0 AND "cobrancas"."desconto_centavos" >= 0 AND "cobrancas"."desconto_centavos" < "cobrancas"."valor_centavos"),
	CONSTRAINT "cobrancas_cancelada_check" CHECK (("cobrancas"."cancelada_em" IS NULL) = ("cobrancas"."motivo_cancelamento" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "eventos_asaas" (
	"id" text PRIMARY KEY NOT NULL,
	"evento" text NOT NULL,
	"recebido_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pagamento_cobrancas" (
	"pagamento_id" uuid NOT NULL,
	"cobranca_id" uuid NOT NULL,
	"valor_centavos" integer NOT NULL,
	CONSTRAINT "pagamento_cobrancas_pagamento_id_cobranca_id_pk" PRIMARY KEY("pagamento_id","cobranca_id"),
	CONSTRAINT "pagamento_cobrancas_valor_check" CHECK ("pagamento_cobrancas"."valor_centavos" > 0)
);
--> statement-breakpoint
CREATE TABLE "pagamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"valor_centavos" integer NOT NULL,
	"data" date NOT NULL,
	"forma" text NOT NULL,
	"observacao" text,
	"registrado_por" uuid,
	"asaas_pagamento_id" text,
	"estornado_em" timestamp with time zone,
	"motivo_estorno" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pagamentos_asaas_pagamento_id_unique" UNIQUE("asaas_pagamento_id"),
	CONSTRAINT "pagamentos_valor_check" CHECK ("pagamentos"."valor_centavos" > 0),
	CONSTRAINT "pagamentos_forma_check" CHECK ("pagamentos"."forma" IN ('dinheiro','pix','cartao_debito','cartao_credito','transferencia','boleto')),
	CONSTRAINT "pagamentos_estorno_check" CHECK (("pagamentos"."estornado_em" IS NULL) = ("pagamentos"."motivo_estorno" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "pausas_plano" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plano_cliente_id" uuid NOT NULL,
	"inicio" date NOT NULL,
	"fim" date NOT NULL,
	"motivo" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pausas_plano_fim_check" CHECK ("pausas_plano"."fim" >= "pausas_plano"."inicio")
);
--> statement-breakpoint
CREATE TABLE "planos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"tipo" text NOT NULL,
	"valor_centavos" integer NOT NULL,
	"vezes_semana" smallint,
	"sessoes" integer,
	"validade_dias" integer,
	"servico" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planos_tipo_check" CHECK ("planos"."tipo" IN ('mensalidade_pilates','pacote_fisio','avulso')),
	CONSTRAINT "planos_valor_check" CHECK ("planos"."valor_centavos" >= 0),
	CONSTRAINT "planos_servico_check" CHECK ("planos"."servico" IS NULL OR "planos"."servico" IN ('consulta','sessao','aula','outro'))
);
--> statement-breakpoint
CREATE TABLE "planos_cliente" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"plano_id" uuid NOT NULL,
	"inicio" date NOT NULL,
	"fim" date,
	"valor_centavos" integer NOT NULL,
	"motivo_valor" text,
	"dia_vencimento" smallint NOT NULL,
	"forma_pilates" text DEFAULT 'mensalidade' NOT NULL,
	"forma_prevista" text,
	"max_cobrancas" integer,
	"status" text DEFAULT 'ativo' NOT NULL,
	"motivo_cancelamento" text,
	"asaas_assinatura_id" text,
	"asaas_tipo" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planos_cliente_asaas_assinatura_id_unique" UNIQUE("asaas_assinatura_id"),
	CONSTRAINT "planos_cliente_status_check" CHECK ("planos_cliente"."status" IN ('ativo','pausado','cancelado','encerrado')),
	CONSTRAINT "planos_cliente_forma_check" CHECK ("planos_cliente"."forma_pilates" IN ('mensalidade','gympass','totalpass')),
	CONSTRAINT "planos_cliente_dia_check" CHECK ("planos_cliente"."dia_vencimento" BETWEEN 1 AND 28),
	CONSTRAINT "planos_cliente_valor_check" CHECK ("planos_cliente"."valor_centavos" >= 0),
	CONSTRAINT "planos_cliente_fim_check" CHECK ("planos_cliente"."fim" IS NULL OR "planos_cliente"."fim" >= "planos_cliente"."inicio"),
	CONSTRAINT "planos_cliente_asaas_check" CHECK ("planos_cliente"."asaas_tipo" IS NULL OR "planos_cliente"."asaas_tipo" IN ('CREDIT_CARD','PIX','BOLETO','UNDEFINED'))
);
--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "asaas_cliente_id" text;--> statement-breakpoint
ALTER TABLE "cobrancas" ADD CONSTRAINT "cobrancas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cobrancas" ADD CONSTRAINT "cobrancas_plano_cliente_id_planos_cliente_id_fk" FOREIGN KEY ("plano_cliente_id") REFERENCES "public"."planos_cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cobrancas" ADD CONSTRAINT "cobrancas_pacote_id_pacotes_id_fk" FOREIGN KEY ("pacote_id") REFERENCES "public"."pacotes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cobrancas" ADD CONSTRAINT "cobrancas_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagamento_cobrancas" ADD CONSTRAINT "pagamento_cobrancas_pagamento_id_pagamentos_id_fk" FOREIGN KEY ("pagamento_id") REFERENCES "public"."pagamentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagamento_cobrancas" ADD CONSTRAINT "pagamento_cobrancas_cobranca_id_cobrancas_id_fk" FOREIGN KEY ("cobranca_id") REFERENCES "public"."cobrancas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_registrado_por_usuarios_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pausas_plano" ADD CONSTRAINT "pausas_plano_plano_cliente_id_planos_cliente_id_fk" FOREIGN KEY ("plano_cliente_id") REFERENCES "public"."planos_cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planos_cliente" ADD CONSTRAINT "planos_cliente_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planos_cliente" ADD CONSTRAINT "planos_cliente_plano_id_planos_id_fk" FOREIGN KEY ("plano_id") REFERENCES "public"."planos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cobrancas_cliente_idx" ON "cobrancas" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "cobrancas_vencimento_idx" ON "cobrancas" USING btree ("vencimento");--> statement-breakpoint
CREATE INDEX "pagamento_cobrancas_cobranca_idx" ON "pagamento_cobrancas" USING btree ("cobranca_id");--> statement-breakpoint
CREATE INDEX "pagamentos_data_idx" ON "pagamentos" USING btree ("data");--> statement-breakpoint
CREATE UNIQUE INDEX "planos_cliente_vigente_unique" ON "planos_cliente" USING btree ("cliente_id") WHERE status IN ('ativo','pausado');--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_asaas_cliente_id_unique" UNIQUE("asaas_cliente_id");