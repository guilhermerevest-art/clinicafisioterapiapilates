# Sistema interno — Rute Barcelos Fisioterapia & Pilates

Data: 2026-12-07 · Status: aprovado em 2026-12-07

## 1. Intenção

A clínica é nova e vai começar a funcionar agora. A dona (Rute Tavares Barcelos,
fisioterapeuta) precisa de um sistema completo para administrar a clínica desde o
primeiro dia: alunos do Pilates em turmas, pacientes da fisioterapia, agenda,
prontuário, cobrança e lembretes. Hoje não existe nada — não há processo antigo a
migrar. Quem usa no dia a dia é a dona; o sistema já nasce preparado para mais
profissionais (outras fisioterapeutas e professoras de Pilates).

O site público (`index.html`, Vite, estático) continua como está. O sistema é uma
aplicação separada.

## 2. Objetivos

- Cadastrar pessoas (alunos/pacientes) uma vez e usá-las no Pilates e na fisio.
- **Pilates em turmas de horário fixo**, com visão de vagas por dia/horário.
- **Fisioterapia individual**: consulta (avaliação) e sessões, avulsas ou em pacote.
- Prontuário: avaliação inicial e evolução por sessão.
- Financeiro simples: mensalidades, pacotes, avulsos — quem pagou, quem deve,
  quanto entrou no mês.
- Lembretes por WhatsApp (Evolution API).
- Vários usuários com papéis diferentes.

## 3. Fora do escopo (agora)

- Nota fiscal / NFS-e.
- Convênios de saúde / TISS.
- Área do paciente com login, agendamento online pelo paciente.
- Integração com Gympass (Wellhub) e TotalPass — **fica registrada na seção 9 para
  depois**. Por ora o aluno só é marcado com esse plano.
- Cobrança automática (Pix/cartão/boleto). Pagamento é lançado à mão.
- App mobile nativo (o sistema é web responsivo; funciona no celular).

## 4. Antiobjetivos (falhou, mesmo que funcione)

- Prontuário visível para quem não é fisioterapeuta, ou vazando por log, URL ou export.
- Apagar prontuário de verdade (deve ser só arquivado — ver seção 7).
- Ficar mais trabalhoso que um caderno: o fluxo "chegou aluna → marca presença"
  tem de ser 1–2 toques no celular.
- Fugir da identidade visual da clínica (ver `DESIGN.md`).
- Publicar depoimentos, fotos de pacientes ou prometer resultado (ética COFFITO,
  já respeitada no site).

## 5. Restrições

- **Hospedagem (decidido pelo usuário):** aplicação na **Vercel**, **PostgreSQL na VPS**.
- **Idioma:** português (BR). Moeda BRL. Fuso `America/Sao_Paulo`.
- **LGPD:** prontuário e anamnese são dados pessoais sensíveis (saúde). Exige
  consentimento registrado, controle de acesso por papel e registro de quem acessou
  o prontuário.
- **COFFITO:** prontuário obrigatório, com identificação do profissional
  (nome + CREFITO) em cada evolução. Prazo legal de guarda do prontuário: confirmar
  com a Rute/CREFITO antes de liberar exclusão de qualquer coisa — até lá, nada de
  prontuário é apagado.
- **Identidade visual:** off-white `#F7F4EE`, preto `#161616`, dourado `#B8955A`
  (hover `#C9AA74`), Inter no texto, Cormorant Garamond no nome da marca. Logo em
  `public/logo-rtb-marca.svg`.

### Riscos da hospedagem escolhida e como mitigar

O Postgres precisa aceitar conexão da internet (a Vercel não tem IP fixo no plano
gratuito). Obrigatório:

- Postgres só com **TLS** (`sslmode=require`), autenticação `scram-sha-256`.
- Usuário do banco próprio da aplicação, sem superusuário, senha longa aleatória.
- Porta padrão trocada ou protegida por firewall com rate limit / fail2ban.
- **PgBouncer** (modo transaction) na frente do Postgres — funções serverless abrem
  muitas conexões.
- Backup diário automático (`pg_dump`) para fora da VPS, com teste de restauração.
- Região da Vercel em `gru1` (São Paulo) para reduzir latência até a VPS.

## 6. Abordagens consideradas

| | Abordagem | Prós | Contras |
|---|---|---|---|
| 1 | App + Postgres + Evolution juntos na VPS | Banco não exposto; tarefas agendadas e webhooks sem limite | Manter a VPS |
| **2** | **App na Vercel, banco na VPS** (escolhida) | Deploy automático por push, sem manter servidor de app | Banco exposto à internet; cron limitado; latência Vercel→VPS |
| 3 | Supabase | Mais rápido de começar | Dados de saúde em terceiro; abandona a VPS |

**Escolha do usuário: abordagem 2.** Mitigações na seção 5.

## 7. Como funciona

### 7.1 Stack (decisão do Claude)

- **Next.js (App Router) + TypeScript**, deploy na Vercel, região `gru1`.
- **Drizzle ORM** + driver `pg`, migrações versionadas no repositório.
- **Auth.js** com login por e-mail e senha (hash bcrypt/argon2), sessão em cookie.
- **Tailwind CSS** com as cores do `DESIGN.md` como tema.
- Código na pasta **`sistema/`** deste mesmo repositório. O site (raiz) não muda.
  Na Vercel: um segundo projeto com *Root Directory* = `sistema`.

### 7.2 Usuários e papéis

| Papel | Pode |
|---|---|
| **admin** (dona) | Tudo: usuários, turmas, financeiro, configurações, todos os prontuários |
| **fisioterapeuta** | Pacientes, a própria agenda de fisio, prontuários dos seus pacientes |
| **professora** | Turmas que dá, lista de alunos, presença. **Não vê prontuário nem financeiro** |

"Seus pacientes" (decisão do Claude) = qualquer cliente com quem a fisioterapeuta tem
ou já teve consulta/sessão agendada. Admin vê todos.

Uma pessoa pode ter mais de um papel (a Rute é admin + fisioterapeuta + professora).
Cada profissional guarda nome e CREFITO.

### 7.3 Pessoas (alunos e pacientes)

Um cadastro único de **cliente**: nome, CPF (opcional), nascimento, telefone/WhatsApp,
e-mail, endereço, contato de emergência, observações, consentimento LGPD
(data + versão do termo aceito), ativo/inativo. A mesma pessoa pode fazer Pilates
e fisio.

### 7.4 Pilates — turmas de horário fixo

- **Turma**: nome, professora, capacidade (vagas), ativa.
- **Horários da turma**: um ou mais (dia da semana + início + fim).
  Ex.: *Turma 1 — seg e qua, 07:00–08:00, 4 vagas*.
- **Matrícula**: cliente ↔ turma, data de início/fim, **forma de pagamento**:
  `mensalidade`, `gympass`, `totalpass`. Ocupa uma vaga em todos os horários da turma.
- **Grade de vagas** (tela principal do Pilates):

```
            SEG        TER        QUA        QUI        SEX
07–08   Turma 1 3/4              Turma 1 3/4
08–09              Turma 2 4/4             Turma 2 4/4
18–19   Turma 3 1/4              Turma 3 1/4
```

  Clicar abre a turma (alunos + plano de cada um). Cheia = destacada.
- **Aulas**: geradas a partir dos horários (cada ocorrência numa data). Na aula:
  presença / falta / falta justificada.
- **Reposição**: falta justificada gera crédito de reposição; a aluna é encaixada
  numa aula de outra turma **que tenha vaga naquela data**. Validade do crédito:
  configurável, padrão 30 dias (decisão do Claude).
- Matrícula não pode passar da capacidade da turma (validar no banco, não só na tela).
- **Vaga numa data** (decisão do Claude) = capacidade − matriculadas ativas
  + faltas avisadas naquela data − reposições já encaixadas naquela data.
  Ou seja: falta avisada libera a vaga do dia; reposição ocupa vaga do dia.
  Capacidade checada por matrícula (vaga fixa) e por data (reposição).
- Uma aluna pode estar em mais de uma turma (ex.: Turma 1 seg/qua + Turma 4 sex).
- **Conflito de horário** (decisão do Claude): um profissional não pode ter, no mesmo
  horário, aula de turma e atendimento de fisio. Sem controle de sala/aparelho.

### 7.5 Fisioterapia — atendimento individual

- **Tipos**: `consulta` (avaliação) e `sessao`.
- **Agendamento**: cliente, fisioterapeuta, data/hora início e fim, tipo, status
  (`agendado`, `confirmado`, `realizado`, `faltou`, `cancelado`).
- Agenda por fisioterapeuta em visão dia/semana. Não permite dois atendimentos
  sobrepostos para a mesma fisioterapeuta.
- **Cobrança da fisio**: avulsa (valor por atendimento) ou **pacote** (N sessões,
  valor total, validade opcional). Sessão `realizado` com pacote ativo desconta 1
  do saldo. Pode haver mais de um pacote ativo; desconta do mais antigo primeiro
  (decisão do Claude).
- Status `confirmado` é marcado à mão (decisão do Claude). Confirmação pela resposta
  no WhatsApp fica para depois (seção 9). Falta sem
  aviso desconta ou não — **configurável**, padrão: não desconta.

### 7.6 Prontuário (só fisioterapeuta/admin)

- **Avaliação** (ligada à consulta): queixa principal, histórico, exame físico,
  diagnóstico cinésio-funcional, objetivos, plano de tratamento.
- **Evolução** por sessão: texto livre + data + profissional (nome + CREFITO).
- Evolução assinada (salva) não é editada: correção vira **adendo** com data.
- Nada de prontuário é apagado; só arquivado.
- **Log de acesso**: cada abertura de prontuário grava quem, quando e de qual cliente.
- Anamnese simples para alunas de Pilates (restrições, dores, liberação médica)
  fica no cadastro do cliente, visível para a professora.

### 7.7 Financeiro (só admin)

- **Planos/preços** cadastráveis: mensalidade do Pilates (por frequência, ex. 2x/semana),
  consulta, sessão avulsa, pacotes de fisio.
- **Cobranças** geradas: mensalidade todo mês para a aluna com plano `mensalidade`;
  pacote e avulso ao contratar/agendar.
- **Plano da aluna** (decisão do Claude): a aluna tem **um** plano de Pilates
  (ex. "2x/semana — R$ X") e **um** dia de vencimento, não importa em quantas turmas
  esteja. Gera **uma** mensalidade por mês. A forma (`mensalidade`, `gympass`,
  `totalpass`) fica no plano da aluna, não em cada matrícula.
- **Primeiro mês** (decisão do Claude): sistema sugere valor proporcional aos dias
  restantes; a admin pode editar antes de salvar.
- **Pagamento** lançado à mão: valor, data, forma (dinheiro, Pix, cartão, transferência).
- Telas: em aberto / em atraso, recebido no mês, por forma de pagamento.
- Alunas `gympass`/`totalpass` não geram cobrança; só ficam marcadas.

### 7.8 WhatsApp (Evolution API)

- Configuração (URL da Evolution, instância, token) em variáveis de ambiente.
- **Lembrete de atendimento/aula** na véspera.
- **Aviso de mensalidade** vencendo/vencida.
- Disparo pelo **cron da VPS** (decisão do usuário): `crontab` chama as rotas do
  sistema na Vercel com `curl` e o header `Authorization: Bearer $CRON_SECRET`.
  Usar `CRON_TZ=America/Sao_Paulo` (ou `TZ` da VPS) para os horários abaixo:
  - `0 18 * * *` — `POST /api/cron/lembretes`: lembretes das aulas e atendimentos
    do dia seguinte.
  - `0 9 * * *` — `POST /api/cron/cobrancas`: gera a mensalidade das alunas que
    vencem em 7 dias e manda aviso de vencimento (3 dias antes) e de atraso
    (1 e 5 dias depois).
  - A Vercel Cron não é usada. A conta Vercel já é **Pro** (necessário para uso
    comercial).
- Rotas de cron protegidas por `CRON_SECRET` (rejeitar sem o header). Cada rodada é idempotente (não manda
  a mesma mensagem duas vezes se rodar de novo).
- Atraso, pacote acabando e crédito de reposição vencido são **calculados na hora
  da consulta**, sem tarefa agendada.
- Backup do banco roda no cron da própria VPS, não na Vercel.
- Toda mensagem enviada fica registrada (cliente, texto, data, status).
- Textos dos modelos editáveis pela admin.
- Cliente pode ser marcado "não quer receber WhatsApp".

### 7.9 Painel inicial

Agenda de hoje (aulas + atendimentos), aniversariantes da semana, mensalidades
vencidas, pacotes acabando (≤ 2 sessões), créditos de reposição vencendo.

## 8. Ordem de entrega sugerida

1. Base: projeto, banco, login, usuários e papéis, cadastro de clientes.
2. Pilates: turmas, horários, matrículas, grade de vagas, presença, reposição.
3. Fisio: agenda, consulta/sessão, pacotes.
4. Prontuário + log de acesso.
5. Financeiro.
6. WhatsApp + cron.
7. Painel inicial.

## 9. Integrações futuras (registradas, não feitas agora)

### Gympass (Wellhub) e TotalPass
- Ambos exigem a clínica cadastrada como parceira e credenciais de API fornecidas
  por eles.
- Objetivo da integração: **validar check-in** da aluna na aula (a plataforma manda
  um evento/código; o sistema marca presença) e **conferir repasses** por aluna/mês.
- Preparação já feita no modelo: matrícula com `forma_pagamento` e presença por aula.
  Quando integrar, acrescentar ID externo do aluno na plataforma e tabela de
  check-ins recebidos.
- Webhooks dessas plataformas entram por rota de API na Vercel.

### Outras
- Cobrança automática (Pix via PSP, link de pagamento).
- Área do paciente (ver horários, remarcar).
- Confirmação de presença pela resposta ao lembrete do WhatsApp (webhook de entrada
  da Evolution API).
- NFS-e.
- Mover o app para a VPS (abordagem 1) se o banco exposto ou o limite de cron virarem problema.

## 10. Deixado para quem construir

- Estrutura de pastas e componentes dentro de `sistema/`.
- Nomes de tabelas/colunas, índices.
- Biblioteca de calendário/grade (ou feita à mão).
- Biblioteca de formulários e validação (sugestão: zod).
- Como gerar as aulas futuras (sob demanda por período ou job).
- Testes: ao menos lógica de vagas, reposição, desconto de pacote e permissões por papel.
