# RTB Movimento — Fisioterapia & Pilates

Site da clínica de Rute Tavares Barcelos (React/Vite, site estático).

## Ver no computador

```bash
npm install
npm run dev
```

Abra http://localhost:5173

## Publicar na Vercel

1. Entre em https://vercel.com e faça login com o GitHub.
2. **Add New → Project** e importe o repositório `clinicafisioterapiapilates`.
3. A Vercel detecta **Vite** sozinha (Build: `npm run build`, Output: `dist`). Clique em **Deploy**.
4. Cada novo push na branch `main` publica o site de novo automaticamente.
5. Para usar um domínio próprio: Project → Settings → Domains.

## Antes de publicar de verdade

Troque o número do WhatsApp em `window.SITE` (no `index.html`) e os itens marcados com
`TROCAR` ou entre colchetes (foto da Rute, CREFITO, endereço, depoimentos reais).
Veja o `CLAUDE.md` para o mapa completo.
