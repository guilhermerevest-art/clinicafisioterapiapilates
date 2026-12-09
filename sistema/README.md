# Sistema interno — Rute Barcelos Fisioterapia & Pilates

Next.js 16 + Auth.js + Postgres (Drizzle). Desenho: `../docs/superpowers/specs/2026-12-07-sistema-interno-design.md`.

## Rodar local

Precisa de um Postgres (local ou de teste).

```bash
cp .env.example .env     # preencha DATABASE_URL, AUTH_SECRET e SEED_ADMIN_*
# Local sem TLS no Postgres: use ?sslmode=disable na DATABASE_URL (só em desenvolvimento).
npm install
npm run db:migrate
npm run seed:admin       # cria a 1ª admin (também fisioterapeuta e professora); exige SEED_ADMIN_CREFITO
npm run dev              # http://localhost:3000
```

`AUTH_SECRET`: `npx auth secret` (ou qualquer string aleatória longa).
Testes: `npm test` (usa PGlite, não precisa de Postgres). Build: `npm run build`.

## Deploy na Vercel

1. Novo projeto a partir do mesmo repositório.
2. Root Directory: `sistema`. Região das funções: `gru1` (São Paulo).
3. Variáveis de ambiente: `DATABASE_URL` (porta 6432 do PgBouncer, `sslmode=require`) e `AUTH_SECRET`.
4. As migrations rodam sozinhas no build de produção da Vercel (`scripts/migrar-no-deploy.mjs`, com a
   `DATABASE_URL` de lá); preview não mexe no banco. Se a migração falhar, o build falha e a versão anterior
   continua no ar. `npm run seed:admin` roda uma vez, de uma máquina com acesso ao banco.

## Checklist da VPS (Postgres)

- [ ] Postgres 15 ou superior (migration 0003 usa UNIQUE NULLS NOT DISTINCT) — conferir com SELECT version();
- [ ] Postgres com TLS e autenticação `scram-sha-256` (`pg_hba.conf`).
- [ ] Usuário do app próprio, sem superusuário, com senha longa e aleatória.
- [ ] Firewall (só portas necessárias), fail2ban no SSH, limite de taxa nas conexões.
- [ ] PgBouncer em modo `transaction`, porta 6432; o app conecta só por ele.
- [ ] TLS no PgBouncer: o `pg` 8.23 trata `sslmode=require` como `verify-full`, então o PgBouncer precisa
      servir TLS ao cliente (`client_tls_sslmode`, `client_tls_cert_file`, `client_tls_key_file`) com
      certificado assinado por CA (ex.: Let's Encrypt) para o hostname usado na `DATABASE_URL`.
      Alternativa: `?uselibpqcompat=true&sslmode=require` (criptografa sem verificar o servidor; não recomendado
      para dados de saúde).
- [ ] Backup diário com `pg_dump` via `crontab`, enviado para fora da VPS.
- [ ] Teste de restauração do backup (fazer ao menos uma vez e repetir periodicamente).

## Integrações (etapas 5a e 6)

Variáveis na Vercel, além das de cima:

- `CRON_SECRET`: string aleatória longa (16+ caracteres), a mesma do crontab.
- `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN` e `ASAAS_AMBIENTE=producao` (vazio = sandbox). No painel do Asaas,
  o webhook de cobranças aponta para `https://SEU-SISTEMA/api/webhooks/asaas` com o mesmo token.
- `EVOLUTION_API_URL`, `EVOLUTION_INSTANCIA`, `EVOLUTION_API_KEY` (Evolution API v2) e `APP_URL`
  (endereço público do sistema, usado no link de confirmação dos lembretes).

Crontab da VPS (`crontab -e`), chamando as rotas na Vercel:

```
CRON_TZ=America/Sao_Paulo
CRON_SECRET=coloque-aqui-o-mesmo-segredo
0 9 * * *  curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://SEU-SISTEMA/api/cron/cobrancas
0 18 * * * curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://SEU-SISTEMA/api/cron/lembretes
```

9h: gera mensalidades e contas fixas e manda avisos de vencimento e atraso. 18h: lembretes de amanhã com
link de confirmação e aviso de vaga à 1ª da lista de espera. As duas são idempotentes.

## Limite de login

5 falhas por e-mail ou 20 por IP em 15 minutos bloqueiam novas tentativas até a janela passar
(tabela `tentativas_login`). O IP vem do `x-forwarded-for`, preenchido pela Vercel.

Quem souber o e-mail de alguém da equipe pode mantê-lo bloqueado errando a senha de propósito.
Para liberar na hora, rode no banco da VPS (troque o e-mail, em minúsculas):

```sql
DELETE FROM tentativas_login WHERE chave = 'email:fulana@exemplo.com';
```
