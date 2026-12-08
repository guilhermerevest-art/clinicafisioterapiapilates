# Rute Barcelos Fisioterapia & Pilates

Site da clínica de Fisioterapia e Pilates de **Rute Tavares Barcelos** (RTB).
Baseado no template "Studio de Bem-estar" (Vibehub Academy, categoria Saúde & Estética).

## Stack

Vite — projeto client-side, sem backend. Build estático: sobe em
Vercel, Netlify ou Cloudflare Pages sem configuração extra.

## Como rodar

```bash
npm install
npm run dev
```

Abre em http://localhost:5173. O build de produção é `npm run build` (sai em `dist/`).

## Identidade visual — leia antes de editar

O design system está no **DESIGN.md** (paleta, fontes, logo, tom). Respeite
a identidade ao editar; mude cores e fontes só se o usuário pedir.

## Onde trocar cada coisa

- **Nome, WhatsApp e mensagem padrão:** bloco `window.SITE` no `<head>` do `index.html`.
  Todos os botões com `data-whatsapp` e o formulário de contato usam esse número.
- **Logo:** `public/logo-rtb-monograma.png` (monograma RTB dourado, usado no menu, rodapé e em destaque no topo;
  `public/favicon-rtb.png` é o favicon). Os SVGs `logo-rtb-marca*.svg` são a versão antiga de traço fino
  e `public/logo-rtb.svg` (logo completa com nome). Troque os arquivos mantendo o nome.
- **Nome por extenso:** procure por `Rute Barcelos` no `index.html`.
- **Pendências marcadas com `TROCAR` ou `[ ]`:** fotos do espaço da clínica (as da Rute ficam em public/fotos/),
  endereço, e-mail e dados estruturados (JSON-LD no <head>).

## Diretrizes pro Claude Code

1. **Personalizar ≠ reconstruir.** Troque textos, nomes, seções e imagens
   mantendo a estrutura e a qualidade visual do template.
2. O site inteiro vive no `index.html` (HTML/CSS/JS puros, animações de scroll
   inclusas) — edite as seções direto nele.
3. As classes usam a paleta original do template (#1C2419, #CFE76A…) e um script
   no fim da página converte para a paleta atual (dourado, preto e off-white; ver DESIGN.md). Ao criar
   classes novas, use as cores originais para que a conversão funcione.
4. Idioma do site: português (BR).
5. Futuro: banco PostgreSQL na VPS, deploy na Vercel, WhatsApp via Evolution API.
6. Ética COFFITO (Res. 424/2013): não publicar depoimentos ou fotos de pacientes
   para autopromoção (art. 10, V; art. 15, V), não prometer resultados (art. 15, III)
   e sempre mostrar nome, profissão e nº do CREFITO (art. 48). Por isso o site não
   tem seção de depoimentos nem notas de avaliação.

## Sistema interno

Sistema de gestão da clínica (Next.js, Postgres, login por papéis) em `sistema/`, separado do site.
Como rodar e fazer deploy: `sistema/README.md`.
Desenho completo: `docs/superpowers/specs/2026-12-07-sistema-interno-design.md`.
