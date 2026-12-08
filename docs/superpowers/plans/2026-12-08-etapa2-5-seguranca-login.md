# Etapa 2.5 — Segurança do login: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Limitar as tentativas de login por e-mail e por IP, com o registro no banco, e juntar numa função testada a regra de quem pode ver a ficha e a foto do cliente.

**Architecture:** A tabela `tentativas_login` guarda cada falha com uma chave (`email:<e-mail normalizado>` ou `ip:<ip>`) e o horário. `autenticarComLimite` (`src/lib/tentativas-login.ts`) conta as falhas dos últimos 15 minutos antes de conferir a senha. O `authorize` do Auth.js só chama essa função, então o limite vale para a server action da tela de login e para um POST direto em `/api/auth/callback/credentials`. A regra de acesso vira `podeVerCliente` em `src/lib/clientes.ts`, usada pela ficha, pelo cartão de horários e pela rota da foto.

**Tech Stack:** Next.js 16.5.1 (App Router), Auth.js v5 (`next-auth` 5.0.0-beta.32, provider Credentials), Drizzle ORM 0.45 + pg, Vitest + PGlite, bcryptjs.

**Spec:** `docs/superpowers/plans/2026-12-08-roteiro-etapas-restantes.md` (seção "2.5 Segurança do login"); desenho geral em `docs/superpowers/specs/2026-12-07-sistema-interno-design.md`.

## Global Constraints

- Código em `sistema/`; todos os comandos rodam de `sistema/`.
- Migration só aditiva, gerada com `npm run db:generate` (não escrever SQL à mão). Não rodar `npm run db:migrate`: o controlador aplica no fim da etapa. Nunca ler `.env`.
- Limites: 5 falhas por e-mail e 20 falhas por IP numa janela de 15 minutos.
- Textos exatos: "E-mail ou senha incorretos." (já existe) e "Muitas tentativas. Tente de novo em 15 minutos."
- A resposta não revela se o e-mail existe: e-mail sem cadastro conta falhas e é bloqueado igual a um cadastrado.
- Celular primeiro: a tela de login continua sem rolagem lateral em 375 px.
- Testes com `criarDbTeste()` (`tests/helpers/db.ts`, PGlite com as migrations reais). O tempo entra como parâmetro `agora`; não usar fake timers.
- O Bash falha com caracteres não-ASCII no texto do comando: mensagem de commit com acento vai para um arquivo e `git commit -F arquivo`, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. `git add` só de caminhos explícitos, nunca `-A` ou `.`.

## Review Focus

1. E-mail sem cadastro: depois de 5 falhas responde `"bloqueado"` igual a um e-mail cadastrado. Teste na Tarefa 1.
2. Senha certa durante o bloqueio é recusada; passados 15 minutos da última falha registrada, entra. Teste na Tarefa 1.
3. Tentativas feitas durante o bloqueio não são registradas, então não prolongam o bloqueio. Teste na Tarefa 1.
4. Cabeçalho de IP ausente, com vários IPs ou com espaços: vale o primeiro IP, sem espaços; sem cabeçalho, `desconhecido`. Teste na Tarefa 1.
5. O limite fica no `authorize`, não só na server action, para cobrir o POST direto em `/api/auth/callback/credentials`. Conferir na leitura: o `authorize` só chama `autenticarComLimite`.

---

### Tarefa 1: Limite de tentativas de login

**Files:**
- Modify: `src/db/schema.ts` (tabela `tentativasLogin`)
- Create: `src/db/migrations/0005_*.sql` e `src/db/migrations/meta/*` (gerados por `npm run db:generate`)
- Create: `src/lib/tentativas-login.ts`
- Modify: `src/auth.ts` (`authorize` e classe `LoginBloqueado`)
- Modify: `src/app/login/page.tsx` (mensagem `erro=3`)
- Modify: `README.md` (troca a seção "Pendência conhecida")
- Test: `tests/tentativas-login.test.ts`

**Interfaces:**
- Consumes: `autenticar(db, email, senha): Promise<UsuarioPublico | null>` e `normalizarEmail(email: string): string` de `src/lib/usuarios.ts` (o `autenticar` já roda bcrypt com hash falso quando o e-mail não existe).
- Produces:
  - `tentativasLogin` em `src/db/schema.ts`: `id: uuid("id").primaryKey().defaultRandom()`, `chave: text("chave").notNull()`, `criadaEm: timestamp("criada_em", { withTimezone: true }).notNull().defaultNow()`; índice `tentativas_login_chave_idx` em `(chave, criada_em)`.
  - Em `src/lib/tentativas-login.ts`:
    - `LIMITE_POR_EMAIL = 5`, `LIMITE_POR_IP = 20`, `JANELA_MINUTOS = 15`
    - `ipDaRequisicao(headers: Headers): string`
    - `autenticarComLimite(db: Db, email: string, senha: string, ip: string, agora: Date = new Date()): Promise<UsuarioPublico | "bloqueado" | null>`

- [ ] **Step 1: Tabela e migration**

Acrescente `tentativasLogin` ao `src/db/schema.ts` (importe `index` de `drizzle-orm/pg-core`) e rode `npm run db:generate`.
Esperado: um arquivo novo `src/db/migrations/0005_*.sql` com `CREATE TABLE "tentativas_login"` e `CREATE INDEX "tentativas_login_chave_idx"`, e nada mais.

- [ ] **Step 2: Escrever os testes que falham**

`tests/tentativas-login.test.ts`: `beforeAll` cria o banco com `criarDbTeste()` e a usuária ativa `rute@clinica.com` / `segredo123` (mesmo jeito de `tests/autenticar.test.ts`); `beforeEach(() => db.delete(tentativasLogin))`. Tempo: `const t0 = new Date("2026-12-08T12:00:00Z")` e `const min = (n: number) => new Date(t0.getTime() + n * 60_000)`.

```ts
test("5 senhas erradas bloqueiam o e-mail, mesmo com a senha certa", async () => {
  for (let i = 0; i < 5; i++) expect(await autenticarComLimite(db, "rute@clinica.com", "errada", "10.0.0.1", t0)).toBeNull();
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.1", min(1))).toBe("bloqueado");
});

test("e-mail sem cadastro é bloqueado do mesmo jeito", async () => {
  for (let i = 0; i < 5; i++) expect(await autenticarComLimite(db, "nao@existe.com", "x", "10.0.0.2", t0)).toBeNull();
  expect(await autenticarComLimite(db, "nao@existe.com", "x", "10.0.0.2", min(1))).toBe("bloqueado");
});

test("o bloqueio acaba 15 minutos depois da última falha", async () => {
  for (let i = 0; i < 5; i++) await autenticarComLimite(db, "rute@clinica.com", "errada", "10.0.0.3", t0);
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.3", min(14))).toBe("bloqueado");
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.3", min(16))).toMatchObject({ email: "rute@clinica.com" });
});

test("tentativas durante o bloqueio não prolongam o bloqueio", async () => {
  for (let i = 0; i < 5; i++) await autenticarComLimite(db, "rute@clinica.com", "errada", "10.0.0.4", t0);
  for (let i = 0; i < 5; i++) expect(await autenticarComLimite(db, "rute@clinica.com", "errada", "10.0.0.4", min(10))).toBe("bloqueado");
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.4", min(16))).toMatchObject({ email: "rute@clinica.com" });
});

test("login certo zera as falhas do e-mail", async () => {
  for (let i = 0; i < 4; i++) await autenticarComLimite(db, "rute@clinica.com", "errada", "10.0.0.5", t0);
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.5", t0)).toMatchObject({ email: "rute@clinica.com" });
  for (let i = 0; i < 4; i++) await autenticarComLimite(db, "rute@clinica.com", "errada", "10.0.0.5", min(1));
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.5", min(1))).toMatchObject({ email: "rute@clinica.com" });
});

test("e-mail com maiúsculas e espaços conta no mesmo contador", async () => {
  for (let i = 0; i < 5; i++) await autenticarComLimite(db, i % 2 ? " Rute@Clinica.com " : "rute@clinica.com", "errada", "10.0.0.6", t0);
  expect(await autenticarComLimite(db, "RUTE@clinica.com", "segredo123", "10.0.0.6", min(1))).toBe("bloqueado");
});

test("20 falhas do mesmo IP bloqueiam qualquer e-mail desse IP", async () => {
  for (let i = 0; i < 20; i++) await autenticarComLimite(db, `outro${i}@x.com`, "x", "10.0.0.7", t0);
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.7", min(1))).toBe("bloqueado");
  expect(await autenticarComLimite(db, "rute@clinica.com", "segredo123", "10.0.0.8", min(1))).toMatchObject({ email: "rute@clinica.com" });
});

test("falhas com mais de 15 minutos são apagadas", async () => {
  await autenticarComLimite(db, "a@x.com", "x", "10.0.0.9", t0);
  await autenticarComLimite(db, "b@x.com", "x", "10.0.0.9", min(16));
  expect(await db.select().from(tentativasLogin)).toHaveLength(2); // só as duas chaves da falha nova
});

test("ipDaRequisicao usa o primeiro IP do x-forwarded-for", () => {
  expect(ipDaRequisicao(new Headers({ "x-forwarded-for": " 203.0.113.5 , 10.0.0.1" }))).toBe("203.0.113.5");
  expect(ipDaRequisicao(new Headers())).toBe("desconhecido");
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npx vitest run tests/tentativas-login.test.ts`
Esperado: FAIL (o módulo `@/lib/tentativas-login` não existe).

- [ ] **Step 4: Implementar `src/lib/tentativas-login.ts`**

Chaves: `"email:" + normalizarEmail(email)` e `"ip:" + ip`. Uma falha "conta" se `criada_em > agora − 15 min`. Ordem dentro de `autenticarComLimite`:
1. Conta as falhas das duas chaves na janela. Com 5 ou mais do e-mail, ou 20 ou mais do IP, devolve `"bloqueado"` sem chamar `autenticar` e sem registrar nada.
2. Chama `autenticar(db, email, senha)`.
3. Falhou: apaga as linhas com `criada_em < agora − 15 min`, grava as duas chaves com `criadaEm: agora` e devolve `null`.
4. Deu certo: apaga as linhas da chave do e-mail (as do IP ficam) e devolve a usuária.

Comentário no código: `// shortcut: contar e gravar não é atômico; rajadas em paralelo passam um pouco do limite. Trocar por advisory lock se virar problema.`
`ipDaRequisicao`: primeiro item de `x-forwarded-for`, sem espaços; vazio ou ausente vira `"desconhecido"`. Na Vercel esse cabeçalho é preenchido pela própria plataforma com o IP real do cliente.

- [ ] **Step 5: Rodar e ver passar**

Run: `npx vitest run tests/tentativas-login.test.ts tests/autenticar.test.ts`
Esperado: PASS.

- [ ] **Step 6: Ligar no `authorize` (`src/auth.ts`)**

```ts
import NextAuth, { CredentialsSignin } from "next-auth";
import { autenticarComLimite, ipDaRequisicao } from "@/lib/tentativas-login";

class LoginBloqueado extends CredentialsSignin {
  code = "bloqueado";
}

// dentro de Credentials({...}):
async authorize(c, req) {
  if (typeof c?.email !== "string" || typeof c?.senha !== "string") return null;
  const r = await autenticarComLimite(db, c.email, c.senha, ipDaRequisicao(req.headers));
  if (r === "bloqueado") throw new LoginBloqueado();
  return r ? { id: r.id } : null;
},
```

No caminho da server action (`signIn` com `raw`), o `@auth/core` repassa esse erro como está (conferido em `node_modules/@auth/core/index.js`): chega ao `catch` de `entrar` com `type === "CredentialsSignin"` e `code === "bloqueado"`. O `signIn` também repassa os cabeçalhos da requisição original, então `req.headers` tem o `x-forwarded-for`.

- [ ] **Step 7: Mensagem na tela de login (`src/app/login/page.tsx`)**

No `catch` de `entrar`, antes do redirect de `CredentialsSignin`: `if (e instanceof CredentialsSignin && e.code === "bloqueado") redirect("/login?erro=3");` (importe `CredentialsSignin` de `next-auth`). Em `Formulario`: `erro === "3"` mostra "Muitas tentativas. Tente de novo em 15 minutos."; `erro === "1"` e a mensagem genérica continuam como estão.

- [ ] **Step 8: README**

Troque a seção "## Pendência conhecida" por "## Limite de login": 5 falhas por e-mail ou 20 por IP em 15 minutos bloqueiam novas tentativas até a janela passar (tabela `tentativas_login`); o IP vem do `x-forwarded-for`, preenchido pela Vercel.

- [ ] **Step 9: Verificação completa**

Run: `npm test && npm run lint && AUTH_SECRET=teste npm run build && npx tsc --noEmit`
Esperado: tudo passa (o `tsc` depois do build, que gera os tipos de rota).

- [ ] **Step 10: Commit**

```bash
git add src/db/schema.ts src/db/migrations src/lib/tentativas-login.ts src/auth.ts src/app/login/page.tsx README.md tests/tentativas-login.test.ts
git commit -F <arquivo com: "feat(sistema): limite de tentativas de login" + corpo + Co-Authored-By>
```

### Tarefa 2: Regra única de acesso à ficha e à foto (`podeVerCliente`)

**Files:**
- Modify: `src/lib/clientes.ts` (nova `podeVerCliente`)
- Modify: `src/app/(app)/clientes/[id]/page.tsx:28`, `src/app/(app)/clientes/[id]/horarios/page.tsx:20`, `src/app/api/clientes/[id]/foto/route.ts:16`
- Test: `tests/clientes.test.ts`

**Interfaces:**
- Consumes: `clienteDaProfessora(db, clienteId, professoraId): Promise<boolean>` (já em `src/lib/clientes.ts`), `pode(papeis, acao)` e o tipo `Papel` de `src/lib/permissoes.ts`.
- Produces: `podeVerCliente(db: Db, usuario: { id: string; papeis: Papel[] }, clienteId: string): Promise<boolean>`: `false` sem `clientes:ver`; `true` com `clientes:editar`; senão, `clienteDaProfessora(db, clienteId, usuario.id)`.

- [ ] **Step 1: Escrever o teste que falha**

Dentro do `describe("professora vê só suas alunas")` de `tests/clientes.test.ts`, usando `cenario()` e `mat()` dali:

```ts
test("podeVerCliente: admin e fisio veem qualquer cliente; professora só as dela; sem papel, nenhuma", async () => {
  const { prof, t1, t2, a1, a2 } = await cenario();
  await mat(a1.id, t1.id);
  await mat(a2.id, t2.id);
  expect(await podeVerCliente(db, { id: prof.id, papeis: ["admin"] }, a2.id)).toBe(true);
  expect(await podeVerCliente(db, { id: prof.id, papeis: ["fisioterapeuta"] }, a2.id)).toBe(true);
  expect(await podeVerCliente(db, { id: prof.id, papeis: ["professora"] }, a1.id)).toBe(true);
  expect(await podeVerCliente(db, { id: prof.id, papeis: ["professora"] }, a2.id)).toBe(false);
  expect(await podeVerCliente(db, { id: prof.id, papeis: [] }, a1.id)).toBe(false);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/clientes.test.ts`
Esperado: FAIL (`podeVerCliente` não existe).

- [ ] **Step 3: Implementar `podeVerCliente` em `src/lib/clientes.ts`**

- [ ] **Step 4: Usar nos três lugares**

- Ficha e cartão de horários: `if (!(await podeVerCliente(db, eu, id))) notFound();` no lugar da checagem atual; tire os imports que sobrarem sem uso.
- Rota da foto: mantém 401 sem sessão e 403 sem `clientes:ver`; a checagem da professora vira `if (!(await podeVerCliente(db, eu, id))) return new Response(null, { status: 404 });`.

- [ ] **Step 5: Verificação completa**

Run: `npm test && npm run lint && AUTH_SECRET=teste npm run build && npx tsc --noEmit`
Esperado: tudo passa.

- [ ] **Step 6: Commit**

```bash
git add src/lib/clientes.ts "src/app/(app)/clientes/[id]/page.tsx" "src/app/(app)/clientes/[id]/horarios/page.tsx" "src/app/api/clientes/[id]/foto/route.ts" tests/clientes.test.ts
git commit -F <arquivo com: "refactor(sistema): regra única de acesso à ficha e à foto" + Co-Authored-By>
```
