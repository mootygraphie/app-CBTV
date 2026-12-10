import { useState } from 'react'
import { useSchedule } from '../lib/data'
import { Empty, ScheduleRow } from '../components/UI'

export default function Programme() {
  const { items, ready } = useSchedule()
  const [f, setF] = useState<'all' | 'cast' | 'potes'>('all')
  const list = items.filter(e => f === 'all' || e.kind === f)
  const days: Record<string, typeof list> = {}
  list.forEach(e => { const k = new Date(e.when).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); (days[k] ||= []).push(e) })
  return (
    <div className="page">
      <h1 className="ti">Programme</h1>
      <p className="lead">Les prochains casts et épisodes. « Rappel » ajoute le live à ton agenda, avec une alerte 15 min avant.</p>
      <div className="chips">
        {([['all', 'Tout'], ['cast', 'Casts'], ['potes', 'Potes Casters']] as const).map(([k, l]) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}</button>)}
      </div>
      {Object.keys(days).length ? Object.entries(days).map(([d, es]) => (
        <section key={d} className="sec"><div className="sh"><h2 className="cap">{d}</h2></div><div className="card slist">{es.map(e => <ScheduleRow key={e.id} e={e} />)}</div></section>
      )) : <Empty>{ready ? 'Rien de prévu pour le moment.' : 'Chargement…'}</Empty>}
    </div>
  )
}
