// Fil d'actu et notifications : qui suivre (CBTV, TKL, FunKa, Koka) et quoi (lives, vidéos, agenda, actus).
import { useEffect, useState } from 'react'
import { doc, setDoc } from 'firebase/firestore'
import { db } from './firebase'
import { DEMO } from './data'
import { useCol } from './game'
import { limit, orderBy } from 'firebase/firestore'
import { setPushTopics } from './push'

export const CREATORS = [
  { id: 'cbtv', name: 'CBTV', img: '/img/logo.jpg' },
  { id: 'tkl', name: 'TKL', img: '/img/tkl.jpg' },
  { id: 'funka', name: 'FunKa', img: '/img/funka.jpg' },
  { id: 'koka', name: 'Koka', img: '/img/koka.jpg' },
] as const
export const TYPES = [
  { id: 'live', name: 'Lives', desc: 'dès qu\'un live démarre' },
  { id: 'video', name: 'Vidéos', desc: 'nouvelle vidéo YouTube' },
  { id: 'agenda', name: 'Agenda', desc: 'nouveau rendez-vous + rappel 15 min avant' },
  { id: 'news', name: 'Actus', desc: 'annonces et posts' },
] as const
export type FeedItem = { id: string; type: 'live' | 'video' | 'agenda' | 'news' | 'prono'; creator: string; title: string; body?: string; url?: string; img?: string; embed?: string; link?: string; at: number }

const KEY = 'cbtv-follows', SEEN = 'cbtv-seen'
const ALL = CREATORS.flatMap(c => TYPES.map(t => `${t.id}_${c.id}`))
export function readFollows(): string[] { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return Array.isArray(v) ? v : ALL } catch { return ALL } }

export function useFollows(uid?: string): [string[], (t: string) => void, (ts: string[]) => void] {
  const [f, setF] = useState<string[]>(readFollows)
  useEffect(() => { const h = () => setF(readFollows()); addEventListener('cbtv-follows', h); return () => removeEventListener('cbtv-follows', h) }, [])
  const save = (n: string[]) => {
    localStorage.setItem(KEY, JSON.stringify(n)); setF(n); dispatchEvent(new Event('cbtv-follows'))
    setPushTopics(n).catch(() => {})
    if (uid && db && !DEMO) setDoc(doc(db, 'users', uid), { follows: n }, { merge: true }).catch(() => {})
  }
  return [f, (t: string) => save(f.includes(t) ? f.filter(x => x !== t) : [...f, t]), save]
}
export const follows = (f: string[], it: FeedItem) => it.type === 'prono' || f.includes(`${it.type}_${it.creator}`)

const DEMO_FEED: FeedItem[] = [
  { id: 'f1', type: 'live', creator: 'cbtv', title: 'La CBTV est en live', body: 'Finale RSL : Clem vs Serral, cast TKL & Koka', url: '/live/cbtv', img: '/img/v-rsl.jpg', at: Date.now() - 40 * 60e3 },
  { id: 'f2', type: 'agenda', creator: 'koka', title: 'Nouveau rendez-vous', body: 'Koka en ladder · tous les mercredis à 20h', url: '/programme', at: Date.now() - 3 * 3600e3 },
  { id: 'f3', type: 'video', creator: 'cbtv', title: 'Nouvelle vidéo', body: '3 TOURNOIS 3 CHAMPIONS DIFFÉRENTS', url: '/videos', img: '/img/v-chlem.jpg', at: Date.now() - 20 * 3600e3 },
  { id: 'f4', type: 'news', creator: 'tkl', title: 'TKL', body: 'Ce soir on refait la finale avec vous, préparez vos pronos !', at: Date.now() - 26 * 3600e3 },
]
export const useFeed = (n = 60) => useCol<FeedItem>('feed', [orderBy('at', 'desc'), limit(n)], DEMO_FEED)

export function useUnread(items: FeedItem[], f: string[]) {
  const [seen, setSeen] = useState(() => Number(localStorage.getItem(SEEN)) || 0)
  useEffect(() => { const h = () => setSeen(Number(localStorage.getItem(SEEN)) || 0); addEventListener('cbtv-seen', h); return () => removeEventListener('cbtv-seen', h) }, [])
  return items.filter(i => i.at > seen && follows(f, i)).length
}
export function markSeen() { localStorage.setItem(SEEN, String(Date.now())); dispatchEvent(new Event('cbtv-seen')) }

// Intégration d'un post X ou Instagram à partir de son lien
export function postEmbed(url = ''): { kind: 'x' | 'insta'; src: string } | null {
  const x = url.match(/(?:x|twitter)\.com\/\w+\/status\/(\d+)/)
  if (x) return { kind: 'x', src: `https://platform.twitter.com/embed/Tweet.html?id=${x[1]}&theme=dark&dnt=true&lang=fr` }
  const ig = url.match(/instagram\.com\/(?:[\w.]+\/)?(p|reel)\/([\w-]+)/)
  if (ig) return { kind: 'insta', src: `https://www.instagram.com/${ig[1]}/${ig[2]}/embed/captioned/` }
  return null
}
