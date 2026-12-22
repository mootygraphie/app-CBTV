// Jeux du quotidien : quiz SC2 du jour, hype-mètre du live, album de cartes, carte « J'y serai ».
// Les règles de calcul (question du jour, rareté, clé de session) sont recopiées à l'identique dans scripts/sync.mjs.
import BANK from '../data/quiz.json'
import PAN from '../data/pantheon.json'
import COP from '../data/copains.json'
import SC2 from '../data/sc2.json'
import ACHJ from '../data/achievements.json'
import type { LiveInfo } from './data'

/* ---------- quiz ---------- */
export type QuizQ = { q: string; a: string[]; ok: number; why: string }
export const QUIZ = BANK as QuizQ[]
// jour UTC, comme les présences (la question change vers 1 h du matin, heure de Paris)
export const qDay = (t = Date.now()) => Math.floor(t / 864e5)
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
function rng(a: number) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
// ordre mélangé une fois pour toutes, puis une question par jour : tout le monde a la même
export function quizOf(day: number): QuizQ {
  const n = QUIZ.length, cycle = Math.floor(day / n), r = rng(hash('cbtv-quiz:' + cycle))
  const order = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  return QUIZ[order[day % n]]
}
export const QUIZ_PTS = 15

/* ---------- hype-mètre ---------- */
export const EMO = [['fire', '🔥'], ['clap', '👏'], ['lol', '😂'], ['omg', '😱'], ['love', '❤️']] as const
export type EmoKey = (typeof EMO)[number][0]
// une session par live : chaîne + minute de début (à défaut, le jour)
export const hypeKey = (ch: string, info?: LiveInfo) => `${ch}_${info?.startedAt ? Math.floor(info.startedAt / 6e4) : 'd' + qDay()}`

/* ---------- album ---------- */
export type Rarity = 'myth' | 'leg' | 'epic' | 'rare' | 'unc' | 'com'
export const RAR: Record<Rarity, { label: string; color: string; val: number }> = {
  myth: { label: 'Mythique', color: '#ff4fd8', val: 400 },
  leg: { label: 'Légendaire', color: '#ffb020', val: 150 },
  epic: { label: 'Épique', color: '#a46bff', val: 60 },
  rare: { label: 'Rare', color: '#3d8bff', val: 25 },
  unc: { label: 'Peu commune', color: '#3ccf91', val: 10 },
  com: { label: 'Commune', color: '#9aa3b2', val: 5 },
}
export const RAR_ORDER: Rarity[] = ['myth', 'leg', 'epic', 'rare', 'unc', 'com']
export const DROP: Record<Rarity, number> = { myth: 0.01, leg: 0.05, epic: 0.14, rare: 0.3, unc: 0.5, com: 0 } // top 100 seulement : plus de communes
export const pTier = (r: number): Rarity => (r <= 10 ? 'leg' : r <= 25 ? 'epic' : r <= 50 ? 'rare' : 'unc')
export const tTier = (r: number): Rarity => (r <= 2 ? 'leg' : r <= 5 ? 'epic' : r <= 10 ? 'rare' : 'unc')
// public/album, écrit par la synchro depuis le classement Aligulac (rank 0 = n'est plus classé : gardé pour ceux qui l'ont)
export type AlbumData = { at: number; period?: number; players: [number, string, string, string, number, number, number][]; teams: [number, string, number, number, string][] }
export type Card = { tier0?: Rarity; date?: string; place?: string; focus?: string; no?: number; id: string; kind: 'p' | 't' | 'm'; name: string; tier: Rarity; race?: string; cc?: string; team?: string; rank?: number; rating?: number; img?: string; sub?: string; out?: boolean; set?: string; by?: string; src?: string; logo?: string; cr?: number; cat?: string; catN?: string }
// cartes de base de la CBTV ; les cartes spéciales (copains, Loulou…) se gèrent dans l'admin (config/album)
export const MYTHS: Card[] = [
  { id: 'm-cbtv', kind: 'm', name: 'La CBTV', tier: 'myth', img: '/img/logo.jpg', sub: 'ComeBack TV', set: 'CBTV' },
  { id: 'm-tkl', kind: 'm', name: 'TKL', tier: 'myth', img: '/img/tkl.jpg', sub: 'Caster · fondateur', set: 'CBTV' },
  { id: 'm-funka', kind: 'm', name: 'FunKa', tier: 'myth', img: '/img/funka.jpg', sub: 'Caster · streamer', set: 'CBTV' },
  { id: 'm-koka', kind: 'm', name: 'Koka', tier: 'myth', img: '/img/koka.jpg', sub: 'Caster', set: 'CBTV' },
]
export type Extra = { id: string; name: string; sub?: string; set?: string; img?: string; tier: Rarity; race?: string; cc?: string; q?: string; tw?: string; noimg?: boolean; off?: boolean; date?: string; place?: string }
export const DEFAULT_EXTRA: Extra[] = [] // Yogo est passé au Panthéon
export const extraCards = (x?: Extra[] | null): Card[] => (x || DEFAULT_EXTRA).filter(e => !e.off).map(e => ({ ...e, set: e.set || 'Spéciales', kind: 'm' as const }))
// Panthéon : légendes de SC2 (anciens joueurs, casters, Yogo) ; légendaires, sauf les 5 plus titrés en mythique. Liste par défaut dans src/data/pantheon.json
export const DEFAULT_PANTHEON: Extra[] = (PAN as Extra[]).map(e => ({ ...e, set: 'Panthéon', tier: (e.tier || 'leg') as Rarity }))
export const COPAINS: Card[] = (COP as Extra[]).map(e => ({ ...e, tier: e.tier as Rarity, set: 'Copains', kind: 'm' as const }))
export const COP_IDS = new Set(COPAINS.map(c => c.id))
export const pantheonCards = (x?: Extra[] | null): Card[] => (x || DEFAULT_PANTHEON).filter(e => !COP_IDS.has(e.id)).map(e => ({ ...e, set: 'Panthéon', kind: 'm' as const }))
// StarCraft II : les 3 races et les personnages clés (src/data/sc2.json)
export const DEFAULT_SC2: Extra[] = (SC2 as Extra[]).map(e => ({ ...e, set: 'StarCraft II' }))
export const sc2Cards = (x?: Extra[] | null): Card[] => (x || DEFAULT_SC2).map(e => ({ ...e, set: 'StarCraft II', kind: 'm' as const }))
// catégories de l'album
export const CATS: [string, string][] = [['all', 'Tout'], ['cbtv', 'Équipe CBTV'], ['cop', 'Les copains'], ['h', 'Panthéon'], ['sc2', 'StarCraft II'], ['ev', 'Events'], ['T', 'Terran'], ['Z', 'Zerg'], ['P', 'Protoss'], ['t', 'Équipes'], ['x', 'Spéciales']]
// catégories de l'album ; leur ordre se règle dans l'admin (config/album.catOrder)
export const CAT_DEF: [string, string][] = [['cbtv', 'Équipe CBTV'], ['cop', 'Les copains'], ['h', 'Panthéon'], ['sc2', 'StarCraft II'], ['ev', 'Events'], ['T', 'Terran'], ['Z', 'Zerg'], ['P', 'Protoss'], ['R', 'Aléatoire'], ['t', 'Équipes'], ['x', 'Spéciales']]
export const CAT_LABEL: Record<string, string> = Object.fromEntries(CAT_DEF)
export const catOf = (c: Card) => c.set === 'CBTV' ? 'cbtv' : c.set === 'Copains' ? 'cop' : c.set === 'Panthéon' ? 'h' : c.set === 'StarCraft II' ? 'sc2' : c.set === 'Events' ? 'ev' : c.kind === 'p' ? (['T', 'Z', 'P'].includes(c.race || '') ? c.race! : 'R') : c.kind === 't' ? 't' : 'x'
export const catOrder = (o?: string[] | null) => { const ok = (o || []).filter(k => k in CAT_LABEL); return [...ok, ...CAT_DEF.map(d => d[0]).filter(k => !ok.includes(k))] }
// réglages des catégories (admin) : ordre, noms, catégories créées, catégories supprimées (cartes déplacées vers une autre), carte → catégorie
export type CatCfg = { catOrder?: string[]; catNames?: Record<string, string>; catNew?: string[]; catMerge?: Record<string, string>; cardCat?: Record<string, string> }
export function catSys(cfg?: CatCfg | null) {
  const merge = cfg?.catMerge || {}, names = cfg?.catNames || {}
  const all = [...CAT_DEF.map(d => d[0]), ...(cfg?.catNew || [])]
  const live = all.filter(k => !(k in merge))
  const order = [...(cfg?.catOrder || []).filter(k => live.includes(k)), ...live.filter(k => !(cfg?.catOrder || []).includes(k))]
  const label = (k: string) => names[k] || CAT_LABEL[k] || k
  const resolve = (k: string) => { for (let i = 0; i < 8 && k in merge; i++) k = merge[k]; return live.includes(k) ? k : order[order.length - 1] || 'x' }
  const of = (c: Card) => resolve(cfg?.cardCat?.[c.id] && all.includes(cfg.cardCat[c.id]) ? cfg.cardCat[c.id] : catOf(c))
  return { order, label, of, removed: all.filter(k => k in merge) }
}
export const inCat = (c: Card, k: string) => k === 'all' || (k === 'cbtv' ? c.set === 'CBTV' : k === 'cop' ? c.set === 'Copains' : k === 'h' ? c.set === 'Panthéon' : k === 'sc2' ? c.set === 'StarCraft II' : k === 'ev' ? c.set === 'Events' : k === 't' ? c.kind === 't' : k === 'x' ? c.set === 'Spéciales' : c.kind === 'p' && c.race === k)
// public/albumMedia (synchro : Wikidata, Wikimedia Commons, Twitch vérifié) ; overrides : réglés dans l'admin ('' = pas d'image)
export type Media = { img: string; by?: string; src?: string }
export type AlbumMedia = { p?: Record<string, Media>; t?: Record<string, Media>; h?: Record<string, Media> }
export function cardsOf(d: AlbumData | null, extra?: Extra[] | null, media?: AlbumMedia | null, over?: Record<string, string>, pan?: Extra[] | null, sc2?: Extra[] | null): Card[] {
  const pick = (c: Card): Card => {
    const o = over?.[c.id]
    if (o !== undefined) return o ? { ...c, img: o, by: undefined } : { ...c, img: undefined }
    const m = c.kind === 'p' ? media?.p?.[c.id] : c.kind === 't' ? media?.t?.[c.id] : c.img ? undefined : media?.h?.[c.id]
    return m ? { ...c, img: m.img, by: m.by, src: m.src } : c
  }
  const special = [...MYTHS, ...COPAINS.filter(c => !(extra || []).some(e => e.id === c.id)), ...pantheonCards(pan), ...sc2Cards(sc2), ...extraCards(extra)]
  if (!d) return special.map(pick)
  const tn = new Map(d.teams.map(t => [t[0], t[1]]))
  const teams: Card[] = d.teams.map(([id, name, rank, n, best]) => ({ id: 't' + id, kind: 't', name, tier: rank ? tTier(rank) : 'unc', rank, sub: `${n} joueur${n > 1 ? 's' : ''} classé${n > 1 ? 's' : ''}${best ? ' · ' + best : ''}`, out: !rank }))
  const players: Card[] = d.players.map(([id, tag, race, cc, team, rank, rating]) => ({ id: 'p' + id, kind: 'p', name: tag, race, cc, team: tn.get(team) || '', rank, rating, tier: rank ? pTier(rank) : 'com', out: !rank }))
  const all = [...special, ...teams, ...players].map(pick)
  // logo de l'équipe en médaillon sur la carte du joueur
  const logo = new Map(all.filter(c => c.kind === 't' && c.img).map(c => [c.name, c.img!]))
  return all.map(c => (c.kind === 'p' && c.team && logo.has(c.team) ? { ...c, logo: logo.get(c.team) } : c))
}
// hauts faits (mêmes paliers que la synchro) et expérience
export type Ach = { id: string; label: string; desc: string; unit?: string; grp?: string; stat?: string; tiers: number[]; pts: number[]; boosters: number[] }
export const ACH = ACHJ as Ach[]
export const XP: Record<Rarity, number> = { myth: 40, leg: 15, epic: 8, rare: 4, unc: 2, com: 1 }
export const XP_BOOSTER = 5
export const PACKS = { n: 2, size: 5 } // un booster à minuit, un à midi (heure de Paris)
// créneau = demi-journée de Paris (même calcul dans scripts/sync.mjs)
export const parisOff = (t: number) => { const p = new Date(t).toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }); return Date.parse(p.replace(' ', 'T') + 'Z') - Math.floor(t / 1000) * 1000 }
export const parisSlot = (t = Date.now()) => Math.floor((t + parisOff(t)) / 432e5)
export type MyAlbum = { c?: Record<string, number>; sq?: string[]; op?: number; n?: number; pending?: number; packs?: number[]; t?: Record<string, number>; nb?: number; ntr?: number; ngf?: number; ach?: Record<string, number>; achLast?: { id: string; t: number; at: number }[]; last?: AlbumLog[]; name?: string; hidden?: boolean }
// how : tirage (vide), trade (échange), gift (don d'un membre), admin (offerte par l'équipe)
export type AlbumLog = { id: string; at: number; dup?: boolean; from?: string; how?: 'trade' | 'gift' | 'admin' | 'event'; msg?: string }
export type Trade = { id: string; from: string; to: string; fromName: string; toName: string; give: string[]; want: string[]; status: 'open' | 'gift' | 'accepted' | 'declined' | 'cancelled' | 'done' | 'failed'; at: number; msg?: string; reason?: string }
export const flag = (cc?: string) => (cc && /^[a-z]{2}$/i.test(cc) ? String.fromCodePoint(...[...cc.toUpperCase()].map(c => 0x1f1a5 + c.charCodeAt(0))) : '')
