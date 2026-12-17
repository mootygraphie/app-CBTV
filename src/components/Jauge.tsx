// Jauge de cagnotte avec contreparties (paliers) : ce qui est débloqué, ce qui manque avant le prochain
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Cagnotte } from '../lib/data'
import { celebrate } from '../lib/celebrate'
import { DEMO } from '../lib/data'

export type Palier = { at: number; label: string }
export const JAUGES = [
  ['thermo', 'Thermomètre', 'Un tube vertical qui se remplit, les contreparties en face des graduations.'],
  ['tour', 'Tour à étages', 'Un étage par contrepartie, empilés : chaque étage se remplit à son tour.'],
  ['barre', 'Barre à jalons', 'Une barre horizontale avec un jalon par contrepartie : la plus compacte.'],
  ['cadran', 'Cadran', 'Un compteur rond : au centre, ce qui manque avant la prochaine contrepartie.'],
  ['echelle', 'Échelle', 'La liste des contreparties : débloquées, en cours (avec sa barre), à venir.'],
] as const
export type JaugeKind = (typeof JAUGES)[number][0]
const KEY = 'cbtv-jauge'
export const jaugeOf = (c?: Cagnotte | null): JaugeKind => ((DEMO && localStorage.getItem(KEY)) || c?.jauge || 'echelle') as JaugeKind
export const setJaugeDemo = (k: JaugeKind) => { localStorage.setItem(KEY, k); dispatchEvent(new Event('cbtv-jauge')) }
export function useJaugeKind(c?: Cagnotte | null) {
  const [, f] = useState(0)
  useEffect(() => { const h = () => f(x => x + 1); addEventListener('cbtv-jauge', h); return () => removeEventListener('cbtv-jauge', h) }, [])
  return jaugeOf(c)
}

const eur = (n: number) => Math.round(n).toLocaleString('fr-FR') + ' €'
export function paliersOf(c?: Cagnotte | null) {
  const ps = [...(c?.paliers || [])].filter(p => p.at > 0 && p.label).sort((a, b) => a.at - b.at)
  const raised = c?.raised || 0
  const max = Math.max(c?.goal || 0, ps.at(-1)?.at || 0, 1)
  const done = ps.filter(p => p.at <= raised).length
  const next = ps[done]
  const prevAt = done ? ps[done - 1].at : 0
  const stepPct = next ? Math.min(100, ((raised - prevAt) / (next.at - prevAt)) * 100) : 100
  // chaque contrepartie a la même place sur la jauge (lisible même si deux paliers sont proches)
  const pos = (i: number) => ((i + 1) / ps.length) * 100
  const pct = ps.length ? Math.min(100, ((done + (next ? stepPct / 100 : 0)) / ps.length) * 100) : Math.min(100, (raised / max) * 100)
  return { ps, raised, max, done, next, prevAt, missing: next ? next.at - raised : 0, pct, stepPct, pos }
}

// fête quand un palier tombe pendant qu'on regarde (pas au chargement)
function useFete(done: number, ps: Palier[]) {
  const prev = useRef<number | null>(null)
  useEffect(() => {
    if (prev.current != null && done > prev.current) celebrate(`Contrepartie débloquée : ${ps[done - 1]?.label} !`)
    prev.current = done
  }, [done])
}

function Head({ s }: { s: ReturnType<typeof paliersOf> }) {
  return (
    <div className="jghead">
      {s.next ? <p className="jgnext">Plus que <b>{eur(s.missing)}</b> avant<span>{s.next.label}</span></p>
        : <p className="jgnext all">Toutes les contreparties sont débloquées !</p>}
      <small>{eur(s.raised)} récoltés{s.ps.length ? ` · ${s.done}/${s.ps.length} contreparties` : ''}</small>
    </div>
  )
}

export default function Jauge({ c, kind, fete = false }: { c: Cagnotte; kind?: JaugeKind; fete?: boolean }) {
  const k = useJaugeKind(c)
  const v = kind || k
  const s = paliersOf(c)
  useFete(fete ? s.done : 0, s.ps)
  if (!s.ps.length) return null
  return (
    <div className={'jg jg-' + v}>
      {v !== 'cadran' ? <Head s={s} /> : null}
      {v === 'thermo' ? (
        <div className="jgth">
          <div className="jgtube"><i style={{ height: s.pct + '%' }} /><span className="jgbulb" /></div>
          <div className="jgmarks">
            {s.ps.map((p, i) => <div key={i} className={'jgm' + (p.at <= s.raised ? ' ok' : i === s.done ? ' cur' : '')} style={{ bottom: s.pos(i) + '%' }}><b>{eur(p.at)}</b><span>{p.label}</span></div>)}
          </div>
        </div>
      ) : v === 'tour' ? (
        <div className="jgtw">
          {[...s.ps].reverse().map((p, j) => {
            const i = s.ps.length - 1 - j
            const lo = i ? s.ps[i - 1].at : 0
            const f = Math.max(0, Math.min(100, ((s.raised - lo) / (p.at - lo)) * 100))
            return <div key={i} className={'jgfl' + (f >= 100 ? ' ok' : f > 0 ? ' cur' : '')}><i style={{ width: f + '%' }} /><b>{eur(p.at)}</b><span>{p.label}</span>{f >= 100 ? <em>✓</em> : null}</div>
          })}
        </div>
      ) : v === 'barre' ? (
        <div className="jgbr">
          <div className="jgbar"><i style={{ width: s.pct + '%' }} />{s.ps.map((p, i) => <span key={i} className={'jgj' + (p.at <= s.raised ? ' ok' : i === s.done ? ' cur' : '')} style={{ left: s.pos(i) + '%' } as CSSProperties} title={`${eur(p.at)} : ${p.label}`}>{i + 1}</span>)}</div>
          <ol className="jgleg">{s.ps.map((p, i) => <li key={i} className={p.at <= s.raised ? 'ok' : i === s.done ? 'cur' : ''}><i>{i + 1}</i><b>{eur(p.at)}</b> {p.label}</li>)}</ol>
        </div>
      ) : v === 'cadran' ? (
        <div className="jgcd">
          <svg viewBox="0 0 200 200" aria-hidden="true">
            <circle className="tr" cx="100" cy="100" r="80" pathLength="100" />
            <circle className="fl" cx="100" cy="100" r="80" pathLength="100" style={{ strokeDasharray: `${s.pct * 0.75} 100` }} />
            {s.ps.map((p, i) => { const a = (135 + (s.pos(i) / 100) * 270) * Math.PI / 180; return <circle key={i} className={'tk' + (p.at <= s.raised ? ' ok' : '')} cx={100 + 80 * Math.cos(a)} cy={100 + 80 * Math.sin(a)} r="6" /> })}
          </svg>
          <div className="jgcin">{s.next ? <><small>Plus que</small><b>{eur(s.missing)}</b><span>{s.next.label}</span></> : <><b>Bravo !</b><span>Tout est débloqué</span></>}</div>
          <small className="jgcsub">{eur(s.raised)} · {s.done}/{s.ps.length} contreparties</small>
        </div>
      ) : (
        <ol className="jgec">
          {s.ps.map((p, i) => (
            <li key={i} className={p.at <= s.raised ? 'ok' : i === s.done ? 'cur' : 'lock'}>
              <i>{p.at <= s.raised ? '✓' : i === s.done ? '…' : '🔒'}</i>
              <div><b>{p.label}</b><small>{eur(p.at)}{i === s.done ? ` · encore ${eur(s.missing)}` : ''}</small>{i === s.done ? <span className="jgecb"><em style={{ width: s.stepPct + '%' }} /></span> : null}</div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

// version une ligne : sous le lecteur, dans les tuiles de cagnotte
export function JaugeMini({ c, onClick, fete }: { c: Cagnotte; onClick?: () => void; fete?: boolean }) {
  const s = paliersOf(c)
  useFete(fete ? s.done : 0, s.ps)
  if (!s.ps.length) return null
  const inner = (<>
      <span className="jgmb"><i style={{ width: s.stepPct + '%' }} /></span>
      {s.next ? <span className="jgmt">Plus que <b>{eur(s.missing)}</b> · {s.next.label}</span> : <span className="jgmt"><b>Toutes les contreparties débloquées !</b></span>}
      <small>{s.done}/{s.ps.length}</small>
    </>)
  return onClick ? <button className="jgmini" onClick={onClick} type="button">{inner}</button> : <span className="jgmini">{inner}</span>
}

// sous le live : la cagnotte en grand (barre large, paliers, bouton Donner)
export function JaugeLive({ c, onClick }: { c: Cagnotte; onClick?: () => void }) {
  const s = paliersOf(c)
  useFete(s.done, s.ps)
  if (!s.ps.length) return null
  return (
    <div className="jglive">
      <div className="jglh">
        <button type="button" className="jglt" onClick={onClick}><b>{c.title || 'Cagnotte'}</b><small>{eur(s.raised)} récoltés · {s.done}/{s.ps.length} contreparties</small></button>
        {c.url ? <a className="btn jglgo" href={c.url} target="_blank" rel="noopener">Donner</a> : null}
      </div>
      <div className="jglb" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.pct)} aria-label="Progression de la cagnotte">
        <i style={{ width: s.pct + '%' }} />
        {s.ps.map((p, i) => <span key={i} className={'jglk' + (i < s.done ? ' ok' : '')} style={{ left: s.pos(i) + '%' }} title={`${eur(p.at)} · ${p.label}`} />)}
      </div>
      <p className="jgln">{s.next ? <>Plus que <b>{eur(s.missing)}</b> pour débloquer <b>{s.next.label}</b></> : <b>Toutes les contreparties sont débloquées !</b>}</p>
    </div>
  )
}
