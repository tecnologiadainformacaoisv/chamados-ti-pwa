import { useEffect, useRef } from "react"

// No celular, o "voltar" do aparelho fecha a tela aberta por cima em vez de sair do painel.
// Enquanto `aberto`, existe UMA entrada a mais no histórico; fechar pela tela também a consome.
// `fechar` devolve true quando ainda sobra uma tela aberta: o próximo "voltar" continua valendo.
// Recarregar com uma tela aberta deixaria a marca para trás e o primeiro "voltar" não faria nada.
if (window.history.state?.telaAberta) window.history.replaceState(null, "")

export function useVoltarFecha(aberto: boolean, fechar: () => boolean | void) {
  const fecharRef = useRef(fechar)
  useEffect(() => {
    fecharRef.current = fechar
  })
  useEffect(() => {
    if (!aberto) return
    if (!window.history.state?.telaAberta) window.history.pushState({ telaAberta: true }, "")
    const aoVoltar = () => {
      if (fecharRef.current() === true) window.history.pushState({ telaAberta: true }, "")
    }
    window.addEventListener("popstate", aoVoltar)
    return () => {
      window.removeEventListener("popstate", aoVoltar)
      if (window.history.state?.telaAberta) window.history.back()
    }
  }, [aberto])
}
