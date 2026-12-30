import { ADMIN_BASE, definirOperadores } from "@/lib/constants"

// Mesmo shape que /admin/tasks devolve hoje — passa a task da ClickUp praticamente
// direto (ver handleAdminListTasks em push-worker.js). Só os campos que o painel usa.
export type CustomField = { id: string; value: unknown }
export type Assignee = { id: number; username?: string | null }
export type Attachment = { url: string; title?: string | null; name?: string | null; extension?: string | null }
export type Task = {
  id: string
  name: string
  description?: string | null
  text_content?: string | null
  status: { status: string }
  priority?: { priority: string } | null
  assignees?: Assignee[]
  // Nome já resolvido (não orderindex) — só presente quando a task vem do D1 (achado de
  // produção 2026-08-12: GET /admin/tasks nunca devolvia isso via custom_fields, e
  // `Number(getCF(task, SOLICITANTE_FIELD_ID))` virava 0, mostrando o solicitante errado
  // no Kanban/Tabela do admin). Ler este campo direto, não mais via getCF/idxToName.
  solicitante?: string | null
  due_date?: string | number | null
  date_created?: string | number | null
  date_updated?: string | number | null
  date_closed?: string | number | null
  start_date?: string | number | null
  // Nota de satisfação (1-5) que o solicitante dá ao próprio chamado depois de
  // encerrado (2026-09-21) — null enquanto não avaliado.
  nota?: number | null
  // Número sequencial do chamado (2026-11-11); ausente/null em chamado ainda não numerado.
  numero?: number | null
  anexos_count?: number
  custom_fields?: CustomField[]
  // Só presente no GET de uma task individual (GET /tasks/:id) — a listagem não devolve.
  attachments?: Attachment[]
}

export type Filtros = {
  status?: string
  setor?: string
  tipo?: string
  operador?: string
  solicitante?: string
}

export class AdminApiError extends Error {
  status?: number
  chamados?: number
  constructor(message: string, status?: number, chamados?: number) {
    super(message)
    this.status = status
    this.chamados = chamados
  }
}

// Erro "de sessão" (403) — quem chama decide o que fazer (ex.: limpar o segredo salvo
// e voltar pro gate). Mesmo padrão de adminRequest()/postTaskUpdate() em admin.js.
export function isSessionError(err: unknown): err is AdminApiError {
  return err instanceof AdminApiError && err.status === 403
}

export async function adminRequest<T>(secret: string, path: string): Promise<T> {
  const res = await fetch(`${ADMIN_BASE}${path}`, { headers: { "X-Admin-Secret": secret } })
  if (res.status === 403) {
    throw new AdminApiError("Segredo de admin inválido ou expirado. Entre de novo.", 403)
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}) as { error?: string; chamados?: number })
    throw new AdminApiError(data.error || `Erro HTTP ${res.status}`, res.status, data.chamados)
  }
  return res.json()
}

export type StaffInfo = { role: "admin" | "operador"; operadorId?: number; operadores?: Record<string, string> }

// Valida a chave e diz quem entrou: admin (vê tudo) ou operador (só os chamados dele).
export async function validateSecret(secret: string): Promise<StaffInfo> {
  const info = await adminRequest<StaffInfo>(secret, "/me")
  definirOperadores(info.operadores) // nomes dos operadores vêm do D1, não do código
  return info
}

export async function fetchTasks(secret: string, filtros: Filtros): Promise<{ tasks: Task[]; total: number; truncated: boolean }> {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(filtros)) {
    if (v) params.set(k, v)
  }
  const qs = params.toString()
  return adminRequest(secret, `/tasks${qs ? `?${qs}` : ""}`)
}

export type UpdatePayload = { status?: string; solucao?: string; assigneeId?: number | null }

// "Adicionar Chamado" inline na Tabela (2026-09-15, pedido do usuário, mesma mecânica
// da ClickUp) — a TI cria um chamado em nome de um solicitante já cadastrado, direto
// do painel. Diferente do fluxo do solicitante (POST /api/tasks, sessão própria) — ver
// handleAdminCreateTask em push-worker.js pro porquê disso ser uma rota separada.
// Sempre nasce "aberto" (regra de negócio, não é escolha do cliente).
export type CreateTaskPayload = { name: string; solicitante: string; assigneeId: number; tipo?: number; setor?: number; description?: string }

export async function createAdminTask(secret: string, body: CreateTaskPayload): Promise<Task> {
  const res = await fetch(`${ADMIN_BASE}/tasks`, {
    method: "POST",
    headers: { "X-Admin-Secret": secret, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  if (res.status === 403) {
    throw new AdminApiError("Segredo de admin inválido ou expirado. Entre de novo.", 403)
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}) as { error?: string })
    throw new AdminApiError(data.error || `Erro HTTP ${res.status}`, res.status)
  }
  return res.json()
}

export async function postTaskUpdate(secret: string, taskId: string, body: UpdatePayload): Promise<Task> {
  const res = await fetch(`${ADMIN_BASE}/tasks/${taskId}`, {
    method: "POST",
    headers: { "X-Admin-Secret": secret, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true, // sobrevive ao fechamento da aba (o Desfazer envia no pagehide)
  })
  if (res.status === 403) {
    throw new AdminApiError("Segredo de admin inválido ou expirado. Entre de novo.", 403)
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}) as { error?: string })
    throw new AdminApiError(data.error || `Erro HTTP ${res.status}`, res.status)
  }
  return res.json()
}

// Exclusão de verdade (2026-08-17, pedido do usuário) — DESTRUTIVO e IRREVERSÍVEL,
// apaga o chamado + anexos (D1 e R2) + histórico no servidor (ver d1DeleteChamado em
// push-worker.js). POST (não DELETE) por convenção — esta API nunca usou o verbo
// DELETE em lugar nenhum. Sem confirmação em duas etapas no servidor — quem chama
// confirma antes (ver task-modal.tsx).
export async function deleteTask(secret: string, taskId: string): Promise<void> {
  const res = await fetch(`${ADMIN_BASE}/tasks/${taskId}/delete`, {
    method: "POST",
    headers: { "X-Admin-Secret": secret },
  })
  if (res.status === 403) {
    throw new AdminApiError("Segredo de admin inválido ou expirado. Entre de novo.", 403)
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}) as { error?: string })
    throw new AdminApiError(data.error || `Erro HTTP ${res.status}`, res.status)
  }
}

// Histórico + comentários por chamado (Fase B do roadmap pós-MVP-visual, 2026-08-14)
// — mesmo conceito do drawer de detalhe já validado no Artifact do MVP visual.
// `tipo: 'nota'` = escrita manual pela TI (autor/texto preenchidos); `'status'`/
// `'operador'` = gravados automaticamente pelo servidor (de_valor/para_valor
// preenchidos, autor/texto nulos) — o cliente nunca cria esses dois tipos direto.
export type ChamadoEvento = {
  id: string
  chamado_id: string
  tipo: "nota" | "status" | "operador"
  autor: string | null
  texto: string | null
  de_valor: string | null
  para_valor: string | null
  created_at: number
}

export async function fetchEventos(secret: string, taskId: string): Promise<{ eventos: ChamadoEvento[] }> {
  return adminRequest(secret, `/tasks/${taskId}/eventos`)
}

// Anexos do chamado vistos pela TI (2026-11-11) — antes só o dono abria.
export type AnexoAdmin = { id: string; name: string; size: number | null; content_type: string | null; url: string }

export async function fetchAnexosAdmin(secret: string, taskId: string): Promise<{ anexos: AnexoAdmin[] }> {
  return adminRequest(secret, `/tasks/${taskId}/anexos`)
}

/** Baixa o arquivo com a chave de admin e devolve um object URL (o navegador não manda cabeçalho num link comum). */
export async function openAnexoAdmin(secret: string, anexoId: string): Promise<string> {
  const res = await fetch(`${ADMIN_BASE}/anexos/${anexoId}`, { headers: { "X-Admin-Secret": secret } })
  if (res.status === 403) throw new AdminApiError("Segredo de admin inválido ou expirado. Entre de novo.", 403)
  if (!res.ok) throw new AdminApiError("Não foi possível abrir o anexo.", res.status)
  return URL.createObjectURL(await res.blob())
}

export async function postEvento(secret: string, taskId: string, autor: string, texto: string): Promise<{ evento: ChamadoEvento }> {
  const res = await fetch(`${ADMIN_BASE}/tasks/${taskId}/eventos`, {
    method: "POST",
    headers: { "X-Admin-Secret": secret, "Content-Type": "application/json" },
    body: JSON.stringify({ autor, texto }),
  })
  if (res.status === 403) {
    throw new AdminApiError("Segredo de admin inválido ou expirado. Entre de novo.", 403)
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}) as { error?: string })
    throw new AdminApiError(data.error || `Erro HTTP ${res.status}`, res.status)
  }
  return res.json()
}

// Ação em lote (Fase B) — mesmo subconjunto de POST /tasks/:id (UpdatePayload), só
// aplicado a vários chamados de uma vez. Servidor reporta sucesso/falha por id (sem
// transação entre eles) — o painel invalida o cache e mostra quantos deram certo.
export type BulkUpdateResult = { total: number; sucesso: number; falha: number; results: { id: string; ok: boolean; error?: string }[] }

export async function postBulkUpdate(secret: string, ids: string[], body: UpdatePayload): Promise<BulkUpdateResult> {
  const res = await fetch(`${ADMIN_BASE}/tasks/bulk`, {
    method: "POST",
    headers: { "X-Admin-Secret": secret, "Content-Type": "application/json" },
    body: JSON.stringify({ ids, ...body }),
  })
  if (res.status === 403) {
    throw new AdminApiError("Segredo de admin inválido ou expirado. Entre de novo.", 403)
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}) as { error?: string })
    throw new AdminApiError(data.error || `Erro HTTP ${res.status}`, res.status)
  }
  return res.json()
}

// Valor "puro" de um custom field — mesma lógica de getCF() em admin.js.
export function getCF(task: Task, fieldId: string): number | string | null {
  const f = task.custom_fields?.find((cf) => cf.id === fieldId)
  if (!f || f.value === undefined || f.value === null) return null
  if (typeof f.value === "object" && f.value !== null && "orderindex" in (f.value as object)) {
    return (f.value as { orderindex: number }).orderindex
  }
  return f.value as number | string
}

// Lista de solicitantes pro dropdown de filtro — mesmo endpoint público que o app dos
// solicitantes usa pro login (X-App-Secret, não o ADMIN_SECRET). Fase M1 (2026-08-13,
// migração de saída da ClickUp): passou a ler da tabela `solicitantes` do D1 (gerida
// pela TI numa tela própria no admin) em vez do campo customizado da ClickUp — não
// existe mais orderindex nenhum, `task.solicitante` (ver Task acima) já vem com o nome
// resolvido direto do servidor.

export async function fetchSolicitanteNomes(secret: string): Promise<string[]> {
  const res = await fetch(`${ADMIN_BASE.replace("/admin", "/api")}/solicitantes`, {
    headers: { "X-Admin-Secret": secret },
  })
  if (!res.ok) throw new AdminApiError(`Erro HTTP ${res.status} ao buscar solicitantes`, res.status)
  const data = await res.json()
  return data.names ?? []
}

// Gestão de solicitantes (Fase M1, 2026-08-13) — tela nova "Usuários" no admin, pra TI
// adicionar/desativar quem pode logar no app, sem precisar mais editar isso na ClickUp.
// `email` (2026-09-16, login por e-mail) — null até a TI cadastrar.
// `origem`/`telefone` (2026-09-17) — ver comentário em d1/schema.sql. `origem` pode
// vir ausente em bancos onde a migração ainda não rodou (fallback pra "interno" no
// componente, não aqui — mantém o tipo fiel ao que o servidor pode devolver).
export type AdminSolicitante = {
  name: string
  email: string | null
  ativo: number
  created_at: number
  origem?: "interno" | "externo"
  telefone?: string | null
}

export async function fetchAdminSolicitantes(secret: string): Promise<{ solicitantes: AdminSolicitante[] }> {
  return adminRequest(secret, "/solicitantes")
}

// GET /admin/users (2026-09-16, agora exposta na tela "Usuários") — quem JÁ tem
// senha cadastrada (registrou pelo menos uma vez). Cruza com AdminSolicitante pra
// mostrar "cadastro pendente" vs "já acessou" na mesma tabela — nunca devolve
// hash/salt de senha, só metadados (ver handleAdminListUsers em push-worker.js).
export type AdminUser = { name: string; createdAt: number | null; lastLoginAt: number | null; bloqueado?: boolean }

// Presença (2026-11-17): último sinal de vida de cada aba de solicitante. `agora` é a hora
// do servidor (o painel não depende do relógio do computador da TI).
// `saiu: 1` = a pessoa fechou todas as abas (last_seen é quando fechou).
export type AdminPresenca = { name: string; last_seen: number; visivel: number; saiu?: number }

export async function fetchAdminPresenca(secret: string): Promise<{ agora: number; janelaMs: number; presenca: AdminPresenca[] }> {
  return adminRequest(secret, "/presenca")
}

export async function fetchAdminUsers(secret: string): Promise<{ total: number; users: AdminUser[] }> {
  return adminRequest(secret, "/users")
}

// "Resetar senha" (2026-09-16, pedido do usuário: "ver os cadastros e possivelmente
// resetar a senha de acesso dos usuários") — apaga a senha atual (auth_<nome> no KV)
// e qualquer lockout de tentativas erradas; a pessoa cadastra uma senha nova no
// próximo login, mesmo fluxo de "primeira vez" de sempre. Antes disso só dava pra
// fazer isso manualmente apagando a chave no painel da Cloudflare (ver
// SEGREDOS-LOCAIS.md/CLAUDE.md) — agora é um botão na tela.
export async function resetSenhaSolicitante(secret: string, name: string): Promise<void> {
  await adminMutate(secret, `/users/${encodeURIComponent(name)}/reset-senha`, {})
}

async function adminMutate(secret: string, path: string, body: unknown): Promise<void> {
  const res = await fetch(`${ADMIN_BASE}${path}`, {
    method: "POST",
    headers: { "X-Admin-Secret": secret, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  if (res.status === 403) {
    throw new AdminApiError("Segredo de admin inválido ou expirado. Entre de novo.", 403)
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}) as { error?: string; chamados?: number })
    throw new AdminApiError(data.error || `Erro HTTP ${res.status}`, res.status, data.chamados)
  }
}

export async function createSolicitante(secret: string, name: string, email?: string): Promise<void> {
  await adminMutate(secret, "/solicitantes", { name, email: email || undefined })
}

export async function setSolicitanteEmail(secret: string, name: string, email: string): Promise<void> {
  await adminMutate(secret, `/solicitantes/${encodeURIComponent(name)}/email`, { email })
}

export async function setSolicitanteAtivo(secret: string, name: string, ativo: boolean): Promise<void> {
  await adminMutate(secret, `/solicitantes/${encodeURIComponent(name)}/ativo`, { ativo })
}

// Excluir solicitante (2026-11-11). Sem `apagarChamados`, se a pessoa tem chamados o servidor
// responde 409 com a contagem (AdminApiError.chamados) — a tela pergunta de novo e reenvia.
export async function excluirSolicitante(secret: string, name: string, apagarChamados = false): Promise<void> {
  await adminMutate(secret, `/solicitantes/${encodeURIComponent(name)}/excluir`, apagarChamados ? { apagarChamados: true } : {})
}

// Alerta de chamado novo pro admin (2026-08-13) — sem login por pessoa no admin (só
// ADMIN_SECRET compartilhado), a inscrição de push é por NAVEGADOR/DISPOSITIVO: `id` é
// gerado no cliente (ver use-admin-push-notifications.tsx), não no servidor. Reenviar
// com o mesmo `id` sobrescreve (idempotente) — não precisa se preocupar em duplicar.
export async function subscribeAdminPush(secret: string, id: string, subscription: PushSubscriptionJSON): Promise<void> {
  await adminMutate(secret, "/subscribe", { id, subscription })
}

// Diagnóstico de "não estou sendo notificado" (2026-09-15, pedido do usuário) — dispara
// um push REAL de teste pra esse device, pelo mesmo caminho que um chamado novo usaria
// (ver handleAdminSubscribeTest em push-worker.js). Joga o erro pra cima (AdminApiError,
// com a mensagem já pronta pro usuário) em vez de engolir — é o oposto do
// `.catch(console.warn)` que subscribeToAdminPush sempre usou.
export async function testAdminPush(secret: string, id: string): Promise<void> {
  await adminMutate(secret, "/subscribe/test", { id })
}

export function isAtrasado(task: Task): boolean {
  if (!task.due_date) return false
  const status = (task.status?.status || "").toLowerCase()
  // Em espera o prazo está parado: não conta como atrasado (mesma regra da Fila e do Dashboard).
  if (status === "pendente") return false
  const dueDate = Number(task.due_date)
  const referencia = status === "encerrado" && task.date_closed ? Number(task.date_closed) : Date.now()
  return referencia > dueDate
}

// Alerta de SLA prestes a estourar (2026-10-16): chamado ainda em andamento (aberto ou
// em atendimento — "pendente" tem o SLA pausado, "encerrado" já acabou) cujo prazo cai
// nos próximos `limiteMin` minutos. Já passou do prazo = isAtrasado, não isto.
export const SLA_ALERTA_MIN = 15
export function venceLogo(task: Task, limiteMin = SLA_ALERTA_MIN): boolean {
  if (!task.due_date) return false
  const status = (task.status?.status || "").toLowerCase()
  if (status !== "aberto" && status !== "em atendimento") return false
  const falta = Number(task.due_date) - Date.now()
  return falta > 0 && falta <= limiteMin * 60_000
}

// Ordem de atendimento (2026-10-16, revisão de UX pra implantação): com 48 pessoas abrindo
// chamado, o urgente atrasado não pode ficar no meio da coluna. Pra quem ainda está em
// andamento: atrasado, depois "vence logo", depois o resto; dentro de cada grupo por
// prioridade (urgente > alta > normal), prazo mais próximo e, no fim, sem prazo (ex.: os
// chamados importados da ClickUp). "Pendente" tem o SLA pausado, então não vai pro topo
// por atraso. Encerrados: o mais recente primeiro.
const PRIORIDADE_PESO: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 }
function grupoUrgencia(task: Task): number {
  const status = (task.status?.status || "").toLowerCase()
  if (status !== "aberto" && status !== "em atendimento") return 2
  if (isAtrasado(task)) return 0
  if (venceLogo(task)) return 1
  return 2
}
// Primeiro o status (em andamento, pendente, encerrado), depois a regra de cada grupo —
// sem isso o comparador não era transitivo (encerrado comparado por data de fechamento
// contra encerrado, mas por prioridade contra os outros) e o sort dava ordem indefinida
// (achado do revisor, 2026-10-16).
function rankStatus(task: Task): number {
  const status = (task.status?.status || "").toLowerCase()
  if (status === "encerrado") return 2
  if (status === "pendente") return 1
  return 0
}
export function compararUrgencia(a: Task, b: Task): number {
  const ra = rankStatus(a)
  const rb = rankStatus(b)
  if (ra !== rb) return ra - rb
  if (ra === 2) {
    // encerrados: o mais recente primeiro (|| 0 protege contra NaN de data inválida)
    return (Number(b.date_closed ?? b.date_updated ?? 0) || 0) - (Number(a.date_closed ?? a.date_updated ?? 0) || 0)
  }
  const ga = grupoUrgencia(a)
  const gb = grupoUrgencia(b)
  if (ga !== gb) return ga - gb
  const pa = PRIORIDADE_PESO[String(a.priority?.priority ?? "").toLowerCase()] ?? 2
  const pb = PRIORIDADE_PESO[String(b.priority?.priority ?? "").toLowerCase()] ?? 2
  if (pa !== pb) return pa - pb
  const da = a.due_date ? Number(a.due_date) : Number.POSITIVE_INFINITY
  const db = b.due_date ? Number(b.due_date) : Number.POSITIVE_INFINITY
  if (da !== db) return da < db ? -1 : 1
  return (Number(a.date_created ?? 0) || 0) - (Number(b.date_created ?? 0) || 0)
}

// Data completa (com ano), pra onde o dia/mês sozinho confunde — ex.: chamados antigos
// importados. fmtDate (abaixo) omite o ano de propósito, pra caber em card/tabela.
export function fmtDateFull(value: string | number | null | undefined): string {
  if (!value) return "—"
  const d = new Date(Number(value))
  return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
}

export function fmtDate(value: string | number | null | undefined): string {
  if (!value) return "—"
  const d = new Date(Number(value))
  return (
    d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) +
    " " +
    d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
  )
}

// Mesma formatação de fmtMs() em admin.js — min/h/dia, o mais grosso que couber.
export function fmtMs(ms: number | null | undefined): string | null {
  if (!ms || ms <= 0) return null
  const m = Math.round(ms / 60000)
  if (m < 60) return `${m}min`
  const h = Math.floor(m / 60)
  const rm = m % 60
  if (h < 24) return rm > 0 ? `${h}h ${rm}min` : `${h}h`
  const d = Math.floor(h / 24)
  const rh = h % 24
  return rh > 0 ? `${d}d ${rh}h` : `${d}d`
}

// Mesmo shape que /admin/metrics já devolve — ver handleAdminMetrics em push-worker.js.
export type OperadorTempo = { nome: string | null; mediaMs: number; totalChamados: number }
export type Metrics = {
  total: number
  truncated: boolean
  porStatus: Record<string, number>
  porTipo: Record<string, number>
  porSetor: Record<string, number>
  /** Volume por prioridade (chaves 1 urgente, 2 alta, 3 normal) e por operador (id do atendente). */
  porPrioridade: Record<string, number>
  porOperador: Record<string, number>
  sla: { dentroDoSla: number; atrasado: number; dentroDoSlaPercent: number | null; atrasadoPercent: number | null }
  tempoMedioPorOperador: Record<string, OperadorTempo>
  // Nota de satisfação (2026-09-21) — média das notas 1-5 dadas pelos solicitantes,
  // no mesmo escopo de período (desde/ate) do resto das métricas. `mediaNota: null`
  // quando ninguém avaliou nada ainda nesse período.
  satisfacao: { mediaNota: number | null; totalAvaliacoes: number }
  // Marco de início da operação (epoch ms). Só informativo: as métricas contam tudo, e o painel usa isto no atalho "só a operação".
  inicioOperacao?: number
}

// Fase A do roadmap pós-MVP-visual (2026-08-14): `desde`/`ate` (epoch ms, ambos
// opcionais) filtram o agregado por período — `d1GetMetrics`/`handleAdminMetrics`
// já suportam isso no servidor, sem migração de schema (`date_created` já existia).
// Filtros do Dashboard (2026-11-24): combinam entre si (E) e com o período. `operador` vale para
// qualquer atendente do chamado; `prioridade` é 1 urgente, 2 alta, 3 normal.
export type FiltrosMetricas = {
  operador?: number
  setor?: number
  tipo?: number
  prioridade?: number
  status?: string
  solicitante?: string
}

export async function fetchMetrics(secret: string, params?: { desde?: number; ate?: number } & FiltrosMetricas): Promise<Metrics> {
  const qs = new URLSearchParams()
  if (params?.desde != null) qs.set("desde", String(params.desde))
  if (params?.ate != null) qs.set("ate", String(params.ate))
  for (const chave of ["operador", "setor", "tipo", "prioridade", "status", "solicitante"] as const) {
    const v = params?.[chave]
    if (v != null && v !== "") qs.set(chave, String(v))
  }
  const query = qs.toString()
  return adminRequest(secret, `/metrics${query ? `?${query}` : ""}`)
}
