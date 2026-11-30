// Rodada diária (Agendador de Tarefas do Windows): lê o nível dos toners e AVISA se o IP de alguma
// impressora mudou. Não altera IP nem cadastro no painel (a descoberta roda só em modo --seco): quem
// atualiza é a TI, no Inventário.
//
// O segredo vem de AGENTE_SECRET ou do arquivo local SEGREDOS-LOCAIS.md (fora do git).
// Registro em %LOCALAPPDATA%\isv-toners\diario.log.

import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const PASTA = path.join(process.env.LOCALAPPDATA || os.homedir(), 'isv-toners')
const LOG = path.join(PASTA, 'diario.log')
const WORKER_URL = process.env.WORKER_URL || 'https://chamados-ti-push.tecnologiadainformacao-isv.workers.dev'

/** Compara os IPs cadastrados no painel (saída da leitura) com os achados na rede (saída da varredura). */
export function compararIps(saidaLeitura, saidaVarredura) {
  const cadastrados = new Set([...saidaLeitura.matchAll(/\((\d{1,3}(?:\.\d{1,3}){3})\):/g)].map((m) => m[1]))
  const achados = [...saidaVarredura.matchAll(/\s(\d{1,3}(?:\.\d{1,3}){3}) · (.*?) · série (\S+) ·/g)].map((m) => ({ ip: m[1], modelo: m[2].trim(), serie: m[3] }))
  const semResposta = [...saidaLeitura.matchAll(/\((\d{1,3}(?:\.\d{1,3}){3})\): falhou/g)].map((m) => m[1])
  // Nada achado na rede = computador fora da rede do instituto: não é mudança de IP.
  if (!achados.length) return { foraDaRede: true, sumidos: [], novos: [], semResposta }
  const naRede = new Set(achados.map((a) => a.ip))
  return {
    foraDaRede: false,
    // Sumida = não respondeu nem à leitura nem à varredura (a varredura tenta uma vez só e às vezes perde uma).
    sumidos: semResposta.filter((ip) => !naRede.has(ip)),
    novos: achados.filter((a) => !cadastrados.has(a.ip)),
    semResposta,
  }
}

export function textoDoAviso({ sumidos, novos }) {
  if (!sumidos.length && !novos.length) return null
  // Só "mudou de IP" quando alguma cadastrada sumiu; só endereço a mais é impressora nova.
  const titulo = !sumidos.length ? 'Há impressora na rede que não está no painel.' : novos.length ? 'O IP de impressora mudou.' : 'Impressora do painel não encontrada (desligada ou com outro IP).'
  const linhas = [`${titulo} Confira no Inventário.`]
  if (sumidos.length) linhas.push('', 'Cadastrado no painel e não encontrado na rede:', ...sumidos.map((ip) => `  ${ip}`))
  if (novos.length) linhas.push('', 'Na rede e não cadastrado:', ...novos.map((n) => `  ${n.ip}  (série ${n.serie})`))
  return linhas.join('\n')
}

function registrar(texto) {
  fs.mkdirSync(PASTA, { recursive: true })
  // não deixa o registro crescer sem fim
  if (fs.existsSync(LOG) && fs.statSync(LOG).size > 500_000) fs.renameSync(LOG, `${LOG}.antigo`)
  fs.appendFileSync(LOG, `${texto.trimEnd()}\n`)
}

function segredo() {
  if (process.env.AGENTE_SECRET) return process.env.AGENTE_SECRET
  const linhas = fs.readFileSync(path.join(AQUI, '..', 'SEGREDOS-LOCAIS.md'), 'utf8').split('\n')
  const i = linhas.findIndex((l) => l.startsWith('## TONER_AGENT_SECRET'))
  return i < 0 ? '' : (linhas.slice(i + 1).find((l) => l.trim()) || '').replace(/[`\s]/g, '')
}

function avisar(texto) {
  // Caixa de mensagem do Windows; o texto vai por variável de ambiente para não precisar escapar nada.
  const cmd = "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show($env:AVISO_TONER, 'Toners - Chamados de TI', 'OK', 'Warning') | Out-Null"
  spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', cmd], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, AVISO_TONER: texto },
  }).unref()
}

function principal() {
  const chave = segredo()
  if (!chave) {
    registrar(`${new Date().toLocaleString('pt-BR')} sem segredo do agente`)
    process.exit(1)
  }
  const env = { ...process.env, WORKER_URL, AGENTE_SECRET: chave }
  const rodar = (...args) => {
    const r = spawnSync(process.execPath, [path.join(AQUI, 'agente.mjs'), ...args], { env, encoding: 'utf8', timeout: 5 * 60_000 })
    const saida = `${r.stdout || ''}${r.stderr || ''}`.split(chave).join('<segredo>')
    registrar(saida)
    return { saida, ok: r.status === 0 }
  }
  const leitura = rodar('--uma-vez', '--sem-descoberta')
  const varredura = rodar('--descobrir', '--seco')
  const r = compararIps(leitura.saida, varredura.saida)
  const aviso = textoDoAviso(r)
  if (aviso) {
    registrar(aviso)
    avisar(aviso)
  } else if (r.foraDaRede) {
    registrar('nenhuma impressora na rede: computador fora da rede do instituto?')
  }
  process.exit(leitura.ok ? 0 : 1)
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) principal()
