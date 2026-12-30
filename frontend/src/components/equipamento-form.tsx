// Cadastro/edição de equipamento (Inventário). Dialog único para criar e editar; no que já existe, a segunda
// aba mostra o histórico de mudanças e os chamados ligados.

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { MonitorUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useAdminAuth } from "@/hooks/use-admin-auth"
import { SETORES, optionName } from "@/lib/constants"
import { isSessionError } from "@/lib/api"
import {
  EQUIP_ORIGEM_LABEL,
  EQUIP_STATUS_LABEL,
  EQUIP_TIPO_LABEL,
  ehComputador,
  fetchEquipamentoEventos,
  fetchPessoas,
  linkAnydesk,
  salvarEquipamento,
  type EquipEvento,
  type Equipamento,
  type EquipOrigem,
  type EquipStatus,
  type EquipTipo,
} from "@/lib/equipamentos-api"

const SEM_SETOR = "nenhum"
const NAO_INFORMADO = "nao-informado"

// Data do inventário: o campo é "AAAA-MM-DD"; guarda o meio-dia local para não mudar de dia por fuso.
const dataParaCampo = (ms: number | null | undefined) => {
  if (!ms) return ""
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
const campoParaData = (v: string) => (v ? new Date(`${v}T12:00:00`).getTime() : null)

type Estado = {
  tombamento: string
  tipo: EquipTipo
  marca: string
  modelo: string
  numero_serie: string
  origem: EquipOrigem
  fornecedor: string
  setor: string
  local: string
  ip: string
  status: EquipStatus
  observacao: string
  identificacao: string
  pessoas: string[]
  /** Nome que veio da planilha, sem ficha ligada. */
  semFicha: string
  anydesk: string
  hostname: string
  configuracao: string
  so: string
  office: string
  municipio: string
  padronizado: string
  inventariado_em: string
}

const vazio: Estado = {
  tombamento: "", tipo: "impressora", marca: "", modelo: "", numero_serie: "", origem: "patrimonio",
  fornecedor: "", setor: SEM_SETOR, local: "", ip: "", status: "ativo", observacao: "",
  identificacao: "", pessoas: [], semFicha: "", anydesk: "", hostname: "", configuracao: "", so: "", office: "",
  municipio: "", padronizado: NAO_INFORMADO, inventariado_em: "",
}

const deEquipamento = (e: Equipamento): Estado => ({
  tombamento: e.tombamento ?? "", tipo: e.tipo, marca: e.marca ?? "", modelo: e.modelo ?? "",
  numero_serie: e.numero_serie ?? "", origem: e.origem, fornecedor: e.fornecedor ?? "",
  setor: e.setor == null ? SEM_SETOR : String(e.setor), local: e.local ?? "", ip: e.ip ?? "", status: e.status, observacao: e.observacao ?? "",
  identificacao: e.identificacao ?? "", pessoas: e.pessoas ? (JSON.parse(e.pessoas) as string[]) : [], semFicha: e.pessoas ? "" : (e.responsavel ?? e.responsavel_email ?? ""),
  anydesk: e.anydesk ?? "", hostname: e.hostname ?? "", configuracao: e.configuracao ?? "", so: e.so ?? "", office: e.office ?? "",
  municipio: e.municipio ?? "",
  padronizado: e.padronizado == null ? NAO_INFORMADO : e.padronizado ? "sim" : "nao", inventariado_em: dataParaCampo(e.inventariado_em),
})

// Texto vazio vira null: no servidor, `null` limpa o campo e `undefined` o deixaria como está.
const nuloSeVazio = (v: string) => v.trim() || null

export function EquipamentoForm({ equipamento, onAbrirPessoa, onClose }: { equipamento: Equipamento | null; onAbrirPessoa?: (id: string) => void; onClose: () => void }) {
  const { secret, logout } = useAdminAuth()
  const { data: cadastro, error: erroPessoas } = useQuery({ queryKey: ["pessoas"], queryFn: () => fetchPessoas(secret) })
  const qc = useQueryClient()
  const [f, setF] = useState<Estado>(equipamento ? deEquipamento(equipamento) : vazio)
  const [inicial] = useState(() => JSON.stringify(f))
  const [erro, setErro] = useState<string | null>(null)
  const podeSair = () => JSON.stringify(f) === inicial || window.confirm("Descartar o que você alterou?")
  const fechar = () => podeSair() && onClose()
  const original = JSON.parse(inicial) as Estado
  const mudouPessoas = JSON.stringify(f.pessoas) !== JSON.stringify(original.pessoas) || f.semFicha !== original.semFicha
  const comPessoa = f.pessoas.length > 0
  const ficha = (id: string) => cadastro?.pessoas.find((p) => p.id === id)
  const anotado = !!f.semFicha && !comPessoa
  // O que a ficha da primeira pessoa não tem continua sendo preenchido aqui.
  const primeira = comPessoa ? ficha(f.pessoas[0]) : undefined
  const pedeSetor = !comPessoa || (!!primeira && !SETORES.some((s) => s.name === primeira.setor))
  const pedeUnidade = !comPessoa || (!!primeira && !primeira.unidade)
  const set = <K extends keyof Estado>(k: K, v: Estado[K]) => setF((x) => ({ ...x, [k]: v }))

  // O que este formulário grava, a partir de um estado dele.
  const corpo = (v: Estado) => ({
    tombamento: nuloSeVazio(v.tombamento), tipo: v.tipo, marca: nuloSeVazio(v.marca), modelo: nuloSeVazio(v.modelo),
    numero_serie: nuloSeVazio(v.numero_serie), origem: v.origem,
    fornecedor: v.origem === "locado" ? nuloSeVazio(v.fornecedor) : null,
    // Com pessoa escolhida, setor e unidade vêm da ficha (o Worker copia).
    ...(pedeSetor ? { setor: v.setor === SEM_SETOR ? null : Number(v.setor) } : {}),
    ...(pedeUnidade ? { municipio: nuloSeVazio(v.municipio) } : {}),
    local: nuloSeVazio(v.local), ip: nuloSeVazio(v.ip), status: v.status,
    observacao: nuloSeVazio(v.observacao),
    identificacao: nuloSeVazio(v.identificacao),
    anydesk: nuloSeVazio(v.anydesk), hostname: nuloSeVazio(v.hostname), configuracao: nuloSeVazio(v.configuracao),
    so: nuloSeVazio(v.so), office: nuloSeVazio(v.office),
    padronizado: v.padronizado === NAO_INFORMADO ? null : v.padronizado === "sim",
    inventariado_em: campoParaData(v.inventariado_em),
  })
  // Na edição vai só o que mudou nesta tela: mandar tudo desfazia o que outro aparelho gravou
  // depois que o formulário foi aberto.
  const alterados = () => {
    const novo = corpo(f)
    if (!equipamento) return { ...novo, ...(mudouPessoas ? { pessoas: f.pessoas } : {}) }
    const antes: Record<string, unknown> = corpo(original)
    return {
      ...(Object.fromEntries(Object.entries(novo).filter(([k, v]) => v !== antes[k])) as Partial<typeof novo>),
      ...(mudouPessoas ? { pessoas: f.pessoas } : {}),
    }
  }

  const salvar = useMutation({
    // Remover manda só isso: não grava junto edições que a pessoa não salvou.
    mutationFn: async (extra?: { ativo: boolean }) => {
      const dados = extra ?? alterados()
      if (Object.keys(dados).length === 0) return { ok: true }
      return salvarEquipamento(secret, dados, equipamento?.id)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["equipamentos"] })
      qc.invalidateQueries({ queryKey: ["equipamento-eventos"] })
      qc.invalidateQueries({ queryKey: ["colaboradores"] })
      onClose()
    },
    onError: (e) => {
      if (isSessionError(e)) return logout()
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.")
    },
  })

  const remover = () => {
    if (!equipamento) return
    if (!window.confirm("Remover este equipamento da lista? O histórico dos chamados dele é mantido.")) return
    setErro(null)
    salvar.mutate({ ativo: false })
  }

  const computador = ehComputador(f.tipo)
  const conectar = linkAnydesk(equipamento?.anydesk)
  const texto = (k: { [K in keyof Estado]: Estado[K] extends string ? K : never }[keyof Estado], id: string, rotulo: string, max: number, placeholder?: string) => (
    <Campo id={id} rotulo={rotulo}>
      <Input id={id} value={f[k]} maxLength={max} placeholder={placeholder} onChange={(e) => set(k, e.target.value as never)} />
    </Campo>
  )

  const formulario = (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        setErro(null)
        salvar.mutate(undefined)
      }}
    >
      <Bloco titulo="Identificação">
        <Campo id="eq-tipo" rotulo="Tipo">
          <Escolha id="eq-tipo" valor={f.tipo} onChange={(v) => set("tipo", v as EquipTipo)} opcoes={EQUIP_TIPO_LABEL} />
        </Campo>
        <Campo id="eq-status" rotulo="Situação">
          <Escolha id="eq-status" valor={f.status} onChange={(v) => set("status", v as EquipStatus)} opcoes={EQUIP_STATUS_LABEL} />
        </Campo>
        {texto("tombamento", "eq-tombamento", "Tombamento (etiqueta)", 40, "I 0123")}
        {texto("identificacao", "eq-identificacao", "Identificação da máquina", 40, "RH-01")}
        {texto("marca", "eq-marca", "Marca", 60)}
        {texto("modelo", "eq-modelo", "Modelo", 80)}
        {texto("numero_serie", "eq-serie", "Número de série", 80)}
        <Campo id="eq-origem" rotulo="Origem">
          <Escolha id="eq-origem" valor={f.origem} onChange={(v) => set("origem", v as EquipOrigem)} opcoes={EQUIP_ORIGEM_LABEL} />
        </Campo>
        {f.origem === "locado" && texto("fornecedor", "eq-fornecedor", "Fornecedor", 80)}
      </Bloco>

      <Bloco titulo="Quem usa e onde fica">
        <div className="flex flex-col gap-2 sm:col-span-2">
          {f.pessoas.map((id) => (
            <div key={id} className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
              <span className="min-w-0 flex-1">
                {ficha(id)?.nome ?? (cadastro ? "Pessoa não encontrada" : "Carregando…")}{ficha(id)?.desligada ? " (desligada)" : ""}
                <span className="block text-xs text-muted-foreground">{[ficha(id)?.setor, ficha(id)?.unidade].filter(Boolean).join(" · ")}</span>
              </span>
              {onAbrirPessoa && <Button type="button" size="sm" variant="ghost" onClick={() => podeSair() && onAbrirPessoa(id)}>Ver ficha</Button>}
              <Button type="button" size="sm" variant="ghost" aria-label={`Tirar ${ficha(id)?.nome ?? "pessoa"}`} onClick={() => set("pessoas", f.pessoas.filter((x) => x !== id))}>Tirar</Button>
            </div>
          ))}
          {anotado && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <p role="status" className="text-amber-800 dark:text-amber-300">Anotado como "{f.semFicha}", sem ficha ligada. Escolha a pessoa abaixo.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => set("semFicha", "")}>Deixar de uso comum</Button>
            </div>
          )}
          {f.pessoas.length < 5 && (
            <Campo id="eq-pessoa" rotulo={comPessoa ? "Adicionar outra pessoa" : "Quem usa"}>
              <Select value="" onValueChange={(id) => setF((x) => ({ ...x, pessoas: [...x.pessoas, id] }))}>
                <SelectTrigger id="eq-pessoa" className="w-full min-w-0"><SelectValue placeholder={comPessoa || anotado ? "Escolha a pessoa" : "Uso comum. Escolha se for de alguém"} /></SelectTrigger>
                <SelectContent>
                  {cadastro?.pessoas.filter((p) => !p.desligada && !f.pessoas.includes(p.id)).map((p) => <SelectItem key={p.id} value={p.id}>{[p.nome, p.setor].filter(Boolean).join(" · ")}</SelectItem>)}
                </SelectContent>
              </Select>
            </Campo>
          )}
          {erroPessoas && <p role="alert" className="text-xs text-destructive">Não foi possível carregar a lista de pessoas.</p>}
          <p className="text-xs text-muted-foreground">
            {comPessoa
              ? `${pedeSetor || pedeUnidade ? "A ficha não tem setor ou unidade: preencha abaixo." : "Setor e unidade vêm da ficha da pessoa."} Ao abrir um chamado, só quem está aqui vê esta máquina.`
              : anotado
              ? "Enquanto não escolher, a máquina não é de uso comum: os outros não a veem ao abrir um chamado."
              : "De uso comum: todos veem ao abrir um chamado. A lista de pessoas vem do Controle de Acessos."}
          </p>
        </div>
        {pedeSetor && <Campo id="eq-setor" rotulo="Setor">
          <Escolha
            id="eq-setor"
            valor={f.setor}
            onChange={(v) => set("setor", v)}
            opcoes={{ [SEM_SETOR]: "Não informado", ...Object.fromEntries(SETORES.map((s) => [String(s.orderindex), s.name])) }}
          />
        </Campo>}
        {texto("local", "eq-local", "Local", 120, "Sala 3, mesa 2")}
        {pedeUnidade && texto("municipio", "eq-municipio", "Unidade ou município", 60)}
      </Bloco>

      {computador && (
        <Bloco titulo="Configuração">
          {texto("configuracao", "eq-configuracao", "Processador, memória e disco", 160, "i3 / 8GB / 256GB")}
          {texto("so", "eq-so", "Sistema operacional", 60, "Windows 11 Pro")}
          {texto("office", "eq-office", "Office", 60, "2021")}
          <Campo id="eq-padronizado" rotulo="Padronizado pela TI">
            <Escolha id="eq-padronizado" valor={f.padronizado} onChange={(v) => set("padronizado", v)} opcoes={{ [NAO_INFORMADO]: "Não informado", sim: "Sim", nao: "Não" }} />
          </Campo>
        </Bloco>
      )}

      {(computador || f.tipo === "impressora" || f.tipo === "rede") && (
        <Bloco titulo={computador ? "Acesso remoto e rede" : "Rede"}>
          {computador && (
            <Campo id="eq-anydesk" rotulo="Número do AnyDesk">
              <Input id="eq-anydesk" value={f.anydesk} maxLength={20} inputMode="numeric" onChange={(e) => set("anydesk", e.target.value.replace(/[^\d ]/g, ""))} />
            </Campo>
          )}
          {f.tipo !== "impressora" && texto("hostname", "eq-hostname", "Nome na rede", 60)}
          <Campo id="eq-ip" rotulo={f.tipo === "impressora" ? "IP na rede (para ler o toner automaticamente)" : "IP na rede"}>
            <Input id="eq-ip" value={f.ip} maxLength={15} inputMode="decimal" placeholder="192.168.0.10" onChange={(e) => set("ip", e.target.value.replace(/[^\d.]/g, ""))} />
          </Campo>
        </Bloco>
      )}

      <Bloco titulo="Controle">
        <Campo id="eq-inventariado" rotulo="Data do inventário">
          <Input id="eq-inventariado" type="date" value={f.inventariado_em} onChange={(e) => set("inventariado_em", e.target.value)} />
        </Campo>
        <div className="sm:col-span-2">
          <Campo id="eq-obs" rotulo="Observação">
            <Textarea id="eq-obs" value={f.observacao} maxLength={500} rows={2} onChange={(e) => set("observacao", e.target.value)} />
          </Campo>
        </div>
      </Bloco>

      {erro && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}

      {equipamento && (
        <Button type="button" variant="destructive" className="self-start" disabled={salvar.isPending} onClick={remover}>
          Remover da lista
        </Button>
      )}

      {/* Fixo embaixo: dá para trocar só a situação e salvar sem rolar o formulário inteiro. */}
      <DialogFooter className="sticky -bottom-4 z-10 flex-row bg-popover max-md:*:flex-1 sm:justify-end">
        <Button type="button" variant="outline" onClick={fechar}>Cancelar</Button>
        <Button type="submit" disabled={salvar.isPending}>{salvar.isPending ? "Salvando…" : "Salvar"}</Button>
      </DialogFooter>
    </form>
  )

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && fechar()}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-y-auto sm:max-w-2xl max-md:[&_[data-slot=input]]:min-h-11 max-md:[&_[data-slot=select-trigger]]:min-h-11 max-md:[&_[data-slot=button]]:min-h-11">
        <DialogHeader>
          <DialogTitle>{equipamento ? "Editar equipamento" : "Novo equipamento"}</DialogTitle>
        </DialogHeader>
        {equipamento ? (
          <Tabs defaultValue="dados">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TabsList>
                <TabsTrigger value="dados">Dados</TabsTrigger>
                <TabsTrigger value="historico">Histórico</TabsTrigger>
              </TabsList>
              {conectar && (
                <Button asChild variant="outline" size="sm">
                  <a href={conectar}><MonitorUp aria-hidden /> Conectar pelo AnyDesk</a>
                </Button>
              )}
            </div>
            <TabsContent value="dados" className="pt-3">{formulario}</TabsContent>
            <TabsContent value="historico" className="pt-3"><Historico id={equipamento.id} total={equipamento.chamadosTotal} /></TabsContent>
          </Tabs>
        ) : (
          formulario
        )}
      </DialogContent>
    </Dialog>
  )
}

const dataHora = (ms: number) => new Date(ms).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })

function descreverEvento(e: EquipEvento): string {
  if (e.campo === "cadastro") return "Equipamento cadastrado"
  if (e.campo === "ativo") return e.para_valor === "1" ? "Voltou para a lista" : "Removido da lista"
  const rotulo = { status: "Situação", setor: "Setor", local: "Local", municipio: "Unidade", responsavel: "Quem usa", responsavel_email: "E-mail de quem usa" }[e.campo] ?? e.campo
  const valor = (v: string | null) => {
    if (v == null) return "não informado"
    if (e.campo === "status") return EQUIP_STATUS_LABEL[v as EquipStatus] ?? v
    if (e.campo === "setor") return optionName(SETORES, Number(v))
    return v
  }
  return `${rotulo}: de ${valor(e.de_valor)} para ${valor(e.para_valor)}`
}

function Historico({ id, total }: { id: string; total: number }) {
  const { secret } = useAdminAuth()
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["equipamento-eventos", id],
    queryFn: () => fetchEquipamentoEventos(secret, id),
  })
  if (isLoading) return <Skeleton className="h-32 rounded-lg" />
  if (error || !data) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex items-center justify-between gap-2">
          Não foi possível carregar o histórico.
          <Button size="sm" variant="outline" onClick={() => refetch()}>Tentar de novo</Button>
        </AlertDescription>
      </Alert>
    )
  }
  const deOutros = total - data.chamados.length
  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Mudanças</h3>
        {data.eventos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma mudança registrada. O registro começou em dezembro de 2026.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {data.eventos.map((e) => (
              <li key={e.id} className="px-3 py-2 text-sm">
                <p className="break-words">{descreverEvento(e)}</p>
                <p className="text-xs text-muted-foreground">{[dataHora(e.created_at), e.autor].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Seus chamados deste equipamento</h3>
        {data.chamados.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {data.chamados.map((c) => (
              <li key={c.id} className="px-3 py-2 text-sm">
                <p className="break-words">{c.numero != null && <span className="font-mono">#{String(c.numero).padStart(4, "0")} </span>}{c.name}</p>
                <p className="text-xs text-muted-foreground">{dataHora(c.date_created)} · {c.status.charAt(0).toUpperCase() + c.status.slice(1)}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted-foreground">
          {total === 0 ? "Nenhum chamado ainda." : deOutros > 0 ? `Mais ${deOutros} no total, de outro atendente ou mais antigos.` : null}
        </p>
      </section>
    </div>
  )
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
      <legend className="mb-2 w-full border-b pb-1 text-sm font-semibold">{titulo}</legend>
      {children}
    </fieldset>
  )
}

function Campo({ id, rotulo, children }: { id: string; rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      {children}
    </div>
  )
}

function Escolha({ id, valor, onChange, opcoes }: { id: string; valor: string; onChange: (v: string) => void; opcoes: Record<string, string> }) {
  return (
    <Select value={valor} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full min-w-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(opcoes).map(([v, l]) => (
          <SelectItem key={v} value={v}>{l}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
