# Chamados de TI

Canal formal para os colaboradores do Instituto São Vicente (ISV) abrirem e acompanharem chamados de suporte à TI, e painel de gestão para a equipe de TI. Em produção desde novembro de 2026.

- **No ar:** <https://chamados.institutosaovicente.com.br/> (solicitante) e `/admin.html` (painel da TI, instalável como app).
- **Versão atual:** ver `frontend/package.json` e o [CHANGELOG](CHANGELOG.md).

## Como funciona

| Camada | Tecnologia |
|---|---|
| Front | React + TypeScript + Vite + Tailwind/shadcn, em `frontend/` (duas páginas: solicitante e admin) |
| API | Cloudflare Worker em `push-worker.js` (config em `wrangler.toml`) |
| Dados | Cloudflare D1 (chamados, solicitantes, eventos, equipamentos; schema em `d1/schema.sql`), R2 (anexos) e KV (sessões e inscrições push) |
| Avisos | Web Push (VAPID) para solicitante e para a TI |
| Toners | `agente-toners/`: leitura diária dos contadores das impressoras, roda em computador da TI |

## Desenvolver

```bash
# testes do Worker, da camada de dados e do app antigo (sem dependências)
npm test

# front-end
cd frontend
npm ci
npm run dev:tudo        # front + backend local de demonstração
npm run lint && npm run build
npm run test:e2e        # Playwright
```

O Node precisa estar instalado. Nenhum segredo fica no repositório: os do Worker são configurados na Cloudflare (`wrangler secret put`) e os do pipeline, como secrets do GitHub.

## Publicação

Automática ao dar push na `main`:

- mudou `frontend/**` → `deploy-frontend.yml` publica no GitHub Pages;
- mudou `push-worker.js` ou `wrangler.toml` → `deploy-worker.yml` publica o Worker.

Mudanças só de documentação não disparam publicação.

## Documentação

- [`CLAUDE.md`](CLAUDE.md): regras de trabalho, infraestrutura e pendências (lido pelo Claude Code).
- [`docs/sessao.md`](docs/sessao.md): estado da última sessão.
- [`docs/historico/`](docs/historico/): decisões e registros antigos.
- Padrões do ambiente de TI do ISV: pasta `Desenvolvimento/` (fora deste repositório).

Versionamento [SemVer](https://semver.org/lang/pt-BR/) · commits [Conventional Commits](https://www.conventionalcommits.org/pt-br/).

> A raiz ainda contém `index.html`, `admin.html`, `js/`, `css/`, `sw.js` e `manifest.json` do front antigo (retirado da produção em agosto/2026, mantido como rollback).
