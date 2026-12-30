import { useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { UserPlus, Pencil, Check, X, KeyRound, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useAdminAuth } from "@/hooks/use-admin-auth"
import {
  createSolicitante,
  excluirSolicitante,
  AdminApiError,
  fetchAdminSolicitantes,
  fetchAdminUsers,
  fetchAdminPresenca,
  isSessionError,
  setSolicitanteAtivo,
  setSolicitanteEmail,
  resetSenhaSolicitante,
  fmtDate,
  type AdminSolicitante,
} from "@/lib/api"

// Gestão de solicitantes (Fase M1, 2026-08-13 — migração de saída da ClickUp). Antes
// disso, essa lista só existia como custom field dropdown dentro da própria ClickUp;
// aqui a TI adiciona/desativa quem pode logar no app dos solicitantes, sem precisar
// mexer em nada fora deste painel. Desativar não apaga — chamados antigos continuam
// referenciando o nome pelo histórico (mesmo espírito de "sem atribuição" em vez de
// excluir operador, ver TaskModal).
//
// 2026-09-16 (login por e-mail, pedido da diretoria) — ganhou coluna de e-mail
// (editável inline), status de cadastro (cruzando com GET /admin/users, que nunca
// tinha UI nenhuma até agora) e botão "Resetar senha" — antes disso resetar senha
// de alguém exigia apagar a chave manualmente no painel da Cloudflare (ver
// SEGREDOS-LOCAIS.md/CLAUDE.md).
export function UsuariosView() {
  const { secret, logout } = useAdminAuth()
  const queryClient = useQueryClient()
  const [novoNome, setNovoNome] = useState("")
  const [novoEmail, setNovoEmail] = useState("")
  const [formError, setFormError] = useState<string | null>(null)
  const [editandoEmail, setEditandoEmail] = useState<string | null>(null)
  const [rascunhoEmail, setRascunhoEmail] = useState("")
  const [emailError, setEmailError] = useState<string | null>(null)
  const [resetFeedback, setResetFeedback] = useState<string | null>(null)
  const [soExternos, setSoExternos] = useState(false)
  const [soAcessaram, setSoAcessaram] = useState(false)
  const [busca, setBusca] = useState("")
  const [soOnline, setSoOnline] = useState(false)

  const solicitantesQuery = useQuery({
    queryKey: ["admin-solicitantes"],
    queryFn: () => fetchAdminSolicitantes(secret),
  })
  const usersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => fetchAdminUsers(secret),
  })

  // Presença: atualiza a cada 20 s enquanto a tela está aberta (o sinal da aba do solicitante
  // chega a cada 60 s; janela de "online" definida pelo servidor).
  const presencaQuery = useQuery({
    queryKey: ["admin-presenca"],
    queryFn: () => fetchAdminPresenca(secret),
    refetchInterval: 20_000,
  })
  const presencaOk = presencaQuery.data !== undefined

  function onQueryError(err: unknown) {
    if (isSessionError(err)) logout()
  }

  const createMutation = useMutation({
    mutationFn: ({ name, email }: { name: string; email: string }) => createSolicitante(secret, name, email),
    onSuccess: () => {
      setNovoNome("")
      setNovoEmail("")
      setFormError(null)
      queryClient.invalidateQueries({ queryKey: ["admin-solicitantes"] })
    },
    onError: (err) => {
      if (isSessionError(err)) { logout(); return }
      setFormError(err instanceof Error ? err.message : "Não foi possível adicionar.")
    },
  })

  const toggleMutation = useMutation({
    mutationFn: ({ name, ativo }: { name: string; ativo: boolean }) => setSolicitanteAtivo(secret, name, ativo),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-solicitantes"] }),
    onError: onQueryError,
  })

  const emailMutation = useMutation({
    mutationFn: ({ name, email }: { name: string; email: string }) => setSolicitanteEmail(secret, name, email),
    onSuccess: () => {
      setEditandoEmail(null)
      setEmailError(null)
      queryClient.invalidateQueries({ queryKey: ["admin-solicitantes"] })
    },
    onError: (err) => {
      if (isSessionError(err)) { logout(); return }
      setEmailError(err instanceof Error ? err.message : "Não foi possível salvar o e-mail.")
    },
  })

  // Excluir (2026-11-11): 1ª tentativa sem apagar chamados. Se a pessoa tem chamados o servidor
  // responde 409 com a contagem; aí a tela pergunta de novo, dizendo quantos serão apagados.
  const excluirMutation = useMutation({
    mutationFn: async (name: string) => {
      try {
        await excluirSolicitante(secret, name)
        return 0
      } catch (err) {
        if (err instanceof AdminApiError && err.status === 409 && err.chamados) {
          const ok = confirm(`${name} tem ${err.chamados} chamado(s). Excluir apaga a conta E esses chamados, com os anexos e o histórico, e NÃO dá para desfazer.

Apagar tudo mesmo?`)
          if (!ok) return -1
          await excluirSolicitante(secret, name, true)
          return err.chamados
        }
        throw err
      }
    },
    onSuccess: (apagados, name) => {
      if (apagados >= 0) setResetFeedback(`${name} foi excluído${apagados > 0 ? ` junto com ${apagados} chamado(s)` : ""}.`)
      queryClient.invalidateQueries({ queryKey: ["admin-solicitantes"] })
      queryClient.invalidateQueries({ queryKey: ["admin-users"] })
      queryClient.invalidateQueries({ queryKey: ["admin-tasks"] })
    },
    onError: (err) => {
      if (isSessionError(err)) { logout(); return }
      setFormError(err instanceof Error ? err.message : "Não foi possível excluir.")
    },
  })

  const resetMutation = useMutation({
    mutationFn: (name: string) => resetSenhaSolicitante(secret, name),
    onSuccess: (_data, name) => {
      setResetFeedback(`Senha de ${name} resetada — a pessoa cadastra uma nova no próximo login.`)
      queryClient.invalidateQueries({ queryKey: ["admin-users"] })
    },
    onError: onQueryError,
  })

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const nome = novoNome.trim()
    if (!nome) { setFormError("Digite um nome."); return }
    createMutation.mutate({ name: nome, email: novoEmail.trim() })
  }

  function iniciarEdicaoEmail(s: AdminSolicitante) {
    setEditandoEmail(s.name)
    setRascunhoEmail(s.email ?? "")
    setEmailError(null)
  }

  function salvarEmail(name: string) {
    emailMutation.mutate({ name, email: rascunhoEmail.trim() })
  }

  if (solicitantesQuery.isError && isSessionError(solicitantesQuery.error)) {
    logout()
    return null
  }

  const todos = solicitantesQuery.data?.solicitantes ?? []
  const totalExternos = todos.filter((s) => s.origem === "externo").length
  // Busca por nome ou e-mail, sem diferenciar acento/maiúscula (UX 2026-10-19: com ~48 pessoas
  // mais os externos que se cadastram, não havia como achar alguém na lista).
  const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  const termo = semAcento(busca.trim())
  const porOrigem = soExternos ? todos.filter((s) => s.origem === "externo") : todos
  const solicitantes = termo
    ? porOrigem.filter((s) => semAcento(s.name).includes(termo) || semAcento(s.email ?? "").includes(termo))
    : porOrigem
  const agoraServidor = presencaQuery.data?.agora ?? 0
  const janela = presencaQuery.data?.janelaMs ?? 180_000
  const sinais = new Map((presencaQuery.data?.presenca ?? []).map((p) => [p.name, p]))
  const estadoPresenca = (name: string): "ativo" | "segundo-plano" | "offline" => {
    const p = sinais.get(name)
    if (!p || p.saiu === 1 || agoraServidor - p.last_seen > janela) return "offline"
    return p.visivel === 1 ? "ativo" : "segundo-plano"
  }
  const totalOnline = todos.filter((s) => s.ativo === 1 && estadoPresenca(s.name) !== "offline").length
  const bloqueados = new Set((usersQuery.data?.users ?? []).filter((u) => u.bloqueado).map((u) => u.name))
  const comSenha = new Set((usersQuery.data?.users ?? []).map((u) => u.name))
  const acessou = (s: AdminSolicitante) => comSenha.has(s.name) && !bloqueados.has(s.name)
  const totalAcessaram = todos.filter(acessou).length
  const porAcesso = soAcessaram ? solicitantes.filter(acessou) : solicitantes
  const visiveis = soOnline ? porAcesso.filter((s) => estadoPresenca(s.name) !== "offline") : porAcesso
  // Quem já acessou sobe pro topo (pedido 2026-11-11); sort estável mantém a ordem alfabética
  // dentro de cada grupo.
  const jaAcessou = (s: AdminSolicitante) => (comSenha.has(s.name) ? 0 : 1)
  const ativos = visiveis.filter((s) => s.ativo === 1).sort((a, b) => jaAcessou(a) - jaAcessou(b))
  const inativos = visiveis.filter((s) => s.ativo !== 1).sort((a, b) => jaAcessou(a) - jaAcessou(b))

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-card p-4 shadow-sm">
        <div className="flex flex-1 flex-col gap-1.5" style={{ minWidth: 180 }}>
          <label className="text-sm font-medium text-foreground" htmlFor="novo-solicitante">
            Nome
          </label>
          <Input
            id="novo-solicitante"
            placeholder="Nome completo"
            value={novoNome}
            onChange={(e) => setNovoNome(e.target.value)}
          />
        </div>
        <div className="flex flex-1 flex-col gap-1.5" style={{ minWidth: 220 }}>
          <label className="text-sm font-medium text-foreground" htmlFor="novo-solicitante-email">
            E-mail institucional
          </label>
          <Input
            id="novo-solicitante-email"
            type="email"
            placeholder="pessoa@institutosaovicente.com.br"
            value={novoEmail}
            onChange={(e) => setNovoEmail(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={createMutation.isPending}>
          <UserPlus /> Adicionar
        </Button>
      </form>

      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}
      {resetFeedback && (
        <Alert>
          <AlertDescription className="flex items-center justify-between gap-2">
            {resetFeedback}
            <Button variant="ghost" size="sm" onClick={() => setResetFeedback(null)}>Fechar</Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Origem (2026-09-17, pedido do usuário: "os chamados tbm estao sendo usados de
          forma externa... preciso que haja uma forma de identificar estes usuarios que
          nao sao os pre selecionados") — quem se autocadastra sem e-mail institucional
          (ver SolicitanteSetup) cai aqui como "Externo", distinto de quem a TI mesma
          cadastrou. Filtro rápido pra achar esses casos sem precisar ler linha por linha. */}
      <input
        type="search"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        placeholder="Buscar por nome ou e-mail"
        aria-label="Buscar solicitante por nome ou e-mail"
        className="w-full max-w-sm rounded-md border border-input bg-background px-3 py-1.5 text-sm"
      />
      <label className="flex w-fit items-center gap-2 text-xs text-muted-foreground">
        <input type="checkbox" checked={soAcessaram} onChange={(e) => setSoAcessaram(e.target.checked)} className="h-3.5 w-3.5" />
        Mostrar só quem já acessou ({totalAcessaram})
      </label>
      <label className="flex w-fit items-center gap-2 text-xs text-muted-foreground">
        <input type="checkbox" disabled={!presencaOk} checked={soOnline} onChange={(e) => setSoOnline(e.target.checked)} className="h-3.5 w-3.5" />
        Mostrar só online ({totalOnline})
      </label>
      {totalExternos > 0 && (
        <label className="flex w-fit items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={soExternos} onChange={(e) => setSoExternos(e.target.checked)} className="h-3.5 w-3.5" />
          Mostrar só externos ({totalExternos})
        </label>
      )}

      {solicitantesQuery.isLoading ? (
        <p className="py-12 text-center text-sm text-muted-foreground">Carregando…</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-sm">
          <table className="w-full text-sm max-md:block max-md:[overflow-wrap:anywhere] max-md:[&_td]:max-w-full max-md:[&_tbody]:block max-md:[&_td]:block max-md:[&_td]:p-0 max-md:[&_thead]:hidden max-md:[&_tr]:flex max-md:[&_tr]:flex-col max-md:[&_tr]:items-start max-md:[&_tr]:gap-2 max-md:[&_tr]:p-3">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-2 font-medium">Nome</th>
                <th className="px-3 py-2 font-medium">Presença</th>
                <th className="px-3 py-2 font-medium">Origem</th>
                <th className="px-3 py-2 font-medium">E-mail / telefone</th>
                <th className="px-3 py-2 font-medium">Cadastro</th>
                <th className="px-3 py-2 font-medium">Desde</th>
                <th className="px-3 py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {[...ativos, ...inativos].map((s) => {
                const editando = editandoEmail === s.name
                const registrou = comSenha.has(s.name)
                return (
                  <tr key={s.name} className="border-b border-border last:border-0 hover:bg-muted/30">
                    <td className={`px-3 py-2 font-medium ${s.ativo !== 1 ? "text-muted-foreground line-through" : "text-foreground"}`}>
                      {s.name}
                    </td>
                    <td className="px-3 py-2">
                      <PresencaBadge indisponivel={!presencaOk} estado={estadoPresenca(s.name)} visto={sinais.get(s.name)?.last_seen} agora={agoraServidor} />
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          s.origem === "externo" ? "bg-amber-500/15 text-amber-700" : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {s.origem === "externo" ? "Externo" : "Interno"}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {editando ? (
                        <div className="flex items-center gap-1.5">
                          <Input
                            autoFocus
                            type="email"
                            value={rascunhoEmail}
                            onChange={(e) => setRascunhoEmail(e.target.value)}
                            className="h-7 w-56"
                            placeholder="pessoa@institutosaovicente.com.br"
                          />
                          <Button size="icon-sm" variant="ghost" disabled={emailMutation.isPending} onClick={() => salvarEmail(s.name)} aria-label="Salvar e-mail">
                            <Check className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="icon-sm" variant="ghost" onClick={() => setEditandoEmail(null)} aria-label="Cancelar">
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="flex items-center gap-1.5 text-left text-muted-foreground hover:text-foreground"
                            onClick={() => iniciarEdicaoEmail(s)}
                          >
                            {s.email ?? <span className="italic">sem e-mail cadastrado</span>}
                            <Pencil className="h-3 w-3 shrink-0 opacity-50" />
                          </button>
                          {s.telefone && <p className="mt-0.5 text-xs text-muted-foreground">{s.telefone}</p>}
                        </>
                      )}
                      {editando && emailError && <p className="mt-1 text-xs text-destructive">{emailError}</p>}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${bloqueados.has(s.name) ? "bg-amber-500/15 text-amber-700" : registrou ? "bg-emerald-500/15 text-emerald-700" : "bg-muted text-muted-foreground"}`}>
                        {bloqueados.has(s.name) ? "Bloqueado: resetar senha" : registrou ? "Já acessou" : "Aguardando 1º acesso"}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground"><span className="text-xs md:hidden">Desde </span>{fmtDate(s.created_at)}</td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-1.5 max-md:flex-wrap max-md:justify-start">
                        {registrou && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={resetMutation.isPending}
                            onClick={() => {
                              if (confirm(`Resetar a senha de ${s.name}? A pessoa vai precisar cadastrar uma senha nova no próximo login.`)) {
                                resetMutation.mutate(s.name)
                              }
                            }}
                          >
                            <KeyRound className="h-3.5 w-3.5" /> Resetar senha
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant={s.ativo === 1 ? "outline" : "default"}
                          disabled={toggleMutation.isPending}
                          onClick={() => toggleMutation.mutate({ name: s.name, ativo: s.ativo !== 1 })}
                        >
                          {s.ativo === 1 ? "Desativar" : "Reativar"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:text-destructive"
                          disabled={excluirMutation.isPending}
                          onClick={() => {
                            if (confirm(`Excluir ${s.name} de vez? Isso não dá para desfazer. Para só impedir o acesso, use "Desativar".`)) {
                              excluirMutation.mutate(s.name)
                            }
                          }}
                          aria-label={`Excluir ${s.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Excluir
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {solicitantes.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-xs text-muted-foreground">
                    {busca.trim()
                      ? `Nenhum solicitante com “${busca.trim()}”.`
                      : soExternos ? "Nenhum solicitante externo cadastrado ainda." : "Nenhum solicitante cadastrado ainda."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Desativar um nome tira ele do login e da lista de filtro — chamados já abertos por essa pessoa continuam
        aparecendo normalmente no histórico. Solicitantes "Interno" precisam de e-mail institucional
        (@institutosaovicente.com.br) cadastrado por aqui pra conseguir entrar; solicitantes "Externo" se
        autocadastraram pela tela de login (visitante/parceiro sem e-mail institucional) com o próprio nome,
        e-mail e telefone — desative se um cadastro externo parecer indevido.
      </p>
    </div>
  )
}

// Bolinha + texto: verde = aba em uso agora; âmbar = aba aberta em segundo plano (ou
// minimizada); cinza = sem sinal. O texto existe pra não depender só da cor.
function PresencaBadge({ estado, visto, agora, indisponivel }: { estado: "ativo" | "segundo-plano" | "offline"; visto?: number; agora: number; indisponivel?: boolean }) {
  if (indisponivel) return <span className="text-xs text-muted-foreground" title="Presença indisponível no momento">—</span>
  if (estado === "offline") {
    const min = visto && agora ? Math.max(1, Math.round((agora - visto) / 60_000)) : null
    const quando = min === null ? "sem registro" : min < 60 ? `visto há ${min} min` : min < 1440 ? `visto há ${Math.round(min / 60)} h` : `visto há ${Math.round(min / 1440)} d`
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" title="Sem sinal da aba">
        <span className="h-2 w-2 rounded-full bg-muted-foreground/40" aria-hidden="true" /> Offline · {quando}
      </span>
    )
  }
  const ativo = estado === "ativo"
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${ativo ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}
      title={ativo ? "Aba aberta e em uso" : "Aba aberta, mas em segundo plano"}>
      <span className={`h-2 w-2 rounded-full ${ativo ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden="true" />
      {ativo ? "Online" : "Aba aberta (inativa)"}
    </span>
  )
}
