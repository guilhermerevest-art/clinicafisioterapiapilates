CREATE TABLE "anamneses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"dados" jsonb NOT NULL,
	"autor_id" uuid,
	"autor_nome" text NOT NULL,
	"autor_crefito" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "avaliacoes_funcionais" ADD COLUMN "tipo" text DEFAULT 'pilates' NOT NULL;--> statement-breakpoint
ALTER TABLE "avaliacoes_funcionais" ADD COLUMN "exame" jsonb;--> statement-breakpoint
ALTER TABLE "anamneses" ADD CONSTRAINT "anamneses_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anamneses" ADD CONSTRAINT "anamneses_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "anamneses_cliente_idx" ON "anamneses" USING btree ("cliente_id","criado_em");--> statement-breakpoint
ALTER TABLE "avaliacoes_funcionais" ADD CONSTRAINT "avaliacoes_funcionais_tipo_check" CHECK ("avaliacoes_funcionais"."tipo" IN ('pilates','fisio'));--> statement-breakpoint
-- A anamnese em texto livre do cadastro vira a 1ª versão da anamnese estruturada (campo Observações).
-- A coluna antiga fica intacta (permite voltar à versão anterior do sistema sem perder nada).
INSERT INTO "anamneses" ("cliente_id", "dados", "autor_nome", "criado_em")
SELECT "id", jsonb_build_object('observacoes', btrim("anamnese_pilates")), 'Cadastro anterior', "criado_em"
FROM "clientes"
WHERE "anamnese_pilates" IS NOT NULL AND btrim("anamnese_pilates") <> '' AND "anonimizado_em" IS NULL;
