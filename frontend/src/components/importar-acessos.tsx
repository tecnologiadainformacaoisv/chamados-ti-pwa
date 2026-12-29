// Atualização por CSV do Titan ou do OMIE: mostra as diferenças e só grava o que a pessoa deixar marcado.

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useAdminAuth } from "@/hooks/use-admin-auth"
import { isSessionError } from "@/lib/api"
import { compararCsv, lerCsv, salvarColaborador, type Colaborador, type Comparacao } from "@/lib/colaboradores-api"

export function ImportarAcessos({ atuais, onClose }: { atuais: Colaborador[]; onClose: () => void }) {
  const { secret, logout } = useAdminAuth()
  const qc = useQueryClient()
  const [comp, setComp] = useState<Comparacao | null>(null)
  const [fora, setFora] = useState<Set<number>>(new Set())
  const [erro, setErro] = useState<string | null>(null)
  const [andamento, setAndamento] = useState<string | null>(null)
  const [resultado, setResultado] = useState<string | null>(null)

  async function escolher(arquivo: File | undefined) {
    setErro(null); setComp(null); setResultado(null); setFora(new Set())
    if (!arquivo) return
    try {
      const nova = compararCsv(lerCsv(await arquivo.arrayBuffer()), atuais)
      setComp(nova)
      setFora(new Set(nova.mudancas.flatMap((m, i) => (m.conferir ? [i] : []))))
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível ler o arquivo.")
    }
  }

  const marcadas = comp?.mudancas.filter((_, i) => !fora.has(i)) ?? []

  async function gravar() {
    const falhas: string[] = []
    let feitas = 0
    for (const m of marcadas) {
      setAndamento(`Gravando ${++feitas} de ${marcadas.length}…`)
      try {
        await salvarColaborador(secret, m.dados, m.id ?? undefined)
      } catch (e) {
        if (isSessionError(e)) return logout()
        falhas.push(`${m.nome}: ${e instanceof Error ? e.message : "falhou"}`)
      }
    }
    setAndamento(null)
    setComp(null)
    setResultado(`${marcadas.length - falhas.length} gravadas.${falhas.length ? ` Falharam: ${falhas.join("; ")}` : ""}`)
    qc.invalidateQueries({ queryKey: ["colaboradores"] })
    qc.invalidateQueries({ queryKey: ["colaborador-eventos"] })
  }

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && !andamento && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-y-auto sm:max-w-2xl max-md:[&_[data-slot=button]]:min-h-11">
        <DialogHeader>
          <DialogTitle>Atualizar por CSV</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="csv">Arquivo exportado do Titan ou do OMIE</Label>
          <Input id="csv" type="file" accept=".csv,text/csv" disabled={!!andamento} onChange={(e) => escolher(e.target.files?.[0])} />
          <p className="text-xs text-muted-foreground">O arquivo é lido neste computador. Nada é gravado antes de você conferir.</p>
        </div>
        {erro && <Alert variant="destructive" role="alert"><AlertDescription>{erro}</AlertDescription></Alert>}
        {resultado && <Alert role="status"><AlertDescription>{resultado}</AlertDescription></Alert>}
        {comp && (
          <>
            <p className="text-sm font-medium">
              {comp.sistema === "titan" ? "Titan" : "OMIE"}: {comp.mudancas.length ? `${comp.mudancas.length} ficha(s) com diferença` : "nenhuma diferença"}
            </p>
            {comp.mudancas.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {comp.mudancas.map((m, i) => (
                  <li key={m.id ?? `novo-${i}`}>
                    <label className="flex cursor-pointer gap-2 px-3 py-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={!fora.has(i)}
                        disabled={!!andamento}
                        onChange={() => setFora((s) => { const n = new Set(s); if (!n.delete(i)) n.add(i); return n })}
                      />
                      <span className="min-w-0 break-words">
                        <span className="font-medium">{m.nome}</span>{m.id === null && " (pessoa nova)"}
                        {m.conferir && <span className="block text-xs font-medium text-amber-800 dark:text-amber-300">Confira antes de marcar. {m.conferir}</span>}
                        {m.campos.map((c) => (
                          <span key={c.rotulo} className="block text-xs text-muted-foreground">
                            {c.rotulo}: {m.id === null ? c.para : `de ${c.de} para ${c.para}`}
                          </span>
                        ))}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <Lista titulo="Ativos no sistema que não vieram no arquivo (confira se foram removidos lá)" itens={comp.ausentes} />
            <Lista titulo="Linhas do arquivo que ficaram de fora" itens={comp.semPar} />
          </>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={!!andamento} onClick={onClose}>Fechar</Button>
          {comp && comp.mudancas.length > 0 && (
            <Button disabled={!!andamento || !marcadas.length} onClick={gravar}>{andamento ?? `Gravar ${marcadas.length}`}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Lista({ titulo, itens }: { titulo: string; itens: string[] }) {
  if (!itens.length) return null
  return (
    <details className="rounded-lg border px-3 py-2 text-sm">
      <summary className="cursor-pointer">{titulo}: {itens.length}</summary>
      <ul className="mt-2 list-disc pl-5">{itens.map((t, i) => <li key={i} className="break-words">{t}</li>)}</ul>
    </details>
  )
}
