import { useEffect, useMemo, useState } from 'react'
import { collection, doc, getDoc, limit, orderBy, query, where, Timestamp } from 'firebase/firestore'
import { onSnapshot } from './boot'
import { db, hasFirebase } from './firebase'
import { DEFAULT_SITE, type Caster, type CasterId, type SiteConfig, type Source } from './config'
import * as D from './demo'
import { twitchStatus } from './twitchLive'

export const DEMO = !hasFirebase || new URLSearchParams(location.search).has('demo')

// tw : en live sur Twitch · yt : identifiant de la vidéo YouTube en direct · soop : en live sur SOOP
export type LiveInfo = { live: boolean; title?: string; game?: string; viewers?: number; thumb?: string; startedAt?: number; tw?: boolean; yt?: string; soop?: boolean }
export type LiveState = { updatedAt: number; channels: Record<string, LiveInfo> }
// approx : date estimée depuis YouTube (« il y a 3 mois »), affichée au mois près
export type Video = { id: string; title: string; source: Source; published: number; thumb: string; views?: number; series?: string; lane?: 'lives' | 'lab'; approx?: boolean }
export const vDate = (v: Video) => !v.published ? '' : new Date(v.published).toLocaleDateString('fr-FR', v.approx ? { month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' })
// repeat 'weekly' : rendez-vous hebdomadaire (when = première date). source : saisi dans l'app, importé de Twitch ou de Discord.
export type ScheduleItem = { id: string; title: string; when: number; casters: CasterId[]; channel: string; kind: 'cast' | 'potes' | 'event' | 'show'; link: string; repeat?: 'weekly' | ''; duration?: number; until?: number; source?: 'app' | 'twitch' | 'discord'; desc?: string; occ?: number; img?: string; dates?: number[] }
export type Cagnotte = { active: boolean; title: string; text: string; goal: number; raised: number; donors: number; url: string; deadline: string; auto?: boolean; syncedAt?: number; pct?: number | null; supporters?: number | null; source?: string; creator?: string; img?: string; kind?: string; sold?: number; total?: number; left?: number; price?: number | null; paliers?: { at: number; label: string }[]; jauge?: string; since?: number }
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

// Profils remplis par les casters eux-mêmes (Mon espace caster) : ils priment sur les réglages
export type Profile = Partial<Pick<Caster, 'name' | 'photo' | 'role' | 'bio' | 'twitch' | 'youtube' | 'x' | 'instagram' | 'tiktok' | 'kofi' | 'discord' | 'soop'>>
let profCache: Record<string, Profile> = {}
const profSubs = new Set<() => void>()
let profUnsub: (() => void) | null = null
export function useProfiles(): Record<string, Profile> {
  const [, tick] = useState(0)
  useEffect(() => {
    const f = () => tick(n => n + 1)
    profSubs.add(f)
    if (!profUnsub && db && !DEMO) profUnsub = onSnapshot(collection(db, 'profiles'), q => { profCache = Object.fromEntries(q.docs.map(d => [d.id, d.data() as Profile])); profSubs.forEach(g => g()) }, () => {})
    return () => { profSubs.delete(f) }
  }, [])
  return profCache
}

export function useSite(): SiteConfig {
  const raw = useDocData<Partial<SiteConfig>>('config/site', {}, {})
  const prof = useProfiles()
  return useMemo(() => {
    const s: SiteConfig = { ...DEFAULT_SITE, ...raw, links: { ...DEFAULT_SITE.links, ...(raw.links || {}) }, potes: { ...DEFAULT_SITE.potes, ...(raw.potes || {}) } }
    // les champs vides en base ne remplacent pas les valeurs par défaut
    const filled = (o: object) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => v && typeof v === 'string' && k !== 'id'))
    // nouvel éditeur (linksV 2) : ce qui est en base fait foi, même vide ; avant : les champs vides gardent la valeur par défaut
    const v2 = raw.linksV === 2
    const strs = (o: object) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => typeof v === 'string' && k !== 'id'))
    const base = v2 ? strs : filled
    if (v2) s.links = { ...DEFAULT_SITE.links, ...strs(raw.links || {}) }
    s.casters = DEFAULT_SITE.casters.map(c => ({ ...c, ...base(raw.casters?.find(x => x.id === c.id) || {}), ...filled(prof[c.id] || {}) }))
    s.series = raw.series?.length ? raw.series : DEFAULT_SITE.series
    s.oauth = { ...DEFAULT_SITE.oauth, ...(raw.oauth || {}) }
    s.discord = { ...DEFAULT_SITE.discord, ...(raw.discord || {}) }
    s.aligulac = { ...DEFAULT_SITE.aligulac, ...(raw.aligulac || {}) }
    s.channels = DEFAULT_SITE.channels.map(c => ({ ...c, ...base(raw.channels?.find(x => x.id === c.id) || {}), ...(prof[c.id]?.soop ? { soop: prof[c.id].soop } : {}) }))
    return s
  }, [raw, prof])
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
  const v = useDocData<LiveState>('public/live', DEMO && (() => { try { return localStorage.getItem('cbtv-demo-nolive') } catch { return null } })() ? { updatedAt: 0, channels: {} } : D.DEMO_LIVE, { updatedAt: 0, channels: {} })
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
  // le secours ne voit que Twitch : on garde un éventuel direct YouTube ou SOOP connu de la synchro
  const merged: Record<string, LiveInfo> = { ...v.channels }
  for (const [id, x] of Object.entries(fbLive)) merged[id] = x.live ? { ...x, tw: true, yt: v.channels[id]?.yt, soop: v.channels[id]?.soop } : v.channels[id]?.yt || v.channels[id]?.soop ? v.channels[id] : x
  return { updatedAt: fbAt, channels: merged }
}
export const useCagnotte = () => useDocData<Cagnotte>('public/cagnotte', D.DEMO_CAGNOTTE, { ...D.DEMO_CAGNOTTE, active: false })
export type KofiPage = { id: string; url: string; kind?: 'goal' | 'commission'; img?: string; sold?: number; total?: number; left?: number; open?: boolean; price?: number | null; soldOut?: boolean; name?: string; creator: string; title?: string; text?: string; goal?: number; raised?: number; pct?: number; supporters?: number; active: boolean; syncedAt: number; since?: number }
export function useKofiPages(): KofiPage[] {
  const [l, setL] = useState<KofiPage[]>(DEMO ? (D.DEMO_KOFI as KofiPage[]) : [])
  useEffect(() => { if (DEMO || !db) return; return onSnapshot(collection(db, 'cagnottes'), q => setL(q.docs.map(d => ({ ...(d.data() as KofiPage), id: d.id }))), () => {}) }, [])
  return l
}
// toutes les cagnottes en cours : celle de l'app (réglée dans l'admin ou suivie sur Ko-fi) + les objectifs Ko-fi trouvés
export function useCagnottes(): Cagnotte[] {
  const main = useCagnotte()
  const pages = useKofiPages()
  const site = useSite()
  return useMemo(() => {
    const out: Cagnotte[] = main.active ? [{ ...main, since: main.since || pages.find(p => p.url && p.url === main.url)?.since || 0 }] : []
    for (const p of pages) {
      if (!p.active || (!p.goal && p.kind !== 'commission') || out.some(c => c.url && c.url === p.url)) continue
      out.push({ active: true, kind: p.kind, img: p.img, sold: p.sold, total: p.total, left: p.left, price: p.price, title: p.title || 'Objectif Ko‑fi', text: p.text || '', goal: p.goal || 0, raised: p.raised ?? 0, donors: 0, url: p.url, deadline: '', pct: p.pct ?? null, supporters: p.supporters ?? null, source: 'kofi', creator: p.creator, since: p.since || 0 })
    }
    // Ko-fi perso sans objectif en cours : une carte « tip » (pourboire) dans sa couleur
    for (const c of site.casters) {
      if (!c.kofi || out.some(x => x.creator === c.id && x.kind !== 'commission')) continue
      const pg = pages.find(p => p.creator === c.id && p.kind !== 'commission')
      out.push({ active: true, kind: 'tip', title: `Un tip pour ${c.name}`, text: pg?.text || '', goal: 0, raised: 0, donors: 0, url: c.kofi, deadline: '', supporters: pg?.supporters ?? null, source: 'kofi', creator: c.id })
    }
    return out
  }, [main, pages, site.casters])
}
// Annonces (plusieurs à la fois) : bandeau défilant en haut de l'app, chaque membre peut les fermer
// targets : où l'annonce est diffusée (cbtv = toute l'app, tkl/funka/koka = l'espace du caster) · by : qui l'a publiée
export type AnnonceItem = { id: string; text: string; link?: string; active: boolean; from?: number; until?: number; createdAt?: number; targets?: string[]; by?: string }
export function useAnnonces(): AnnonceItem[] {
  const [l, setL] = useState<AnnonceItem[]>(DEMO ? [{ id: 'd1', text: 'Ce soir 21h : finale RSL en direct sur la CBTV', active: true }, { id: 'd2', text: 'Outsiders S1 : plus que 23 places pour le top 4 à Paris', link: '/soutenir', active: true }, { id: 'd3', text: 'TKL : revue de la semaine ce soir 18h sur ma chaîne', active: true, targets: ['tkl'], by: 'tkl' }] : [])
  useEffect(() => {
    if (DEMO || !db) return
    return onSnapshot(collection(db, 'annonces'), q => setL(q.docs.map(d => { const x = d.data(); return { id: d.id, text: x.text || '', link: x.link || '', active: x.active !== false, from: ms(x.from) || undefined, until: ms(x.until) || undefined, createdAt: ms(x.createdAt), targets: Array.isArray(x.targets) && x.targets.length ? x.targets : ['cbtv'], by: x.by || 'admin' } })), () => {})
  }, [])
  // apparition / disparition programmées : on revérifie chaque minute
  const [tick, setTick] = useState(0)
  useEffect(() => { const t = setInterval(() => setTick(x => x + 1), 60e3); return () => clearInterval(t) }, [])
  return useMemo(() => {
    const now = Date.now()
    const out = l.filter(a => a.active && a.text && (!a.from || a.from <= now) && (!a.until || a.until > now)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    return out
  }, [l, tick])
}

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

// Déplie les rendez-vous hebdomadaires en dates concrètes sur une période
// pas de durée affichée (un BO7 peut durer 40 min ou 3 h) : on grise un rendez-vous 3 h après son début
export const isPast = (e: ScheduleItem) => e.when + 3 * 3600e3 < Date.now()

export function expand(items: ScheduleItem[], from: number, to: number): ScheduleItem[] {
  const out: ScheduleItem[] = []
  for (const e of items) {
    // plusieurs dates : une occurrence par date (le rendez-vous reste un seul bloc dans l'admin)
    if (e.dates?.length) { for (const t of e.dates) if (t >= from && t <= to) out.push({ ...e, when: t, occ: t }); continue }
    if (e.repeat !== 'weekly') { if (e.when >= from && e.when <= to) out.push(e); continue }
    const wk = 7 * 864e5
    let t = e.when
    if (t < from) t += Math.ceil((from - t) / wk) * wk
    for (; t <= to && (!e.until || t <= e.until); t += wk) out.push({ ...e, when: t, occ: t })
  }
  return out.sort((a, b) => a.when - b.when)
}

// back : nombre de jours passés à garder (l'agenda les affiche grisés)
export function useSchedule(days = 60, back = 0): { items: ScheduleItem[]; ready: boolean; raw: ScheduleItem[] } {
  const [one, setOne] = useState<ScheduleItem[]>(DEMO ? D.DEMO_SCHEDULE : [])
  const [rec, setRec] = useState<ScheduleItem[]>([])
  const [mul, setMul] = useState<ScheduleItem[]>([])
  const [ready, setReady] = useState(DEMO)
  useEffect(() => {
    if (DEMO || !db) return
    const map = (q: { docs: { id: string; data: () => unknown; get: (k: string) => unknown }[] }) => q.docs.map(d => ({ ...(d.data() as ScheduleItem), id: d.id, when: ms(d.get('when')), until: d.get('until') ? ms(d.get('until')) : undefined, dates: Array.isArray(d.get('dates')) ? (d.get('dates') as unknown[]).map(ms).sort((x, y) => x - y) : undefined }))
    const since = Timestamp.fromMillis(Date.now() - Math.max(6 * 3600e3, back * 864e5))
    const a = onSnapshot(query(collection(db, 'schedule'), where('when', '>=', since), orderBy('when'), limit(back ? 250 : 100)), q => { setOne(map(q).filter(e => e.repeat !== 'weekly' && !e.dates?.length)); setReady(true) }, () => setReady(true))
    const b = onSnapshot(query(collection(db, 'schedule'), where('repeat', '==', 'weekly'), limit(50)), q => setRec(map(q)), () => {})
    const c = onSnapshot(query(collection(db, 'schedule'), where('multi', '==', true), limit(60)), q => setMul(map(q).filter(e => e.dates?.length)), () => {})
    return () => { a(); b(); c() }
  }, [back])
  const raw = useMemo(() => [...one, ...rec, ...mul], [one, rec, mul])
  const items = useMemo(() => expand(raw, Date.now() - Math.max(3 * 3600e3, back * 864e5), Date.now() + days * 864e5), [raw, days, back])
  return { items, ready, raw }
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

const icsDate = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
export function icsFor(e: ScheduleItem) {
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CBTV//FR', 'BEGIN:VEVENT', `UID:${e.id}${e.occ ? '-' + e.occ : ''}@cbtv`, `DTSTAMP:${icsDate(Date.now())}`, `DTSTART:${icsDate(e.when)}`, `SUMMARY:${e.title} · CBTV`, `URL:${e.link || location.origin + '/live/' + e.channel}`, 'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:Live CBTV dans 15 min', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }))
  a.download = 'cbtv-live.ics'
  a.click()
}
export function googleCal(e: ScheduleItem) {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: `${e.title} · CBTV`, dates: `${icsDate(e.when)}/${icsDate(e.when)}`, details: `${e.desc ? e.desc + '\n' : ''}${location.origin}/live/${e.channel}${e.link ? '\n' + e.link : ''}`, ...(e.repeat === 'weekly' && !e.occ ? { recur: 'RRULE:FREQ=WEEKLY' } : {}) })
  return `https://calendar.google.com/calendar/render?${q}`
}

// Playlists YouTube de la CBTV, importées par la synchro : les catégories de l'onglet Vidéos
export type Playlist = { id: string; title: string; order: number; count: number; videos: { id: string; title: string; at?: number; views?: number }[]; hidden?: boolean; chan?: string }
export function usePlaylists(): Playlist[] {
  const [l, setL] = useState<Playlist[]>([])
  useEffect(() => {
    if (DEMO || !db) return
    return onSnapshot(collection(db, 'playlists'), q => setL(q.docs.map(d => d.data() as Playlist).sort((a, b) => a.order - b.order)), () => {})
  }, [])
  return l
}

// Bios Twitch des chaînes (lues par la synchro) : présentation sur les pages de chaîne
export function useTwitchBios(): Record<string, string> {
  const d = useDocData<{ bios?: Record<string, string> }>('public/twitch', {}, {})
  return d.bios || {}
}

// Image d'un événement : une adresse web, ou « media:<id> » pour une image envoyée depuis l'admin (stockée dans media/{id})
const mediaCache = new Map<string, string>()
export function useImg(img?: string): string {
  const id = img?.startsWith('media:') ? img.slice(6) : ''
  const [v, setV] = useState(() => (id ? mediaCache.get(id) || '' : img || ''))
  useEffect(() => {
    if (!id) { setV(img || ''); return }
    if (mediaCache.has(id)) { setV(mediaCache.get(id)!); return }
    if (DEMO || !db) return
    let on = true
    getDoc(doc(db, 'media', id)).then(s => { const d = String(s.get('data') || ''); mediaCache.set(id, d); if (on) setV(d) }).catch(() => {})
    return () => { on = false }
  }, [img])
  return v
}
