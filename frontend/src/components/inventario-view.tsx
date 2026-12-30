// Inventário de equipamentos (estudo do OS800, 2026-11-17).
//
// Do OS800: cards com tombamento, status, tipo, marca/modelo, local, origem
// (patrimônio/locado), nº de série; filtros por tipo/status/origem; paginação.
// Melhorias nossas: contagem de chamados por equipamento (abertos/total), busca que
// ignora acento, filtro "só com chamado aberto", e lista vazia que diz o que fazer.
// 2026-12-29: campos da planilha de controle da TI (responsável, AnyDesk, município...), tabela no computador e
// cartões no celular, contagem por tipo e exportação em CSV.
// Sem foto por enquanto (exigiria upload em R2 por equipamento; dá para somar depois).

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { AlertTriangle, BatteryCharging, Download, Laptop, Monitor, MonitorUp, Network, Package, Plus, Printer, ScanLine, Search, Server, SlidersHorizontal, Wrench } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useAdminAuth } from "@/hooks/use-admin-auth"
import { useIsMobile } from "@/hooks/use-mobile"
import { EquipamentoForm } from "@/components/equipamento-form"
import { SETORES, optionName } from "@/lib/constants"
import {
  fetchEquipamentos,
  linkAnydesk,
  EQUIP_ORIGEM_LABEL,
  EQUIP_STATUS_LABEL,
  EQUIP_TIPO_LABEL,
  type EquipStatus,
  type EquipTipo,
  type Equipamento,
} from "@/lib/equipamentos-api"
import { cn } from "@/lib/utils"

const POR_PAGINA = 24
// Reincidência: 3 ou mais chamados do mesmo equipamento nos últimos 30 dias (limiar pedido pelo usuário).
const LIMIAR_REINCIDENCIA = 3
const reincidente = (e: Equipamento) => (e.chamados30d ?? 0) >= LIMIAR_REINCIDENCIA
const TODOS = "todos"

const ICONE: Record<EquipTipo, typeof Printer> = {
  impressora: Printer,
  computador: Monitor,
  monitor: Monitor,
  notebook: Laptop,
  servidor: Server,
  rede: Network,
  nobreak: BatteryCharging,
  scanner: ScanLine,
  outro: Package,
}

const STATUS_COR: Record<EquipStatus, string> = {
  ativo: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-900",
  manutencao: "bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900",
  reserva: "bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-900",
  baixado: "bg-muted text-muted-foreground border-border",
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()

const setorDe = (e: Equipamento) => (e.setor != null ? optionName(SETORES, e.setor) : null)
const ondeFica = (e: Equipamento) => [setorDe(e), e.local, e.municipio].filter(Boolean).join(" · ")

// Exporta o que está na tela (já filtrado). Texto que começa com = + - @ ganha um apóstrofo: sem isso o Excel
// executaria como fórmula. Ponto e vírgula e BOM: abre certo no Excel em português.
function exportarCsv(lista: Equipamento[]) {
  const colunas: [string, (e: Equipamento) => unknown][] = [
    ["Tombamento", (e) => e.tombamento], ["Identificação", (e) => e.identificacao], ["Tipo", (e) => EQUIP_TIPO_LABEL[e.tipo]],
    ["Marca", (e) => e.marca], ["Modelo", (e) => e.modelo], ["Série", (e) => e.numero_serie], ["Situação", (e) => EQUIP_STATUS_LABEL[e.status]],
    ["Origem", (e) => EQUIP_ORIGEM_LABEL[e.origem]], ["Fornecedor", (e) => e.fornecedor], ["Quem usa", (e) => e.responsavel],
    ["E-mail de quem usa", (e) => e.responsavel_email], ["Setor", setorDe], ["Local", (e) => e.local], ["Unidade", (e) => e.municipio],
    ["Configuração", (e) => e.configuracao], ["Sistema", (e) => e.so],
    ["Office", (e) => e.office], ["Padronizado", (e) => (e.padronizado == null ? null : e.padronizado ? "Sim" : "Não")], ["AnyDesk", (e) => e.anydesk],
    ["Nome na rede", (e) => e.hostname], ["IP", (e) => e.ip],
    ["Data do inventário", (e) => (e.inventariado_em ? new Date(e.inventariado_em).toLocaleDateString("pt-BR") : null)], ["Observação", (e) => e.observacao],
  ]
  const celula = (x: unknown) => {
    const t = x == null ? "" : String(x)
    return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`
  }
  const linhas = [colunas.map(([n]) => celula(n)), ...lista.map((e) => colunas.map(([, f]) => celula(f(e))))]
  const url = URL.createObjectURL(new Blob(["\ufeff" + linhas.map((l) => l.join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }))
  const a = document.createElement("a")
  a.href = url
  a.download = `inventario-ti-${new Date().toLocaleDateString("sv-SE")}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function InventarioView({ abrirId, onAbrirPessoa }: { abrirId?: string; onAbrirPessoa?: (id: string) => void }) {
  const { secret } = useAdminAuth()
  const isMobile = useIsMobile()
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["equipamentos"],
    queryFn: () => fetchEquipamentos(secret),
  })

  const [busca, setBusca] = useState("")
  const [tipo, setTipo] = useState<string>(TODOS)
  const [status, setStatus] = useState<string>(TODOS)
  const [origem, setOrigem] = useState<string>(TODOS)
  const [setor, setSetor] = useState<string>(TODOS)
  const [municipio, setMunicipio] = useState<string>(TODOS)
  const [soForaDoPadrao, setSoForaDoPadrao] = useState(false)
  const [filtrosAbertos, setFiltrosAbertos] = useState(false)
  const [soComChamado, setSoComChamado] = useState(false)
  const [soReincidentes, setSoReincidentes] = useState(false)
  const [pagina, setPagina] = useState(1)
  // null = fechado; "novo" = cadastro; objeto = edição
  const [editando, setEditando] = useState<Equipamento | "novo" | null>(null)
  // Veio pelo atalho da ficha da pessoa: abre a máquina assim que a lista chegar.
  const [pendente, setPendente] = useState(abrirId)
  if (pendente && data) {
    setPendente(undefined)
    setEditando(data.equipamentos.find((e) => e.id === pendente) ?? null)
  }
  const onNovo = () => setEditando("novo")
  const onAbrir = (e: Equipamento) => setEditando(e)

  const filtrados = useMemo(() => {
    const q = semAcento(busca.trim())
    return (data?.equipamentos ?? []).filter((e) => {
      if (tipo !== TODOS && e.tipo !== tipo) return false
      if (status !== TODOS && e.status !== status) return false
      if (origem !== TODOS && e.origem !== origem) return false
      if (setor !== TODOS && String(e.setor) !== setor) return false
      if (municipio !== TODOS && e.municipio !== municipio) return false
      if (soForaDoPadrao && e.padronizado !== 0) return false
      if (soComChamado && !e.chamadosAbertos) return false
      if (soReincidentes && !reincidente(e)) return false
      if (!q) return true
      const alvo = [e.tombamento, e.marca, e.modelo, e.numero_serie, e.local, setorDe(e), e.identificacao, e.responsavel, e.responsavel_email, e.anydesk, e.municipio, e.hostname]
        .filter(Boolean)
        .join(" ")
      return semAcento(alvo).includes(q)
    })
  }, [data, busca, tipo, status, origem, setor, municipio, soForaDoPadrao, soComChamado, soReincidentes])

  const todos = data?.equipamentos ?? []
  const porTipo = (Object.keys(EQUIP_TIPO_LABEL) as EquipTipo[])
    .map((t) => ({ t, n: todos.filter((e) => e.tipo === t).length }))
    .filter((x) => x.n > 0)
  const emManutencao = todos.filter((e) => e.status === "manutencao").length
  const foraDoPadrao = todos.filter((e) => e.padronizado === 0).length
  const municipios = Object.fromEntries([...new Set(todos.map((e) => e.municipio).filter((m): m is string => !!m))].sort().map((m) => [m, m]))
  const setoresUsados = Object.fromEntries(SETORES.filter((x) => todos.some((e) => e.setor === x.orderindex)).map((x) => [String(x.orderindex), x.name]))
  const limpar = () => {
    setBusca("")
    for (const f of [setTipo, setStatus, setOrigem, setSetor, setMunicipio]) f(TODOS)
    for (const f of [setSoForaDoPadrao, setSoComChamado, setSoReincidentes]) f(false)
    setPagina(1)
  }
  const filtrosAtivos = [status, origem, setor, municipio].filter((x) => x !== TODOS).length + Number(soComChamado) + Number(soReincidentes)

  const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA))
  const paginaAtual = Math.min(pagina, paginas)
  const visiveis = filtrados.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA)
  const mudaFiltro = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v)
    setPagina(1)
  }

  return (
    <div className="flex flex-col gap-4 max-md:[&_[data-slot=button]]:min-h-11 max-md:[&_[data-slot=input]]:min-h-11 max-md:[&_[data-slot=select-trigger]]:min-h-11 max-md:[&_label]:min-h-11">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 basis-full sm:flex-1 sm:basis-64">
          <span className="sr-only">Buscar equipamento</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={busca}
            onChange={(e) => mudaFiltro(setBusca)(e.target.value)}
            placeholder="Buscar por tombamento, pessoa, modelo, série, AnyDesk ou local…"
            className="bg-card pl-9"
          />
        </label>
        <Button variant="outline" disabled={!filtrados.length} onClick={() => exportarCsv(filtrados)}>
          <Download aria-hidden /> Exportar CSV
        </Button>
        <Button onClick={onNovo}><Plus aria-hidden /> Novo equipamento</Button>
      </div>

      {todos.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Resumo por tipo e situação">
          <Resumo rotulo="Todos" n={todos.length} ativo={filtrados.length === todos.length} onClick={limpar} />
          {porTipo.map(({ t, n }) => (
            <Resumo key={t} rotulo={EQUIP_TIPO_LABEL[t]} n={n} ativo={tipo === t} onClick={() => mudaFiltro(setTipo)(tipo === t ? TODOS : t)} />
          ))}
          {(emManutencao > 0 || status === "manutencao") && (
            <Resumo alerta rotulo="Em manutenção" n={emManutencao} ativo={status === "manutencao"} onClick={() => mudaFiltro(setStatus)(status === "manutencao" ? TODOS : "manutencao")} />
          )}
          {(foraDoPadrao > 0 || soForaDoPadrao) && (
            <Resumo alerta rotulo="Não padronizados" n={foraDoPadrao} ativo={soForaDoPadrao} onClick={() => mudaFiltro(setSoForaDoPadrao)(!soForaDoPadrao)} />
          )}
        </div>
      )}

      {isMobile && (
        <Button variant="outline" className="self-start" aria-expanded={filtrosAbertos} onClick={() => setFiltrosAbertos(!filtrosAbertos)}>
          <SlidersHorizontal aria-hidden /> Filtros{filtrosAtivos > 0 ? ` (${filtrosAtivos})` : ""}
        </Button>
      )}
      {(!isMobile || filtrosAbertos) && (
        <div className="grid grid-cols-2 gap-2 rounded-xl border bg-card p-3 lg:grid-cols-3 xl:grid-cols-6">
          <Filtro valor={status} onChange={mudaFiltro(setStatus)} rotulo="Situação" opcoes={EQUIP_STATUS_LABEL} />
          <Filtro valor={setor} onChange={mudaFiltro(setSetor)} rotulo="Setor" opcoes={setoresUsados} />
          <Filtro valor={municipio} onChange={mudaFiltro(setMunicipio)} rotulo="Unidade" opcoes={municipios} />
          <Filtro valor={origem} onChange={mudaFiltro(setOrigem)} rotulo="Origem" opcoes={EQUIP_ORIGEM_LABEL} />
          <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm">
            <input type="checkbox" checked={soComChamado} onChange={(e) => mudaFiltro(setSoComChamado)(e.target.checked)} />
            Com chamado aberto
          </label>
          <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm" title={`${LIMIAR_REINCIDENCIA} ou mais chamados em 30 dias`}>
            <input type="checkbox" checked={soReincidentes} onChange={(e) => mudaFiltro(setSoReincidentes)(e.target.checked)} />
            Só reincidentes
          </label>
        </div>
      )}

      {error && !data ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-2">
            Não foi possível carregar o inventário.
            <Button size="sm" variant="outline" onClick={() => refetch()}>Tentar de novo</Button>
          </AlertDescription>
        </Alert>
      ) : isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-40 rounded-xl" />)}
        </div>
      ) : !data?.equipamentos.length ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          Nenhum equipamento cadastrado ainda. Comece pelas impressoras: são as que mais geram chamado. Clique em "Novo equipamento".
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {filtrados.length === data.equipamentos.length
              ? `${filtrados.length} equipamentos`
              : `${filtrados.length} de ${data.equipamentos.length} equipamentos`}
          </p>
          {filtrados.length === 0 ? (
            <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              Nenhum equipamento com esses filtros.{" "}
              <Button variant="link" className="h-auto p-0" onClick={limpar}>Limpar filtros</Button>
            </p>
          ) : !isMobile ? (
            <Tabela lista={visiveis} onAbrir={onAbrir} />
          ) : (
            <ul className="grid grid-cols-1 gap-3">
              {visiveis.map((e) => (
                <li key={e.id}>
                  <CardEquipamento e={e} onAbrir={onAbrir} />
                </li>
              ))}
            </ul>
          )}
          {paginas > 1 && (
            <nav className="flex items-center justify-center gap-2" aria-label="Páginas">
              <Button size="sm" variant="outline" disabled={paginaAtual === 1} onClick={() => setPagina(paginaAtual - 1)}>Anterior</Button>
              <span className="text-sm text-muted-foreground">Página {paginaAtual} de {paginas}</span>
              <Button size="sm" variant="outline" disabled={paginaAtual === paginas} onClick={() => setPagina(paginaAtual + 1)}>Próxima</Button>
            </nav>
          )}
        </>
      )}
      {editando && <EquipamentoForm equipamento={editando === "novo" ? null : editando} onAbrirPessoa={onAbrirPessoa} onClose={() => setEditando(null)} />}
    </div>
  )
}

function Resumo({ rotulo, n, ativo, alerta, onClick }: { rotulo: string; n: number; ativo: boolean; alerta?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={cn(
        "flex min-h-11 cursor-pointer items-center gap-2 rounded-full border bg-card px-3 text-sm transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:min-h-9",
        alerta && "border-amber-300 text-amber-900 dark:border-amber-900 dark:text-amber-200",
        ativo && "border-primary bg-primary text-primary-foreground hover:bg-primary/90 dark:text-primary-foreground",
      )}
    >
      {rotulo} <span className="font-semibold tabular-nums">{n}</span>
    </button>
  )
}

function Situacao({ e }: { e: Equipamento }) {
  return <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap", STATUS_COR[e.status])}>{EQUIP_STATUS_LABEL[e.status]}</span>
}

function textoChamados(e: Equipamento) {
  if (e.chamadosAbertos) return `${e.chamadosAbertos} chamado${e.chamadosAbertos > 1 ? "s" : ""} aberto${e.chamadosAbertos > 1 ? "s" : ""} · ${e.chamadosTotal} no total`
  if (e.chamadosTotal) return `${e.chamadosTotal} chamado${e.chamadosTotal > 1 ? "s" : ""} no histórico`
  return "Nenhum chamado ainda"
}

// A linha inteira abre o equipamento no clique; para teclado e leitor de tela, o alvo é o botão da etiqueta.
function Tabela({ lista, onAbrir }: { lista: Equipamento[]; onAbrir: (e: Equipamento) => void }) {
  const th = "px-3 py-2 text-left font-medium whitespace-nowrap"
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th scope="col" className={th}>Etiqueta</th>
            <th scope="col" className={th}>Equipamento</th>
            <th scope="col" className={th}>Quem usa</th>
            <th scope="col" className={th}>Onde fica</th>
            <th scope="col" className={th}>Situação</th>
            <th scope="col" className={th}>Chamados</th>
            <th scope="col" className={th}>Acesso remoto</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {lista.map((e) => {
            const Icone = ICONE[e.tipo] ?? Package
            const conectar = linkAnydesk(e.anydesk)
            return (
              <tr key={e.id} onClick={() => onAbrir(e)} className="cursor-pointer hover:bg-muted/60">
                <td className="px-3 py-2 align-top">
                  <button
                    type="button"
                    onClick={(ev) => { ev.stopPropagation(); onAbrir(e) }}
                    aria-label={`Abrir ${[e.tombamento ?? "sem etiqueta", e.identificacao, EQUIP_TIPO_LABEL[e.tipo]].filter(Boolean).join(", ")}`}
                    className="cursor-pointer text-left font-mono text-xs whitespace-nowrap rounded focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {e.tombamento ?? "sem etiqueta"}
                  </button>
                  {e.identificacao && <p className="text-xs text-muted-foreground">{e.identificacao}</p>}
                </td>
                <td className="px-3 py-2 align-top">
                  <div className="flex gap-2">
                    <Icone className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <div>
                      <p className="font-medium">{[e.marca, e.modelo].filter(Boolean).join(" · ") || "Modelo não informado"}</p>
                      <p className="text-xs text-muted-foreground">
                        {[EQUIP_TIPO_LABEL[e.tipo], e.configuracao, e.origem === "locado" ? `Locado${e.fornecedor ? ` · ${e.fornecedor}` : ""}` : null].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2 align-top">
                  {e.responsavel ?? <span className="text-muted-foreground">Uso comum</span>}
                  {e.responsavel && !e.pessoas && <p className="text-xs text-amber-800 dark:text-amber-300">Sem ficha ligada</p>}
                </td>
                <td className="px-3 py-2 align-top">{ondeFica(e) || <span className="text-muted-foreground">Não informado</span>}</td>
                <td className="px-3 py-2 align-top"><Situacao e={e} /></td>
                <td className="px-3 py-2 align-top text-xs">
                  <p className={e.chamadosAbertos ? "font-medium text-amber-800 dark:text-amber-300" : "text-muted-foreground"}>{textoChamados(e)}</p>
                  {reincidente(e) && (
                    <p className="flex items-center gap-1 font-medium text-red-800 dark:text-red-300">
                      <AlertTriangle className="size-3.5 shrink-0" aria-hidden /> Reincidente: {e.chamados30d} chamados nos últimos 30 dias
                    </p>
                  )}
                </td>
                <td className="px-3 py-2 align-top">
                  {conectar ? (
                    <Button asChild size="sm" variant="outline" onClick={(ev) => ev.stopPropagation()}>
                      <a href={conectar} aria-label={`Conectar pelo AnyDesk em ${e.identificacao ?? e.tombamento ?? "equipamento sem etiqueta"}`}><MonitorUp aria-hidden /> Conectar</a>
                    </Button>
                  ) : (
                    <span className="text-muted-foreground"><span aria-hidden>–</span><span className="sr-only">Sem AnyDesk</span></span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Filtro({
  valor,
  onChange,
  rotulo,
  opcoes,
}: {
  valor: string
  onChange: (v: string) => void
  rotulo: string
  opcoes: Record<string, string>
}) {
  return (
    <Select value={valor} onValueChange={onChange}>
      <SelectTrigger className="w-full min-w-0" aria-label={rotulo}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={TODOS}>{rotulo}: todos</SelectItem>
        {Object.entries(opcoes).map(([v, l]) => (
          <SelectItem key={v} value={v}>{l}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function CardEquipamento({ e, onAbrir }: { e: Equipamento; onAbrir?: (e: Equipamento) => void }) {
  const Icone = ICONE[e.tipo] ?? Package
  const conteudo = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="rounded bg-muted px-2 py-0.5 font-mono text-xs">{[e.tombamento ?? "sem etiqueta", e.identificacao].filter(Boolean).join(" · ")}</span>
        <Situacao e={e} />
      </div>
      <div className="flex items-center gap-2">
        <Icone className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0">
          <p className="font-semibold">{EQUIP_TIPO_LABEL[e.tipo]}</p>
          <p className="text-sm break-words text-primary">{[e.marca, e.modelo].filter(Boolean).join(" · ") || "Modelo não informado"}</p>
        </div>
      </div>
      {e.responsavel && <p className="text-sm">{e.responsavel}</p>}
      <p className="min-w-0 text-sm break-words text-muted-foreground">
        {ondeFica(e) || "Local não informado"}
      </p>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="rounded-full border px-2 py-0.5">{e.origem === "locado" ? `Locado${e.fornecedor ? ` · ${e.fornecedor}` : ""}` : "Patrimônio"}</span>
        {e.numero_serie && <span className="min-w-0 break-all text-muted-foreground">Série {e.numero_serie}</span>}
        {e.ip && <span className="font-mono text-muted-foreground">{e.ip}</span>}
      </div>
      {reincidente(e) && (
        <p className="flex items-center gap-1 rounded-md bg-red-50 px-2 py-1 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          <AlertTriangle className="size-3.5" aria-hidden />
          Reincidente: {e.chamados30d} chamados nos últimos 30 dias. Vale trocar ou revisar.
        </p>
      )}
      <p className={cn("flex items-center gap-1 text-xs", e.chamadosAbertos ? "font-medium text-amber-800 dark:text-amber-300" : "text-muted-foreground")}>
        <Wrench className="size-3.5" aria-hidden />
        {textoChamados(e)}
      </p>
    </>
  )
  const classe = "flex h-full w-full min-w-0 flex-col gap-2 rounded-xl border bg-card p-4 text-left"
  return onAbrir ? (
    <button type="button" onClick={() => onAbrir(e)} className={cn(classe, "cursor-pointer transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none")}>
      {conteudo}
    </button>
  ) : (
    <div className={classe}>{conteudo}</div>
  )
}
