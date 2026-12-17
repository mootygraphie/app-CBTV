// Panneau d'essai des 3 effets proposés (uniquement dans l'artefact dédié, VITE_UXTEST=1)
import { useState } from 'react'
import { setUx, useUx } from '../lib/ux'
import { celebrate } from '../lib/celebrate'

const FX = [
  ['fete', '🎉 Confettis et récompenses', 'Au quiz trouvé ou au booster ouvert'],
  ['dockfx', '🔴 Bouton Live qui pulse', 'Quand quelqu\'un est en live'],
  ['fond', '🌌 Fond animé', 'Halos de couleur derrière l\'app'],
] as const

function Row({ id, t, d }: { id: 'fete' | 'dockfx' | 'fond'; t: string; d: string }) {
  const on = useUx(id)
  return (
    <div className="fxr">
      <span><b>{t}</b><small>{d}</small></span>
      <button className={'tgl sm' + (on ? ' on' : '')} aria-pressed={on} aria-label={t} onClick={() => setUx(id, !on)} />
    </div>
  )
}

export default function FxTest() {
  const [open, setOpen] = useState(true)
  const fete = useUx('fete')
  return (
    <div className={'fxtest' + (open ? ' open' : '')}>
      <button className="fxh" onClick={() => setOpen(!open)}>{open ? 'Effets à tester ▾' : 'Effets ▴'}</button>
      {open ? (<>
        {FX.map(([id, t, d]) => <Row key={id} id={id} t={t} d={d} />)}
        <div className="fxb">
          <button className="btn sm" disabled={!fete} onClick={() => celebrate('+15 pts')}>Rejouer : quiz trouvé</button>
          <button className="mini" disabled={!fete} onClick={() => celebrate('Booster ouvert !', false)}>Petit effet</button>
        </div>
        <small className="fxn">Tu peux aussi répondre au quiz (Commu › Jouer) ou ouvrir un booster (Album).</small>
      </>) : null}
    </div>
  )
}
