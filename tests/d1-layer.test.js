'use strict';
// Testes da camada de dados D1 (Fase B2 do roadmap — ver push-worker.js, seção
// "CAMADA DE DADOS — CLOUDFLARE D1"). Sem dependências: usa node:sqlite (nativo,
// experimental desde o Node 22) rodando o MESMO schema real (d1/schema.sql) num
// banco em memória, envolvido por um adaptador fino que imita a interface do
// binding D1 da Cloudflare (prepare().bind().run()/.first()/.all()) — as funções
// testadas aqui são as mesmas que rodam contra o D1 de verdade, só trocando o
// motor SQLite por trás. Rodar com `node tests/d1-layer.test.js`.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { pathToFileURL } = require('url');
const { DatabaseSync } = require('node:sqlite');

function makeD1FromSqlite(db) {
  return {
    prepare(sql) {
      let boundParams = [];
      const stmt = {
        bind(...params) { boundParams = params; return stmt; },
        async run() {
          const info = db.prepare(sql).run(...boundParams);
          return { success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid } };
        },
        async first() {
          const row = db.prepare(sql).get(...boundParams);
          return row === undefined ? null : row;
        },
        async all() {
          const results = db.prepare(sql).all(...boundParams);
          return { results, success: true };
        },
        _sql: sql,
        _params: () => boundParams,
      };
      return stmt;
    },
    // Suporte a múltiplos operadores (B7 parte 2, fase 1) — .batch() do binding D1 real
    // manda N statements num round-trip só (1 subrequest, não N). O achado de produção
    // que motivou isso: `POST /admin/migrate-d1` estourava o teto de subrequests por
    // invocação do Worker (~1000 no plano pago) fazendo DELETE+INSERT sequencial por
    // chamado — ver comentário em d1SetAssignees em push-worker.js.
    async batch(statements) {
      const results = [];
      for (const stmt of statements) {
        results.push(await db.prepare(stmt._sql).run(...stmt._params()));
      }
      return results.map(info => ({ success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid } }));
    },
  };
}

function freshEnv() {
  const db = new DatabaseSync(':memory:');
  const schemaSql = fs.readFileSync(path.join(__dirname, '..', 'd1', 'schema.sql'), 'utf8');
  // node:sqlite .exec() roda múltiplas statements separadas por ; de uma vez — mesmo
  // arquivo que é aplicado no D1 real via `wrangler d1 execute --file=d1/schema.sql`.
  db.exec(schemaSql);
  return { CHAMADOS_DB: makeD1FromSqlite(db) };
}

// Mock simples de KV (Map em memória) — só pros testes de d1TransitionStatus (Fase B5),
// que usa env.SUBSCRIPTIONS pra guardar a pausa de SLA e a inscrição de push.
function makeMockKV() {
  const store = new Map();
  return {
    get: async k => (store.has(k) ? store.get(k) : null),
    put: async (k, v) => { store.set(k, v); },
    delete: async k => store.delete(k),
  };
}

function freshEnvComAutomacao(vapidPrivateJwk) {
  return { ...freshEnv(), SUBSCRIPTIONS: makeMockKV(), CLICKUP_API_KEY: 'fake', VAPID_PRIVATE_JWK: vapidPrivateJwk };
}

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok  - ${name}`); }
  catch (err) { failed++; console.log(`FAIL  - ${name}\n        ${err.message}`); }
}

(async () => {
  const workerPath = pathToFileURL(path.join(__dirname, '..', 'push-worker.js')).href;
  const { d1CreateChamado, d1GetChamado, d1ListChamados, d1UpdateChamado, d1GetMetrics, d1TransitionStatus, d1SetAssignees, d1LogEvento, d1CreateEvento, d1ListEventos } = await import(workerPath);

  const baseChamado = {
    name: 'Notebook não liga', tipo: 0, setor: 1, solicitante: 'Michael Vasconcelos',
    priority: 1, due_date: Date.now() + 3600000,
  };

  // Par VAPID descartável só pra createVapidJwt (dentro de sendWebPush, chamada por
  // d1TransitionStatus) não falhar ao assinar — mesma técnica usada nesta sessão pra
  // gerar o par VAPID real do projeto (crypto.subtle nativo, sem dependência nova).
  const vapidKeyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const vapidPrivateJwk = JSON.stringify(await crypto.subtle.exportKey('jwk', vapidKeyPair.privateKey));

  // Mock de fetch só pro endpoint de push em si (sendWebPush) — nunca toca rede real.
  // Fase M5 (2026-08-13): d1TransitionStatus parou de resolver a inscrição via
  // getSolicitanteMaps/GET-field da ClickUp — lê `usub_<nome>` direto do KV agora, sem
  // fetch nenhum envolvido nessa parte.
  let lastPushCall = null;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    if (u.startsWith('https://fake-push-endpoint.test/')) {
      lastPushCall = { url: u, headers: opts.headers, body: opts.body };
      if (u.endsWith('/falha')) return new Response('endpoint fora do ar', { status: 410 });
      return new Response('', { status: 201 });
    }
    return realFetch(url, opts);
  };

  console.log('--- criar / buscar ---');
  await test('cria chamado com defaults certos (status aberto, date_closed/start_date null)', async () => {
    const env = freshEnv();
    const row = await d1CreateChamado(env, baseChamado);
    assert.ok(row.id, 'devia gerar um id');
    assert.strictEqual(row.status, 'aberto');
    assert.strictEqual(row.date_closed, null);
    assert.strictEqual(row.start_date, null);
    assert.strictEqual(row.name, baseChamado.name);
    assert.strictEqual(row.solicitante, baseChamado.solicitante);
    assert.ok(row.date_created > 0 && row.created_at === row.date_created && row.updated_at === row.date_created);
  });

  await test('status inválido na criação lança erro (não grava linha nenhuma)', async () => {
    const env = freshEnv();
    await assert.rejects(() => d1CreateChamado(env, { ...baseChamado, status: 'em revisao' }));
    const { results } = await env.CHAMADOS_DB.prepare('SELECT * FROM chamados').all();
    assert.strictEqual(results.length, 0);
  });

  await test('busca por id existente devolve o registro; id inexistente devolve null', async () => {
    const env = freshEnv();
    const created = await d1CreateChamado(env, baseChamado);
    const found = await d1GetChamado(env, created.id);
    assert.strictEqual(found.name, baseChamado.name);
    const notFound = await d1GetChamado(env, 'id-que-nao-existe');
    assert.strictEqual(notFound, null);
  });

  // Achado do revisor (2026-08-12): d1CreateChamado só aceitava 1 assignee_id — quem
  // um dia ligar essa função a um handler real reintroduziria silenciosamente a mesma
  // limitação de 1-operador-só que a B7 parte 2 corrigiu em mapClickUpTaskToD1/
  // d1MigrateChamado. Agora aceita `assignee_ids` (array completo), mesmo padrão.
  await test('aceita assignee_ids (array completo) e sincroniza a tabela de junção, não só o primeiro', async () => {
    const env = freshEnv();
    const created = await d1CreateChamado(env, { ...baseChamado, assignee_ids: [170628721, 200498355] });
    assert.strictEqual(created.assignee_id, null, 'assignee_id não foi passado — a coluna fica null, só assignee_ids alimenta a junção');
    const list = await d1ListChamados(env, { assigneeId: 200498355 });
    assert.strictEqual(list.length, 1, 'deveria achar pelo 2º operador também');
    const comArray = await d1ListChamados(env, { withAssignees: true });
    assert.deepStrictEqual(comArray[0].assignee_ids.sort(), [170628721, 200498355]);
  });

  console.log('--- listar com filtros ---');
  async function seedTresChamados(env) {
    const a = await d1CreateChamado(env, { ...baseChamado, name: 'A', solicitante: 'Ariele Santo', setor: 0, tipo: 1, status: 'aberto' });
    await new Promise(r => setTimeout(r, 2)); // garante date_created diferente pra testar ORDER BY
    const b = await d1CreateChamado(env, { ...baseChamado, name: 'B', solicitante: 'Michael Vasconcelos', setor: 1, tipo: 0, status: 'em atendimento', assignee_id: 170628721 });
    await new Promise(r => setTimeout(r, 2));
    const c = await d1CreateChamado(env, { ...baseChamado, name: 'C', solicitante: 'Michael Vasconcelos', setor: 1, tipo: 0, status: 'encerrado', assignee_id: 200498355 });
    return { a, b, c };
  }

  await test('lista sem filtro devolve todos, mais recente primeiro', async () => {
    const env = freshEnv();
    const { a, b, c } = await seedTresChamados(env);
    const list = await d1ListChamados(env);
    assert.strictEqual(list.length, 3);
    assert.deepStrictEqual(list.map(t => t.id), [c.id, b.id, a.id]);
  });

  await test('filtro por status', async () => {
    const env = freshEnv();
    await seedTresChamados(env);
    const list = await d1ListChamados(env, { status: 'em atendimento' });
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].name, 'B');
  });

  await test('filtro por setor + tipo juntos (AND, não OR)', async () => {
    const env = freshEnv();
    await seedTresChamados(env);
    const list = await d1ListChamados(env, { setor: 1, tipo: 0 });
    assert.strictEqual(list.length, 2); // B e C
  });

  await test('filtro por operador (assigneeId)', async () => {
    const env = freshEnv();
    await seedTresChamados(env);
    const list = await d1ListChamados(env, { assigneeId: 170628721 });
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].name, 'B');
  });

  await test('filtro por solicitante', async () => {
    const env = freshEnv();
    await seedTresChamados(env);
    const list = await d1ListChamados(env, { solicitante: 'Ariele Santo' });
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].name, 'A');
  });

  // 🛡️ Regressão real de produção (2026-08-12, B7 parte 2 fase 2): `withAssignees`
  // busca os assignees de todos os chamados retornados via `IN (...)` — com volume
  // real (454 chamados), a versão original mandava todos os ids numa query só e
  // estourava o limite de variáveis bindáveis do SQLite/D1 ("error code: 1101", 500
  // puro em produção). Corrigido com paginação em pedaços de 50 — este teste teria
  // pego isso antes do deploy (60 chamados > qualquer teto razoável de 1 pedaço só).
  await test('withAssignees não quebra com volume acima do tamanho de 1 lote (60 chamados)', async () => {
    const env = freshEnv();
    for (let i = 0; i < 60; i++) {
      await d1CreateChamado(env, { ...baseChamado, name: `Bulk ${i}`, assignee_id: 170628721 });
    }
    const list = await d1ListChamados(env, { withAssignees: true });
    assert.strictEqual(list.length, 60);
    assert.ok(list.every(row => Array.isArray(row.assignee_ids) && row.assignee_ids.includes(170628721)), 'todo chamado deveria ter o assignee_ids populado, mesmo fora do 1º pedaço de 50');
  });

  // Casos de borda do CHUNK=50 em d1GetAssigneesMap — exatamente no limite (não deveria
  // sobrar um pedaço vazio nem perder a última linha), logo depois do limite (2 pedaços
  // parelhos), e zero chamados (não deveria nem tentar montar a query).
  for (const qtd of [0, 50, 51, 100]) {
    await test(`withAssignees com exatamente ${qtd} chamados não perde nenhum na fronteira do lote`, async () => {
      const env = freshEnv();
      for (let i = 0; i < qtd; i++) {
        await d1CreateChamado(env, { ...baseChamado, name: `Fronteira ${i}`, assignee_id: 170628721 });
      }
      const list = await d1ListChamados(env, { withAssignees: true });
      assert.strictEqual(list.length, qtd);
      assert.ok(list.every(row => (row.assignee_ids || []).includes(170628721)));
    });
  }

  // Cenário exato que motivou a B7 parte 2: um chamado com 2+ operadores atribuídos —
  // filtrar pelo SEGUNDO (não o primeiro/assignee_id) tem que encontrar o chamado.
  // `d1CreateChamado` só grava 1 assignee_id (é a coluna única) — d1SetAssignees()
  // simula o que a migração/atualização real faz pra dar o 2º+ operador de verdade.
  await test('filtro por operador encontra o chamado mesmo quando ele é o 2º+ atribuído, não o primeiro', async () => {
    const env = freshEnv();
    const chamado = await d1CreateChamado(env, { ...baseChamado, name: 'Multi-operador', assignee_id: 170628721 });
    await d1SetAssignees(env, chamado.id, [170628721, 200498355]); // Operador A (1º) + Operador B (2º)

    const porPrimeiro  = await d1ListChamados(env, { assigneeId: 170628721 });
    const porSegundo   = await d1ListChamados(env, { assigneeId: 200498355 });
    assert.strictEqual(porPrimeiro.length, 1, 'deveria achar pelo 1º operador (comportamento de sempre)');
    assert.strictEqual(porSegundo.length, 1, 'deveria achar pelo 2º operador também — é isso que a B7 parte 2 corrigiu');
    assert.strictEqual(porPrimeiro[0].id, chamado.id);
    assert.strictEqual(porSegundo[0].id, chamado.id);

    const comAssignees = await d1ListChamados(env, { assigneeId: 200498355, withAssignees: true });
    assert.deepStrictEqual(comAssignees[0].assignee_ids.sort(), [170628721, 200498355].sort(), 'array completo deveria trazer os 2, não só o filtrado');
  });

  console.log('--- atualizar ---');
  await test('atualiza só o campo enviado (solucao) — não mexe em status/assignee', async () => {
    const env = freshEnv();
    const created = await d1CreateChamado(env, { ...baseChamado, assignee_id: 170628721 });
    const updated = await d1UpdateChamado(env, created.id, { solucao: 'Trocado o carregador' });
    assert.strictEqual(updated.solucao, 'Trocado o carregador');
    assert.strictEqual(updated.status, 'aberto');
    assert.strictEqual(updated.assignee_id, 170628721);
    assert.ok(updated.updated_at >= created.updated_at);
  });

  await test('atualizar status pra valor inválido lança erro', async () => {
    const env = freshEnv();
    const created = await d1CreateChamado(env, baseChamado);
    await assert.rejects(() => d1UpdateChamado(env, created.id, { status: 'em revisao' }));
  });

  await test('assigneeId: null remove a atribuição', async () => {
    const env = freshEnv();
    const created = await d1CreateChamado(env, { ...baseChamado, assignee_id: 170628721 });
    const updated = await d1UpdateChamado(env, created.id, { assigneeId: null });
    assert.strictEqual(updated.assignee_id, null);
  });

  await test('patch vazio devolve o registro sem alterar nada', async () => {
    const env = freshEnv();
    const created = await d1CreateChamado(env, baseChamado);
    const updated = await d1UpdateChamado(env, created.id, {});
    assert.strictEqual(updated.updated_at, created.updated_at);
  });

  console.log('--- métricas ---');
  await test('agrega total, porStatus, porTipo, porSetor corretamente', async () => {
    const env = freshEnv();
    await seedTresChamados(env);
    const m = await d1GetMetrics(env);
    assert.strictEqual(m.total, 3);
    assert.deepStrictEqual(m.porStatus, { aberto: 1, 'em atendimento': 1, encerrado: 1 });
    assert.deepStrictEqual(m.porTipo, { 1: 1, 0: 2 });
    assert.deepStrictEqual(m.porSetor, { 0: 1, 1: 2 });
  });

  await test('SLA: closed dentro do prazo conta em dentroDoSla, atrasado conta em atrasado', async () => {
    const env = freshEnv();
    // fechado 1min ANTES do prazo -> dentro do SLA
    const dentro = await d1CreateChamado(env, { ...baseChamado, status: 'encerrado', due_date: 1000000 });
    await d1UpdateChamado(env, dentro.id, { dateClosed: 940000 }); // due_date - 60000
    // fechado bem DEPOIS do prazo -> atrasado
    const atrasadoRow = await d1CreateChamado(env, { ...baseChamado, status: 'encerrado', due_date: 1000000 });
    await d1UpdateChamado(env, atrasadoRow.id, { dateClosed: 2000000 });

    const m = await d1GetMetrics(env);
    assert.strictEqual(m.sla.dentroDoSla, 1);
    assert.strictEqual(m.sla.atrasado, 1);
    assert.strictEqual(m.sla.dentroDoSlaPercent, 50);
  });

  await test('tempoMedioPorOperador: soma/conta certo pra encerrados com start_date e date_closed', async () => {
    const env = freshEnv();
    const t1 = await d1CreateChamado(env, { ...baseChamado, status: 'encerrado', assignee_id: 170628721 });
    await d1UpdateChamado(env, t1.id, { startDate: 1000, dateClosed: 1000 + 600000 }); // 10min
    const t2 = await d1CreateChamado(env, { ...baseChamado, status: 'encerrado', assignee_id: 170628721 });
    await d1UpdateChamado(env, t2.id, { startDate: 2000, dateClosed: 2000 + 1200000 }); // 20min

    const m = await d1GetMetrics(env);
    const dado = m.tempoMedioPorOperador['170628721'];
    assert.ok(dado, 'devia ter agregado o operador 170628721');
    assert.strictEqual(dado.totalChamados, 2);
    assert.strictEqual(dado.mediaMs, 900000); // média de 10min e 20min = 15min
  });

  await test('encerrado sem start_date/date_closed não entra na média (dado incompleto)', async () => {
    const env = freshEnv();
    await d1CreateChamado(env, { ...baseChamado, status: 'encerrado', assignee_id: 170628721 });
    const m = await d1GetMetrics(env);
    assert.strictEqual(m.tempoMedioPorOperador['170628721'], undefined);
  });

  async function registrarStatus(env, chamadoId, de, para, quando) {
    await env.CHAMADOS_DB.prepare(
      "INSERT INTO chamado_eventos (id, chamado_id, tipo, de_valor, para_valor, created_at) VALUES (?, ?, 'status', ?, ?, ?)"
    ).bind(`${chamadoId}-${quando}`, chamadoId, de, para, quando).run();
  }

  await test('SLA: pendente é medido quando entrou em espera, não agora', async () => {
    const env = freshEnv();
    const antes = await d1CreateChamado(env, { ...baseChamado, status: 'pendente', due_date: 5000 });
    await registrarStatus(env, antes.id, 'aberto', 'pendente', 4000); // parou antes do prazo
    const depois = await d1CreateChamado(env, { ...baseChamado, status: 'pendente', due_date: 5000 });
    await registrarStatus(env, depois.id, 'aberto', 'pendente', 6000); // já estava vencido
    await d1CreateChamado(env, { ...baseChamado, status: 'pendente', due_date: 5000 }); // sem registro

    const m = await d1GetMetrics(env);
    assert.strictEqual(m.sla.dentroDoSla, 1);
    assert.strictEqual(m.sla.atrasado, 1);
  });

  await test('tempo em atendimento soma os períodos e deixa a espera de fora', async () => {
    const env = freshEnv();
    const t = await d1CreateChamado(env, { ...baseChamado, status: 'encerrado', assignee_id: 170628721, due_date: 200000 });
    await registrarStatus(env, t.id, 'aberto', 'em atendimento', 1000);
    await registrarStatus(env, t.id, 'em atendimento', 'pendente', 4000);   // 3000
    await registrarStatus(env, t.id, 'pendente', 'em atendimento', 90000);
    await registrarStatus(env, t.id, 'em atendimento', 'encerrado', 92000); // 2000
    // datas gravadas no chamado só cobrem o último período
    await d1UpdateChamado(env, t.id, { startDate: 90000, dateClosed: 999999 });

    const m = await d1GetMetrics(env);
    assert.strictEqual(m.tempoMedioPorOperador['170628721'].mediaMs, 5000);
    assert.strictEqual(m.sla.dentroDoSla, 1, 'vale a hora do encerramento no histórico');
  });

  await test('histórico incompleto cai para as datas do chamado', async () => {
    const env = freshEnv();
    const t = await d1CreateChamado(env, { ...baseChamado, status: 'encerrado', assignee_id: 170628721 });
    await registrarStatus(env, t.id, 'em atendimento', 'encerrado', 9000); // entrou antes do registro de eventos
    await d1UpdateChamado(env, t.id, { startDate: 2000, dateClosed: 9000 });

    const m = await d1GetMetrics(env);
    assert.strictEqual(m.tempoMedioPorOperador['170628721'].mediaMs, 7000);
  });

  await test('histórico que não começa em "aberto" não é somado pela metade', async () => {
    const env = freshEnv();
    const t = await d1CreateChamado(env, { ...baseChamado, status: 'encerrado', assignee_id: 170628721 });
    await registrarStatus(env, t.id, 'pendente', 'em atendimento', 8000);
    await registrarStatus(env, t.id, 'em atendimento', 'encerrado', 9000);
    await d1UpdateChamado(env, t.id, { startDate: 2000, dateClosed: 9000 });

    const m = await d1GetMetrics(env);
    assert.strictEqual(m.tempoMedioPorOperador['170628721'].mediaMs, 7000);
  });

  // B7 parte 2, fase 2: chamado com 2+ operadores encerrado — cada um recebe a duração
  // INTEIRA (não dividida entre eles), mesma regra que a versão ClickUp-based sempre teve.
  await test('tempoMedioPorOperador: chamado com 2 assignees dá a duração inteira pra cada um, não dividida', async () => {
    const env = freshEnv();
    const t = await d1CreateChamado(env, { ...baseChamado, status: 'encerrado', assignee_id: 170628721 });
    await d1SetAssignees(env, t.id, [170628721, 200498355]);
    await d1UpdateChamado(env, t.id, { startDate: 1000, dateClosed: 1000 + 600000 }); // 10min

    const m = await d1GetMetrics(env);
    assert.strictEqual(m.tempoMedioPorOperador['170628721'].mediaMs, 600000, 'Operador A deveria receber os 10min inteiros');
    assert.strictEqual(m.tempoMedioPorOperador['200498355'].mediaMs, 600000, 'Operador B também deveria receber os 10min inteiros — não 5min cada');
    assert.strictEqual(m.tempoMedioPorOperador['170628721'].totalChamados, 1);
    assert.strictEqual(m.tempoMedioPorOperador['200498355'].totalChamados, 1);
  });

  // Mesma classe de bug do teste de withAssignees acima (estouro de variáveis bindáveis
  // do D1), mas pelo caminho de d1GetMetrics — >50 chamados ENCERRADOS com duração
  // válida é o que dispara a query em lote de d1GetAssigneesMap dentro de d1GetMetrics.
  await test('tempoMedioPorOperador não quebra com mais de 50 chamados encerrados (chunking em d1GetMetrics)', async () => {
    const env = freshEnv();
    for (let i = 0; i < 55; i++) {
      const t = await d1CreateChamado(env, { ...baseChamado, name: `Encerrado ${i}`, status: 'encerrado', assignee_id: 170628721 });
      await d1UpdateChamado(env, t.id, { startDate: 1000, dateClosed: 1000 + 60000 });
    }
    const m = await d1GetMetrics(env);
    assert.strictEqual(m.tempoMedioPorOperador['170628721'].totalChamados, 55);
  });

  // Fase A do roadmap pós-MVP-visual (2026-08-14): filtro de período opcional em
  // d1GetMetrics — date_created não é parametrizável em d1CreateChamado (sempre
  // Date.now()), então ajusta direto via SQL depois de criar, mesmo padrão já usado
  // nesta sessão pra start_date (ver CLAUDE.md, achado da feature de alerta de admin).
  await test('filtro de período (desde/ate) exclui chamados fora do intervalo', async () => {
    const env = freshEnv();
    const dentro = await d1CreateChamado(env, { ...baseChamado, name: 'Dentro do período' });
    await env.CHAMADOS_DB.prepare('UPDATE chamados SET date_created = ? WHERE id = ?').bind(1_000_000, dentro.id).run();
    const fora = await d1CreateChamado(env, { ...baseChamado, name: 'Fora do período' });
    await env.CHAMADOS_DB.prepare('UPDATE chamados SET date_created = ? WHERE id = ?').bind(5_000_000, fora.id).run();

    const m = await d1GetMetrics(env, { desde: 900_000, ate: 1_100_000 });
    assert.strictEqual(m.total, 1);
  });

  await test('satisfacao respeita o filtro de período (desde/ate)', async () => {
    const env = freshEnv();
    const a = await d1CreateChamado(env, { ...baseChamado, name: 'Nota 2 no período' });
    const b = await d1CreateChamado(env, { ...baseChamado, name: 'Nota 5 fora do período' });
    await env.CHAMADOS_DB.prepare('UPDATE chamados SET date_created = ?, nota = ? WHERE id = ?').bind(1_000_000, 2, a.id).run();
    await env.CHAMADOS_DB.prepare('UPDATE chamados SET date_created = ?, nota = ? WHERE id = ?').bind(5_000_000, 5, b.id).run();
    const noPeriodo = await d1GetMetrics(env, { desde: 900_000, ate: 1_100_000 });
    assert.deepStrictEqual(noPeriodo.satisfacao, { mediaNota: 2, totalAvaliacoes: 1 });
    const geral = await d1GetMetrics(env);
    assert.deepStrictEqual(geral.satisfacao, { mediaNota: 3.5, totalAvaliacoes: 2 });
  });

  await test('sem desde/ate, comportamento idêntico a antes (agregado geral)', async () => {
    const env = freshEnv();
    await seedTresChamados(env);
    const m = await d1GetMetrics(env);
    assert.strictEqual(m.total, 3);
  });

  await test('só desde (sem ate) filtra de um ponto em diante', async () => {
    const env = freshEnv();
    const antigo = await d1CreateChamado(env, { ...baseChamado, name: 'Antigo' });
    await env.CHAMADOS_DB.prepare('UPDATE chamados SET date_created = ? WHERE id = ?').bind(1000, antigo.id).run();
    const recente = await d1CreateChamado(env, { ...baseChamado, name: 'Recente' });
    await env.CHAMADOS_DB.prepare('UPDATE chamados SET date_created = ? WHERE id = ?').bind(9_999_999, recente.id).run();

    const m = await d1GetMetrics(env, { desde: 5000 });
    assert.strictEqual(m.total, 1);
  });

  console.log('--- automação de SLA embutida (Fase B5) ---');
  await test('"em atendimento" define start_date e due_date pela prioridade', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    const created = await d1CreateChamado(env, { ...baseChamado, priority: 2 }); // Alta = 30min padrão
    const before = Date.now();
    const updated = await d1TransitionStatus(env, created.id, 'em atendimento');
    assert.ok(updated.start_date >= before);
    assert.strictEqual(updated.due_date, updated.start_date + 30 * 60000);
  });

  await test('reabrir um chamado encerrado zera a nota de satisfação', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    const created = await d1CreateChamado(env, baseChamado);
    await d1TransitionStatus(env, created.id, 'encerrado');
    await d1UpdateChamado(env, created.id, { nota: 5 });
    assert.strictEqual((await d1GetChamado(env, created.id)).nota, 5);
    const reaberto = await d1TransitionStatus(env, created.id, 'em atendimento');
    assert.strictEqual(reaberto.nota, null);
    assert.strictEqual((await d1GetMetrics(env)).satisfacao.totalAvaliacoes, 0);
  });

  await test('reativar um encerrado como "aberto" limpa date_closed e start_date e dá prazo novo de aceitação', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    const created = await d1CreateChamado(env, baseChamado);
    await d1TransitionStatus(env, created.id, 'em atendimento');
    await d1UpdateChamado(env, created.id, { dueDate: Date.now() - 3600000 }); // prazo antigo, já vencido
    await d1TransitionStatus(env, created.id, 'encerrado');
    const antes = Date.now();
    const reaberto = await d1TransitionStatus(env, created.id, 'aberto');
    assert.strictEqual(reaberto.status, 'aberto');
    assert.strictEqual(reaberto.date_closed, null);
    assert.strictEqual(reaberto.start_date, null);
    assert.ok(reaberto.due_date > antes, 'prazo novo, não o vencido de antes');
  });

  await test('reativar um encerrado como "pendente" também dá prazo novo, e retomar aplica o prazo de conclusão', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    const created = await d1CreateChamado(env, baseChamado);
    await d1TransitionStatus(env, created.id, 'em atendimento');
    await d1UpdateChamado(env, created.id, { dueDate: Date.now() - 3600000 });
    await d1TransitionStatus(env, created.id, 'encerrado');
    const antes = Date.now();
    const reaberto = await d1TransitionStatus(env, created.id, 'pendente');
    assert.strictEqual(reaberto.date_closed, null);
    assert.strictEqual(reaberto.start_date, null);
    assert.ok(reaberto.due_date > antes, 'prazo novo, não o vencido de antes');
    const retomado = await d1TransitionStatus(env, created.id, 'em atendimento');
    assert.ok(retomado.start_date >= antes);
    assert.ok(retomado.due_date > retomado.start_date, 'prazo de conclusão contado da retomada');
  });

  await test('"encerrado" define date_closed mesmo sem start_date (pulou "em atendimento")', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    const created = await d1CreateChamado(env, baseChamado); // status 'aberto', nunca passou por em atendimento
    const updated = await d1TransitionStatus(env, created.id, 'encerrado');
    assert.strictEqual(updated.start_date, null);
    assert.ok(updated.date_closed > 0);
  });

  await test('"pendente" grava o início da pausa no KV', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    const created = await d1CreateChamado(env, baseChamado);
    await d1TransitionStatus(env, created.id, 'pendente');
    const pending = await env.SUBSCRIPTIONS.get(`d1_pending_start_${created.id}`);
    assert.ok(pending, 'devia ter gravado o início da pausa');
  });

  await test('sair de "pendente" adia o due_date pelo tempo pausado e limpa o KV', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    const created = await d1CreateChamado(env, { ...baseChamado, due_date: 1000000 });
    // simula que a pausa começou 5min atrás
    await env.SUBSCRIPTIONS.put(`d1_pending_start_${created.id}`, String(Date.now() - 5 * 60000));
    await d1UpdateChamado(env, created.id, { status: 'pendente' }); // estado real: já está pendente
    const updated = await d1TransitionStatus(env, created.id, 'aberto');
    assert.ok(updated.due_date >= 1000000 + 5 * 60000 - 1000, 'due_date devia ter sido adiado ~5min');
    const pendingDepois = await env.SUBSCRIPTIONS.get(`d1_pending_start_${created.id}`);
    assert.strictEqual(pendingDepois, null, 'chave de pausa devia ter sido apagada');
  });

  await test('repetir o mesmo status não mexe em datas, prazo nem pausa', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    const created = await d1CreateChamado(env, baseChamado);
    for (const status of ['em atendimento', 'pendente', 'encerrado']) {
      await d1TransitionStatus(env, created.id, status);
      await d1UpdateChamado(env, created.id, { startDate: 111, dueDate: 222, dateClosed: 333 });
      await env.SUBSCRIPTIONS.put(`d1_pending_start_${created.id}`, '444');
      const depois = await d1TransitionStatus(env, created.id, status);
      assert.deepStrictEqual([depois.start_date, depois.due_date, depois.date_closed], [111, 222, 333], status);
      assert.strictEqual(await env.SUBSCRIPTIONS.get(`d1_pending_start_${created.id}`), '444', status);
    }
  });

  await test('sair de "pendente" sem a chave no KV usa a entrada em espera do histórico', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    const created = await d1CreateChamado(env, { ...baseChamado, status: 'pendente', due_date: 1000000 });
    await registrarStatus(env, created.id, 'aberto', 'pendente', Date.now() - 5 * 60000);
    const updated = await d1TransitionStatus(env, created.id, 'aberto');
    assert.ok(updated.due_date >= 1000000 + 5 * 60000 - 1000, 'due_date devia ter sido adiado ~5min');
  });

  await test('status inválido lança erro', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    const created = await d1CreateChamado(env, baseChamado);
    await assert.rejects(() => d1TransitionStatus(env, created.id, 'em revisao'));
  });

  await test('chamado inexistente lança erro', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    await assert.rejects(() => d1TransitionStatus(env, 'id-que-nao-existe', 'encerrado'));
  });

  console.log('--- push embutido ---');
  await test('envia push quando existe inscrição pro solicitante', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    await env.SUBSCRIPTIONS.put(`usub_${baseChamado.solicitante}`, JSON.stringify({
      endpoint: 'https://fake-push-endpoint.test/abc',
      keys: { p256dh: 'BMgcsTAUEhUr-dau-LaPhTHktmCZ90q4GXFF6CX0p3IvmeB51v68JqZLeuKrO3swUcSXKiNhQ6Ur5I74fm6tp2Q', auth: 'dGVzdC1hdXRoLTE2Yg' },
    }));
    lastPushCall = null;
    const created = await d1CreateChamado(env, baseChamado);
    await d1TransitionStatus(env, created.id, 'em atendimento'); // tem notificação (NOTIFY_STATUSES)
    assert.ok(lastPushCall, 'devia ter chamado o endpoint de push');
    assert.strictEqual(lastPushCall.url, 'https://fake-push-endpoint.test/abc');
    assert.ok(lastPushCall.headers.Authorization?.startsWith('vapid '), 'devia mandar o header VAPID');
    // corpo vai criptografado (aes128gcm) — não dá pra ler o payload de volta aqui sem
    // reimplementar a decriptação; a cifra em si já é código existente, não desta fase.
  });

  await test('sem inscrição, não tenta enviar push — transição completa normalmente', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    lastPushCall = null;
    const created = await d1CreateChamado(env, baseChamado);
    const updated = await d1TransitionStatus(env, created.id, 'em atendimento');
    assert.strictEqual(lastPushCall, null);
    assert.strictEqual(updated.status, 'em atendimento');
  });

  await test('falha ao enviar push não derruba a transição de status', async () => {
    const env = freshEnvComAutomacao(vapidPrivateJwk);
    await env.SUBSCRIPTIONS.put(`usub_${baseChamado.solicitante}`, JSON.stringify({
      endpoint: 'https://fake-push-endpoint.test/falha',
      keys: { p256dh: 'BMgcsTAUEhUr-dau-LaPhTHktmCZ90q4GXFF6CX0p3IvmeB51v68JqZLeuKrO3swUcSXKiNhQ6Ur5I74fm6tp2Q', auth: 'dGVzdC1hdXRoLTE2Yg' },
    }));
    const created = await d1CreateChamado(env, baseChamado);
    const updated = await d1TransitionStatus(env, created.id, 'em atendimento'); // não deve lançar
    assert.strictEqual(updated.status, 'em atendimento');
  });

  console.log('--- histórico + comentários (chamado_eventos, Fase B pós-MVP-visual) ---');
  await test('d1CreateEvento grava uma nota e devolve o registro criado', async () => {
    const env = freshEnv();
    const created = await d1CreateChamado(env, baseChamado);
    const evento = await d1CreateEvento(env, created.id, { autor: 'Operador B', texto: 'Testei aqui, parece ser hardware.' });
    assert.strictEqual(evento.tipo, 'nota');
    assert.strictEqual(evento.autor, 'Operador B');
    assert.strictEqual(evento.texto, 'Testei aqui, parece ser hardware.');
    assert.strictEqual(evento.de_valor, null);
  });

  await test('d1ListEventos devolve a timeline em ordem cronológica (mais antigo primeiro)', async () => {
    const env = freshEnv();
    const created = await d1CreateChamado(env, baseChamado);
    await d1LogEvento(env, created.id, 'status', 'aberto', 'em atendimento');
    await new Promise(r => setTimeout(r, 2));
    await d1CreateEvento(env, created.id, { autor: 'Operador A', texto: 'Já tô olhando.' });
    await new Promise(r => setTimeout(r, 2));
    await d1LogEvento(env, created.id, 'operador', null, '170628721');

    const eventos = await d1ListEventos(env, created.id);
    assert.strictEqual(eventos.length, 3);
    assert.deepStrictEqual(eventos.map(e => e.tipo), ['status', 'nota', 'operador']);
  });

  await test('d1ListEventos de um chamado sem nenhum evento devolve lista vazia', async () => {
    const env = freshEnv();
    const created = await d1CreateChamado(env, baseChamado);
    assert.deepStrictEqual(await d1ListEventos(env, created.id), []);
  });

  // Achado do revisor (2026-08-14): dois eventos no MESMO created_at (ex.: status e
  // operador mudando na mesma request) ficavam em ordem indefinida só com
  // `ORDER BY created_at` — corrigido com `, rowid` como desempate (cresce na ordem
  // de inserção). Aqui força o empate de propósito via UPDATE direto, sem depender de
  // timing real, pra não reintroduzir a flakiness que o setTimeout dos testes acima
  // só contornava.
  await test('empate de created_at é desempatado pela ordem real de inserção (rowid)', async () => {
    const env = freshEnv();
    const created = await d1CreateChamado(env, baseChamado);
    await d1LogEvento(env, created.id, 'status', 'aberto', 'em atendimento');
    await d1LogEvento(env, created.id, 'operador', null, '170628721');
    await env.CHAMADOS_DB.prepare('UPDATE chamado_eventos SET created_at = 5000000 WHERE chamado_id = ?').bind(created.id).run();

    const eventos = await d1ListEventos(env, created.id);
    assert.strictEqual(eventos.length, 2);
    assert.deepStrictEqual(eventos.map(e => e.tipo), ['status', 'operador'], 'deveria manter a ordem de inserção mesmo com created_at empatado');
  });

  console.log(`\n${passed} passaram, ${failed} falharam`);
  if (failed > 0) process.exit(1);
})().catch(e => { console.error('FALHA GERAL:', e); process.exit(1); });
