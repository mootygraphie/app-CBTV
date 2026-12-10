import { useEffect, useMemo, useState } from 'react'
import { collection, doc, limit, onSnapshot, orderBy, query, where, Timestamp } from 'firebase/firestore'
import { db, hasFirebase } from './firebase'
import { DEFAULT_SITE, type CasterId, type SiteConfig, type Source } from './config'
import * as D from './demo'
import { twitchStatus } from './twitchLive'

export const DEMO = !hasFirebase || new URLSearchParams(location.search).has('demo')

// tw : en live sur Twitch · yt : identifiant de la vidéo YouTube en direct · soop : en live sur SOOP
export type LiveInfo = { live: boolean; title?: string; game?: string; viewers?: number; thumb?: string; startedAt?: number; tw?: boolean; yt?: string; soop?: boolean }
export type LiveState = { updatedAt: number; channels: Record<string, LiveInfo> }
export type Video = { id: string; title: string; source: Source; published: number; thumb: string; views?: number; series?: string }
export type ScheduleItem = { id: string; title: string; when: number; casters: CasterId[]; channel: string; kind: 'cast' | 'potes' | 'event'; link: string }
export type Cagnotte = { active: boolean; title: string; text: string; goal: number; raised: number; donors: number; url: string; deadline: string }
export type Annonce = { active: boolean; text: string; link: string }
export type Poll = { id: string; question: string; options: string[]; open: boolean; createdAt: number }

const ms = (v: unknown): number => (v instanceof Timestamp ? v.toMillis() : typeof v === 'number' ? v : v ? Date.parse(String(v)) : 0)

function useDocData<T>(path: string, demo: T, fallback: T): T {
  const [v, setV] = useState<T>(DEMO ? demo : fallback)
  useEffect(() => {
    if (DEMO || !db) return
    return onSnapshot(doc(db, path), s => setV(s.exists() ? ({ ...fallback, ...(s.data() as T) }) : fallback), () => setV(fallback))
  }, [path])
  return v
}

export function useSite(): SiteConfig {
  const raw = useDocData<Partial<SiteConfig>>('config/site', {}, {})
  return useMemo(() => {
    const s: SiteConfig = { ...DEFAULT_SITE, ...raw, links: { ...DEFAULT_SITE.links, ...(raw.links || {}) }, potes: { ...DEFAULT_SITE.potes, ...(raw.potes || {}) } }
    // les champs vides en base ne remplacent pas les valeurs par défaut
    s.casters = DEFAULT_SITE.casters.map(c => ({ ...c, ...Object.fromEntries(Object.entries(raw.casters?.find(x => x.id === c.id) || {}).filter(([, v]) => v)) }))
    s.series = raw.series?.length ? raw.series : DEFAULT_SITE.series
    s.oauth = { ...DEFAULT_SITE.oauth, ...(raw.oauth || {}) }
    s.channels = DEFAULT_SITE.channels.map(c => ({ ...c, ...Object.fromEntries(Object.entries(raw.channels?.find(x => x.id === c.id) || {}).filter(([, v]) => v)) }))
    return s
  }, [raw])
}

// Secours partagé : un seul sondage DecAPI pour toute l'app, toutes les 90 s.
let fbLive: Record<string, LiveInfo> = {}, fbAt = 0, fbTimer: ReturnType<typeof setInterval> | undefined, fbLogins = ''
const fbSubs = new Set<() => void>()
async function pollFallback(logins: [string, string][]) {
  const res = await Promise.all(logins.map(async ([id, login]) => [id, await twitchStatus(login)] as const))
  const next = { ...fbLive }
  for (const [id, v] of res) if (v) next[id] = v
  fbLive = next; fbAt = Date.now(); fbSubs.forEach(f => f())
}
function startFallback(logins: [string, string][]) {
  const key = JSON.stringify(logins)
  if (fbTimer && key === fbLogins) return
  clearInterval(fbTimer); fbLogins = key
  pollFallback(logins); fbTimer = setInterval(() => pollFallback(logins), 60e3)
}

export function useLive(): LiveState {
  const v = useDocData<LiveState>('public/live', D.DEMO_LIVE, { updatedAt: 0, channels: {} })
  const site = useSite()
  const [, tick] = useState(0)
  // la synchro serveur met à jour chaque minute : au-delà de 3 min sans nouvelles, on vérifie nous-mêmes
  const stale = !DEMO && Date.now() - (v.updatedAt || 0) > 3 * 60e3
  const logins = site.channels.filter(c => c.twitch).map(c => [c.id, c.twitch] as [string, string])
  useEffect(() => {
    if (!stale) return
    const f = () => tick(n => n + 1)
    fbSubs.add(f); startFallback(logins)
    return () => { fbSubs.delete(f); if (!fbSubs.size) { clearInterval(fbTimer); fbTimer = undefined } }
  }, [stale, JSON.stringify(logins)])
  if (!stale || !fbAt) return v
  // le secours ne voit que Twitch : on garde un éventuel direct YouTube connu de la synchro
  const merged: Record<string, LiveInfo> = { ...v.channels }
  for (const [id, x] of Object.entries(fbLive)) merged[id] = x.live ? { ...x, tw: true, yt: v.channels[id]?.yt } : v.channels[id]?.yt ? v.channels[id] : x
  return { updatedAt: fbAt, channels: merged }
}
export const useCagnotte = () => useDocData<Cagnotte>('public/cagnotte', D.DEMO_CAGNOTTE, { ...D.DEMO_CAGNOTTE, active: false })
export const useAnnonce = () => useDocData<Annonce>('public/annonce', D.DEMO_ANNONCE, D.DEMO_ANNONCE)

export function useVideos(max = 60): { items: Video[]; ready: boolean } {
  const [s, setS] = useState({ items: DEMO ? D.DEMO_VIDEOS : [], ready: DEMO })
  useEffect(() => {
    if (DEMO || !db) return
    return onSnapshot(query(collection(db, 'videos'), orderBy('published', 'desc'), limit(max)),
      q => setS({ items: q.docs.map(d => ({ ...(d.data() as Video), id: d.id, published: ms(d.get('published')) })), ready: true }),
      () => setS({ items: [], ready: true }))
  }, [max])
  return s
}

export function useSchedule(): { items: ScheduleItem[]; ready: boolean } {
  const [s, setS] = useState({ items: DEMO ? D.DEMO_SCHEDULE : [], ready: DEMO })
  useEffect(() => {
    if (DEMO || !db) return
    const since = Timestamp.fromMillis(Date.now() - 6 * 3600e3)
    return onSnapshot(query(collection(db, 'schedule'), where('when', '>=', since), orderBy('when'), limit(50)),
      q => setS({ items: q.docs.map(d => ({ ...(d.data() as ScheduleItem), id: d.id, when: ms(d.get('when')) })), ready: true }),
      () => setS({ items: [], ready: true }))
  }, [])
  return s
}

export function usePolls(): Poll[] {
  const [v, setV] = useState<Poll[]>(DEMO ? D.DEMO_POLLS : [])
  useEffect(() => {
    if (DEMO || !db) return
    return onSnapshot(query(collection(db, 'polls'), orderBy('createdAt', 'desc'), limit(10)),
      q => setV(q.docs.map(d => ({ ...(d.data() as Poll), id: d.id, createdAt: ms(d.get('createdAt')) }))), () => setV([]))
  }, [])
  return v
}

/* ---------- utilitaires d'affichage ---------- */
const DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']
export function fmtWhen(t: number) {
  const d = new Date(t), now = new Date()
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const diff = Math.round((day - today) / 864e5)
  const hh = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const lbl = diff === 0 ? 'Ce soir' : diff === 1 ? 'Demain' : diff > 1 && diff < 7 ? DAYS[d.getDay()] : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
  return { day: diff === 0 && d.getHours() < 18 ? "Aujourd'hui" : lbl, time: hh }
}
export function ago(t: number) {
  const s = (Date.now() - t) / 1000
  if (s < 3600) return `il y a ${Math.max(1, Math.round(s / 60))} min`
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`
  if (s < 86400 * 7) return `il y a ${Math.round(s / 86400)} j`
  return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}
export const fmtN = (n: number) => n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace('.', ',') + ' k' : String(n)

export function icsFor(e: ScheduleItem) {
  const f = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CBTV//FR', 'BEGIN:VEVENT', `UID:${e.id}@cbtv`, `DTSTAMP:${f(Date.now())}`, `DTSTART:${f(e.when)}`, `DTEND:${f(e.when + 2 * 3600e3)}`, `SUMMARY:${e.title} · CBTV`, `URL:${location.origin}/live`, 'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:Live CBTV dans 15 min', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }))
  a.download = 'cbtv-live.ics'
  a.click()
}
