CREATE TABLE "google_contas" (
	"usuario_id" uuid PRIMARY KEY NOT NULL,
	"email" text,
	"refresh_token_cifrado" text NOT NULL,
	"agenda_id" text,
	"conectado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"sincronizado_em" timestamp with time zone,
	"erro" text
);
--> statement-breakpoint
CREATE TABLE "google_eventos" (
	"usuario_id" uuid NOT NULL,
	"chave" text NOT NULL,
	"evento_id" text NOT NULL,
	"hash" text NOT NULL,
	"data" date NOT NULL,
	CONSTRAINT "google_eventos_usuario_id_chave_pk" PRIMARY KEY("usuario_id","chave")
);
--> statement-breakpoint
ALTER TABLE "google_contas" ADD CONSTRAINT "google_contas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "google_eventos" ADD CONSTRAINT "google_eventos_usuario_id_google_contas_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."google_contas"("usuario_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "google_eventos_data_idx" ON "google_eventos" USING btree ("usuario_id","data");