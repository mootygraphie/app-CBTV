import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSchedule, fmtWhen, icsFor, type ScheduleItem } from '../lib/data'
import { UNIVERSES, type UniId } from '../lib/config'
import { IBell, ICal } from './Icons'

// Écran Live quand personne n'est en direct : compte à rebours vers le prochain live
// + agenda aux couleurs des chaînes. 5 déclinaisons (sélecteur visible dans la simulation).
const NAMES = ['Bloc couleur', 'Affiche', 'Anneau', 'Bandeau + jours', 'Tableau des départs']

export default function LiveOff() {
  const [v, setV] = useState(() => Math.min(5, Number(localStorage.getItem('cbtv-off2')) || 1))
  const pick = (n: number) => { setV(n); localStorage.setItem('cbtv-off2', String(n)); window.scrollTo(0, 0) }
  const next = useNext()
  const V = [A, B, C, D, E][v - 1]
  return (
    <div className="page livep loff">
      {import.meta.env.VITE_PROTO === '1' ? (
        <div className="offpick" role="group" aria-label="Propositions">
          <small>Version</small>
          {NAMES.map((n, i) => <button key={n} className={v === i + 1 ? 'on' : ''} onClick={() => pick(i + 1)} title={n}>{String.fromCharCode(65 + i)}</button>)}
          <b>{NAMES[v - 1]}</b>
        </div>
      ) : null}
      <div className="offtag"><i />Personne en live pour l'instant</div>
      {next.length ? <V next={next} /> : <p className="note">Aucun live prévu. Active les alertes pour être prévenu.</p>}
    </div>
  )
}

type P = { next: ScheduleItem[] }

function useNow(ms = 1000) { const [n, setN] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t) }, [ms]); return n }
function useNext() { const { items } = useSchedule(); const now = Date.now(); return items.filter(e => e.when > now).sort((a, b) => a.when - b.when) }
const uniOf = (e: ScheduleItem) => ((e.channel in UNIVERSES ? e.channel : 'cbtv') as UniId)
const photo = (id: string) => (id === 'cbtv' ? '/img/logo.jpg' : `/img/${id}.jpg`)
const pad = (n: number) => String(n).padStart(2, '0')
const names = (e: ScheduleItem) => e.casters.map(c => UNIVERSES[c as UniId]?.name || c).join(', ')
// « Chaîne · casters » sans répéter la chaîne quand c'est son propre live
const sub = (x: ScheduleItem) => { const u = uniOf(x); const o = x.casters.filter(c => c !== u); return UNIVERSES[u].name + (o.length ? ' · ' + o.map(c => UNIVERSES[c as UniId]?.name || c).join(', ') : '') }
function useLeft(e: ScheduleItem) {
  const now = useNow()
  const d = Math.max(0, e.when - now)
  return { d, H: Math.floor(d / 36e5), M: Math.floor(d / 6e4) % 60, S: Math.floor(d / 1e3) % 60 }
}
const Actions = ({ e }: { e: ScheduleItem }) => (
  <div className="row"><button className="btn" onClick={() => icsFor(e)}><ICal />Me rappeler</button><Link className="btn ghost" to="/notifs/reglages"><IBell />Alertes de live</Link></div>
)
const Chip = ({ u }: { u: UniId }) => <span className={'uchip u-' + u}><img src={photo(u)} alt="" />{UNIVERSES[u].name}</span>

/* Légende des couleurs */
function Legend() {
  return <div className="ulegend">{(Object.keys(UNIVERSES) as UniId[]).map(u => <span key={u} className={'u-' + u}><i />{UNIVERSES[u].name}</span>)}</div>
}

/* A · Bloc couleur : la v1, agenda en lignes teintées à la couleur de la chaîne */
function A({ next }: P) {
  const e = next[0], u = uniOf(e), { H, M, S } = useLeft(e)
  return (
    <>
      <div className={'cdhero u-' + u}>
        <span className="cdbg" style={{ backgroundImage: `url(${photo(u)})` }} />
        <small className="cdk">Prochain live · {UNIVERSES[u].name}</small>
        <h2>{e.title}</h2>
        <div className="cdclock" aria-label={`Dans ${H} heures ${M} minutes`}>
          <span><b>{pad(H)}</b><small>h</small></span><i>:</i><span><b>{pad(M)}</b><small>min</small></span><i>:</i><span><b>{pad(S)}</b><small>s</small></span>
        </div>
        <p className="cdwhen">{fmtWhen(e.when).day} à {fmtWhen(e.when).time}{e.casters.length ? ' · avec ' + names(e) : ''}</p>
        <Actions e={e} />
      </div>
      <h3 className="offh">Ensuite</h3>
      <div className="agA">{next.slice(1, 6).map(x => {
        const w = fmtWhen(x.when), xu = uniOf(x)
        return (
          <div key={x.id} className={'agArow u-' + xu}>
            <span className="sw"><b>{w.time}</b><small>{w.day}</small></span>
            <span className="st"><b>{x.title}</b><small>{sub(x)}</small></span>
            <button className="mini ic" onClick={() => icsFor(x)} aria-label="Ajouter à mon agenda"><ICal /></button>
          </div>
        )
      })}</div>
      <Legend />
    </>
  )
}

/* B · Affiche : photo nette plein cadre, chiffres géants, agenda en frise verticale */
function B({ next }: P) {
  const e = next[0], u = uniOf(e), { H, M, S } = useLeft(e)
  return (
    <>
      <div className={'poster u-' + u}>
        <span className="pimg" style={{ backgroundImage: `url(${photo(u)})` }} />
        <div className="pin">
          <Chip u={u} />
          <div className="pclock"><b>{pad(H)}</b><i>h</i><b>{pad(M)}</b><i>m</i><b className="sec">{pad(S)}</b></div>
          <h2>{e.title}</h2>
          <p>{fmtWhen(e.when).day} · {fmtWhen(e.when).time}{e.casters.length ? ' · ' + names(e) : ''}</p>
          <Actions e={e} />
        </div>
      </div>
      <h3 className="offh">Ensuite</h3>
      <ol className="agB">{next.slice(1, 6).map(x => {
        const w = fmtWhen(x.when), xu = uniOf(x)
        return (
          <li key={x.id} className={'u-' + xu}>
            <span className="dot"><img src={photo(xu)} alt="" /></span>
            <div><small>{w.day} · {w.time}</small><b>{x.title}</b><em>{sub(x)}</em></div>
            <button className="mini ic" onClick={() => icsFor(x)} aria-label="Ajouter à mon agenda"><ICal /></button>
          </li>
        )
      })}</ol>
    </>
  )
}

/* C · Anneau : jauge circulaire sur 24 h, agenda en cartes qu'on fait glisser */
function C({ next }: P) {
  const e = next[0], u = uniOf(e), { d, H, M, S } = useLeft(e)
  const R = 92, L = 2 * Math.PI * R, p = Math.max(0, Math.min(1, 1 - d / 864e5))
  return (
    <>
      <div className={'ring u-' + u}>
        <svg viewBox="0 0 220 220" aria-hidden="true">
          <circle cx="110" cy="110" r={R} className="rbg" />
          <circle cx="110" cy="110" r={R} className="rfg" strokeDasharray={L} strokeDashoffset={L * (1 - p)} />
        </svg>
        <div className="rin">
          <img src={photo(u)} alt="" />
          <b>{H ? `${H}h${pad(M)}` : `${pad(M)}:${pad(S)}`}</b>
          <small>{H ? `${pad(S)} s` : 'avant le live'}</small>
        </div>
      </div>
      <div className={'ringtxt u-' + u}>
        <small className="cdk">Prochain live · {UNIVERSES[u].name}</small>
        <h2>{e.title}</h2>
        <p>{fmtWhen(e.when).day} à {fmtWhen(e.when).time}{e.casters.length ? ' · avec ' + names(e) : ''}</p>
        <Actions e={e} />
      </div>
      <h3 className="offh">Ensuite</h3>
      <div className="agC">{next.slice(1, 7).map(x => {
        const w = fmtWhen(x.when), xu = uniOf(x)
        return (
          <div key={x.id} className={'agCc u-' + xu}>
            <span className="top"><img src={photo(xu)} alt="" />{UNIVERSES[xu].name}</span>
            <b>{x.title}</b>
            <small>{w.day} · {w.time}</small>
            <button className="mini" onClick={() => icsFor(x)}><ICal />Rappel</button>
          </div>
        )
      })}</div>
    </>
  )
}

/* D · Bandeau compact + agenda par jour en pastilles de couleur */
function D({ next }: P) {
  const e = next[0], u = uniOf(e), { H, M, S } = useLeft(e)
  const days: { day: string; items: ScheduleItem[] }[] = []
  next.slice(1, 8).forEach(x => { const k = fmtWhen(x.when).day; const g = days.find(g => g.day === k); if (g) g.items.push(x); else days.push({ day: k, items: [x] }) })
  return (
    <>
      <div className={'strip u-' + u}>
        <img src={photo(u)} alt="" />
        <div className="sti"><small>Prochain live · {fmtWhen(e.when).day} {fmtWhen(e.when).time}</small><b>{e.title}</b></div>
        <div className="stc"><b>{pad(H)}:{pad(M)}</b><small>{pad(S)} s</small></div>
      </div>
      <div className={'stact u-' + u}><Actions e={e} /></div>
      <h3 className="offh">Cette semaine</h3>
      <Legend />
      <div className="agD">{days.map(g => (
        <section key={g.day}>
          <h4>{g.day}</h4>
          {g.items.map(x => {
            const xu = uniOf(x)
            return (
              <button key={x.id} className={'pill u-' + xu} onClick={() => icsFor(x)} aria-label={`Ajouter ${x.title} à mon agenda`}>
                <span className="t">{fmtWhen(x.when).time}</span>
                <span className="n"><b>{x.title}</b><small>{sub(x)}</small></span>
                <ICal />
              </button>
            )
          })}
        </section>
      ))}</div>
    </>
  )
}

/* E · Tableau des départs : chiffres façon panneau d'aéroport, agenda en grille avec colonne chaîne */
const Flip = ({ v }: { v: string }) => <span className="flip">{v.split('').map((c, i) => <i key={i}>{c}</i>)}</span>
function E({ next }: P) {
  const e = next[0], u = uniOf(e), { H, M, S } = useLeft(e)
  return (
    <>
      <div className={'board u-' + u}>
        <div className="bh"><small>Prochain départ</small><Chip u={u} /></div>
        <div className="bclock"><Flip v={pad(H)} /><em>:</em><Flip v={pad(M)} /><em>:</em><Flip v={pad(S)} /></div>
        <h2>{e.title}</h2>
        <p>{fmtWhen(e.when).day} à {fmtWhen(e.when).time}{e.casters.length ? ' · ' + names(e) : ''}</p>
        <Actions e={e} />
      </div>
      <h3 className="offh">Prochains départs</h3>
      <div className="agE">
        <div className="eh"><span>Heure</span><span>Chaîne</span><span>Programme</span></div>
        {next.slice(1, 7).map(x => {
          const w = fmtWhen(x.when), xu = uniOf(x)
          return (
            <button key={x.id} className={'er u-' + xu} onClick={() => icsFor(x)} aria-label={`Ajouter ${x.title} à mon agenda`}>
              <span className="t"><b>{w.time}</b><small>{w.day}</small></span>
              <span className="c">{UNIVERSES[xu].name}</span>
              <span className="p">{x.title}</span>
            </button>
          )
        })}
      </div>
    </>
  )
}
