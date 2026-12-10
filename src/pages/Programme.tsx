import { useState } from 'react'
import { useSchedule, ago } from '../lib/data'
import { useResults, useNoSpoil, RACES, type Result } from '../lib/game'
import { Empty, ScheduleRow } from '../components/UI'
import { IExt } from '../components/Icons'

function ResultRow({ r, hide }: { r: Result; hide: boolean }) {
  const [show, setShow] = useState(false)
  const masked = hide && !show
  const w1 = r.s1 > r.s2
  return (
    <div className="rrow">
      <div className="rev"><b>{r.event}</b><small>{r.round} · {ago(r.when)}</small></div>
      <div className="rmatch">
        <span className={'rp' + (!masked && w1 ? ' w' : '')}><i className={'race r' + r.r1} title={RACES[r.r1]}>{r.r1}</i>{r.p1}</span>
        <button className={'rsc' + (masked ? ' masked' : '')} onClick={() => setShow(!show)} aria-label={masked ? 'Afficher le score' : 'Score'}>
          {masked ? 'Score caché' : `${r.s1} – ${r.s2}`}
        </button>
        <span className={'rp r' + (!masked && !w1 ? ' w' : '')}>{r.p2}<i className={'race r' + r.r2} title={RACES[r.r2]}>{r.r2}</i></span>
      </div>
      {r.vod ? <a className="mini" href={r.vod} target="_blank" rel="noopener">Revoir <IExt /></a> : null}
    </div>
  )
}

export default function Programme() {
  const { items, ready } = useSchedule()
  const { items: results } = useResults()
  const [noSpoil, setNoSpoil] = useNoSpoil()
  const [f, setF] = useState<'all' | 'cast' | 'potes' | 'res'>('all')
  const list = items.filter(e => f === 'all' || e.kind === f)
  const days: Record<string, typeof list> = {}
  list.forEach(e => { const k = new Date(e.when).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); (days[k] ||= []).push(e) })
  return (
    <div className="page">
      <h1 className="ti">Programme</h1>
      <p className="lead">Les prochains casts, les épisodes et les derniers résultats. « Rappel » ajoute le live à ton agenda, avec une alerte 15 min avant.</p>
      <div className="chips">
        {([['all', 'À venir'], ['cast', 'Casts'], ['potes', 'Potes Casters'], ['res', 'Résultats']] as const).map(([k, l]) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}</button>)}
      </div>
      {f === 'res' ? (<>
        <label className="card setr spoil"><div><b>Mode sans spoil</b><small>Les scores restent cachés tant que tu ne touches pas « Score caché ».</small></div>
          <button className={'tgl' + (noSpoil ? ' on' : '')} onClick={() => setNoSpoil(!noSpoil)} aria-pressed={noSpoil} aria-label="Mode sans spoil" /></label>
        {results.length ? <div className="card rlist">{results.map(r => <ResultRow key={r.id} r={r} hide={noSpoil} />)}</div> : <Empty>Les résultats des matchs castés apparaîtront ici.</Empty>}
      </>) : Object.keys(days).length ? Object.entries(days).map(([d, es]) => (
        <section key={d} className="sec"><div className="sh"><h2 className="cap">{d}</h2></div><div className="card slist">{es.map(e => <ScheduleRow key={e.id} e={e} />)}</div></section>
      )) : <Empty>{ready ? 'Rien de prévu pour le moment.' : 'Chargement…'}</Empty>}
    </div>
  )
}
