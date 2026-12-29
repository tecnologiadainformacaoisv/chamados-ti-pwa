-- Schema do banco Cloudflare D1 (chamados-ti-db) — Fase B2 do roadmap de
-- modernização (ver CLAUDE.md, "Decisões técnicas tomadas" e a seção do
-- roadmap). Espelha os campos que hoje vivem como custom fields na ClickUp
-- (ver FIELD_IDS em app.js / push-worker.js) — mas com nomes de coluna
-- diretos, sem a indireção de orderindex que a ClickUp exige.
--
-- ⚠️ Só schema — nenhuma rota do Worker lê/escreve aqui ainda. A ClickUp
-- continua sendo 100% a fonte de verdade em produção. Ver a camada de acesso
-- (funções d1*) em push-worker.js e os testes em tests/d1-layer.test.js.
--
-- Aplicado no banco real via API da Cloudflare em 2026-08-11 (ver histórico
-- de comandos/commit desse dia). Para reaplicar do zero num banco novo:
--   wrangler d1 execute chamados-ti-db --remote --file=d1/schema.sql

CREATE TABLE IF NOT EXISTS chamados (
  id            TEXT PRIMARY KEY,   -- gerado pela aplicação (crypto.randomUUID()), não é o task_id da ClickUp
  name          TEXT NOT NULL,      -- título curto do chamado
  description   TEXT,               -- detalhes adicionais (opcional)
  status        TEXT NOT NULL CHECK (status IN ('aberto', 'em atendimento', 'pendente', 'encerrado')),
  priority      INTEGER NOT NULL CHECK (priority IN (1, 2, 3)),  -- 1 Urgente, 2 Alta, 3 Normal — nunca "Baixa" (regra de negócio)
  tipo          INTEGER,             -- orderindex em TIPOS (app.js); NULL = campo ausente na
                                      -- ClickUp (12 chamados bem antigos, sem custom_fields
                                      -- nenhum preenchido — ver CLAUDE.md "Fase B7")
  setor         INTEGER,             -- orderindex em SETORES (app.js); mesma observação do tipo
  solicitante   TEXT NOT NULL,      -- nome de quem abriu — sempre resolvido da sessão no servidor, nunca do cliente
  email         TEXT,
  solucao       TEXT,
  assignee_id   INTEGER,            -- id do operador (OPERADORES em app.js); NULL = sem atribuição
  due_date      INTEGER,            -- epoch ms — prazo de SLA (aceitação ou finalização, conforme status)
  date_created  INTEGER NOT NULL,   -- epoch ms
  date_closed   INTEGER,            -- epoch ms — preenchido só quando status vira "encerrado"
  start_date    INTEGER,            -- epoch ms — preenchido quando status vira "em atendimento" (início da fase de finalização do SLA)
  created_at    INTEGER NOT NULL,   -- epoch ms — bookkeeping interno (quando a linha foi inserida neste banco)
  updated_at    INTEGER NOT NULL,   -- epoch ms — bookkeeping interno (última mutação)
  nota          INTEGER,            -- 2026-09-21, pedido do usuário: nota de satisfação (1-5)
                                      -- que o solicitante dá ao próprio chamado depois de
                                      -- encerrado. NULL = ainda não avaliado. Em produção,
                                      -- adicionada via `ALTER TABLE` (ver
                                      -- POST /admin/migrate-schema-chamados-nota) numa tabela
                                      -- que já existia — este CREATE TABLE só importa pra um
                                      -- banco novo do zero.
  numero        INTEGER,            -- 2026-11-11: número sequencial legível ("#0142") pra citar o
                                      -- chamado por telefone/WhatsApp (o id é UUID). Atribuído no
                                      -- INSERT (MAX+1). Em produção, via
                                      -- POST /admin/migrate-schema-chamados-numero.
  equipamento_id TEXT                 -- 2026-11-23: equipamento (tabela `equipamentos`) a que o chamado
                                      -- se refere; NULL = sem vínculo (opcional). Sem FOREIGN KEY, como
                                      -- o resto. Em produção, via POST /admin/migrate-schema-equipamentos.
);

-- Índices nos mesmos campos que /admin/tasks já filtra hoje (status, setor, tipo,
-- operador, solicitante) — mantém a busca rápida mesmo com volume maior que hoje.
CREATE INDEX IF NOT EXISTS idx_chamados_status      ON chamados (status);
CREATE INDEX IF NOT EXISTS idx_chamados_setor       ON chamados (setor);
CREATE INDEX IF NOT EXISTS idx_chamados_tipo        ON chamados (tipo);
CREATE INDEX IF NOT EXISTS idx_chamados_assignee    ON chamados (assignee_id);
CREATE INDEX IF NOT EXISTS idx_chamados_solicitante ON chamados (solicitante);
CREATE INDEX IF NOT EXISTS idx_chamados_date_created ON chamados (date_created);

-- Suporte a múltiplos operadores por chamado (B7 parte 2, fase 1 — 2026-08-12).
-- A coluna chamados.assignee_id continua existindo e sendo mantida (primeiro
-- operador, usada hoje por GET /api/my-tasks via d1RowToTaskShape) — esta tabela é
-- a fonte completa, N-pra-N, igual assignees[] da ClickUp. Só ADIÇÃO: nenhuma rota
-- lê daqui ainda (isso é a fase 2, quando GET /admin/tasks e GET /admin/metrics
-- cortarem pro D1 — hoje continuam lendo da ClickUp de propósito).
-- Sem FOREIGN KEY de propósito (chamado_id "se relaciona" com chamados.id só por
-- convenção, sem constraint de verdade) — node:sqlite e possivelmente o D1 real têm
-- `foreign_keys` ligado por padrão, e isso bloquearia qualquer migração futura que
-- precise recriar a tabela `chamados` (ver POST /admin/migrate-schema-nullable-tipo-
-- setor, que já faz exatamente isso). Sem cascade/delete de chamado no app hoje, então
-- não há necessidade real de enforcement aqui.
CREATE TABLE IF NOT EXISTS chamado_assignees (
  chamado_id  TEXT NOT NULL,
  assignee_id INTEGER NOT NULL,
  PRIMARY KEY (chamado_id, assignee_id)
);
CREATE INDEX IF NOT EXISTS idx_chamado_assignees_assignee ON chamado_assignees (assignee_id);

-- Lista de solicitantes (Fase M1 da migração de saída da ClickUp, 2026-08-13) — até
-- aqui essa lista só existia como um custom field dropdown dentro da própria ClickUp
-- (SOLICITANTE_FIELD_ID); o boot inteiro do app dos solicitantes travava
-- (state = "boot-error") se aquele endpoint falhasse. Nome é a chave primária de
-- propósito — é o mesmo valor usado em `chamados.solicitante` e nas chaves de sessão/
-- senha no KV (`auth_<nome>`), sem indireção de id/orderindex nenhuma (diferente da
-- ClickUp, que exigia orderindex). `ativo` desativa em vez de apagar — chamados
-- antigos continuam referenciando o nome pelo histórico, mesmo que a pessoa não
-- trabalhe mais aqui; só para de aparecer no dropdown de login/gestão.
-- `email` (2026-09-16, pedido da diretoria: login por e-mail em vez de escolher o
-- próprio nome numa lista) — nullable de propósito (nasce vazio; a TI preenche a
-- lista real depois, ver POST /admin/solicitantes/emails/bulk); índice único
-- PARCIAL (só valida unicidade quando preenchido) permite múltiplos NULL sem
-- conflito. Em produção, essa coluna foi adicionada via `ALTER TABLE` (ver
-- POST /admin/migrate-schema-solicitantes-email) numa tabela que já existia — este
-- CREATE TABLE só importa pra um banco novo do zero.
-- `origem`/`telefone` (2026-09-17, pedido do usuário: "os chamados tbm estao sendo
-- usados de forma externa... recebemos um chamado com a identificacao outros e nem
-- sabemos de onde veio") — até aqui, quem não estava na lista pré-aprovada pela TI
-- não tinha como logar de jeito nenhum; na prática isso empurrou todo mundo externo
-- pra uma conta única compartilhada ("Outros"), misturando chamados de gente
-- diferente sob a mesma identidade — o problema que a diretoria queria evitar com o
-- login por e-mail (2026-09-16) voltou pela porta dos fundos. `origem` distingue
-- 'interno' (cadastrado pela TI, e-mail @institutosaovicente.com.br obrigatório) de
-- 'externo' (autocadastro via POST /auth/register-externo, e-mail de qualquer
-- domínio, name+email digitados pela própria pessoa) — ver handleRegisterExterno.
-- `telefone` só é preenchido no fluxo externo (ajuda a TI a identificar/contatar
-- alguém que a TI nunca cadastrou). Em produção, adicionadas via `ALTER TABLE` (ver
-- POST /admin/migrate-schema-solicitantes-origem) numa tabela que já existia.
CREATE TABLE IF NOT EXISTS solicitantes (
  name       TEXT PRIMARY KEY,
  email      TEXT,
  ativo      INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  origem     TEXT NOT NULL DEFAULT 'interno',
  telefone   TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_solicitantes_email ON solicitantes (email) WHERE email IS NOT NULL;

-- Anexos (Fase M2 da migração de saída da ClickUp, 2026-08-13) — até aqui, todo anexo
-- de chamado morava só na ClickUp (upload direto pra lá, URL pública dela usada direto
-- no <img>/<a> do frontend). `id` é gerado pela aplicação (crypto.randomUUID(), igual
-- chamados.id) — é o que o cliente usa em `GET /api/anexos/:id`, nunca a `r2_key` bruta
-- (não expõe o formato interno da key do bucket). `chamado_id` aponta pro id do
-- chamado (hoje ainda o task_id da ClickUp, até a Fase M3 trocar pra UUID nativo) — sem
-- FOREIGN KEY de propósito, mesmo motivo de chamado_assignees (foreign_keys ligado por
-- padrão no D1/node:sqlite bloquearia recriar a tabela chamados no futuro).
CREATE TABLE IF NOT EXISTS chamado_anexos (
  id           TEXT PRIMARY KEY,
  chamado_id   TEXT NOT NULL,
  r2_key       TEXT NOT NULL,
  filename     TEXT,
  content_type TEXT,
  size         INTEGER,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chamado_anexos_chamado ON chamado_anexos (chamado_id);

-- Histórico + comentários por chamado (Fase B do roadmap pós-MVP-visual, 2026-08-14)
-- — maior lacuna identificada comparando com a ClickUp: até aqui só existia 1 campo
-- "solucao" (sobrescrito, sem log de quem mudou o quê nem espaço pra nota interna da
-- TI). Uma tabela só, timeline unificada (eventos automáticos + notas manuais),
-- ordenada por created_at — é exatamente o conceito já validado no Artifact do MVP
-- visual (drawer de detalhe, linha do tempo misturando os dois tipos.
-- `tipo='nota'`: autor/texto preenchidos (autor é um dos OPERADORES — sem login por
-- pessoa no admin, só ADMIN_SECRET compartilhado, então quem escreve PRECISA se
-- identificar manualmente, não tem sessão pra inferir). `tipo='status'`/`'operador'`:
-- de_valor/para_valor preenchidos, autor/texto nulos — gravados automaticamente por
-- handleAdminUpdateTask (e pela rota de ação em lote), nunca pelo cliente direto.
-- Sem FOREIGN KEY, mesmo motivo de chamado_assignees/chamado_anexos acima.
CREATE TABLE IF NOT EXISTS chamado_eventos (
  id         TEXT PRIMARY KEY,
  chamado_id TEXT NOT NULL,
  tipo       TEXT NOT NULL CHECK (tipo IN ('nota', 'status', 'operador')),
  autor      TEXT,
  texto      TEXT,
  de_valor   TEXT,
  para_valor TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chamado_eventos_chamado ON chamado_eventos (chamado_id, created_at);

-- Presença (2026-11-17): último sinal de vida (heartbeat) de cada ABA de cada solicitante.
-- O Worker também cria esta tabela sozinho na primeira escrita (ver handlePresence).
CREATE TABLE IF NOT EXISTS presenca_abas (
  name      TEXT NOT NULL,
  tab_id    TEXT NOT NULL,
  last_seen INTEGER NOT NULL,
  ts        INTEGER NOT NULL DEFAULT 0,
  visivel   INTEGER NOT NULL DEFAULT 1,
  saiu      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (name, tab_id)
);

-- Inventário de equipamentos (2026-11-23, ideia do estudo do OS800): o que a TI mantém e onde está.
-- `ativo = 0` tira da lista sem perder o histórico dos chamados ligados a ele.
-- Sem FOREIGN KEY (ver nota de chamado_assignees).
CREATE TABLE IF NOT EXISTS equipamentos (
  id           TEXT PRIMARY KEY,                 -- crypto.randomUUID()
  tombamento   TEXT,                             -- etiqueta (ex.: "F 0123"); único quando preenchido
  tipo         TEXT NOT NULL,                    -- impressora | computador | monitor | notebook | servidor | rede | nobreak | scanner | outro
  marca        TEXT,
  modelo       TEXT,
  numero_serie TEXT,
  origem       TEXT NOT NULL DEFAULT 'patrimonio', -- patrimonio | locado
  fornecedor   TEXT,                             -- quando locado
  setor        INTEGER,                          -- orderindex em SETORES
  local        TEXT,                             -- texto livre ("Sala 3, mesa 2")
  ip           TEXT,                             -- IPv4 na rede interna (impressoras: consulta de toner pelo agente)
  status       TEXT NOT NULL DEFAULT 'ativo',    -- ativo | manutencao | reserva | baixado
  observacao   TEXT,
  ativo        INTEGER NOT NULL DEFAULT 1,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  -- 2026-12-29: campos da planilha de controle da TI (o Worker acrescenta sozinho em banco antigo).
  identificacao     TEXT,                        -- nome que a TI dá à máquina
  responsavel       TEXT,                        -- quem usa; preenchido = equipamento de uso pessoal
  responsavel_email TEXT,                        -- minúsculas; só essa pessoa vê o item ao abrir chamado
  anydesk           TEXT,                        -- só dígitos; nunca sai em /api/equipamentos
  hostname          TEXT,
  configuracao      TEXT,                        -- processador / memória / disco
  so                TEXT,
  office            TEXT,
  municipio         TEXT,
  ambiente          TEXT,                        -- interno | externo
  padronizado       INTEGER,                     -- 1 | 0 | NULL (não informado)
  inventariado_em   INTEGER,                     -- epoch ms
  pessoas           TEXT                         -- JSON com ids de colaboradores (quem usa); nome, e-mail, setor e município são cópia da ficha
);
-- Histórico de mudanças do equipamento (situação, setor, local, responsável, cadastro e remoção).
CREATE TABLE IF NOT EXISTS equipamento_eventos (
  id             TEXT PRIMARY KEY,
  equipamento_id TEXT NOT NULL,
  campo          TEXT NOT NULL,                  -- cadastro | status | setor | local | responsavel | ativo
  de_valor       TEXT,
  para_valor     TEXT,
  autor          TEXT,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_equipamento_eventos ON equipamento_eventos (equipamento_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_equipamentos_tombamento ON equipamentos (tombamento) WHERE tombamento IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_equipamentos_tipo   ON equipamentos (tipo);
CREATE INDEX IF NOT EXISTS idx_chamados_equipamento ON chamados (equipamento_id);

-- Toners (2026-11-23, ideia do estudo do OS800): cada toner é de UMA impressora (equipamentos.tipo =
-- 'impressora'); cada troca/recarga vira uma linha em toner_recargas, e o ciclo médio sai da diferença
-- entre recargas seguidas (a situação crítico/atenção/ok é calculada no cliente). Sem FOREIGN KEY.
CREATE TABLE IF NOT EXISTS toners (
  id                 TEXT PRIMARY KEY,
  equipamento_id     TEXT NOT NULL,
  codigo             TEXT NOT NULL,                 -- código do fabricante (ex.: "TN-1060")
  cor                TEXT NOT NULL DEFAULT 'preto', -- preto | ciano | magenta | amarelo
  capacidade_paginas INTEGER,
  ciclo_dias_padrao  INTEGER,                       -- usado enquanto não houver 2 recargas
  observacao         TEXT,
  nivel_percentual   INTEGER,                       -- 0-100, lido da impressora pelo agente (NULL = nunca lido)
  nivel_lido_em      INTEGER,                       -- epoch ms (hora do servidor) da última leitura
  ativo              INTEGER NOT NULL DEFAULT 1,
  created_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_toners_equipamento ON toners (equipamento_id);
CREATE TABLE IF NOT EXISTS toner_recargas (
  id         TEXT PRIMARY KEY,
  toner_id   TEXT NOT NULL,
  feita_em   INTEGER NOT NULL,
  autor      TEXT,
  observacao TEXT
);
CREATE INDEX IF NOT EXISTS idx_toner_recargas_toner ON toner_recargas (toner_id, feita_em);

-- Uma impressora não tem dois toners ativos da mesma cor (duplo clique ou edição que repetiria a cor).
CREATE UNIQUE INDEX IF NOT EXISTS idx_toners_equip_cor_ativo ON toners (equipamento_id, cor) WHERE ativo = 1;

-- Avaliação mensal da TI (2026-11-25, ideia do estudo do OS800): cada solicitante avalia a TI uma vez por mês
-- (6 notas de 1 a 5 e uma recomendação de 0 a 10). Reenviar no mesmo mês sobrescreve. Complementa a nota por
-- chamado (chamados.nota). O Worker também cria esta tabela sozinho no primeiro uso.
CREATE TABLE IF NOT EXISTS avaliacoes_mensais (
  solicitante TEXT NOT NULL,
  competencia TEXT NOT NULL,          -- 'AAAA-MM' (mês de Fortaleza)
  respostas   TEXT NOT NULL,          -- JSON: { tempo_resposta, primeiro_atendimento, conhecimento, cordialidade, equipamentos, comunicacao, recomendacao }
  comentario  TEXT,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (solicitante, competencia)
);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_mensais_competencia ON avaliacoes_mensais (competencia);

-- Solicitações (2026-11-25, ideia do estudo do OS800): pedido de equipamento, material, peça ou autorização, com
-- andamento Pendente → Em análise → Aprovado → A caminho → Entregue (ou Rejeitado). O Worker também cria estas
-- tabelas sozinho no primeiro uso. Sem FOREIGN KEY (ver nota de chamado_assignees).
CREATE TABLE IF NOT EXISTS solicitacoes (
  id              TEXT PRIMARY KEY,
  numero          INTEGER,                         -- sequencial legível, calculado no INSERT (MAX+1)
  categoria       TEXT NOT NULL,                   -- equipamento | material | peca | autorizacao
  item            TEXT NOT NULL,
  quantidade      INTEGER NOT NULL DEFAULT 1,
  justificativa   TEXT NOT NULL,
  solicitante     TEXT NOT NULL,                   -- nome (mesma chave de solicitantes.name), sempre da sessão
  setor           INTEGER,                         -- orderindex em SETORES (opcional)
  status          TEXT NOT NULL DEFAULT 'pendente',-- pendente | em_analise | aprovado | em_transito | entregue | rejeitado
  nota_ti         TEXT,                            -- último recado da TI (quem pediu lê)
  motivo_rejeicao TEXT,                            -- só preenchido enquanto status = rejeitado
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_solicitacoes_status ON solicitacoes (status);
CREATE INDEX IF NOT EXISTS idx_solicitacoes_solicitante ON solicitacoes (solicitante, created_at);
CREATE TABLE IF NOT EXISTS solicitacao_eventos (
  id             TEXT PRIMARY KEY,
  solicitacao_id TEXT NOT NULL,
  de_status      TEXT,
  para_status    TEXT NOT NULL,
  autor          TEXT,
  texto          TEXT,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_solicitacao_eventos ON solicitacao_eventos (solicitacao_id, created_at);

-- Nomes de exibição dos operadores (fora do código, que é público). Preenchida por POST /admin/operadores.
CREATE TABLE IF NOT EXISTS operadores (
  id   INTEGER PRIMARY KEY,   -- id do operador (o mesmo de OPERADOR_IDS no Worker)
  nome TEXT NOT NULL
);

-- Controle de Acessos (2026-12-29): pessoas e contas de setor, só para admin. Sem senha nem credencial.
-- O Worker também cria no primeiro uso.
CREATE TABLE IF NOT EXISTS colaboradores (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, tipo TEXT NOT NULL DEFAULT 'colaborador', email TEXT, cargo TEXT, grau TEXT,
  setor TEXT, ambiente TEXT, gmail TEXT, telefone TEXT, titan_situacao TEXT, titan_nivel INTEGER, omie_usuario TEXT,
  omie_situacao TEXT, omie_grupo TEXT, observacao TEXT, desligado_em INTEGER, rev_titan_em INTEGER, rev_omie_em INTEGER,
  rev_chamados_em INTEGER, rev_equipamento_em INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  titular_id TEXT, unidade TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS idx_colaboradores_email ON colaboradores (email) WHERE email IS NOT NULL;
CREATE TABLE IF NOT EXISTS colaborador_eventos (
  id TEXT PRIMARY KEY, colaborador_id TEXT NOT NULL, campo TEXT NOT NULL, de_valor TEXT, para_valor TEXT,
  autor TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_colaborador_eventos ON colaborador_eventos (colaborador_id, created_at);
