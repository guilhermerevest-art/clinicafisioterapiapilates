CREATE TABLE "dias_sem_aula" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data" date NOT NULL,
	"turma_id" uuid,
	"motivo" text NOT NULL,
	CONSTRAINT "dias_sem_aula_data_turma_unique" UNIQUE NULLS NOT DISTINCT("data","turma_id")
);
--> statement-breakpoint
ALTER TABLE "dias_sem_aula" ADD CONSTRAINT "dias_sem_aula_turma_id_turmas_id_fk" FOREIGN KEY ("turma_id") REFERENCES "public"."turmas"("id") ON DELETE no action ON UPDATE no action;