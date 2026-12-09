CREATE TABLE "categorias_despesa" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"ativa" boolean DEFAULT true NOT NULL,
	CONSTRAINT "categorias_despesa_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "despesas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"descricao" text NOT NULL,
	"categoria_id" uuid NOT NULL,
	"centro_custo" text DEFAULT 'geral' NOT NULL,
	"valor_centavos" integer NOT NULL,
	"vencimento" date NOT NULL,
	"pago_em" date,
	"forma" text,
	"recorrente_id" uuid,
	"grupo_id" uuid,
	"parcela" smallint,
	"total_parcelas" smallint,
	"comissao_de" uuid,
	"competencia" date,
	"observacao" text,
	"cancelada_em" timestamp with time zone,
	"motivo_cancelamento" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "despesas_recorrente_vencimento_unique" UNIQUE("recorrente_id","vencimento"),
	CONSTRAINT "despesas_comissao_unique" UNIQUE("comissao_de","competencia"),
	CONSTRAINT "despesas_centro_check" CHECK ("despesas"."centro_custo" IN ('pilates','fisio','geral')),
	CONSTRAINT "despesas_valor_check" CHECK ("despesas"."valor_centavos" > 0),
	CONSTRAINT "despesas_forma_check" CHECK ("despesas"."forma" IS NULL OR "despesas"."forma" IN ('dinheiro','pix','cartao_debito','cartao_credito','transferencia','boleto')),
	CONSTRAINT "despesas_pago_check" CHECK (("despesas"."pago_em" IS NULL) = ("despesas"."forma" IS NULL)),
	CONSTRAINT "despesas_cancelada_check" CHECK (("despesas"."cancelada_em" IS NULL) = ("despesas"."motivo_cancelamento" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "despesas_recorrentes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"descricao" text NOT NULL,
	"categoria_id" uuid NOT NULL,
	"centro_custo" text DEFAULT 'geral' NOT NULL,
	"valor_centavos" integer NOT NULL,
	"dia" smallint NOT NULL,
	"inicio" date NOT NULL,
	"fim" date,
	"ativa" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "despesas_recorrentes_centro_check" CHECK ("despesas_recorrentes"."centro_custo" IN ('pilates','fisio','geral')),
	CONSTRAINT "despesas_recorrentes_valor_check" CHECK ("despesas_recorrentes"."valor_centavos" > 0),
	CONSTRAINT "despesas_recorrentes_dia_check" CHECK ("despesas_recorrentes"."dia" BETWEEN 1 AND 28)
);
--> statement-breakpoint
CREATE TABLE "regras_comissao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profissional_id" uuid NOT NULL,
	"base" text NOT NULL,
	"tipo" text NOT NULL,
	"valor" integer NOT NULL,
	"ativa" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "regras_comissao_base_check" CHECK ("regras_comissao"."base" IN ('aula','atendimento')),
	CONSTRAINT "regras_comissao_tipo_check" CHECK ("regras_comissao"."tipo" IN ('fixo','percentual') AND ("regras_comissao"."base" = 'atendimento' OR "regras_comissao"."tipo" = 'fixo')),
	CONSTRAINT "regras_comissao_valor_check" CHECK ("regras_comissao"."valor" > 0 AND ("regras_comissao"."tipo" = 'fixo' OR "regras_comissao"."valor" <= 10000))
);
--> statement-breakpoint
ALTER TABLE "despesas" ADD CONSTRAINT "despesas_categoria_id_categorias_despesa_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categorias_despesa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "despesas" ADD CONSTRAINT "despesas_recorrente_id_despesas_recorrentes_id_fk" FOREIGN KEY ("recorrente_id") REFERENCES "public"."despesas_recorrentes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "despesas" ADD CONSTRAINT "despesas_comissao_de_usuarios_id_fk" FOREIGN KEY ("comissao_de") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "despesas_recorrentes" ADD CONSTRAINT "despesas_recorrentes_categoria_id_categorias_despesa_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categorias_despesa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "regras_comissao" ADD CONSTRAINT "regras_comissao_profissional_id_usuarios_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "despesas_vencimento_idx" ON "despesas" USING btree ("vencimento");--> statement-breakpoint
CREATE INDEX "despesas_pago_idx" ON "despesas" USING btree ("pago_em");--> statement-breakpoint
CREATE UNIQUE INDEX "regras_comissao_ativa_unique" ON "regras_comissao" USING btree ("profissional_id","base") WHERE ativa;