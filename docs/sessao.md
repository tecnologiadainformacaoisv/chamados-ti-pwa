# Sessão de 2026-12-28

> Sobrescreva a cada sessão; o histórico fica no Git.
> Repositório público: nada de nome de pessoa, e-mail, telefone, IP ou chave. Use papéis.

## Estado agora

- Versão **1.56.3** (23/12/2026) no ar em `chamados.institutosaovicente.com.br`. Branch `main`, árvore limpa, nada por enviar. Deploys e E2E do GitHub verdes.
- `npm test` 457 passam; E2E local completo roda em ~15 min.

## Feito em 23/12

- Nomes dos atendentes saíram do código: tabela `operadores` no D1 (`POST /admin/operadores`, só admin), entregues ao painel por `/admin/me` e ao solicitante por `/api/my-tasks` (o formulário "Quem vai atender?" depende disso). Sem nome cadastrado, aparece "Operador #id". Os 2 nomes já estão cadastrados em produção.
- Contato do VAPID passou a ser a URL do sistema. E-mail pessoal removido do histórico dos repositórios públicos.
- ClickUp desvinculada; setores do D1 corrigidos (ver `CLAUDE.md`).

## Pendências

- 🔴 Telefones de WhatsApp dos atendentes ainda em `frontend/src/lib/constants.ts` e no front antigo da raiz (`js/`, `index.html`). O "esqueci a senha" do login usa um deles antes da sessão: precisa de rota pública.
- 🟡 Inventário de TI entra aqui: aguardando o arquivo da pasta compartilhada da conta da TI.
- 🟡 Redesign mobile do painel (autorizado; etapa 1: etiquetas com contagem e cartão com ação larga; etapa 2: barra inferior e tela de detalhe).
- 🟡 Agente de toners permanente e IP fixo nas impressoras.
- 💡 Fase 4 (arquivar o front antigo) e fase 5, em espera pela diretoria.

## Armadilhas

- `wrangler.toml` mantém `keep_vars = true`. Qualquer arquivo em `frontend/` dispara o deploy do site.
- Reescrever histórico só em cópia de trabalho, com backup espelho; empurrar com URL explícita do GitHub.
- Mover pasta de repositório só com `[System.IO.Directory]::Move` e o VS Code fechado.

## Não tocar

- Infraestrutura congelada (Pages, domínio, CNAME, visibilidade). Apagar ou gravar dado de produção: confirmar antes.
