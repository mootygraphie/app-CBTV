import { uxOn } from './ux'

// Pluie de confettis + petit message (« +15 pts ») quand on gagne quelque chose
const COLORS = ['#f0507a', '#ffd166', '#5ef0a0', '#3d8bff', '#9b5cff', '#ffffff']
export function celebrate(msg: string, big = true) {
  if (!uxOn('fete') || typeof document === 'undefined') return
  navigator.vibrate?.(big ? [14, 40, 14] : 12)
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  // un live est à l'écran : rien par-dessus le lecteur (Twitch met en pause un lecteur recouvert).
  // Pas de confettis, juste le message, placé au-dessus ou en dessous du lecteur.
  const pl = playerRect()
  if (pl) {
    const H = innerHeight, below = H - pl.bottom, above = pl.top
    if (Math.max(below, above) < 70) return
    const t = document.createElement('b')
    t.className = 'fetemsg fetesafe'
    t.setAttribute('aria-hidden', 'true')
    t.textContent = msg
    t.style.top = (below >= above ? Math.min(pl.bottom + 14, H - 64) : Math.max(above - 56, 8)) + 'px'
    document.body.appendChild(t)
    setTimeout(() => t.remove(), 2800)
    return
  }
  const box = document.createElement('div')
  box.className = 'fete'
  box.setAttribute('aria-hidden', 'true')
  if (!reduce) for (let i = 0; i < (big ? 70 : 28); i++) {
    const c = document.createElement('i')
    const x = Math.random() * 100, dx = (Math.random() - 0.5) * 60, r = Math.random() * 720 - 360
    c.style.cssText = `left:${x}%;background:${COLORS[i % COLORS.length]};--dx:${dx}vw;--r:${r}deg;animation-delay:${Math.random() * 0.25}s;animation-duration:${1.4 + Math.random() * 1.1}s;width:${6 + Math.random() * 6}px;height:${8 + Math.random() * 8}px`
    box.appendChild(c)
  }
  const t = document.createElement('b')
  t.className = 'fetemsg'
  t.textContent = msg
  box.appendChild(t)
  document.body.appendChild(box)
  setTimeout(() => box.remove(), 2800)
}

// lecteur du live visible à l'écran (page Live ou mini-fenêtre)
function playerRect(): DOMRect | null {
  const f = document.querySelector('.pbox iframe, .demoembed') as HTMLElement | null
  if (!f) return null
  const r = f.getBoundingClientRect()
  return r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight ? r : null
}
