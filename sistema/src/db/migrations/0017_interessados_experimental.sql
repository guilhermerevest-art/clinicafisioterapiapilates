CREATE TABLE "aulas_experimentais" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"interessado_id" uuid NOT NULL,
	"horario_id" uuid NOT NULL,
	"data" date NOT NULL,
	"status" text DEFAULT 'marcada' NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aulas_experimentais_status_check" CHECK ("aulas_experimentais"."status" IN ('marcada','veio','faltou','cancelada'))
);
--> statement-breakpoint
CREATE TABLE "interessados" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"telefone" text NOT NULL,
	"origem" text NOT NULL,
	"interesse" text DEFAULT 'pilates' NOT NULL,
	"observacao" text,
	"aceita_whatsapp" boolean DEFAULT true NOT NULL,
	"consentimento_em" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'novo' NOT NULL,
	"motivo_nao_seguiu" text,
	"cliente_id" uuid,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"encerrado_em" timestamp with time zone,
	CONSTRAINT "interessados_origem_check" CHECK ("interessados"."origem" IN ('instagram','site','indicacao','gympass','totalpass','passou_na_frente','outro')),
	CONSTRAINT "interessados_interesse_check" CHECK ("interessados"."interesse" IN ('pilates','fisio','os_dois')),
	CONSTRAINT "interessados_status_check" CHECK ("interessados"."status" IN ('novo','virou_cliente','nao_seguiu'))
);
--> statement-breakpoint
ALTER TABLE "mensagens_whatsapp" ALTER COLUMN "cliente_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "mensagens_whatsapp" ADD COLUMN "interessado_id" uuid;--> statement-breakpoint
ALTER TABLE "aulas_experimentais" ADD CONSTRAINT "aulas_experimentais_interessado_id_interessados_id_fk" FOREIGN KEY ("interessado_id") REFERENCES "public"."interessados"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aulas_experimentais" ADD CONSTRAINT "aulas_experimentais_horario_id_turma_horarios_id_fk" FOREIGN KEY ("horario_id") REFERENCES "public"."turma_horarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aulas_experimentais" ADD CONSTRAINT "aulas_experimentais_criado_por_usuarios_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interessados" ADD CONSTRAINT "interessados_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interessados" ADD CONSTRAINT "interessados_criado_por_usuarios_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "aulas_experimentais_horario_data_idx" ON "aulas_experimentais" USING btree ("horario_id","data");--> statement-breakpoint
CREATE UNIQUE INDEX "aulas_experimentais_ativa_unique" ON "aulas_experimentais" USING btree ("interessado_id","horario_id","data") WHERE status <> 'cancelada';--> statement-breakpoint
CREATE INDEX "aulas_experimentais_interessado_idx" ON "aulas_experimentais" USING btree ("interessado_id");--> statement-breakpoint
CREATE INDEX "interessados_criado_idx" ON "interessados" USING btree ("criado_em");--> statement-breakpoint
ALTER TABLE "mensagens_whatsapp" ADD CONSTRAINT "mensagens_whatsapp_interessado_id_interessados_id_fk" FOREIGN KEY ("interessado_id") REFERENCES "public"."interessados"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens_whatsapp" ADD CONSTRAINT "mensagens_whatsapp_destino_check" CHECK (("mensagens_whatsapp"."cliente_id" IS NULL) <> ("mensagens_whatsapp"."interessado_id" IS NULL));