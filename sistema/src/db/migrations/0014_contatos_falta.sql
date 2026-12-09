CREATE TABLE "contatos_falta" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"meio" text NOT NULL,
	"observacao" text,
	"em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contatos_falta_meio_check" CHECK ("contatos_falta"."meio" IN ('whatsapp','manual'))
);
--> statement-breakpoint
ALTER TABLE "contatos_falta" ADD CONSTRAINT "contatos_falta_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contatos_falta" ADD CONSTRAINT "contatos_falta_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contatos_falta_cliente_idx" ON "contatos_falta" USING btree ("cliente_id","em");