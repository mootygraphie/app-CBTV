// Les 5 jauges de contreparties côte à côte, avec un curseur pour simuler la collecte
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCagnotte, DEMO } from '../lib/data'
import { DEMO_CAGNOTTE } from '../lib/demo'
import Jauge, { JAUGES, setJaugeDemo, useJaugeKind } from '../components/Jauge'

export default function Jauges() {
  const live = useCagnotte()
  const base = live.paliers?.length ? live : DEMO_CAGNOTTE
  const [raised, setRaised] = useState(base.raised)
  const cur = useJaugeKind(base)
  const c = { ...base, raised }
  const max = Math.max(base.goal, base.paliers?.at(-1)?.at || 0) * 1.1
  return (
    <div className="page jgpage">
      <h1 className="ti">Jauges de contreparties</h1>
      <p className="lead">Cinq façons de montrer la collecte d'un marathon. Bouge le curseur ou simule un don pour voir chaque jauge se remplir, puis choisis ta préférée.</p>
      <div className="card pad jgsim">
        <label><span>Collecte simulée : <b>{Math.round(raised).toLocaleString('fr-FR')} €</b></span>
          <input type="range" min={0} max={Math.round(max)} value={raised} onChange={e => setRaised(+e.target.value)} /></label>
        <div className="jgsimb">
          <button className="btn" onClick={() => setRaised(r => r + 25)}>Simuler un don de 25 €</button>
          <button className="mini" onClick={() => setRaised(base.raised)}>Revenir au montant réel</button>
        </div>
      </div>
      <div className="jggrid">
        {JAUGES.map(([k, t, d]) => (
          <div key={k} className={'card pad jgcard' + (cur === k ? ' on' : '')}>
            <div className="jgct"><b>{t}</b>{cur === k ? <em>Choisie</em> : null}</div>
            <p className="note">{d}</p>
            <Jauge c={c} kind={k} fete={k === 'echelle'} />
            {DEMO ? <button className={cur === k ? 'btn' : 'mini'} onClick={() => setJaugeDemo(k)}>{cur === k ? 'Celle-ci est choisie' : 'Choisir celle-ci'}</button> : null}
          </div>
        ))}
      </div>
      {!DEMO ? <p className="note">La forme de la jauge se choisit dans <Link to="/admin/cagnotte">Admin &gt; Cagnotte</Link>.</p> : null}
    </div>
  )
}
