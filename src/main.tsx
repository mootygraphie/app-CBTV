import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { bootStart } from './lib/boot'
import './styles.css'
import './flat.css'

// démo : on arrive sur Commu › Accueil
if (import.meta.env.VITE_PROTO === '1' && (!location.hash || location.hash === '#/')) location.hash = import.meta.env.VITE_LIVEINV === '1' ? '#/live/funka' : import.meta.env.VITE_UXTEST === '1' ? '#/live' : '#/commu/compte'
document.documentElement.classList.add('flat')

// Mise à jour automatique : on vérifie toutes les 5 min et au retour sur l'app.
// Quand une nouvelle version prend la main, on ne recharge jamais sous les yeux :
// - juste après l'ouverture (écran de chargement encore là) : tout de suite ;
// - sinon au prochain changement de page (le rechargement se confond avec la navigation),
//   ou au retour sur l'app après plus de 30 min d'absence ; jamais pendant un live.
const hadController = Boolean(navigator.serviceWorker?.controller)
let pending = false, hiddenAt = 0
const onLive = () => location.pathname.startsWith('/live')
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  if (!hadController || pending) return
  pending = true
  if (document.getElementById('boot') && !document.getElementById('boot')!.classList.contains('out')) location.reload()
})
const push = history.pushState.bind(history)
history.pushState = (...a: Parameters<History['pushState']>) => { push(...a); if (pending && !onLive()) location.reload() }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
  if (pending && hiddenAt && Date.now() - hiddenAt > 30 * 60e3 && !onLive()) location.reload()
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
setTimeout(bootStart, 0)
