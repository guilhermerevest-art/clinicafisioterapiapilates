# Etapa 2 — Pilates (turmas, matrículas, grade de vagas, presença, reposição) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A dona cadastra turmas de horário fixo, matricula alunas, vê a grade de vagas da semana, marca presença em 1–2 toques no celular e encaixa reposições de faltas justificadas.

**Architecture:** Lógica de domínio em `sistema/src/lib/*.ts` (funções puras sobre `Db`, testadas com PGlite e as migrations reais), telas em `sistema/src/app/(app)/turmas/` com Server Components + Server Actions no mesmo padrão de `clientes/`. Aulas não são pré-geradas: a linha em `aulas` nasce sob demanda na primeira presença/encaixe daquele horário+data; a grade calcula as ocorrências da semana a partir de `turma_horarios`.

**Tech Stack:** Next.js 16 App Router (cacheComponents), Drizzle 0.45 + pg, zod 4, Tailwind v4 (tokens `bg-fundo`, `text-tinta`, `bg-dourado`, `hover:bg-dourado-claro`, `bg-escuro`, `font-marca`), Vitest + PGlite.

**Spec:** `docs/superpowers/specs/2026-12-07-sistema-interno-design.md` — seções 7.2 (papéis), 7.4 (Pilates), 4 (antiobjetivos), 5 (restrições).

## Global Constraints

- Idioma pt-BR; fuso `America/Sao_Paulo` para "hoje" e para o dia da semana de uma data.
- **Mobile primeiro (pedido do usuário: "o sistema deve funcionar muito bem no mobile")**: toda tela usável em 375 px de largura sem rolagem horizontal da página; alvos de toque ≥ 44 px (`min-h-11`); formulários em coluna única no celular. A grade de vagas tem layout próprio no celular (lista por dia), não uma tabela espremida.
- "Chegou aluna → marca presença" = no máximo 2 toques a partir da grade (abrir aula → tocar status).
- Capacidade da turma validada no banco dentro de transação com `SELECT … FOR UPDATE` na turma, não só na tela.
- Vaga numa data = capacidade − matriculadas ativas na data + faltas justificadas dessas matriculadas na data − reposições encaixadas na data.
- Validade do crédito de reposição: configurável, padrão **30 dias**, contada a partir da data da aula perdida.
- Formas de pagamento da matrícula: `mensalidade`, `gympass`, `totalpass`.
- Professora vê e marca presença só nas turmas que dá; admin (`turmas:gerenciar`) vê e faz tudo. Professora não vê financeiro nem prontuário (já garantido pela matriz).
- Server Actions seguem `src/app/(app)/clientes/actions.ts`: `exigirPermissao` fora do try; `redirect` fora do try; só mensagens do conjunto `CONHECIDAS` chegam à tela, o resto vai para `logarErro` e vira "Erro inesperado. Tente novamente."; formulários reexibem o digitado via `valoresDe` + `key={estado.k}`.
- Nenhum dado de aluna em URL além de ids (uuid) e datas.
- Nada é apagado de verdade, exceto horário sem aulas registradas e crédito de reposição não usado cuja falta justificada foi corrigida.

## Review Focus

1. **Duas pessoas matriculando a última vaga ao mesmo tempo** — só uma entra; a outra recebe "Turma cheia". Teste em Task 3 dispara dois `matricular` em paralelo.
2. **Marcar falta justificada e depois corrigir para presente** — o crédito some se não foi usado; se já foi encaixado, a correção é recusada com mensagem clara. Teste em Task 4.
3. **Data que não cai no dia do horário (ex.: terça num horário de segunda) ou data impossível na URL** — recusada ("Data não corresponde ao horário" / 404 na página). Teste em Task 4.
4. **Professora abrindo pela URL a aula ou a ficha de aluna de outra turma** — 403/404, nunca os dados. Teste em Task 6 (lib) e checagem de página em Task 8.
5. **Encaixe de reposição depois do vencimento, na mesma turma de origem, ou em aula sem vaga** — recusado com a mensagem certa. Teste em Task 5.

---

## Arquivos

| Arquivo | Responsabilidade |
|---|---|
| `src/db/schema.ts` (modificar) | Tabelas `turmas`, `turma_horarios`, `matriculas`, `aulas`, `presencas`, `reposicoes`, `configuracoes` |
| `src/db/migrations/0001_*.sql` (gerado) | Migration via `npm run db:generate` |
| `src/lib/datas.ts` (novo) | Datas ISO no fuso de SP; `clientes.ts` passa a usar daqui |
| `src/lib/turmas.ts` (novo) | Turmas, horários, conflito de horário da professora, acesso por professora |
| `src/lib/matriculas.ts` (novo) | Matricular com trava de capacidade, encerrar, trocar forma |
| `src/lib/configuracoes.ts` (novo) | Chave/valor; validade da reposição |
| `src/lib/aulas.ts` (novo) | Vagas na data, alunas da aula, presença (+ crédito), grade da semana |
| `src/lib/reposicoes.ts` (novo) | Créditos em aberto, encaixar, desfazer encaixe |
| `src/lib/clientes.ts` (modificar) | Filtro "alunas da professora" |
| `src/app/(app)/layout.tsx` (modificar) | Link "Pilates" |
| `src/app/(app)/clientes/page.tsx`, `clientes/[id]/page.tsx` (modificar) | Professora só vê suas alunas |
| `src/app/(app)/turmas/**` (novo) | Grade, gestão de turmas, aula, reposições |

---

### Task 1: Schema, migration e datas

**Files:**
- Modify: `sistema/src/db/schema.ts`
- Create: `sistema/src/db/migrations/0001_*.sql` (gerado), `sistema/src/lib/datas.ts`
- Modify: `sistema/src/lib/clientes.ts` (remover `hojeISO`/`dataReal` locais, importar de `datas.ts`)
- Test: `sistema/tests/datas.test.ts`, `sistema/tests/db.test.ts` (acrescentar)

**Interfaces:**
- Produces (schema, nomes Drizzle → SQL):
  - `turmas`: `id` uuid pk, `nome` text not null, `professoraId` (`professora_id`) uuid not null → `usuarios.id`, `capacidade` integer not null `CHECK (capacidade > 0)`, `ativa` boolean not null default true, `criadoEm`.
  - `turmaHorarios` (`turma_horarios`): `id`, `turmaId` → `turmas.id` on delete cascade, `diaSemana` (`dia_semana`) smallint not null `CHECK (dia_semana BETWEEN 1 AND 6)` (1 = segunda … 6 = sábado), `inicio` text not null, `fim` text not null (`"HH:MM"`), `CHECK (fim > inicio)`.
  - `matriculas`: `id`, `clienteId` → `clientes.id`, `turmaId` → `turmas.id`, `inicio` date not null, `fim` date null, `formaPagamento` (`forma_pagamento`) text not null `CHECK (forma_pagamento IN ('mensalidade','gympass','totalpass'))`, `criadoEm`, `CHECK (fim IS NULL OR fim >= inicio)`.
  - `aulas`: `id`, `horarioId` → `turma_horarios.id`, `data` date not null, `UNIQUE (horario_id, data)`.
  - `presencas`: `id`, `aulaId` → `aulas.id`, `clienteId` → `clientes.id`, `status` text not null `CHECK (status IN ('presente','falta','falta_justificada'))`, `registradoPor` → `usuarios.id`, `registradoEm` timestamptz default now, `UNIQUE (aula_id, cliente_id)`.
  - `reposicoes`: `id`, `clienteId` → `clientes.id`, `origemAulaId` → `aulas.id` not null, `validaAte` date not null, `aulaId` → `aulas.id` null (aula do encaixe), `criadoEm`, `UNIQUE (origem_aula_id, cliente_id)`.
  - `configuracoes`: `chave` text pk, `valor` text not null.
- Produces (`src/lib/datas.ts`):
  - `hojeISO(): string` — data de hoje em SP, `YYYY-MM-DD`.
  - `dataReal(s: string): boolean` — formato `YYYY-MM-DD` e data existente.
  - `diaDaSemana(data: string): number` — 1 = segunda … 7 = domingo.
  - `somarDias(data: string, n: number): string`.
  - `segundaDaSemana(data: string): string` — segunda-feira da semana da data (domingo pertence à semana que termina nele).
  - `dataISO(msg: string)` — schema zod `string` que exige `dataReal`, com `msg` como erro.

- [ ] **Step 1: Testes de datas** (`tests/datas.test.ts`)

```ts
test("dia da semana", () => {
  expect(diaDaSemana("2026-12-07")).toBe(1); // segunda
  expect(diaDaSemana("2026-12-13")).toBe(7); // domingo
});
test("somar dias atravessa mês e ano", () => {
  expect(somarDias("2026-12-30", 3)).toBe("2027-01-02");
  expect(somarDias("2026-03-01", -1)).toBe("2026-02-28");
});
test("segunda da semana", () => {
  expect(segundaDaSemana("2026-12-10")).toBe("2026-12-07");
  expect(segundaDaSemana("2026-12-13")).toBe("2026-12-07");
  expect(segundaDaSemana("2026-12-07")).toBe("2026-12-07");
});
test("dataReal", () => {
  expect(dataReal("2026-02-29")).toBe(false);
  expect(dataReal("2028-02-29")).toBe(true);
  expect(dataReal("2026-1-01")).toBe(false);
});
```

- [ ] **Step 2: Rodar e ver falhar** — `cd sistema && npx vitest run tests/datas.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3: Implementar `datas.ts`** usando aritmética em UTC sobre `"${data}T12:00:00Z"` (o dia da semana de uma data pura não depende de fuso); `hojeISO` com `Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })`. Trocar em `clientes.ts` as cópias locais pelo import.
- [ ] **Step 4: Schema + migration** — acrescentar as tabelas com `check()`/`unique()` do Drizzle e rodar `npm run db:generate` (gera `0001_*.sql` e o snapshot; conferir que o SQL tem os CHECKs).
- [ ] **Step 5: Teste de constraints em `tests/db.test.ts`**

```ts
test("constraints do Pilates", async () => {
  const db = await criarDbTeste();
  // usuária professora mínima + turma com capacidade 0 → rejeita
  await expect(db.insert(turmas).values({ nome: "T", professoraId: prof.id, capacidade: 0 })).rejects.toThrow();
  // horário com fim <= início → rejeita; dia 7 → rejeita
  // matrícula com forma "pix" → rejeita
});
```
(`prof` criado com `criarUsuario(db, {... papeis: ["professora"] })`.)

- [ ] **Step 6: Rodar tudo** — `npm test` → todos passam (os 46 antigos + novos).
- [ ] **Step 7: Commit** — `git add sistema/src/db sistema/src/lib/datas.ts sistema/src/lib/clientes.ts sistema/tests/datas.test.ts sistema/tests/db.test.ts && git commit -m "feat(sistema): schema do Pilates e utilitários de data"`

---

### Task 2: Turmas e horários

**Files:**
- Create: `sistema/src/lib/turmas.ts`
- Test: `sistema/tests/turmas.test.ts`

**Interfaces:**
- Consumes: `turmas`, `turmaHorarios`, `matriculas`, `aulas`, `usuarios` (Task 1); `Papel`, `pode` de `permissoes.ts`.
- Produces:
  - `type Turma = typeof turmas.$inferSelect`, `type Horario = typeof turmaHorarios.$inferSelect`
  - `type TurmaDetalhe = Turma & { professoraNome: string; horarios: Horario[]; matriculadas: number }` (`matriculadas` = matrículas ativas hoje; horários ordenados por dia e início)
  - `listarProfessoras(db): Promise<{ id: string; nome: string }[]>` — usuárias ativas com papel `professora`, por nome.
  - `criarTurma(db, dados: unknown): Promise<Turma>` — `dados = { nome, professoraId, capacidade }` (capacidade pode vir string do form).
  - `editarTurma(db, id: string, dados: unknown): Promise<Turma>`
  - `definirTurmaAtiva(db, id: string, ativa: boolean): Promise<void>`
  - `adicionarHorario(db, turmaId: string, dados: unknown): Promise<Horario>` — `dados = { diaSemana, inicio, fim }`.
  - `removerHorario(db, horarioId: string): Promise<void>`
  - `buscarTurma(db, id: string): Promise<TurmaDetalhe | null>`
  - `listarTurmas(db, opts: { professoraId?: string; incluirInativas?: boolean }): Promise<TurmaDetalhe[]>`
  - `buscarHorario(db, horarioId: string): Promise<(Horario & { turma: Turma }) | null>`
  - `podeAcessarTurma(u: { id: string; papeis: Papel[] }, t: { professoraId: string }): boolean` — `pode(u.papeis, "turmas:gerenciar") || t.professoraId === u.id`.
- Mensagens (exatas): `"Informe o nome da turma"`, `"Capacidade inválida"` (inteiro 1–50), `"Professora inválida"` (não existe, inativa ou sem papel professora), `"Turma não encontrada"`, `"Dia da semana inválido"`, `"Horário inválido"` (não `HH:MM` ou fim ≤ início), `"Professora já tem turma nesse horário"`, `"Capacidade menor que o número de alunas matriculadas"`, `"Horário não encontrado"`, `"Horário já tem aulas registradas"`.

- [ ] **Step 1: Testes** (`tests/turmas.test.ts`, `beforeEach` cria db, uma professora e uma fisio sem papel professora)

```ts
test("cria turma com horários seg e qua 07:00–08:00", async () => {
  const t = await criarTurma(db, { nome: "Turma 1", professoraId: prof.id, capacidade: "4" });
  await adicionarHorario(db, t.id, { diaSemana: "1", inicio: "07:00", fim: "08:00" });
  await adicionarHorario(db, t.id, { diaSemana: "3", inicio: "07:00", fim: "08:00" });
  const d = await buscarTurma(db, t.id);
  expect(d!.capacidade).toBe(4);
  expect(d!.horarios.map((h) => h.diaSemana)).toEqual([1, 3]);
  expect(d!.professoraNome).toBe(prof.nome);
});
test("validações", async () => {
  await expect(criarTurma(db, { nome: "", professoraId: prof.id, capacidade: 4 })).rejects.toThrow("Informe o nome da turma");
  await expect(criarTurma(db, { nome: "T", professoraId: prof.id, capacidade: 0 })).rejects.toThrow("Capacidade inválida");
  await expect(criarTurma(db, { nome: "T", professoraId: fisio.id, capacidade: 4 })).rejects.toThrow("Professora inválida");
  const t = await criarTurma(db, { nome: "T", professoraId: prof.id, capacidade: 4 });
  await expect(adicionarHorario(db, t.id, { diaSemana: 7, inicio: "07:00", fim: "08:00" })).rejects.toThrow("Dia da semana inválido");
  await expect(adicionarHorario(db, t.id, { diaSemana: 1, inicio: "08:00", fim: "07:00" })).rejects.toThrow("Horário inválido");
});
test("professora não pode ter duas turmas sobrepostas", async () => {
  const a = await criarTurma(db, { nome: "A", professoraId: prof.id, capacidade: 4 });
  const b = await criarTurma(db, { nome: "B", professoraId: prof.id, capacidade: 4 });
  await adicionarHorario(db, a.id, { diaSemana: 1, inicio: "07:00", fim: "08:00" });
  await expect(adicionarHorario(db, b.id, { diaSemana: 1, inicio: "07:30", fim: "08:30" })).rejects.toThrow("Professora já tem turma nesse horário");
  await adicionarHorario(db, b.id, { diaSemana: 1, inicio: "08:00", fim: "09:00" }); // encostado pode
});
test("trocar professora checa conflito nos horários da turma", async () => { /* B de outra prof no mesmo horário de A; editar B para prof → rejeita */ });
test("turma inativa não conta para conflito", async () => { /* desativa A; horário igual em B passa */ });
test("não reduz capacidade abaixo das matriculadas", async () => { /* 2 matrículas diretas via insert; editar capacidade 1 → rejeita */ });
test("remover horário sem aulas; com aula registrada recusa", async () => { /* insert em aulas → "Horário já tem aulas registradas" */ });
test("podeAcessarTurma", () => {
  expect(podeAcessarTurma({ id: "x", papeis: ["professora"] }, { professoraId: "x" })).toBe(true);
  expect(podeAcessarTurma({ id: "x", papeis: ["professora"] }, { professoraId: "y" })).toBe(false);
  expect(podeAcessarTurma({ id: "x", papeis: ["admin"] }, { professoraId: "y" })).toBe(true);
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/turmas.test.ts`.
- [ ] **Step 3: Implementar `turmas.ts`.** Sobreposição de intervalos `"HH:MM"`: `inicioA < fimB && inicioB < fimA` (comparação de string funciona com zero à esquerda). Só turmas ativas da mesma professora, excluindo a própria turma. Zod com `z.coerce.number().int()` para capacidade e dia.
- [ ] **Step 4: Rodar e ver passar.**
- [ ] **Step 5: Commit** — `feat(sistema): turmas e horários`.

---

### Task 3: Matrículas com trava de capacidade

**Files:**
- Create: `sistema/src/lib/matriculas.ts`
- Test: `sistema/tests/matriculas.test.ts`

**Interfaces:**
- Consumes: Task 1 tabelas; `dataISO`, `hojeISO` de `datas.ts`; `criarTurma`/`adicionarHorario` (testes).
- Produces:
  - `FORMAS = ["mensalidade", "gympass", "totalpass"] as const`; `type FormaPagamento = (typeof FORMAS)[number]`; `ROTULO_FORMA: Record<FormaPagamento, string>` = `{ mensalidade: "Mensalidade", gympass: "Gympass", totalpass: "TotalPass" }`.
  - `type Matricula = typeof matriculas.$inferSelect`
  - `ativaEm(data: string)` — condição SQL Drizzle reaproveitável: `inicio <= data AND (fim IS NULL OR fim >= data)`.
  - `matricular(db, dados: unknown): Promise<Matricula>` — `dados = { clienteId, turmaId, inicio, formaPagamento }`.
  - `encerrarMatricula(db, id: string, fim: string): Promise<void>`
  - `alterarFormaPagamento(db, id: string, forma: unknown): Promise<void>`
  - `matriculasDaTurma(db, turmaId: string, data: string): Promise<{ id: string; clienteId: string; nome: string; formaPagamento: FormaPagamento; inicio: string }[]>` — ativas na data, por nome.
- Regras: dentro de `db.transaction`, `SELECT turma … FOR UPDATE`; conta matrículas da turma com `fim IS NULL OR fim >= novo.inicio`; se `>= capacidade` → "Turma cheia". Mesma cliente com matrícula nessa turma que ainda não terminou antes de `novo.inicio` → "Aluna já matriculada nesta turma".
- Mensagens: `"Cliente não encontrado"`, `"Cliente inativo"`, `"Turma não encontrada"`, `"Turma inativa"`, `"Turma cheia"`, `"Aluna já matriculada nesta turma"`, `"Forma de pagamento inválida"`, `"Data de início inválida"`, `"Data de fim inválida"` (impossível ou antes do início), `"Matrícula não encontrada"`.

- [ ] **Step 1: Testes**

```ts
test("matricula até a capacidade e recusa a próxima", async () => { /* capacidade 2: duas passam, terceira "Turma cheia" */ });
test("concorrência: duas matrículas na última vaga, só uma entra", async () => {
  const r = await Promise.allSettled([matricular(db, { ...m, clienteId: c1.id }), matricular(db, { ...m, clienteId: c2.id })]);
  expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect((r.find((x) => x.status === "rejected") as PromiseRejectedResult).reason.message).toBe("Turma cheia");
});
test("encerrada libera a vaga a partir do dia seguinte ao fim", async () => { /* encerra com fim=2027-01-31; nova com inicio 2027-02-01 entra; inicio 2027-01-15 → "Turma cheia" */ });
test("mesma aluna duas vezes na mesma turma recusa; em outra turma pode", async () => {});
test("cliente inativo, turma inativa, forma inválida, fim antes do início", async () => {});
test("matriculasDaTurma lista só as ativas na data com a forma", async () => {});
```
(Se o PGlite serializar as transações e o teste de concorrência passar mesmo sem `FOR UPDATE`, manter o teste — ele documenta a regra — e garantir o `.for("update")` no código; o revisor confere.)

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar `matriculas.ts`.**
- [ ] **Step 4: Rodar e ver passar.**
- [ ] **Step 5: Commit** — `feat(sistema): matrículas com trava de capacidade`.

---

### Task 4: Aulas, vagas na data, presença e crédito de reposição

**Files:**
- Create: `sistema/src/lib/configuracoes.ts`, `sistema/src/lib/aulas.ts`
- Test: `sistema/tests/aulas.test.ts`

**Interfaces:**
- Consumes: `buscarHorario` (Task 2), `ativaEm`, `FormaPagamento` (Task 3), `diaDaSemana`, `hojeISO`, `somarDias`, `segundaDaSemana`, `dataReal` (Task 1).
- Produces (`configuracoes.ts`):
  - `validadeReposicaoDias(db): Promise<number>` — chave `"reposicao_validade_dias"`, padrão `30`.
  - `definirValidadeReposicao(db, dias: unknown): Promise<void>` — inteiro 1–365, senão `"Validade inválida"`.
- Produces (`aulas.ts`):
  - `STATUS = ["presente", "falta", "falta_justificada"] as const`; `type StatusPresenca`; `ROTULO_STATUS` = `{ presente: "Presente", falta: "Falta", falta_justificada: "Falta justificada" }`.
  - `vagasNaData(db, horarioId: string, data: string): Promise<{ capacidade: number; ocupadas: number; vagas: number }>` — fórmula da Global Constraint; `db` pode ser transação.
  - `type AlunaDaAula = { clienteId: string; nome: string; tipo: "matricula" | "reposicao"; formaPagamento: FormaPagamento | null; status: StatusPresenca | null; reposicaoId: string | null }`
  - `alunasDaAula(db, horarioId: string, data: string): Promise<AlunaDaAula[]>` — matriculadas ativas na data + encaixadas por reposição, por nome.
  - `marcarPresenca(db, p: { horarioId: string; data: string; clienteId: string; status: unknown; registradoPor: string }): Promise<void>`
  - `type CelulaGrade = { horarioId: string; turmaId: string; turmaNome: string; data: string; diaSemana: number; inicio: string; fim: string; capacidade: number; ocupadas: number; cheia: boolean }`
  - `gradeDaSemana(db, segunda: string, opts: { professoraId?: string }): Promise<CelulaGrade[]>` — horários de turmas ativas, data = `somarDias(segunda, diaSemana - 1)`, ordenado por início, dia, nome.
- Regras de `marcarPresenca`:
  - data impossível ou `diaDaSemana(data) !== horario.diaSemana` → `"Data não corresponde ao horário"`.
  - status fora de `STATUS` → `"Status inválido"`.
  - aluna não está em `alunasDaAula` → `"Aluna não está nesta aula"`.
  - `presente`/`falta` com `data > hojeISO()` → `"Não dá para marcar presença em aula futura"` (falta justificada futura pode: é o aviso antecipado).
  - aluna encaixada por reposição só aceita `presente`/`falta` → `"Reposição não gera nova reposição"`.
  - `falta_justificada` em matriculada → cria (se não existe) `reposicoes { clienteId, origemAulaId, validaAte: somarDias(data, validade) }`.
  - Saindo de `falta_justificada` para outro status: crédito não usado é apagado; crédito usado (`aulaId` não nulo) → `"Reposição já usada; desfaça o encaixe antes"`.
  - Upsert da `aulas (horarioId, data)` e da `presencas (aulaId, clienteId)`; tudo numa transação.

- [ ] **Step 1: Testes** (fixture: Turma 1 seg/qua 07–08 cap 4, prof; 3 alunas matriculadas desde `2026-12-01`; datas de segunda `2026-12-07`, quarta `2026-12-09`; usar `vi.setSystemTime(new Date("2026-12-09T15:00:00Z"))` para fixar hoje)

```ts
test("vagas: 3/4 e falta justificada libera a vaga do dia", async () => {
  expect(await vagasNaData(db, seg.id, "2026-12-07")).toEqual({ capacidade: 4, ocupadas: 3, vagas: 1 });
  await marcarPresenca(db, { horarioId: seg.id, data: "2026-12-07", clienteId: a1.id, status: "falta_justificada", registradoPor: prof.id });
  expect((await vagasNaData(db, seg.id, "2026-12-07")).vagas).toBe(2);
});
test("falta justificada cria crédito com validade de 30 dias; corrigir apaga", async () => {
  // validaAte === "2027-01-06"; depois marca "presente" → reposicoes vazia
});
test("validade configurável", async () => { await definirValidadeReposicao(db, 10); /* validaAte 2026-12-17 */ });
test("data errada, futura e aluna de fora", async () => {
  await expect(marcarPresenca(db, { ...p, data: "2026-12-08" })).rejects.toThrow("Data não corresponde ao horário");
  await expect(marcarPresenca(db, { ...p, data: "2026-12-14", status: "presente" })).rejects.toThrow("Não dá para marcar presença em aula futura");
  await marcarPresenca(db, { ...p, data: "2026-12-14", status: "falta_justificada" }); // aviso antecipado ok
  await expect(marcarPresenca(db, { ...p, clienteId: deFora.id })).rejects.toThrow("Aluna não está nesta aula");
});
test("remarcar o mesmo status é idempotente (um registro só)", async () => {});
test("alunasDaAula traz forma de pagamento e status", async () => {});
test("gradeDaSemana: células com ocupação e cheia; filtra por professora; ignora turma inativa", async () => {});
```

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar `configuracoes.ts` e `aulas.ts`.** Escala da clínica é pequena: uma consulta por célula na grade é aceitável.
- [ ] **Step 4: Rodar e ver passar.**
- [ ] **Step 5: Commit** — `feat(sistema): aulas, vagas por data e presença`.

---

### Task 5: Reposições (encaixe)

**Files:**
- Create: `sistema/src/lib/reposicoes.ts`
- Test: `sistema/tests/reposicoes.test.ts`

**Interfaces:**
- Consumes: `vagasNaData`, `alunasDaAula`, `marcarPresenca` (Task 4); `buscarHorario` (Task 2); `hojeISO`, `diaDaSemana` (Task 1).
- Produces:
  - `type Credito = { id: string; clienteId: string; nome: string; turmaOrigem: string; dataFalta: string; validaAte: string }`
  - `creditosEmAberto(db, opts?: { data?: string }): Promise<Credito[]>` — `aulaId IS NULL` e `validaAte >= (data ?? hoje)`, ordenado por `validaAte`.
  - `encaixarReposicao(db, p: { reposicaoId: string; horarioId: string; data: string }): Promise<void>`
  - `desfazerEncaixe(db, reposicaoId: string): Promise<void>`
- Regras de `encaixarReposicao` (transação, `FOR UPDATE` na turma de destino):
  - crédito não existe → `"Crédito não encontrado"`; já usado → `"Crédito já usado"`.
  - `data < hojeISO()` → `"Escolha uma data a partir de hoje"`; `data > validaAte` → `"Crédito vencido nessa data"`.
  - data não bate com o horário → `"Data não corresponde ao horário"`; turma inativa → `"Turma inativa"`.
  - mesma turma da aula de origem → `"Reposição deve ser em outra turma"`.
  - aluna já está na aula → `"Aluna já está nesta aula"`.
  - `vagas <= 0` → `"Sem vaga nesta aula"`.
  - cria `aulas` se não existe e grava `reposicoes.aulaId`.
- `desfazerEncaixe`: com presença já marcada nessa aula para a aluna → `"Reposição já tem presença marcada"`; senão `aulaId = null` (crédito volta a valer).

- [ ] **Step 1: Testes** (fixture da Task 4 + Turma 2 ter/qui 07–08 cap 2 de outra professora com 1 aluna; hoje fixo `2026-12-09`)

```ts
test("encaixa em outra turma com vaga e ocupa a vaga do dia", async () => {
  // a1 falta justificada na seg 2026-12-07 → crédito; encaixa na Turma 2 qui 2026-12-10
  expect((await vagasNaData(db, qui.id, "2026-12-10")).vagas).toBe(0);
  expect((await alunasDaAula(db, qui.id, "2026-12-10")).find((x) => x.clienteId === a1.id)?.tipo).toBe("reposicao");
  expect(await creditosEmAberto(db)).toHaveLength(0);
});
test("recusas", async () => {
  // mesma turma → "Reposição deve ser em outra turma"
  // depois de validaAte → "Crédito vencido nessa data"
  // data passada → "Escolha uma data a partir de hoje"
  // turma lotada → "Sem vaga nesta aula"
  // segundo encaixe do mesmo crédito → "Crédito já usado"
});
test("desfazer encaixe devolve o crédito; com presença marcada recusa", async () => {});
test("corrigir falta justificada com crédito usado é recusado", async () => {
  await expect(marcarPresenca(db, { ...p, status: "presente" })).rejects.toThrow("Reposição já usada; desfaça o encaixe antes");
});
test("créditos vencidos não aparecem em aberto", async () => {});
```

- [ ] **Step 2–4:** falhar, implementar, passar.
- [ ] **Step 5: Commit** — `feat(sistema): reposição de faltas justificadas`.

---

### Task 6: Professora vê só suas alunas

**Files:**
- Modify: `sistema/src/lib/clientes.ts`
- Test: `sistema/tests/clientes.test.ts` (acrescentar)

**Interfaces:**
- Consumes: `turmas`, `matriculas`, `reposicoes`, `aulas`, `turmaHorarios` (Task 1).
- Produces:
  - `buscarClientes(db, opts: { busca?: string; incluirInativos?: boolean; professoraId?: string })` — com `professoraId`, só clientes com matrícula (qualquer data, ativa hoje ou futura: `fim IS NULL OR fim >= hoje`) numa turma dessa professora, ou reposição encaixada numa aula de turma dela com data ≥ hoje.
  - `clienteDaProfessora(db, clienteId: string, professoraId: string): Promise<boolean>` — mesma regra.
- Regra de uso nas páginas (Task 8): quem não tem `clientes:editar` (professora pura) recebe o filtro; admin e fisioterapeuta veem todos.

- [ ] **Step 1: Testes**

```ts
test("professora só encontra alunas das suas turmas", async () => {
  // a1 na turma da prof; a2 na turma de outra; a3 sem turma
  expect((await buscarClientes(db, { professoraId: prof.id })).map((c) => c.id)).toEqual([a1.id]);
  expect(await clienteDaProfessora(db, a2.id, prof.id)).toBe(false);
});
test("matrícula encerrada no passado tira o acesso", async () => {});
test("reposição encaixada na turma dela dá acesso", async () => {});
```

- [ ] **Step 2–4:** falhar, implementar (subconsulta `EXISTS`), passar.
- [ ] **Step 5: Commit** — `feat(sistema): professora vê só as próprias alunas`.

---

### Task 7: Telas de gestão de turmas e matrículas (admin)

**Files:**
- Create: `sistema/src/app/(app)/turmas/actions.ts`, `turmas/lista/page.tsx`, `turmas/nova/page.tsx`, `turmas/[id]/page.tsx`, `turmas/formulario.tsx`
- Modify: `sistema/src/app/(app)/layout.tsx` (link "Pilates" → `/turmas` quando `pode(papeis, "turmas:ver")`)

**Interfaces:**
- Consumes: Task 2 e Task 3 inteiras; `buscarClientes` para escolher aluna.
- Produces (actions, todas `turmas:gerenciar`): `criarTurmaAction(_: Estado, f)`, `editarTurmaAction(id, _, f)`, `turmaAtivaAction(id, ativa)`, `adicionarHorarioAction(turmaId, _, f)`, `removerHorarioAction(horarioId, turmaId)`, `matricularAction(turmaId, _, f)`, `encerrarMatriculaAction(id, turmaId, _, f)`, `formaAction(id, turmaId, _, f)`. `Estado` igual ao de clientes. `CONHECIDAS` = todas as mensagens das Tasks 2 e 3.
- Telas:
  - `/turmas/lista`: turmas (ativas; checkbox "mostrar inativas"), cada linha com nome, professora, horários resumidos ("Seg e Qua 07:00–08:00"), `matriculadas/capacidade`. Botão "Nova turma".
  - `/turmas/nova`: nome, professora (select de `listarProfessoras`), capacidade.
  - `/turmas/[id]`: editar turma; lista de horários com remover + form de adicionar (select Seg–Sáb, `type="time"` início/fim); matrículas ativas hoje com nome (link para a ficha), forma (select que salva) e "Encerrar" (data, padrão hoje); form "Matricular aluna" (busca de cliente: `<input list>` com `<datalist>` dos clientes ativos, valor = id escondido, ou select simples — escolher o que funcionar melhor no celular), forma, início (padrão hoje); ativar/desativar turma.
  - id inválido (não uuid) ou inexistente → `notFound()` (mesmo `UUID` regex de `clientes/[id]`).
- Mobile: listas em cartões empilhados no celular (`flex-col`), botões `min-h-11`, selects e inputs `w-full` no celular.

- [ ] **Step 1: Implementar as actions e as telas.**
- [ ] **Step 2: Verificar** — `npx eslint . && npx tsc --noEmit && AUTH_SECRET=teste npm run build` → sem erros; `npm test` → passa.
- [ ] **Step 3: Commit** — `feat(sistema): telas de turmas e matrículas`.

---

### Task 8: Grade de vagas, aula (presença) e reposições

**Files:**
- Create: `sistema/src/app/(app)/turmas/page.tsx` (grade), `turmas/aula/[horarioId]/[data]/page.tsx`, `turmas/aula/botoes.tsx` (client), `turmas/reposicoes/page.tsx`
- Modify: `sistema/src/app/(app)/turmas/actions.ts` (acrescentar), `sistema/src/app/(app)/clientes/page.tsx`, `sistema/src/app/(app)/clientes/[id]/page.tsx`

**Interfaces:**
- Consumes: Tasks 2–6.
- Produces (actions): `presencaAction(horarioId, data, clienteId, status)` — `turmas:ver` + `podeAcessarTurma`, `registradoPor` = usuária atual, retorna `Estado` (sem redirect; `revalidatePath` não é necessário com cacheComponents se a página lê dados dinâmicos — usar `refresh()`/`revalidatePath` conforme a página continuar mostrando o status novo); `encaixarAction(horarioId, data, _, f)` e `desfazerEncaixeAction(reposicaoId, horarioId, data)` — `turmas:gerenciar`; `validadeAction(_, f)` — `turmas:gerenciar`.
- Telas:
  - **`/turmas` (grade)** — `turmas:ver`. Semana de `?semana=YYYY-MM-DD` (normalizada com `segundaDaSemana`; inválida → semana atual), setas ‹ › e "Hoje". Professora sem `turmas:gerenciar` vê só as dela (`professoraId`).
    - **md+**: tabela linhas = faixas `início–fim`, colunas SEG–SEX (+ SÁB se houver célula), célula = "Turma 1 3/4" com link para a aula; cheia com destaque (fundo escuro/dourado) e rótulo "cheia" (não só cor).
    - **celular**: abas/chips dos dias (hoje selecionado por padrão, via `?dia=`), lista de cartões da faixa do dia: horário, turma, `3/4`, toque abre a aula.
    - Admin vê links "Gerenciar turmas" (`/turmas/lista`) e "Reposições" (`/turmas/reposicoes`).
  - **`/turmas/aula/[horarioId]/[data]`** — `turmas:ver` + `podeAcessarTurma`, senão `forbidden()`; horário inexistente, uuid inválido, data impossível ou dia da semana errado → `notFound()`. Cabeçalho: turma, data por extenso ("quarta, 09/12"), horário, `ocupadas/capacidade`. Lista de alunas (`alunasDaAula`): nome (link para a ficha), forma (Mensalidade/Gympass/TotalPass), selo "Reposição", e três botões grandes Presente / Falta / Justificada com o status atual marcado — **um toque grava**. Erro aparece na linha da aluna. Aula futura: só "Justificada" habilitado (aviso antecipado). Admin, se `vagas > 0`: form "Encaixar reposição" com select dos `creditosEmAberto({ data })` que não são desta turma; e "Desfazer" nas alunas de reposição.
  - **`/turmas/reposicoes`** — `turmas:gerenciar`. Créditos em aberto (aluna, turma de origem, data da falta, válido até) e form da validade em dias (atual de `validadeReposicaoDias`).
  - **Clientes**: `clientes/page.tsx` passa `professoraId: eu.id` a `buscarClientes` quando `!pode(eu.papeis, "clientes:editar")`; `clientes/[id]/page.tsx` faz `notFound()` nesse caso se `!clienteDaProfessora`.
- Mobile: alvos `min-h-11`; os três botões de presença cabem lado a lado em 375 px (rótulos curtos: "Presente", "Falta", "Justif."); nada de tabela na aula.

- [ ] **Step 1: Implementar as telas e actions.**
- [ ] **Step 2: Verificar** — `npx eslint . && npx tsc --noEmit && AUTH_SECRET=teste npm run build` e `npm test`.
- [ ] **Step 3: Conferir no navegador em 375 px** (dev local com Postgres de teste, se disponível; senão registrar no PR que não foi visto no navegador).
- [ ] **Step 4: Commit** — `feat(sistema): grade de vagas, presença e reposições`.

---

### Task 9: Foto do cliente (reconhecimento no check-in)

Pedido do usuário (2026-12-08): "no cadastro do cliente, temos que colocar a foto do cliente, para reconhecimento fácil depois no checkin".

**Decisão:** foto guardada no próprio Postgres da VPS (coluna `bytea`), reduzida no navegador antes do envio. Sem serviço de terceiros: dado pessoal fica no mesmo banco, coberto pelo mesmo backup e pelo mesmo controle de acesso. Foto é uso interno de identificação — nunca publicada (COFFITO), nunca em URL pública.

**Files:**
- Modify: `sistema/src/db/schema.ts` (+ migration gerada `0002_*.sql`), `sistema/src/lib/clientes.ts`, `sistema/src/app/(app)/clientes/formulario.tsx`, `clientes/actions.ts`, `clientes/[id]/page.tsx`, `clientes/page.tsx`, `turmas/aula/[horarioId]/[data]/page.tsx`
- Create: `sistema/src/app/api/clientes/[id]/foto/route.ts`, `sistema/src/app/(app)/clientes/campo-foto.tsx` (client), `sistema/src/app/(app)/clientes/avatar.tsx`
- Test: `sistema/tests/clientes.test.ts` (acrescentar)

**Interfaces:**
- Consumes: `clienteDaProfessora`, `buscarClientes` (Task 6); `podeAcessarTurma` (Task 2); padrão de actions de clientes.
- Produces:
  - Colunas em `clientes`: `foto` bytea null, `fotoEm` (`foto_em`) timestamptz null. Drizzle: `customType` bytea → `Uint8Array`/`Buffer`.
  - `FOTO_MAX_BYTES = 200 * 1024`.
  - `definirFoto(db, clienteId: string, bytes: Uint8Array): Promise<void>` — aceita só JPEG (começa com `FF D8 FF`) ou PNG (`89 50 4E 47`), senão `"Foto inválida"`; acima de `FOTO_MAX_BYTES` → `"Foto muito grande"`; cliente inexistente → `"Cliente não encontrado"`; grava `fotoEm = now()`.
  - `removerFoto(db, clienteId: string): Promise<void>`
  - `fotoDoCliente(db, clienteId: string): Promise<{ bytes: Uint8Array; tipo: "image/jpeg" | "image/png"; em: Date } | null>`
  - `buscarCliente`/`buscarClientes` **não** devolvem os bytes (selecionar colunas sem `foto`); devolvem `temFoto: boolean` e `fotoEm`.
  - Rota `GET /api/clientes/[id]/foto`: sessão obrigatória (401 sem login); `clientes:ver`; professora sem `clientes:editar` só se `clienteDaProfessora` (senão 404); sem foto → 404; resposta com `Content-Type` certo, `Cache-Control: private, max-age=86400`, `X-Content-Type-Options: nosniff`. A URL usada nas telas leva `?v=<fotoEm epoch>` para trocar o cache quando a foto muda.
  - `Avatar({ clienteId, nome, temFoto, fotoEm, tamanho })`: foto redonda; sem foto, iniciais do nome sobre fundo dourado claro.
- Formulário: campo "Foto" com `<input type="file" accept="image/*" capture="user">` (abre a câmera frontal no celular) e também galeria; o componente cliente reduz para no máximo 480 px no lado maior, JPEG qualidade 0,8 via `<canvas>`, mostra prévia e envia no mesmo `FormData` do formulário (campo `foto`). Botão "Remover foto". Erro de foto reaparece como os demais (`CONHECIDAS` ganha "Foto inválida" e "Foto muito grande").
- Onde aparece: ficha do cliente (grande), lista de clientes (pequena), **lista de alunas da aula** (48 px, ao lado do nome — é o check-in).
- LGPD: texto ao lado do campo: "Usada só para identificação na recepção." Sem mudança de `TERMO_VERSAO` nesta task.

- [ ] **Step 1: Testes**

```ts
test("foto: grava JPEG, recusa outro formato e tamanho acima do limite", async () => {
  const c = await criarCliente(db, base);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  await definirFoto(db, c.id, jpeg);
  expect((await fotoDoCliente(db, c.id))!.tipo).toBe("image/jpeg");
  expect((await buscarCliente(db, c.id))!.temFoto).toBe(true);
  await expect(definirFoto(db, c.id, new Uint8Array([0x47, 0x49, 0x46]))).rejects.toThrow("Foto inválida");
  const grande = new Uint8Array(FOTO_MAX_BYTES + 1); grande.set([0xff, 0xd8, 0xff]);
  await expect(definirFoto(db, c.id, grande)).rejects.toThrow("Foto muito grande");
});
test("buscarClientes não carrega os bytes da foto", async () => {
  // resultado não tem a chave "foto"; tem temFoto
});
test("removerFoto", async () => {});
```

- [ ] **Step 2–4:** falhar, implementar, passar.
- [ ] **Step 5: Verificar** — `npx eslint . && npx tsc --noEmit && AUTH_SECRET=teste npm run build` e `npm test`.
- [ ] **Step 6: Commit** — `feat(sistema): foto do cliente para reconhecimento no check-in`.

---

### Task 10: Feriados e dias sem aula

Spec 7.4 ("Feriados e dias sem aula").

**Files:**
- Modify: `sistema/src/db/schema.ts` (+ migration), `sistema/src/lib/aulas.ts`, `sistema/src/lib/reposicoes.ts`, `turmas/page.tsx`, `turmas/aula/[horarioId]/[data]/page.tsx`, `turmas/actions.ts`
- Create: `sistema/src/lib/feriados.ts`, `sistema/src/app/(app)/turmas/feriados/page.tsx`
- Test: `sistema/tests/feriados.test.ts`, acréscimos em `tests/aulas.test.ts` e `tests/reposicoes.test.ts`

**Interfaces:**
- Produces:
  - Tabela `dias_sem_aula`: `id`, `data` date not null, `turmaId` → `turmas.id` null (null = clínica toda), `motivo` text not null, `UNIQUE (data, turma_id)` (com `NULLS NOT DISTINCT`).
  - `feriadosNacionais(ano: number): { data: string; motivo: string }[]` — fixos (01-01 Confraternização, 04-21 Tiradentes, 05-01 Trabalho, 09-07 Independência, 10-12 Aparecida, 11-02 Finados, 11-15 Proclamação, 11-20 Consciência Negra, 12-25 Natal) + móveis pela Páscoa (Carnaval seg e ter = Páscoa −48/−47, Sexta-feira Santa −2, Corpus Christi +60).
  - `adicionarDiaSemAula(db, dados: unknown): Promise<void>` (`{ data, turmaId?, motivo }`; mensagens `"Data inválida"`, `"Informe o motivo"`, `"Dia já bloqueado"`), `removerDiaSemAula(db, id)`, `carregarFeriadosNacionais(db, ano: number): Promise<number>` (insere os que faltam, devolve quantos), `listarDiasSemAula(db, de: string, ate: string)`.
  - `semAula(db, turmaId: string, data: string): Promise<string | null>` — motivo se bloqueado (clínica toda ou a turma), senão null.
- Efeitos: `CelulaGrade` ganha `semAula: string | null` (célula mostra "sem aula — motivo", sem link); `marcarPresenca` e `encaixarReposicao` recusam com `"Não há aula nesta data"`; página da aula mostra o aviso e esconde os botões. Tela `/turmas/feriados` (`turmas:gerenciar`): lista do ano, adicionar (data, turma opcional, motivo), remover, botão "Carregar feriados nacionais de <ano>".

- [ ] **Step 1: Testes** — `feriadosNacionais(2027)` contém `{ data: "2027-03-26", motivo: "Sexta-feira Santa" }`, `"2027-02-08"` e `"2027-02-09"` (Carnaval), `"2027-05-27"` (Corpus Christi); `carregarFeriadosNacionais` duas vezes insere só na primeira; dia bloqueado só para a Turma 1 não afeta a Turma 2; presença e encaixe em dia bloqueado recusam com a mensagem.
- [ ] **Step 2–4:** falhar, implementar, passar.
- [ ] **Step 5: Verificar** lint, tipos, build, `npm test`.
- [ ] **Step 6: Commit** — `feat(sistema): feriados e dias sem aula`.

---

### Task 11: Lista de espera por turma

Spec 7.4 ("Lista de espera por turma").

**Files:**
- Modify: `sistema/src/db/schema.ts` (+ migration), `sistema/src/lib/matriculas.ts`, `turmas/[id]/page.tsx`, `turmas/actions.ts`
- Create: `sistema/src/lib/espera.ts`
- Test: `sistema/tests/espera.test.ts`

**Interfaces:**
- Produces:
  - Tabela `lista_espera`: `id`, `clienteId` → `clientes.id`, `turmaId` → `turmas.id`, `criadoEm`, `saiuEm` timestamptz null, `motivoSaida` text null (`"matriculada"` | `"desistiu"`); índice único parcial `(cliente_id, turma_id) WHERE saiu_em IS NULL`.
  - `entrarNaEspera(db, clienteId, turmaId): Promise<void>` — `"Aluna já está na lista de espera"`, `"Aluna já matriculada nesta turma"`, `"Turma não encontrada"`.
  - `sairDaEspera(db, id: string, motivo: "matriculada" | "desistiu"): Promise<void>`
  - `filaDaTurma(db, turmaId): Promise<{ id: string; clienteId: string; nome: string; desde: Date; posicao: number }[]>` — por `criadoEm`.
  - `matricular` (Task 3): ao matricular cliente que está na fila dessa turma, marca `saiuEm`/`"matriculada"` na mesma transação.
- Tela `/turmas/[id]`: seção "Lista de espera" (posição, nome, desde, "Matricular" e "Remover"); form para incluir cliente; com vaga livre e fila não vazia, aviso destacado "Vaga aberta — 1ª da fila: <nome>". Admin apenas.

- [ ] **Step 1: Testes** — ordem por chegada; duplicada recusada; matricular tira da fila; desistência tira da fila e libera reentrada.
- [ ] **Step 2–4:** falhar, implementar, passar.
- [ ] **Step 5: Verificar** lint, tipos, build, `npm test`.
- [ ] **Step 6: Commit** — `feat(sistema): lista de espera por turma`.

---

### Task 12: Cartão de horários da aluna

Spec 7.4 ("Cartão de horários da aluna").

**Files:**
- Modify: `sistema/src/lib/matriculas.ts`, `clientes/[id]/page.tsx` (link "Cartão de horários")
- Create: `sistema/src/app/(app)/clientes/[id]/horarios/page.tsx`
- Test: `sistema/tests/matriculas.test.ts` (acrescentar)

**Interfaces:**
- Produces: `horariosDaAluna(db, clienteId: string, data: string): Promise<{ turmaNome: string; professoraNome: string; diaSemana: number; inicio: string; fim: string; formaPagamento: FormaPagamento }[]>` — matrículas ativas na data, ordenado por dia e início.
- Tela: permissão igual à ficha do cliente (inclui regra da professora, Task 6). Cartão com logo e nome da clínica, nome da aluna, linhas "Segunda · 07:00–08:00 · Turma 1 · Prof. Rute", forma, data de emissão; botão "Imprimir / salvar PDF" (`window.print()`); `@media print` esconde menu e botões. Cabe numa tela de celular sem rolagem horizontal.

- [ ] **Step 1: Teste** — aluna em Turma 1 (seg/qua) e Turma 4 (sex) recebe 3 linhas na ordem seg, qua, sex; matrícula encerrada não aparece.
- [ ] **Step 2–4:** falhar, implementar, passar.
- [ ] **Step 5: Verificar** lint, tipos, build, `npm test`.
- [ ] **Step 6: Commit** — `feat(sistema): cartão de horários da aluna`.

---

## Fora desta etapa (registrado)

- Conflito professora × atendimento de fisio: a agenda de fisio (etapa 3) checa contra `turma_horarios`.
- `shortcut`: matrícula nova não confere reposições já encaixadas em datas futuras; a aula pode mostrar 5/4 nesse caso raro. Corrigir se acontecer na prática.
- Forma de pagamento migra para o plano do cliente na etapa Financeiro (spec 7.7); a coluna da matrícula fica como está até lá.
