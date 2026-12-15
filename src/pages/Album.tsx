import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { addDoc, collection, doc, increment, serverTimestamp, updateDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { DEMO, useImg } from '../lib/data'
import { AlbumTrade, useTradeBadge } from './AlbumTrade'
import { useDoc } from '../lib/game'
import { cardsOf, flag, CATS, inCat, ACH, XP, XP_BOOSTER, RAR, RAR_ORDER, DROP, PACKS, parisOff, type AlbumData, type Card, type MyAlbum, type Extra, type AlbumLog, type AlbumMedia } from '../lib/fun'
import { DEMO_ALBUM, DEMO_MYALBUM } from '../lib/demoGame'
import { Empty, Pick, Section } from '../components/UI'
import { MembersOnly } from '../components/Members'
import { IClose } from '../components/Icons'
import { DediSvg, SignPad, saveDedi, useDedis, useDediShow, type Dedi } from '../components/Dedicace'

const RACE: Record<string, string> = { T: 'Terran', Z: 'Zerg', P: 'Protoss', R: 'Aléatoire' }
export function CardView({ c, n = 0, onClick, big, dedi }: { c: Card; n?: number; onClick?: () => void; big?: boolean; dedi?: Dedi }) {
  const own = n > 0
  return (
    <button className={`acard r-${c.tier} k-${c.kind}${own ? '' : ' miss'}${big ? ' big' : ''}`} style={{ ['--rc' as string]: RAR[c.tier].color }} onClick={onClick} aria-label={`${c.name}, ${RAR[c.tier].label}${own ? '' : ', pas encore obtenue'}`}>
      <span className="acart">
        {c.img ? <CardImg c={c} />
          : c.kind === 'p' || (c.kind === 'm' && c.race) ? <span className={'arace ra-' + (c.race || 'R')}>{c.race || 'R'}</span>
          : <span className="ateam">{c.name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase() || '?'}</span>}
        {(c.kind === 'p' || c.race) && c.img ? <span className={'archip ra-' + (c.race || 'R')}>{c.race || 'R'}</span> : null}
        {c.logo ? <img className="alogo" src={c.logo} alt="" loading="lazy" /> : null}
      </span>
      <b>{c.name}</b>
      <small>{c.kind === 'p' ? <>{flag(c.cc)} {c.team || RACE[c.race || 'R']}</> : <>{c.cc ? flag(c.cc) + ' ' : ''}{c.sub}</>}</small>
      {c.rank ? <em className="arank">#{c.rank}</em> : c.out ? <em className="arank">Hors top 100</em> : null}
      <i className="atier">{c.no ? <span className="ano">{String(c.no).padStart(3, '0')}</span> : null}{RAR[c.tier].label}</i>
      {n > 1 ? <span className="acn">×{n}</span> : null}
      {dedi && own ? <DediSvg v={dedi} /> : null}
    </button>
  )
}

function CardImg({ c }: { c: Card }) {
  const src = useImg(c.img)
  const [bad, setBad] = useState(false)
  // cadrage réglé dans l'admin : « x,y,zoom » (x et y en %)
  const [fx, fy, fz] = (c.focus || '').split(',').map(Number)
  const st = c.focus ? { objectPosition: `${fx}% ${fy}%`, transform: fz > 1 ? `scale(${fz})` : undefined, transformOrigin: `${fx}% ${fy}%` } : undefined
  return src && !bad ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className={c.kind === 't' || c.sub === 'Race' ? 'contain' : ''} style={st} onError={() => setBad(true)} /> : <span className="ateam">{c.name.slice(0, 2).toUpperCase()}</span>
}
// toutes les cartes : classement Aligulac + cartes spéciales réglées dans l'admin
export function useAlbumCards() {
  const data = useDoc<AlbumData & { id: string }>('public/album', DEMO_ALBUM)
  const cfg = useDoc<{ id: string; cards?: Extra[]; pantheon?: Extra[]; sc2?: Extra[]; media?: Record<string, string>; focus?: Record<string, string> }>('config/album', null)
  const media = useDoc<AlbumMedia & { id: string }>('public/albumMedia', null)
  // numéro de carte : ordre de l'album (catégorie, puis rareté, puis classement)
  const cards = useMemo(() => {
    const all = cardsOf(data, cfg?.cards, media, cfg?.media, cfg?.pantheon, cfg?.sc2), idx = new Map(all.map((x, i) => [x.id, i]))
    const sorted = [...all].sort((a, b) => Number(!!a.out) - Number(!!b.out) || CAT_RANK(a) - CAT_RANK(b) || RAR_ORDER.indexOf(a.tier) - RAR_ORDER.indexOf(b.tier) || idx.get(a.id)! - idx.get(b.id)!)
    const no = new Map(sorted.map((x, i) => [x.id, i + 1]))
    return all.map(x => ({ ...x, no: no.get(x.id), ...(cfg?.focus?.[x.id] ? { focus: cfg.focus[x.id] } : {}) }))
  }, [data, cfg, media])
  const byId = useMemo(() => new Map(cards.map(x => [x.id, x])), [cards])
  return { data, cards, byId, extra: cfg?.cards, pantheon: cfg?.pantheon, sc2: cfg?.sc2, over: cfg?.media || {}, focus: cfg?.focus || {} }
}
export const logLabel = (l: AlbumLog, val: number) => l.how === 'admin' ? `Offerte par ${l.from || 'la CBTV'}` : l.how === 'gift' ? `Cadeau de ${l.from || 'un membre'}` : l.how === 'trade' ? `Échange avec ${l.from || 'un membre'}` : l.dup ? 'Doublon' : 'Nouvelle !'

// boosters : un toutes les 12 h (minuit et midi, heure de Paris), cumulables jusqu'à 10
export const nextBoosterIn = (now = Date.now()) => 432e5 - ((now + parisOff(now)) % 432e5)
export const fmtWait = (ms: number) => { const m = Math.ceil(ms / 60e3); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min` }
// boosters scellés (sq, par paquets de 5) : op = boosters déjà ouverts, que la synchro range ensuite dans l'album
export const boostersToOpen = (mine: MyAlbum) => Math.max(0, Math.floor((mine.sq || []).length / 5) - (mine.op || 0))
function BoosterBox({ left, onOpen, pending, now }: { left: number; onOpen: () => void; pending?: number; now: number }) {
  const wait = nextBoosterIn(now), noon = new Date(now + wait).toLocaleString('fr-FR', { hour: 'numeric', timeZone: 'Europe/Paris' }).startsWith('12')
  return (
    <div className="card bbox">
      <button className={'booster solo' + (left ? '' : ' off')} onClick={left ? onOpen : undefined} disabled={!left} aria-label={left ? `Ouvrir un booster (${left} en attente)` : 'Pas de booster à ouvrir'}>
        <span className="bzip" /><img src="/img/logo.jpg" alt="" /><b>BOOSTER</b><small>5 CARTES · SAISON 1</small><span className="bzip b" />
        {left ? <em className="bcount">×{left}</em> : null}
      </button>
      <div className="bbt">
        <b>{left ? `${left} booster${left > 1 ? 's' : ''} à ouvrir` : 'Aucun booster en attente'}</b>
        <small>{left ? 'Touche le paquet pour l\'ouvrir.' : 'Reviens au prochain !'}</small>
        <div className="bnext"><span>Prochain booster {noon ? 'à midi' : 'à minuit'}</span><strong>{fmtWait(wait)}</strong></div>
        <p className="note">Un booster de 5 cartes toutes les 12 h, à récupérer en ouvrant l'app. Si tu ne passes pas, ils s'additionnent jusqu'à 10.{pending ? ' Tes cartes seront tirées dès que la liste des joueurs sera chargée.' : ''} <Link to="/notifs/reglages">Être prévenu</Link></p>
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
function Achievements({ mine, pool }: { mine: MyAlbum; pool: Card[] }) {
  const c = mine.c || {}, drawable = pool.filter(x => !x.out)
  const own = drawable.filter(x => c[x.id])
  const st: Record<string, number> = { comp: drawable.length ? Math.floor(own.length * 100 / drawable.length) : 0, packs: mine.nb || 0, leg: own.filter(x => x.tier === 'leg').length, myth: own.filter(x => x.tier === 'myth').length, trades: mine.ntr || 0, gifts: mine.ngf || 0 }
  return (
    <div className="achs">{ACH.map(a => {
      const k = Math.max(mine.ach?.[a.id] || 0, a.tiers.filter(t => st[a.id] >= t).length), next = a.tiers[k], prev = k ? a.tiers[k - 1] : 0
      const p = next ? Math.min(100, Math.max(0, (st[a.id] - prev) * 100 / (next - prev))) : 100
      return (
        <div key={a.id} className={'ach' + (k ? ' on' : '') + (!next ? ' max' : '')}>
          <div className="achh"><b>{a.label}</b><span className="achst">{a.tiers.map((_, i) => <i key={i} className={i < k ? 'on' : ''} />)}</span></div>
          <small>{next ? <>{st[a.id]}{a.unit || ''} / {next}{a.unit || ''} {a.desc}</> : <>Tous les paliers débloqués !</>}</small>
          <div className="achbar"><i style={{ width: p + '%' }} /></div>
          {next ? <em>Prochain palier : +{a.pts[k]} pts{a.boosters[k] ? ` et ${a.boosters[k]} booster${a.boosters[k] > 1 ? 's' : ''} offert${a.boosters[k] > 1 ? 's' : ''}` : ''}</em> : null}
        </div>
      )
    })}</div>
  )
}

const CAT_NAME = (x: Card) => x.set === 'CBTV' ? 'Équipe CBTV' : x.set === 'Copains' ? 'Les copains' : x.set === 'Panthéon' ? 'Panthéon' : x.set === 'StarCraft II' ? 'StarCraft II' : x.kind === 'p' ? ({ T: 'Terran', Z: 'Zerg', P: 'Protoss' } as Record<string, string>)[x.race || ''] || 'Aléatoire' : x.kind === 't' ? 'Équipes' : 'Spéciales'
function groupsOf(list: Card[]) {
  const out: { cat: string; tier: Card['tier']; items: Card[] }[] = []
  for (const x of list) { const cat = CAT_NAME(x), last = out[out.length - 1]; if (last && last.cat === cat && last.tier === x.tier) last.items.push(x); else out.push({ cat, tier: x.tier, items: [x] }) }
  return out
}
const CAT_RANK = (x: Card) => x.set === 'CBTV' ? 0 : x.set === 'Copains' ? 0.5 : x.set === 'Panthéon' ? 1 : x.set === 'StarCraft II' ? 2 : x.kind === 'p' ? ({ T: 3, Z: 4, P: 5 } as Record<string, number>)[x.race || ''] ?? 6 : x.kind === 't' ? 7 : 8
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
const STATUS: [string, string][] = [['all', 'Toutes'], ['own', 'Collées'], ['miss', 'Manquantes'], ['dup', 'Doubles']]

export function AlbumBody() {
  const { user } = useAuth()
  const { data, cards, byId } = useAlbumCards()
  const [view, setView] = useState<'album' | 'hf' | 'echanges'>('album')
  const badge = useTradeBadge()
  const remote = useDoc<MyAlbum & { id: string }>(user ? `album/${user.uid}` : null, DEMO_MYALBUM)
  const [local, setLocal] = useState<MyAlbum | null>(null) // démo : fabrication locale
  const mine = local || remote || {}
  const [f, setF] = useState('all')
  const [rr, setRr] = useState('all')
  const [stt, setStt] = useState('all')
  const [sort, setSort] = useState<'album' | 'date'>('album')
  const [byRar, setByRar] = useState(false)
  const [q, setQ] = useState('')
  const [max, setMax] = useState(PAGE)
  const [open, setOpen] = useState<Card | null>(null)
  const dedis = useDedis(user?.uid)
  const [showDedi, setShowDedi] = useDediShow()
  const [signing, setSigning] = useState(false)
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
    if (DEMO || !db) return setLocal({ ...mine, op: (mine.op || 0) + 1 })
    setBusy(true); await updateDoc(doc(db, 'album', user!.uid), { op: increment(1) }).catch(() => {}); setBusy(false)
  }
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20e3); return () => clearInterval(t) }, [])
  // carte ouverte en grand : la page derrière ne défile plus
  useEffect(() => { if (!open) return; const b = document.body.style, o = b.overflow, t = b.touchAction; b.overflow = 'hidden'; b.touchAction = 'none'; return () => { b.overflow = o; b.touchAction = t } }, [!!open])
  const ord = new Map(pool.map((x, i) => [x.id, i])), when = mine.t || {}
  const list = pool.filter(x => inCat(x, f) && (rr === 'all' || x.tier === rr) && (stt === 'all' || (stt === 'own' ? c[x.id] : stt === 'miss' ? !c[x.id] : (c[x.id] || 0) > 1)) && (!q || x.name.toLowerCase().includes(q.toLowerCase()) || (x.team || '').toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (byRar ? RAR_ORDER.indexOf(a.tier) - RAR_ORDER.indexOf(b.tier) : 0)
      || (sort === 'date' ? (when[b.id] || (c[b.id] ? 1 : 0)) - (when[a.id] || (c[a.id] ? 1 : 0)) : 0)
      || CAT_RANK(a) - CAT_RANK(b) || (sort === 'album' ? RAR_ORDER.indexOf(a.tier) - RAR_ORDER.indexOf(b.tier) : 0) || Number(!!a.out) - Number(!!b.out) || ord.get(a.id)! - ord.get(b.id)!)
  const tiers = RAR_ORDER.map(r => { const all = pool.filter(x => x.tier === r); return { r, n: all.length, own: all.filter(x => c[x.id]).length } })

  if (!user) return <MembersOnly what="L'album de cartes CBTV (10 boosters offerts à l'inscription)" />

  const ranger = () => { const t = Math.max(...(mine.last || []).map(l => l.at), Date.now()); localStorage.setItem(seenKey, String(t)); setSeen(t); setReveal(null) }

  const tabs = <div className="chips abtabs">{([['album', 'Mon album'], ['hf', 'Hauts faits'], ['echanges', 'Échanges et dons']] as const).map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}{k === 'echanges' && badge ? <em className="cnt">{badge}</em> : null}</button>)}</div>
  if (view === 'echanges') return <div className="album">{tabs}<AlbumTrade mine={mine} cards={cards} byId={byId} /></div>
  if (view === 'hf') return <div className="album">{tabs}<p className="note">Les paliers se débloquent quand tu ouvres tes boosters, échanges et donnes des cartes : chacun rapporte des points Commu, et certains des boosters offerts.</p><Achievements mine={{ ...mine, c }} pool={pool} /></div>
  return (
    <div className="album">
      {tabs}
      <div className="card abhead">
        <div className="abring" style={{ ['--p' as string]: (total ? owned / total * 100 : 0) + '%' }}><b>{owned}</b><small>/ {total}</small></div>
        <div className="abt">
          <b>Mon album</b>
          <small>{Math.round(total ? owned / total * 100 : 0)} % complété{mine.pending ? ` · ${mine.pending} carte${mine.pending > 1 ? 's' : ''} en attente` : ''}</small>
          <div className="abtiers">{tiers.filter(t => t.n).map(t => <span key={t.r} style={{ ['--rc' as string]: RAR[t.r].color }} title={RAR[t.r].label}><i />{t.own}/{t.n}</span>)}</div>
        </div>
      </div>

      <BoosterBox left={left} onOpen={openOne} pending={mine.pending} now={now} />

      {(() => { const nl = [...(reveal?.logs || []), ...fresh.sort((x, y) => y.at - x.at)]; return nl.length ? (
        <Section title={reveal ? (left ? `Booster ouvert · encore ${left} à ouvrir` : 'Booster ouvert') : 'Nouvelles cartes'} more={<button className="mini" onClick={ranger}>Ranger</button>}>
          <div className="agrid fresh" key={reveal?.k || 0}>{nl.slice(0, 20).map((l, i) => { const x = byId.get(l.id); return x ? <div key={l.id + l.at + i} className="flip" style={{ animationDelay: Math.min(i, 5) * 0.12 + 's' }}><CardView c={x} n={c[x.id] || 1} dedi={dd(x.id)} onClick={() => setOpen(x)} /><small className={l.how ? 'new gift' : l.dup ? 'dup' : 'new'}>{logLabel(l, RAR[x.tier].val)}</small>{l.msg ? <small className="dup">« {l.msg} »</small> : null}</div> : null })}</div>
        </Section>
      ) : null })()}

      {!data ? <p className="note">Les joueurs pro et les équipes arrivent dès que le classement Aligulac est branché. En attendant, l'équipe CBTV, le Panthéon et les cartes StarCraft II sont déjà là.</p> : null}

      <div className="abtools">
        <div className="chips">{CATS.filter(([k]) => k === 'all' || pool.some(x => inCat(x, k))).map(([k, l]) => { const all = pool.filter(x => inCat(x, k)); return <button key={k} className={f === k ? 'on' : ''} onClick={() => { setF(k); setMax(PAGE) }}>{l}{k !== 'all' ? <em className="cnt">{all.filter(x => c[x.id]).length}/{all.length}</em> : null}</button> })}</div>
        <input value={q} onChange={e => { setQ(e.target.value); setMax(PAGE) }} placeholder="Chercher un joueur, une équipe…" aria-label="Chercher une carte" />
        <div className="abfil">
          <div className="seg2">{STATUS.map(([k, l]) => <button key={k} className={stt === k ? 'on' : ''} onClick={() => { setStt(k); setMax(PAGE) }}>{l}</button>)}</div>
          <Pick label="Rareté" value={rr} onChange={v => { setRr(v); setMax(PAGE) }} options={[['all', 'Toutes les raretés'], ...RAR_ORDER.map(r => [r, RAR[r].label] as [string, string])]} />
        </div>
        <div className="abfil">
          <span className="abl">Trier</span>
          <Pick label="Tri" value={sort} onChange={v => setSort(v)} options={[['album', 'Ordre de l\'album'], ['date', 'Date d\'ajout']]} />
          <button className={'abchk' + (byRar ? ' on' : '')} onClick={() => setByRar(!byRar)} aria-pressed={byRar}><i />Par rareté</button>
          {Object.keys(dedis).length ? <button className={'abchk' + (showDedi ? ' on' : '')} onClick={() => setShowDedi(!showDedi)} aria-pressed={showDedi}><i />Dédicaces</button> : null}
        </div>
      </div>
      {list.length ? (sort === 'album' && !byRar ? (
        // sous-parties : catégorie, puis rareté
        <div className="agroups">{groupsOf(list.slice(0, max)).map(g => {
          const all = list.filter(x => CAT_NAME(x) === g.cat && x.tier === g.tier)
          return <div key={g.cat + g.tier} className="agroup"><h4 style={{ ['--rc' as string]: RAR[g.tier].color }}><i />{f === 'all' ? g.cat + ' · ' : ''}{RAR[g.tier].label}s<small>{all.filter(x => c[x.id]).length}/{all.length}</small></h4><div className="agrid">{g.items.map(x => <CardView key={x.id} c={x} n={c[x.id] || 0} dedi={dd(x.id)} onClick={() => setOpen(x)} />)}</div></div>
        })}</div>
      ) : <div className="agrid">{list.slice(0, max).map(x => <CardView key={x.id} c={x} n={c[x.id] || 0} dedi={dd(x.id)} onClick={() => setOpen(x)} />)}</div>) : <Empty>Aucune carte ici.</Empty>}
      {list.length > max ? <MoreOnScroll key={max} onMore={() => setMax(m => m + PAGE)} /> : null}

      <Section title="Gagner des cartes">
        <div className="card pad rules">
          {[['Première connexion', '10 boosters offerts'], ['Ouvrir l\'app (connecté)', `1 booster de ${PACKS.size} cartes à minuit, 1 à midi`], ['Absent ?', 'Les boosters s\'additionnent jusqu\'à 10'], ['Échanges et dons', 'Échange tes doubles avec les autres membres'], ['Expérience', `Chaque nouvelle carte rapporte des points Commu (de ${XP.unc} à ${XP.myth} selon la rareté), chaque booster ${XP_BOOSTER} pts`], ['Hauts faits', 'Des paliers à débloquer : points et boosters offerts']].map(([a, b]) => <div key={a} className="arow"><span><b>{a}</b></span><em>{b}</em></div>)}
          <p className="note">Tirage : {RAR_ORDER.map(r => `${RAR[r].label} ${String(Math.round(DROP[r] * 1000) / 10).replace('.', ',')} %`).join(' · ')}. Les cartes ne s'obtiennent qu'en ouvrant des boosters. Joueurs : le top 100 Aligulac du moment (top 10 légendaire, 11 à 25 épique, 26 à 50 rare, 51 à 100 peu commune). Tes doubles servent aux échanges et aux dons.</p>
        </div>
      </Section>

      {open ? (
        <div className="modal" role="dialog" aria-modal="true" aria-label={open.name} onClick={() => setOpen(null)}>
          <div className="card acmod" onClick={e => e.stopPropagation()}>
            <button className="mini ic evx" onClick={() => setOpen(null)} aria-label="Fermer"><IClose /></button>
            <HoloCard c={open} n={c[open.id] || 0} dedi={dedis[open.id]} />
            {c[open.id] ? <button className="btn ghost dedib" onClick={() => setSigning(true)}>{dedis[open.id] ? 'Modifier la dédicace' : 'Dédicacer'}</button> : null}
            <p className="note">{c[open.id] ? `Tu l'as en ${c[open.id]} exemplaire${c[open.id] > 1 ? 's' : ''}.` : 'Pas encore dans ton album.'}{open.rating ? ` Cote Aligulac : ${Math.round(open.rating * 1000 + 1000)}.` : ''}</p>
            {open.by ? <small className="fine">{open.src ? <a href={open.src} target="_blank" rel="noopener">{open.by}</a> : open.by}</small> : null}
            {open.kind === 'p' && !DEMO ? <a className="mini" href={`https://aligulac.com/players/${open.id.slice(1)}/`} target="_blank" rel="noopener">Fiche Aligulac</a> : null}
          </div>
        </div>
      ) : null}
      {open && signing ? <SignPad card={<CardView c={open} n={c[open.id] || 0} big />} initial={dedis[open.id]} onClose={() => setSigning(false)} onSave={v => saveDedi(user.uid, open.id, v)} /> : null}
      <p className="fine">Classement des joueurs : <a href="https://aligulac.com" target="_blank" rel="noopener">Aligulac</a>, mis à jour chaque semaine.</p>
    </div>
  )
}
