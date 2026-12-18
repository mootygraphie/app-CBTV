import { useMemo, useState } from 'react'
import { ago } from '../lib/data'
import { RACES, useRevealed, useResults, useNoSpoil, type Result } from '../lib/game'
import { Empty } from './UI'
import { IExt } from './Icons'

/* ---------- découpe « Tournoi · phase · étape » à partir du nom Aligulac ---------- */
const STAGE_RE = /^(.*?)\s((?:(?:Main Event|Open Bracket|Stage \d+|Playoffs|Group Stage)\s)*(?:(?:Group [A-Z]|Wildcard)(?:\sRound \d+)?|(?:UB|LB)\s(?:Ro\d+|Finals?|Round \d+)|Ro\d+|(?:Grand )?Finals?))$/
const RO: Record<string, string> = { '64': 'Tour de 64', '32': 'Seizièmes', '16': 'Huitièmes', '8': 'Quarts', '4': 'Demies', '2': 'Finale' }

export type Step = { key: string; label: string; phase: string; rank: number; items: (Result & { tour: string })[] }
export type Comp = { name: string; last: number; steps: Step[]; ids: string[] }

function parse(r: Result) {
  let name = r.event, stage = ''
  // matchs annexes (repêchage, petite finale) : Aligulac les nomme à part, on les range dans leur tournoi
  const x = r.event.match(/^(.*?)\s(?:(Playoffs)\s)?(Consolation Bracket(?:\s.*)?|(\w+) Place Match)$/)
  if (x) {
    const PL: Record<string, string> = { Third: '3e', Fifth: '5e', Seventh: '7e' }
    const pl = (t: string) => t.replace(/(\w+) Place Match/, (_, w) => `Match pour la ${PL[w] || w} place`)
    const label = x[3].startsWith('Consolation Bracket') ? ['Repêchage', pl(x[3].slice(20))].filter(Boolean).join(' · ') : pl(x[3])
    return { name: x[1], phase: x[2] ? 'Phase finale' : '', label, rank: (x[2] ? 800 : 300) + (/^Repêchage/.test(label) ? 40 : 78), tour: r.round || '' }
  }
  const m = r.event.match(STAGE_RE)
  if (m) { name = m[1]; stage = m[2] }
  if (r.round) stage = stage ? stage + ' ' + r.round : r.round
  let phase = '', pr = 3, s = stage
  const ph: string[] = []
  for (;;) {
    const p = s.match(/^(Main Event|Open Bracket|Stage (\d+)|Playoffs|Group Stage)\s/)
    if (!p) break
    if (p[1] === 'Open Bracket') { ph.push('Open bracket'); pr = 0 }
    else if (p[1] === 'Group Stage') { ph.push('Phase de groupes'); pr = Math.max(pr === 3 ? 1 : pr, 1) }
    else if (p[1] === 'Playoffs') { ph.push('Phase finale'); pr = 8 }
    else if (p[2]) { ph.push('Étape ' + p[2]); pr = 2 + +p[2] }
    s = s.slice(p[0].length)
  }
  phase = ph.filter(x => x !== 'Main Event').join(' · ')
  let label = s || 'Matchs', rank = 0, tour = ''
  let q: RegExpMatchArray | null
  if ((q = s.match(/^Group ([A-Z])(?:\sRound (\d+))?$/))) { label = 'Groupe ' + q[1]; rank = q[1].charCodeAt(0) - 64; tour = q[2] ? 'Tour ' + q[2] : '' }
  else if (s === 'Wildcard') { label = 'Wildcard'; rank = 0 }
  else if ((q = s.match(/^(UB|LB)\s(?:Ro(\d+)|(Finals?)|Round (\d+))$/))) {
    const lb = q[1] === 'LB'
    if (q[3]) { label = lb ? 'Finale loser' : 'Finale winner'; rank = lb ? 61 : 60 }
    else if (q[2]) { label = (lb ? 'Loser · ' : 'Winner · ') + (RO[q[2]] || 'Ro' + q[2]); rank = 30 - Math.log2(+q[2]) }
    else { label = 'Loser · Tour ' + q[4]; rank = 30 + +q[4] }
  }
  else if ((q = s.match(/^Ro(\d+)$/))) { label = RO[q[1]] || 'Ro' + q[1]; rank = 30 - Math.log2(+q[1]) }
  else if (/^Grand Finals?$/.test(s)) { label = 'Grande finale'; rank = 80 }
  else if (/^Finals?$/.test(s)) { label = 'Finale'; rank = 80 }
  else if (/finale/i.test(s)) { label = s; rank = /demi/i.test(s) ? 70 : /grande/i.test(s) ? 80 : 75 }
  return { name, phase, label, rank: pr * 100 + rank, tour }
}

export function groupResults(results: Result[]): Comp[] {
  const comps = new Map<string, Comp>()
  for (const r of results) {
    const p = parse(r)
    let c = comps.get(p.name)
    if (!c) comps.set(p.name, c = { name: p.name, last: 0, steps: [], ids: [] })
    c.last = Math.max(c.last, r.when); c.ids.push(r.id)
    const key = p.phase + '|' + p.label
    let st = c.steps.find(x => x.key === key)
    if (!st) c.steps.push(st = { key, label: p.label, phase: p.phase, rank: p.rank, items: [] })
    st.items.push({ ...r, tour: p.tour })
  }
  for (const c of comps.values()) {
    c.steps.sort((a, b) => a.rank - b.rank)
    c.steps.forEach(s => s.items.sort((a, b) => a.when - b.when || a.tour.localeCompare(b.tour, 'fr', { numeric: true }) || a.id.localeCompare(b.id, 'fr', { numeric: true })))
  }
  return [...comps.values()].sort((a, b) => b.last - a.last)
}

/* ---------- compétition (série) › édition : « WardiTV Mondays » › « #117 » ---------- */
export type Series = { name: string; last: number; n: number; eds: (Comp & { ed: string })[] }
export function editionOf(name: string) {
  let series = name, ed = ''
  const m = name.match(/^(.*?)\s((?:Weekly\s)?#\d+.*|Season\s\d+.*)$/)
  if (m) { series = m[1]; ed = m[2] }
  const y = series.match(/\s(20\d\d)\b/)
  if (y) { series = series.replace(y[0], '').trim(); ed = ed ? y[1] + ' · ' + ed : y[1] }
  ed = ed.replace(/Weekly\s/, '').replace(/Season (\d+)(?:\s\d+)?/, 'Saison $1')
  return { series, ed }
}
export function groupSeries(results: Result[]): Series[] {
  const out = new Map<string, Series>()
  for (const c of groupResults(results)) {
    const { series, ed } = editionOf(c.name)
    let s = out.get(series)
    if (!s) out.set(series, s = { name: series, last: 0, n: 0, eds: [] })
    s.eds.push({ ...c, ed: ed || c.name }); s.last = Math.max(s.last, c.last); s.n += c.ids.length
  }
  return [...out.values()].sort((a, b) => b.last - a.last)
}

/* ---------- carte d'un match ---------- */
export function MatchCard({ r, masked, onTap, tour }: { r: Result; masked: boolean; onTap: () => void; tour?: string }) {
  const w1 = r.s1 > r.s2, w2 = r.s2 > r.s1
  const Row = ({ p, rc, s, w }: { p: string; rc: string; s: number; w: boolean }) => (
    <span className={'mcp' + (!masked && w ? ' w' : '') + (!masked && !w ? ' l' : '')}>
      <i className={'race r' + rc} title={RACES[rc]}>{rc}</i><b>{p}</b><em>{masked ? '?' : s}</em>
    </span>
  )
  return (
    <button className={'mcard' + (masked ? ' masked' : '')} onClick={onTap} aria-label={masked ? `${r.p1} contre ${r.p2} : afficher le score` : `${r.p1} ${r.s1} – ${r.s2} ${r.p2}`}>
      {tour ? <small className="mct">{tour}</small> : null}
      <Row p={r.p1} rc={r.r1} s={r.s1} w={w1} />
      <Row p={r.p2} rc={r.r2} s={r.s2} w={w2} />
    </button>
  )
}

export const liquipedia = (name: string) => 'https://liquipedia.net/starcraft2/index.php?search=' + encodeURIComponent(name)

export function Results({ results, noSpoil }: { results: Result[]; noSpoil: boolean }) {
  const comps = useMemo(() => groupResults(results), [results])
  const [isShown, reveal] = useRevealed()
  const [tab, setTab] = useState<Record<string, string>>({})
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const masked = (id: string) => noSpoil && !isShown(id)
  const card = (r: Step['items'][number]) => <MatchCard key={r.id} r={r} tour={r.tour} masked={masked(r.id)} onTap={() => noSpoil && reveal([r.id], masked(r.id))} />
  const stepName = (s: Step, c: Comp) => (c.steps.some(x => x.phase && x.phase !== s.phase) && s.phase ? s.phase + ' · ' : '') + s.label

  return (
    <div className="rcomps">
      {comps.map(c => {
        const o = !!open[c.name], n = c.ids.length, allShown = c.ids.every(isShown)
        const toggle = () => setOpen({ ...open, [c.name]: !o })
        const cur = c.steps.find(s => s.key === tab[c.name]) || c.steps[0]
        return (
          <section key={c.name} className={'card rcomp' + (o ? ' open' : '')}>
            <div className="rchd" role="button" tabIndex={0} aria-expanded={o} onClick={toggle} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle() } }}>
              <div><b>{c.name}</b><small>{n} match{n > 1 ? 's' : ''} · {c.steps.length} étape{c.steps.length > 1 ? 's' : ''} · {ago(c.last)}</small></div>
              <a className="rlq" href={liquipedia(c.name)} target="_blank" rel="noopener" onClick={e => e.stopPropagation()} title="Voir le tournoi sur Liquipedia">Liquipedia <IExt /></a>
              <i className="chev" aria-hidden="true" />
            </div>
            {o ? (<div className="rbody">
              <div className="rbar">
                {c.steps.length > 1 ? (
                  <div className="rtabs" role="tablist">
                    {c.steps.map(s => <button key={s.key} role="tab" aria-selected={s === cur} className={s === cur ? 'on' : ''} onClick={() => setTab({ ...tab, [c.name]: s.key })}>{stepName(s, c)}<span>{s.items.length}</span></button>)}
                  </div>
                ) : <h4 className="rone">{stepName(cur, c)}</h4>}
                {noSpoil ? <button className="mini" onClick={() => reveal(c.ids, !allShown)}>{allShown ? 'Recacher' : 'Tout dévoiler'}</button> : null}
              </div>
              <div className={'mgrid' + (cur.items.length > 2 ? ' many' : '') + (cur.items.length > 4 ? ' two' : '')}>{cur.items.map(card)}</div>
              {cur.items.length > 2 ? <small className="rswipe" aria-hidden="true">Glisse pour voir les {cur.items.length} matchs <span>→</span></small> : null}
            </div>) : null}
          </section>
        )
      })}
    </div>
  )
}

// onglet Commu › Résultats
export function ResultsBody() {
  const { items: results } = useResults()
  const [noSpoil, setNoSpoil] = useNoSpoil()
  return (<>
    <label className="card setr spoil"><div><b>Mode sans spoil</b><small>Activé de base. Touche un match pour voir son score : il reste dévoilé à ta prochaine visite.</small></div>
      <button className={'tgl' + (noSpoil ? ' on' : '')} onClick={() => setNoSpoil(!noSpoil)} aria-pressed={noSpoil} aria-label="Mode sans spoil" /></label>
    {results.length ? <Results results={results} noSpoil={noSpoil} /> : <Empty>Les résultats des matchs castés apparaîtront ici.</Empty>}
  </>)
}

// accueil de l'app : les derniers matchs du tournoi le plus récent (sans spoil respecté)
export function LatestResults({ max = 4 }: { max?: number }) {
  const { items: results } = useResults()
  const [noSpoil] = useNoSpoil()
  const [isShown, reveal] = useRevealed()
  const comps = useMemo(() => groupResults(results), [results])
  const c = comps[0]
  if (!c) return <Empty>Les résultats des matchs castés apparaîtront ici.</Empty>
  const items = c.steps.flatMap(s => s.items.map(r => ({ ...r, tour: s.label + (r.tour ? ' · ' + r.tour : '') }))).sort((a, b) => b.when - a.when).slice(0, max)
  const masked = (id: string) => noSpoil && !isShown(id)
  return (
    <div className="card lres">
      <div className="lresh"><b>{c.name}</b><small>{ago(c.last)}{noSpoil ? ' · sans spoil : touche un match' : ''}</small></div>
      <div className="mgrid">{items.map(r => <MatchCard key={r.id} r={r} tour={r.tour} masked={masked(r.id)} onTap={() => noSpoil && reveal([r.id], masked(r.id))} />)}</div>
    </div>
  )
}
