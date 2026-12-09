# Etapa 5b: Despesas, comissões e relatórios

**Spec:** desenho 7.7 (partes 5, 6 e 6b) e roteiro, seção 5b. Feito em 2026-12-09.

- **Categorias** editáveis (`categorias_despesa`), com as iniciais na migration 0011: Aluguel, Equipamentos,
  Materiais, Impostos, Marketing, Comissão e Outros.
- **Despesas** (`despesas`): a pagar até ter data de pagamento; centro de custo (Pilates, Fisio, Geral);
  parcelada (valor total dividido em N meses, mesmo grupo); já paga no lançamento; pagar com valor final
  diferente; desfazer pagamento; cancelar com motivo (nada é apagado).
- **Contas fixas** (`despesas_recorrentes`): geram a despesa "a pagar" de cada mês 30 dias antes do vencimento,
  uma vez só (índice único por conta e vencimento). Geradas pelo cron das 9h e ao abrir a tela de despesas.
- **Comissão** (`regras_comissao`): por aula dada (valor fixo; aula com ao menos uma aluna presente) ou por
  atendimento realizado (fixo ou % do valor: cobrança avulsa do atendimento, ou pacote ÷ sessões). Relatório
  mensal por profissional; ao pagar, vira despesa "Comissão" (uma por profissional e mês).
- **Relatório do mês** (regime de caixa): receita por centro de custo, recebido por forma, despesas pagas por
  categoria, resultado (DRE simples) comparado ao mês anterior, alunas de Pilates por forma (do plano vigente;
  sem plano, da matrícula).
- **CSV** para o contador (`/financeiro/exportar`): recebimentos, cobranças e despesas do mês, separador ";",
  BOM para acentos e proteção contra fórmulas.

## Migrations

`0010_financeiro_despesas` (tabelas) e `0011_categorias_padrao` (dados iniciais, SQL próprio). Aditivas.
