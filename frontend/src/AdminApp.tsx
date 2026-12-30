import { useEffect, useState } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar"
import { AppSidebar, type Secao } from "@/components/app-sidebar"
import { AppHeader } from "@/components/app-header"
import { BarraInferior } from "@/components/barra-inferior"
import { useIsMobile } from "@/hooks/use-mobile"
import { TooltipProvider } from "@/components/ui/tooltip"
import { AdminAuthProvider, useAdminAuth } from "@/hooks/use-admin-auth"
import { GateScreen } from "@/components/gate-screen"
import { GestaoView } from "@/components/gestao-view"
import { DashboardView } from "@/components/dashboard-view"
import { UsuariosView } from "@/components/usuarios-view"
import { InventarioView } from "@/components/inventario-view"
import { ControleAcessosView } from "@/components/controle-acessos-view"
import { TonersView } from "@/components/toners-view"
import { SolicitacoesAdmin } from "@/components/solicitacoes-admin"
import { AdminNotifBanner } from "@/components/admin-notif-banner"
import { NovoChamadoAlert } from "@/components/novo-chamado-alert"
import { useNovosChamados } from "@/hooks/use-novos-chamados"
import { useAdminAppBadge } from "@/hooks/use-admin-app-badge"
import { useEmAtendimentoCount } from "@/hooks/use-em-atendimento-count"
import { useSidebarMode } from "@/hooks/use-sidebar-mode"
import { isSessionError } from "@/lib/api"
import { version } from "../package.json"

// Nunca insiste tentando de novo (com backoff) quando o segredo foi revogado — isso só
// atrasaria voltar pro gate. Continua tentando normalmente pra qualquer outro erro
// (rede, 5xx), até 3 vezes, mesmo comportamento padrão do TanStack Query.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => (isSessionError(error) ? false : failureCount < 3),
    },
  },
})

const SECAO_META: Record<Secao, { titulo: string; subtitulo: string }> = {
  gestao: {
    titulo: "Gestão",
    subtitulo: "Aceite, mudança de status, atribuição de operador e solução dos chamados.",
  },
  dashboard: {
    titulo: "Dashboard",
    subtitulo: "Indicadores e relatórios — volume por tipo/setor, SLA e tempo médio de atendimento.",
  },
  inventario: {
    titulo: "Inventário",
    subtitulo: "Máquinas da TI, quem usa e onde cada uma está.",
  },
  toners: {
    titulo: "Toners",
    subtitulo: "Quando trocar, antes de virar chamado.",
  },
  solicitacoes: {
    titulo: "Solicitações",
    subtitulo: "Pedidos de equipamento, material, peça e autorização.",
  },
  acessos: {
    titulo: "Controle de Acessos",
    subtitulo: "Pessoas, contas no Titan e no OMIE, contato e desligamentos.",
  },
  usuarios: {
    titulo: "Usuários",
    subtitulo: "Quem pode abrir chamado — adicionar ou desativar solicitantes.",
  },
}

function AdminShell() {
  const [secaoAtiva, setSecaoAtiva] = useState<Secao>("gestao")
  // Atalho entre a ficha da pessoa e a máquina dela: abre a outra seção já no registro.
  const [alvo, setAlvo] = useState<string>()
  const irPara = (secao: Secao, id?: string) => { setAlvo(id); setSecaoAtiva(secao) }
  const meta = SECAO_META[secaoAtiva]
  const isMobile = useIsMobile()
  const { secret, logout, role } = useAdminAuth()

  // Alerta de chamado novo (2026-08-13) — montado uma vez só aqui, no shell que fica
  // vivo o tempo todo (independente da seção ativa), pra badge/som/caixa funcionarem
  // em qualquer lugar do painel, não só dentro de Gestão. Ver comentário no próprio
  // hook pro porquê de countAberto/fila serem coisas distintas.
  const { countAberto, fila, removerDaFila } = useNovosChamados(secret, logout)
  // Contagem no ícone do app instalado (2026-09-15) — pedido explícito: aberto +
  // em atendimento (não só aberto). Diferente de propósito do sino do header
  // (`countAberto`, só "aberto" — ver use-novos-chamados.tsx) — o badge do ícone
  // representa "precisa de atenção ativa", não "nunca foi tocado".
  const emAtendimento = useEmAtendimentoCount(secret)
  useAdminAppBadge(countAberto + emAtendimento)

  // Controle de sidebar estilo Supabase (2026-09-15, pedido do usuário) — 3 modos
  // persistidos (ver use-sidebar-mode.tsx). `hovering` só importa no modo "hover":
  // a sidebar abre visualmente enquanto o mouse está em cima, sem persistir nada.
  const [sidebarMode, setSidebarMode] = useSidebarMode()
  const [hovering, setHovering] = useState(false)
  const sidebarOpen = sidebarMode === "expanded" ? true : sidebarMode === "collapsed" ? false : hovering

  // Sino do header: vai pra Gestão e destaca a coluna "Aberto" do Quadro por 1,5 s (UX 2026-10-19).
  // Na Tabela não existe essa coluna: só troca de seção, sem erro.
  function irParaAbertos() {
    window.dispatchEvent(new Event("admin-ver-chamados")) // fecha a tela inicial do celular, se aberta
    setSecaoAtiva("gestao")
    setTimeout(() => {
      const col = document.querySelector<HTMLElement>('[data-status="aberto"]')
      if (!col) return
      col.scrollIntoView({ behavior: "smooth", block: "center" })
      col.classList.add("ring-2", "ring-primary")
      setTimeout(() => col.classList.remove("ring-2", "ring-primary"), 1500)
    }, 60)
  }

  return (
    <TooltipProvider delayDuration={200}>
      <SidebarProvider
        open={sidebarOpen}
        // Clicar no trigger de sempre (topo do header) continua funcionando, mesmo em
        // modo "hover" — sai do hover e vira um modo fixo explícito, gesto do usuário
        // sempre vence sobre o modo ambiente.
        onOpenChange={(v) => setSidebarMode(v ? "expanded" : "collapsed")}
      >
        <AppSidebar
          secaoAtiva={secaoAtiva}
          onSecaoChange={(s) => irPara(s)}
          sidebarMode={sidebarMode}
          onSidebarModeChange={setSidebarMode}
          onMouseEnter={() => sidebarMode === "hover" && setHovering(true)}
          onMouseLeave={() => sidebarMode === "hover" && setHovering(false)}
        />
        {/* min-w-0 (2026-09-16, causa raiz real dos 2 bugs de scroll horizontal de
            ontem) — SidebarInset é flex-1, mas um flex item nunca encolhe abaixo da
            largura mínima do PRÓPRIO CONTEÚDO por padrão (min-width:auto implícito
            do flexbox) — mesmo sobrando menos espaço que isso quando a sidebar
            expande. Confirmado medindo: <main> ficava fixo em 1200px mesmo com só
            1179px disponíveis (viewport - sidebar expandida), demonstrando
            scrollWidth > clientWidth do documento inteiro. min-w-0 é o fix padrão
            pra esse padrão clássico de flexbox — deixa o item realmente encolher e
            o conteúdo interno (tabela, sticky bar) rolar por conta própria em vez
            de empurrar a página inteira pra largura. */}
        <SidebarInset className="min-w-0">
          <AppHeader countAberto={countAberto} onVerAbertos={irParaAbertos} />
          {/* <div>, não <main> (achado do revisor, 2026-09-16) — SidebarInset já
              renderiza o landmark <main> de verdade por baixo (ver ui/sidebar.tsx);
              ter outro <main> aninhado aqui dentro é semanticamente inválido em
              HTML (landmark não deveria aninhar), embora não afetasse nada
              funcionalmente. */}
          <div className="min-w-0 flex-1 space-y-6 bg-muted/30 p-6 max-md:pb-24">
            <AdminNotifBanner secret={secret} />
            {/* Gestão abre direto na linha do dia, sem título (pedido do usuário, 2026-10-19): o h1 fica só pra leitor de tela. */}
            {secaoAtiva === "gestao" ? (
              <h1 className="sr-only">{meta.titulo}</h1>
            ) : (
              <div>
                <h1 className="text-xl font-semibold text-foreground">{meta.titulo}</h1>
                <p className="text-sm text-muted-foreground">{meta.subtitulo}</p>
              </div>
            )}

            {secaoAtiva === "gestao" ? (
              <GestaoView />
            ) : secaoAtiva === "dashboard" ? (
              <DashboardView />
            ) : secaoAtiva === "inventario" ? (
              <InventarioView abrirId={alvo} onAbrirPessoa={role === "admin" ? (id) => irPara("acessos", id) : undefined} />
            ) : secaoAtiva === "acessos" ? (
              <ControleAcessosView abrirId={alvo} onAbrirMaquina={(id) => irPara("inventario", id)} />
            ) : secaoAtiva === "toners" ? (
              <TonersView />
            ) : secaoAtiva === "solicitacoes" ? (
              <SolicitacoesAdmin />
            ) : (
              <UsuariosView />
            )}
          </div>
        </SidebarInset>
        {isMobile && <BarraInferior secaoAtiva={secaoAtiva} onSecaoChange={(s) => irPara(s)} />}
      </SidebarProvider>
      <NovoChamadoAlert fila={fila} onFechar={removerDaFila} />
    </TooltipProvider>
  )
}

function AuthGate() {
  const { state } = useAdminAuth()
  if (state === "authed") return <AdminShell />
  return <GateScreen />
}

// Versão no título da aba (não só no rodapé da sidebar, ver app-sidebar.tsx) —
// pedido do usuário (2026-09-15) pra conseguir confirmar visualmente que o
// navegador já pegou o deploy mais recente sem precisar logar/abrir a sidebar
// expandida. Roda antes do login (fora do AuthGate) de propósito, pra servir
// como conferência mesmo na tela de gate.
function useVersionInTitle() {
  useEffect(() => {
    document.title = `Painel de Admin (v${version}) – Chamados TI ISV`
  }, [])
}

export function AdminApp() {
  useVersionInTitle()
  return (
    <QueryClientProvider client={queryClient}>
      <AdminAuthProvider>
        <AuthGate />
      </AdminAuthProvider>
    </QueryClientProvider>
  )
}
