CREATE TABLE "aceites_documento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"titulo" text NOT NULL,
	"texto" text NOT NULL,
	"hash" text NOT NULL,
	"token_hash" text,
	"expira_em" timestamp with time zone NOT NULL,
	"criado_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"aceito_em" timestamp with time zone,
	"aceito_nome" text,
	"aceito_ip" text,
	"aceito_navegador" text,
	"substituido_em" timestamp with time zone,
	CONSTRAINT "aceites_documento_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "aceites_documento_tipo_check" CHECK ("aceites_documento"."tipo" IN ('contrato','termo')),
	CONSTRAINT "aceites_documento_aceite_check" CHECK (("aceites_documento"."aceito_em" IS NULL) = ("aceites_documento"."aceito_nome" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "notas_fiscais" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pagamento_id" uuid NOT NULL,
	"cliente_id" uuid NOT NULL,
	"valor_centavos" integer NOT NULL,
	"status" text DEFAULT 'pendente' NOT NULL,
	"asaas_nota_id" text,
	"numero" text,
	"pdf_url" text,
	"xml_url" text,
	"erro" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notas_fiscais_pagamento_id_unique" UNIQUE("pagamento_id"),
	CONSTRAINT "notas_fiscais_asaas_nota_id_unique" UNIQUE("asaas_nota_id"),
	CONSTRAINT "notas_fiscais_status_check" CHECK ("notas_fiscais"."status" IN ('pendente','agendada','autorizada','erro','cancelando','cancelada'))
);
--> statement-breakpoint
ALTER TABLE "atendimentos" ADD COLUMN "serie_id" uuid;--> statement-breakpoint
ALTER TABLE "aceites_documento" ADD CONSTRAINT "aceites_documento_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aceites_documento" ADD CONSTRAINT "aceites_documento_criado_por_usuarios_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notas_fiscais" ADD CONSTRAINT "notas_fiscais_pagamento_id_pagamentos_id_fk" FOREIGN KEY ("pagamento_id") REFERENCES "public"."pagamentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notas_fiscais" ADD CONSTRAINT "notas_fiscais_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "aceites_documento_cliente_idx" ON "aceites_documento" USING btree ("cliente_id","criado_em");--> statement-breakpoint
CREATE INDEX "notas_fiscais_status_idx" ON "notas_fiscais" USING btree ("status");--> statement-breakpoint
CREATE INDEX "atendimentos_serie_idx" ON "atendimentos" USING btree ("serie_id");