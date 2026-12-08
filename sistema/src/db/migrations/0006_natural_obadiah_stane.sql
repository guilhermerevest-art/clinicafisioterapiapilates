CREATE TABLE "atendimentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"profissional_id" uuid NOT NULL,
	"data" date NOT NULL,
	"inicio" text NOT NULL,
	"fim" text NOT NULL,
	"tipo" text NOT NULL,
	"status" text DEFAULT 'agendado' NOT NULL,
	"pacote_id" uuid,
	"observacao" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "atendimentos_tipo_check" CHECK ("atendimentos"."tipo" IN ('consulta','sessao')),
	CONSTRAINT "atendimentos_status_check" CHECK ("atendimentos"."status" IN ('agendado','confirmado','realizado','faltou','cancelado')),
	CONSTRAINT "atendimentos_fim_check" CHECK ("atendimentos"."fim" > "atendimentos"."inicio"),
	CONSTRAINT "atendimentos_pacote_check" CHECK ("atendimentos"."pacote_id" IS NULL OR "atendimentos"."status" IN ('realizado','faltou'))
);
--> statement-breakpoint
CREATE TABLE "pacotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"sessoes" integer NOT NULL,
	"valor_centavos" integer NOT NULL,
	"inicio" date NOT NULL,
	"valido_ate" date,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pacotes_sessoes_check" CHECK ("pacotes"."sessoes" > 0),
	CONSTRAINT "pacotes_valor_check" CHECK ("pacotes"."valor_centavos" >= 0),
	CONSTRAINT "pacotes_validade_check" CHECK ("pacotes"."valido_ate" IS NULL OR "pacotes"."valido_ate" >= "pacotes"."inicio")
);
--> statement-breakpoint
ALTER TABLE "atendimentos" ADD CONSTRAINT "atendimentos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atendimentos" ADD CONSTRAINT "atendimentos_profissional_id_usuarios_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atendimentos" ADD CONSTRAINT "atendimentos_pacote_id_pacotes_id_fk" FOREIGN KEY ("pacote_id") REFERENCES "public"."pacotes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pacotes" ADD CONSTRAINT "pacotes_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "atendimentos_profissional_data_idx" ON "atendimentos" USING btree ("profissional_id","data");--> statement-breakpoint
CREATE INDEX "atendimentos_pacote_idx" ON "atendimentos" USING btree ("pacote_id");