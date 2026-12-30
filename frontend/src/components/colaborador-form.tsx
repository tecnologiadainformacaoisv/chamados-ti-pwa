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
import { adminPost, linkAnydesk, rotuloEquipamento } from "@/lib/equipamentos-api"
import { isSessionError } from "@/lib/api"
import { SETORES } from "@/lib/constants"
import {
  CARGOS,
  OMIE_LABEL,
  TIPO_LABEL,
  TITAN_LABEL,
  excluirColaborador,
  fetchColaboradorEventos,
  motivosRevisar,
  passarConta,
  rotuloValor,
  salvarColaborador,
  type ColabDados,
  type ColabEvento,
  type Colaborador,
  type ItemRevogacao,
} from "@/lib/colaboradores-api"

const deLista = (nomes: string[]) => Object.fromEntries(nomes.map((n) => [n, n]))

const VAZIO = "nao-informado"
const TEXTOS = ["nome", "email", "unidade", "gmail", "telefone", "omie_usuario", "omie_grupo", "observacao"] as const
const LISTAS = ["tipo", "cargo", "setor", "titular_id", "titan_situacao", "titan_nivel", "omie_situacao"] as const
type Estado = Record<(typeof TEXTOS)[number] | (typeof LISTAS)[number], string>

const deFicha = (c: Colaborador | null): Estado =>
  Object.fromEntries([
    ...TEXTOS.map((k) => [k, c?.[k] ?? ""]),
    ...LISTAS.map((k) => [k, c?.[k] != null ? String(c[k]) : k === "tipo" ? "colaborador" : VAZIO]),
  ]) as Estado

const ouNulo = <T,>(v: string) => (v === VAZIO ? null : (v as T))

export function ColaboradorForm({ ficha, todos, onAbrirFicha, onAbrirMaquina, onClose }: {
  ficha: Colaborador | null
  todos: Colaborador[]
  onAbrirFicha: (id: string) => void
  onAbrirMaquina: (id: string) => void
  onClose: () => void
}) {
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
  const podeSair = () => JSON.stringify(f) === inicial || window.confirm("Descartar o que você alterou?")
  const fechar = () => podeSair() && onClose()
  const pessoas = todos.filter((c) => c.tipo === "colaborador" && !c.desligado_em && c.id !== ficha?.id)
  const unidades = [...new Set(todos.map((c) => c.unidade).filter((u): u is string => !!u))].sort()
  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["colaboradores"] })
    // A máquina copia nome, setor e unidade da ficha.
    for (const k of ["colaborador-eventos", "equipamentos", "equipamento-eventos", "pessoas"]) qc.invalidateQueries({ queryKey: [k] })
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
      if (k === "titular_id" && f.tipo !== "conta") continue // campo escondido: o Worker já limpa ao trocar o tipo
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
          {/* Valor antigo fora da lista continua visível até alguém trocar. */}
          {f[k] !== VAZIO && !opcoes[f[k]] && <SelectItem value={f[k]}>{k === "titular_id" ? (ficha?.titular ?? "Pessoa desligada") : `${f[k]} (fora da lista)`}</SelectItem>}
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
      <Bloco titulo={f.tipo === "colaborador" ? "Pessoa" : "Conta"}>
        {texto("nome", "Nome", 120)}
        {escolha("tipo", "Tipo", TIPO_LABEL)}
        {texto("email", "E-mail institucional", 120, "email")}
        {f.tipo === "conta" && escolha("titular_id", "Titular (quem responde pela conta)", Object.fromEntries(pessoas.map((p) => [p.id, p.nome])))}
        {f.tipo === "colaborador" && (
          <>
            {escolha("cargo", "Cargo", deLista(CARGOS))}
            {escolha("setor", "Setor", deLista(SETORES.map((s) => s.name)))}
            <Campo id="col-unidade" rotulo="Unidade ou município">
              <Input id="col-unidade" value={f.unidade} maxLength={60} list="col-unidades" onChange={(e) => set("unidade", e.target.value)} />
              <datalist id="col-unidades">{unidades.map((u) => <option key={u} value={u} />)}</datalist>
            </Campo>
            {texto("telefone", "Telefone", 30, "tel")}
          </>
        )}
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
            <TabsContent value="vinculos" className="pt-3"><Vinculos ficha={ficha} pessoas={pessoas} onAbrirFicha={(id) => podeSair() && onAbrirFicha(id)} onAbrirMaquina={(id) => podeSair() && onAbrirMaquina(id)} onMudou={atualizar} onErro={falhou} onInicio={() => setErro(null)} erro={erro} /></TabsContent>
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

function Vinculos({ ficha, pessoas, onAbrirFicha, onAbrirMaquina, onMudou, onErro, onInicio, erro }: { ficha: Colaborador; pessoas: Colaborador[]; onAbrirFicha: (id: string) => void; onAbrirMaquina: (id: string) => void; onMudou: () => void; onErro: (e: unknown) => void; onInicio: () => void; erro: string | null }) {
  const { secret } = useAdminAuth()
  const qc = useQueryClient()
  const gravar = useMutation({
    mutationFn: (dados: ColabDados) => salvarColaborador(secret, dados, ficha.id),
    onMutate: onInicio,
    onSuccess: onMudou,
    onError: onErro,
  })
  const [para, setPara] = useState("")
  const passar = useMutation({
    // Depois de passar, a ficha já não tem o e-mail: guarda aqui se havia cadastro no Chamados.
    mutationFn: async () => { const tinha = !!ficha.chamados; await passarConta(secret, ficha.id, para); return tinha },
    onMutate: onInicio,
    onSuccess: () => { setPara(""); onMudou() },
    onError: onErro,
  })
  const recebe = pessoas.find((p) => p.id === para)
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
      {ficha.tipo === "conta" && (
        <p className="text-sm">
          Titular: {ficha.titular_id ? <Button variant="link" className="h-auto p-0" onClick={() => onAbrirFicha(ficha.titular_id!)}>{ficha.titular}</Button> : "ninguém. Escolha na aba Dados."}
        </p>
      )}
      {ficha.tipo === "colaborador" && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Contas</h3>
          <ul className="divide-y rounded-lg border text-sm">
            <li className="px-3 py-2 break-all">{ficha.email ?? "Sem conta principal"}{ficha.email && <span className="text-muted-foreground"> · principal</span>}</li>
            {ficha.contas?.map((c) => (
              <li key={c.id} className="px-3 py-2"><Button variant="link" className="h-auto p-0 break-all whitespace-normal" onClick={() => onAbrirFicha(c.id)}>{c.email ?? c.nome}</Button></li>
            ))}
          </ul>
          {ficha.email && (
            <div className="flex flex-wrap items-end gap-2">
              <Campo id="col-passar" rotulo="Passar a conta principal para outra pessoa">
                <Select value={para} onValueChange={setPara}>
                  <SelectTrigger id="col-passar" className="w-64 max-w-full"><SelectValue placeholder="Escolha a pessoa" /></SelectTrigger>
                  <SelectContent>{pessoas.map((p) => <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>)}</SelectContent>
                </Select>
              </Campo>
              <Button
                variant="outline"
                disabled={!recebe || passar.isPending}
                onClick={() => window.confirm(`Passar ${ficha.email} (com Titan e OMIE) de ${ficha.nome} para ${recebe!.nome}?${recebe!.email ? ` Como ${recebe!.nome} já tem e-mail, esta vira uma conta adicional.` : ""}${ficha.chamados ? " O acesso ao Chamados com este e-mail fica bloqueado até a senha ser redefinida em Usuários." : ""}`) && passar.mutate()}
              >
                Passar conta
              </Button>
            </div>
          )}
          {passar.isSuccess && (
            <p role="status" className="text-sm font-medium">
              Conta passada.{passar.data && " Agora, em Usuários, redefina a senha; o nome do cadastro muda no primeiro acesso."}
            </p>
          )}
        </section>
      )}
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Equipamento em uso</h3>
        {ficha.equipamentos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma máquina ligada no Inventário.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {ficha.equipamentos.map((e) => {
              const conectar = linkAnydesk(e.anydesk)
              return (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <Button variant="link" className="h-auto p-0 text-left whitespace-normal" onClick={() => onAbrirMaquina(e.id)}>{[rotuloEquipamento({ ...e, setor: null, local: null }), e.identificacao].filter(Boolean).join(" · ")}</Button>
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

      {ficha.tipo === "colaborador" && <section className="flex flex-col gap-2">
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
              <p className="text-sm text-muted-foreground">Ao receber o equipamento de volta, troque quem usa no Inventário.</p>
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
      </section>}
      {erro && <Alert variant="destructive" role="alert"><AlertDescription>{erro}</AlertDescription></Alert>}
    </div>
  )
}

const ROTULO: Record<string, string> = {
  nome: "Nome", email: "E-mail", tipo: "Tipo", cargo: "Cargo", setor: "Setor", unidade: "Unidade", titular: "Titular", titan_situacao: "Situação no Titan", titan_nivel: "Nível no Titan",
  omie_situacao: "Situação no OMIE", omie_grupo: "Grupo no OMIE",
  desligado_em: "Desligamento", rev_titan_em: "Revogação no Titan", rev_omie_em: "Revogação no OMIE", rev_chamados_em: "Cadastro no Chamados", rev_equipamento_em: "Devolução do equipamento",
}

function descrever(e: ColabEvento): string {
  if (e.campo === "cadastro") return "Ficha criada"
  if (e.campo === "conta_passada") return `Conta ${e.de_valor} passada para ${e.para_valor}`
  if (e.campo === "conta_recebida") return `Conta recebida de ${e.de_valor}: ${e.para_valor}`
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
