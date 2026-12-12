import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import './styles.css'
import './flat.css'
if (import.meta.env.VITE_PROTO === '1') document.documentElement.classList.add('flat')

// Mise à jour automatique : on vérifie toutes les 5 min et au retour sur l'app,
// et dès qu'une nouvelle version prend la main, la page se recharge (l'app installée n'affiche plus d'ancienne version).
const hadController = Boolean(navigator.serviceWorker?.controller)
let reloading = false
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  if (!hadController || reloading) return
  reloading = true
  // pendant un live, on attend que l'app repasse au premier plan pour ne pas couper le stream
  if (location.pathname.startsWith('/live')) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') location.reload() })
  else location.reload()
})
if (import.meta.env.VITE_PROTO !== '1') registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return
    const check = () => reg.update().catch(() => {})
    setInterval(check, 5 * 60e3)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
  },
})
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
