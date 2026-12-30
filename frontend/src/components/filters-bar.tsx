import { useState, type CSSProperties, type ReactNode } from "react"
import { Search, SlidersHorizontal, X } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { TIPOS, SETORES, OPERADORES, STATUS_MAP, STATUS_ORDER } from "@/lib/constants"
import type { Filtros } from "@/lib/api"

const TODOS = "__todos__"

// Redesign (Fase A do roadmap pós-MVP-visual, 2026-08-14) — mais compacto/denso, com
// badge "N filtros" contando quantos dos 5 estão ativos, no espírito do mockup
// aprovado (ver Artifact publicado na sessão). Mesma lógica de sempre por baixo —
// set()/limpar() intocados, só o layout mudou.
export function FiltersBar({
  filtros,
  onChange,
  solicitantes,
  busca,
  onBuscaChange,
  mostrarStatus,
  compacto = false,
  extras,
}: {
  filtros: Filtros
  onChange: (f: Filtros) => void
  solicitantes: string[]
  busca: string
  onBuscaChange: (v: string) => void
  mostrarStatus: boolean
  /** Celular: só a busca fica à vista; o resto abre pelo botão "Filtros". */
  compacto?: boolean
  /** Controles que, no celular, moram junto dos filtros (modo de visualização e CSV). */
  extras?: ReactNode
}) {
  const [aberto, setAberto] = useState(false)
  function set(field: keyof Filtros, value: string) {
    onChange({ ...filtros, [field]: value === TODOS ? undefined : value })
  }

  function limpar() {
    onChange({})
    onBuscaChange("")
  }

  const filtrosAtivos = Object.values(filtros).filter(Boolean).length

  const selects = (
    <>
      {mostrarStatus && (
        <CompactSelect value={filtros.status ?? TODOS} onChange={(v) => set("status", v)} placeholder="Status: Todos">
          {STATUS_ORDER.map((s) => (
            <SelectItem key={s} value={s}>{STATUS_MAP[s].label}</SelectItem>
          ))}
        </CompactSelect>
      )}

      <CompactSelect value={filtros.setor ?? TODOS} onChange={(v) => set("setor", v)} placeholder="Setor: Todos">
        {SETORES.map((s) => (
          <SelectItem key={s.orderindex} value={String(s.orderindex)}>{s.name}</SelectItem>
        ))}
      </CompactSelect>

      <CompactSelect value={filtros.tipo ?? TODOS} onChange={(v) => set("tipo", v)} placeholder="Tipo: Todos">
        {TIPOS.map((t) => (
          <SelectItem key={t.orderindex} value={String(t.orderindex)}>{t.name}</SelectItem>
        ))}
      </CompactSelect>

      <CompactSelect value={filtros.operador ?? TODOS} onChange={(v) => set("operador", v)} placeholder="Operador: Todos">
        {Object.entries(OPERADORES).map(([id, nome]) => (
          <SelectItem key={id} value={id}>{nome}</SelectItem>
        ))}
      </CompactSelect>

      <CompactSelect value={filtros.solicitante ?? TODOS} onChange={(v) => set("solicitante", v)} placeholder="Solicitante: Todos">
        {solicitantes.map((nome) => (
          <SelectItem key={nome} value={nome}>{nome}</SelectItem>
        ))}
      </CompactSelect>
    </>
  )
  const campoBusca = (
    <div className="flex min-w-0 flex-1 sm:min-w-48 items-center gap-1.5 rounded-md border border-input bg-transparent px-2.5 py-1.5">
        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <input
          id="busca-chamados"
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          placeholder="Buscar por título ou solicitante..."
          aria-label="Buscar chamados"
          value={busca}
          onChange={(e) => onBuscaChange(e.target.value)}
        />
      </div>
  )
  const botaoLimpar = (filtrosAtivos > 0 || busca) && (
        <Button variant="ghost" size="sm" onClick={limpar} className={`gap-1 text-muted-foreground ${compacto ? "min-h-11" : ""}`}>
          <X className="h-3.5 w-3.5" /> Limpar
        </Button>
      )

  if (compacto) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-2.5 shadow-sm">
        <div className="flex items-center gap-2">
          {campoBusca}
          <Button variant="outline" className="min-h-11 shrink-0 gap-1.5" aria-expanded={aberto} aria-controls={aberto ? "painel-filtros" : undefined} onClick={() => setAberto((v) => !v)}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden /> Filtros{filtrosAtivos > 0 ? ` (${filtrosAtivos})` : ""}
          </Button>
        </div>
        {/* Com o painel fechado, o "Limpar" continua à mão. */}
        {!aberto && botaoLimpar && <div>{botaoLimpar}</div>}
        {aberto && (
          <div id="painel-filtros" className="flex flex-col gap-2.5 border-t border-border pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {selects}
              {botaoLimpar}
            </div>
            {extras}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2.5 shadow-sm">
      {selects}

      {filtrosAtivos > 0 && (
        <Badge variant="secondary" className="font-semibold">
          {filtrosAtivos} {filtrosAtivos === 1 ? "filtro" : "filtros"}
        </Badge>
      )}

      {campoBusca}

      {botaoLimpar}
    </div>
  )
}

function CompactSelect({
  value,
  onChange,
  placeholder,
  children,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  children: React.ReactNode
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      {/* truncate-chip — achado do revisor (2026-08-17, consolidado em 2026-09-11):
          SelectTrigger é w-fit por padrão; nome de solicitante (cadastro livre em
          usuarios-view.tsx, sem limite) podia alargar o chip indefinidamente na
          barra de filtros. Utilitário compartilhado com a coluna Solicitante da
          Tabela (ver .truncate-chip em index.css) em vez de max-w-* ad-hoc. */}
      <SelectTrigger size="sm" className="h-8 truncate-chip bg-transparent text-xs font-medium" style={{ "--truncate-chip-w": "12rem" } as CSSProperties}>
        {/* Com um filtro escolhido o chip mostrava só "Operador B", sem dizer de QUE filtro
            é (achado de UX 2026-10-16) — mantém o rótulo: "Operador: Operador B". */}
        {value !== TODOS && <span className="shrink-0 text-muted-foreground">{placeholder.split(":")[0]}:</span>}
        <SelectValue placeholder={placeholder}>{value === TODOS ? placeholder : undefined}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={TODOS}>Todos</SelectItem>
        {children}
      </SelectContent>
    </Select>
  )
}
