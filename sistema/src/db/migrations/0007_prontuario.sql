CREATE TABLE "acessos_prontuario" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"cliente_id" uuid NOT NULL,
	"em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "adendos_prontuario" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"registro_id" uuid NOT NULL,
	"profissional_id" uuid NOT NULL,
	"profissional_nome" text NOT NULL,
	"profissional_crefito" text NOT NULL,
	"texto" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "registros_prontuario" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"atendimento_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"profissional_id" uuid NOT NULL,
	"profissional_nome" text NOT NULL,
	"profissional_crefito" text NOT NULL,
	"queixa_principal" text,
	"historico" text,
	"exame_fisico" text,
	"diagnostico" text,
	"objetivos" text,
	"plano_tratamento" text,
	"texto" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"arquivado_em" timestamp with time zone,
	"arquivado_por" uuid,
	"motivo_arquivo" text,
	CONSTRAINT "registros_prontuario_atendimento_id_unique" UNIQUE("atendimento_id"),
	CONSTRAINT "registros_prontuario_tipo_check" CHECK ("registros_prontuario"."tipo" IN ('avaliacao','evolucao')),
	CONSTRAINT "registros_prontuario_conteudo_check" CHECK (("registros_prontuario"."tipo" = 'evolucao' AND "registros_prontuario"."texto" IS NOT NULL) OR ("registros_prontuario"."tipo" = 'avaliacao' AND "registros_prontuario"."queixa_principal" IS NOT NULL)),
	CONSTRAINT "registros_prontuario_arquivo_check" CHECK (("registros_prontuario"."arquivado_em" IS NULL) = ("registros_prontuario"."arquivado_por" IS NULL) AND ("registros_prontuario"."arquivado_em" IS NULL) = ("registros_prontuario"."motivo_arquivo" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "acessos_prontuario" ADD CONSTRAINT "acessos_prontuario_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "acessos_prontuario" ADD CONSTRAINT "acessos_prontuario_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adendos_prontuario" ADD CONSTRAINT "adendos_prontuario_registro_id_registros_prontuario_id_fk" FOREIGN KEY ("registro_id") REFERENCES "public"."registros_prontuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adendos_prontuario" ADD CONSTRAINT "adendos_prontuario_profissional_id_usuarios_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registros_prontuario" ADD CONSTRAINT "registros_prontuario_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registros_prontuario" ADD CONSTRAINT "registros_prontuario_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registros_prontuario" ADD CONSTRAINT "registros_prontuario_profissional_id_usuarios_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registros_prontuario" ADD CONSTRAINT "registros_prontuario_arquivado_por_usuarios_id_fk" FOREIGN KEY ("arquivado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "acessos_prontuario_em_idx" ON "acessos_prontuario" USING btree ("em");--> statement-breakpoint
CREATE INDEX "acessos_prontuario_cliente_idx" ON "acessos_prontuario" USING btree ("cliente_id","em");--> statement-breakpoint
CREATE INDEX "adendos_prontuario_registro_idx" ON "adendos_prontuario" USING btree ("registro_id","criado_em");--> statement-breakpoint
CREATE INDEX "registros_prontuario_cliente_idx" ON "registros_prontuario" USING btree ("cliente_id","criado_em");