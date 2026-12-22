# Chamados de TI: front-end (React)

Código de produção desde agosto/2026 (build MPA: `index.html` do solicitante e `admin.html` da TI), publicado por `.github/workflows/deploy-frontend.yml`. Contexto geral, regras e infraestrutura: `../README.md` e `../CLAUDE.md`.

Scripts: `npm run dev:tudo` (front + backend local), `npm run lint`, `npm run build`, `npm run test:e2e`.

## Stack

- [Vite](https://vite.dev/) + React + TypeScript
- [Tailwind CSS v4](https://tailwindcss.com/)
- [shadcn/ui](https://ui.shadcn.com/) (componentes copiados pro projeto via
  `npx shadcn@latest add <componente>`, não são dependência de runtime)

Diferente do resto do repositório (zero-dependência, propositalmente), esta
pasta tem `package.json`/`node_modules` próprios — é uma exceção já decidida
(ver `CLAUDE.md`, "Stack do futuro front-end").

## Rodando localmente

```bash
npm install
npm run dev      # servidor de desenvolvimento
npm run build    # build de produção (dist/)
npm run preview  # serve o build de produção localmente
```

## Design tokens

`src/index.css` espelha os mesmos valores reais de `css/style.css`/
`css/admin.css` (cores de primary/accent/status, etc.) — não é uma paleta
genérica do shadcn, é a identidade visual que já existe hoje.
