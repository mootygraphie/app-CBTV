// Lecteur de live persistant : il reste ouvert quand on change de page.
// Sur la page Live il se cale sur l'emplacement prévu ; ailleurs il devient une mini-fenêtre.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Channel } from '../lib/config'
import type { LiveInfo } from '../lib/data'
import { IExpand } from './Icons'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { celebrate } from '../lib/celebrate'

export type Platform = 'twitch' | 'youtube' | 'soop'
export const PLATFORM_NAME: Record<Platform, string> = { twitch: 'Twitch', youtube: 'YouTube', soop: 'SOOP' }
type Cur = { ch: Channel; platform: Platform; yt?: string; start?: number }
type Ctx = { cur: Cur | null; watch: (c: Cur) => void; stop: () => void; setSlot: (el: HTMLElement | null) => void; docked: boolean; setFloat: (v: boolean) => void }
const PCtx = createContext<Ctx>(null as unknown as Ctx)
export const usePlayer = () => useContext(PCtx)

// Plateforme jouée : choix du viewer s'il est possible, sinon Twitch en priorité, puis YouTube, puis SOOP.
export function platformsOf(ch: Channel, info?: LiveInfo): Platform[] {
  const p: Platform[] = []
  if (ch.twitch && (!info?.live || info.tw !== false)) p.push('twitch')
  if (info?.yt) p.push('youtube')
  if (ch.soop && info?.live && info.soop) p.push('soop')
  if (!p.length && ch.twitch) p.push('twitch')
  return p
}
export function pickPlatform(ch: Channel, info?: LiveInfo, pref?: Platform | null): Platform {
  const ps = platformsOf(ch, info)
  if (pref && ps.includes(pref)) return pref
  return ps[0] || 'twitch'
}
export const soopEmbed = (id: string) => `https://play.sooplive.com/${encodeURIComponent(id)}/embed`
const playerSrc = (c: Cur) => c.platform === 'soop' ? soopEmbed(c.ch.soop)
  : c.platform === 'youtube' && c.yt
  ? `https://www.youtube.com/embed/${c.yt}?autoplay=1&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`
  : `https://player.twitch.tv/?channel=${c.ch.twitch}&parent=${location.hostname}&autoplay=true&muted=false`
export const chatSrc = (c: Cur) => c.platform === 'youtube' && c.yt
  ? `https://www.youtube.com/live_chat?v=${c.yt}&embed_domain=${location.hostname}&dark_theme=1`
  : `https://www.twitch.tv/embed/${c.ch.twitch}/chat?parent=${location.hostname}&darkpopout`

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [cur, setCur] = useState<Cur | null>(null)
  const [slot, setSlotEl] = useState<HTMLElement | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const nav = useNavigate()
  const watch = useCallback((c: Cur) => setCur(p => (p && p.ch.id === c.ch.id && p.platform === c.platform && p.yt === c.yt ? (p.start === c.start ? p : { ...p, start: c.start }) : c)), [])
  const stop = useCallback(() => setCur(null), [])
  const setSlot = useCallback((el: HTMLElement | null) => setSlotEl(el), [])
  // un volet (notifications, menu) s'ouvre par-dessus la page Live : le lecteur passe en mini-fenêtre au-dessus
  const [float, setFloatS] = useState(false)
  const setFloat = useCallback((v: boolean) => setFloatS(v), [])

  // La mini-fenêtre ne s'ouvre que si on a lancé le lecteur : un appui dans le lecteur (le focus passe
  // dans l'iframe) compte comme « play ». Sans ça, quitter la page Live ferme le lecteur.
  const engaged = useRef(false)
  // points « live regardé » : une fois par épisode (chaîne + début du live), dès qu'on lance vraiment le lecteur
  const { user } = useAuth()
  const claimRef = useRef<() => void>(() => {})
  const claimed = useRef(new Set<string>())
  claimRef.current = () => {
    if (!user || !db || !cur?.start) return
    const id = `${user.uid}_${cur.ch.id}_${cur.start}`
    if (claimed.current.has(id) || localStorage.getItem('cbtv-watch:' + id)) return
    claimed.current.add(id)
    setDoc(doc(db, 'watches', id), { uid: user.uid, ch: cur.ch.id, start: cur.start, at: serverTimestamp() })
      .then(() => { localStorage.setItem('cbtv-watch:' + id, '1'); celebrate('Live regardé : +20 pts', false) })
      .catch(() => localStorage.setItem('cbtv-watch:' + id, '1')) // déjà compté pour ce live
  }
  const engage = () => { engaged.current = true; claimRef.current() }
  useEffect(() => { if (engaged.current) claimRef.current() }, [cur?.start])
  const prevSlot = useRef<HTMLElement | null>(null)
  useEffect(() => { engaged.current = false }, [cur?.ch.id, cur?.platform, cur?.yt])
  useEffect(() => {
    const inPlayer = () => { const f = box.current?.querySelector('iframe'); return !!f && document.activeElement === f }
    const onBlur = () => setTimeout(() => { if (inPlayer()) engage() }, 0)
    window.addEventListener('blur', onBlur)
    // filet : certains navigateurs (téléphone) ne déclenchent pas « blur » quand on touche le lecteur
    const poll = setInterval(() => { if (!engaged.current && document.visibilityState === 'visible' && !document.hasFocus() && inPlayer()) engage() }, 400)
    // le lecteur dit lui-même qu'il joue avec le son : on considère qu'on regarde
    const onMsg = (e: MessageEvent) => {
      if (!/^https:\/\/(www\.youtube\.com|player\.twitch\.tv)$/.test(e.origin)) return
      let d: unknown = e.data
      if (typeof d === 'string') { try { d = JSON.parse(d) } catch { return } }
      const t = JSON.stringify(d || {})
      const yt = /"playerState":1\b/.test(t) && !/"muted":true/.test(t)
      const tw = /"playback":"Playing"/i.test(t) && /"muted":false/.test(t)
      if (yt || tw) engage()
    }
    window.addEventListener('message', onMsg)
    return () => { window.removeEventListener('blur', onBlur); clearInterval(poll); window.removeEventListener('message', onMsg) }
  }, [])
  // YouTube n'envoie son état qu'une fois qu'on l'écoute
  const ytListen = (e: SyntheticEvent<HTMLIFrameElement>) => {
    if (cur?.platform !== 'youtube') return
    const w = e.currentTarget.contentWindow
    w?.postMessage(JSON.stringify({ event: 'listening', id: 'cbtv', channel: 'widget' }), 'https://www.youtube.com')
    w?.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'], id: 'cbtv', channel: 'widget' }), 'https://www.youtube.com')
  }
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

  const docked = Boolean(slot) && !float
  // suit l'emplacement de la page Live, image par image (le lecteur n'est jamais rechargé)
  useEffect(() => {
    const b = box.current
    if (!b) return
    if (!slot || float) { b.removeAttribute('style'); return }
    let raf = 0, last = ''
    const tick = () => {
      const r = slot.getBoundingClientRect()
      const k = `${r.left}|${r.top}|${r.width}|${r.height}`
      if (k !== last) { last = k; Object.assign(b.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }) }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [slot, cur, float])

  return (
    <PCtx.Provider value={{ cur, watch, stop, setSlot, docked, setFloat }}>
      {children}
      {cur ? (
        <div ref={box} className={'pbox ' + (docked ? 'docked' : 'mini') + (float ? ' over' : '')}>
          <iframe key={cur.platform + cur.ch.id + (cur.yt || '')} src={playerSrc(cur)} title={`Live ${cur.ch.label}`} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen onLoad={ytListen} />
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
