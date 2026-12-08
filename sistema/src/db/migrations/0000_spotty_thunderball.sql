CREATE TABLE "clientes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"nome_busca" text NOT NULL,
	"cpf" text,
	"nascimento" date,
	"telefone" text NOT NULL,
	"email" text,
	"endereco" text,
	"contato_emergencia" text,
	"observacoes" text,
	"anamnese_pilates" text,
	"aceita_whatsapp" boolean DEFAULT true NOT NULL,
	"consentimento_em" timestamp with time zone NOT NULL,
	"consentimento_versao" text NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clientes_cpf_unique" UNIQUE("cpf")
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"email" text NOT NULL,
	"senha_hash" text NOT NULL,
	"crefito" text,
	"papeis" text[] NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usuarios_email_unique" UNIQUE("email")
);
