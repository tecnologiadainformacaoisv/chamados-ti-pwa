// Ficha de uma pessoa no Controle de Acessos: dados, desligamento e histórico. Só admin chega aqui.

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
import { adminPost, linkAnydesk, rotuloEquipamento, EQUIP_AMBIENTE_LABEL } from "@/lib/equipamentos-api"
import { isSessionError } from "@/lib/api"
import {
  OMIE_LABEL,
  TIPO_LABEL,
  TITAN_LABEL,
  excluirColaborador,
  fetchColaboradorEventos,
  motivosRevisar,
  rotuloValor,
  salvarColaborador,
  type ColabDados,
  type ColabEvento,
  type Colaborador,
  type ItemRevogacao,
} from "@/lib/colaboradores-api"

const VAZIO = "nao-informado"
const TEXTOS = ["nome", "email", "cargo", "grau", "setor", "gmail", "telefone", "omie_usuario", "omie_grupo", "observacao"] as const
const LISTAS = ["tipo", "ambiente", "titan_situacao", "titan_nivel", "omie_situacao"] as const
type Estado = Record<(typeof TEXTOS)[number] | (typeof LISTAS)[number], string>

const deFicha = (c: Colaborador | null): Estado =>
  Object.fromEntries([
    ...TEXTOS.map((k) => [k, c?.[k] ?? ""]),
    ...LISTAS.map((k) => [k, c?.[k] != null ? String(c[k]) : k === "tipo" ? "colaborador" : VAZIO]),
  ]) as Estado

const ouNulo = <T,>(v: string) => (v === VAZIO ? null : (v as T))

export function ColaboradorForm({ ficha, onClose }: { ficha: Colaborador | null; onClose: () => void }) {
  const { secret, logout } = useAdminAuth()
  const qc = useQueryClient()
  const [f, setF] = useState<Estado>(() => deFicha(ficha))
  const [inicial, setInicial] = useState(() => JSON.stringify(f))
  const [erro, setErro] = useState<string | null>(null)
  // A ficha muda com a janela aberta (revogação marcada em "Vínculos"): atualiza o que a pessoa não editou.
  const [versao, setVersao] = useState(ficha)
  if (ficha !== versao) {
    setVersao(ficha)
    const antes = JSON.parse(inicial) as Estado
    const novo = deFicha(ficha)
    setF((x) => Object.fromEntries(Object.entries(novo).map(([k, v]) => [k, x[k as keyof Estado] === antes[k as keyof Estado] ? v : x[k as keyof Estado]])) as Estado)
    setInicial(JSON.stringify(novo))
  }
  const set = (k: keyof Estado, v: string) => setF((x) => ({ ...x, [k]: v }))
  const fechar = () => {
    if (JSON.stringify(f) !== inicial && !window.confirm("Descartar o que você alterou?")) return
    onClose()
  }
  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["colaboradores"] })
    qc.invalidateQueries({ queryKey: ["colaborador-eventos"] })
  }
  const falhou = (e: unknown) => {
    if (isSessionError(e)) return logout()
    setErro(e instanceof Error ? e.message : "Não foi possível salvar.")
  }

  // Só manda o que mudou: não sobrescreve o que outra tela (ou a importação) acabou de gravar.
  const alterados = (): ColabDados => {
    const antes = JSON.parse(inicial) as Estado
    const dados: Record<string, unknown> = {}
    for (const k of TEXTOS) if (!ficha || f[k] !== antes[k]) dados[k] = f[k].trim() || null
    for (const k of LISTAS) {
      if (ficha && f[k] === antes[k]) continue
      dados[k] = k === "titan_nivel" ? (f[k] === VAZIO ? null : Number(f[k])) : ouNulo<string>(f[k])
    }
    return dados as ColabDados
  }
  const salvar = useMutation({
    mutationFn: () => salvarColaborador(secret, alterados(), ficha?.id),
    onSuccess: () => { atualizar(); onClose() },
    onError: falhou,
  })
  const excluir = useMutation({
    mutationFn: () => excluirColaborador(secret, ficha!.id),
    onSuccess: () => { atualizar(); onClose() },
    onError: falhou,
  })

  const texto = (k: (typeof TEXTOS)[number], rotulo: string, max: number, type = "text") => (
    <Campo id={`col-${k}`} rotulo={rotulo}>
      <Input id={`col-${k}`} type={type} value={f[k]} maxLength={max} required={k === "nome"} onChange={(e) => set(k, e.target.value)} />
    </Campo>
  )
  const escolha = (k: (typeof LISTAS)[number], rotulo: string, opcoes: Record<string, string>) => (
    <Campo id={`col-${k}`} rotulo={rotulo}>
      <Select value={f[k]} onValueChange={(v) => set(k, v)}>
        <SelectTrigger id={`col-${k}`} className="w-full min-w-0"><SelectValue /></SelectTrigger>
        <SelectContent>
          {k !== "tipo" && <SelectItem value={VAZIO}>Não tem / não informado</SelectItem>}
          {Object.entries(opcoes).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
        </SelectContent>
      </Select>
    </Campo>
  )

  const formulario = (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        setErro(null)
        salvar.mutate()
      }}
    >
      <Bloco titulo="Pessoa">
        {texto("nome", "Nome", 120)}
        {escolha("tipo", "Tipo", TIPO_LABEL)}
        {texto("email", "E-mail institucional", 120, "email")}
        {texto("cargo", "Cargo", 80)}
        {texto("setor", "Setor", 60)}
        {texto("grau", "Grau hierárquico", 60)}
        {escolha("ambiente", "Ambiente", EQUIP_AMBIENTE_LABEL)}
        {texto("telefone", "Telefone", 30, "tel")}
        {texto("gmail", "E-mail alternativo", 120)}
      </Bloco>
      <Bloco titulo="Titan">
        {escolha("titan_situacao", "Situação no Titan", TITAN_LABEL)}
        {escolha("titan_nivel", "Nível de acesso", { "1": "Nível 1", "2": "Nível 2", "3": "Nível 3" })}
      </Bloco>
      <Bloco titulo="OMIE">
        {escolha("omie_situacao", "Situação no OMIE", OMIE_LABEL)}
        {texto("omie_grupo", "Grupo", 80)}
        {texto("omie_usuario", "Usuário", 100)}
      </Bloco>
      <Campo id="col-observacao" rotulo="Observação (nunca anote senha aqui)">
        <Textarea id="col-observacao" value={f.observacao} maxLength={500} rows={2} onChange={(e) => set("observacao", e.target.value)} />
      </Campo>

      {erro && <Alert variant="destructive" role="alert"><AlertDescription>{erro}</AlertDescription></Alert>}

      {ficha && (
        <Button
          type="button"
          variant="destructive"
          className="self-start"
          disabled={excluir.isPending}
          onClick={() => window.confirm("Apagar esta ficha e o histórico dela? Não dá para desfazer.") && excluir.mutate()}
        >
          Apagar ficha
        </Button>
      )}

      <DialogFooter className="sticky -bottom-4 z-10 flex-row bg-popover max-md:*:flex-1 sm:justify-end">
        <Button type="button" variant="outline" onClick={fechar}>Cancelar</Button>
        <Button type="submit" disabled={salvar.isPending}>{salvar.isPending ? "Salvando…" : "Salvar"}</Button>
      </DialogFooter>
    </form>
  )

  const motivos = ficha ? motivosRevisar(ficha) : []
  return (
    <Dialog open onOpenChange={(aberto) => !aberto && fechar()}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-y-auto sm:max-w-2xl max-md:[&_[data-slot=input]]:min-h-11 max-md:[&_[data-slot=select-trigger]]:min-h-11 max-md:[&_[data-slot=button]]:min-h-11">
        <DialogHeader>
          <DialogTitle>{ficha ? ficha.nome : "Nova pessoa"}</DialogTitle>
        </DialogHeader>
        {motivos.length > 0 && (
          <Alert>
            <AlertDescription>
              <p className="font-medium text-amber-800 dark:text-amber-300">Revisar</p>
              <ul className="list-disc pl-4">{motivos.map((m) => <li key={m}>{m}</li>)}</ul>
            </AlertDescription>
          </Alert>
        )}
        {ficha ? (
          <Tabs defaultValue="dados">
            <TabsList>
              <TabsTrigger value="dados">Dados</TabsTrigger>
              <TabsTrigger value="vinculos">Vínculos</TabsTrigger>
              <TabsTrigger value="historico">Histórico</TabsTrigger>
            </TabsList>
            <TabsContent value="dados" className="pt-3">{formulario}</TabsContent>
            <TabsContent value="vinculos" className="pt-3"><Vinculos ficha={ficha} onMudou={atualizar} onErro={falhou} onInicio={() => setErro(null)} erro={erro} /></TabsContent>
            <TabsContent value="historico" className="pt-3"><Historico id={ficha.id} /></TabsContent>
          </Tabs>
        ) : (
          formulario
        )}
      </DialogContent>
    </Dialog>
  )
}

const dataHora = (ms: number) => new Date(ms).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })

function Vinculos({ ficha, onMudou, onErro, onInicio, erro }: { ficha: Colaborador; onMudou: () => void; onErro: (e: unknown) => void; onInicio: () => void; erro: string | null }) {
  const { secret } = useAdminAuth()
  const qc = useQueryClient()
  const gravar = useMutation({
    mutationFn: (dados: ColabDados) => salvarColaborador(secret, dados, ficha.id),
    onMutate: onInicio,
    onSuccess: onMudou,
    onError: onErro,
  })
  const desativar = useMutation({
    mutationFn: async () => {
      await adminPost(secret, `/solicitantes/${encodeURIComponent(ficha.chamados!.nome)}/ativo`, { ativo: false })
      await salvarColaborador(secret, { revogado: { chamados: true } }, ficha.id)
    },
    onMutate: onInicio,
    onSuccess: () => { onMudou(); qc.invalidateQueries({ queryKey: ["admin-solicitantes"] }); qc.invalidateQueries({ queryKey: ["solicitantes"] }) },
    onError: onErro,
  })
  const itens: [ItemRevogacao, string, number | null][] = [
    ["titan", "Acesso no Titan revogado", ficha.rev_titan_em],
    ["omie", "Acesso no OMIE revogado", ficha.rev_omie_em],
    ["chamados", "Cadastro no Chamados desativado", ficha.rev_chamados_em],
    ["equipamento", "Equipamento devolvido", ficha.rev_equipamento_em],
  ]
  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Equipamento em uso</h3>
        {ficha.equipamentos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum equipamento ligado a este e-mail no Inventário.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {ficha.equipamentos.map((e) => {
              const conectar = linkAnydesk(e.anydesk)
              return (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span>{[rotuloEquipamento({ ...e, setor: null, local: null }), e.identificacao].filter(Boolean).join(" · ")}</span>
                  {conectar && (
                    <Button asChild size="sm" variant="outline"><a href={conectar}><MonitorUp aria-hidden /> Conectar</a></Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        <p className="text-sm text-muted-foreground">
          {ficha.chamados ? `Cadastro no Chamados: ${ficha.chamados.ativo ? "ativo" : "desativado"}.` : "Sem cadastro no Chamados."}
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Desligamento</h3>
        {!ficha.desligado_em ? (
          <Button
            variant="outline"
            className="self-start"
            disabled={gravar.isPending}
            onClick={() => window.confirm(`Registrar o desligamento de ${ficha.nome}?`) && gravar.mutate({ desligado: true })}
          >
            Registrar desligamento
          </Button>
        ) : (
          <>
            <p className="text-sm">Registrado em {dataHora(ficha.desligado_em)}. Revogue no Titan e no OMIE e marque aqui o que já foi feito.</p>
            <ul className="divide-y rounded-lg border">
              {itens.map(([item, rotulo, quando]) => (
                <li key={item}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm">
                    <input type="checkbox" checked={!!quando} disabled={gravar.isPending || (item === "chamados" && !!ficha.chamados?.ativo)} onChange={(e) => gravar.mutate({ revogado: { [item]: e.target.checked } })} />
                    <span className="flex-1">{rotulo}</span>
                    {quando && <span className="text-xs text-muted-foreground">{dataHora(quando)}</span>}
                  </label>
                </li>
              ))}
            </ul>
            {ficha.chamados?.ativo && (
              <Button variant="outline" className="self-start" disabled={desativar.isPending} onClick={() => window.confirm(`Desativar o cadastro de ${ficha.nome} no Chamados? A pessoa deixa de entrar no sistema.`) && desativar.mutate()}>
                Desativar cadastro no Chamados
              </Button>
            )}
            {ficha.equipamentos.length > 0 && (
              <p className="text-sm text-muted-foreground">Ao receber o equipamento de volta, troque o responsável dele no Inventário.</p>
            )}
            <Button
              variant="link"
              className="self-start px-0"
              disabled={gravar.isPending}
              onClick={() => window.confirm("Desfazer o registro de desligamento e as marcações? As situações no Titan e no OMIE não voltam sozinhas: ajuste na aba Dados.") && gravar.mutate({ desligado: false })}
            >
              Desfazer desligamento
            </Button>
          </>
        )}
        {erro && <Alert variant="destructive" role="alert"><AlertDescription>{erro}</AlertDescription></Alert>}
      </section>
    </div>
  )
}

const ROTULO: Record<string, string> = {
  nome: "Nome", email: "E-mail", tipo: "Tipo", cargo: "Cargo", setor: "Setor", titan_situacao: "Situação no Titan", titan_nivel: "Nível no Titan",
  omie_situacao: "Situação no OMIE", omie_grupo: "Grupo no OMIE",
  desligado_em: "Desligamento", rev_titan_em: "Revogação no Titan", rev_omie_em: "Revogação no OMIE", rev_chamados_em: "Cadastro no Chamados", rev_equipamento_em: "Devolução do equipamento",
}

function descrever(e: ColabEvento): string {
  if (e.campo === "cadastro") return "Ficha criada"
  const rotulo = ROTULO[e.campo] ?? e.campo
  if (e.campo.endsWith("_em")) return `${rotulo}: ${e.para_valor ? "registrado" : "desfeito"}`
  return `${rotulo}: de ${rotuloValor(e.campo, e.de_valor)} para ${rotuloValor(e.campo, e.para_valor)}`
}

function Historico({ id }: { id: string }) {
  const { secret } = useAdminAuth()
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["colaborador-eventos", id], queryFn: () => fetchColaboradorEventos(secret, id) })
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
  if (!data.eventos.length) return <p className="text-sm text-muted-foreground">Nenhuma mudança registrada.</p>
  return (
    <ul className="divide-y rounded-lg border">
      {data.eventos.map((e) => (
        <li key={e.id} className="px-3 py-2 text-sm">
          <p className="break-words">{descrever(e)}</p>
          <p className="text-xs text-muted-foreground">{[dataHora(e.created_at), e.autor].filter(Boolean).join(" · ")}</p>
        </li>
      ))}
    </ul>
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
