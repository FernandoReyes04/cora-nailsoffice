import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { GlassDialogProvider } from './components/GlassDialogContext'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GlassDialogProvider>
      <App />
    </GlassDialogProvider>
  </StrictMode>,
)
