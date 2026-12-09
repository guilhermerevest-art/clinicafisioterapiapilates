# Roteiro das etapas restantes — sistema interno

Data: 2026-12-08. Pedido do usuário: "coloque em um plano e comece executar em ordem
depois que as tarefas forem terminando, sempre fazendo o merge e subindo e aplicando
as migracoes".

Desenho aprovado: `docs/superpowers/specs/2026-12-07-sistema-interno-design.md`
(seções 7 e 8). Este roteiro só fixa a ordem e o modo de entrega. Cada etapa ganha
o seu plano detalhado (writing-plans) na hora de começar, escrito em cima do código
daquele momento.

## Como cada etapa é entregue

1. Branch `feat/sistema-<etapa>` a partir da `main` atualizada.
2. Plano detalhado em `docs/superpowers/plans/AAAA-MM-DD-etapaN-<nome>.md`.
3. Execução por subagentes: implementação e revisão por tarefa, revisão final da
   branch inteira, uma rodada de correções e uma re-revisão.
4. Em `sistema/`: `npm test`, `npx tsc --noEmit`, `npm run lint` e `npm run build`.
5. Push e PR para `main`.
6. `npm run db:migrate` em `sistema/` (aplica no Postgres da VPS).
7. Merge do PR. A Vercel publica a `main` sozinha; conferir o deploy de produção `READY`.
8. Começa a próxima etapa.

**Regra das migrations:** sempre aditivas (tabela nova, coluna nova com default ou
nula). Assim a migration roda antes do merge sem quebrar o código que está no ar.
Remover ou renomear coluna vira duas entregas: primeiro o código para de usar a
coluna; a remoção vem numa etapa seguinte, depois que esse código estiver em produção.

**Celular primeiro** em todas as etapas: tela de 375 px sem rolagem lateral, alvos de
toque com `min-h-11`, formulários em uma coluna.

## Ordem

### 2. Pilates — em fechamento

As 12 tarefas estão feitas e revisadas. Falta: re-revisão das correções finais, logo
do site institucional, PR, migrations 0001–0004, merge e deploy.

### 2.5 Segurança do login — antes de dados reais de pacientes

- Limite de tentativas de login guardado no banco, por e-mail e por IP
  (ex.: 5 falhas em 15 min por e-mail, 20 por IP), com bloqueio temporário.
- Mensagens que não revelam se o e-mail existe.
- A regra de quem vê a foto do cliente (hoje dentro da rota da foto) vai para
  `src/lib` e ganha testes.

Vem antes do prontuário porque o prontuário guarda dado sensível de saúde.

### 3. Fisio — atendimento individual (desenho 7.5)

- Atendimentos: cliente, fisioterapeuta, início e fim, tipo (`consulta`, `sessao`),
  status (`agendado`, `confirmado`, `realizado`, `faltou`, `cancelado`).
- Sem sobreposição para a mesma fisioterapeuta, nem com aula de turma dela
  (mesma trava por profissional usada no Pilates).
- Agenda dia/semana por fisioterapeuta, com layout próprio no celular.
- Pacotes: nº de sessões, valor total, validade opcional. Atendimento `realizado`
  desconta 1 do pacote ativo mais antigo. Falta sem aviso desconta ou não
  (configurável, padrão: não desconta).
- Buscador de horários vagos: fisioterapeuta, duração e período; horário de
  funcionamento da clínica configurável; ignora horários com atendimento, aula da
  mesma profissional ou feriado; um toque abre o agendamento preenchido.
- Permissões novas para a agenda (fisioterapeuta e admin).
- A cobrança do pacote entra no Financeiro (5a), ligada ao pacote criado aqui.

### 3.5. Redesenho do sistema (pedido do usuário, 2026-12-08)

- Novo design de todas as telas do sistema, com aparência profissional e
  totalmente responsivo no celular (375 px sem rolagem lateral, toque `min-h-11`).
- **A logo não muda** (monograma, nome, linha, "Fisioterapia & Pilates", CREFITO).
- Feito com a skill `ui-ux-pro-max` (apoio: `frontend-design`), dentro da identidade
  do DESIGN.md: padrão único de cabeçalho, menu, cartões, botões, formulários, listas
  que viram cartões no celular, estados vazios e de erro.
- Só visual: nenhuma regra, consulta ou migration muda. Conferência por capturas
  em 375 px e desktop (logado só em banco de teste, nunca no de produção).
- Depois do merge da etapa 3, para as telas da agenda já entrarem no padrão.
- **App instalável (PWA)**, pedido do usuário em 2026-12-08: manifesto
  (`app/manifest.ts`, nome "Rute Barcelos", ícones a partir do monograma RTB atual,
  cores da marca, `display: standalone`, início em `/`), botão "Instalar app" no
  menu que usa o evento `beforeinstallprompt` (Android/Chrome/Edge) e, no iPhone
  (Safari não tem esse evento), mostra o passo a passo "Compartilhar → Adicionar à
  Tela de Início". O botão some quando o app já está instalado (`display-mode:
  standalone`). Sem service worker de cache de dados: o sistema guarda dados de
  pacientes e precisa estar on-line.

### 4. Prontuário e log de acesso (desenho 7.6)

- Avaliação ligada à consulta; evolução por sessão com nome e CREFITO da profissional.
- Evolução salva não é editada: correção vira adendo com data. Nada é apagado, só
  arquivado.
- Log de acesso: cada abertura de prontuário grava quem, quando e de qual cliente;
  tela do log para a admin.
- Lista "meus pacientes" para a fisioterapeuta.
- Anamnese simples de Pilates (restrições, dores, liberação médica) no cadastro do
  cliente, visível para a professora.
- CREFITO no cadastro do usuário, se ainda não houver.

### 5a. Financeiro — receitas (desenho 7.7, partes 1 a 4 e receita/recibo da 6b)

- Catálogo de planos e plano do cliente (valor contratado com motivo, dia de
  vencimento, forma, status, pausa, troca e cancelamento).
- A forma de pagamento do Pilates passa da matrícula para o plano do cliente
  (seguindo a regra das migrations: a coluna antiga só sai numa etapa seguinte).
- Cobranças: manual; na contratação do pacote (à vista ou parcelada); geradas pela
  presença em aula avulsa e pelo atendimento avulso `realizado`; primeiro mês
  proporcional; cancelamento com motivo; multa e juros configuráveis (desligados).
- Geração automática: `POST /api/cron/cobrancas`, protegida por `CRON_SECRET`,
  idempotente (nunca duas cobranças do mesmo plano no mesmo mês). Os avisos por
  WhatsApp entram na etapa 6.
- Recebimentos: parcial, um pagamento quitando várias cobranças, estorno com motivo,
  recibo para imprimir.
- Ficha financeira do cliente, lista de cobranças com filtros, inadimplentes.
- Pagamento on-line pelo **Asaas** (escolha do usuário, 2026-12-08): assinatura
  recorrente mensal no cartão (cobra mês a mês, sem reservar o total do plano no
  limite do cliente; fim opcional após N cobranças, ex. plano de 6 meses), Pix
  Automático e boleto. O plano do cliente guarda o id da assinatura e do cliente no
  Asaas; cada cobrança guarda o id do pagamento. `POST /api/webhooks/asaas`,
  autenticado pelo token de webhook do Asaas e idempotente pelo id do evento, dá baixa
  (recebimento) na cobrança paga e registra estorno e chargeback. A chave da API fica
  só no servidor. Testes contra o sandbox do Asaas; pagamento manual (dinheiro,
  maquininha) continua existindo.

### 5b. Financeiro — despesas e relatórios (desenho 7.7, partes 5, 6 e 6b)

- Despesas com categorias editáveis; contas a pagar recorrentes e parceladas;
  centro de custo (Pilates, Fisio, Geral).
- Comissão por profissional: regras e relatório mensal; vira despesa ao ser paga.
- Painel financeiro do mês, recebido por forma e por serviço, alunas por forma,
  resultado do mês (DRE simples) comparado ao mês anterior, exportação CSV.

### 6. WhatsApp e cron da VPS (desenho 7.8 e confirmação por link da 7.5)

- Envio pela Evolution API (URL, instância e token em variáveis de ambiente).
  Toda mensagem fica registrada; modelos de texto editáveis pela admin; cliente
  pode ser marcado "não quer receber WhatsApp".
- `POST /api/cron/lembretes` (18h): lembretes das aulas e atendimentos do dia
  seguinte, com link de confirmação (token aleatório com prazo, sem dado do paciente
  na URL; "Confirmo" ou "Preciso remarcar").
- `POST /api/cron/cobrancas` (9h) passa a mandar os avisos de vencimento (3 dias
  antes) e de atraso (1 e 5 dias depois).
- Aviso à primeira da lista de espera quando abrir vaga; envio do cartão de horários
  e do recibo.
- Cada rodada é idempotente: a mesma mensagem nunca sai duas vezes.

### 7. Painel inicial (desenho 7.9)

Agenda de hoje (aulas e atendimentos), aniversariantes da semana, mensalidades
vencidas, pacotes acabando (≤ 2 sessões) e créditos de reposição vencendo, tudo
calculado na hora da consulta.

## O que fica com o usuário

O Claude não digita senha, token nem credencial de banco; o usuário cadastra esses
valores na Vercel e na VPS.

- Depois do deploy do Pilates: testar num celular de verdade (foto pela câmera no
  iPhone, tela de 375 px).
- Etapa 5a: criar `CRON_SECRET` na Vercel e a linha do crontab da VPS que chama
  `/api/cron/cobrancas` às 9h (`CRON_TZ=America/Sao_Paulo`, `curl` com
  `Authorization: Bearer $CRON_SECRET`).
- Etapa 5a: criar a conta no Asaas (e uma no sandbox) e cadastrar na Vercel a chave
  da API (`ASAAS_API_KEY`) e o token do webhook (`ASAAS_WEBHOOK_TOKEN`); depois
  apontar o webhook do Asaas para `/api/webhooks/asaas`.
- Etapa 6: credenciais da Evolution API na Vercel e a linha do crontab dos
  lembretes às 18h.
- Conferir se o backup do banco no cron da VPS está ativo.

## Fora deste roteiro

Itens da seção 9 do desenho: Gympass/TotalPass, modelos de prontuário, mapa de dor,
assinatura eletrônica, painel de TV, aniversário pelo WhatsApp, Pix ou link de
pagamento, área do paciente e NFS-e.
