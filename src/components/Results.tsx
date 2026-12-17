import { useMemo, useState } from 'react'
import { ago } from '../lib/data'
import { RACES, useRevealed, type Result } from '../lib/game'

/* ---------- découpe « Tournoi · phase · étape » à partir du nom Aligulac ---------- */
const STAGE_RE = /^(.*?)\s((?:(?:Main Event|Open Bracket|Stage \d+|Playoffs|Group Stage)\s)*(?:(?:Group [A-Z]|Wildcard)(?:\sRound \d+)?|(?:UB|LB)\s(?:Ro\d+|Finals?|Round \d+)|Ro\d+|(?:Grand )?Finals?))$/
const RO: Record<string, string> = { '64': 'Tour de 64', '32': 'Seizièmes', '16': 'Huitièmes', '8': 'Quarts', '4': 'Demies', '2': 'Finale' }

export type Step = { key: string; label: string; phase: string; rank: number; items: (Result & { tour: string })[] }
export type Comp = { name: string; last: number; steps: Step[]; ids: string[] }

function parse(r: Result) {
  let name = r.event, stage = ''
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

/* ---------- carte d'un match ---------- */
function MatchCard({ r, masked, onTap, tour }: { r: Result; masked: boolean; onTap: () => void; tour?: string }) {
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

function CompHead({ c, noSpoil, allShown, setAll, extra }: { c: Comp; noSpoil: boolean; allShown: boolean; setAll: (on: boolean) => void; extra?: React.ReactNode }) {
  const n = c.ids.length
  return (
    <div className="rchd">
      <div><b>{c.name}</b><small>{n} match{n > 1 ? 's' : ''} · {ago(c.last)}</small></div>
      {extra}
      {noSpoil ? <button className="mini" onClick={e => { e.stopPropagation(); setAll(!allShown) }}>{allShown ? 'Recacher' : 'Tout dévoiler'}</button> : null}
    </div>
  )
}

export type ResView = 'onglets' | 'tableau' | 'fil'
export const RES_VIEWS: [ResView, string, string][] = [
  ['onglets', 'Onglets', 'Un bloc par tournoi, une étape à la fois (groupes, quarts, demies, finale…). Les étapes suivantes ne se voient pas tant qu\'on ne clique pas.'],
  ['tableau', 'Tableau', 'Chaque tournoi en colonnes, des groupes à la finale, façon arbre de tournoi. On fait glisser de gauche à droite.'],
  ['fil', 'Fil', 'Les tournois en accordéon, le plus récent ouvert. Chaque étape en rangée de cartes qu\'on fait glisser.'],
]

export function Results({ results, noSpoil, view }: { results: Result[]; noSpoil: boolean; view: ResView }) {
  const comps = useMemo(() => groupResults(results), [results])
  const [isShown, reveal] = useRevealed()
  const [tab, setTab] = useState<Record<string, string>>({})
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const masked = (id: string) => noSpoil && !isShown(id)
  const card = (r: Step['items'][number]) => <MatchCard key={r.id} r={r} tour={r.tour} masked={masked(r.id)} onTap={() => noSpoil && reveal([r.id], masked(r.id))} />
  const head = (c: Comp, extra?: React.ReactNode) => <CompHead c={c} noSpoil={noSpoil} allShown={c.ids.every(isShown)} setAll={on => reveal(c.ids, on)} extra={extra} />
  const stepName = (s: Step, c: Comp) => (c.steps.some(x => x.phase && x.phase !== s.phase) && s.phase ? s.phase + ' · ' : '') + s.label

  if (view === 'tableau') return (
    <div className="rcomps tab">
      {comps.map(c => (
        <section key={c.name} className="card rcomp">
          {head(c)}
          <div className="rcols">
            {c.steps.map(s => (
              <div key={s.key} className="rcol"><h4>{stepName(s, c)}<span>{s.items.length}</span></h4>{s.items.map(card)}</div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )

  if (view === 'fil') return (
    <div className="rcomps fil">
      {comps.map((c, i) => {
        const o = open[c.name] ?? i === 0
        return (
          <section key={c.name} className={'card rcomp' + (o ? ' open' : '')}>
            <div className="racc" role="button" tabIndex={0} aria-expanded={o} onClick={() => setOpen({ ...open, [c.name]: !o })} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen({ ...open, [c.name]: !o }) } }}>
              {head(c, <i className="chev" aria-hidden="true" />)}
            </div>
            {o ? c.steps.map(s => (
              <div key={s.key} className="rstep"><h4>{stepName(s, c)}<span>{s.items.length}</span></h4><div className="rrail">{s.items.map(card)}</div></div>
            )) : null}
          </section>
        )
      })}
    </div>
  )

  return (
    <div className="rcomps ong">
      {comps.map(c => {
        const cur = c.steps.find(s => s.key === tab[c.name]) || c.steps[0]
        return (
          <section key={c.name} className="card rcomp">
            {head(c)}
            {c.steps.length > 1 ? (
              <div className="rtabs" role="tablist">
                {c.steps.map(s => <button key={s.key} role="tab" aria-selected={s === cur} className={s === cur ? 'on' : ''} onClick={() => setTab({ ...tab, [c.name]: s.key })}>{stepName(s, c)}<span>{s.items.length}</span></button>)}
              </div>
            ) : <h4 className="rone">{stepName(cur, c)}</h4>}
            <div className="mgrid">{cur.items.map(card)}</div>
          </section>
        )
      })}
    </div>
  )
}
