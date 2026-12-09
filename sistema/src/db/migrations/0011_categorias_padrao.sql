-- Categorias iniciais de despesa (editáveis na tela). "Comissão" é usada pelo pagamento de comissões.
INSERT INTO "categorias_despesa" ("nome") VALUES
  ('Aluguel'), ('Equipamentos'), ('Materiais'), ('Impostos'), ('Marketing'), ('Comissão'), ('Outros')
ON CONFLICT ("nome") DO NOTHING;
