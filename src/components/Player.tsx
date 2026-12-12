// Lecteur de live persistant : il reste ouvert quand on change de page.
// Sur la page Live il se cale sur l'emplacement prévu ; ailleurs il devient une mini-fenêtre.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Channel } from '../lib/config'
import type { LiveInfo } from '../lib/data'
import { IExpand } from './Icons'

export type Platform = 'twitch' | 'youtube'
type Cur = { ch: Channel; platform: Platform; yt?: string }
type Ctx = { cur: Cur | null; watch: (c: Cur) => void; stop: () => void; setSlot: (el: HTMLElement | null) => void; docked: boolean }
const PCtx = createContext<Ctx>(null as unknown as Ctx)
export const usePlayer = () => useContext(PCtx)

// Plateforme jouée : choix du viewer s'il est possible, sinon Twitch en priorité, puis YouTube.
export function platformsOf(ch: Channel, info?: LiveInfo): Platform[] {
  const p: Platform[] = []
  if (ch.twitch && (!info?.live || info.tw !== false)) p.push('twitch')
  if (info?.yt) p.push('youtube')
  if (!p.length && ch.twitch) p.push('twitch')
  return p
}
export function pickPlatform(ch: Channel, info?: LiveInfo, pref?: Platform | null): Platform {
  const ps = platformsOf(ch, info)
  if (pref && ps.includes(pref)) return pref
  if (info?.live && info.tw === false && info.yt) return 'youtube'
  return ps[0] || 'twitch'
}
export const playerSrc = (c: Cur) => c.platform === 'youtube' && c.yt
  ? `https://www.youtube.com/embed/${c.yt}?autoplay=1&playsinline=1`
  : `https://player.twitch.tv/?channel=${c.ch.twitch}&parent=${location.hostname}&autoplay=true&muted=false`
export const chatSrc = (c: Cur) => c.platform === 'youtube' && c.yt
  ? `https://www.youtube.com/live_chat?v=${c.yt}&embed_domain=${location.hostname}`
  : `https://www.twitch.tv/embed/${c.ch.twitch}/chat?parent=${location.hostname}&darkpopout`

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [cur, setCur] = useState<Cur | null>(null)
  const [slot, setSlotEl] = useState<HTMLElement | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const nav = useNavigate()
  const watch = useCallback((c: Cur) => setCur(p => (p && p.ch.id === c.ch.id && p.platform === c.platform && p.yt === c.yt ? p : c)), [])
  const stop = useCallback(() => setCur(null), [])
  const setSlot = useCallback((el: HTMLElement | null) => setSlotEl(el), [])

  // La mini-fenêtre ne s'ouvre que si on a lancé le lecteur : un appui dans le lecteur (le focus passe
  // dans l'iframe) compte comme « play ». Sans ça, quitter la page Live ferme le lecteur.
  const engaged = useRef(false)
  const prevSlot = useRef<HTMLElement | null>(null)
  useEffect(() => { engaged.current = false }, [cur?.ch.id, cur?.platform, cur?.yt])
  useEffect(() => {
    const onBlur = () => setTimeout(() => { if (document.activeElement === box.current?.querySelector('iframe')) engaged.current = true }, 0)
    window.addEventListener('blur', onBlur)
    return () => window.removeEventListener('blur', onBlur)
  }, [])
  useEffect(() => {
    if (prevSlot.current && !slot && !engaged.current) setCur(null)
    prevSlot.current = slot
  }, [slot])
  // filet de sécurité : un lecteur sans emplacement (donc en mini-fenêtre) qu'on n'a jamais lancé se ferme
  useEffect(() => {
    if (!cur || slot) return
    const t = setTimeout(() => { if (!engaged.current) setCur(null) }, 400)
    return () => clearTimeout(t)
  }, [cur, slot])

  // suit l'emplacement de la page Live, image par image (le lecteur n'est jamais rechargé)
  useEffect(() => {
    const b = box.current
    if (!b) return
    if (!slot) { b.removeAttribute('style'); return }
    let raf = 0, last = ''
    const tick = () => {
      const r = slot.getBoundingClientRect()
      const k = `${r.left}|${r.top}|${r.width}|${r.height}`
      if (k !== last) { last = k; Object.assign(b.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }) }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [slot, cur])

  const docked = Boolean(slot)
  return (
    <PCtx.Provider value={{ cur, watch, stop, setSlot, docked }}>
      {children}
      {cur ? (
        <div ref={box} className={'pbox ' + (docked ? 'docked' : 'mini')}>
          <iframe key={cur.platform + cur.ch.id + (cur.yt || '')} src={playerSrc(cur)} title={`Live ${cur.ch.label}`} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen />
          {!docked ? (
            <div className="pbar">
              <button onClick={() => nav(`/live/${cur.ch.id}`)} aria-label="Revenir au live"><IExpand /></button>
              <span>{cur.ch.label}</span>
              <button onClick={stop} aria-label="Fermer le lecteur">✕</button>
            </div>
          ) : null}
        </div>
      ) : null}
    </PCtx.Provider>
  )
}
