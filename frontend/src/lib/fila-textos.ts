// Textos de um chamado na Fila e na tela de detalhe do celular.
import { OPERADORES } from "@/lib/constants"
import { isAtrasado, venceLogo, fmtDate, fmtMs, type Task } from "@/lib/api"
import { ateQuando } from "@/lib/ticket-helpers"
import { INK, MUTED, URGENT } from "@/lib/mvp-visual"

export function atendenteDe(t: Task): string {
  const a = t.assignees?.[0]
  if (!a) return "Sem atendente"
  return OPERADORES[String(a.id)] || a.username || `#${a.id}`
}

export function quando(t: Task): { texto: string; cor: string; peso: number } {
  const st = (t.status?.status || "").toLowerCase()
  if (st === "encerrado") return { texto: `encerrado ${fmtDate(t.date_closed)}`, cor: MUTED, peso: 500 }
  if (st === "pendente") return { texto: "em espera, prazo pausado", cor: MUTED, peso: 500 }
  if (!t.due_date || !Number.isFinite(Number(t.due_date))) return { texto: "sem prazo definido", cor: MUTED, peso: 500 }
  const due = Number(t.due_date)
  if (isAtrasado(t)) return { texto: `atrasado ${fmtMs(Date.now() - due) ?? "agora"}`, cor: URGENT, peso: 700 }
  if (venceLogo(t, 15)) return { texto: `vence em ${Math.max(1, Math.round((due - Date.now()) / 60_000))} min`, cor: "#9A5A00", peso: 700 }
  return { texto: ateQuando(due), cor: INK, peso: 700 }
}
