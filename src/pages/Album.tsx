import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { addDoc, collection, doc, increment, serverTimestamp, updateDoc } from 'firebase/firestore'
import { db, PROTO } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { DEMO, useImg } from '../lib/data'
import { AlbumTrade, useTradeBadge } from './AlbumTrade'
import { useDoc, useMyPoints } from '../lib/game'
import { cardsOf, flag, CATS, CAT_DEF, CAT_LABEL, catOf, catSys, type CatCfg, inCat, ACH, XP, XP_BOOSTER, RAR, RAR_ORDER, DROP, PACKS, parisOff, type AlbumData, type Card, type Rarity, type MyAlbum, type Extra, type AlbumLog, type AlbumMedia } from '../lib/fun'
import { DEMO_ALBUM, DEMO_MYALBUM } from '../lib/demoGame'
import { Empty, Pick, Section } from '../components/UI'
import { MembersOnly } from '../components/Members'
import { IClose, IEdit, IGrid, IQr } from '../components/Icons'
import { DediSvg, SignPad, saveDedi, useDedis, useDediShow, type Dedi } from '../components/Dedicace'
import { useUx } from '../lib/ux'
// fiche de modification (admins) : chargée seulement quand on l'ouvre
const CardEdit = lazy(() => import('./AdminAlbum').then(m => ({ default: m.CardEdit })))
import { celebrate } from '../lib/celebrate'

const RACE: Record<string, string> = { T: 'Terran', Z: 'Zerg', P: 'Protoss', R: 'Aléatoire' }
export function CardView({ c, n = 0, onClick, big, dedi }: { c: Card; n?: number; onClick?: () => void; big?: boolean; dedi?: Dedi }) {
  const own = n > 0
  return (
    <button className={`acard r-${c.tier} k-${c.kind}${own ? '' : ' miss'}${big ? ' big' : ''}`} style={{ ['--rc' as string]: RAR[c.tier].color }} onClick={onClick} aria-label={`${c.name}, ${RAR[c.tier].label}${own ? '' : ', pas encore obtenue'}`}>
      <span className="acart">
        {c.img ? <CardImg c={c} />
          : c.kind === 'p' || (c.kind === 'm' && c.race) ? <NoPic race={c.race} />
          : <span className="ateam">{c.name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase() || '?'}</span>}
        {(c.kind === 'p' || c.race) && c.img ? <span className={'archip ra-' + (c.race || 'R')}>{c.race || 'R'}</span> : null}
        {c.logo ? <TeamLogo src={c.logo} /> : null}
      </span>
      <b>{c.name}</b>
      <small>{c.kind === 'p' ? <>{flag(c.cc)} {c.team || RACE[c.race || 'R']}</> : <>{c.cc ? flag(c.cc) + ' ' : ''}{c.sub}</>}</small>
      {c.rank ? <em className="arank">#{c.rank}</em> : c.out ? <em className="arank">Hors top 100</em> : null}
      <i className="atier">{c.no ? <span className="ano">{String(c.no).padStart(3, '0')}</span> : null}{RAR[c.tier].label}</i>
      {n > 1 ? <span className="acn">×{n}</span> : null}
      {dedi && own ? <DediSvg v={dedi} /> : null}
      {own && (c.tier === 'leg' || c.tier === 'myth') ? <span className="aglow" aria-hidden="true">{[0, 1, 2, 3, 4].map(i => <i key={i} />)}</span> : null}
    </button>
  )
}

// sortie d'une carte légendaire ou mythique : dos de carte qui tremble et se charge, éclair, rayons, étincelles, puis la carte se retourne
function RevealFx({ c, n, dedi, onClick }: { c: Card; n: number; dedi?: Dedi; onClick: () => void }) {
  const sp = c.tier === 'myth' ? 14 : 9
  return (
    <span className="rvst">
      <i className="rvrays" aria-hidden="true" />
      <i className="rvring" aria-hidden="true" />
      <span className="rvsps" aria-hidden="true">{Array.from({ length: sp }, (_, k) => <i key={k} style={{ ['--a' as string]: (360 / sp) * k + (k % 2) * 11 + 'deg', ['--r' as string]: 70 + (k % 3) * 22 + 'px' }} />)}</span>
      <span className="rvback" aria-hidden="true"><img src="/img/logo.jpg" alt="" /></span>
      <span className="rvcard"><CardView c={c} n={n} dedi={dedi} onClick={onClick} /></span>
      <b className="rvlbl" aria-hidden="true">{c.tier === 'myth' ? 'Mythique !' : 'Légendaire !'}</b>
    </span>
  )
}

// joueur sans portrait : emblème StarCraft II façon hologramme, dans la couleur de sa race (écran légèrement glitché, sans animation)
function NoPic({ race }: { race?: string }) {
  const r = race || 'R'
  return (
    <span className={'anopic ra-' + r} aria-hidden="true">
      <i className="npg" /><i className="npm npc" /><i className="npm npr" /><i className="npm" /><i className="npb" /><i className="npl" />
      <span className={'archip ra-' + r}>{r}</span>
    </span>
  )
}
// logo de l'équipe en médaillon : image envoyée dans l'admin (media:…) ou lien web ; masqué s'il ne charge pas
function TeamLogo({ src }: { src: string }) {
  const u = useImg(src)
  const [bad, setBad] = useState(false)
  return u && !bad ? <img className="alogo" src={u} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} /> : null
}
export function CardImg({ c }: { c: Card }) {
  const src = useImg(c.img)
  const [bad, setBad] = useState(false)
  // cadrage réglé dans l'admin : « x,y,zoom » (x et y en %)
  const [fx, fy, fz] = (c.focus || '').split(',').map(Number)
  const st = c.focus ? { objectPosition: `${fx}% ${fy}%`, transform: fz > 1 ? `scale(${fz})` : undefined, transformOrigin: `${fx}% ${fy}%` } : undefined
  return src && !bad ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className={c.sub === 'Race' ? 'contain' : ''} style={st} onError={() => setBad(true)} /> : c.kind === 'p' ? <NoPic race={c.race} /> : <span className="ateam">{c.name.slice(0, 2).toUpperCase()}</span>
}
// toutes les cartes : classement Aligulac + cartes spéciales réglées dans l'admin
// démo : les réglages faits dans l'admin restent en mémoire pour voir leur effet
export const demoCfg: { v: Record<string, unknown> } = { v: {} }
export function useAlbumCards() {
  const data = useDoc<AlbumData & { id: string }>('public/album', DEMO_ALBUM)
  const [dv, setDv] = useState(0)
  useEffect(() => { const f = () => setDv(x => x + 1); addEventListener('cbtv-demo-cfg', f); return () => removeEventListener('cbtv-demo-cfg', f) }, [])
  const cfg0 = useDoc<{ id: string; cards?: Extra[]; pantheon?: Extra[]; sc2?: Extra[]; media?: Record<string, string>; focus?: Record<string, string>; tierOver?: Record<string, Rarity>; nums?: Record<string, number> } & CatCfg>('config/album', null)
  const media = useDoc<AlbumMedia & { id: string }>('public/albumMedia', null)
  const cfg = useMemo(() => (DEMO && dv ? { ...(cfg0 || {}), ...demoCfg.v } as typeof cfg0 : cfg0), [cfg0, dv])
  // numéro de carte : FIGÉ (config/album.nums). Une carte pas encore numérotée prend provisoirement le numéro libre suivant,
  // calculé dans l'ordre d'origine (catégorie par défaut, rareté, classement) ; la synchro l'enregistre ensuite pour de bon.
  const { cards, seed } = useMemo(() => {
    const cs = catSys(cfg)
    const all = cardsOf(data, cfg?.cards, media, cfg?.media, cfg?.pantheon, cfg?.sc2).map(x => { const k = cs.of(x); return { ...x, cat: k, catN: cs.label(k), cr: cs.order.indexOf(k) } }), idx = new Map(all.map((x, i) => [x.id, i]))
    const dr = (x: Card) => CAT_DEF.findIndex(d => d[0] === catOf(x))
    const sorted = [...all].sort((a, b) => Number(!!a.out) - Number(!!b.out) || dr(a) - dr(b) || RAR_ORDER.indexOf(a.tier) - RAR_ORDER.indexOf(b.tier) || idx.get(a.id)! - idx.get(b.id)!)
    const nums = cfg?.nums || {}, max = Math.max(0, ...Object.values(nums))
    const no = new Map<string, number>(); let k = max
    for (const x of sorted) no.set(x.id, nums[x.id] ?? ++k)
    const seed = cfg?.nums ? null : Object.fromEntries(sorted.map((x, i) => [x.id, i + 1]))
    return { cards: all.map(x => ({ ...x, tier0: x.tier, ...(cfg?.tierOver?.[x.id] && RAR[cfg.tierOver[x.id]] ? { tier: cfg.tierOver[x.id] } : {}), no: no.get(x.id), ...(cfg?.focus?.[x.id] ? { focus: cfg.focus[x.id] } : {}) })), seed }
  }, [data, cfg, media])
  const byId = useMemo(() => new Map(cards.map(x => [x.id, x])), [cards])
  return { data, cards, byId, extra: cfg?.cards, pantheon: cfg?.pantheon, sc2: cfg?.sc2, over: cfg?.media || {}, focus: cfg?.focus || {}, tierOver: cfg?.tierOver || {}, cats: catSys(cfg), cardCat: cfg?.cardCat || {}, seed: data && cfg ? seed : null }
}
export const logLabel = (l: AlbumLog, val: number) => l.how === 'event' ? `Débloquée à ${l.from || 'l\'event'}` : l.how === 'admin' ? `Offerte par ${l.from || 'la CBTV'}` : l.how === 'gift' ? `Cadeau de ${l.from || 'un membre'}` : l.how === 'trade' ? `Échange avec ${l.from || 'un membre'}` : l.dup ? 'Doublon' : 'Nouvelle !'

// boosters : un toutes les 12 h (minuit et midi, heure de Paris), cumulables jusqu'à 10
export const nextBoosterIn = (now = Date.now()) => 432e5 - ((now + parisOff(now)) % 432e5)
export const fmtWait = (ms: number) => { const m = Math.ceil(ms / 60e3); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min` }
// boosters scellés (sq, par paquets de 5) : op = boosters déjà ouverts, que la synchro range ensuite dans l'album
export const boostersToOpen = (mine: MyAlbum) => Math.max(0, Math.floor((mine.sq || []).length / 5) - (mine.op || 0))
function BoosterBox({ left, onOpen, pending, now, slim }: { left: number; onOpen: () => void; pending?: number; now: number; slim?: boolean }) {
  const [info, setInfo] = useState(false)
  const wait = nextBoosterIn(now), noon = new Date(now + wait).toLocaleString('fr-FR', { hour: 'numeric', timeZone: 'Europe/Paris' }).startsWith('12')
  return (
    <div className="card bbox">
      <button className={'booster solo' + (left ? '' : ' off')} onClick={left ? onOpen : undefined} disabled={!left} aria-label={left ? `Ouvrir un booster (${left} en attente)` : 'Pas de booster à ouvrir'}>
        <span className="bzip" /><img src="/img/logo.jpg" alt="" /><b>BOOSTER</b><small>5 CARTES · SAISON 1</small><span className="bzip b" />
        {left ? <em className="bcount">×{left}</em> : null}
      </button>
      <div className="bbt">
        <b>{left ? `${left} booster${left > 1 ? 's' : ''} à ouvrir` : 'Aucun booster en attente'}{slim ? <button className="binfo" onClick={() => setInfo(!info)} aria-expanded={info} aria-label="Comment ça marche">i</button> : null}</b>
        <small>{left ? 'Touche le paquet pour l\'ouvrir.' : 'Reviens au prochain !'}</small>
        <div className="bnext"><span>Prochain booster {noon ? 'à midi' : 'à minuit'}</span><strong>{fmtWait(wait)}</strong></div>
        {slim && !info ? null : <p className="note">Un booster de 5 cartes offert à minuit et à midi, même si tu n'ouvres pas l'app. Pas ouverts, ils s'additionnent jusqu'à 10.{pending ? ' Tes cartes seront tirées dès que la liste des joueurs sera chargée.' : ''} <Link to="/notifs/reglages">Être prévenu</Link></p>}
      </div>
    </div>
  )
}

// accueil : boosters à ouvrir + compte à rebours
export function HomeBoosters() {
  const { user } = useAuth()
  const mine = useDoc<MyAlbum & { id: string }>(user ? `album/${user.uid}` : null, DEMO_MYALBUM)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20e3); return () => clearInterval(t) }, [])
  if (!user) return null
  const left = boostersToOpen(mine || {})
  return (
    <Link to="/commu/album" className={'card hbst' + (left ? ' on' : '')}>
      <span className="hbpk"><img src="/img/logo.jpg" alt="" />{left ? <em className="bcount">×{left}</em> : null}</span>
      <span className="hbt"><b>{left ? `${left} booster${left > 1 ? 's' : ''} à ouvrir` : 'Mes boosters'}</b><small>Prochain dans {fmtWait(nextBoosterIn(now))}</small></span>
      <i className="ulgo" aria-hidden="true">›</i>
    </Link>
  )
}

// carte en grand : elle suit le doigt, reflet holographique (légendaire, mythique) ou simple lumière
function HoloCard({ c, n, dedi }: { c: Card; n: number; dedi?: Dedi }) {
  const [p, setP] = useState<{ x: number; y: number } | null>(null)
  const move = (e: React.PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); setP({ x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }) }
  const holo = c.tier === 'leg' || c.tier === 'myth'
  const x = p?.x ?? 0.5, y = p?.y ?? 0.5
  return (
    <div className={'holo' + (holo ? ' foil' : ' shine') + (p ? ' on' : '')} onClick={e => e.stopPropagation()} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); move(e) }} onPointerMove={e => (p || e.pointerType === 'mouse') && move(e)} onPointerUp={() => setP(null)} onPointerCancel={() => setP(null)} onPointerLeave={e => e.pointerType === 'mouse' && setP(null)}
      style={{ ['--rx' as string]: `${(0.5 - y) * 22}deg`, ['--ry' as string]: `${(x - 0.5) * 26}deg`, ['--mx' as string]: x * 100 + '%', ['--my' as string]: y * 100 + '%', ['--hp' as string]: x * 50 + y * 50 + '%' }}>
      <div className="holoin"><CardView c={c} n={n} big dedi={dedi} /><i className="hlight" aria-hidden="true" /></div>
    </div>
  )
}

// hauts faits : progression et paliers
function Achievements({ mine, pool, stats }: { mine: MyAlbum; pool: Card[]; stats: Record<string, number | undefined> }) {
  const c = mine.c || {}, drawable = pool.filter(x => !x.out)
  const own = drawable.filter(x => c[x.id])
  const st: Record<string, number> = { comp: drawable.length ? Math.floor(own.length * 100 / drawable.length) : 0, packs: mine.nb || 0, leg: own.filter(x => x.tier === 'leg').length, myth: own.filter(x => x.tier === 'myth').length, trades: mine.ntr || 0, gifts: mine.ngf || 0 }
  const val = (a: (typeof ACH)[number]) => (a.stat ? stats[a.stat] || 0 : st[a.id] || 0)
  const grid = (list: typeof ACH) => (
    <div className="achs">{list.map(a => {
        const k = Math.max(mine.ach?.[a.id] || 0, a.tiers.filter(t => val(a) >= t).length), next = a.tiers[k], prev = k ? a.tiers[k - 1] : 0
        const p = next ? Math.min(100, Math.max(0, (val(a) - prev) * 100 / (next - prev))) : 100
        return (
          <div key={a.id} className={'ach' + (k ? ' on' : '') + (!next ? ' max' : '')}>
            <div className="achh"><b>{a.label}</b><span className="achst">{a.tiers.map((_, i) => <i key={i} className={i < k ? 'on' : ''} />)}</span></div>
            <small>{next ? <>{val(a)}{a.unit || ''} / {next}{a.unit || ''} {a.desc}</> : <>Tous les paliers débloqués !</>}</small>
            <div className="achbar"><i style={{ width: p + '%' }} /></div>
            {next ? <em>Prochain palier : +{a.pts[k]} pts{a.boosters[k] ? ` et ${a.boosters[k]} booster${a.boosters[k] > 1 ? 's' : ''} offert${a.boosters[k] > 1 ? 's' : ''}` : ''}</em> : null}
          </div>
        )
      })}</div>
  )
  return <>
    <h3 className="achg">Commu <small>présence, lives, quiz, pronos, sondages…</small></h3>
    {grid(ACH.filter(a => a.grp === 'commu'))}
    <h3 className="achg">Album <small>boosters, collection, échanges et dons</small></h3>
    {grid(ACH.filter(a => a.grp !== 'commu'))}
  </>
}

const CAT_NAME = (x: Card) => x.catN || CAT_LABEL[catOf(x)]
function groupsOf(list: Card[]) {
  const out: { cat: string; tier: Card['tier']; items: Card[] }[] = []
  for (const x of list) { const cat = CAT_NAME(x), last = out[out.length - 1]; if (last && last.cat === cat && last.tier === x.tier) last.items.push(x); else out.push({ cat, tier: x.tier, items: [x] }) }
  return out
}
const PAGE = 60
// défilement infini : les cartes suivantes arrivent quand on approche du bas de la liste
function MoreOnScroll({ onMore }: { onMore: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current; if (!el) return
    const io = new IntersectionObserver(e => { if (e[0].isIntersecting) onMore() }, { rootMargin: '600px 0px' })
    io.observe(el); return () => io.disconnect()
  }, [])
  return <div ref={ref} className="agmore" aria-hidden="true"><i className="spin" /></div>
}
const VLBL = (stt: string, n: number) => (stt === 'own' ? 'collée' : stt === 'miss' ? 'manquante' : stt === 'dup' ? 'en double' : 'carte') + (n > 1 && stt !== 'dup' ? 's' : '')
const STATUS: [string, string][] = [['all', 'Toutes'], ['own', 'Collées'], ['miss', 'Manquantes'], ['dup', 'Doubles']]


// Album rangé en classeurs (une collection = un classeur) et en pages numérotées de 9 cases
const PER = 9
type Coll = { key: string; name: string; color: string; cards: Card[]; own: number }
function AlbumBook({ pool, c, when, dd, onOpen, q, setQ, stt, setStt, rr, setRr, dediBtn }: {
  pool: Card[]; c: Record<string, number>; when: Record<string, number>; dd: (id: string) => Dedi | undefined; onOpen: (x: Card) => void
  q: string; setQ: (v: string) => void; stt: string; setStt: (v: string) => void; rr: string; setRr: (v: string) => void; dediBtn: React.ReactNode
}) {
  const colls = useMemo(() => {
    const m = new Map<string, Card[]>()
    ;[...pool].sort((a, b) => (a.cr ?? 0) - (b.cr ?? 0) || (a.no || 0) - (b.no || 0)).forEach(x => { const k = CAT_NAME(x); if (!m.has(k)) m.set(k, []); m.get(k)!.push(x) })
    return [...m].map(([name, cards]) => ({ key: name, name, cards, color: RAR[cards[0].tier].color, own: cards.filter(x => c[x.id]).length })) as Coll[]
  }, [pool, c])
  // filtre « Collées / Manquantes / Doubles » ou rareté : le classeur est refait avec UNIQUEMENT ces cartes (pages remplies, classeurs vides masqués)
  const view = stt !== 'all' || rr !== 'all'
  const keep = (x: Card) => (rr === 'all' || x.tier === rr) && (stt === 'all' || (stt === 'own' ? !!c[x.id] : stt === 'miss' ? !c[x.id] : (c[x.id] || 0) > 1))
  const vcolls = useMemo(() => colls.map(g => ({ ...g, total: g.cards.length, cards: view ? g.cards.filter(keep) : g.cards })).filter(g => g.cards.length), [colls, stt, rr]) // eslint-disable-line react-hooks/exhaustive-deps
  const [ck, setCk] = useState<string | null>(null)
  const ci0 = ck === null ? -1 : vcolls.findIndex(g => g.key === ck), ci = ci0 < 0 ? null : ci0
  const setCi = (i: number | null) => setCk(i === null ? null : vcolls[i]?.key ?? null)
  const [pg, setPg] = useState(0)
  const [max, setMax] = useState(PAGE)
  const [fil, setFil] = useState(false) // panneau des filtres
  const [drawer, setDrawer] = useState(false) // volet « toutes les pages »
  const top = useRef<HTMLDivElement>(null)
  const match = (x: Card) => (rr === 'all' || x.tier === rr) && (stt === 'all' || (stt === 'own' ? !!c[x.id] : stt === 'miss' ? !c[x.id] : (c[x.id] || 0) > 1))
    && (!q || x.name.toLowerCase().includes(q.toLowerCase()) || (x.team || '').toLowerCase().includes(q.toLowerCase()))
  const nFil = rr !== 'all' ? 1 : 0
  const filtering = !!q
  const k = ci === null ? null : vcolls[ci]
  const np = k ? Math.max(1, Math.ceil(k.cards.length / PER)) : 1, page = Math.min(pg, np - 1)
  const go = (i: number, p: number) => {
    setCi(i); setPg(p); setQ(''); setDrawer(false)
    const el = top.current; if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  const prev = () => { if (ci === null) return; if (page > 0) go(ci, page - 1); else if (ci > 0) go(ci - 1, Math.ceil(vcolls[ci - 1].cards.length / PER) - 1) }
  const next = () => { if (ci === null) return; if (page < np - 1) go(ci, page + 1); else if (ci < vcolls.length - 1) go(ci + 1, 0) }
  useEffect(() => { if (!drawer) return; const b = document.body.style, o = b.overflow; b.overflow = 'hidden'; return () => { b.overflow = o } }, [drawer])
  const sx = useRef(0)
  const bar = (own: number, n: number, color: string) => <span className="abbar" style={{ ['--rc' as string]: color }}><i style={{ width: (n ? own / n * 100 : 0) + '%' }} /></span>
  const recent = pool.filter(x => c[x.id] && when[x.id]).sort((a, b) => when[b.id] - when[a.id]).slice(0, 6)
  const results = filtering && (ci === null || !!q)
  const isLast = ci !== null && ci === vcolls.length - 1 && page === np - 1, isFirst = ci === 0 && page === 0
  const nextLabel = ci === null ? '' : page < np - 1 ? 'Page suivante' : ci < vcolls.length - 1 ? vcolls[ci + 1].name : ''
  const prevLabel = ci === null ? '' : page > 0 ? 'Page précédente' : ci > 0 ? vcolls[ci - 1].name : ''

  return (
    <div className="abook" ref={top}>
      <div className="abbar2">
        <input value={q} onChange={e => { setQ(e.target.value); setMax(PAGE) }} placeholder="Chercher une carte…" aria-label="Chercher une carte" />
        <button className={'abfbtn' + (fil || nFil ? ' on' : '')} onClick={() => setFil(!fil)} aria-expanded={fil}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>Filtres{nFil ? <em>{nFil}</em> : null}
        </button>
        <Link className="abfbtn abscan" to="/scan" aria-label="Scanner le QR code d'un event"><IQr /></Link>
      </div>
      <div className="seg2 abstt" role="group" aria-label="Afficher">{STATUS.map(([v, l]) => <button key={v} className={stt === v ? 'on' : ''} aria-pressed={stt === v} onClick={() => { setStt(v); setMax(PAGE); setPg(0) }}>{l}</button>)}</div>
      {fil ? (
        <div className="abfpanel">
          <div className="abfil">
            <Pick label="Rareté" value={rr} onChange={v => { setRr(v); setMax(PAGE); setPg(0) }} options={[['all', 'Toutes les raretés'], ...RAR_ORDER.map(r => [r, RAR[r].label] as [string, string])]} />
            {dediBtn}
            {nFil ? <button className="mini" onClick={() => setRr('all')}>Effacer</button> : null}
          </div>
        </div>
      ) : null}

      {results ? (() => {
        const groups = vcolls.map(g => ({ g, items: g.cards.filter(match) })).filter(x => x.items.length)
        let left = max
        const n = groups.reduce((t, x) => t + x.items.length, 0)
        return <>
          <div className="abres"><b>{n} carte{n > 1 ? 's' : ''}</b>{ci !== null ? <button className="mini" onClick={() => setQ('')}>Revenir au classeur</button> : null}</div>
          {n ? <div className="agroups">{groups.map(({ g, items }) => { if (left <= 0) return null; const sl = items.slice(0, left); left -= sl.length
            return <div key={g.key} className="agroup"><h4 style={{ ['--rc' as string]: g.color }}><i />{g.name}<small>{items.length}</small></h4><div className="agrid">{sl.map(x => <CardView key={x.id} c={x} n={c[x.id] || 0} dedi={dd(x.id)} onClick={() => onOpen(x)} />)}</div></div> })}</div> : <Empty>Aucune carte ici.</Empty>}
          {n > max ? <MoreOnScroll key={max} onMore={() => setMax(m => m + PAGE)} /> : null}
        </>
      })() : k && ci !== null ? (
        <div className="abpage">
          <div className="abhd">
            <button className="abback" onClick={() => setCi(null)} aria-label="Retour aux classeurs">‹</button>
            <div className="abhdt"><b>{k.name}</b><small>{view ? `${k.cards.length} ${VLBL(stt, k.cards.length)} · ` : ''}{k.own}/{k.total}</small>{bar(k.own, k.total, k.color)}</div>
            <button className="abpgbtn" onClick={() => setDrawer(true)} aria-label="Toutes les pages"><IGrid /></button>
          </div>
          <div className="abslots" key={k.key + page} onTouchStart={e => { sx.current = e.touches[0].clientX }} onTouchEnd={e => { const d = e.changedTouches[0].clientX - sx.current; if (Math.abs(d) > 60) (d < 0 ? next : prev)() }}>
            {k.cards.slice(page * PER, page * PER + PER).map(x => <div key={x.id} className=''><CardView c={x} n={c[x.id] || 0} dedi={dd(x.id)} onClick={() => onOpen(x)} /></div>)}
          </div>
          <div className="abfoot">
            <button className="abarw" onClick={prev} disabled={isFirst} aria-label={prevLabel || 'Page précédente'}>‹</button>
            <div><b>{np > 1 ? `Page ${page + 1} / ${np}` : 'Page unique'}</b><small>{page === np - 1 && nextLabel ? `Ensuite : ${nextLabel}` : 'Glisse pour tourner'}</small></div>
            <button className="abarw" onClick={next} disabled={isLast} aria-label={nextLabel || 'Page suivante'}>›</button>
          </div>
        </div>
      ) : (
        <>
          {view ? <div className="abvbar"><b>{vcolls.reduce((t, g) => t + g.cards.length, 0)} {VLBL(stt, 2)}{rr !== 'all' ? ` · ${RAR[rr as Card['tier']].label}` : ''}</b><small>{vcolls.length ? 'Seules ces cartes sont rangées dans les classeurs.' : ''}</small><button className="mini" onClick={() => { setStt('all'); setRr('all') }}>Tout afficher</button></div> : null}
          {view && !vcolls.length ? <Empty>{stt === 'miss' ? 'Aucune carte manquante ici : bravo !' : stt === 'dup' ? 'Aucun doublon pour l\'instant.' : 'Aucune carte ici.'}</Empty> : null}
          <div className="abbinders">{vcolls.map((g, i) => (
            <button key={g.key} className="abbinder" style={{ ['--rc' as string]: g.color }} onClick={() => go(i, 0)}>
              <span className="abfan">{g.cards.filter(x => c[x.id]).concat(g.cards).slice(0, 3).map((x, j) => <span key={x.id + j} className={c[x.id] ? '' : 'miss'} style={{ ['--rc' as string]: RAR[x.tier].color }}>{x.img ? <CardImg c={x} /> : x.name.slice(0, 2).toUpperCase()}</span>)}</span>
              <b>{g.name}</b>
              <span className="abprog">{bar(g.own, g.total, g.color)}<small>{g.own}/{g.total}</small></span>
              {view ? <em className={'abvcnt s-' + stt}>{g.cards.length} {VLBL(stt, g.cards.length)}</em> : g.own === g.total ? <em className="abdone">Complet</em> : null}
            </button>
          ))}</div>
          {recent.length && !view ? <Section title="Dernières cartes"><div className="agrid">{recent.map(x => <CardView key={x.id} c={x} n={c[x.id] || 0} dedi={dd(x.id)} onClick={() => onOpen(x)} />)}</div></Section> : null}
        </>
      )}

      {drawer ? (
        <div className="modal abdrw" role="dialog" aria-modal="true" aria-label="Toutes les pages" onClick={() => setDrawer(false)}>
          <div className="abdrwin" onClick={e => e.stopPropagation()}>
            <div className="abdrwh"><b>Toutes les pages</b><button className="mini ic" onClick={() => setDrawer(false)} aria-label="Fermer"><IClose /></button></div>
            <div className="abdrwl">{vcolls.map((g, i) => (
              <div key={g.key} className="abgrp">
                <div className="abgl"><b>{g.name}</b>{bar(g.own, g.total, g.color)}<small>{view ? `${g.cards.length} ${VLBL(stt, g.cards.length)}` : `${g.own}/${g.total}`}</small></div>
                <div>{Array.from({ length: Math.ceil(g.cards.length / PER) }, (_, p) => { const cs = g.cards.slice(p * PER, p * PER + PER)
                  return <button key={p} className={'abth' + (ci === i && p === page ? ' on' : '')} onClick={() => go(i, p)} aria-label={`${g.name}, page ${p + 1}`}>{Array.from({ length: PER }, (_, j) => <i key={j} style={cs[j] ? { background: c[cs[j].id] ? RAR[cs[j].tier].color : undefined } : { visibility: 'hidden' }} />)}</button> })}</div>
              </div>
            ))}</div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function AlbumBody() {
  const { user, admin } = useAuth()
  const myPts = useMyPoints(user?.uid)
  const abNew = useUx('album')
  const { data, cards, byId } = useAlbumCards()
  const [view, setView] = useState<'album' | 'hf' | 'echanges'>('album')
  const badge = useTradeBadge()
  const remote = useDoc<MyAlbum & { id: string }>(user ? `album/${user.uid}` : null, DEMO_MYALBUM)
  const [local, setLocal] = useState<MyAlbum | null>(null) // démo : fabrication locale
  const mine = local || remote || {}
  const [rr, setRr] = useState('all')
  const [stt, setStt] = useState('all')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Card | null>(null)
  const dedis = useDedis(user?.uid)
  const [showDedi, setShowDedi] = useDediShow()
  const [signing, setSigning] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const dd = (id: string) => (showDedi ? dedis[id] : undefined)
  const seenKey = `cbtv-album-seen:${user?.uid || ''}`
  const [seen, setSeen] = useState(() => Number(localStorage.getItem(seenKey)) || 0)
  // cartes des boosters ouverts, pas encore rangées par la synchro : déjà comptées dans l'album
  const opIds = (mine.sq || []).slice(0, (mine.op || 0) * 5)
  const c = useMemo(() => { const o = { ...(mine.c || {}) }; opIds.forEach(id => { o[id] = (o[id] || 0) + 1 }); return o }, [mine.c, opIds.join()])
  const pool = cards.filter(x => !x.out || c[x.id])
  const owned = pool.filter(x => c[x.id]).length
  const total = cards.filter(x => !x.out).length
  // cadeaux, échanges et cartes offertes par l'équipe pas encore vus (les boosters, eux, s'affichent à l'ouverture)
  const fresh = (mine.last || []).filter(l => l.at > seen && l.how)
  // boosters scellés, ouverts un par un : la synchro range les cartes dans la minute
  const left = boostersToOpen(mine)
  const [busy, setBusy] = useState(false)
  // booster ouvert : ses 5 cartes s'affichent, puis se rangent dès qu'on ouvre le suivant (ou « Ranger »)
  const [reveal, setReveal] = useState<{ k: number; logs: AlbumLog[] } | null>(null)
  const openOne = async () => {
    if (!left || busy) return
    const from = (mine.op || 0) * 5, ids = (mine.sq || []).slice(from, from + 5)
    setReveal({ k: Date.now(), logs: ids.map((id, i) => ({ id, at: 0, dup: !!c[id] || ids.indexOf(id) < i })) })
    const nNew = ids.filter((id, i) => !c[id] && ids.indexOf(id) === i).length
    const top = ids.map(id => byId.get(id)?.tier).find(t => t === 'myth') || ids.map(id => byId.get(id)?.tier).find(t => t === 'leg')
    if (top) navigator.vibrate?.(top === 'myth' ? [40, 60, 40, 60, 120] : [30, 50, 90])
    if (top) setTimeout(() => celebrate(top === 'myth' ? 'Carte MYTHIQUE !' : 'Carte légendaire !'), 1500)
    else celebrate(nNew ? `${nNew} nouvelle${nNew > 1 ? 's' : ''} carte${nNew > 1 ? 's' : ''} !` : 'Booster ouvert !')
    if (DEMO || !db) return setLocal({ ...mine, op: (mine.op || 0) + 1 })
    setBusy(true); await updateDoc(doc(db, 'album', user!.uid), { op: increment(1) }).catch(() => {}); setBusy(false)
  }
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20e3); return () => clearInterval(t) }, [])
  // carte ouverte en grand : la page derrière ne défile plus
  useEffect(() => { if (!open) return; const b = document.body.style, o = b.overflow, t = b.touchAction; b.overflow = 'hidden'; b.touchAction = 'none'; return () => { b.overflow = o; b.touchAction = t } }, [!!open])
  const when = mine.t || {}
  const tiers = RAR_ORDER.map(r => { const all = pool.filter(x => x.tier === r); return { r, n: all.length, own: all.filter(x => c[x.id]).length } })

  if (!user) return <MembersOnly what="L'album de cartes CBTV (10 boosters offerts à l'inscription)" />

  const ranger = () => { const t = Math.max(...(mine.last || []).map(l => l.at), Date.now()); localStorage.setItem(seenKey, String(t)); setSeen(t); setReveal(null) }

  const tabs = <div className="chips abtabs">{([['album', 'Mon album'], ['hf', 'Hauts faits'], ['echanges', 'Échanges et dons']] as const).map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}{k === 'echanges' && badge ? <em className="cnt">{badge}</em> : null}</button>)}</div>
  if (view === 'echanges') return <div className="album">{tabs}<AlbumTrade mine={mine} cards={cards} byId={byId} /></div>
  if (view === 'hf') return <div className="album">{tabs}<p className="note">Chaque palier rapporte des points Commu, et souvent des boosters offerts. Ceux de la Commu se débloquent avec ta présence, les lives regardés, le quiz, les pronos et les sondages (vérifiés à chaque synchro, quelques minutes après) ; ceux de l'album en ouvrant tes boosters, en échangeant et en donnant des cartes.</p><Achievements mine={{ ...mine, c }} pool={pool} stats={(myPts?.stats || {}) as Record<string, number | undefined>} /></div>
  return (
    <div className="album">
      {tabs}
      <div className={abNew ? 'abtop' : undefined} style={abNew ? undefined : { display: 'contents' }}>
      <div className="card abhead">
        <div className="abring" style={{ ['--p' as string]: (total ? owned / total * 100 : 0) + '%' }}><b>{owned}</b><small>/ {total}</small></div>
        <div className="abt">
          <b>Mon album</b>
          <small>{Math.round(total ? owned / total * 100 : 0)} % complété{mine.pending ? ` · ${mine.pending} carte${mine.pending > 1 ? 's' : ''} en attente` : ''}</small>
          <div className="abtiers">{tiers.filter(t => t.n).map(t => <span key={t.r} style={{ ['--rc' as string]: RAR[t.r].color }} title={RAR[t.r].label}><i />{t.own}/{t.n}</span>)}</div>
        </div>
      </div>

      <BoosterBox left={left} onOpen={openOne} pending={mine.pending} now={now} slim={abNew} />
      </div>

      {(() => { const nl = [...(reveal?.logs || []), ...fresh.sort((x, y) => y.at - x.at)]; return nl.length ? (
        <Section title={reveal ? (left ? `Booster ouvert · encore ${left} à ouvrir` : 'Booster ouvert') : 'Nouvelles cartes'} more={<button className="mini" onClick={ranger}>Ranger</button>}>
          <div className="agrid fresh" key={reveal?.k || 0}>{nl.slice(0, 20).map((l, i) => { const x = byId.get(l.id); return x ? <div key={l.id + l.at + i} className={'flip' + (reveal && i < reveal.logs.length && (x.tier === 'leg' || x.tier === 'myth') ? ' rv rv-' + x.tier : '')} style={{ animationDelay: Math.min(i, 5) * 0.12 + 's', ['--d' as string]: 0.7 + i * 0.12 + 's', ['--rc' as string]: RAR[x.tier].color }}>{reveal && i < reveal.logs.length && (x.tier === 'leg' || x.tier === 'myth') ? <RevealFx c={x} n={c[x.id] || 1} dedi={dd(x.id)} onClick={() => setOpen(x)} /> : <CardView c={x} n={c[x.id] || 1} dedi={dd(x.id)} onClick={() => setOpen(x)} />}<small className={l.how ? 'new gift' : l.dup ? 'dup' : 'new'}>{logLabel(l, RAR[x.tier].val)}</small>{l.msg ? <small className="dup">« {l.msg} »</small> : null}</div> : null })}</div>
        </Section>
      ) : null })()}

      {!data ? <p className="note">Les joueurs pro et les équipes arrivent dès que le classement Aligulac est branché. En attendant, l'équipe CBTV, le Panthéon et les cartes StarCraft II sont déjà là.</p> : null}

      <AlbumBook pool={pool} c={c} when={when} dd={dd} onOpen={setOpen} q={q} setQ={setQ} stt={stt} setStt={setStt} rr={rr} setRr={setRr}
        dediBtn={Object.keys(dedis).length ? <button className={'abchk' + (showDedi ? ' on' : '')} onClick={() => setShowDedi(!showDedi)} aria-pressed={showDedi}><i />Dédicaces</button> : null} />

      <Section title="Gagner des cartes">
        <div className="card pad rules">
          {[['Première connexion', '10 boosters offerts'], ['Chaque jour', `1 booster de ${PACKS.size} cartes à minuit, 1 à midi, pour tous les membres`], ['Absent ?', 'Les boosters s\'additionnent jusqu\'à 10'], ['Échanges et dons', 'Échange tes doubles avec les autres membres'], ['Expérience', `Chaque nouvelle carte rapporte des points Commu (de ${XP.unc} à ${XP.myth} selon la rareté), chaque booster ${XP_BOOSTER} pts`], ['Hauts faits', 'Des paliers à débloquer : points et boosters offerts']].map(([a, b]) => <div key={a} className="arow"><span><b>{a}</b></span><em>{b}</em></div>)}
          <p className="note">Tirage : {RAR_ORDER.map(r => `${RAR[r].label} ${String(Math.round(DROP[r] * 1000) / 10).replace('.', ',')} %`).join(' · ')}. Les cartes ne s'obtiennent qu'en ouvrant des boosters. Joueurs : le top 100 Aligulac du moment (top 10 légendaire, 11 à 25 épique, 26 à 50 rare, 51 à 100 peu commune). Tes doubles servent aux échanges et aux dons.</p>
        </div>
      </Section>

      {open ? (
        <div className="modal" role="dialog" aria-modal="true" aria-label={open.name} onClick={() => setOpen(null)}>
          <div className="card acmod" onClick={e => e.stopPropagation()}>
            <button className="mini ic evx" onClick={() => setOpen(null)} aria-label="Fermer"><IClose /></button>
            <HoloCard c={open} n={c[open.id] || 0} dedi={dedis[open.id]} />
            {c[open.id] ? <button className="btn ghost dedib" onClick={() => setSigning(true)}>{dedis[open.id] ? 'Modifier la dédicace' : 'Dédicacer'}</button> : null}
            {open.set === 'Events' && !c[open.id] ? <p className="note evnote">Carte d'event : elle se débloque sur place{open.place ? ` (${open.place}${open.date ? ', ' + new Date(open.date + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : ''})` : ''}, en scannant le QR code. <Link to="/scan">Scanner</Link></p> : null}
            <p className="note">{c[open.id] ? `Tu l'as en ${c[open.id]} exemplaire${c[open.id] > 1 ? 's' : ''}.` : 'Pas encore dans ton album.'}{open.rating ? ` Cote Aligulac : ${Math.round(open.rating * 1000 + 1000)}.` : ''}</p>
            {open.by ? <small className="fine">{open.src ? <a href={open.src} target="_blank" rel="noopener">{open.by}</a> : open.by}</small> : null}
            {admin || PROTO ? <button className="btn ghost acedit" onClick={() => setEditing(open.id)}><IEdit /> Modifier la carte</button> : null}
            {open.kind === 'p' && !DEMO ? <a className="mini" href={`https://aligulac.com/players/${open.id.slice(1)}/`} target="_blank" rel="noopener">Fiche Aligulac</a> : null}
          </div>
        </div>
      ) : null}
      {editing ? <Suspense fallback={null}><CardEdit id={editing} onDone={() => setEditing(null)} /></Suspense> : null}
      {open && signing ? <SignPad card={<CardView c={open} n={c[open.id] || 0} big />} initial={dedis[open.id]} onClose={() => setSigning(false)} onSave={v => saveDedi(user.uid, open.id, v)} /> : null}
      <p className="fine">Classement des joueurs : <a href="https://aligulac.com" target="_blank" rel="noopener">Aligulac</a>, mis à jour chaque semaine.</p>
    </div>
  )
}
