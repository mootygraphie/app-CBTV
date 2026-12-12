import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSchedule, useSite, useVideos, usePolls, fmtWhen, icsFor, ago, type ScheduleItem, type Video } from '../lib/data'
import { UNIVERSES, type UniId } from '../lib/config'
import { useAuth } from '../lib/auth'
import { useFollows } from '../lib/notifs'
import { ScheduleRow, VideoCard, usePlay } from './UI'
import { Leaderboard } from './Game'
import { PollCard, DiscordCard } from '../pages/Commu'
import { IBell, ICal, IPlay, IChat, ITrophy } from './Icons'

// Écran Live quand personne n'est en direct : 5 propositions (sélecteur visible dans la simulation)
const NAMES = ['Compte à rebours', 'Dernier live', 'Les chaînes en veille', 'Salle d\'attente', 'Programme TV']

export default function LiveOff() {
  const [v, setV] = useState(() => Number(localStorage.getItem('cbtv-off')) || 1)
  const pick = (n: number) => { setV(n); localStorage.setItem('cbtv-off', String(n)); window.scrollTo(0, 0) }
  return (
    <div className="page livep loff">
      {import.meta.env.VITE_PROTO === '1' ? (
        <div className="offpick" role="group" aria-label="Propositions">
          <small>Proposition</small>
          {NAMES.map((n, i) => <button key={n} className={v === i + 1 ? 'on' : ''} onClick={() => pick(i + 1)} title={n}>{i + 1}</button>)}
          <b>{NAMES[v - 1]}</b>
        </div>
      ) : null}
      {v === 1 ? <V1 /> : v === 2 ? <V2 /> : v === 3 ? <V3 /> : v === 4 ? <V4 /> : <V5 />}
    </div>
  )
}

function useNow(ms = 1000) { const [n, setN] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t) }, [ms]); return n }
function useNext() { const { items } = useSchedule(); const now = Date.now(); return items.filter(e => e.when > now).sort((a, b) => a.when - b.when) }
const uniOf = (e: ScheduleItem) => ((e.channel in UNIVERSES ? e.channel : 'cbtv') as UniId)
const photo = (id: string) => (id === 'cbtv' ? '/img/logo.jpg' : `/img/${id}.jpg`)
const pad = (n: number) => String(n).padStart(2, '0')

function Off({ children }: { children?: React.ReactNode }) {
  return <div className="offtag"><i />Personne en live pour l'instant{children}</div>
}

/* 1 · Compte à rebours jusqu'au prochain live */
function V1() {
  const next = useNext()
  const now = useNow()
  const e = next[0]
  if (!e) return <><Off /><p className="note">Aucun live prévu. Active les alertes pour être prévenu.</p></>
  const d = Math.max(0, e.when - now), H = Math.floor(d / 36e5), M = Math.floor(d / 6e4) % 60, S = Math.floor(d / 1e3) % 60
  const u = uniOf(e)
  return (
    <>
      <Off />
      <div className={'cdhero u-' + u}>
        <span className="cdbg" style={{ backgroundImage: `url(${photo(u)})` }} />
        <small className="cdk">Prochain live · {UNIVERSES[u].name}</small>
        <h2>{e.title}</h2>
        <div className="cdclock" aria-label={`Dans ${H} heures ${M} minutes`}>
          <span><b>{pad(H)}</b><small>h</small></span><i>:</i><span><b>{pad(M)}</b><small>min</small></span><i>:</i><span><b>{pad(S)}</b><small>s</small></span>
        </div>
        <p className="cdwhen">{fmtWhen(e.when).day} à {fmtWhen(e.when).time}{e.casters.length ? ' · avec ' + e.casters.map(c => UNIVERSES[c as UniId]?.name || c).join(', ') : ''}</p>
        <div className="row"><button className="btn" onClick={() => icsFor(e)}><ICal />Me rappeler</button><Link className="btn ghost" to="/notifs/reglages"><IBell />Alertes de live</Link></div>
      </div>
      <h3 className="offh">Ensuite</h3>
      <div className="card slist">{next.slice(1, 5).map(x => <ScheduleRow key={x.id} e={x} />)}</div>
    </>
  )
}

/* 2 · Le replay du dernier live en grand */
function V2() {
  const { items } = useVideos(40)
  const next = useNext()[0]
  const play = usePlay()
  const last = items.find(x => x.lane === 'lives') || items[0]
  const more = items.filter(x => x.id !== last?.id).slice(0, 6)
  return (
    <>
      <Off />
      {last ? (
        <button className="lastlive" onClick={() => play(last)}>
          <span className="llth" style={{ backgroundImage: `url(${last.thumb})` }}><span className="llplay"><IPlay /></span><em>Replay</em></span>
          <span className="llt"><small>Le dernier live · {ago(last.published)}</small><b>{last.title}</b></span>
        </button>
      ) : null}
      {next ? <div className={'nextstrip u-' + uniOf(next)}><span><small>Prochain live</small><b>{fmtWhen(next.when).day} · {fmtWhen(next.when).time}</b><em>{next.title}</em></span><button className="mini" onClick={() => icsFor(next)}><ICal />Rappel</button></div> : null}
      <h3 className="offh">En attendant</h3>
      <div className="vgrid">{more.map((x: Video) => <VideoCard key={x.id} v={x} />)}</div>
    </>
  )
}

/* 3 · Les 4 chaînes en veille, avec alerte par chaîne */
function V3() {
  const site = useSite()
  const next = useNext()
  const { user } = useAuth()
  const [f, tog] = useFollows(user?.uid)
  const rows = [{ id: 'cbtv', name: 'CBTV' }, ...site.casters.map(c => ({ id: c.id as string, name: c.name }))]
  return (
    <>
      <Off />
      <p className="offlead">Les 4 chaînes sont en veille. Choisis qui doit te prévenir dès que le live démarre.</p>
      <div className="sleep">
        {rows.map(r => {
          const n = next.find(e => e.channel === r.id || (r.id !== 'cbtv' && e.casters.includes(r.id as never)))
          const on = f.includes('live_' + r.id)
          return (
            <div key={r.id} className={'slp u-' + r.id}>
              <Link to={`/caster/${r.id}`} className="slpl">
                <span className="slph"><img src={photo(r.id)} alt="" /><i>z</i></span>
                <span className="slpt"><b>{r.name}</b><small>{n ? `${fmtWhen(n.when).day} · ${fmtWhen(n.when).time} · ${n.title}` : 'Pas de live prévu'}</small></span>
              </Link>
              <button className={'slpb' + (on ? ' on' : '')} onClick={() => tog('live_' + r.id)} aria-pressed={on}><IBell />{on ? 'Alerte activée' : 'M\'alerter'}</button>
            </div>
          )
        })}
      </div>
    </>
  )
}

/* 4 · Salle d'attente : la commu reste active entre deux lives */
function V4() {
  const next = useNext()[0]
  const polls = usePolls()
  const [t, setT] = useState<'vote' | 'top' | 'qg'>('vote')
  const now = useNow(60e3)
  const left = next ? next.when - now : 0
  return (
    <>
      {next ? (
        <div className={'wait u-' + uniOf(next)}>
          <span className="wpulse" />
          <span><small>Le live reprend {left < 864e5 ? `dans ${Math.floor(left / 36e5)} h ${pad(Math.floor(left / 6e4) % 60)}` : fmtWhen(next.when).day}</small><b>{next.title}</b></span>
          <button className="mini" onClick={() => icsFor(next)}><ICal /></button>
        </div>
      ) : <Off />}
      <div className="card waitbox">
        <div className="lpt" role="tablist">
          <button className={t === 'vote' ? 'on' : ''} onClick={() => setT('vote')}><ITrophy />Votes</button>
          <button className={t === 'top' ? 'on' : ''} onClick={() => setT('top')}><ITrophy />Classement</button>
          <button className={t === 'qg' ? 'on' : ''} onClick={() => setT('qg')}><IChat />Discord</button>
        </div>
        <div className="waitc">
          {t === 'vote' ? (polls[0] ? <PollCard p={polls[0]} /> : <p className="note">Pas de vote en cours.</p>)
            : t === 'top' ? <Leaderboard max={5} mini />
            : <><p className="note">Le chat du live dort, mais la commu discute sur Discord.</p><DiscordCard /></>}
        </div>
      </div>
      <p className="note">Le chat du live se rouvre automatiquement au prochain direct.</p>
    </>
  )
}

/* 5 · Programme façon guide TV, sur 7 jours */
function V5() {
  const next = useNext().filter(e => e.when < Date.now() + 7 * 864e5)
  const { items } = useVideos(12)
  const days = [...new Map(next.map(e => [fmtWhen(e.when).day, next.filter(x => fmtWhen(x.when).day === fmtWhen(e.when).day)])).entries()]
  return (
    <>
      <Off />
      <div className="tvg">
        <div className="tvnow"><i />Maintenant · hors antenne</div>
        {days.map(([d, l]) => (
          <div key={d} className="tvday">
            <h4>{d}</h4>
            {l.map(e => (
              <div key={e.id} className={'tvit u-' + uniOf(e)}>
                <span className="tvh">{fmtWhen(e.when).time}</span>
                <span className="tvb"><b>{e.title}</b><small>{UNIVERSES[uniOf(e)].name}{e.casters.length ? ' · ' + e.casters.map(c => UNIVERSES[c as UniId]?.name || c).join(', ') : ''}</small></span>
                <button className="mini ic" onClick={() => icsFor(e)} aria-label="Me rappeler"><IBell /></button>
              </div>
            ))}
          </div>
        ))}
        {!days.length ? <p className="note">Rien de prévu cette semaine.</p> : null}
      </div>
      <h3 className="offh">En attendant</h3>
      <div className="vrail">{items.slice(0, 6).map(x => <VideoCard key={x.id} v={x} />)}</div>
    </>
  )
}
