import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { AppProvider } from './lib/store'
import './design/app.css'

// Startup timing (read by the development startup check; costs nothing).
performance.mark('nx-eval')

window.addEventListener('error', (e) => window.nexus?.logs.write('error', 'renderer', `${e.message} @ ${e.filename}:${e.lineno}`))
window.addEventListener('unhandledrejection', (e) => window.nexus?.logs.write('error', 'renderer', `Unhandled rejection: ${String((e.reason as Error)?.message ?? e.reason)}`))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>
)
