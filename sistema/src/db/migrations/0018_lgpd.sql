CREATE TABLE "consentimentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"acao" text NOT NULL,
	"versao" text,
	"registrado_por" uuid,
	"em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consentimentos_tipo_check" CHECK ("consentimentos"."tipo" IN ('termo','biometria','whatsapp')),
	CONSTRAINT "consentimentos_acao_check" CHECK ("consentimentos"."acao" IN ('aceite','revogacao'))
);
--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "anonimizado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "exportacoes" ADD COLUMN "cliente_id" uuid;--> statement-breakpoint
ALTER TABLE "consentimentos" ADD CONSTRAINT "consentimentos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consentimentos" ADD CONSTRAINT "consentimentos_registrado_por_usuarios_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consentimentos_cliente_idx" ON "consentimentos" USING btree ("cliente_id","em");--> statement-breakpoint
ALTER TABLE "exportacoes" ADD CONSTRAINT "exportacoes_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Histórico inicial a partir do que o cadastro já guarda.
INSERT INTO "consentimentos" ("cliente_id", "tipo", "acao", "versao", "em")
SELECT "id", 'termo', 'aceite', "consentimento_versao", "consentimento_em" FROM "clientes";--> statement-breakpoint
INSERT INTO "consentimentos" ("cliente_id", "tipo", "acao", "em")
SELECT "id", 'biometria', 'aceite', "biometria_consentimento_em" FROM "clientes" WHERE "biometria_consentimento_em" IS NOT NULL;
