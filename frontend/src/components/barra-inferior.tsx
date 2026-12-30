import { useState } from "react"
import { ClipboardList, LayoutDashboard, Menu } from "lucide-react"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { useNavGrupos, type Secao } from "@/components/app-sidebar"
import { useVoltarFecha } from "@/hooks/use-voltar-fecha"
import { cn } from "@/lib/utils"
import { version } from "../../package.json"

// Navegação do painel NO CELULAR (redesign, etapa 2): o que se usa o dia todo fica ao alcance do
// polegar e o resto vai para "Mais". No computador continua o menu lateral.
const ITEM =
  "relative flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
const FIXOS: Secao[] = ["gestao", "dashboard"]

export function BarraInferior({ secaoAtiva, onSecaoChange }: { secaoAtiva: Secao; onSecaoChange: (s: Secao) => void }) {
  const [mais, setMais] = useState(false)
  useVoltarFecha(mais, () => setMais(false))
  const { grupos, solicitacoesPendentes } = useNavGrupos()
  const resto = grupos.map((g) => ({ ...g, itens: g.itens.filter((i) => !FIXOS.includes(i.id)) })).filter((g) => g.itens.length > 0)
  const emMais = !FIXOS.includes(secaoAtiva)
  // A aba atual tem traço no topo e negrito: só a cor diferenciava pouco.
  const tom = (ativo: boolean) => (ativo ? "font-bold text-primary before:absolute before:inset-x-6 before:top-0 before:h-[3px] before:rounded-b-full before:bg-primary" : "text-foreground/60")

  return (
    <>
      <nav aria-label="Navegação principal" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-background pb-[env(safe-area-inset-bottom)]">
        <button
          type="button"
          className={cn(ITEM, tom(secaoAtiva === "gestao"))}
          aria-current={secaoAtiva === "gestao" ? "page" : undefined}
          onClick={() => {
            sessionStorage.setItem("admin_inicio_visto", "1") // vale mesmo com a Gestão desmontada
            window.dispatchEvent(new Event("admin-ver-chamados")) // fecha a tela inicial, se aberta
            onSecaoChange("gestao")
          }}
        >
          <ClipboardList className="size-5" aria-hidden /> Chamados
        </button>
        <button type="button" className={cn(ITEM, tom(secaoAtiva === "dashboard"))} aria-current={secaoAtiva === "dashboard" ? "page" : undefined} onClick={() => onSecaoChange("dashboard")}>
          <LayoutDashboard className="size-5" aria-hidden /> Painel
        </button>
        <button type="button" className={cn(ITEM, tom(emMais))} aria-haspopup="dialog" aria-expanded={mais} onClick={() => setMais(true)}>
          <Menu className="size-5" aria-hidden /> Mais
          {solicitacoesPendentes > 0 && (
            <>
              <span aria-hidden className="absolute top-2 left-1/2 ml-2 size-2.5 rounded-full bg-amber-500 ring-2 ring-background" />
              <span className="sr-only">, {solicitacoesPendentes} solicitações esperando resposta</span>
            </>
          )}
        </button>
      </nav>

      <Sheet open={mais} onOpenChange={setMais}>
        <SheetContent side="bottom" showCloseButton={false} className="max-h-[85dvh] gap-3 overflow-y-auto rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <SheetTitle>Mais</SheetTitle>
          <SheetDescription className="sr-only">Outras áreas do painel.</SheetDescription>
          {resto.map((grupo) => (
            <div key={grupo.titulo}>
              <p className="mb-1 text-xs font-medium text-foreground/60">{grupo.titulo}</p>
              <ul>
                {grupo.itens.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-current={secaoAtiva === item.id ? "page" : undefined}
                      onClick={() => {
                        setMais(false)
                        onSecaoChange(item.id)
                      }}
                      className={cn("flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-base", secaoAtiva === item.id ? "bg-secondary font-semibold text-primary" : "text-foreground")}
                    >
                      <item.icon className="size-5" aria-hidden />
                      <span className="flex-1">{item.label}</span>
                      {item.id === "solicitacoes" && solicitacoesPendentes > 0 && (
                        <span className="rounded-full bg-amber-500 px-2 text-xs font-bold text-black">{solicitacoesPendentes}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-foreground/50">v{version}</span>
            <SheetClose className="min-h-11 cursor-pointer rounded-lg border border-border px-5 font-medium">Fechar</SheetClose>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
