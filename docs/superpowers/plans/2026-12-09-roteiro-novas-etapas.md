# Roteiro das novas etapas — sistema interno

Data: 2026-12-09. Pedido do usuário: "Vamos montar o plano o que podemos fazer no
nosso sistema, pensei em um plano de evolução do aluno, uma aba de relatórios, na
página inicial um destaque para quem faltou a aula, e veja outras coisas".

**Status:** ordem confirmada pelo usuário em 2026-12-09 ("Siga o plano"). Etapas 8, 9 e 10 nos PRs #9, #10 e #11 (mergeados). Etapa 11 (interessados e aula experimental, migration 0017) no PR seguinte: a experimental é só de Pilates e ocupa vaga real; lembrete automático na véspera; "Virou cliente" abre o cadastro já preenchido e pede o termo do cliente; quem não vira cliente é apagado após prazo configurável (padrão 180 dias) pelo cron das 9h.

Ponto de partida (main em `d5ae0b4`): etapas 1 a 7, check-in pelo rosto com
Gympass/TotalPass (PR 7) e migrations no deploy (PR 8). O modo de entrega continua o
do roteiro anterior (`2026-12-08-roteiro-etapas-restantes.md`): uma branch e um
plano detalhado por etapa, migrations só aditivas, celular primeiro (375 px,
toque `min-h-11`), testes + `tsc` + lint + build antes do PR.

## Regras que valem para todas as etapas

- **COFFITO (Res. 424/2013):** nenhum texto do sistema promete resultado. A evolução
  fala em "objetivos combinados" e "registro de evolução", nunca em "resultado
  garantido". Relatório entregue ao aluno é só para ele; nada vira material de
  divulgação. Todo registro clínico leva nome e CREFITO da profissional.
- **LGPD:** medidas e testes do aluno são dado de saúde (dado sensível). Ficam com
  as mesmas regras do prontuário: só fisioterapeuta, professora da turma e admin
  veem; toda abertura grava no log de acesso. Relatórios gerenciais mostram números
  agregados; lista com nome e exportação CSV só para a admin, e a exportação fica
  registrada. Mensagens de WhatsApp respeitam o "não quer receber WhatsApp".

## Ordem proposta

### 8. Faltas em destaque na página inicial — pequena, 1 PR

Pedido do usuário. Usa o que já existe (`presencas` com `falta` e
`falta_justificada`, atendimentos com status `faltou`, `reposicoes`).

- Bloco **"Faltaram"** no painel: quem faltou à aula de Pilates ou ao atendimento
  de Fisio nos últimos 7 dias, com a data, se foi justificada, quantas faltas no
  mês e se já existe reposição marcada.
- Destaque mais forte para **2 faltas seguidas** e para **aluno sumido** (matrícula
  ativa e nenhuma presença há 14 dias).
- Ações em um toque: abrir o WhatsApp com um modelo de texto editável ("sentimos sua
  falta, quer remarcar?"), marcar reposição, e **"já falei com ele"**, que tira o
  nome da lista. Tabela nova `contatos_falta` (cliente, quem, quando, observação).
- Aviso **"chamada não lançada"**: aula de hoje que já terminou e ainda não tem
  presença marcada, para a professora lembrar de fazer a chamada.
- Quem vê: professora vê as turmas dela, fisioterapeuta os pacientes dela, admin vê
  tudo (mesma regra do painel atual).

### 9. Plano de evolução do aluno — média/grande, 1 a 2 PRs

Pedido do usuário. Hoje o prontuário da Fisio tem avaliação e evolução em texto,
e o Pilates só tem a anamnese no cadastro. A ideia é dar ao aluno de Pilates (e ao
paciente de Fisio, se a Rute quiser) um acompanhamento estruturado e comparável.

- **Avaliação funcional periódica**: data, profissional com CREFITO, nível
  (iniciante, intermediário, avançado), objetivos combinados com o aluno e queixas.
- **Testes e medidas** escolhidos de um catálogo que a admin edita (ex.: dor de 0 a
  10, sentar e alcançar, prancha em segundos, equilíbrio em um pé, amplitude de
  movimento, perimetria). Cada teste tem unidade e, se fizer sentido, lado
  (direito/esquerdo). **Tudo configurável na tela de configurações** (decisão do
  usuário, 2026-12-09): a admin cria, edita, ordena e desativa testes e campos da
  avaliação (nome, unidade, tipo de valor, se tem lado, se aparece no gráfico).
  O sistema já vem com uma lista sugerida, que a Rute ajusta quando quiser. Teste
  desativado some das novas avaliações, mas continua nas antigas.
- **Gráfico de evolução** de cada teste ao longo das avaliações e linha do tempo com
  objetivos, mudanças de nível e observações da professora.
- **Reavaliação agendada**: prazo configurável nas configurações (padrão: 3 meses),
  com opção de prazo diferente por aluno; quem está com reavaliação vencida
  aparece no painel.
- **Relatório de evolução para imprimir/PDF** para entregar ao aluno, com nome e
  CREFITO da profissional e o aviso de que é um registro individual de
  acompanhamento, não promessa de resultado.
- Tabelas novas: `avaliacoes_funcionais`, `testes_catalogo`, `medidas_avaliacao`.
  Acesso e log iguais aos do prontuário; avaliação salva não é editada (correção
  vira adendo), como no prontuário.

### 10. Aba Relatórios — média, 1 PR

Pedido do usuário. Uma entrada **"Relatórios"** no menu (admin; profissionais veem
só os próprios números), com filtro de período e exportação CSV. O relatório
financeiro que já existe (`/financeiro/relatorio`) passa a ser uma das abas.

- **Frequência:** taxa de presença e de faltas por turma, por aluno e por horário;
  ocupação das turmas (vagas usadas de 4); horários mais cheios e mais vazios.
- **Alunos:** ativos no fim do mês, novos, cancelamentos e motivos, tempo médio de
  permanência, lista de espera.
- **Fisio:** atendimentos realizados, faltas e cancelamentos por profissional;
  pacotes vendidos e sessões consumidas.
- **Financeiro:** o relatório atual mais ticket médio e receita por serviço.
- **Gympass/TotalPass:** check-ins por mês e por aluno, para conferir o repasse.
- **WhatsApp:** mensagens enviadas, confirmações e pedidos de remarcação.
- Sem tabela nova: tudo calculado dos dados que já existem.

### 11. Aula experimental e interessados — média, 1 PR (sugestão)

Para uma clínica pequena, cada aluno novo conta. Hoje o interessado só entra quando
vira cliente.

- Cadastro rápido de **interessado** (nome, telefone, de onde veio: Instagram, site,
  indicação, Gympass) com consentimento LGPD.
- **Aula experimental** marcada numa vaga real da turma, com lembrete pelo WhatsApp
  que já existe.
- Depois da aula: "virou aluno" (gera o cadastro de cliente sem digitar de novo) ou
  "não seguiu" com motivo. Os números entram na aba Relatórios.
- Interessado que não virou cliente é apagado depois de um prazo configurável
  (LGPD: não guardar dado sem necessidade).

### 12. Ferramentas de LGPD — pequena, 1 PR (sugestão)

- **Exportar os dados de um cliente** (direito de acesso do titular): cadastro,
  horários, financeiro e, para quem pode ver, prontuário e evolução.
- **Anonimizar** cliente inativo a pedido dele, mantendo prontuário e registros
  financeiros pelo prazo de guarda exigido (COFFITO e fiscal).
- Tela para a admin com as versões do termo de consentimento aceitas por cliente.

### 13. Exercícios para casa — média, 1 PR (sugestão da pesquisa)

- A fisioterapeuta monta uma lista de exercícios (catálogo próprio com nome,
  descrição, séries/repetições, foto ou vídeo curto) e envia por link no WhatsApp,
  com token e prazo, sem login e sem dado de saúde na URL (mesmo padrão da
  confirmação de presença).
- O paciente marca "fiz hoje" no link; a profissional vê a frequência na ficha.
- Fica registrado no prontuário como prescrição, com nome e CREFITO.

### Ajustes pequenos que entram junto das etapas acima

- **Evolução mais rápida (etapa 9):** frases e modelos de texto salvos pela
  profissional para a evolução do dia, preenchimento pelo celular.
- **Regra de reposição configurável (etapa 8):** prazo para repor e limite de
  reposições por mês na tela de configurações.
- **Gatilhos das faltas configuráveis (etapa 8):** padrão 2 faltas seguidas, 3 no
  mês ou 14 dias sem vir.

## O que a pesquisa mostrou (2026-12-09)

Pesquisa pedida pelo usuário sobre as dores dos fisioterapeutas com os seus sistemas.
Fontes são em boa parte blogs de fornecedores de software, então os números são
indicativos.

| Dor citada | Como o nosso sistema fica |
| --- | --- |
| Faltas e aulas vazias (15–25% das aulas no Pilates) | Lembrete com confirmação (etapa 6) + etapa 8 |
| Reposição de falta difícil de controlar | Já existe; etapa 8 deixa prazo e limite configuráveis |
| Evasão de alunos sem ninguém perceber | Etapa 8 (sumidos) e etapa 10 (cancelamentos) |
| Tempo gasto escrevendo evolução | Modelos e frases prontas (ajuste na etapa 9) |
| Não medir a evolução de forma padronizada | Etapa 9 |
| Paciente não faz os exercícios em casa | Etapa 13 |
| Comissão e repasse de profissionais | Já existe (etapa 5b) |
| Agenda e cobrança desligadas uma da outra | Já integradas (etapas 3 e 5a) |
| Sistema fora do ar, suporte lento, migração | Sistema próprio; conferir backup e criar alerta de queda |
| Faturamento de convênio (TISS, glosas) | Fora: a clínica atende particular. Rever se passar a aceitar convênio |

Fontes: clinicaagil.com.br (sistema de gestão para clínicas pequenas de fisioterapia),
pilatify.com.br (como reduzir faltas no Pilates), vedius.com.br (fisioterapia
domiciliar), sprypt.com (erros de clínicas com software), physitrack.com (opiniões de
fisioterapeutas no Reddit), Reclame Aqui (Feegow e Clinicorp: suporte, instabilidade
e implantação).

## Para depois (registrado, fora desta rodada)

- Mensagem de aniversário automática pelo WhatsApp e lembrete de reavaliação ao
  aluno (mensagem, depende de consentimento).
- Painel de sala de espera na TV (só primeiro nome).
- Área do aluno (ver horários, remarcar, ver o próprio relatório de evolução).
- Modelos de avaliação da Fisio, mapa de dor na silhueta, assinatura eletrônica.
- Aula avulsa de Pilates e retirada da coluna `forma_pagamento` da matrícula
  (pendências do roteiro anterior).

## O que precisa do usuário

- Confirmar a ordem (ou trocar) antes de começar.
- Etapa 9: nada bloqueia. Testes, campos e prazo da reavaliação são configuráveis
  no sistema; a Rute ajusta depois de pronto.
- Etapa 8: aprovar o texto do modelo de WhatsApp para quem faltou.
