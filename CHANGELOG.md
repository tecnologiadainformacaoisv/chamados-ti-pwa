# Changelog

Todas as mudanças relevantes do Chamados de TI. Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/), versionamento [SemVer](https://semver.org/lang/pt-BR/).

> Gerado em 22/12/2026 a partir das tags e dos commits (`feat`, `fix`, `refactor`, `perf`; `docs`, `chore` e `test` ficam de fora). A versão vive em `frontend/package.json` e nas tags `vX.Y.Z`. Daqui em diante, atualizar a cada versão.

## [1.61.1] - 2026-12-30

### Corrigido
- Passar conta: quem saiu não entra mais no Chamados com o e-mail passado, nem refaz o primeiro acesso. A conta fica bloqueada até a TI redefinir a senha em Usuários.
- Inventário: salvar um equipamento grava só o que foi alterado, sem desfazer a edição feita em outro aparelho.

## [1.61.0] - 2026-12-30

### Adicionado
- Painel no celular: barra embaixo com Chamados, Painel e Mais, no lugar do menu lateral.
- Painel no celular: tocar no chamado abre em tela cheia, com as ações embaixo. O "voltar" do aparelho fecha um nível de cada vez, sem sair do painel.

## [1.60.1] - 2026-12-30

### Corrigido
- no celular, o menu lateral fecha ao escolher a seção
- no celular, textos cortados ou fora da tela em Inventário, Toners, Usuários e nos filtros do Dashboard
- título repetido na tela de Toners

## [1.60.0] - 2026-12-30

### Alterado
- painel no celular: situações viram etiquetas com a contagem de chamados, e cada chamado da fila fica num cartão com o botão de ação na largura toda
- o "Limpar" aparece mesmo com os filtros fechados

## [1.59.0] - 2026-12-29

### Adicionado
- quem usa a máquina passa a ser escolhido da lista de pessoas do Controle de Acessos, até 5 por máquina; nome, setor e unidade vêm da ficha e acompanham as mudanças dela
- ficha da pessoa com unidade ou município e todas as contas dela; contas separadas em principal, adicional (com titular) e institucional (sem dono)
- "Passar conta" transfere o e-mail da função, com Titan e OMIE, para outra pessoa e encerra a sessão antiga no Chamados
- atalhos da ficha da pessoa para a máquina e da máquina para a pessoa

### Alterado
- cargo e setor viram listas fechadas; setor "Suprimentos" passa a se chamar "Compras" e entra o setor "TI"
- grau hierárquico e ambiente (interno/externo) saem das telas: valem cargo e unidade
- o CSV do Titan não altera mais cargo, setor e ambiente
- o e-mail de quem usa a máquina só aparece para admin

## [1.58.0] - 2026-12-29

### Adicionado
- aba Controle de Acessos, só para admin: contas no Titan e no OMIE, equipamento e cadastro no Chamados de cada pessoa, alerta "Revisar", registro de desligamento, histórico, atualização por CSV com conferência antes de gravar e exportação

## [1.57.0] - 2026-12-29

### Adicionado
- Inventário passa a ser o controle de equipamentos da TI: responsável, identificação da máquina, configuração, Windows, Office, município, ambiente, padronização, data do inventário e número do AnyDesk com botão Conectar
- tipos servidor, nobreak e scanner
- histórico de cada equipamento (situação, setor, local e responsável, com autor) e chamados ligados
- lista em tabela no computador, contagem por tipo, filtros por setor, município e ambiente, e exportação em CSV
- menu lateral em grupos: Atendimento, Equipamentos e Pessoas

### Alterado
- equipamento de uso pessoal só aparece no "Novo chamado" para a própria pessoa; ele acompanha a troca de nome ou e-mail do cadastro

## [1.56.3] - 2026-12-23

### Corrigido
- nomes dos atendentes saem do codigo publico: ficam no banco (tabela operadores) e chegam ao painel e ao formulario pela sessao
- contato do envio de notificacoes deixa de ser um e-mail e passa a ser o endereco do sistema

## [1.56.2] - 2026-11-26

### Corrigido
- previa do link com imagem propria no WhatsApp

## [1.56.1] - 2026-11-26

### Corrigido
- icone da aba com o emblema completo e visivel em tema claro e escuro

## [1.56.0] - 2026-11-26

### Adicionado
- no celular, filtros recolhidos atras de um botao e sem linha do dia

## [1.55.1] - 2026-11-26

### Corrigido
- etiqueta do filtro rapido saia pela lateral no celular

## [1.55.0] - 2026-11-26

### Adicionado
- tela inicial e seletor de visualizacao no celular; titulo do chamado visivel na fila

## [1.54.0] - 2026-11-26

### Adicionado
- lembrete e alerta de prazo levam a descricao do problema e quem abriu

## [1.53.0] - 2026-11-26

### Adicionado
- lembrete de chamado nao aceito aos 15 e 45 minutos e notificacao que fica na tela

## [1.52.4] - 2026-11-26

### Corrigido
- lista de solicitantes so com a chave do painel; desativado perde a sessao

## [1.52.3] - 2026-11-26

### Corrigido
- dicas de perigo, atrasado em chamado pendente, limites do cadastro externo e avaliacoes ao renomear

## [1.52.2] - 2026-11-25

### Corrigido
- reabrir chamado encerrado como pendente tambem da prazo novo

## [1.52.1] - 2026-11-25

### Corrigido
- prazo de chamado em espera e tempo em atendimento calculados pelo historico

## [1.52.0] - 2026-11-25

### Adicionado
- dicas para o solicitante antes de abrir o chamado

## [1.51.0] - 2026-11-25

### Adicionado
- relatorio mensal da TI em PDF no Dashboard (mes civil, so numeros)

## [1.50.0] - 2026-11-25

### Adicionado
- alerta de SLA por push, com Cron a cada 5 min no expediente

## [1.49.0] - 2026-11-25

### Adicionado
- reincidencia por equipamento no Inventario (3+ chamados em 30 dias)

## [1.48.1] - 2026-11-25

### Corrigido
- modulo Solicitacoes desligado por padrao, com interruptor SOLICITACOES_ATIVO no Worker

## [1.48.0] - 2026-11-25

### Adicionado
- solicitacoes de equipamento, material, peca e autorizacao com andamento em 5 etapas

## [1.47.0] - 2026-11-25

### Adicionado
- avaliacao mensal da TI (solicitante avalia o mes; resultado com NPS, medias e participacao no Dashboard)

## [1.46.0] - 2026-11-25

### Adicionado
- cadastro automatico de impressoras e toners pelo agente de rede

## [1.45.1] - 2026-11-25

### Corrigido
- limite de tentativas no agente, endurecimento de inventario/toners e rota temporaria de limpeza

## [1.45.0] - 2026-11-24

### Adicionado
- filtros no Dashboard (atendente, setor, tipo, prioridade, situacao, solicitante) e volume por prioridade e atendente

## [1.44.0] - 2026-11-24

### Adicionado
- Dashboard conta todos os chamados desde o inicio (marco de 16/10 vira atalho opcional)

## [1.43.1] - 2026-11-24

### Corrigido
- abas Inventario e Toners quebravam em producao sem a migracao (tabelas criadas sozinhas, erro com CORS)

## [1.43.0] - 2026-11-24

### Adicionado
- tag de anexo (clipe + quantidade) nos chamados da Fila, Quadro e Tabela

## [1.42.0] - 2026-11-24

### Adicionado
- painel separado por operador (cada um ve so os seus) e atendente obrigatorio e unico

## [1.41.3] - 2026-11-24

### Corrigido
- reativar chamado encerrado limpa data de encerramento e da prazo novo de aceitacao

## [1.41.2] - 2026-11-17

### Corrigido
- presenca por aba (varias abas, ordem dos sinais, visto ha X, limite de frequencia, estado indisponivel)

## [1.41.1] - 2026-11-17

### Corrigido
- cabecalho do admin ilegivel no tema escuro (texto branco fixo sobre o degrade azul)

## [1.41.0] - 2026-11-17

### Adicionado
- indicador de online dos solicitantes na tela Usuarios do admin (heartbeat + Page Visibility)

## [1.40.1] - 2026-11-16

### Corrigido
- solucao em chamado pendente nao encerra; link de e-mail protegido; telefone com teto

## [1.40.0] - 2026-11-16

### Adicionado
- seletor de tema (claro, escuro e automatico) no painel de admin

## [1.39.0] - 2026-11-16

### Adicionado
- WhatsApp do solicitante comeca com o nome dele e resposta padrao da TI

## [1.38.0] - 2026-11-16

### Adicionado
- escrever a solucao encerra o chamado automaticamente

## [1.37.0] - 2026-11-16

### Adicionado
- links para falar com o solicitante (e-mail e WhatsApp) no modal Gerenciar

## [1.36.1] - 2026-11-16

### Corrigido
- limpeza do texto do aviso de conta nova trocava a letra s por espaco

## [1.36.0] - 2026-11-16

### Adicionado
- alerta push para a TI quando alguem cria uma conta
- rota admin para transferir os chamados de um solicitante para outro

## [1.35.0] - 2026-11-12

### Adicionado
- pede nome completo no primeiro acesso e atualiza o nome da conta

## [1.34.1] - 2026-11-12

### Corrigido
- tira o asterisco do cadastro de visitante para padronizar com o login

## [1.34.0] - 2026-11-11

### Adicionado
- nova tela de entrada do solicitante com palco animado de chamados

## [1.33.0] - 2026-11-11

### Adicionado
- botao Excluir na tela Usuarios (com trava quando a pessoa tem chamados)

## [1.32.1] - 2026-11-11

### Corrigido
- tela Usuarios mostra quem ja acessou no topo e filtro 'so quem ja acessou'

## [1.32.0] - 2026-11-11

### Adicionado
- numero legivel do chamado, repita a senha no primeiro acesso, ajuda no login, fonte hospedada e aviso de instalacao no iPhone

## [1.31.0] - 2026-11-11

### Adicionado
- endurece o servidor (validacao de chamado, revogacao de sessao, lockout por nome+IP, anexos seguros e visiveis pra TI, renomear solicitante)

## [1.30.3] - 2026-11-11

### Corrigido
- ajustes da revisao pre-implantacao (teclado na fila, fuso de Fortaleza, keepalive no desfazer, fila de chamado novo)

## [1.30.2] - 2026-11-10

### Corrigido
- cabecalho do solicitante nao aperta no celular estreito (logo menor, relogio sem sobrepor)

## [1.30.1] - 2026-11-10

### Corrigido
- botao do WhatsApp centralizado e largura cheia no cartao

## [1.30.0] - 2026-11-10

### Adicionado
- cor controlada e elementos vivos no app do solicitante (barra de prazo, alerta pulsante, relogio)

## [1.29.0] - 2026-11-10

### Adicionado
- redesign do app do solicitante (cartao com andamento, saudacao, formulario mais leve)

## [1.28.0] - 2026-11-10

### Adicionado
- ambiente lado a lado (solicitante + admin) com o Worker real rodando local

## [1.27.1] - 2026-10-19

### Corrigido
- retomar instantaneo na fila e feedback visual nos botoes

## [1.27.0] - 2026-10-19

### Adicionado
- fila de atendimento como visao padrao da Gestao (lista do prototipo)

## [1.26.0] - 2026-10-19

### Adicionado
- tela da Gestao limpa, sem barra de teste de notificacao nem titulo

## [1.25.1] - 2026-10-19

### Corrigido
- linha do dia com o visual do prototipo (legenda no topo direito, cores e fonte)

## [1.25.0] - 2026-10-19

### Adicionado
- linha do dia como primeira coisa da Gestao, acima dos filtros

## [1.24.1] - 2026-10-19

### Corrigido
- chamados sem prazo tambem aparecem na linha do dia

## [1.24.0] - 2026-10-19

### Adicionado
- linha do dia na Gestao (barras por atendente com o agora)

## [1.23.0] - 2026-10-19

### Adicionado
- atalhos, desfazer seguro, aceitar com 1 clique e paleta Ctrl+K na Gestao

## [1.22.0] - 2026-10-19

### Adicionado
- ajustes de usabilidade do admin (sino clicavel, contexto no modal, busca em Usuarios)

## [1.21.1] - 2026-10-16

### Corrigido
- caixa de chamado novo mostra o atendente; aceitar nao troca o atendente

## [1.21.0] - 2026-10-16

### Adicionado
- melhorias de UX do painel admin para a implantacao

## [1.20.0] - 2026-10-16

### Adicionado
- melhorias de UX para a implantacao em 48 funcionarios

## [1.19.1] - 2026-10-16

### Corrigido
- mostrar data e hora de abertura no card do Quadro e no modal Gerenciar

## [1.19.0] - 2026-10-16

### Adicionado
- rota de importacao unica de chamados que ficaram so na ClickUp

## [1.18.0] - 2026-10-16

### Adicionado
- exportar CSV da Gestao e alerta de SLA prestes a estourar

## [1.17.1] - 2026-10-16

### Corrigido
- metricas so contam a partir do inicio da operacao (16/10/2026)

## [1.17.0] - 2026-10-16

### Adicionado
- frontend migra pro dominio chamados.institutosaovicente.com.br

## [1.16.0] - 2026-10-16

### Adicionado
- Worker aceita o dominio chamados.institutosaovicente.com.br no CORS

## [1.15.1] - 2026-10-14

### Corrigido
- 3 ajustes de interface achados em auditoria visual (mobile)

## [1.15.0] - 2026-10-13

### Adicionado
- nota por chamado na Tabela do admin e nota zerada ao reabrir

## [1.14.1] - 2026-10-13

### Corrigido
- 5 avisos do revisor sobre a nota de satisfacao

## [1.14.0] - 2026-09-21

### Adicionado
- nota de satisfacao do chamado (1-5 estrelas)

## [1.13.4] - 2026-09-21

### Corrigido
- 2 avisos do revisor sobre login por e-mail + autocadastro externo

## [1.13.3] - 2026-09-18

### Corrigido
- botao de cadastro externo sem preenchimento de verdade

## [1.13.2] - 2026-09-18

### Corrigido
- texto do botao de cadastro externo vazava pra fora do card

## [1.13.1] - 2026-09-18

### Corrigido
- botao de cadastro externo sem destaque visual, sem parecer clicavel

## [1.13.0] - 2026-09-17

### Adicionado
- autocadastro externo pra quem nao tem e-mail institucional

## [1.12.0] - 2026-09-16

### Adicionado
- login por e-mail institucional, substituindo seletor de nome

## [1.11.6] - 2026-09-16

### Corrigido
- 2 sugestoes de baixa prioridade da auditoria do revisor (2026-09-16)

## [1.11.5] - 2026-09-16

### Corrigido
- colSpan errado na linha de cabecalho de grupo na Tabela (achado do revisor)

## [1.11.4] - 2026-09-16

### Corrigido
- scroll horizontal de pagina - causa raiz real era SidebarInset sem min-w-0

## [1.11.3] - 2026-09-15

### Corrigido
- scroll horizontal de pagina inteira causado pela margem negativa da barra fixa

## [1.11.2] - 2026-09-15

### Corrigido
- barra de scroll horizontal na Tabela + botao Gerenciar redundante

## [1.11.1] - 2026-09-15

### Corrigido
- POST /admin/tasks nunca notificava outros operadores (chamado sumia pra quem nao criou)

## [1.11.0] - 2026-09-15

### Adicionado
- admin PWA instalavel + badge no icone + bateria de 10 melhorias na Tabela (ClickUp-like)

## [1.10.0] - 2026-09-15

### Adicionado
- diagnostico e teste real de notificacao push no admin

## [1.9.0] - 2026-09-15

### Adicionado
- mostra a versao no titulo da aba do painel de admin

## [1.8.1] - 2026-09-15

### Corrigido
- import de package.json vazava scripts/dependencies/devDependencies no bundle publico

## [1.8.0] - 2026-09-11

### Adicionado
- mostra a versao do sistema no rodape da sidebar do admin

### Alterado
- resolve sugestoes de baixa prioridade da auditoria do revisor (2026-09-11)

### Corrigido
- locator ambiguo no teste de encerrar-com-solucao (CI pegou, local nao)

## [1.7.0] - 2026-08-31

### Adicionado
- exige solucao antes de encerrar chamado (Quadro, Tabela e modal Gerenciar)

## [1.6.0] - 2026-08-24

### Adicionado
- permite excluir chamado de vez no painel de admin

## [1.5.0] - 2026-08-17

### Adicionado
- suite E2E permanente com Playwright, ligada no CI (nao-bloqueante)

## [1.4.8] - 2026-08-17

### Adicionado
- bottom-sheet mobile no Dialog + banner de instalacao PWA (solicitante)

## [1.4.7] - 2026-08-17

### Corrigido
- banner de offline nunca foi portado pro React (regressao)

## [1.4.6] - 2026-08-17

### Corrigido
- scrollbar visivel no app do solicitante (regressao vanilla->React)

## [1.4.5] - 2026-08-17

### Corrigido
- texto livre sem espaco estourava modais/cards em todo o front

## [1.4.4] - 2026-08-17

### Corrigido
- reorganiza formulario Novo Chamado (Setor ao lado de Solicitante)

## [1.4.3] - 2026-08-17

### Corrigido
- select de Tipo de solicitacao estourava o card (grid blowout)

## [1.4.2] - 2026-08-14

### Corrigido
- corrige achados do revisor sobre Fase A/B e fixes visuais

## [1.4.1] - 2026-08-14

### Corrigido
- regressao visual da F5 (2a rodada) — cabecalho de card, fundo, botao, abas, modal wa

## [1.4.0] - 2026-08-14

### Adicionado
- painel de admin Fase B — historico/comentarios por chamado e acao em lote

## [1.3.0] - 2026-08-14

### Adicionado
- painel de admin Fase A — edicao inline, filtro de periodo, filtros redesenhados

## [1.2.1] - 2026-08-14

### Corrigido
- logo ISV ilegivel e com cor errada em todo o frontend React

## [1.2.0] - 2026-08-13

### Adicionado
- sidebar do admin oculta por padrao + logos maiores nos cabecalhos

## [1.1.1] - 2026-08-13

### Corrigido
- corrige achados do revisor na feature de alerta de chamado novo

## [1.1.0] - 2026-08-13

### Adicionado
- alerta de chamado novo no painel de admin (badge + som + push + tela de aceitar)

## [1.0.0] - 2026-08-13

### Adicionado
- Fase M5 da migracao de saida da ClickUp — leitura final via D1 e integracao desligada

## [0.24.0] - 2026-08-13

### Adicionado
- Fase M4 da migracao de saida da ClickUp — status/solucao/operador e SLA sincrono no D1

## [0.23.0] - 2026-08-13

### Adicionado
- Fase M3 da migracao de saida da ClickUp — criar chamado vira D1-nativo

## [0.22.1] - 2026-08-13

### Corrigido
- reduz limite padrao de POST /admin/migrate-anexos de 50 pra 5

## [0.22.0] - 2026-08-13

### Adicionado
- Fase M2 da migracao de saida da ClickUp — anexos vao pro R2

## [0.21.1] - 2026-08-13

### Corrigido
- ordenacao de solicitantes usa localeCompare pt-BR, nao byte cru do SQL

## [0.21.0] - 2026-08-13

### Adicionado
- rota unica pra criar a tabela solicitantes no D1 real de producao

## [0.20.0] - 2026-08-13

### Adicionado
- Fase M1 da migracao de saida da ClickUp — lista de solicitantes vira D1-nativa

## [0.19.3] - 2026-08-12

### Corrigido
- corrige nome do solicitante errado no Kanban/Tabela do admin (regressao ativa)

## [0.19.2] - 2026-08-12

### Corrigido
- aplica achados do agente revisor sobre a B7 parte 2 (atomicidade + cobertura)

## [0.19.1] - 2026-08-12

### Corrigido
- corrige 500 em producao no /admin/tasks e /admin/metrics (limite de variaveis do D1)

## [0.19.0] - 2026-08-12

### Adicionado
- B7 parte 2 (fase 2) — GET /admin/tasks e GET /admin/metrics cortam pro D1

## [0.18.2] - 2026-08-12

### Corrigido
- restaura o tratamento visual de marca (gradiente/sombra) perdido na Fase F1

## [0.18.1] - 2026-08-12

### Corrigido
- usa .batch() do D1 pra evitar estouro de subrequests no backfill de assignees

## [0.18.0] - 2026-08-12

### Adicionado
- B7 parte 2 (fase 1) — tabela chamado_assignees, so escrita/backfill

## [0.17.0] - 2026-08-12

### Adicionado
- permite tipo/setor nulos no D1 e migra os 12 chamados restantes

## [0.16.0] - 2026-08-12

### Adicionado
- Fase B7 (parte 1) — espelho D1 nas escritas + leitura de /api/my-tasks pelo D1

## [0.15.0] - 2026-08-12

### Adicionado
- Fase F5 (parte 1) — build MPA (admin.html+index.html) e pipeline de deploy do frontend

## [0.14.0] - 2026-08-11

### Adicionado
- Fase F4.5 do roadmap — anexo, push notifications e PWA/Service Worker no app dos solicitantes em React

## [0.13.0] - 2026-08-11

### Adicionado
- Fase F4 do roadmap — app dos solicitantes em React (login, abrir chamado, meus chamados)

## [0.12.0] - 2026-08-11

### Adicionado
- Fase F3 do roadmap — Dashboard em React (GET /admin/metrics)

## [0.11.0] - 2026-08-11

### Adicionado
- Fase F2 do roadmap — Painel de Gestao em React (Quadro/Tabela/modal)

## [0.10.0] - 2026-08-11

### Adicionado
- Fase F1 do roadmap — setup do front-end React (Vite+TS+Tailwind+shadcn)

## [0.9.0] - 2026-08-11

### Adicionado
- Fase B6 do roadmap — runner unico de testes + package.json (npm test)

## [0.8.0] - 2026-08-11

### Adicionado
- Fase B5 do roadmap — automacao de SLA/push embutida pro D1

## [0.7.0] - 2026-08-11

### Adicionado
- Fase B4 do roadmap — camada de anexos R2, sem ligar em nenhuma rota

## [0.6.0] - 2026-08-11

### Adicionado
- Fase B3 do roadmap — rota de migracao de historico pro D1

## [0.5.0] - 2026-08-11

### Adicionado
- Fase B2 do roadmap — camada de dados D1, rodando ao lado da ClickUp

## [0.4.0] - 2026-08-10

### Adicionado
- rodape no canto inferior esquerdo do painel de admin
- pipeline de deploy automatizado do Worker via Wrangler + GitHub Actions
- arrastar-e-soltar no Quadro, cor real da ClickUp e descricao no modal
- sidebar de navegacao recolhivel, separa Gestao de Dashboard
- Quadro como visao padrao e filtros aplicando automaticamente
- quadro Kanban, tabela agrupada por status e chips visuais no painel de admin
- painel de admin passa a mutar chamados (status/solucao/operador)
- busca, paginacao, exportacao CSV e grafico de SLA no painel de admin (fase 3 parcial)
- frontend do painel de admin - admin.html/admin.js (fase 2)
- endpoints de admin GET /admin/tasks e GET /admin/metrics (painel de admin, fase 1)
- endpoint de admin pra listar quem ja tem senha cadastrada
- login com senha — ninguem mais ve chamado de outro solicitante
- define prazo padrao de finalizacao por prioridade no Worker
- adiciona favicon com o logo do ISV, invertido pra contrastar com fundo escuro
- busca lista de solicitantes direto da ClickUp, sem mais array fixo
- mapeia orderindex do campo SOLICITANTE via API do ClickUp
- popup WhatsApp apos abertura de chamado
- botao WhatsApp com mensagem pre-preenchida em cada chamado
- notification deep-link opens specific ticket (v0.1.7)
- real-time Web Push via Cloudflare Worker + ClickUp webhook (v0.1.6)
- add local browser notification system for status changes (v0.1.4)
- detail cards in Meus Chamados + centered tabs (v0.1.2)
- setup via link de convite, campo de chave oculto automaticamente
- PWA Chamados de TI integrado ao ClickUp

### Alterado
- remove coleta de e-mail no setup/configurações
- padroniza estrutura de pastas (css/ js/ assets/)
- Historico tab shows own tickets; remove ClickUp links (v0.1.3)

### Corrigido
- logout do app principal apagava o segredo do painel de admin
- painel de admin pedia o segredo de novo a qualquer falha + chamados sem auto-atualizar
- throttle de criacao de chamado usava expirationTtl:10, abaixo do minimo do KV
- service worker quebrava POST (Abrir Chamado) pra qualquer usuario
- gera novo par VAPID (o antigo foi apagado por engano hoje) + .gitignore
- adiciona keep_vars=true no wrangler.toml (incidente VAPID)
- corrige achados do revisor sobre o painel de admin (fase 4 + quadro)
- mostra minutos junto com as horas no prazo restante ("em 3h 59min")
- login sempre abre em "Novo Chamado", não na última aba visitada
- corrige nomes trocados de solicitante e torna orderindex local permanente
- corrige WhatsApp do operador de TI e bump de versão pra invalidar cache; adiciona testes unitários
- remove tela de código de acesso, hardcoda chave do ClickUp temporariamente
- ocultar scrollbar no html e body (raiz da pagina)
- ocultar scrollbar visualmente mantendo scroll funcional
- scrollbar-gutter stable para evitar deslocamento de layout entre abas
- suppress duplicate local notification when Web Push active (v0.1.8)
- smarter polling + notification banner re-prompt after 24h (v0.1.5)
- prevent email line break in detail card meta grid (v0.1.3)
- use server-side ClickUp filter for Meus Chamados (v0.1.1)
- solicitante fixo ao usuario logado, corrige filtro meus chamados
- mover rodape para dentro do div app
- corrigir validacao de chave quando campo removido do DOM
- versao 0.1.0, padrao APP_VERSION + meta + rodape
- forcar atualizacao de cache e remover campo de chave quando ja configurado


