import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { SolicitanteApp } from './SolicitanteApp.tsx'

// Entry do app dos solicitantes — vira o index.html real em produção (Fase F5).
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SolicitanteApp />
  </StrictMode>,
)
