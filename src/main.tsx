import '@/lib/authLink' // must run before supabase-js reads the URL hash
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/fonts.css'
import '@/styles/globals.css'
import '@/app/i18n'
import { initTheme } from '@/app/theme'
import { App } from '@/app/App'

initTheme()

const root = document.getElementById('root')
if (!root) throw new Error('#root missing')
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
