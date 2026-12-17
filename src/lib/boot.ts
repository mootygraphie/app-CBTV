// Écran de chargement : il reste affiché tant que les premières données (Firestore, compte),
// les polices et les images visibles ne sont pas prêtes, pour ne pas voir la page se construire par à-coups.
import { onSnapshot as fsOn } from 'firebase/firestore'

let pending = 0, done = false, timer: ReturnType<typeof setTimeout> | undefined
const t0 = performance.now()

export function track() {
  if (done) return () => {}
  pending++; clearTimeout(timer)
  let ended = false
  return () => { if (ended) return; ended = true; pending--; check() }
}
function check() {
  if (done || pending > 0) return
  clearTimeout(timer)
  // un court délai : les composants qui s'affichent avec les données ouvrent souvent leurs propres abonnements
  timer = setTimeout(() => { if (pending === 0) finish() }, 250)
}
async function finish() {
  if (done) return
  done = true
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
  // polices, puis images visibles à l'écran (au plus 1,5 s)
  await Promise.race([document.fonts?.ready, wait(1500)])
  const imgs = [...document.images].filter(i => !i.complete && i.getBoundingClientRect().top < innerHeight && i.loading !== 'lazy')
  await Promise.race([Promise.all(imgs.map(i => new Promise(r => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }) }))), wait(1500)])
  // une image d'affichage minimale, pour éviter un simple clignotement
  const left = 450 - (performance.now() - t0)
  if (left > 0) await wait(left)
  hide()
}
function hide() {
  const el = document.getElementById('boot')
  if (!el) return
  el.classList.add('out')
  setTimeout(() => el.remove(), 450)
}
// appelé après le premier rendu de l'app ; au pire, l'écran part au bout de 7 s
export function bootStart() {
  check()
  setTimeout(() => { if (!done) { done = true; hide() } }, 7000)
}

// onSnapshot qui compte le premier résultat de chaque abonnement ouvert pendant le chargement
export const onSnapshot = ((ref: Parameters<typeof fsOn>[0], next: (s: unknown) => void, err?: (e: unknown) => void) => {
  const end = track()
  const u = (fsOn as unknown as (...a: unknown[]) => () => void)(ref, (s: unknown) => { end(); next(s) }, (e: unknown) => { end(); err?.(e) })
  return () => { end(); u() }
}) as unknown as typeof fsOn
