CREATE TABLE "exercicios_catalogo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"descricao" text,
	"series_padrao" text,
	"video_url" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feitos_exercicio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prescricao_id" uuid NOT NULL,
	"data" date NOT NULL,
	"em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feitos_exercicio_dia_unique" UNIQUE("prescricao_id","data")
);
--> statement-breakpoint
CREATE TABLE "itens_prescricao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prescricao_id" uuid NOT NULL,
	"exercicio_id" uuid,
	"nome" text NOT NULL,
	"descricao" text,
	"series" text,
	"video_url" text,
	"ordem" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prescricoes_exercicio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"profissional_id" uuid NOT NULL,
	"profissional_nome" text NOT NULL,
	"profissional_crefito" text NOT NULL,
	"orientacoes" text,
	"inicio" date NOT NULL,
	"valida_ate" date NOT NULL,
	"token_hash" text,
	"encerrada_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prescricoes_exercicio_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "prescricoes_exercicio_validade_check" CHECK ("prescricoes_exercicio"."valida_ate" >= "prescricoes_exercicio"."inicio")
);
--> statement-breakpoint
ALTER TABLE "feitos_exercicio" ADD CONSTRAINT "feitos_exercicio_prescricao_id_prescricoes_exercicio_id_fk" FOREIGN KEY ("prescricao_id") REFERENCES "public"."prescricoes_exercicio"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "itens_prescricao" ADD CONSTRAINT "itens_prescricao_prescricao_id_prescricoes_exercicio_id_fk" FOREIGN KEY ("prescricao_id") REFERENCES "public"."prescricoes_exercicio"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "itens_prescricao" ADD CONSTRAINT "itens_prescricao_exercicio_id_exercicios_catalogo_id_fk" FOREIGN KEY ("exercicio_id") REFERENCES "public"."exercicios_catalogo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescricoes_exercicio" ADD CONSTRAINT "prescricoes_exercicio_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescricoes_exercicio" ADD CONSTRAINT "prescricoes_exercicio_profissional_id_usuarios_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "itens_prescricao_idx" ON "itens_prescricao" USING btree ("prescricao_id","ordem");--> statement-breakpoint
CREATE INDEX "prescricoes_exercicio_cliente_idx" ON "prescricoes_exercicio" USING btree ("cliente_id","criado_em");--> statement-breakpoint
-- Alguns exercícios de exemplo; a clínica edita ou desativa.
INSERT INTO "exercicios_catalogo" ("nome", "descricao", "series_padrao") VALUES
  ('Ponte de glúteo', 'Deitado de barriga para cima, joelhos dobrados e pés apoiados. Suba o quadril devagar e desça controlando.', '3 x 10'),
  ('Alongamento de posteriores', 'Sentado, uma perna esticada e a outra dobrada. Leve o tronco à frente sem forçar a dor.', '3 x 30 s'),
  ('Gato e camelo', 'De quatro apoios, arredonde as costas e depois afunde devagar, acompanhando a respiração.', '2 x 10'),
  ('Prancha com joelhos', 'Apoio nos antebraços e joelhos, corpo alinhado, abdômen firme. Respire normalmente.', '3 x 20 s');
