# Etapa 3 — Fisio (agenda, pacotes, horários vagos): plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agenda de atendimentos individuais de fisioterapia (consulta e sessão) por profissional, com pacotes de sessões descontados automaticamente e um buscador de horários vagos, tudo usável no celular.

**Architecture:** Duas tabelas novas: `atendimentos` (data, início/fim "HH:MM", tipo, status, pacote descontado) e `pacotes` (sessões, valor em centavos, validade). A lógica fica em `src/lib` (atendimentos, pacotes, horários vagos, expediente), testada com PGlite; as páginas em `src/app/(app)/agenda/` só chamam essas funções. Conflitos de horário são serializados pela mesma trava por profissional usada no Pilates (linha de `usuarios` com `FOR UPDATE`), nos dois sentidos: atendimento contra aula de Pilates da profissional e horário de turma contra atendimento futuro.

**Tech Stack:** Next.js 16.5.1 (App Router, server actions), Auth.js v5, Drizzle ORM 0.45 + pg, zod 4, Tailwind v4, Vitest + PGlite.

**Spec:** `docs/superpowers/specs/2026-12-07-sistema-interno-design.md` (seções 7.2 e 7.5) e `docs/superpowers/plans/2026-12-08-roteiro-etapas-restantes.md` (seção 3).

## Global Constraints

- Código em `sistema/`; comandos rodam de `sistema/`. Nunca ler `.env`; não rodar `npm run db:migrate`.
- **Não subir o servidor de desenvolvimento logado:** o `.env` local aponta para o banco de produção. Nada de criar dados pelo navegador; a verificação de tela é `npm run build` + revisão.
- Migration única da etapa, aditiva, gerada com `npm run db:generate`.
- Fuso `America/Sao_Paulo`. Datas `YYYY-MM-DD`; horas `HH:MM` em `text` (como `turma_horarios`); dia da semana 1 = segunda … 7 = domingo (`diaDaSemana` de `src/lib/datas.ts`).
- Intervalos semiabertos `[início, fim)`: sobrepõe se `a.inicio < b.fim && a.fim > b.inicio`. Encostar (10:00–11:00 e 11:00–12:00) não é sobrepor.
- Dinheiro em centavos (`integer`); na tela, `R$ 1.200,50`.
- Permissões novas: `agenda:ver` (admin e fisioterapeuta), `agenda:todas` (só admin) e `pacotes:gerenciar` (só admin). Quem não tem `agenda:todas` vê e mexe só nos atendimentos em que é a profissional (desenho 7.2: "a própria agenda de fisio").
- Profissional de atendimento = usuária ativa com papel `fisioterapeuta`.
- Status: `agendado`, `confirmado`, `realizado`, `faltou`, `cancelado`. Tipos: `consulta` (avaliação) e `sessao`. `confirmado` é marcado à mão.
- Desconto de pacote: só `sessao`; desconta ao virar `realizado`, e ao virar `faltou` só se a configuração "falta sem aviso desconta" estiver ligada (padrão: desligada). Desconta do pacote vigente mais antigo (início, depois criação). Sem pacote vigente, o atendimento fica avulso.
- Ordem das travas: linha do atendimento antes das linhas de pacote; linha da turma antes da linha de `usuarios`; a linha de `usuarios` da profissional é sempre a última.
- Dentro de uma transação, toda consulta usa o `tx`: o PGlite tem uma conexão só, e uma consulta no `db` com a transação aberta trava o teste. Função chamada dentro de transação aceita `Db | Tx` (ex.: `semAula` passa a aceitar `Db | Tx`). Configurações (`faltaSemAvisoDesconta`) são lidas antes de abrir a transação.
- Celular primeiro: 375 px sem rolagem lateral, alvos de toque `min-h-11`, formulários em uma coluna, marcar status a no máximo 2 toques a partir da agenda.
- Server actions no padrão de `src/app/(app)/turmas/actions.ts`: `exigirPermissao` primeiro e fora do `try`; `redirect`/`notFound`/`forbidden` fora do `try`; só mensagens da lista `CONHECIDAS` chegam à tela, o resto vai para `logarErro` e vira "Erro inesperado. Tente novamente."; formulários mantêm os valores com `valoresDe` + `key={estado.k}`.
- Testes com `criarDbTeste()`. Funções que dependem de "hoje"/"agora" recebem esses valores como parâmetro opcional; os testes passam valores fixos.
- Commit: mensagem com acento num arquivo e `git commit -F`, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; `git add` só de caminhos explícitos.

## Review Focus

1. Atendimento que encosta em outro é aceito; qualquer sobreposição real da mesma profissional é recusada, e um cancelado não ocupa o horário. Testes na Task 1.
2. A Rute é fisio e professora: atendimento em cima da aula de Pilates dela é recusado (menos em dia sem aula daquela turma), e horário de turma em cima de atendimento futuro dela é recusado. Testes nas Tasks 1 e 3.
3. Corrigir status devolve a sessão: `realizado` → `agendado`/`cancelado` libera o pacote; marcar `realizado` de novo não desconta duas vezes. Testes na Task 2.
4. Escolha do pacote: vencido, ainda não iniciado ou sem saldo é pulado; o vigente mais antigo paga primeiro; sem nenhum, avulso. Testes na Task 2.
5. Buscador no dia de hoje não oferece horário que já passou; em dia sem aula da clínica toda não oferece nada. Testes na Task 4.

---

### Task 1: Atendimentos — tabela, trava comum e regras de agenda

**Files:**
- Modify: `src/db/schema.ts` (tabelas `pacotes` e `atendimentos`)
- Create: `src/db/migrations/0006_*.sql` + `meta/*` (`npm run db:generate`)
- Create: `src/lib/travas.ts`
- Modify: `src/lib/turmas.ts` (passa a usar `travas.ts`; comportamento igual)
- Modify: `src/lib/datas.ts` (`minutos`, `paraHHMM`)
- Modify: `src/lib/permissoes.ts`
- Create: `src/lib/atendimentos.ts`
- Test: `tests/atendimentos.test.ts`, `tests/permissoes.test.ts`, `tests/datas.test.ts`

**Interfaces:**
- Consumes: `diaDaSemana`, `dataISO`, `hojeISO` (`src/lib/datas.ts`); `semAula(db, turmaId, data)` (`src/lib/feriados.ts`); `pode`, `Papel` (`src/lib/permissoes.ts`).
- Produces:
  - Schema `pacotes`: `id` uuid pk; `clienteId` → `clientes.id` not null; `sessoes` integer not null (check `> 0`); `valorCentavos` integer `valor_centavos` not null (check `>= 0`); `inicio` date not null; `validoAte` date `valido_ate` (check nula ou `>= inicio`); `criadoEm`.
  - Schema `atendimentos`: `id` uuid pk; `clienteId` → `clientes.id`; `profissionalId` → `usuarios.id` (`profissional_id`); `data` date; `inicio`, `fim` text; `tipo` text (check `consulta`/`sessao`); `status` text not null default `'agendado'` (check dos 5 status); `pacoteId` → `pacotes.id` nulo (`pacote_id`); `observacao` text nulo; `criadoEm`. Checks: `fim > inicio`; `pacote_id IS NULL OR status IN ('realizado','faltou')`. Índices: `(profissional_id, data)` e `(pacote_id)`.
  - `src/lib/travas.ts`: `export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0]`; `travarUsuarios(tx: Tx, ids: string[]): Promise<void>` (ids sem repetição, ordenados, `SELECT … FOR UPDATE` em `usuarios`; é a `travarProfessoras` de hoje, movida).
  - `src/lib/datas.ts`: `minutos(hhmm: string): number` ("07:30" → 450); `paraHHMM(min: number): string` (450 → "07:30").
  - `src/lib/permissoes.ts`: ações `agenda:ver`, `agenda:todas`, `pacotes:gerenciar`; fisioterapeuta ganha `agenda:ver`.
  - `src/lib/atendimentos.ts`:
    - `STATUS_ATENDIMENTO` (tupla dos 5), `type StatusAtendimento`, `ROTULO_STATUS` (`Agendado`, `Confirmado`, `Realizado`, `Faltou`, `Cancelado`), `ROTULO_TIPO` (`consulta: "Consulta (avaliação)"`, `sessao: "Sessão"`), `DURACOES = [30, 45, 60, 90]`.
    - `type Atendimento`; `type AtendimentoLinha = Atendimento & { clienteNome: string; profissionalNome: string }`.
    - `listarFisioterapeutas(db: Db): Promise<{ id: string; nome: string }[]>` (ativas, por nome).
    - `criarAtendimento(db: Db, dados: unknown): Promise<Atendimento>` — `dados`: `{ clienteId, profissionalId, data, inicio, duracaoMin, tipo, observacao? }`; `fim = inicio + duracaoMin`.
    - `reagendarAtendimento(db: Db, id: string, dados: unknown): Promise<void>` — `dados`: `{ data, inicio, duracaoMin }`; volta o status para `agendado`.
    - `listarAgenda(db: Db, opts: { de: string; ate: string; profissionalId?: string }): Promise<AtendimentoLinha[]>` — por data e início; `profissionalId` ausente = todas (filtro com `!== undefined`).
    - `buscarAtendimento(db: Db, id: string): Promise<AtendimentoLinha | null>`.
    - `podeAcessarAtendimento(u: { id: string; papeis: Papel[] }, a: { profissionalId: string }): boolean`.
  - Mensagens (exatas): "Cliente não encontrado", "Cliente inativo", "Profissional inválida", "Data inválida", "Horário inválido", "Duração inválida", "Tipo inválido", "Profissional já tem atendimento nesse horário", "Profissional tem aula de Pilates nesse horário", "Atendimento não encontrado", "Só dá para reagendar atendimento agendado ou confirmado".

- [ ] **Step 1: Schema, migration e trava comum**

Acrescente as duas tabelas, rode `npm run db:generate` (esperado: um `0006_*.sql` só com as duas tabelas, checks e índices). Crie `src/lib/travas.ts` e troque em `turmas.ts` o `Tx` e a `travarProfessoras` locais por `Tx`/`travarUsuarios` de `travas.ts`. `npx vitest run tests/turmas.test.ts` continua passando.

- [ ] **Step 2: Testes que falham**

`tests/datas.test.ts`: `minutos("07:30") === 450`, `minutos("00:00") === 0`, `paraHHMM(450) === "07:30"`, `paraHHMM(1439) === "23:59"`.

`tests/permissoes.test.ts`: admin pode `agenda:ver`, `agenda:todas`, `pacotes:gerenciar`; fisioterapeuta pode `agenda:ver` e não pode `agenda:todas` nem `pacotes:gerenciar`; professora não pode nenhuma das três.

`tests/atendimentos.test.ts` (cenário: fisioterapeuta `fisio`; usuária `rute` com papéis `["fisioterapeuta", "professora"]` dona de uma turma ativa com horário segunda 08:00–09:00; cliente ativa; segunda de referência `2026-12-14`):
- "cria atendimento e lista na agenda do dia": cria 10:00 + 60 → `fim === "11:00"`, `status === "agendado"`; `listarAgenda(db, { de: "2026-12-14", ate: "2026-12-14" })` traz a linha com `clienteNome` e `profissionalNome`.
- "recusa sobreposição com outro atendimento da mesma profissional": 10:00+60 e depois 10:30+30 → rejeita com "Profissional já tem atendimento nesse horário".
- "encostar não é sobrepor": 10:00+60 e 11:00+60 → os dois criados.
- "outra profissional no mesmo horário pode".
- "atendimento cancelado não ocupa o horário": marque o primeiro `cancelado` com `db.update` e crie outro no mesmo horário.
- "recusa horário da aula de Pilates da própria profissional": `rute`, segunda 08:30+30 → "Profissional tem aula de Pilates nesse horário"; terça no mesmo horário → criado.
- "aula de turma inativa ou em dia sem aula não bloqueia": com `diasSemAula` para a turma em `2026-12-14` → criado; com a turma inativa → criado.
- "cliente inativa e profissional sem papel de fisio são recusadas": "Cliente inativo"; profissional só `professora` → "Profissional inválida".
- "duração fora da lista e horário que passa da meia-noite são recusados": `duracaoMin: 40` → "Duração inválida"; 23:30+60 → "Horário inválido".
- "reagendar ignora o próprio horário e volta para agendado": atendimento `confirmado` (via `db.update`) reagendado 10:30+60 no mesmo dia → sem erro e `status === "agendado"`.
- "reagendar só agendado ou confirmado": `realizado` → "Só dá para reagendar atendimento agendado ou confirmado".
- "listarAgenda filtra por profissional e ordena por data e início".
- "podeAcessarAtendimento": admin acessa atendimento de outra; fisioterapeuta acessa o dela e não o de outra.

- [ ] **Step 3: Rodar e ver falhar** — `npx vitest run tests/atendimentos.test.ts tests/permissoes.test.ts tests/datas.test.ts` → FAIL (funções inexistentes).

- [ ] **Step 4: Implementar**

`criarAtendimento` e `reagendarAtendimento` validam com zod e, numa transação, travam (reagendar: a linha do atendimento com `FOR UPDATE` primeiro) e depois `travarUsuarios(tx, [profissionalId])`, então checam: atendimentos não cancelados da profissional na data que sobrepõem (ignorando o próprio id no reagendar); horários de turmas **ativas** da profissional no mesmo dia da semana que sobrepõem, descartando turma com `semAula(…, turmaId, data)` não nula. Data de qualquer dia é aceita (inclusive passada, para registro atrasado).

- [ ] **Step 5: Rodar e ver passar**; depois `npm test`.

- [ ] **Step 6: Commit** — `feat(sistema): agenda de atendimentos de fisio`.

### Task 2: Pacotes, valores e mudança de status

**Files:**
- Create: `src/lib/dinheiro.ts`, `src/lib/pacotes.ts`
- Modify: `src/lib/configuracoes.ts`, `src/lib/atendimentos.ts`
- Test: `tests/dinheiro.test.ts`, `tests/pacotes.test.ts`, `tests/atendimentos.test.ts`

**Interfaces:**
- Consumes: Task 1 (`atendimentos`, `pacotes`, `Tx`, `STATUS_ATENDIMENTO`).
- Produces:
  - `src/lib/dinheiro.ts`: `centavos(texto: string): number | null` (aceita "1.200,50", "R$ 80", "80,5", "0"; recusa vazio, negativo, letras e mais de 2 casas → `null`); `reais(c: number): string` (`Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })`).
  - `src/lib/pacotes.ts`: `type Pacote`; `type PacoteComSaldo = Pacote & { usadas: number; saldo: number; vigente: boolean }`; `criarPacote(db: Db, dados: unknown): Promise<Pacote>` (`{ clienteId, sessoes, valor, inicio, validoAte? }`, `valor` em texto passado por `centavos`); `pacotesDoCliente(db: Db, clienteId: string, hoje?: string): Promise<PacoteComSaldo[]>` (mais antigo primeiro; `vigente` = saldo > 0, `inicio <= hoje` e validade vazia ou `>= hoje`); `pacoteParaDebito(tx: Tx, clienteId: string, data: string): Promise<string | null>` (trava os pacotes da cliente com `FOR UPDATE`, devolve o id do mais antigo com `inicio <= data`, validade vazia ou `>= data` e saldo > 0).
  - `src/lib/configuracoes.ts`: `faltaSemAvisoDesconta(db: Db): Promise<boolean>` (chave `fisio_falta_desconta`, padrão `false`); `definirFaltaSemAvisoDesconta(db: Db, valor: boolean): Promise<void>`.
  - `src/lib/atendimentos.ts`: `mudarStatusAtendimento(db: Db, id: string, status: unknown, hoje?: string): Promise<void>`.
  - Mensagens: "Número de sessões inválido" (1 a 100), "Valor inválido", "Data de início inválida", "Validade inválida", "Status inválido", "Não dá para marcar atendimento futuro como realizado ou falta".

- [ ] **Step 1: Testes que falham**

`tests/dinheiro.test.ts`: `centavos("1.200,50") === 120050`, `centavos("R$ 80") === 8000`, `centavos("80,5") === 8050`, `centavos("0") === 0`; `centavos("")`, `centavos("abc")`, `centavos("-5")`, `centavos("1,234")` são `null`; `reais(120050) === "R$ 1.200,50"`.

`tests/pacotes.test.ts`:
- "cria pacote e calcula saldo": 10 sessões, 2 atendimentos `sessao` com `pacoteId` do pacote (via `mudarStatusAtendimento`) → `usadas 2`, `saldo 8`, `vigente true`.
- "valida sessões, valor, validade e cliente": `sessoes: 0` → "Número de sessões inválido"; `valor: "abc"` → "Valor inválido"; `validoAte` antes de `inicio` → "Validade inválida"; cliente inexistente → "Cliente não encontrado".
- "vencido ou sem saldo não é vigente".

`tests/atendimentos.test.ts` (novos; `hoje` fixo `"2026-12-20"`, atendimentos em `2026-12-14`):
- "sessão realizada desconta do pacote vigente mais antigo": pacotes A (início 2026-12-01) e B (início 2026-12-05) → `pacoteId === A`.
- "pula pacote vencido, ainda não iniciado ou sem saldo".
- "sem pacote vigente fica avulso": `pacoteId === null` e `status === "realizado"`.
- "consulta realizada não desconta".
- "falta desconta só com a configuração ligada": padrão → `pacoteId null`; após `definirFaltaSemAvisoDesconta(db, true)` → desconta.
- "voltar para agendado ou cancelar devolve a sessão": `pacoteId` volta a `null` e o saldo do pacote sobe.
- "realizado duas vezes não desconta duas vezes": saldo cai 1 só.
- "não marca realizado nem falta no futuro": atendimento em `2026-12-21` com `hoje "2026-12-20"` → "Não dá para marcar atendimento futuro como realizado ou falta"; `confirmado` no futuro é aceito.
- "status inválido" → "Status inválido".

- [ ] **Step 2: Rodar e ver falhar.**

- [ ] **Step 3: Implementar** — `mudarStatusAtendimento`: transação; trava a linha do atendimento; `desconta = tipo === "sessao" && (status === "realizado" || (status === "faltou" && faltaSemAvisoDesconta))`; se desconta e ainda não tem pacote → `pacoteParaDebito`; se não desconta → `pacoteId = null`; grava status e pacote juntos.

- [ ] **Step 4: Rodar e ver passar**; depois `npm test`.

- [ ] **Step 5: Commit** — `feat(sistema): pacotes de fisio e desconto de sessões`.

### Task 3: Horário de turma contra atendimento futuro

**Files:**
- Modify: `src/lib/atendimentos.ts`, `src/lib/turmas.ts`, `src/app/(app)/turmas/actions.ts` (mensagem em `CONHECIDAS`)
- Test: `tests/turmas.test.ts`

**Interfaces:**
- Consumes: Task 1 (`Tx`, `travarUsuarios`, tabela `atendimentos`).
- Produces: `haAtendimentoNoHorario(tx: Tx, profissionalId: string, diaSemana: number, inicio: string, fim: string, aPartirDe: string): Promise<boolean>` em `atendimentos.ts` (não cancelado, `data >= aPartirDe`, mesmo dia da semana — `extract(isodow from data)` — e horário sobreposto). Mensagem: "Professora tem atendimento de fisio nesse horário".

- [ ] **Step 1: Testes que falham** (`tests/turmas.test.ts`, usuária com papéis `["fisioterapeuta", "professora"]`, `hoje` real):
- "horário de turma sobre atendimento futuro da professora é recusado": atendimento numa segunda futura 08:30+30; `adicionarHorario` segunda 08:00–09:00 → "Professora tem atendimento de fisio nesse horário".
- "atendimento passado ou cancelado não bloqueia".
- "reativar turma e trocar professora também checam a agenda de fisio".

- [ ] **Step 2: Rodar e ver falhar.**

- [ ] **Step 3: Implementar** — nos três lugares de `turmas.ts` que hoje chamam `conflita` (`editarTurma`, `definirTurmaAtiva` ao reativar, `adicionarHorario`), depois da trava e para cada horário, `haAtendimentoNoHorario(…, hojeISO())` → erro acima.

- [ ] **Step 4: Rodar e ver passar**; depois `npm test`.

- [ ] **Step 5: Commit** — `feat(sistema): turma não colide com atendimento de fisio`.

### Task 4: Expediente e buscador de horários vagos

**Files:**
- Modify: `src/lib/configuracoes.ts`, `src/lib/datas.ts`
- Create: `src/lib/horarios-vagos.ts`
- Test: `tests/horarios-vagos.test.ts`

**Interfaces:**
- Consumes: Task 1 (`DURACOES`, `minutos`, `paraHHMM`, tabelas); `diaDaSemana`, `somarDias`, `dataReal`, `hojeISO` (`datas.ts`); tabela `diasSemAula`.
- Produces:
  - `configuracoes.ts`: `type Expediente = { abre: string; fecha: string; dias: number[] }`; `expediente(db: Db): Promise<Expediente>` (chave `expediente`, JSON; padrão `{ abre: "07:00", fecha: "20:00", dias: [1, 2, 3, 4, 5] }`); `definirExpediente(db: Db, dados: unknown): Promise<void>`. Mensagens: "Horário inválido" (formato ou `fecha <= abre`), "Escolha ao menos um dia", "Dia inválido" (fora de 1–6).
  - `datas.ts`: `agoraHHMM(): string` (hora atual em São Paulo, "HH:MM", 24 h).
  - `horarios-vagos.ts`: `PASSO_MIN = 30`; `horariosVagos(db: Db, opts: { profissionalId: string; duracaoMin: number; de: string; ate: string; hoje?: string; agora?: string }): Promise<{ data: string; inicio: string; fim: string }[]>`. Mensagens: "Duração inválida" (fora de `DURACOES`), "Período inválido" (data inválida, `de > ate` ou mais de 31 dias).

- [ ] **Step 1: Testes que falham** (expediente `08:00–12:00`, dias `[1, 2, 3, 4, 5]`; `hoje "2026-12-13"`, `agora "09:00"`, salvo onde dito):
- "expediente padrão e validação": padrão igual ao acima; `fecha` igual a `abre` → "Horário inválido"; `dias: []` → "Escolha ao menos um dia"; `dias: [7]` → "Dia inválido".
- "pula horário com atendimento": atendimento segunda `2026-12-14` 09:00–10:00, duração 60 → inícios da segunda `["08:00", "10:00", "10:30", "11:00"]`.
- "pula aula de Pilates da profissional, menos em dia sem aula da turma": turma ativa terça 08:00–09:00 → terça `2026-12-15` sem 08:00 nem 08:30; com dia sem aula da turma em `2026-12-15` → 08:00 aparece.
- "dia sem aula da clínica toda e dia fora do expediente ficam vazios": bloqueio geral em `2026-12-16`; sábado `2026-12-19`.
- "hoje não oferece horário que já passou": `hoje "2026-12-14"`, `agora "10:15"`, sem atendimentos → segunda só `["10:30", "11:00"]`.
- "valida duração e período": 40 → "Duração inválida"; `de > ate` e 32 dias → "Período inválido".

- [ ] **Step 2: Rodar e ver falhar.**

- [ ] **Step 3: Implementar** — para cada data do período: pula dia fora de `expediente.dias` e dia com bloqueio geral (`diasSemAula.turmaId` nulo); candidatos de `abre` em passos de 30 min enquanto `inicio + duração <= fecha`; tira os que já passaram (data anterior a `hoje`, ou `hoje` com início `<= agora`), os que sobrepõem atendimento não cancelado da profissional e os que sobrepõem horário de turma ativa dela naquele dia da semana sem `semAula`. Carregue atendimentos, horários e bloqueios do período em poucas consultas, não uma por candidato.

- [ ] **Step 4: Rodar e ver passar**; depois `npm test`.

- [ ] **Step 5: Commit** — `feat(sistema): buscador de horários vagos`.

### Task 5: Tela da agenda e do atendimento

**Files:**
- Modify: `src/app/(app)/layout.tsx` (link "Agenda" para quem pode `agenda:ver`, depois de "Pilates")
- Create: `src/app/(app)/agenda/page.tsx`, `src/app/(app)/agenda/actions.ts`, `src/app/(app)/agenda/[id]/page.tsx`, `src/app/(app)/agenda/status.tsx`

**Interfaces:**
- Consumes: Tasks 1, 2 e 4 (`listarAgenda`, `buscarAtendimento`, `podeAcessarAtendimento`, `listarFisioterapeutas`, `mudarStatusAtendimento`, `reagendarAtendimento`, `pacotesDoCliente`, `ROTULO_STATUS`, `ROTULO_TIPO`, `DURACOES`); `Avatar` (`src/app/(app)/clientes/avatar.tsx`).
- Produces: `src/app/(app)/agenda/actions.ts` com `type Estado` e `CONHECIDAS` (todas as mensagens das Tasks 1, 2 e 4) e as actions `mudarStatusAction(id: string, status: string): Promise<void>` e `reagendarAction(id: string, _: Estado, f: FormData): Promise<Estado>`; as Tasks 6 a 8 acrescentam actions a esse arquivo.

- [ ] **Step 1: Agenda (`/agenda`)** — `exigirPermissao("agenda:ver")`. Parâmetros `semana`, `dia` e `profissional`; navegação e layout iguais aos da grade de `src/app/(app)/turmas/page.tsx` (setas de semana, "Hoje", abas de dia no celular, colunas a partir de `md`). Sem `agenda:todas`, a lista é sempre a da própria usuária e não há seletor; com `agenda:todas`, um seletor (GET) de profissional com a opção "Todas", padrão a própria usuária se ela for fisioterapeuta, senão "Todas". Cada item: `09:00–10:00 · Nome · Sessão` e o status; cancelado aparece apagado; toque abre `/agenda/[id]`. Links para "Novo atendimento" (`/agenda/novo`) e "Horários vagos" (`/agenda/horarios-vagos`); para quem tem `agenda:todas`, também "Configurações" (`/agenda/configuracoes`).

- [ ] **Step 2: Atendimento (`/agenda/[id]`)** — id que não é uuid, inexistente ou sem `podeAcessarAtendimento` → `notFound()`. Mostra foto e nome da cliente (link para a ficha), profissional, data por extenso, horário, tipo, status. Botões de status (um `form` por status, `min-h-11`, o atual desabilitado) chamando `mudarStatusAction`. Pacote: se `pacoteId`, "Descontado do pacote: X de N sessões restantes"; se `sessao` `realizado` sem pacote, "Avulso". Para `agendado`/`confirmado`, formulário de reagendar (data, início, duração de `DURACOES`) com `reagendarAction`.

- [ ] **Step 3: Actions** — as duas actions conferem acesso ao atendimento antes de agir (`notFound()` fora do `try`), seguem o padrão `rodar`/`CONHECIDAS` de `turmas/actions.ts` e fazem `revalidatePath` da agenda e do atendimento.

- [ ] **Step 4: Verificação** — `npm test && npm run lint && AUTH_SECRET=teste npm run build && npx tsc --noEmit`.

- [ ] **Step 5: Commit** — `feat(sistema): telas da agenda e do atendimento`.

### Task 6: Novo atendimento

**Files:**
- Create: `src/app/(app)/agenda/novo/page.tsx`, `src/app/(app)/agenda/formulario.tsx`
- Modify: `src/app/(app)/agenda/actions.ts`, `src/app/(app)/clientes/[id]/page.tsx` (link "Agendar atendimento" para quem pode `agenda:ver`)

**Interfaces:**
- Consumes: Task 1 (`criarAtendimento`, `listarFisioterapeutas`, `DURACOES`, `ROTULO_TIPO`), Task 5 (`Estado`, `CONHECIDAS`); `buscarClientes` (`src/lib/clientes.ts`, só ativas).
- Produces: `criarAtendimentoAction(_: Estado, f: FormData): Promise<Estado>` (redireciona para `/agenda/[id]` do atendimento criado).

- [ ] **Step 1: Página e formulário** — formulário cliente (`useActionState`), no estilo de `src/app/(app)/turmas/formulario.tsx`: cliente (select de clientes ativas por nome), profissional (select de `listarFisioterapeutas` só para `agenda:todas`; para as demais, a própria usuária e sem campo), data, início (`type="time"`), duração (select de `DURACOES`, padrão 60), tipo (padrão `sessao`), observação opcional. Valores iniciais vêm da URL: `clienteId`, `profissionalId`, `data`, `inicio`, `duracao` (assim o buscador e a ficha abrem o formulário preenchido).

- [ ] **Step 2: Action** — sem `agenda:todas`, o `profissionalId` enviado é ignorado e vira o id da usuária.

- [ ] **Step 3: Link na ficha** — "Agendar atendimento" → `/agenda/novo?clienteId=<id>`.

- [ ] **Step 4: Verificação** — `npm test && npm run lint && AUTH_SECRET=teste npm run build && npx tsc --noEmit`.

- [ ] **Step 5: Commit** — `feat(sistema): novo atendimento`.

### Task 7: Tela de horários vagos e configurações da agenda

**Files:**
- Create: `src/app/(app)/agenda/horarios-vagos/page.tsx`, `src/app/(app)/agenda/configuracoes/page.tsx`
- Modify: `src/app/(app)/agenda/actions.ts`

**Interfaces:**
- Consumes: Task 4 (`horariosVagos`, `expediente`, `definirExpediente`), Task 2 (`faltaSemAvisoDesconta`, `definirFaltaSemAvisoDesconta`), Task 1 (`listarFisioterapeutas`, `DURACOES`).
- Produces: `salvarExpedienteAction(_: Estado, f: FormData): Promise<Estado>` e `salvarFaltaAction(_: Estado, f: FormData): Promise<Estado>` (só `agenda:todas`; sem ela, `forbidden()`).

- [ ] **Step 1: Horários vagos** — formulário GET: profissional (só com `agenda:todas`; sem ela, a própria usuária), duração (padrão 60), de (padrão hoje) e até (padrão hoje + 6). Resultado agrupado por dia (`dataPorExtenso`), cada horário um link `min-h-11` para `/agenda/novo?profissionalId=…&data=…&inicio=…&duracao=…`. Erro de validação ("Período inválido", "Duração inválida") aparece na página; sem horários, "Nenhum horário livre no período".

- [ ] **Step 2: Configurações** — `exigirPermissao("agenda:ver")` + `agenda:todas` (senão `forbidden()`). Expediente: abre, fecha (`type="time"`), dias (checkbox Seg–Sáb). "Falta sem aviso desconta do pacote" (checkbox). Cada bloco com seu formulário e sua action.

- [ ] **Step 3: Verificação** — `npm test && npm run lint && AUTH_SECRET=teste npm run build && npx tsc --noEmit`.

- [ ] **Step 4: Commit** — `feat(sistema): telas de horários vagos e configurações da agenda`.

### Task 8: Pacotes na ficha do cliente

**Files:**
- Modify: `src/app/(app)/clientes/[id]/page.tsx`
- Create: `src/app/(app)/clientes/[id]/pacotes.tsx`
- Modify: `src/app/(app)/agenda/actions.ts`

**Interfaces:**
- Consumes: Task 2 (`pacotesDoCliente`, `criarPacote`, `reais`), Task 5 (`Estado`, `CONHECIDAS`).
- Produces: `criarPacoteAction(clienteId: string, _: Estado, f: FormData): Promise<Estado>` (`exigirPermissao("pacotes:gerenciar")`).

- [ ] **Step 1: Seção "Pacotes de fisio" na ficha** — só para quem pode `agenda:ver`. Lista do mais antigo para o mais novo: "X de N sessões restantes", valor (`reais`), início, validade e "Vigente"/"Encerrado". Para `pacotes:gerenciar`, formulário "Novo pacote": sessões, valor (texto, ex. "1.200,00"), início (padrão hoje), validade opcional.

- [ ] **Step 2: Verificação** — `npm test && npm run lint && AUTH_SECRET=teste npm run build && npx tsc --noEmit`.

- [ ] **Step 3: Commit** — `feat(sistema): pacotes de fisio na ficha do cliente`.
