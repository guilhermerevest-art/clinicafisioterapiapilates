# Roteiro das novas etapas — sistema interno

Data: 2026-12-09. Pedido do usuário: "Vamos montar o plano o que podemos fazer no
nosso sistema, pensei em um plano de evolução do aluno, uma aba de relatórios, na
página inicial um destaque para quem faltou a aula, e veja outras coisas".

**Status: proposta, aguardando confirmação do usuário. Nada aqui foi implementado.**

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
