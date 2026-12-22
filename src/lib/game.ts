// Jeu, points et contenus communautaires : types, lecture Firestore, règles de calcul partagées.
import { useEffect, useState } from 'react'
import { collection, doc, limit, orderBy, query, where, Timestamp, type QueryConstraint } from 'firebase/firestore'
import { onSnapshot } from './boot'
import { db } from './firebase'
import { DEMO } from './data'
import * as D from './demoGame'
import { useAuth } from './auth'

export type Prono = { id: string; title: string; options: string[]; status: 'open' | 'closed' | 'resolved'; winner?: number; mult?: number; closesAt?: number; channel?: string; createdAt: number; bo?: number; aligulac?: { a: number; b: number; bo: number }; suggest?: { winner: number; score: string } }
export type Bingo = { id: string; title: string; cases: string[]; validated: number[]; status: 'open' | 'closed'; createdAt: number }
export type TierList = { id: string; title: string; players: string[]; ref: Record<string, string>; open: boolean; createdAt: number }
export type Clip = { id: string; title: string; url: string; by: string; uid?: string; status: 'pending' | 'ok' | 'archived'; winner?: boolean; createdAt: number }
export type Result = { id: string; when: number; event: string; round: string; p1: string; r1: string; p2: string; r2: string; s1: number; s2: number; vod: string }
export type Supporter = { id: string; name: string; kind: 'don' | 'sub' | 'cagnotte' | 'autre'; amount: string; msg: string; at: number }
export type Stats = { pronoN: number; pronoOk: number; days: number; bingoLines: number; polls: number; tiers: number; clips: number; clipWins: number; quizN: number; quizOk: number; quizStreak: number; quizBest: number; quizDay: number; lives: number; subs: number; achXp: number }
export type Points = { uid: string; name: string; photo: string; total: number; months: Record<string, number>; stats: Partial<Stats>; badges: string[]; act?: Record<string, Partial<Record<string, number>>> }
export type Board = { all: Points[]; month: Points[]; ym: string; updatedAt: number }

export const TIERS = ['S', 'A', 'B', 'C', 'D'] as const
export const RACES: Record<string, string> = { T: 'Terran', Z: 'Zerg', P: 'Protoss', R: 'Aléatoire' }
export const ym = (t = Date.now()) => new Date(t).toISOString().slice(0, 7)
export const POINTS = { pronoPlay: 10, pronoWin: 100, poll: 5, bingoLine: 50, tier: 20, clipVote: 5, clipWin: 50, day: 10, watch: 20, sub: 30 }

const ms = (v: unknown): number => (v instanceof Timestamp ? v.toMillis() : typeof v === 'number' ? v : 0)
const norm = <T,>(id: string, d: Record<string, unknown>): T => {
  const o: Record<string, unknown> = { ...d, id }
  for (const k of ['createdAt', 'closesAt', 'when', 'at']) if (k in o) o[k] = ms(o[k])
  return o as T
}

/* ---------- lecture générique ---------- */
export function useCol<T>(path: string, cons: QueryConstraint[], demo: T[], deps: unknown[] = []): { items: T[]; ready: boolean } {
  const [s, setS] = useState<{ items: T[]; ready: boolean }>({ items: DEMO ? demo : [], ready: DEMO })
  useEffect(() => {
    if (DEMO || !db) return
    return onSnapshot(query(collection(db, path), ...cons), q => setS({ items: q.docs.map(d => norm<T>(d.id, d.data())), ready: true }), () => setS({ items: [], ready: true }))
  }, [path, ...deps])
  return s
}
export function useDoc<T>(path: string | null, demo: T | null): T | null {
  const [v, setV] = useState<T | null>(DEMO ? demo : null)
  useEffect(() => {
    if (DEMO || !db || !path) { if (!DEMO) setV(null); return }
    return onSnapshot(doc(db, path), s => setV(s.exists() ? norm<T>(s.id, s.data()) : null), () => setV(null))
  }, [path])
  return v
}
// votes d'une sous-collection : { uid: données }
export function useVotes<T>(path: string | null, demo: Record<string, T> = {}): Record<string, T> {
  const [v, setV] = useState<Record<string, T>>(DEMO ? demo : {})
  useEffect(() => {
    if (DEMO || !db || !path) { if (!DEMO) setV({}); return }
    return onSnapshot(collection(db, path), q => { const o: Record<string, T> = {}; q.forEach(d => { o[d.id] = d.data() as T }); setV(o) }, () => {})
  }, [path])
  return v
}

export const usePronos = () => useCol<Prono>('pronos', [orderBy('createdAt', 'desc'), limit(20)], D.PRONOS)
export const useBingos = () => useCol<Bingo>('bingo', [orderBy('createdAt', 'desc'), limit(5)], D.BINGOS)
export const useTierLists = () => useCol<TierList>('tierlists', [orderBy('createdAt', 'desc'), limit(5)], D.TIERLISTS)
export const useClips = () => useCol<Clip>('clips', [where('status', 'in', ['ok', 'archived']), orderBy('createdAt', 'desc'), limit(30)], D.CLIPS)
export const useResults = () => useCol<Result>('results', [orderBy('when', 'desc'), limit(200)], D.RESULTS)
export const useSupporters = () => useCol<Supporter>('supporters', [orderBy('at', 'desc'), limit(40)], D.SUPPORTERS)
export const useBoard = () => useDoc<Board>('public/leaderboard', D.BOARD)
export const useMyPoints = (uid?: string) => useDoc<Points>(uid ? `points/${uid}` : null, D.BOARD.all[3])

/* ---------- bingo : grille propre à chaque membre, identique sur tous ses appareils ---------- */
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
function rng(a: number) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
export function bingoGrid(uid: string, sid: string, n: number): number[] {
  const r = rng(hash(uid + ':' + sid)), a = Array.from({ length: n }, (_, i) => i)
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a.slice(0, 16)
}
export const LINES = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11], [12, 13, 14, 15], [0, 4, 8, 12], [1, 5, 9, 13], [2, 6, 10, 14], [3, 7, 11, 15], [0, 5, 10, 15], [3, 6, 9, 12]]
// une ligne compte dès que toutes ses cases sont validées par l'équipe (rien à cocher côté membre)
export function bingoLines(grid: number[], validated: number[]) {
  return LINES.filter(l => l.every(c => validated.includes(grid[c]))).length
}
export function bingoLineCells(grid: number[], validated: number[]) {
  const s = new Set<number>()
  LINES.filter(l => l.every(c => validated.includes(grid[c]))).forEach(l => l.forEach(c => s.add(c)))
  return s
}
export type BingoEvent = { id: string; uid: string; name: string; photo?: string; lines: number; pts: number; at: number }

/* ---------- niveaux et badges ---------- */
const LEVELS: [number, string][] = [[0, 'Recrue'], [100, 'Spectateur'], [300, 'Habitué'], [600, 'Supporter'], [1000, 'Pronostiqueur'], [1600, 'Vétéran'], [2500, 'Pilier de la CBTV'], [4000, 'Légende']]
export function level(pts: number) {
  let i = 0
  while (i + 1 < LEVELS.length && pts >= LEVELS[i + 1][0]) i++
  const cur = LEVELS[i][0], next = LEVELS[i + 1]?.[0]
  return { n: i + 1, title: LEVELS[i][1], next: next ? LEVELS[i + 1][1] : null, pct: next ? Math.round(((pts - cur) / (next - cur)) * 100) : 100, toNext: next ? next - pts : 0 }
}
export const BADGES: Record<string, { label: string; desc: string }> = {
  oracle: { label: 'Oracle', desc: '10 pronos gagnés' },
  fidele: { label: 'Fidèle', desc: '20 jours de présence' },
  bingo: { label: 'Roi du bingo', desc: '5 lignes de bingo' },
  critique: { label: 'Critique', desc: '3 tier lists remplies' },
  denicheur: { label: 'Dénicheur', desc: 'Clip de la semaine' },
  soutien: { label: 'Soutien', desc: 'A soutenu la CBTV' },
  sub: { label: 'Sub', desc: 'Abonné Twitch' },
  modo: { label: 'Modo', desc: "Modère la commu" },
  og: { label: 'OG', desc: 'Là depuis le début' },
  quiz7: { label: 'Série de 7', desc: '7 jours de quiz d\'affilée' },
  quiz30: { label: 'Encyclopédie', desc: '30 jours de quiz d\'affilée' },
}
export function earnedBadges(p: Points | null): string[] {
  if (!p) return []
  const s = p.stats || {}, b = new Set(p.badges || [])
  if ((s.pronoOk || 0) >= 10) b.add('oracle')
  if ((s.days || 0) >= 20) b.add('fidele')
  if ((s.bingoLines || 0) >= 5) b.add('bingo')
  if ((s.tiers || 0) >= 3) b.add('critique')
  if ((s.clipWins || 0) >= 1) b.add('denicheur')
  if ((s.quizBest || 0) >= 7) b.add('quiz7')
  if ((s.quizBest || 0) >= 30) b.add('quiz30')
  return [...b].filter(k => k in BADGES)
}

/* ---------- clips : lecteur intégré selon la plateforme ---------- */
export function clipEmbed(url: string): string | null {
  const host = location.hostname
  const tw = url.match(/clips\.twitch\.tv\/([\w-]+)/) || url.match(/twitch\.tv\/\w+\/clip\/([\w-]+)/)
  if (tw) return `https://clips.twitch.tv/embed?clip=${tw[1]}&parent=${host}&autoplay=false`
  const yt = url.match(/(?:youtu\.be\/|v=|shorts\/|clip\/)([\w-]{11})/)
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`
  return null
}

/* ---------- mode sans spoil ---------- */
// réglage propre à chaque compte (et au visiteur non connecté)
export function useNoSpoil(): [boolean, (v: boolean) => void] {
  const { user } = useAuth()
  const key = `cbtv-nospoil:${user?.uid || 'invite'}`
  const [v, setV] = useState(() => localStorage.getItem(key) !== '0')
  useEffect(() => { const f = () => setV(localStorage.getItem(key) !== '0'); f(); addEventListener('cbtv-spoil', f); return () => removeEventListener('cbtv-spoil', f) }, [key])
  return [v, (x: boolean) => { localStorage.setItem(key, x ? '1' : '0'); setV(x); dispatchEvent(new Event('cbtv-spoil')) }]
}

// scores déjà dévoilés, match par match : retenus d'une visite à l'autre
export function useRevealed(): [(id: string) => boolean, (ids: string[], on: boolean) => void] {
  const { user } = useAuth()
  const key = `cbtv-revealed:${user?.uid || 'invite'}`
  const rd = () => { try { return new Set<string>(JSON.parse(localStorage.getItem(key) || '[]')) } catch { return new Set<string>() } }
  const [s, setS] = useState(rd)
  useEffect(() => { const f = () => setS(rd()); f(); addEventListener('cbtv-spoil', f); return () => removeEventListener('cbtv-spoil', f) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return [id => s.has(id), (ids, on) => {
    const n = rd(); ids.forEach(i => on ? n.add(i) : n.delete(i))
    localStorage.setItem(key, JSON.stringify([...n].slice(-600))); setS(n); dispatchEvent(new Event('cbtv-spoil'))
  }]
}
