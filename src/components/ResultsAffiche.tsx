// Commu › Résultats, design « Affiche » : compétition › édition › étapes, podium, photos de l'album
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { ago } from '../lib/data'
import { RACES, useDoc, useNoSpoil, useRevealed, type Result } from '../lib/game'
import { groupSeries, liquipedia, type Series, type Comp, type Step } from './Results'
import { IExt } from './Icons'
import { Empty } from './UI'

// photos des joueurs : celles de l'album (public/albumMedia), par pseudo
type MediaDoc = { id: string; p?: Record<string, { img: string; tag?: string }> }
const PhotoCtx = createContext<Record<string, string>>({})
function usePhotos() {
  const m = useDoc<MediaDoc>('public/albumMedia', null)
  return useMemo(() => { const o: Record<string, string> = {}; for (const e of Object.values(m?.p || {})) if (e.img && e.tag) o[e.tag.toLowerCase()] = e.img; return o }, [m])
}
type Ed = Series['eds'][number]
type M = Step['items'][number]
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`

/* ---------- niveaux d'étape : couleur et poids visuel ---------- */
type Tier = 'grp' | 'early' | 'qf' | 'sf' | 'f' | 'side'
const TIER: Record<Tier, { name: string; c: string }> = {
  grp: { name: 'Groupes', c: '#8d93b4' }, early: { name: 'Élimination', c: '#4f8cff' }, qf: { name: 'Quarts', c: '#2cc6d8' },
  sf: { name: 'Demies', c: '#a970ff' }, f: { name: 'Finale', c: '#f5c451' }, side: { name: 'Annexe', c: '#7d8299' },
}
function tierOf(s: Step): Tier {
  const l = s.label
  if (/Match pour la|Repêchage/.test(l)) return 'side'
  if (/Grande finale|^Finale$|Finale winner/.test(l)) return 'f'
  if (/Demies|Finale loser/.test(l)) return 'sf'
  if (/Quarts/.test(l)) return 'qf'
  if (/Huitièmes|Seizièmes|Tour de 64|Ro\d+|Loser|Winner/.test(l)) return 'early'
  return 'grp'
}
const W: Record<Tier, number> = { grp: 0, side: 1, early: 2, qf: 3, sf: 4, f: 6 }
const weight = (s: Step) => /3e place|Finale loser/.test(s.label) ? 5 : W[tierOf(s)]
const ordered = (series: Series[]): Series[] => series.map(x => ({ ...x, eds: x.eds.map(e => ({ ...e, steps: [...e.steps].sort((a, b) => weight(a) - weight(b) || a.rank - b.rank) })) }))
const stepName = (s: Step, c: Comp) => (c.steps.some(x => x.phase && x.phase !== s.phase) && s.phase ? s.phase + ' · ' : '') + s.label
const win = (m: M) => m.s1 > m.s2 ? { n: m.p1, r: m.r1 } : m.s2 > m.s1 ? { n: m.p2, r: m.r2 } : null
const lose = (m: M) => m.s1 > m.s2 ? { n: m.p2, r: m.r2 } : m.s2 > m.s1 ? { n: m.p1, r: m.r1 } : null

/* ---------- podium : finale, petite finale ou finale loser, sinon les perdants des demies ---------- */
type P = { n: string; r: string }
type Podium = { first: P; second: P; third: P[]; ids: string[] } | null
function podiumOf(c: Comp): Podium {
  const fin = c.steps.filter(s => tierOf(s) === 'f').sort((a, b) => b.rank - a.rank)[0]
  const fm = fin?.items[fin.items.length - 1]
  if (!fm || !win(fm)) return null
  const ids = [fm.id]
  const lb = c.steps.find(s => s.label === 'Finale loser'), p3 = c.steps.find(s => /3e place/.test(s.label))
  let third: P[] = []
  if (lb?.items.length) { const m = lb.items[lb.items.length - 1]; if (lose(m)) third = [lose(m)!]; ids.push(m.id) }
  else if (p3?.items.length) { const m = p3.items[0]; if (win(m)) third = [win(m)!]; ids.push(m.id) }
  else {
    const sf = c.steps.filter(s => tierOf(s) === 'sf' && !/Loser/.test(s.label)).flatMap(s => s.items)
    third = sf.map(lose).filter((x): x is P => !!x && x.n !== fm.p1 && x.n !== fm.p2); ids.push(...sf.map(m => m.id))
  }
  return { first: win(fm)!, second: lose(fm)!, third, ids }
}

/* ---------- logo de compétition : monogramme dans un dégradé propre à son nom ---------- */
function hue(s: string) { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360; return h }
const SKIP = /^(SC2Online|SC2|X|the|of|Cup|League)$/i
function mono(s: string) { const w = s.split(/\s+/).filter(x => !SKIP.test(x)); return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || s).slice(0, 2)).toUpperCase() }
function Logo({ s, size = 40 }: { s: string; size?: number }) {
  const h = hue(s)
  return <span className="lgo" style={{ width: size, height: size, fontSize: size * .36, background: `linear-gradient(135deg,hsl(${h} 70% 52%),hsl(${(h + 50) % 360} 65% 30%))` }} aria-hidden="true">{mono(s)}</span>
}

/* ---------- photo de joueur (album) ou médaillon de race ---------- */
function Av({ n, r, size = 32, hide }: { n: string; r: string; size?: number; hide?: boolean }) {
  const f = useContext(PhotoCtx)[n.toLowerCase()]
  if (hide) return <span className="lav hide" style={{ width: size, height: size }} aria-hidden="true">?</span>
  return f ? <img className={'lav r' + r} src={f} loading="lazy" referrerPolicy="no-referrer" alt="" style={{ width: size, height: size }} />
    : <span className={'lav mono r' + r} style={{ width: size, height: size, fontSize: size * .4 }} aria-hidden="true">{n.slice(0, 1).toUpperCase()}</span>
}

function useSpoil() {
  const [noSpoil] = useNoSpoil()
  const [isShown, reveal] = useRevealed()
  return { noSpoil, reveal, masked: (id: string) => noSpoil && !isShown(id), all: (ids: string[]) => !noSpoil || ids.every(isShown) }
}
type Sp = ReturnType<typeof useSpoil>
const tap = (sp: Sp, m: M) => () => sp.noSpoil && sp.reveal([m.id], sp.masked(m.id))
const RevealAll = ({ ids, sp }: { ids: string[]; sp: Sp }) => sp.noSpoil ? <button className="mini" onClick={() => sp.reveal(ids, !sp.all(ids))}>{sp.all(ids) ? 'Recacher' : 'Tout dévoiler'}</button> : null

/* ---------- formats de match ---------- */
// compact (groupes, premiers tours)
function Mini({ m, sp }: { m: M; sp: Sp }) {
  const k = sp.masked(m.id), w1 = m.s1 > m.s2, w2 = m.s2 > m.s1
  const L = ({ n, r, s, w }: { n: string; r: string; s: number; w: boolean }) => <span className={'mcp' + (!k && w ? ' w' : '') + (!k && !w ? ' l' : '')}><i className={'race r' + r} title={RACES[r]}>{r}</i><b>{n}</b><em>{k ? '?' : s}</em></span>
  return <button className={'mcard' + (k ? ' masked' : '')} onClick={tap(sp, m)}>{m.tour ? <small className="mct">{m.tour}</small> : null}<L n={m.p1} r={m.r1} s={m.s1} w={w1} /><L n={m.p2} r={m.r2} s={m.s2} w={w2} /></button>
}
// avec photos (quarts, demies)
function Pic({ m, sp }: { m: M; sp: Sp }) {
  const k = sp.masked(m.id), w1 = m.s1 > m.s2, w2 = m.s2 > m.s1
  const L = ({ n, r, s, w }: { n: string; r: string; s: number; w: boolean }) => <span className={'lpr' + (!k && w ? ' w' : '') + (!k && !w ? ' l' : '')}><Av n={n} r={r} size={30} /><b>{n}</b><em>{k ? '?' : s}</em></span>
  return <button className={'lpic' + (k ? ' masked' : '')} onClick={tap(sp, m)}><L n={m.p1} r={m.r1} s={m.s1} w={w1} /><L n={m.p2} r={m.r2} s={m.s2} w={w2} /></button>
}
// duel (finale)
function Duel({ m, sp, big }: { m: M; sp: Sp; big?: boolean }) {
  const k = sp.masked(m.id), w1 = !k && m.s1 > m.s2, w2 = !k && m.s2 > m.s1
  return (
    <button className={'lduel' + (big ? ' big' : '') + (k ? ' masked' : '')} onClick={tap(sp, m)} aria-label={k ? `Finale ${m.p1} contre ${m.p2} : afficher le score` : `${m.p1} ${m.s1} – ${m.s2} ${m.p2}`}>
      <span className={'ldp r' + m.r1 + (w1 ? ' w' : '') + (w2 ? ' l' : '')}><Av n={m.p1} r={m.r1} size={big ? 84 : 56} /><b>{m.p1}</b><small>{RACES[m.r1]}</small></span>
      <span className="ldsc">{k ? <><em>?</em><i>–</i><em>?</em></> : <><em className={w1 ? 'w' : ''}>{m.s1}</em><i>–</i><em className={w2 ? 'w' : ''}>{m.s2}</em></>}<small>{k ? 'Touche pour voir' : 'Finale'}</small></span>
      <span className={'ldp r' + m.r2 + (w2 ? ' w' : '') + (w1 ? ' l' : '')}><Av n={m.p2} r={m.r2} size={big ? 84 : 56} /><b>{m.p2}</b><small>{RACES[m.r2]}</small></span>
    </button>
  )
}
const ByTier = ({ t, m, sp }: { t: Tier; m: M; sp: Sp }) => t === 'f' ? <Duel m={m} sp={sp} /> : t === 'qf' || t === 'sf' ? <Pic m={m} sp={sp} /> : <Mini m={m} sp={sp} />

/* ---------- podium ---------- */
function PodiumView({ c, sp, kind = 'steps' }: { c: Comp; sp: Sp; kind?: 'steps' | 'row' | 'strip' }) {
  const p = podiumOf(c)
  if (!p) return <div className={'lpod none ' + kind}><span>🏁</span><small>Podium à venir : la finale n'est pas encore jouée.</small></div>
  const hide = !sp.all(p.ids)
  const Spot = ({ x, place }: { x: P; place: 1 | 2 | 3 }) => (
    <span className={'lspot p' + place}>
      <Av n={x.n} r={x.r} size={kind === 'steps' ? (place === 1 ? 72 : 56) : 40} hide={hide} />
      <b>{hide ? '???' : x.n}</b><i>{place === 1 ? '1er' : place === 2 ? '2e' : '3e'}</i>
    </span>
  )
  return (
    <div className={'lpod ' + kind + (hide ? ' hidden' : '')}>
      <div className="lpodr">
        <Spot x={p.second} place={2} /><Spot x={p.first} place={1} />{p.third.length ? p.third.map(t => <Spot key={t.n} x={t} place={3} />) : null}
      </div>
      {hide ? <button className="mini lpodb" onClick={() => sp.reveal(p.ids, true)}>🏆 Voir le podium</button> : sp.noSpoil ? <button className="mini lpodb ghost" onClick={() => sp.reveal(p.ids, false)}>Recacher</button> : null}
    </div>
  )
}

/* ---------- sélection de la compétition et de l'édition (partagée) ---------- */
function useSel(series: Series[]) {
  const [sel, setSel] = useState(series[0]?.eds[0]?.name || '')
  const s = series.find(x => x.eds.some(e => e.name === sel)) || series[0]
  const ed: Ed = s.eds.find(e => e.name === sel) || s.eds[0]
  return { s, ed, setSel, pickSeries: (x: Series) => setSel(x.eds[0].name) }
}
type Sel = ReturnType<typeof useSel>

// barre latérale ordinateur : logos + éditions dépliées
function Side({ series, sel }: { series: Series[]; sel: Sel }) {
  return (
    <aside className="card lside2">{series.map(x => (
      <div key={x.name} className={'lsg' + (x === sel.s ? ' on' : '')}>
        <button className="lsn" onClick={() => sel.pickSeries(x)}><Logo s={x.name} size={34} /><span><b>{x.name}</b><small>{plural(x.eds.length, 'édition')} · {ago(x.last)}</small></span></button>
        {x === sel.s && x.eds.length > 1 ? <div className="lses">{x.eds.map(e => <button key={e.name} className={'lse' + (e === sel.ed ? ' on' : '')} onClick={() => sel.setSel(e.name)}>{e.ed}<span>{e.ids.length}</span></button>)}</div> : null}
      </div>
    ))}</aside>
  )
}
const EdChips = ({ sel }: { sel: Sel }) => sel.s.eds.length > 1 ? <div className="ledc">{sel.s.eds.map(e => <button key={e.name} className={e === sel.ed ? 'on' : ''} onClick={() => sel.setSel(e.name)}><b>{e.ed}</b><small>{ago(e.last)}</small></button>)}</div> : null

// téléphone 1 : cartes de compétition qui défilent
function PickCards({ series, sel }: { series: Series[]; sel: Sel }) {
  return (<div className="lpick">
    <div className="lpcards">{series.map(x => (
      <button key={x.name} className={'lpc' + (x === sel.s ? ' on' : '')} onClick={() => sel.pickSeries(x)} style={{ ['--h' as string]: hue(x.name) }}>
        <Logo s={x.name} size={36} /><b>{x.name}</b><small>{ago(x.last)}</small>
      </button>
    ))}</div>
    <EdChips sel={sel} />
  </div>)
}
/* ---------- en-tête d'édition ---------- */
function Hero({ sel, sp, children, compact }: { sel: Sel; sp: Sp; children?: ReactNode; compact?: boolean }) {
  const { s, ed } = sel, h = hue(s.name)
  const races = ['T', 'Z', 'P'].map(r => [r, ed.steps.flatMap(x => x.items).reduce((n, m) => n + (m.r1 === r ? 1 : 0) + (m.r2 === r ? 1 : 0), 0)] as const)
  const tot = races.reduce((n, [, v]) => n + v, 0) || 1
  return (
    <section className={'lhero' + (compact ? ' compact' : '')} style={{ ['--h' as string]: h }}>
      <div className="lhbg pgen" aria-hidden="true"><i className="pglo" /></div>
      <div className="lhtx">
        <Logo s={s.name} size={compact ? 40 : 54} />
        <div><small>{s.name}</small><h2>{ed.ed}</h2><em>{plural(ed.ids.length, 'match')} · {plural(ed.steps.length, 'étape')} · {ago(ed.last)}</em>
          <span className="lraces" title="Races présentes">{races.map(([r, v]) => v ? <i key={r} className={'r' + r} style={{ flex: v / tot }} /> : null)}</span>
        </div>
      </div>
      <div className="lhact"><RevealAll ids={ed.ids} sp={sp} /><a className="rlq" href={liquipedia(ed.name)} target="_blank" rel="noopener">Liquipedia <IExt /></a></div>
      {children}
    </section>
  )
}
const TierTag = ({ s }: { s: Step }) => { const t = TIER[tierOf(s)]; return <span className="ltag" style={{ ['--c' as string]: t.c }}>{t.name}</span> }
const gridCls = (t: Tier, n: number) => 'rfgrid t-' + t + (n > 2 ? ' many' : '')

/* =====================================================================
   1 · Affiche : grande bannière + podium, étapes en frise de la finale au début
   ===================================================================== */
function Affiche({ series, sp }: { series: Series[]; sp: Sp }) {
  const sel = useSel(series), c = sel.ed
  const steps = [...c.steps].reverse()
  return (
    <div className="lnav">
      <Side series={series} sel={sel} />
      <div className="lmob"><PickCards series={series} sel={sel} /></div>
      <div className="lmainc">
        <Hero sel={sel} sp={sp}><PodiumView c={c} sp={sp} /></Hero>
        <div className="ltl">{steps.map(s => { const t = tierOf(s); return (
          <section key={s.key} className={'ltls t-' + t} style={{ ['--c' as string]: TIER[t].c }}>
            <h4><i className="rfdot" /><span>{stepName(s, c)}</span><TierTag s={s} /><small>{plural(s.items.length, 'match')}</small></h4>
            <div className={gridCls(t, s.items.length)}>{s.items.map(m => <ByTier key={m.id} t={t} m={m} sp={sp} />)}</div>
          </section>
        ) })}</div>
      </div>
    </div>
  )
}

export function ResultsAffiche({ results }: { results: Result[] }) {
  const series = useMemo(() => ordered(groupSeries(results)), [results])
  const photos = usePhotos()
  const sp = useSpoil()
  if (!series.length) return <Empty>Les résultats des matchs castés apparaîtront ici.</Empty>
  return <PhotoCtx.Provider value={photos}><Affiche series={series} sp={sp} /></PhotoCtx.Provider>
}
