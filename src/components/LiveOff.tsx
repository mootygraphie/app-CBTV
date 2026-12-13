import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSchedule, useVideos, useImg, fmtWhen, icsFor, type ScheduleItem } from '../lib/data'
import { UNIVERSES, type UniId } from '../lib/config'
import { IBell, ICal } from './Icons'
import { VideoCard } from './UI'
import { JySerai } from './Fun'

// Écran Live quand personne n'est en direct : affiche du prochain live avec compte à rebours,
// puis les 5 rendez-vous suivants aux couleurs des chaînes et un lien vers l'agenda.
export default function LiveOff() {
  const { items } = useSchedule()
  const now = Date.now()
  const next = items.filter(e => e.when > now).sort((a, b) => a.when - b.when)
  const { items: vids } = useVideos(12)
  return (
    <div className="page livep loff">
      <div className="offtag"><i />Personne en live pour l'instant</div>
      {next.length ? <Poster e={next[0]} /> : <p className="note">Aucun live prévu pour l'instant. Active les alertes pour être prévenu dès qu'une chaîne démarre.</p>}
      {next.length > 1 ? <h3 className="offh">Prochains rendez-vous</h3> : null}
      <ol className="agB">{next.slice(1, 6).map(x => {
        const w = fmtWhen(x.when), xu = uniOf(x)
        return (
          <li key={x.id + (x.occ || '')} className={'u-' + xu}>
            <span className="dot"><img src={photo(xu)} alt="" /></span>
            <div><small>{w.day} · {w.time}</small><b>{x.title}</b><em>{sub(x)}</em></div>
            <button className="mini ic" onClick={() => icsFor(x)} aria-label={`Ajouter ${x.title} à mon agenda`}><ICal /></button>
          </li>
        )
      })}</ol>
      <Link className="btn ghost agmore" to="/programme"><ICal />Voir tout l'agenda</Link>
      {!next.length ? <Link className="btn" to="/notifs/reglages"><IBell />Alertes de live</Link> : null}
      {vids.length ? <>
        <h3 className="offh">En attendant</h3>
        <div className="vgrid wide">{vids.slice(0, 6).map(v => <VideoCard key={v.id} v={v} />)}</div>
        <Link className="btn ghost agmore" to="/videos">Toutes les vidéos</Link>
      </> : null}
    </div>
  )
}

const uniOf = (e: ScheduleItem) => ((e.channel in UNIVERSES ? e.channel : 'cbtv') as UniId)
const photo = (id: string) => (id === 'cbtv' ? '/img/logo.jpg' : `/img/${id}.jpg`)
const pad = (n: number) => String(n).padStart(2, '0')
const nm = (c: string) => UNIVERSES[c as UniId]?.name || c
// « Chaîne · casters » sans répéter la chaîne quand c'est son propre live
const sub = (x: ScheduleItem) => { const u = uniOf(x); const o = x.casters.filter(c => c !== u); return UNIVERSES[u].name + (o.length ? ' · ' + o.map(nm).join(', ') : '') }
// Sans image d'événement : photo de la chaîne si c'est un caster, sinon du caster seul à l'antenne, sinon logo CBTV
const fallback = (e: ScheduleItem) => { const u = uniOf(e); return photo(u !== 'cbtv' ? u : e.casters.length === 1 ? e.casters[0] : 'cbtv') }

function useNow(ms = 1000) { const [n, setN] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t) }, [ms]); return n }

function Poster({ e }: { e: ScheduleItem }) {
  const u = uniOf(e)
  const img = useImg(e.img) || fallback(e)
  const d = Math.max(0, e.when - useNow()), J = Math.floor(d / 864e5), H = Math.floor(d / 36e5) % 24, M = Math.floor(d / 6e4) % 60, S = Math.floor(d / 1e3) % 60
  const w = fmtWhen(e.when)
  return (
    <div className={'poster u-' + u}>
      <span className="pimg" style={{ backgroundImage: `url(${img})` }} />
      <div className="pin">
        <span className={'uchip u-' + u}><img src={photo(u)} alt="" />{UNIVERSES[u].name}</span>
        <div className="pclock" role="timer" aria-label={`Dans ${J ? J + ' jours ' : ''}${H} heures ${M} minutes`}>
          {J ? <><b>{J}</b><i>j</i></> : null}<b>{pad(H)}</b><i>h</i><b>{pad(M)}</b><i>m</i>{J ? null : <b className="sec">{pad(S)}</b>}
        </div>
        <h2>{e.title}</h2>
        <p>{w.day} · {w.time}{e.casters.length ? ' · ' + e.casters.map(nm).join(', ') : ''}</p>
        <div className="row"><button className="btn" onClick={() => icsFor(e)}><ICal />Me rappeler</button><JySerai e={e} /><Link className="btn ghost" to="/notifs/reglages"><IBell />Alertes de live</Link></div>
      </div>
    </div>
  )
}
