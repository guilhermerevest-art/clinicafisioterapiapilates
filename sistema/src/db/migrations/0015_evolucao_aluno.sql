CREATE TABLE "adendos_avaliacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"avaliacao_id" uuid NOT NULL,
	"profissional_id" uuid NOT NULL,
	"profissional_nome" text NOT NULL,
	"profissional_crefito" text NOT NULL,
	"texto" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "avaliacoes_funcionais" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"data" date NOT NULL,
	"nivel" text,
	"objetivos" text,
	"observacoes" text,
	"proxima_reavaliacao" date NOT NULL,
	"profissional_id" uuid NOT NULL,
	"profissional_nome" text NOT NULL,
	"profissional_crefito" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "avaliacoes_funcionais_nivel_check" CHECK ("avaliacoes_funcionais"."nivel" IS NULL OR "avaliacoes_funcionais"."nivel" IN ('iniciante','intermediario','avancado'))
);
--> statement-breakpoint
CREATE TABLE "frases_prontas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"texto" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "medidas_avaliacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"avaliacao_id" uuid NOT NULL,
	"teste_id" uuid NOT NULL,
	"lado" text,
	"valor_numero" real,
	"valor_texto" text,
	CONSTRAINT "medidas_avaliacao_unique" UNIQUE NULLS NOT DISTINCT("avaliacao_id","teste_id","lado"),
	CONSTRAINT "medidas_avaliacao_lado_check" CHECK ("medidas_avaliacao"."lado" IS NULL OR "medidas_avaliacao"."lado" IN ('direito','esquerdo')),
	CONSTRAINT "medidas_avaliacao_valor_check" CHECK ("medidas_avaliacao"."valor_numero" IS NOT NULL OR "medidas_avaliacao"."valor_texto" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "testes_catalogo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"unidade" text,
	"tipo" text DEFAULT 'numero' NOT NULL,
	"tem_lado" boolean DEFAULT false NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "testes_catalogo_tipo_check" CHECK ("testes_catalogo"."tipo" IN ('numero','texto'))
);
--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "reavaliacao_meses" smallint;--> statement-breakpoint
ALTER TABLE "adendos_avaliacao" ADD CONSTRAINT "adendos_avaliacao_avaliacao_id_avaliacoes_funcionais_id_fk" FOREIGN KEY ("avaliacao_id") REFERENCES "public"."avaliacoes_funcionais"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adendos_avaliacao" ADD CONSTRAINT "adendos_avaliacao_profissional_id_usuarios_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avaliacoes_funcionais" ADD CONSTRAINT "avaliacoes_funcionais_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avaliacoes_funcionais" ADD CONSTRAINT "avaliacoes_funcionais_profissional_id_usuarios_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "frases_prontas" ADD CONSTRAINT "frases_prontas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medidas_avaliacao" ADD CONSTRAINT "medidas_avaliacao_avaliacao_id_avaliacoes_funcionais_id_fk" FOREIGN KEY ("avaliacao_id") REFERENCES "public"."avaliacoes_funcionais"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medidas_avaliacao" ADD CONSTRAINT "medidas_avaliacao_teste_id_testes_catalogo_id_fk" FOREIGN KEY ("teste_id") REFERENCES "public"."testes_catalogo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "adendos_avaliacao_idx" ON "adendos_avaliacao" USING btree ("avaliacao_id","criado_em");--> statement-breakpoint
CREATE INDEX "avaliacoes_funcionais_cliente_idx" ON "avaliacoes_funcionais" USING btree ("cliente_id","data");--> statement-breakpoint
CREATE INDEX "frases_prontas_usuario_idx" ON "frases_prontas" USING btree ("usuario_id");--> statement-breakpoint
INSERT INTO "testes_catalogo" ("nome", "unidade", "tipo", "tem_lado", "ordem") VALUES
  ('Dor (escala de 0 a 10)', 'pontos', 'numero', false, 1),
  ('Sentar e alcançar', 'cm', 'numero', false, 2),
  ('Prancha ventral', 's', 'numero', false, 3),
  ('Equilíbrio em um pé', 's', 'numero', true, 4),
  ('Ponte de glúteo (repetições em 30 s)', 'rep.', 'numero', false, 5),
  ('Observação postural', NULL, 'texto', false, 6);
