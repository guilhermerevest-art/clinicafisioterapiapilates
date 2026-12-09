# Etapa 5a: Financeiro, receitas

**Spec:** desenho 7.7 (partes 1 a 4 e receita/recibo da 6b) e roteiro, seção 5a. Feito em 2026-12-09.

## O que entrou

- **Catálogo de planos** (`planos`): mensalidade de Pilates (vezes por semana), pacote de fisio (sessões,
  validade) e avulso (consulta, sessão avulsa, aula avulsa, outro). Mudar o preço não mexe no contratado.
- **Plano da cliente** (`planos_cliente`): um plano de Pilates ativo por aluna (índice parcial), valor contratado
  com motivo quando difere do catálogo, dia de vencimento (1 a 28), forma (mensalidade, Gympass, TotalPass),
  forma prevista, duração opcional em meses, pausas (`pausas_plano`), troca (encerra na véspera e contrata o
  novo, numa transação) e cancelamento com motivo.
- **1º mês proporcional:** a tela sugere o valor pelos dias que faltam; a admin edita antes de salvar.
- **Cobranças** (`cobrancas`): manual, mensalidade, pacote (à vista ou em até 12 parcelas, ao criar o pacote) e
  atendimento avulso realizado (preço do plano avulso "Consulta" ou "Sessão avulsa"; se deixar de ser realizado,
  a cobrança sem pagamento é cancelada). Status (em aberto, parcial, paga) é calculado pelos pagamentos não
  estornados; "em atraso" é calculado. Cancelar exige motivo; nada é apagado. Centro de custo já gravado.
- **Pagamentos** (`pagamentos` + `pagamento_cobrancas`): parcial, um pagamento quitando várias cobranças (da que
  vence primeiro), estorno com motivo (não apaga), recibo para imprimir com nome e CREFITO da responsável.
- **Multa e juros**: configuráveis, desligados por padrão; só mostram o "valor atualizado".
- **Cron** `POST /api/cron/cobrancas` (Bearer `CRON_SECRET`): gera a mensalidade 7 dias antes do vencimento;
  idempotente (uma por plano e mês, e uma mensalidade por aluna e mês mesmo após troca); respeita pausa,
  duração, Gympass/TotalPass e assinatura no Asaas.
- **Asaas** (`src/lib/asaas.ts`): cobrança avulsa (Pix, boleto, cartão ou "cliente escolhe") com link de
  pagamento; assinatura mensal (cartão recorrente sem reservar o total; Pix/boleto com oferta de Pix Automático
  quando a conta for elegível); webhook `POST /api/webhooks/asaas` (header `asaas-access-token`, idempotente
  pelo id do evento, tolera ordem trocada): cria a mensalidade da assinatura, dá baixa uma vez por pagamento,
  estorna em estorno/chargeback, cancela em DELETED. Estorno parcial fica para lançar à mão.
- **Telas:** Financeiro (resumo do mês e cobranças com filtros), inadimplentes, planos, nova cobrança,
  detalhe da cobrança, registrar pagamento, recibo, configurações e a ficha financeira da cliente.
  Item "Financeiro" no menu (só admin).

## Fica para depois

- **Forma de pagamento do Pilates**: o plano já guarda a forma; a coluna da matrícula continua e é a que as telas de
  turma mostram. A troca de tela e a remoção da coluna ficam para uma entrega seguinte (regra das migrations).
- **Aula avulsa de Pilates**: o sistema ainda não tem aula avulsa (só matrícula e reposição); o preço já pode
  ser cadastrado no catálogo.

## Migration

`0009_financeiro_receitas` (aditiva).
