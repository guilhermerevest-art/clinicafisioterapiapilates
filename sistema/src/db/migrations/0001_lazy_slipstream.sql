CREATE TABLE "aulas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"horario_id" uuid NOT NULL,
	"data" date NOT NULL,
	CONSTRAINT "aulas_horario_data_unique" UNIQUE("horario_id","data")
);
--> statement-breakpoint
CREATE TABLE "configuracoes" (
	"chave" text PRIMARY KEY NOT NULL,
	"valor" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "matriculas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"turma_id" uuid NOT NULL,
	"inicio" date NOT NULL,
	"fim" date,
	"forma_pagamento" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "matriculas_forma_check" CHECK ("matriculas"."forma_pagamento" IN ('mensalidade','gympass','totalpass')),
	CONSTRAINT "matriculas_fim_check" CHECK ("matriculas"."fim" IS NULL OR "matriculas"."fim" >= "matriculas"."inicio")
);
--> statement-breakpoint
CREATE TABLE "presencas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"aula_id" uuid NOT NULL,
	"cliente_id" uuid NOT NULL,
	"status" text NOT NULL,
	"registrado_por" uuid NOT NULL,
	"registrado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "presencas_aula_cliente_unique" UNIQUE("aula_id","cliente_id"),
	CONSTRAINT "presencas_status_check" CHECK ("presencas"."status" IN ('presente','falta','falta_justificada'))
);
--> statement-breakpoint
CREATE TABLE "reposicoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"origem_aula_id" uuid NOT NULL,
	"valida_ate" date NOT NULL,
	"aula_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reposicoes_origem_cliente_unique" UNIQUE("origem_aula_id","cliente_id")
);
--> statement-breakpoint
CREATE TABLE "turma_horarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"turma_id" uuid NOT NULL,
	"dia_semana" smallint NOT NULL,
	"inicio" text NOT NULL,
	"fim" text NOT NULL,
	CONSTRAINT "turma_horarios_dia_check" CHECK ("turma_horarios"."dia_semana" BETWEEN 1 AND 6),
	CONSTRAINT "turma_horarios_fim_check" CHECK ("turma_horarios"."fim" > "turma_horarios"."inicio")
);
--> statement-breakpoint
CREATE TABLE "turmas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"professora_id" uuid NOT NULL,
	"capacidade" integer NOT NULL,
	"ativa" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "turmas_capacidade_check" CHECK ("turmas"."capacidade" > 0)
);
--> statement-breakpoint
ALTER TABLE "aulas" ADD CONSTRAINT "aulas_horario_id_turma_horarios_id_fk" FOREIGN KEY ("horario_id") REFERENCES "public"."turma_horarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matriculas" ADD CONSTRAINT "matriculas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matriculas" ADD CONSTRAINT "matriculas_turma_id_turmas_id_fk" FOREIGN KEY ("turma_id") REFERENCES "public"."turmas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presencas" ADD CONSTRAINT "presencas_aula_id_aulas_id_fk" FOREIGN KEY ("aula_id") REFERENCES "public"."aulas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presencas" ADD CONSTRAINT "presencas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presencas" ADD CONSTRAINT "presencas_registrado_por_usuarios_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reposicoes" ADD CONSTRAINT "reposicoes_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reposicoes" ADD CONSTRAINT "reposicoes_origem_aula_id_aulas_id_fk" FOREIGN KEY ("origem_aula_id") REFERENCES "public"."aulas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reposicoes" ADD CONSTRAINT "reposicoes_aula_id_aulas_id_fk" FOREIGN KEY ("aula_id") REFERENCES "public"."aulas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turma_horarios" ADD CONSTRAINT "turma_horarios_turma_id_turmas_id_fk" FOREIGN KEY ("turma_id") REFERENCES "public"."turmas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_professora_id_usuarios_id_fk" FOREIGN KEY ("professora_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;