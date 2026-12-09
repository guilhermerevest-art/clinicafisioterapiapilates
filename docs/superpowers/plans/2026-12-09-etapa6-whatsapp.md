# Etapa 6 — WhatsApp (Evolution API) e cron da VPS

Feito em 2026-12-09, no mesmo PR das etapas 4 a 7.

## O que entrou

- `lib/whatsapp.ts`: cliente da Evolution API v2 (`POST /message/sendText/{instância}`, header `apikey`),
  injetável nos testes. Variáveis: `EVOLUTION_API_URL`, `EVOLUTION_INSTANCIA`, `EVOLUTION_API_KEY`, `APP_URL`.
- Tabela `mensagens_whatsapp` (migration 0012): toda mensagem fica registrada (cliente, tipo, telefone,
  texto, status, erro, tentativas, quem enviou). Mensagem automática tem `chave` única: a mesma não sai
  duas vezes; se falhou, a próxima rodada tenta de novo, até 3 vezes.
- Cliente inativo ou com "não quer receber WhatsApp" não recebe e nada é registrado.
- Modelos de texto editáveis pela admin em `/whatsapp` (guardados em `configuracoes`); texto vazio volta
  ao padrão; variável desconhecida é recusada; lembrete exige `{link}`.
- `POST /api/cron/lembretes` (18h): lembrete das aulas e atendimentos de amanhã, com link
  `/c/<token>` (24 bytes aleatórios; só o hash fica no banco; expira no fim do dia do compromisso).
  Dia sem aula (feriado/recesso) não tem lembrete de aula. Na mesma rodada, aviso de vaga à 1ª da
  fila de espera quando a turma tem vaga (uma vez por entrada na fila).
- Página pública `/c/<token>` (fora do proxy de login): "Confirmo" deixa o atendimento `confirmado`;
  "Não vou poder ir" na aula registra falta justificada (gera reposição); "Preciso remarcar" no
  atendimento aparece em `/whatsapp` (Pedidos para remarcar) e na tela do atendimento.
- `POST /api/cron/cobrancas` (9h) passou a mandar aviso de vencimento (3 dias antes) e de atraso
  (1 e 5 dias depois), só de cobrança com saldo, com o link do Asaas quando houver.
- Botão "Enviar pelo WhatsApp" no cartão de horários e no recibo (só admin).
- Permissão nova `whatsapp:gerenciar` (só admin). Link para `/whatsapp` na tela de Usuários.

## Decisões

- Lembrete de atendimento não é pulado em feriado: o atendimento foi marcado de propósito.
- Mensagem "pendente" que ficou presa (queda no meio do envio) não é reenviada: melhor perder um
  lembrete do que mandar dois.
- Se o Asaas também notifica o cliente, os avisos podem duplicar; dá para desligar as notificações
  do cliente no painel do Asaas.

## Crontab da VPS

```
CRON_TZ=America/Sao_Paulo
0 9 * * *  curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://SEU-SISTEMA/api/cron/cobrancas
0 18 * * * curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://SEU-SISTEMA/api/cron/lembretes
```

## Verificação

- `tests/whatsapp.test.ts` (9 testes) e `tests/permissoes.test.ts`; suíte completa 201 testes.
- Telas conferidas em 375 px no banco de teste: link público, resposta, `/whatsapp`, atendimento, cartão.
