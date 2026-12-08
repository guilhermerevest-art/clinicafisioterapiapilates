# Etapa 1 — Base, login, usuários e clientes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar a aplicação `sistema/` com banco, login por e-mail/senha, usuários com papéis e cadastro de clientes — base onde as etapas 2–7 (Pilates, fisio, prontuário, financeiro, WhatsApp, painel) serão construídas.

**Architecture:** Next.js (App Router) em `sistema/`, deploy na Vercel (região `gru1`), PostgreSQL na VPS via Drizzle. Regras de negócio ficam em funções de serviço puras que recebem o `db` como primeiro parâmetro (`criarCliente(db, dados)`), testadas com Vitest contra PGlite (Postgres em memória). Páginas usam Server Actions que chamam esses serviços após checar permissão.

**Tech Stack:** Next.js (última estável, App Router, TypeScript), Tailwind CSS, Drizzle ORM + `pg` (produção) / `@electric-sql/pglite` (testes), Auth.js (`next-auth` v5, provider Credentials, sessão JWT), `bcryptjs`, `zod`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-sistema-interno-design.md` (seções 5, 7.1, 7.2, 7.3, 8 item 1)

## Global Constraints

- Todo código do sistema fica em `sistema/`. Não alterar nada do site na raiz (`index.html`, `public/`, `package.json` da raiz).
- Interface em português (BR). Moeda BRL. Fuso `America/Sao_Paulo`.
- Cores: off-white `#F7F4EE` (fundo), preto `#161616` (texto), dourado `#B8955A` (destaque), hover `#C9AA74`, escuro `#1F1F1F`. Texto em Inter; nome da marca em Cormorant Garamond. Logo: copiar `public/logo-rtb-marca.svg` para `sistema/public/`.
- Conexão com o banco: `DATABASE_URL` com `sslmode=require` em produção. Nunca logar a URL.
- Papéis: `admin`, `fisioterapeuta`, `professora`. Um usuário pode ter vários.
- Profissional guarda nome e CREFITO (CREFITO opcional para quem só é admin).
- Clientes nunca são apagados: só `ativo = false`.
- Cadastro de cliente exige consentimento LGPD: grava data (`consentimento_em`) e versão do termo (`consentimento_versao`, constante `TERMO_VERSAO = "2026-12"`).
- Senhas: hash `bcryptjs` custo 12. Nunca retornar `senha_hash` para a UI.
- Vercel: projeto com Root Directory `sistema`, região `gru1`.

## Review Focus

1. **E-mail com maiúsculas/espaços** (`" Rute@Clinica.com "`) — login e cadastro devem normalizar (trim + minúsculas); senão a dona não consegue entrar. → teste na Task 3.
2. **Usuário desativado com sessão aberta** — deve perder acesso na próxima requisição, não só no próximo login. → teste na Task 3 (`usuarioDaSessao` retorna `null` se inativo).
3. **Admin tirando o próprio acesso** — desativar a si mesma ou remover o último `admin` trava a clínica fora do sistema. → teste na Task 4.
4. **Telefone digitado de vários jeitos** (`(34) 98423-5356`, `34984235356`, `+55 34 98423-5356`) — deve virar `5534984235356` (formato do WhatsApp/Evolution). → teste na Task 5.
5. **Busca sem acento** — buscar `conceicao` deve achar `Conceição`; buscar `ana` acha `Ana Paula` e `Mariana`. → teste na Task 5.

---

## File Structure

```
sistema/
  package.json, tsconfig.json, next.config.ts, vitest.config.ts, drizzle.config.ts
  .env.example                      # DATABASE_URL, AUTH_SECRET, SEED_ADMIN_*
  README.md                         # rodar local, deploy Vercel, checklist da VPS
  public/logo-rtb-marca.svg
  src/
    app/
      layout.tsx                    # fontes, tema
      globals.css                   # Tailwind + cores
      login/page.tsx                # formulário de login
      (app)/layout.tsx              # shell com menu; exige sessão
      (app)/page.tsx                # início (placeholder do painel — etapa 7)
      (app)/usuarios/...            # lista, novo, editar (admin)
      (app)/clientes/...            # lista com busca, novo, editar
      api/auth/[...nextauth]/route.ts
    auth.ts                         # config Auth.js
    middleware.ts                   # redireciona sem sessão para /login
    db/
      schema.ts                     # tabelas
      index.ts                      # db de produção (pg Pool)
      migrations/                   # geradas pelo drizzle-kit
    lib/
      permissoes.ts                 # Papel, Acao, pode()
      senha.ts                      # hashSenha, verificarSenha
      texto.ts                      # normalizarEmail, normalizarTelefone, semAcento
      usuarios.ts                   # serviço de usuários + autenticar
      clientes.ts                   # serviço de clientes
    scripts/seed-admin.ts           # cria a primeira admin a partir do .env
  tests/
    helpers/db.ts                   # criarDbTeste(): PGlite + migrations
    *.test.ts
```

---

### Task 1: Projeto `sistema/` com tema e testes rodando

**Files:**
- Create: `sistema/` (via create-next-app), `sistema/vitest.config.ts`, `sistema/.env.example`, `sistema/public/logo-rtb-marca.svg`
- Modify: `sistema/src/app/layout.tsx`, `sistema/src/app/globals.css`, `.gitignore` (raiz: adicionar `sistema/.env*`, exceto `.env.example`)
- Test: `sistema/tests/smoke.test.ts`

**Interfaces:**
- Produces: `npm test` (Vitest) e `npm run dev` funcionando em `sistema/`; classes de tema Tailwind `bg-fundo`, `text-tinta`, `text-dourado`, `bg-dourado`, `hover:bg-dourado-claro`, `bg-escuro`, `font-marca`.

- [ ] **Step 1:** `npx create-next-app@latest sistema --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm` (na raiz do repo).
- [ ] **Step 2:** `cd sistema && npm i -D vitest vite-tsconfig-paths` e criar `vitest.config.ts` com `plugins: [tsconfigPaths()]`, `test.environment: "node"`. Script `"test": "vitest run"`.
- [ ] **Step 3: Teste smoke**

```ts
import { expect, test } from "vitest";
test("vitest roda", () => expect(1 + 1).toBe(2));
```

- [ ] **Step 4:** `npm test` → Expected: 1 passed.
- [ ] **Step 5:** Tema: cores da Global Constraints como tokens Tailwind (`fundo`, `tinta`, `dourado`, `dourado-claro`, `escuro`); Inter e Cormorant Garamond via `next/font/google` (`font-marca` = Cormorant); `<html lang="pt-BR">`; `body` com `bg-fundo text-tinta`. Copiar `../public/logo-rtb-marca.svg` para `sistema/public/`.
- [ ] **Step 6:** `.env.example` com `DATABASE_URL=postgres://usuario:senha@host:6432/clinica?sslmode=require`, `AUTH_SECRET=`, `SEED_ADMIN_NOME=`, `SEED_ADMIN_EMAIL=`, `SEED_ADMIN_SENHA=`.
- [ ] **Step 7:** `npm run build` → Expected: build sem erros.
- [ ] **Step 8: Commit** — `git add sistema .gitignore && git commit -m "feat(sistema): cria app Next.js com tema da clínica e Vitest"`

---

### Task 2: Banco — schema, migrations e db de teste

**Files:**
- Create: `sistema/src/db/schema.ts`, `sistema/src/db/index.ts`, `sistema/drizzle.config.ts`, `sistema/src/db/migrations/*`, `sistema/tests/helpers/db.ts`
- Test: `sistema/tests/db.test.ts`

**Interfaces:**
- Produces:
  - Tabela `usuarios`: `id uuid pk default gen_random_uuid()`, `nome text not null`, `email text not null unique`, `senha_hash text not null`, `crefito text null`, `papeis text[] not null` (valores de `Papel`), `ativo boolean not null default true`, `criado_em timestamptz not null default now()`.
  - Tabela `clientes`: `id uuid pk`, `nome text not null`, `nome_busca text not null` (nome sem acento, minúsculo — para busca), `cpf text null unique`, `nascimento date null`, `telefone text not null` (só dígitos, com 55), `email text null`, `endereco text null`, `contato_emergencia text null`, `observacoes text null`, `anamnese_pilates text null` (restrições, dores, liberação médica — visível à professora), `aceita_whatsapp boolean not null default true`, `consentimento_em timestamptz not null`, `consentimento_versao text not null`, `ativo boolean not null default true`, `criado_em timestamptz not null default now()`.
  - `type Db` (tipo comum a `drizzle(pg)` e `drizzle(pglite)` — usar `PgDatabase<any, typeof schema>`).
  - `db: Db` em `src/db/index.ts` (Pool `pg` com `DATABASE_URL`, `max: 5`).
  - `criarDbTeste(): Promise<Db>` em `tests/helpers/db.ts` — PGlite em memória + `migrate()` com a pasta de migrations.
  - Scripts: `"db:generate": "drizzle-kit generate"`, `"db:migrate": "drizzle-kit migrate"`.

- [ ] **Step 1:** `npm i drizzle-orm pg && npm i -D drizzle-kit @types/pg @electric-sql/pglite`.
- [ ] **Step 2: Teste**

```ts
test("migrations criam as tabelas", async () => {
  const db = await criarDbTeste();
  const r = await db.execute(sql`select count(*)::int as n from usuarios`);
  expect(r.rows[0].n).toBe(0);
  const c = await db.execute(sql`select count(*)::int as n from clientes`);
  expect(c.rows[0].n).toBe(0);
});
```

- [ ] **Step 3:** `npm test -- db` → Expected: FAIL (helper/schema inexistentes).
- [ ] **Step 4:** Escrever `schema.ts`, `drizzle.config.ts` (`dialect: "postgresql"`, `out: "./src/db/migrations"`), `index.ts`, helper; rodar `npm run db:generate`.
- [ ] **Step 5:** `npm test -- db` → Expected: PASS.
- [ ] **Step 6: Commit** — `git commit -m "feat(sistema): schema de usuarios e clientes com Drizzle"`

---

### Task 3: Senha, permissões, autenticação e login

**Files:**
- Create: `sistema/src/lib/senha.ts`, `sistema/src/lib/texto.ts` (só `normalizarEmail` nesta task), `sistema/src/lib/permissoes.ts`, `sistema/src/lib/usuarios.ts` (só `autenticar` e `usuarioDaSessao`), `sistema/src/auth.ts`, `sistema/src/middleware.ts`, `sistema/src/app/api/auth/[...nextauth]/route.ts`, `sistema/src/app/login/page.tsx`
- Test: `sistema/tests/permissoes.test.ts`, `sistema/tests/autenticar.test.ts`

**Interfaces:**
- Consumes: `Db`, tabela `usuarios`, `criarDbTeste()` (Task 2).
- Produces:
  - `hashSenha(senha: string): Promise<string>`, `verificarSenha(senha: string, hash: string): Promise<boolean>`.
  - `normalizarEmail(email: string): string` (trim + minúsculas).
  - `type Papel = "admin" | "fisioterapeuta" | "professora"`.
  - `type Acao = "usuarios:gerenciar" | "clientes:ver" | "clientes:editar" | "prontuario:ver" | "financeiro:ver" | "turmas:ver" | "turmas:gerenciar"`.
  - `pode(papeis: Papel[], acao: Acao): boolean` — matriz:
    - `admin`: todas.
    - `fisioterapeuta`: `clientes:ver`, `clientes:editar`, `prontuario:ver`.
    - `professora`: `clientes:ver`, `turmas:ver`.
  - `type UsuarioPublico = { id: string; nome: string; email: string; crefito: string | null; papeis: Papel[] }` (nunca contém `senha_hash`).
  - `autenticar(db: Db, email: string, senha: string): Promise<UsuarioPublico | null>` — `null` se não existe, inativo ou senha errada.
  - `usuarioDaSessao(db: Db, id: string): Promise<UsuarioPublico | null>` — relê do banco; `null` se inativo.
  - `exigirPermissao(acao: Acao): Promise<UsuarioPublico>` em `src/auth.ts` — lê sessão, chama `usuarioDaSessao`, redireciona para `/login` se `null`, lança erro `"Sem permissão"` se `!pode`. Todas as Server Actions e páginas protegidas usam isto.
  - Sessão Auth.js (JWT) guarda só `id`.

- [ ] **Step 1: Testes de permissão**

```ts
test("professora não vê prontuário nem financeiro", () => {
  expect(pode(["professora"], "prontuario:ver")).toBe(false);
  expect(pode(["professora"], "financeiro:ver")).toBe(false);
  expect(pode(["professora"], "turmas:ver")).toBe(true);
});
test("fisioterapeuta vê prontuário, não gerencia usuários", () => {
  expect(pode(["fisioterapeuta"], "prontuario:ver")).toBe(true);
  expect(pode(["fisioterapeuta"], "usuarios:gerenciar")).toBe(false);
});
test("papéis somam", () => {
  expect(pode(["professora", "fisioterapeuta"], "prontuario:ver")).toBe(true);
});
test("admin pode tudo", () => expect(pode(["admin"], "financeiro:ver")).toBe(true));
```

- [ ] **Step 2: Testes de autenticar** (inserir usuário direto com `hashSenha("segredo123")`, email `rute@clinica.com`)

```ts
test("aceita e-mail com maiúsculas e espaços", async () => {
  expect(await autenticar(db, "  Rute@Clinica.com ", "segredo123")).toMatchObject({ email: "rute@clinica.com" });
});
test("senha errada → null", async () => expect(await autenticar(db, "rute@clinica.com", "x")).toBeNull());
test("não retorna senha_hash", async () => {
  const u = await autenticar(db, "rute@clinica.com", "segredo123");
  expect(u).not.toHaveProperty("senha_hash");
  expect(u).not.toHaveProperty("senhaHash");
});
test("usuário desativado: autenticar e usuarioDaSessao → null", async () => {
  // update usuarios set ativo=false
  expect(await autenticar(db, "rute@clinica.com", "segredo123")).toBeNull();
  expect(await usuarioDaSessao(db, id)).toBeNull();
});
```

- [ ] **Step 3:** `npm test` → Expected: FAIL (módulos inexistentes).
- [ ] **Step 4:** `npm i next-auth@beta bcryptjs && npm i -D @types/bcryptjs`. Implementar `senha.ts`, `texto.ts`, `permissoes.ts`, `usuarios.ts`.
- [ ] **Step 5:** `npm test` → Expected: PASS.
- [ ] **Step 6:** `auth.ts` (Credentials chamando `autenticar(db, …)`, `session.strategy = "jwt"`, callback guarda `id`), rota `[...nextauth]`, `middleware.ts` (tudo exceto `/login`, `/api/auth/*`, `/_next/*`, arquivos estáticos exige sessão), `login/page.tsx` com logo, e-mail, senha e mensagem "E-mail ou senha incorretos." no erro.
- [ ] **Step 7:** `npm run build` → Expected: sem erros.
- [ ] **Step 8: Commit** — `git commit -m "feat(sistema): login com Auth.js, papéis e permissões"`

---

### Task 4: Usuários (admin) e primeira admin

**Files:**
- Modify: `sistema/src/lib/usuarios.ts`
- Create: `sistema/src/scripts/seed-admin.ts`, `sistema/src/app/(app)/layout.tsx`, `sistema/src/app/(app)/page.tsx`, `sistema/src/app/(app)/usuarios/page.tsx`, `.../usuarios/novo/page.tsx`, `.../usuarios/[id]/page.tsx`, `.../usuarios/actions.ts`
- Test: `sistema/tests/usuarios.test.ts`

**Interfaces:**
- Consumes: `hashSenha`, `normalizarEmail`, `Papel`, `UsuarioPublico`, `exigirPermissao` (Task 3).
- Produces:
  - `const usuarioSchema` (zod): `nome` (min 2), `email` (email), `senha` (min 8, obrigatória só na criação), `crefito` (opcional), `papeis` (array não vazio de `Papel`).
  - `listarUsuarios(db: Db): Promise<(UsuarioPublico & { ativo: boolean })[]>` (ordem por nome).
  - `criarUsuario(db: Db, dados: unknown): Promise<UsuarioPublico>` — valida, normaliza e-mail, erro `"E-mail já cadastrado"` se duplicado.
  - `editarUsuario(db: Db, quemEdita: string, id: string, dados: unknown): Promise<UsuarioPublico>` — senha opcional (vazia = mantém).
  - `definirAtivo(db: Db, quemEdita: string, id: string, ativo: boolean): Promise<void>`.
  - Ambas lançam `"Não é possível remover o último admin ativo"` se a operação deixaria zero admins ativos, e `"Você não pode desativar a si mesma"` se `quemEdita === id && !ativo`.
  - Script `"seed:admin": "tsx src/scripts/seed-admin.ts"` — cria usuário com `SEED_ADMIN_*` e papéis `["admin","fisioterapeuta","professora"]` se não existir nenhum admin; caso contrário não faz nada.
  - Shell `(app)/layout.tsx`: menu lateral (mobile: menu no topo) com Início, Clientes, Usuários (só se `pode(…,"usuarios:gerenciar")`), Sair; mostra nome do usuário.

- [ ] **Step 1: Testes**

```ts
test("cria com e-mail normalizado e recusa duplicado", async () => {
  await criarUsuario(db, { nome: "Ana", email: "Ana@X.com", senha: "12345678", papeis: ["professora"] });
  await expect(criarUsuario(db, { nome: "Ana 2", email: "ana@x.com", senha: "12345678", papeis: ["professora"] }))
    .rejects.toThrow("E-mail já cadastrado");
});
test("recusa sem papel", async () => {
  await expect(criarUsuario(db, { nome: "Bia", email: "b@x.com", senha: "12345678", papeis: [] })).rejects.toThrow();
});
test("não desativa a si mesma", async () => {
  await expect(definirAtivo(db, adminId, adminId, false)).rejects.toThrow("Você não pode desativar a si mesma");
});
test("não remove papel do último admin", async () => {
  await expect(editarUsuario(db, outroId, adminId, { nome: "Rute", email: "rute@clinica.com", papeis: ["fisioterapeuta"] }))
    .rejects.toThrow("Não é possível remover o último admin ativo");
});
test("editar sem senha mantém a senha", async () => {
  await editarUsuario(db, adminId, anaId, { nome: "Ana", email: "ana@x.com", senha: "", papeis: ["professora"] });
  expect(await autenticar(db, "ana@x.com", "12345678")).not.toBeNull();
});
```

- [ ] **Step 2:** `npm test -- usuarios` → Expected: FAIL.
- [ ] **Step 3:** Implementar as funções em `usuarios.ts`.
- [ ] **Step 4:** `npm test -- usuarios` → Expected: PASS.
- [ ] **Step 5:** `npm i -D tsx`; script de seed; páginas e `actions.ts` (cada action começa com `exigirPermissao("usuarios:gerenciar")`, passa `usuario.id` como `quemEdita`, mostra a mensagem do erro no formulário).
- [ ] **Step 6:** `npm run build` → Expected: sem erros.
- [ ] **Step 7: Commit** — `git commit -m "feat(sistema): gestão de usuários e seed da primeira admin"`

---

### Task 5: Clientes

**Files:**
- Modify: `sistema/src/lib/texto.ts`
- Create: `sistema/src/lib/clientes.ts`, `sistema/src/app/(app)/clientes/page.tsx`, `.../clientes/novo/page.tsx`, `.../clientes/[id]/page.tsx`, `.../clientes/actions.ts`
- Test: `sistema/tests/texto.test.ts`, `sistema/tests/clientes.test.ts`

**Interfaces:**
- Consumes: `Db`, tabela `clientes`, `exigirPermissao` (Tasks 2–3).
- Produces:
  - `normalizarTelefone(tel: string): string` — só dígitos; se 10–11 dígitos, prefixa `55`; se já começa com `55` e tem 12–13, mantém; senão lança `"Telefone inválido"`.
  - `semAcento(s: string): string` — NFD, remove diacríticos, minúsculo, trim.
  - `cpfValido(cpf: string): boolean` — dígitos verificadores; recusa 11 dígitos iguais.
  - `TERMO_VERSAO = "2026-12"`.
  - `const clienteSchema` (zod): `nome` (min 2), `telefone`, `cpf?`, `nascimento?` (ISO `YYYY-MM-DD`, não futura), `email?`, `endereco?`, `contatoEmergencia?`, `observacoes?`, `anamnesePilates?`, `aceitaWhatsapp` (bool), `consentimento` (precisa ser `true` na criação).
  - `type Cliente` = linha da tabela (camelCase do Drizzle).
  - `criarCliente(db: Db, dados: unknown): Promise<Cliente>` — normaliza telefone, CPF (só dígitos, valida), preenche `nomeBusca = semAcento(nome)`, `consentimentoEm = now()`, `consentimentoVersao = TERMO_VERSAO`; erro `"CPF já cadastrado"` se duplicado; erro `"É preciso o consentimento do cliente"` se `consentimento !== true`.
  - `editarCliente(db: Db, id: string, dados: unknown): Promise<Cliente>` — mesmas validações, não altera consentimento.
  - `buscarClientes(db: Db, opts: { busca?: string; incluirInativos?: boolean }): Promise<Cliente[]>` — `nome_busca ILIKE '%' || semAcento(busca) || '%'` ou telefone contém os dígitos da busca; ordem por nome; padrão só ativos.
  - `definirClienteAtivo(db: Db, id: string, ativo: boolean): Promise<void>`.
  - Telas: lista com campo de busca (e "mostrar inativos"), botão "Novo cliente", formulário com checkbox obrigatório "O cliente leu e aceitou o termo de uso de dados (LGPD)" na criação, botão "Inativar"/"Reativar". Telefone exibido como `(34) 98423-5356`. Actions: ver = `clientes:ver`, criar/editar/inativar = `clientes:editar`.

- [ ] **Step 1: Testes de texto**

```ts
test.each([
  ["(34) 98423-5356", "5534984235356"],
  ["34984235356", "5534984235356"],
  ["+55 34 98423-5356", "5534984235356"],
  ["(34) 3333-4444", "553433334444"],
])("normalizarTelefone(%s)", (e, s) => expect(normalizarTelefone(e)).toBe(s));
test("telefone curto é inválido", () => expect(() => normalizarTelefone("98423")).toThrow("Telefone inválido"));
test("semAcento", () => expect(semAcento(" Conceição ")).toBe("conceicao"));
test("cpf", () => {
  expect(cpfValido("529.982.247-25")).toBe(true);
  expect(cpfValido("111.111.111-11")).toBe(false);
  expect(cpfValido("529.982.247-24")).toBe(false);
});
```

- [ ] **Step 2: Testes de clientes**

```ts
const base = { nome: "Maria Conceição", telefone: "(34) 98423-5356", aceitaWhatsapp: true, consentimento: true };
test("cria com consentimento e versão do termo", async () => {
  const c = await criarCliente(db, base);
  expect(c.telefone).toBe("5534984235356");
  expect(c.consentimentoVersao).toBe("2026-12");
  expect(c.consentimentoEm).toBeInstanceOf(Date);
});
test("sem consentimento não cria", async () => {
  await expect(criarCliente(db, { ...base, consentimento: false })).rejects.toThrow("É preciso o consentimento do cliente");
});
test("busca sem acento e por parte do nome", async () => {
  await criarCliente(db, base);
  await criarCliente(db, { ...base, nome: "Ana Paula" });
  await criarCliente(db, { ...base, nome: "Mariana" });
  expect((await buscarClientes(db, { busca: "conceicao" })).map(c => c.nome)).toEqual(["Maria Conceição"]);
  expect((await buscarClientes(db, { busca: "ana" })).map(c => c.nome)).toEqual(["Ana Paula", "Mariana"]);
});
test("busca por telefone", async () => {
  await criarCliente(db, base);
  expect((await buscarClientes(db, { busca: "98423" })).length).toBeGreaterThan(0);
});
test("inativo some da busca padrão", async () => {
  const c = await criarCliente(db, { ...base, nome: "Zuleica" });
  await definirClienteAtivo(db, c.id, false);
  expect((await buscarClientes(db, { busca: "zuleica" }))).toHaveLength(0);
  expect((await buscarClientes(db, { busca: "zuleica", incluirInativos: true }))).toHaveLength(1);
});
test("CPF duplicado", async () => {
  await criarCliente(db, { ...base, nome: "A", cpf: "529.982.247-25" });
  await expect(criarCliente(db, { ...base, nome: "B", cpf: "52998224725" })).rejects.toThrow("CPF já cadastrado");
});
```

(Cada teste usa `criarDbTeste()` próprio em `beforeEach`.)

- [ ] **Step 3:** `npm test` → Expected: FAIL nos novos testes.
- [ ] **Step 4:** `npm i zod` (se ainda não). Implementar `texto.ts` e `clientes.ts`.
- [ ] **Step 5:** `npm test` → Expected: todos PASS.
- [ ] **Step 6:** Páginas e actions de clientes.
- [ ] **Step 7:** `npm run build` → Expected: sem erros.
- [ ] **Step 8: Commit** — `git commit -m "feat(sistema): cadastro e busca de clientes com consentimento LGPD"`

---

### Task 6: README de deploy e verificação ponta a ponta

**Files:**
- Create: `sistema/README.md`
- Modify: `CLAUDE.md` (raiz) — seção curta "Sistema interno" apontando para `sistema/README.md` e para o spec.

**Interfaces:**
- Consumes: tudo acima.

- [ ] **Step 1:** `sistema/README.md` com:
  - Rodar local: Postgres local ou `DATABASE_URL` de teste, `npm i`, `npm run db:migrate`, `npm run seed:admin`, `npm run dev` (porta 3000).
  - Vercel: novo projeto do mesmo repositório, Root Directory `sistema`, região `gru1`, env `DATABASE_URL`, `AUTH_SECRET` (`npx auth secret`).
  - Checklist da VPS (spec seção 5): Postgres com TLS + `scram-sha-256`, usuário próprio sem superusuário, PgBouncer modo transaction (porta 6432), firewall/fail2ban, backup diário `pg_dump` para fora da VPS via `crontab` com teste de restauração.
  - Nota: cron das etapas 6 (WhatsApp) também roda no `crontab` da VPS.
- [ ] **Step 2:** Verificação local: com um Postgres acessível, `npm run db:migrate && npm run seed:admin && npm run dev`; entrar com a admin; criar uma professora; criar cliente "Maria Conceição"; buscar "conceicao"; sair e entrar como a professora → menu sem "Usuários"; acessar `/usuarios` direto → erro de permissão.
- [ ] **Step 3:** `npm test && npm run build` → Expected: tudo verde.
- [ ] **Step 4: Commit** — `git commit -m "docs(sistema): deploy na Vercel e checklist da VPS"`

---

## Próximos planos (fora desta etapa)

Cada um vira um plano próprio, na ordem da seção 8 do spec: 2) Pilates — turmas, grade de vagas, presença, reposição; 3) Fisio — agenda, pacotes; 4) Prontuário + log de acesso; 5) Financeiro; 6) WhatsApp + cron da VPS; 7) Painel inicial.
