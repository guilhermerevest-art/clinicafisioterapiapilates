# Etapa 3.5: Redesenho do sistema e app instalável

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar ao sistema interno uma aparência profissional e coerente, feita para o celular primeiro, e torná-lo instalável como app (PWA), sem mudar nenhuma regra de negócio.

**Architecture:**
- **Classes de componente:** o padrão visual mora num conjunto pequeno de classes em `src/app/globals.css` (`@layer components`, com `@apply` do Tailwind 4), e cada tela troca suas classes soltas por elas. Assim não surge uma biblioteca de componentes React nova.
- **Navegação:**
  - Celular: barra superior com a marca e barra inferior fixa com ícones.
  - A partir de `md`: barra lateral escura.
- **PWA:** usa o `app/manifest.ts` nativo do Next.js e um componente cliente `BotaoInstalar`.

**Tech Stack:** Next.js 16.5 App Router, Tailwind CSS 4.3, React 19. Nenhuma dependência nova.

**Spec:** `docs/superpowers/plans/2026-12-08-roteiro-etapas-restantes.md`, seção "3.5. Redesenho do sistema". Identidade em `DESIGN.md` (raiz do repositório).

## Global Constraints

- **A logo não muda.**
  - Arquivos `public/logo-rtb-monograma.png` e `src/app/marca.tsx`: não editar o desenho, o texto nem as proporções de `Marca`.
  - Ela pode ser posicionada ou dimensionada pelo container.
- **Só visual.** Não mudam:
  - `src/lib/`, `src/db/`, `src/auth.ts`, `src/proxy.ts`, server actions (`actions.ts`), consultas, permissões, migrations nem testes;
  - textos de mensagens, nomes de campos (`name=`) e valores de formulário;
  - `role=`, `aria-*`, `key=`;
  - a lógica de `useActionState`.
- **Paleta da marca:** fundo `#f7f4ee`, tinta `#161616`, escuro `#1f1f1f`, dourado `#b8955a`, dourado claro `#c9aa74`. Fontes Cormorant Garamond (`font-marca`, títulos) e Inter (`font-sans`, interface).
- **Contraste AA:**
  - Texto branco sobre dourado não passa (2,9:1). O botão primário é dourado com texto em tinta.
  - Texto dourado sobre fundo claro usa o novo token `--color-dourado-escuro: #7a5f33`.
- **Celular primeiro:**
  - Em 375 px nada rola para o lado.
  - Todo alvo de toque tem `min-h-11` (44 px).
  - Formulários ficam em uma coluna.
  - Campos com `text-base` (16 px), para o iPhone não dar zoom ao focar.
- **Foco visível:** `focus-visible` com anel dourado em todo elemento interativo. Nunca `outline-none` sem anel no lugar.
- **Movimento:** transições de 150–200 ms só em cor, sombra e opacidade, e `motion-reduce:transition-none`.
- **Ícones:** SVG inline, traço de 1,75, `aria-hidden="true"`, sempre acompanhados de texto visível. Nada de emoji.
- **Impressão:** manter `print:hidden` e a tela `clientes/[id]/horarios` imprimível. Shell e barras somem na impressão.
- **Idioma:** pt-BR. Commits em pt-BR, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Portão de cada tarefa:** `npm test && npm run lint && AUTH_SECRET=teste npm run build && npx tsc --noEmit`, rodado em `sistema/`.
- **Ambiente:**
  - Nunca ler `.env`.
  - Nunca rodar `npm run dev`, `db:migrate` ou `seed:admin`: o `.env` local aponta para o banco de produção.
  - `git add` só com caminhos explícitos. Nunca `previa/`.

## Review Focus

1. **A barra inferior fixa cobre o fim da página no celular.** O `main` precisa de folga inferior igual à barra mais `env(safe-area-inset-bottom)`, e o último botão de cada formulário tem de ser tocável.
2. **Grades semanais (turmas e agenda) em 375 px.** Hoje viram chips de dia no celular; o redesenho não pode reintroduzir rolagem lateral.
3. **Admin com todos os papéis vê 5 itens no menu** (Início, Clientes, Pilates, Agenda, Usuários) e a barra inferior não pode estourar 375 px. A professora vê menos itens.
4. **`BotaoInstalar`:**
   - no servidor e no primeiro render não usa `window`;
   - some quando já está em `display-mode: standalone`;
   - no iPhone mostra o passo a passo em vez de um botão que não faz nada.
5. **Mensagens de erro e sucesso continuam visíveis**, com `role="alert"`/`role="status"`, depois da troca de classes, inclusive no login (`?erro=1|2|3`).

---

## Sistema de classes (Task 1 cria; Tasks 3–5 usam)

| Classe | Uso | Definição base |
|---|---|---|
| `titulo` | `h1` da página | `font-marca text-3xl md:text-4xl leading-tight text-tinta break-words` |
| `subtitulo` | `h2` de seção | `font-marca text-2xl leading-tight text-tinta` |
| `cabecalho` | linha do `h1` com ações | `mb-6 flex flex-wrap items-end justify-between gap-3` |
| `cartao` | bloco branco | `rounded-xl border border-tinta/10 bg-white shadow-sm` |
| `lista` | `ul` de itens | `cartao` + `divide-y divide-tinta/10 overflow-hidden` |
| `item-lista` | `a`/`div` de linha | `flex min-h-14 items-center gap-3 px-4 py-3 transition-colors hover:bg-fundo` |
| `campo` | `label` que envolve a entrada | `flex flex-col gap-1.5 text-sm font-medium text-tinta/80` |
| `entrada` | `input`, `select`, `textarea` | `min-h-11 w-full rounded-lg border border-tinta/15 bg-white px-3 py-2 text-base text-tinta shadow-xs transition-colors placeholder:text-tinta/40 focus-visible:border-dourado focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-dourado/30 disabled:bg-fundo` |
| `caixa` | checkbox/radio | `size-5 accent-dourado-escuro` |
| `btn` | base de botão/link-botão | `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-dourado/40 disabled:cursor-not-allowed disabled:opacity-60` |
| `btn-primario` | ação principal | `btn bg-dourado text-tinta hover:bg-dourado-claro` |
| `btn-escuro` | ação forte em fundo claro | `btn bg-escuro text-fundo hover:bg-tinta` |
| `btn-secundario` | ação neutra | `btn border border-tinta/20 bg-white text-tinta hover:bg-fundo` |
| `btn-perigo` | desativar/excluir | `btn border border-red-300 bg-white text-red-800 hover:bg-red-50` |
| `link` | link de texto | `inline-flex min-h-11 items-center font-medium text-dourado-escuro underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-dourado/40 rounded` |
| `aviso-erro` | erro | `rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800` |
| `aviso-ok` | sucesso | `rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800` |
| `selo` | rótulo curto | `inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap` |
| `selo-ok` / `selo-neutro` / `selo-alerta` / `selo-ouro` | variações | `bg-green-50 text-green-800` / `bg-tinta/5 text-tinta/70` / `bg-red-50 text-red-800` / `bg-dourado/15 text-dourado-escuro` |
| `vazio` | estado vazio | `rounded-xl border border-dashed border-tinta/20 px-4 py-10 text-center text-sm text-tinta/60` |
| `texto-suave` | texto secundário | `text-sm text-tinta/70` |
| `formulario` | `form` de uma coluna | `flex w-full max-w-md flex-col gap-4` |

As tarefas só podem criar classes novas na Task 1. Uma tela com necessidade única usa utilitários do Tailwind direto.

---

### Task 1: Fundação visual, shell, login e telas simples

**Files:**
- Modify:
  - `src/app/globals.css`: tokens e `@layer components`;
  - `src/app/layout.tsx`: `viewport` com `themeColor` `#1f1f1f`; `body` com o `antialiased` existente;
  - `src/app/(app)/layout.tsx`: shell;
  - `src/app/login/page.tsx`;
  - `src/app/forbidden.tsx`;
  - `src/app/(app)/page.tsx`.
- Create: `src/app/(app)/menu.tsx`, componente cliente `Menu`.

**Interfaces:**
- Produces: todas as classes da tabela acima e o token `--color-dourado-escuro: #7a5f33`. `Menu({ itens, nome })`, em que `itens: { href: string; rotulo: string; icone: "inicio" | "clientes" | "pilates" | "agenda" | "usuarios" }[]`.
- O shell (`layout.tsx`, servidor) continua decidindo os itens por `pode(...)` e mantém a server action `sair`.

- [ ] **Step 1:** Adicionar o token e as classes em `globals.css`.
  - `html { -webkit-tap-highlight-color: transparent; }`.
  - `body` com `text-tinta bg-fundo` (já existe no layout).
- [ ] **Step 2:** Shell em `(app)/layout.tsx` com `Menu`.
  - **Celular (< md):**
    - barra superior `sticky top-0` em `bg-escuro text-fundo`, com o monograma (h-8), "Rute Barcelos" em `font-marca` e o nome da usuária;
    - um botão "Sair" (`form action={sair}`) à direita, alvo de 44 px;
    - barra inferior `fixed inset-x-0 bottom-0` em `bg-escuro`, `pb-[env(safe-area-inset-bottom)]`, com até 5 itens em `grid` de colunas iguais (`grid-cols-[repeat(auto-fit,minmax(0,1fr))]`);
    - cada item com ícone de 22 px e rótulo `text-[11px]`, `min-h-14`;
    - item ativo em dourado e `aria-current="page"`, via `usePathname`: `/` é exato, os outros por prefixo;
    - `main` com `px-4 pt-6 pb-[calc(5rem+env(safe-area-inset-bottom))]`.
  - **md+:**
    - barra lateral `w-60` em `bg-escuro`, `sticky top-0 h-dvh`, com a marca no topo e os itens em coluna, ícone e rótulo `text-sm` com `min-h-11`;
    - "Sair" no rodapé da barra;
    - `main` com `p-8 lg:p-10`, conteúdo `max-w-5xl`.
  - Barras com `print:hidden`.
- [ ] **Step 3:** Ícones SVG inline em `menu.tsx`: casa, pessoas, figura de Pilates simples (círculo + arco), calendário, engrenagem/escudo. São 24×24, traço de 1,75, `fill="none" stroke="currentColor"`.
- [ ] **Step 4:** Login.
  - Fundo `bg-fundo` e um cartão central (`cartao p-6 sm:p-8`, `max-w-sm w-full`) com `Marca` acima.
  - Campos com `campo`/`entrada`, botão `btn-primario w-full`, erro com `aviso-erro`.
  - Textos e `?erro=` iguais.
- [ ] **Step 5:** `forbidden.tsx` e Início (`(app)/page.tsx`) com `titulo` e `texto-suave`.
- [ ] **Step 6:** Portão. Commit `feat(sistema): fundação visual e novo menu`.

### Task 2: App instalável (PWA)

**Files:**
- Create:
  - `src/app/manifest.ts`;
  - `public/icone-192.png`, `public/icone-512.png`, `public/icone-maskable-512.png`, `public/apple-touch-icon.png` (180);
  - `src/app/(app)/botao-instalar.tsx`, componente cliente.
- Modify:
  - `src/app/layout.tsx`: `metadata.appleWebApp = { capable: true, title: "Rute Barcelos", statusBarStyle: "black-translucent" }`, ícone apple;
  - `src/app/(app)/menu.tsx`: inclui `BotaoInstalar` acima de "Sair" na barra lateral; no celular, logo abaixo do conteúdo da Início;
  - `src/app/(app)/page.tsx`.

- [ ] **Step 1:** Gerar os ícones a partir de `public/logo-rtb-monograma.png`, sem alterar o arquivo original.
  - O monograma vai centralizado sobre fundo `#1f1f1f`.
  - Ocupa 70% do lado nos ícones comuns e 56% no maskable (zona segura).
  - Usar Python com Pillow (`py -3 -m pip install --user pillow` se faltar) num script na pasta de rascunho, fora do repositório.
- [ ] **Step 2:** `manifest.ts` devolve `MetadataRoute.Manifest` com:
  - `name: "Rute Barcelos | Sistema"`, `short_name: "Rute Barcelos"`;
  - `start_url: "/"`, `scope: "/"`, `display: "standalone"`;
  - `background_color: "#f7f4ee"`, `theme_color: "#1f1f1f"`, `lang: "pt-BR"`;
  - os 3 ícones, o maskable com `purpose: "maskable"`.
  - Conferir que `src/proxy.ts` não exige login para `/manifest.webmanifest` e `/icone-*`. Se exigir, ajustar SÓ o `matcher`, que é a única exceção à regra "não mexer em `proxy.ts`", e registrar no relatório.
- [ ] **Step 3:** `BotaoInstalar`.
  - Estado inicial `"oculto"`. No `useEffect`:
    - se `matchMedia("(display-mode: standalone)").matches` ou `navigator.standalone`, fica oculto;
    - senão, escuta `beforeinstallprompt` (`preventDefault`, guarda o evento, estado `"pronto"`);
    - se o user agent é iPhone/iPad e não há o evento, estado `"ios"`;
    - escuta `appinstalled` e volta a `"oculto"`.
  - Em `"pronto"`: `btn-secundario` "Instalar app", que chama `prompt()`.
  - Em `"ios"`: botão "Instalar app" que abre um painel (`aria-expanded`) com o texto: "No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início."
  - Nada é renderizado quando `"oculto"`.
- [ ] **Step 4:** Portão. Commit `feat(sistema): app instalável no celular`.

### Task 3: Telas de clientes

**Files:** Modify:
- `src/app/(app)/clientes/page.tsx`, `novo/page.tsx`, `[id]/page.tsx`, `[id]/pacotes.tsx`, `[id]/horarios/page.tsx`, `[id]/horarios/imprimir.tsx`;
- `formulario.tsx`, `campo-foto.tsx`, `avatar.tsx`.

- [ ] **Step 1:** Trocar as classes soltas pelas da tabela.
  - Lista de clientes: `lista`/`item-lista`, com a busca e "Mostrar inativos" em linha que quebra no celular, campo de busca `entrada` com largura total no celular (`sm:w-72`) e "(inativo)" vira `selo selo-neutro`.
  - Ficha: `cabecalho` com nome e ações, seções em `cartao p-4 sm:p-6` com `subtitulo`, pares rótulo/valor em `dl` de uma coluna no celular e duas em `sm`.
  - Pacotes: selos Vigente (`selo-ok`), A iniciar (`selo-ouro`) e Encerrado (`selo-neutro`).
  - Estados vazios em `vazio`.
- [ ] **Step 2:** A tela de horários continua imprimível (conferir que `print:` foi mantido).
- [ ] **Step 3:** Portão. Commit `feat(sistema): novo visual das telas de clientes`.

### Task 4: Telas de Pilates

**Files:** Modify:
- `src/app/(app)/turmas/page.tsx`, `lista/page.tsx`, `nova/page.tsx`, `[id]/page.tsx`, `aula/[horarioId]/[data]/page.tsx`, `aula/botoes.tsx`;
- `feriados/page.tsx`, `reposicoes/page.tsx`, `formulario.tsx`.

- [ ] **Step 1:** Mesma troca de classes.
  - Grade semanal: dias como chips `selo`/`btn-secundario` no celular (sem rolagem lateral) e grade de `cartao` em `md+`.
  - Botões de presença em `btn` com estado marcado visível por cor **e** texto ou ícone. A cor sozinha não basta.
- [ ] **Step 2:** Portão. Commit `feat(sistema): novo visual das telas de Pilates`.

### Task 5: Telas da agenda e de usuários

**Files:** Modify:
- `src/app/(app)/agenda/page.tsx`, `[id]/page.tsx`, `status.tsx`, `novo/page.tsx`, `formulario.tsx`;
- `horarios-vagos/page.tsx`, `configuracoes/page.tsx`, `configuracoes/formularios.tsx`;
- `src/app/(app)/usuarios/page.tsx`, `novo/page.tsx`, `[id]/page.tsx`, `formulario.tsx`.

- [ ] **Step 1:** Mesma troca de classes.
  - Status do atendimento como `selo`, com cor por status: agendado `selo-neutro`, confirmado `selo-ouro`, realizado `selo-ok`, faltou `selo-alerta`, cancelado `selo-neutro line-through`.
  - Botões de status: `btn-secundario`, e o atual marcado com `aria-pressed` se já existir; senão, só o visual.
  - Horários vagos como chips `btn-secundario`.
  - `Aviso` com `aviso-erro`/`aviso-ok`.
  - Papéis do usuário como `selo-ouro`.
- [ ] **Step 2:** Portão. Commit `feat(sistema): novo visual da agenda e de usuários`.

### Task 6 (controlador, sem subagente): conferência por captura

- [ ] Subir Postgres de teste em Docker (`localhost:54329`) e preparar o banco com um script próprio na pasta de rascunho.
  - O script recusa qualquer URL que não seja `localhost:54329` e não carrega `.env`.
  - Ele aplica as migrations com o migrator do drizzle e cria a admin de teste e dados de exemplo.
- [ ] Rodar `next dev` com `DATABASE_URL` de teste na linha de comando. Variáveis já definidas vencem o `.env` no Next.js. Antes do primeiro login, conferir pelo log ou pela tela que os dados são os de teste.
- [ ] Capturar em 375 px e em desktop: login, Início, clientes (lista e ficha), Pilates (grade e aula), agenda (semana, atendimento, novo, horários vagos) e usuários. Corrigir o que estourar.
