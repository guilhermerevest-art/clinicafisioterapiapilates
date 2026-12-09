CREATE TABLE "confirmacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"cliente_id" uuid NOT NULL,
	"atendimento_id" uuid,
	"horario_id" uuid,
	"data" date NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"resposta" text,
	"respondido_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "confirmacoes_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "confirmacoes_alvo_check" CHECK (("confirmacoes"."atendimento_id" IS NULL) <> ("confirmacoes"."horario_id" IS NULL)),
	CONSTRAINT "confirmacoes_resposta_check" CHECK ("confirmacoes"."resposta" IS NULL OR "confirmacoes"."resposta" IN ('confirmo','remarcar'))
);
--> statement-breakpoint
CREATE TABLE "mensagens_whatsapp" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"chave" text,
	"telefone" text NOT NULL,
	"texto" text NOT NULL,
	"status" text DEFAULT 'pendente' NOT NULL,
	"erro" text,
	"tentativas" integer DEFAULT 1 NOT NULL,
	"evolution_id" text,
	"enviado_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"enviada_em" timestamp with time zone,
	CONSTRAINT "mensagens_whatsapp_chave_unique" UNIQUE("chave"),
	CONSTRAINT "mensagens_whatsapp_status_check" CHECK ("mensagens_whatsapp"."status" IN ('pendente','enviada','falhou'))
);
--> statement-breakpoint
ALTER TABLE "confirmacoes" ADD CONSTRAINT "confirmacoes_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "confirmacoes" ADD CONSTRAINT "confirmacoes_atendimento_id_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."atendimentos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "confirmacoes" ADD CONSTRAINT "confirmacoes_horario_id_turma_horarios_id_fk" FOREIGN KEY ("horario_id") REFERENCES "public"."turma_horarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens_whatsapp" ADD CONSTRAINT "mensagens_whatsapp_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens_whatsapp" ADD CONSTRAINT "mensagens_whatsapp_enviado_por_usuarios_id_fk" FOREIGN KEY ("enviado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "confirmacoes_atendimento_idx" ON "confirmacoes" USING btree ("atendimento_id");--> statement-breakpoint
CREATE INDEX "mensagens_whatsapp_cliente_idx" ON "mensagens_whatsapp" USING btree ("cliente_id","criado_em");--> statement-breakpoint
CREATE INDEX "mensagens_whatsapp_criado_idx" ON "mensagens_whatsapp" USING btree ("criado_em");