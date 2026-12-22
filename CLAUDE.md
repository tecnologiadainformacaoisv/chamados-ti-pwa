# Chamados de TI - ISV

> Padrão v2 (22/12/2026), no modelo do Compras. Regras e estado atual, curto. O porquê de cada decisão e o histórico completo ficam em `docs/historico/claude-md-ate-2026-12.md` (era este arquivo inteiro, 632 linhas; parte desatualizada, principalmente sobre ClickUp).

## Última sessão (lida automaticamente)

@docs/sessao.md

## O sistema

Canal formal para o colaborador abrir e acompanhar chamados de suporte à TI, com prioridade e prazo (SLA) automáticos, e painel de gestão para a TI. Substitui o pedido informal por WhatsApp. Área: TI. Dono do sistema: TI. Responsável: responsável de TI.

- **Produção:** v1.56.2 (26/11/2026) em `https://chamados.institutosaovicente.com.br/` (GitHub Pages por Actions). Painel da TI: `/admin.html` (PWA instalável, com contador de abertos no ícone).
- **Stack:** front React + TypeScript + Vite (`frontend/`, build MPA com `index.html` do solicitante e `admin.html` da TI); back é um **Cloudflare Worker** (`push-worker.js`) com **D1** (chamados, solicitantes, eventos, equipamentos), **R2** (anexos) e **KV** (sessões, senhas, inscrições push). Push pelo Web Push (VAPID). O Worker não chama mais a ClickUp (desde 13/08/2026), **mas a lista da ClickUp ainda recebe chamados e não foi esvaziada** (ver Pendências).
- **Repositório:** `tecnologiadainformacaoisv/chamados-ti-pwa` (**público**: nada de IP, série de equipamento, nome de pessoa ou chave), branch `main`.
- **Estrutura:** `frontend/` (código de produção), `push-worker.js` + `wrangler.toml` (Worker), `d1/schema.sql`, `tests/` (4 suítes, `npm test` na raiz), `frontend/e2e/` (Playwright), `agente-toners/` (leitura diária de toners, roda no Windows), `docs/`. **Fora do padrão:** `index.html`, `admin.html`, `js/`, `css/`, `sw.js` e `manifest.json` na raiz são o front antigo, **retirado da produção em 12/08/2026** e mantido como caminho de rollback. Arquivar é a fase 4, em espera (ver Pendências).
- Padrões comuns em `Desenvolvimento/shared/`; comandos em `Desenvolvimento/docs/padroes/comandos-claude.md`. **Não ler as pastas de outros sistemas** sem pedido.

## Regras de trabalho

- Ciclo: o usuário pede, uma etapa por vez; publicar direto depois de verificar (testes, E2E, `revisor`); apagar ou gravar dado de produção exige confirmar antes.
- **Versão em dois lugares, sempre juntos:** `frontend/package.json` (campo `version`) e tag anotada `vX.Y.Z`. `feat:` sobe MINOR, `fix:` sobe PATCH; `docs`, `chore`, `refactor` e `test` não sobem. Registrar no `CHANGELOG.md`.
- Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`), em português.
- **LGPD / repositório público:** nada de nome de pessoa, e-mail, telefone, IP, número de série ou chave. Usar papéis. Segredos só como secrets do Worker ou do GitHub; o backup local fica em `SEGREDOS-LOCAIS.md` (no `.gitignore`, nunca versionar).
- Sem aviso por WhatsApp (decisão do usuário). Escapar com `escHtml()`/React qualquer dado do usuário.
- Testes: `npm test` na raiz (Worker, camada D1, R2, app antigo: 457 passam). Front: `cd frontend && npm run lint && npm run build`; E2E: `npm run test:e2e`. Rodar o `revisor` depois de mexer em código.

## Infraestrutura

- **Worker:** `chamados-ti-push`. Deploy automático por `.github/workflows/deploy-worker.yml` ao mudar `push-worker.js` ou `wrangler.toml` na `main` (secrets do repositório: token e conta da Cloudflare). `wrangler.toml` tem `keep_vars = true`; não tirar (já causou incidente).
- **Front:** `.github/workflows/deploy-frontend.yml` ao mudar `frontend/**`. Pages em modo `workflow`. **Atenção:** qualquer arquivo dentro de `frontend/` (até um README) dispara o deploy; arquivos fora de `frontend/`, `push-worker.js` e `wrangler.toml` não.
- **Segredos do Worker (manuais, nunca no front):** `ADMIN_SECRET`, `SUBSCRIBE_SECRET`, `VAPID_PRIVATE_JWK`, chaves por operador. `APP_SHARED_SECRET` e `VAPID_PUBLIC_KEY` são públicos por desenho.
- **Interruptor:** módulo Solicitações desligado no ISV (`SOLICITACOES_ATIVO` ausente = 404 nas rotas).
- **Tarefa agendada** "ISV - Leitura de toners" (diária 9h) usa `agente-toners/diario.mjs`; depende do caminho da pasta.
- Banco e domínios: `Desenvolvimento/docs/infraestrutura/contas-e-hospedagem.md`. **Infraestrutura congelada** por ordem da diretoria (sem mudar Pages, domínio, visibilidade).

## Regras de negócio que não mudam sem o dono

- Prioridade é automática, pelo tipo do chamado (`CATEGORIA_PRIORIDADE`); o usuário não escolhe. Não existe prioridade "Baixa".
- Prazo de aceitação: Urgente 1h, Alta 4h, Normal 24h (da criação). Prazo de finalização conta de "Em atendimento"; padrão por prioridade em `DEFAULT_TIME_ESTIMATE_MS`. Pendente nunca conta como atrasado.
- 4 status: aberto, em atendimento, pendente, encerrado. Chaves de `STATUS_MAP` (front) iguais a `NOTIFY_STATUSES` (Worker).
- Identidade sempre decidida pelo Worker, pela sessão; o front nunca diz quem é. Senha PBKDF2; 5 erros bloqueiam o login 15 min; admin também tem bloqueio por IP.
- Anexo: 10 MB por arquivo. Excluir chamado é irreversível e só pelo painel.
- Avaliação mensal da TI: só solicitante interno, uma vez por mês.

## Pendências que duram

- 🔴 Rota temporária `/admin/import-anexo-url` ainda publicada: remover.
- 🟡 Operadores estão fixos no código (`frontend/src/lib/constants.ts` e `push-worker.js`, com nomes reais, em repositório público). Mover para tabela no D1 (já avaliado: risco alto, exige janela).
- 🔴 **ClickUp, quase pronta para desvincular.** Em 22/12/2026 os 24 chamados que faltavam foram importados para o D1 (id e datas originais; setor/tipo na numeração do app; backup antes em `privado/backups-chamados/`). Só o duplicado de abril (`86ah2xfje`) ficou de fora, de propósito. **Faltam:** (1) decidir o destino dos **391 comentários** (160 chamados) e dos anexos que não vieram: arquivar em `privado/` e/ou importar como notas; (2) o usuário desligar na ClickUp a origem que ainda cria chamados e a automação do `/webhook`; (3) remover as rotas temporárias `/admin/import-chamados` e `/admin/import-anexo-url` e os restos de ClickUp do código (deploy do Worker).
- 🟡 Agente de toners permanente e IP fixo nas impressoras.
- 💡 Fase 4 (em espera pela diretoria): arquivar o front antigo da raiz; 4 comentários de código citam `_ux-design/`.
- 💡 Inventário de TI independente (`inventario-ti`) deve entrar aqui (decisão D5 no portfólio).
- Redesign mobile aguardando ok; ver `docs/sessao.md`.
