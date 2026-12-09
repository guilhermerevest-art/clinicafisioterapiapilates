# Etapa 7 — Painel inicial

Feito em 2026-12-09, no mesmo PR das etapas 4 a 7. Tudo calculado na hora da consulta (`lib/painel.ts`).

## O que a tela Início mostra

- **Hoje**: aulas de Pilates (ocupação ou "sem aula" em feriado) e atendimentos de fisio (sem os
  cancelados), cada um com link para a aula ou o atendimento.
- **Aniversários da semana** (segunda a domingo, virando o ano; 29/02 aparece em 28/02 nos anos
  não bissextos), com idade.
- **Mensalidades vencidas**: quantidade, total em aberto e as 5 mais antigas.
- **Pacotes acabando**: pacotes válidos com 1 ou 2 sessões.
- **Reposições vencendo**: créditos não usados que vencem em até 7 dias.
- Aviso dos pedidos para remarcar feitos pelo link do WhatsApp (etapa 6).

## Quem vê o quê

- Admin: tudo.
- Fisioterapeuta: só os próprios atendimentos de hoje e os aniversários.
- Professora: só as próprias aulas de hoje e os aniversários das próprias alunas.

## Verificação

- `tests/painel.test.ts` (5 testes); suíte completa 206 testes.
- Tela conferida em 375 px (admin, professora, fisio) e em 1280 px.
