import { Dialog } from "radix-ui"
import { ArrowLeft, Paperclip } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useAgora } from "@/hooks/use-agora"
import { PRIORITY_MAP, SETORES, SETOR_FIELD_ID, SOLUCAO_FIELD_ID, STATUS_MAP, TIPOS, TIPO_FIELD_ID, optionName } from "@/lib/constants"
import { getCF, fmtDateFull, type Task } from "@/lib/api"
import { numeroChamado } from "@/lib/ticket-helpers"
import { atendenteDe, quando } from "@/lib/fila-textos"

// Chamado em tela cheia NO CELULAR (redesign, etapa 2): o problema por inteiro e as ações
// embaixo, ao alcance do polegar. O "voltar" do aparelho fecha (ver use-voltar-fecha).
export function DetalheChamado({
  task,
  onFechar,
  onGerenciar,
  onAceitar,
  onEncerrar,
  onRetomar,
}: {
  task: Task | null
  onFechar: () => void
  onGerenciar: (t: Task) => void
  onAceitar: (t: Task) => void
  onEncerrar: (t: Task) => void
  onRetomar: (t: Task) => void
}) {
  useAgora(30_000)
  if (!task) return null

  const st = (task.status?.status || "").toLowerCase()
  const prio = PRIORITY_MAP[String(task.priority?.priority ?? "").toLowerCase()]
  const prazo = quando(task)
  const descricao = (task.text_content || task.description || "").toString().trim()
  const solucao = String(getCF(task, SOLUCAO_FIELD_ID) ?? "").trim()
  const setor = optionName(SETORES, Number(getCF(task, SETOR_FIELD_ID)))
  const tipo = TIPOS.find((x) => x.orderindex === Number(getCF(task, TIPO_FIELD_ID)))?.name ?? ""
  const anexos = task.anexos_count ?? 0
  const acao =
    st === "aberto" ? { rotulo: "Aceitar", fn: onAceitar }
    : st === "em atendimento" ? { rotulo: "Encerrar", fn: onEncerrar }
    : st === "pendente" ? { rotulo: "Retomar", fn: onRetomar }
    : null
  const dados = [
    ["Quem pediu", task.solicitante || "Não informado"],
    ["Setor", setor],
    ["Tipo", tipo],
    ["Atendente", atendenteDe(task)],
    ["Aberto em", fmtDateFull(task.date_created)],
  ].filter(([, v]) => v)

  return (
    <Dialog.Root open onOpenChange={(aberto) => !aberto && onFechar()}>
      <Dialog.Portal>
        {/* o Overlay é quem trava a rolagem da lista por trás */}
        <Dialog.Overlay className="fixed inset-0 z-40 bg-background" />
        <Dialog.Content
          aria-describedby={undefined}
          tabIndex={-1}
          // o foco vai para a tela, não para o "voltar" (que aparecia marcado a cada abertura)
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            ;(e.currentTarget as HTMLElement).focus()
          }}
          className="outline-none fixed inset-0 z-40 flex flex-col bg-background text-foreground"
        >
          <header className="flex min-h-14 items-center gap-1 border-b border-border px-2">
            <Dialog.Close asChild>
              <Button variant="ghost" className="size-11" aria-label="Voltar para a lista">
                <ArrowLeft className="size-5" />
              </Button>
            </Dialog.Close>
            <span className="font-semibold tabular-nums">Chamado {numeroChamado(task)}</span>
          </header>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
            <Dialog.Title className="text-xl font-semibold break-words">{task.name || "(sem título)"}</Dialog.Title>
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-full border border-border px-2.5 py-0.5 font-medium">{(STATUS_MAP as Record<string, { label: string }>)[st]?.label ?? st}</span>
              {prio && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-0.5 font-medium">
                  <span aria-hidden className="size-2 rounded-full" style={{ background: prio.color }} />
                  {prio.label}
                </span>
              )}
              <span style={{ color: prazo.cor, fontWeight: prazo.peso }}>{prazo.texto}</span>
            </p>
            <p className="break-words whitespace-pre-line">{descricao || "(sem descrição)"}</p>
            {anexos > 0 && (
              // os arquivos abrem pelo "Gerenciar", onde já existe a lista
              <Button variant="outline" className="min-h-11" onClick={() => onGerenciar(task)}>
                <Paperclip aria-hidden /> Ver {anexos === 1 ? "1 anexo" : `${anexos} anexos`}
              </Button>
            )}
            {solucao && (
              <p className="break-words whitespace-pre-line">
                <b>Solução:</b> {solucao}
              </p>
            )}
            <dl className="divide-y divide-border border-y border-border text-sm">
              {dados.map(([rotulo, valor]) => (
                <div key={rotulo} className="flex justify-between gap-4 py-2.5">
                  <dt className="shrink-0 text-foreground/60">{rotulo}</dt>
                  <dd className="min-w-0 text-right font-medium break-words">{valor}</dd>
                </div>
              ))}
            </dl>
          </div>

          <footer className="flex gap-2 border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <Button variant="outline" className="min-h-12 flex-1 text-base" onClick={() => onGerenciar(task)}>
              Gerenciar
            </Button>
            {acao && (
              <Button className="min-h-12 flex-[2] text-base" onClick={() => acao.fn(task)}>
                {acao.rotulo}
              </Button>
            )}
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
