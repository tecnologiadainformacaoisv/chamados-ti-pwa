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
  EQUIP_AMBIENTE_LABEL,
  EQUIP_ORIGEM_LABEL,
  EQUIP_STATUS_LABEL,
  EQUIP_TIPO_LABEL,
  ehComputador,
  fetchEquipamentoEventos,
  linkAnydesk,
  salvarEquipamento,
  type EquipAmbiente,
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
  responsavel: string
  responsavel_email: string
  anydesk: string
  hostname: string
  configuracao: string
  so: string
  office: string
  municipio: string
  ambiente: string
  padronizado: string
  inventariado_em: string
}

const vazio: Estado = {
  tombamento: "", tipo: "impressora", marca: "", modelo: "", numero_serie: "", origem: "patrimonio",
  fornecedor: "", setor: SEM_SETOR, local: "", ip: "", status: "ativo", observacao: "",
  identificacao: "", responsavel: "", responsavel_email: "", anydesk: "", hostname: "", configuracao: "", so: "", office: "",
  municipio: "", ambiente: NAO_INFORMADO, padronizado: NAO_INFORMADO, inventariado_em: "",
}

const deEquipamento = (e: Equipamento): Estado => ({
  tombamento: e.tombamento ?? "", tipo: e.tipo, marca: e.marca ?? "", modelo: e.modelo ?? "",
  numero_serie: e.numero_serie ?? "", origem: e.origem, fornecedor: e.fornecedor ?? "",
  setor: e.setor == null ? SEM_SETOR : String(e.setor), local: e.local ?? "", ip: e.ip ?? "", status: e.status, observacao: e.observacao ?? "",
  identificacao: e.identificacao ?? "", responsavel: e.responsavel ?? "", responsavel_email: e.responsavel_email ?? "",
  anydesk: e.anydesk ?? "", hostname: e.hostname ?? "", configuracao: e.configuracao ?? "", so: e.so ?? "", office: e.office ?? "",
  municipio: e.municipio ?? "", ambiente: e.ambiente ?? NAO_INFORMADO,
  padronizado: e.padronizado == null ? NAO_INFORMADO : e.padronizado ? "sim" : "nao", inventariado_em: dataParaCampo(e.inventariado_em),
})

// Texto vazio vira null: no servidor, `null` limpa o campo e `undefined` o deixaria como está.
const nuloSeVazio = (v: string) => v.trim() || null

export function EquipamentoForm({ equipamento, onClose }: { equipamento: Equipamento | null; onClose: () => void }) {
  const { secret, logout } = useAdminAuth()
  const qc = useQueryClient()
  const [f, setF] = useState<Estado>(equipamento ? deEquipamento(equipamento) : vazio)
  const [inicial] = useState(() => JSON.stringify(f))
  const [erro, setErro] = useState<string | null>(null)
  const fechar = () => {
    if (JSON.stringify(f) !== inicial && !window.confirm("Descartar o que você alterou?")) return
    onClose()
  }
  const set = <K extends keyof Estado>(k: K, v: Estado[K]) => setF((x) => ({ ...x, [k]: v }))

  const salvar = useMutation({
    // Remover manda só isso: não grava junto edições que a pessoa não salvou.
    mutationFn: (extra?: { ativo: boolean }) =>
      salvarEquipamento(
        secret,
        extra ?? {
          tombamento: nuloSeVazio(f.tombamento), tipo: f.tipo, marca: nuloSeVazio(f.marca), modelo: nuloSeVazio(f.modelo),
          numero_serie: nuloSeVazio(f.numero_serie), origem: f.origem,
          fornecedor: f.origem === "locado" ? nuloSeVazio(f.fornecedor) : null,
          setor: f.setor === SEM_SETOR ? null : Number(f.setor), local: nuloSeVazio(f.local), ip: nuloSeVazio(f.ip), status: f.status,
          observacao: nuloSeVazio(f.observacao),
          identificacao: nuloSeVazio(f.identificacao), responsavel: nuloSeVazio(f.responsavel), responsavel_email: nuloSeVazio(f.responsavel_email),
          anydesk: nuloSeVazio(f.anydesk), hostname: nuloSeVazio(f.hostname), configuracao: nuloSeVazio(f.configuracao),
          so: nuloSeVazio(f.so), office: nuloSeVazio(f.office), municipio: nuloSeVazio(f.municipio),
          ambiente: f.ambiente === NAO_INFORMADO ? null : (f.ambiente as EquipAmbiente),
          padronizado: f.padronizado === NAO_INFORMADO ? null : f.padronizado === "sim",
          inventariado_em: campoParaData(f.inventariado_em),
        },
        equipamento?.id,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["equipamentos"] })
      qc.invalidateQueries({ queryKey: ["equipamento-eventos"] })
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
        {texto("responsavel", "eq-responsavel", "Responsável", 100)}
        <Campo id="eq-responsavel-email" rotulo="E-mail do responsável">
          <Input id="eq-responsavel-email" type="email" value={f.responsavel_email} maxLength={120} onChange={(e) => set("responsavel_email", e.target.value)} />
        </Campo>
        <p className="-mt-1 text-xs text-muted-foreground sm:col-span-2">
          Ao abrir um chamado, o equipamento só aparece para quem entra com esse e-mail. Deixe os dois em branco se ele é de uso comum.
        </p>
        {f.responsavel.trim() && !f.responsavel_email.trim() && (
          <p role="status" className="-mt-1 text-xs font-medium text-amber-800 sm:col-span-2 dark:text-amber-300">
            Sem o e-mail, ninguém vê este equipamento ao abrir um chamado.
          </p>
        )}
        <Campo id="eq-setor" rotulo="Setor">
          <Escolha
            id="eq-setor"
            valor={f.setor}
            onChange={(v) => set("setor", v)}
            opcoes={{ [SEM_SETOR]: "Não informado", ...Object.fromEntries(SETORES.map((s) => [String(s.orderindex), s.name])) }}
          />
        </Campo>
        {texto("local", "eq-local", "Local", 120, "Sala 3, mesa 2")}
        {texto("municipio", "eq-municipio", "Município", 60)}
        <Campo id="eq-ambiente" rotulo="Ambiente">
          <Escolha id="eq-ambiente" valor={f.ambiente} onChange={(v) => set("ambiente", v)} opcoes={{ [NAO_INFORMADO]: "Não informado", ...EQUIP_AMBIENTE_LABEL }} />
        </Campo>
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
  const rotulo = { status: "Situação", setor: "Setor", local: "Local", responsavel: "Responsável", responsavel_email: "E-mail do responsável" }[e.campo] ?? e.campo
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
