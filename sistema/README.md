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

## Dados fictícios para testes

Cria uma clínica de mentira para testar as telas: 2 profissionais, 40 clientes, 7 turmas de Pilates
(até 4 alunos), matrículas, chamadas, faltas e reposições, check-ins, agenda de fisio com pacotes e
prontuário, avaliações do aluno, mensalidades, recebimentos, inadimplência, contas fixas e despesas.
Cobre de 30 dias atrás a 30 dias à frente da data em que roda.

```bash
npm run ficticios:criar  -- --confirmar=<host do banco>
npm run ficticios:apagar -- --confirmar=<host do banco>
```

O comando mostra o banco do `DATABASE_URL` e só roda se o host for repetido em `--confirmar`.
Tudo fica marcado: e-mails `@exemplo.test`, telefones com DDD 00 e "(fictício)" em planos, contas
fixas e despesas. Os clientes fictícios têm WhatsApp desligado e nada vai para o Asaas; os planos
do catálogo ficam inativos (não mudam preços). As profissionais fictícias (Camila Duarte e Bianca
Moreira) têm senha aleatória descartada: veja a agenda delas escolhendo o nome em Agenda.
`ficticios:apagar` remove só isso, inclusive o que o sistema gerou a partir desses dados.

No banco de produção (a VPS só aceita conexão da Vercel), o pedido vai em `ficticios-producao.txt`:
`criar`, `apagar` ou `nada`. O deploy de produção lê esse arquivo depois das migrations; `criar` não
duplica se os dados já existirem. Para tirar os dados, troque para `apagar` e publique na main.

**Atenção em produção:** os dados aparecem misturados aos reais nos relatórios e no financeiro até
serem apagados.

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
- **Nota fiscal (NFS-e):** no painel do Asaas, preencha Notas fiscais › Configurações (CNPJ, inscrição municipal,
  regime e certificado ou senha da prefeitura) e marque os eventos de **nota fiscal** no mesmo webhook. No sistema,
  Financeiro › Configurações › Nota fiscal: código e nome do serviço (fisioterapia é o item 04.08), ISS e a caixa de
  emissão automática. A nota é agendada logo após cada pagamento e no cron das 9h; a lista fica em Financeiro › Notas fiscais.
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

## Google Agenda (etapa 14)

Mão única: o sistema escreve numa agenda secundária "Clínica Rute Barcelos" que ele cria na conta Google de
cada profissional (atendimentos de Fisio e aulas de Pilates, próximos 90 dias) e só lê "livre/ocupado" da
agenda principal dela para avisar ao marcar Fisio. No evento vai só nome do cliente e tipo (LGPD).
Cada profissional conecta a própria conta em **Agenda › Google Agenda** (ou **Pilates › Google Agenda**).

Configuração única no [Google Cloud Console](https://console.cloud.google.com/):

1. Crie um projeto (ex.: "Rute Barcelos Sistema") e ative a **Google Calendar API**.
2. **Tela de consentimento OAuth** (Google Auth Platform): tipo **Externo**, nome do app, e-mail de suporte.
   Em **Escopos de dados**, adicione `.../auth/calendar.app.created` e `.../auth/calendar.freebusy`.
3. Em **Público-alvo**, clique em **Publicar app** (status "Em produção"). Em "Teste" o Google derruba a
   conexão a cada 7 dias. Sem verificação, o Google mostra "app não verificado" no primeiro acesso:
   clique em "Avançado › Acessar". Vale para até 100 contas, suficiente para a clínica.
4. **Clientes › Criar cliente**: tipo **Aplicativo da Web**; URI de redirecionamento autorizado:
   `https://SEU-SISTEMA/api/google/retorno` (o mesmo endereço do `APP_URL`).
5. Na Vercel: `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` (do cliente criado). O refresh token de cada
   profissional fica cifrado no banco com chave derivada do `AUTH_SECRET`: trocar o `AUTH_SECRET` obriga
   todas a conectar de novo.

A sincronização roda depois de cada mudança na agenda, turmas, feriados ou nome de cliente, e de novo no cron
das 9h (que também anda a janela de 90 dias). Mudanças feitas direto no Google não voltam para o sistema.

## Limite de login

5 falhas por e-mail ou 20 por IP em 15 minutos bloqueiam novas tentativas até a janela passar
(tabela `tentativas_login`). O IP vem do `x-forwarded-for`, preenchido pela Vercel.

Quem souber o e-mail de alguém da equipe pode mantê-lo bloqueado errando a senha de propósito.
Para liberar na hora, rode no banco da VPS (troque o e-mail, em minúsculas):

```sql
DELETE FROM tentativas_login WHERE chave = 'email:fulana@exemplo.com';
```

## Check-in pelo rosto (tablet da recepção)

1. Em **Usuários**, crie um login com o papel "Tablet da recepção (só check-in)". Ele só abre `/checkin`.
2. No tablet, entre com esse login, permita a câmera e deixe a tela aberta (a tela não apaga sozinha).
3. Na ficha de cada aluna, em **Check-in pelo rosto**, marque o consentimento e use a foto do cadastro
   ou tire uma na hora. O sistema guarda só 128 números calculados do rosto, nunca a foto para isso.
   Revogar apaga esse dado; inativar a cliente também.
4. Quem não quiser biometria faz check-in com a professora em **Check-ins** (menu), que mostra também o
   andamento no Gympass/TotalPass.

O reconhecimento roda no navegador (biblioteca `@vladmandic/face-api`); os modelos são copiados para
`public/modelos-rosto` antes do `dev` e do `build`. Limite conhecido: sem catraca nem detecção de
"prova de vida", uma foto de uma aluna mostrada para o tablet marcaria a presença dela. O check-in no
Gympass/TotalPass continua exigindo o check-in no app, no celular da própria aluna.

Regra: a aula do momento é a da matrícula (ou reposição) cujo horário vai de 45 min antes do início até o
fim. Sem aula nesse intervalo, fica registrada só a presença do dia.

## Wellhub (Gympass) e TotalPass

Desligados até a clínica ser credenciada e receber as credenciais. Com elas, preencha na Vercel:

- **Wellhub:** `WELLHUB_API_KEY`, `WELLHUB_GYM_ID` e `WELLHUB_WEBHOOK_SECRET`. No portal do parceiro, cadastre o
  webhook de check-in `https://<sistema>/api/webhooks/wellhub` com o mesmo segredo. A aluna precisa ter o
  **Gympass ID** no cadastro. Confirme com o time de integração o endereço da API (`WELLHUB_API_URL`) e o
  formato do webhook, porque o código segue a documentação pública.
- **TotalPass:** `TOTALPASS_API_KEY` e `TOTALPASS_WEBHOOK_SECRET`. Cadastre o webhook
  `https://<sistema>/api/webhooks/totalpass?chave=<TOTALPASS_WEBHOOK_SECRET>`. A aluna é encontrada pelo **CPF**
  do cadastro. Confirme com o TotalPass o cabeçalho de autenticação da confirmação (hoje `Authorization: Bearer`).

Fluxo: a aluna faz check-in no app → a plataforma avisa o webhook → quando ela passa no tablet (antes ou
depois), o sistema valida o check-in na plataforma e marca presença.
