CREATE TABLE "checkins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"data" date NOT NULL,
	"aula_id" uuid,
	"origem" text NOT NULL,
	"plataforma" text,
	"plataforma_status" text,
	"plataforma_detalhe" text,
	"registrado_por" uuid NOT NULL,
	"em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checkins_cliente_data_aula_unique" UNIQUE NULLS NOT DISTINCT("cliente_id","data","aula_id"),
	CONSTRAINT "checkins_origem_check" CHECK ("checkins"."origem" IN ('rosto','manual')),
	CONSTRAINT "checkins_plataforma_check" CHECK ("checkins"."plataforma" IS NULL OR "checkins"."plataforma" IN ('gympass','totalpass')),
	CONSTRAINT "checkins_plataforma_status_check" CHECK ("checkins"."plataforma_status" IS NULL OR "checkins"."plataforma_status" IN ('aguardando_app','validado','erro','sem_credenciais'))
);
--> statement-breakpoint
CREATE TABLE "checkins_plataforma" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plataforma" text NOT NULL,
	"chave" text NOT NULL,
	"confirmacao_url" text,
	"expira_em" timestamp with time zone,
	"payload" jsonb NOT NULL,
	"recebido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"validado_em" timestamp with time zone,
	"checkin_id" uuid,
	CONSTRAINT "checkins_plataforma_plataforma_check" CHECK ("checkins_plataforma"."plataforma" IN ('gympass','totalpass'))
);
--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "biometria_consentimento_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "biometria_descritor" real[];--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "gympass_id" text;--> statement-breakpoint
ALTER TABLE "checkins" ADD CONSTRAINT "checkins_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkins" ADD CONSTRAINT "checkins_aula_id_aulas_id_fk" FOREIGN KEY ("aula_id") REFERENCES "public"."aulas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkins" ADD CONSTRAINT "checkins_registrado_por_usuarios_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkins_plataforma" ADD CONSTRAINT "checkins_plataforma_checkin_id_checkins_id_fk" FOREIGN KEY ("checkin_id") REFERENCES "public"."checkins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "checkins_plataforma_chave_idx" ON "checkins_plataforma" USING btree ("plataforma","chave","recebido_em");--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_gympass_id_unique" UNIQUE("gympass_id");