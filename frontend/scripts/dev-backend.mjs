// Backend LOCAL de desenvolvimento (2026-11-10): roda o push-worker.js REAL (mesmo código que está em
// produção) num servidor HTTP em Node, com banco SQLite em arquivo, KV e R2 em memória. Serve pra
// ver e testar a tela do solicitante e a do admin juntas, em tempo real, sem tocar em dado de
// produção (nada aqui chega na Cloudflare). Só Node nativo, zero dependência.
//
//   node scripts/dev-backend.mjs            -> sobe em http://localhost:8787
//   node scripts/dev-backend.mjs --reset    -> apaga o banco de teste e recria com os dados de exemplo
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const AQUI = import.meta.dirname
const RAIZ = path.resolve(AQUI, '..', '..')
export const PORTA = Number(process.env.DEV_BACKEND_PORT || 8787)
// Mesmos valores que o frontend usa (APP_SHARED_SECRET é público por design) e uma chave de admin só de teste.
export const APP_SECRET = 'isv-chamados-2k26-9fQ3vM7xZp'
export const ADMIN_SECRET = 'admin-teste-local'
export const SENHA_TESTE = 'teste1234'

function makeKV() {
  const store = new Map()
  return {
    get: async (k) => (store.has(k) ? store.get(k) : null),
    put: async (k, v, opts) => {
      // o KV real exige TTL >= 60 s: reproduz pra não esconder bug que só apareceria em produção
      if (opts && opts.expirationTtl !== undefined && opts.expirationTtl < 60) throw new Error('KV: expirationTtl precisa ser >= 60')
      store.set(k, v)
    },
    delete: async (k) => store.delete(k),
    list: async ({ prefix = '' } = {}) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
  }
}

function makeD1(db) {
  return {
    prepare(sql) {
      let bound = []
      const stmt = {
        bind(...p) { bound = p; return stmt },
        async run() { const i = db.prepare(sql).run(...bound); return { success: true, meta: { changes: i.changes, last_row_id: i.lastInsertRowid } } },
        async first() { const r = db.prepare(sql).get(...bound); return r === undefined ? null : r },
        async all() { return { results: db.prepare(sql).all(...bound), success: true } },
        _sql: sql,
        _params: () => bound,
      }
      return stmt
    },
    async batch(statements) {
      const out = []
      db.exec('BEGIN')
      try {
        for (const s of statements) out.push(db.prepare(s._sql).run(...s._params()))
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
      return out.map((i) => ({ success: true, meta: { changes: i.changes, last_row_id: i.lastInsertRowid } }))
    },
  }
}

function makeR2() {
  const store = new Map()
  const bytesDe = async (b) => (b instanceof Uint8Array ? b : new Uint8Array(await new Response(b).arrayBuffer()))
  return {
    async put(key, body, options) { const bytes = await bytesDe(body); store.set(key, { bytes, httpMetadata: options?.httpMetadata || {} }); return { key, size: bytes.byteLength } },
    async get(key) { const e = store.get(key); return e ? { key, size: e.bytes.byteLength, httpMetadata: e.httpMetadata, body: e.bytes } : null },
    async delete(key) { store.delete(key) },
  }
}

const MIN = 60_000
const OPERADOR = { opA: 170628721, opB: 200498355 }
const SOLICITANTES = [
  ['Solicitante Um', 'solicitante.um@exemplo.invalid'],
  ['Solicitante Dois', 'solicitante.dois@exemplo.invalid'],
  ['Solicitante Tres', 'solicitante.tres@exemplo.invalid'],
  ['Solicitante Quatro', 'solicitante.quatro@exemplo.invalid'],
  ['Solicitante Cinco', 'solicitante.cinco@exemplo.invalid'],
]

// Dados de exemplo relativos a "agora", pra linha do dia e os prazos aparecerem vivos (atrasado, vence logo, etc.).
function semear(db) {
  const agora = Date.now()
  for (const [nome, email] of SOLICITANTES) {
    db.prepare("INSERT OR IGNORE INTO solicitantes (name, email, ativo, created_at, origem) VALUES (?, ?, 1, ?, 'interno')").run(nome, email, agora)
  }
  // [título, solicitante, status, prioridade(1 urgente,2 alta,3 normal), tipo, setor, operador, abertoHáMin, início(min atrás)|null, prazoEmMin|null, descrição]
  const chamados = [
    ['Instalar scanner', 'Solicitante Dois', 'em atendimento', 3, 1, 3, OPERADOR.opA, 70, 50, -5, 'Scanner novo na mesa 4.'],
    ['Impressora com cores erradas', 'Solicitante Tres', 'em atendimento', 2, 1, 0, OPERADOR.opB, 90, 15, 15, 'Sai tudo amarelado.'],
    ['Sem acesso ao sistema de prestação de contas', 'Solicitante Quatro', 'aberto', 1, 7, 4, OPERADOR.opA, 20, null, 40, 'Aparece "acesso negado" desde cedo.'],
    ['Acesso ao Claude da empresa', 'Solicitante Quatro', 'aberto', 2, 7, 4, OPERADOR.opB, 35, null, 205, 'Preciso para os arquivos da prestação de contas.'],
    ['Arte para placa de porta', 'Solicitante Cinco', 'aberto', 3, 6, 5, OPERADOR.opA, 10, null, 26 * 60, 'Placa A4 "Sala de reunião 2".'],
    ['Plugin do navegador', 'Solicitante Um', 'pendente', 3, 2, 1, OPERADOR.opB, 180, 120, null, 'Aguardando liberação do fornecedor.'],
    ['Troca de mouse', 'Solicitante Um', 'encerrado', 3, 1, 1, OPERADOR.opB, 300, 280, null, 'O mouse parou de clicar.'],
  ]
  for (const [nome, sol, status, prio, tipo, setor, op, aberto, inicio, prazo, desc] of chamados) {
    const id = crypto.randomUUID()
    const criado = agora - aberto * MIN
    const start = inicio == null ? null : agora - inicio * MIN
    const due = prazo == null ? null : agora + prazo * MIN
    const fechado = status === 'encerrado' ? agora - 260 * MIN : null
    db.prepare(
      'INSERT INTO chamados (id, name, description, status, priority, tipo, setor, solicitante, solucao, assignee_id, due_date, date_created, date_closed, start_date, created_at, updated_at, nota) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
    ).run(id, nome, desc, status, prio, tipo, setor, sol, status === 'encerrado' ? 'Mouse trocado e testado.' : null, op, due, criado, fechado, start, criado, criado, status === 'encerrado' ? 4 : null)
    db.prepare('INSERT INTO chamado_assignees (chamado_id, assignee_id) VALUES (?, ?)').run(id, op)
  }
}

// Inventário e toners de exemplo (2026-11-23). Roda separado de semear(): num banco de teste que já
// existia, só acrescenta isto, sem apagar nem duplicar nada.
function semearInventario(db) {
  const agora = Date.now()
  const DIA = 24 * 60 * MIN
  const equip = (tomb, tipo, marca, modelo, origem, fornecedor, setor, local, status, ip = null) => {
    const id = crypto.randomUUID()
    db.prepare('INSERT INTO equipamentos (id, tombamento, tipo, marca, modelo, origem, fornecedor, setor, local, status, ip, ativo, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?,?)')
      .run(id, tomb, tipo, marca, modelo, origem, fornecedor, setor, local, status, ip, agora, agora)
    return id
  }
  const imp1 = equip('F 0001', 'impressora', 'Brother', 'HL-L1222-V', 'locado', 'Locadora Exemplo', 0, 'Sala de reuniões', 'ativo', '192.168.0.10')
  const imp2 = equip('F 0002', 'impressora', 'Brother', 'DCP-L2540DW', 'patrimonio', null, 1, 'Recepção', 'ativo', '192.168.0.11')
  const imp3 = equip('F 0003', 'impressora', 'Epson', 'L3250', 'patrimonio', null, 3, 'Financeiro', 'manutencao', '192.168.0.12')
  equip('F 0010', 'monitor', 'BPC', 'LED 20WV', 'locado', 'Locadora Exemplo', 0, 'Mesa da diretoria', 'ativo')
  const nb = equip('I 0100', 'notebook', 'Positivo', 'Vision I15M', 'patrimonio', null, 2, null, 'ativo')
  db.prepare("UPDATE equipamentos SET identificacao = 'EXEMPLO-01', responsavel = 'Pessoa Exemplo', responsavel_email = 'pessoa@exemplo.com', anydesk = '123456789', configuracao = 'i3 / 8GB / 256GB', so = 'Windows 11 Pro', office = '2021', municipio = 'Fortaleza', ambiente = 'externo', padronizado = 0 WHERE id = ?").run(nb)
  equip('F 0020', 'computador', 'Dell', 'OptiPlex 3080', 'patrimonio', null, 2, 'RH', 'reserva')
  const toner = (equipId, codigo, cor, capacidade, ciclo, recargasHa) => {
    const id = crypto.randomUUID()
    db.prepare('INSERT INTO toners (id, equipamento_id, codigo, cor, capacidade_paginas, ciclo_dias_padrao, ativo, created_at) VALUES (?,?,?,?,?,?,1,?)')
      .run(id, equipId, codigo, cor, capacidade, ciclo, agora)
    for (const d of recargasHa) db.prepare('INSERT INTO toner_recargas (id, toner_id, feita_em, autor) VALUES (?,?,?,?)').run(crypto.randomUUID(), id, agora - d * DIA, 'Operador A')
  }
  toner(imp1, 'TN-1060', 'preto', 1000, null, [92, 48])        // ciclo real ~44 dias, última há 48: crítico
  toner(imp2, 'TN-2370', 'preto', 2600, null, [70, 40, 10])    // ciclo 30 dias, última há 10: ok
  toner(imp3, 'T664-AM', 'amarelo', 4500, 40, [35])            // ciclo padrão 40, última há 35: atenção
  toner(imp3, 'T664-CI', 'ciano', 4500, null, [])              // sem histórico
}

export async function iniciarBackend({ reset = false, silencioso = false } = {}) {
  const pasta = path.join(AQUI, '..', '.dev-data')
  fs.mkdirSync(pasta, { recursive: true })
  const arquivo = path.join(pasta, 'dev.db')
  if (reset) for (const f of [arquivo, arquivo + '-wal', arquivo + '-shm']) fs.rmSync(f, { force: true })
  const db = new DatabaseSync(arquivo)
  // Banco de teste criado antes do Inventário não tem esta coluna, e o schema cria um índice nela.
  for (const alter of ['ALTER TABLE chamados ADD COLUMN equipamento_id TEXT', 'ALTER TABLE equipamentos ADD COLUMN ip TEXT', 'ALTER TABLE toners ADD COLUMN nivel_percentual INTEGER', 'ALTER TABLE toners ADD COLUMN nivel_lido_em INTEGER']) {
    try { db.exec(alter) } catch { /* já existe, ou a tabela ainda não existe */ }
  }
  db.exec(fs.readFileSync(path.join(RAIZ, 'd1', 'schema.sql'), 'utf8'))
  db.exec("INSERT OR IGNORE INTO operadores (id, nome) VALUES (170628721, 'Operador A'), (200498355, 'Operador B')") // nomes só de teste
  const jaTem = db.prepare('SELECT COUNT(*) AS n FROM solicitantes').get().n
  if (!jaTem) semear(db)
  if (!db.prepare('SELECT COUNT(*) AS n FROM equipamentos').get().n) semearInventario(db)

  const worker = (await import(pathToFileURL(path.join(RAIZ, 'push-worker.js')).href)).default
  const env = { SUBSCRIBE_SECRET: APP_SECRET, ADMIN_SECRET, TONER_AGENT_SECRET: 'agente-teste-local', SOLICITACOES_ATIVO: 'true', SUBSCRIPTIONS: makeKV(), CHAMADOS_DB: makeD1(db), ANEXOS: makeR2() }

  const servidor = http.createServer(async (req, res) => {
    try {
      const partes = []
      for await (const p of req) partes.push(p)
      const corpo = Buffer.concat(partes)
      const url = `http://localhost:${PORTA}${req.url}`
      const headers = new Headers()
      for (const [k, v] of Object.entries(req.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(', ') : v)
      const request = new Request(url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) || !corpo.length ? undefined : corpo })
      const resp = await worker.fetch(request, env, { waitUntil: (p) => Promise.resolve(p).catch(() => {}) })
      const out = Object.fromEntries(resp.headers.entries())
      // o Worker só libera as origens de produção; em desenvolvimento reflete quem chamou (localhost)
      const origem = req.headers.origin
      if (origem) { out['access-control-allow-origin'] = origem; out['vary'] = 'Origin' }
      res.writeHead(resp.status, out)
      res.end(Buffer.from(await resp.arrayBuffer()))
    } catch (e) {
      console.error('[dev-backend]', e)
      res.writeHead(500, { 'content-type': 'application/json', 'access-control-allow-origin': req.headers.origin || '*' })
      res.end(JSON.stringify({ error: String(e && e.message) }))
    }
  })
  await new Promise((ok, falha) => { servidor.once('error', falha); servidor.listen(PORTA, '127.0.0.1', ok) })
  if (!silencioso) console.log(`[dev-backend] Worker real rodando em http://localhost:${PORTA} (banco: frontend/.dev-data/dev.db)`)
  return servidor
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  iniciarBackend({ reset: process.argv.includes('--reset') }).catch((e) => { console.error(e); process.exit(1) })
}
