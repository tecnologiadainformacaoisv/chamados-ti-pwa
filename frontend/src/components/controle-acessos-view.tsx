// Controle de Acessos (2026-12-29): quem tem conta no Titan e no OMIE, o equipamento de cada um e o que precisa
// ser conferido. Só admin. Veio do painel local que lia os CSV.

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { AlertTriangle, Download, Plus, Search, SlidersHorizontal, Upload } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useAdminAuth } from "@/hooks/use-admin-auth"
import { useIsMobile } from "@/hooks/use-mobile"
import { ColaboradorForm } from "@/components/colaborador-form"
import { ImportarAcessos } from "@/components/importar-acessos"
import { csvCell } from "@/lib/export-csv"
import { OMIE_LABEL, TIPO_LABEL, TITAN_LABEL, fetchColaboradores, motivosRevisar, type Colaborador } from "@/lib/colaboradores-api"
import { cn } from "@/lib/utils"

const TODOS = "todos"
type Grupo = "todos" | "revisar" | "colaborador" | "conta" | "setorial" | "desligado"
const GRUPOS: [Grupo, string, (c: Colaborador) => boolean][] = [
  ["todos", "Todos", () => true],
  ["revisar", "Revisar", (c) => motivosRevisar(c).length > 0],
  ["colaborador", "Pessoas", (c) => c.tipo === "colaborador" && !c.desligado_em],
  ["conta", "Contas adicionais", (c) => c.tipo === "conta"],
  ["setorial", "Institucionais", (c) => c.tipo === "setorial" && !c.desligado_em],
  ["desligado", "Desligados", (c) => !!c.desligado_em],
]

const onde = (c: Colaborador) => (c.tipo === "colaborador" ? [c.setor, c.unidade].filter(Boolean).join(" · ") : c.tipo === "conta" ? `Titular: ${c.titular ?? "ninguém"}` : "Institucional")
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
const titan = (c: Colaborador) => (c.titan_situacao ? [TITAN_LABEL[c.titan_situacao], c.titan_nivel ? `nível ${c.titan_nivel}` : null].filter(Boolean).join(" · ") : null)
const omie = (c: Colaborador) => (c.omie_situacao ? [OMIE_LABEL[c.omie_situacao], c.omie_grupo].filter(Boolean).join(" · ") : null)
const equipamentos = (c: Colaborador) => c.equipamentos.map((e) => e.identificacao ?? e.tombamento ?? e.modelo ?? "sem etiqueta").join(", ")

function exportar(lista: Colaborador[]) {
  const colunas: [string, (c: Colaborador) => unknown][] = [
    ["Nome", (c) => c.nome], ["Tipo", (c) => TIPO_LABEL[c.tipo]], ["E-mail", (c) => c.email], ["Cargo", (c) => c.cargo], ["Setor", (c) => c.setor], ["Unidade", (c) => c.unidade], ["Titular", (c) => c.titular],
    ["Titan", titan], ["OMIE", omie], ["Equipamento", equipamentos],
    ["Desligado em", (c) => (c.desligado_em ? new Date(c.desligado_em).toLocaleDateString("pt-BR") : null)],
    ["Revisar", (c) => motivosRevisar(c).join("; ")], ["Observação", (c) => c.observacao],
  ]
  const linhas = [colunas.map(([n]) => csvCell(n)), ...lista.map((c) => colunas.map(([, f]) => csvCell(f(c))))]
  const url = URL.createObjectURL(new Blob(["\ufeff" + linhas.map((l) => l.join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }))
  const a = document.createElement("a")
  a.href = url
  a.download = `acessos-ti-${new Date().toLocaleDateString("sv-SE")}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function ControleAcessosView({ abrirId, onAbrirMaquina }: { abrirId?: string; onAbrirMaquina: (id: string) => void }) {
  const { secret } = useAdminAuth()
  const isMobile = useIsMobile()
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["colaboradores"], queryFn: () => fetchColaboradores(secret) })
  const [busca, setBusca] = useState("")
  const [grupo, setGrupo] = useState<Grupo>("todos")
  const [setor, setSetor] = useState(TODOS)
  const [sitTitan, setSitTitan] = useState(TODOS)
  const [sitOmie, setSitOmie] = useState(TODOS)
  // Guarda só o id: depois de salvar, a ficha aberta mostra o dado novo.
  const [aberta, setAberta] = useState<string | null>(abrirId ?? null)
  const [unidade, setUnidade] = useState(TODOS)
  const [importando, setImportando] = useState(false)
  const [filtrosAbertos, setFiltrosAbertos] = useState(false)
  const filtrosAtivos = [setor, unidade, sitTitan, sitOmie].filter((x) => x !== TODOS).length
  const limpar = () => { setBusca(""); setGrupo("todos"); setSetor(TODOS); setUnidade(TODOS); setSitTitan(TODOS); setSitOmie(TODOS) }

  const todos = useMemo(() => data?.colaboradores ?? [], [data])
  const filtrados = useMemo(() => {
    const q = semAcento(busca.trim())
    const doGrupo = GRUPOS.find(([g]) => g === grupo)![2]
    return todos.filter((c) =>
      doGrupo(c) &&
      (setor === TODOS || c.setor === setor) &&
      (unidade === TODOS || c.unidade === unidade) &&
      (sitTitan === TODOS || c.titan_situacao === sitTitan) &&
      (sitOmie === TODOS || c.omie_situacao === sitOmie) &&
      (!q || semAcento([c.nome, c.email, c.cargo, c.setor, c.unidade, c.titular, c.omie_usuario, c.gmail, equipamentos(c)].filter(Boolean).join(" ")).includes(q)),
    )
  }, [todos, busca, grupo, setor, unidade, sitTitan, sitOmie])
  const setores = Object.fromEntries([...new Set(todos.map((c) => c.setor).filter((s): s is string => !!s))].sort().map((s) => [s, s]))
  const unidades = Object.fromEntries([...new Set(todos.map((c) => c.unidade).filter((s): s is string => !!s))].sort().map((s) => [s, s]))
  const ficha = aberta && aberta !== "nova" ? (todos.find((c) => c.id === aberta) ?? null) : null

  return (
    <div className="flex flex-col gap-4 max-md:[&_[data-slot=button]]:min-h-11 max-md:[&_[data-slot=input]]:min-h-11 max-md:[&_[data-slot=select-trigger]]:min-h-11">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 basis-full sm:flex-1 sm:basis-64">
          <span className="sr-only">Buscar pessoa</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, e-mail, cargo, setor ou equipamento…" className="bg-card pl-9" />
        </label>
        <Button variant="outline" disabled={!data} onClick={() => setImportando(true)}><Upload aria-hidden /> Atualizar por CSV</Button>
        <Button variant="outline" disabled={!filtrados.length} onClick={() => exportar(filtrados)}><Download aria-hidden /> Exportar CSV</Button>
        <Button onClick={() => setAberta("nova")}><Plus aria-hidden /> Nova pessoa</Button>
      </div>

      {todos.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Resumo">
            {GRUPOS.map(([g, rotulo, f]) => (
              <button
                key={g}
                type="button"
                aria-pressed={grupo === g}
                onClick={() => setGrupo(g)}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2 rounded-full border bg-card px-3 text-sm transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:min-h-9",
                  g === "revisar" && "border-amber-300 text-amber-900 dark:border-amber-900 dark:text-amber-200",
                  grupo === g && "border-primary bg-primary text-primary-foreground hover:bg-primary/90 dark:text-primary-foreground",
                )}
              >
                {rotulo} <span className="font-semibold tabular-nums">{todos.filter(f).length}</span>
              </button>
            ))}
          </div>
          {isMobile && (
            <Button variant="outline" className="self-start" aria-expanded={filtrosAbertos} onClick={() => setFiltrosAbertos(!filtrosAbertos)}>
              <SlidersHorizontal aria-hidden /> Filtros{filtrosAtivos > 0 ? ` (${filtrosAtivos})` : ""}
            </Button>
          )}
          <div className={cn("grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-2 lg:grid-cols-4", isMobile && !filtrosAbertos && "hidden")}>
            <Filtro rotulo="Setor" valor={setor} onChange={setSetor} opcoes={setores} />
            <Filtro rotulo="Unidade" valor={unidade} onChange={setUnidade} opcoes={unidades} />
            <Filtro rotulo="Titan" valor={sitTitan} onChange={setSitTitan} opcoes={TITAN_LABEL} />
            <Filtro rotulo="OMIE" valor={sitOmie} onChange={setSitOmie} opcoes={OMIE_LABEL} />
          </div>
        </>
      )}

      {error && !data ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-2">
            Não foi possível carregar os acessos.
            <Button size="sm" variant="outline" onClick={() => refetch()}>Tentar de novo</Button>
          </AlertDescription>
        </Alert>
      ) : isLoading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : !todos.length ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          Nenhuma pessoa cadastrada ainda. Clique em "Nova pessoa" ou em "Atualizar por CSV".
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {filtrados.length === todos.length ? `${todos.length} fichas` : `${filtrados.length} de ${todos.length} fichas`}
          </p>
          {!filtrados.length ? (
            <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Ninguém com esses filtros. <Button variant="link" className="h-auto p-0" onClick={limpar}>Limpar filtros</Button></p>
          ) : isMobile ? (
            <ul className="grid gap-3">
              {filtrados.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => setAberta(c.id)} className="flex w-full min-w-0 cursor-pointer flex-col gap-1 rounded-xl border bg-card p-4 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                    <span className="font-semibold">{c.nome}</span>
                    <span className="text-sm break-all text-muted-foreground">{c.email ?? "Sem e-mail"}</span>
                    <span className="text-sm">{[c.tipo === "colaborador" ? c.cargo : null, onde(c)].filter(Boolean).join(" · ")}</span>
                    <span className="text-xs text-muted-foreground">Titan: {titan(c) ?? "não tem"} · OMIE: {omie(c) ?? "não tem"}</span>
                    <Alertas c={c} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    {["Pessoa", "Cargo e setor", "Titan", "OMIE", "Equipamento"].map((t) => (
                      <th key={t} scope="col" className="px-3 py-2 text-left font-medium whitespace-nowrap">{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filtrados.map((c) => (
                    <tr key={c.id} onClick={() => setAberta(c.id)} className="cursor-pointer hover:bg-muted/60">
                      <td className="px-3 py-2 align-top">
                        <button type="button" onClick={(e) => { e.stopPropagation(); setAberta(c.id) }} className="cursor-pointer rounded text-left font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                          {c.nome}
                        </button>
                        <p className="text-xs text-muted-foreground">{c.email ?? "Sem e-mail"}{c.contas?.length ? ` · mais ${c.contas.length} conta${c.contas.length > 1 ? "s" : ""}` : ""}</p>
                        <Alertas c={c} />
                      </td>
                      <td className="px-3 py-2 align-top">
                        {c.tipo === "colaborador" && (c.cargo ?? <span className="text-muted-foreground">Cargo não informado</span>)}
                        <p className={cn(c.tipo === "colaborador" && "text-xs text-muted-foreground")}>{onde(c)}</p>
                      </td>
                      <td className="px-3 py-2 align-top">{titan(c) ?? <span className="text-muted-foreground">Não tem</span>}</td>
                      <td className="px-3 py-2 align-top">{omie(c) ?? <span className="text-muted-foreground">Não tem</span>}</td>
                      <td className="px-3 py-2 align-top">{equipamentos(c) || <span className="text-muted-foreground">–</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {(aberta === "nova" || ficha) && <ColaboradorForm key={aberta} ficha={ficha} todos={todos} onAbrirFicha={setAberta} onAbrirMaquina={onAbrirMaquina} onClose={() => setAberta(null)} />}
      {importando && <ImportarAcessos atuais={todos} onClose={() => setImportando(false)} />}
    </div>
  )
}

function Alertas({ c }: { c: Colaborador }) {
  const motivos = motivosRevisar(c)
  return (
    <>
      {c.desligado_em && <span className="block text-xs font-medium">Desligado</span>}
      {motivos.map((m) => (
        <span key={m} className="flex items-center gap-1 text-xs font-medium text-amber-800 dark:text-amber-300">
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden /> {m}
        </span>
      ))}
    </>
  )
}

function Filtro({ rotulo, valor, onChange, opcoes }: { rotulo: string; valor: string; onChange: (v: string) => void; opcoes: Record<string, string> }) {
  return (
    <Select value={valor} onValueChange={onChange}>
      <SelectTrigger className="w-full min-w-0" aria-label={rotulo}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={TODOS}>{rotulo}: todos</SelectItem>
        {Object.entries(opcoes).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}
