-- Prontuário não é editado nem apagado (COFFITO; desenho 7.6). Só o arquivamento muda, e uma vez.
CREATE FUNCTION prontuario_registro_imutavel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Prontuário não pode ser apagado' USING ERRCODE = 'P0001';
  END IF;
  IF OLD.arquivado_em IS NOT NULL
    OR (OLD.cliente_id, OLD.atendimento_id, OLD.tipo, OLD.profissional_id, OLD.profissional_nome,
        OLD.profissional_crefito, OLD.queixa_principal, OLD.historico, OLD.exame_fisico, OLD.diagnostico,
        OLD.objetivos, OLD.plano_tratamento, OLD.texto, OLD.criado_em)
       IS DISTINCT FROM
       (NEW.cliente_id, NEW.atendimento_id, NEW.tipo, NEW.profissional_id, NEW.profissional_nome,
        NEW.profissional_crefito, NEW.queixa_principal, NEW.historico, NEW.exame_fisico, NEW.diagnostico,
        NEW.objetivos, NEW.plano_tratamento, NEW.texto, NEW.criado_em) THEN
    RAISE EXCEPTION 'Prontuário não pode ser editado' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER registros_prontuario_imutavel BEFORE UPDATE OR DELETE ON "registros_prontuario"
  FOR EACH ROW EXECUTE FUNCTION prontuario_registro_imutavel();
--> statement-breakpoint
CREATE FUNCTION prontuario_somente_inclusao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Registro do prontuário não pode ser alterado' USING ERRCODE = 'P0001';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER adendos_prontuario_imutavel BEFORE UPDATE OR DELETE ON "adendos_prontuario"
  FOR EACH ROW EXECUTE FUNCTION prontuario_somente_inclusao();
--> statement-breakpoint
CREATE TRIGGER acessos_prontuario_imutavel BEFORE UPDATE OR DELETE ON "acessos_prontuario"
  FOR EACH ROW EXECUTE FUNCTION prontuario_somente_inclusao();
