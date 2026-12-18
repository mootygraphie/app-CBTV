import { useMemo, useState } from 'react'
import { JySerai } from '../components/Fun'
import { EventRail } from '../components/HomeFun'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useSchedule, useSite, isPast, ago, googleCal, icsFor, type ScheduleItem } from '../lib/data'
import { CASTERS, UNIVERSES, type UniId } from '../lib/config'
import { Empty } from '../components/UI'
import { IExt, ICal, IBell, IClose, IEdit } from '../components/Icons'
import { useUx } from '../lib/ux'
import { useAuth } from '../lib/auth'

const KIND: Record<string, string> = { cast: 'Cast', potes: 'Potes Casters', event: 'Événement', show: 'Émission' }
const DOW = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const dayKey = (t: number) => new Date(t).toDateString()
const hm = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const startOfWeek = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime() }
const uniOf = (e: ScheduleItem) => (e.channel in UNIVERSES ? e.channel : 'cbtv') as UniId

function EventSheet({ e, onClose }: { e: ScheduleItem; onClose: () => void }) {
  const u = UNIVERSES[uniOf(e)]
  const names = e.casters.map(c => CASTERS.find(x => x.id === c)?.name).filter(Boolean).join(', ')
  const d = new Date(e.when)
  const series = e.repeat === 'weekly' ? { ...e, occ: undefined } : e
  const { admin: isAdmin } = useAuth()
  const admin = isAdmin || import.meta.env.VITE_PROTO === '1'
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={e.title} onClick={onClose}>
      <div className="card evs" onClick={x => x.stopPropagation()} style={{ ['--acc' as string]: u.color }}>
        <button className="mini ic evx" onClick={onClose} aria-label="Fermer"><IClose /></button>
        <span className="tg">{KIND[e.kind] || 'Live'}{e.repeat === 'weekly' ? ' · chaque semaine' : ''}</span>
        <h3>{e.title}</h3>
        <p className="evw">{d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} · {hm(e.when)}</p>
        {e.dates && e.dates.length > 1 ? <div className="evdates"><small>{e.dates.length} dates</small>{e.dates.map(t => <span key={t} className={(t < Date.now() - 3 * 3600e3 ? 'past' : '') + (t === e.when ? ' nx' : '')}>{new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} · {hm(t)}</span>)}</div> : null}
        {names ? <p className="evc">Avec {names} · sur la chaîne {u.name}</p> : <p className="evc">Sur la chaîne {u.name}</p>}
        {e.desc ? <p className="evd">{e.desc}</p> : null}
        <div className="evb">
          <Link className="btn" to={`/live/${e.channel}`}>Aller au live</Link>
          {e.when > Date.now() ? <JySerai e={e} /> : null}
          {admin ? <Link className="btn ghost" to={`/admin/agenda?modifier=${e.id}`}><IEdit />Modifier</Link> : null}
          {e.link ? <a className="btn ghost" href={e.link} target="_blank" rel="noopener">{/liquipedia/.test(e.link) ? 'Liquipedia' : /discord/.test(e.link) ? 'Discord' : 'Infos'} <IExt /></a> : null}
        </div>
        <h4 className="cap">Ne rien rater</h4>
        <div className="evb">
          <a className="mini" href={googleCal(series)} target="_blank" rel="noopener"><ICal />Google Agenda{e.repeat === 'weekly' ? ' (chaque semaine)' : ''}</a>
          <button className="mini" onClick={() => icsFor(e)}><ICal />Apple / Outlook (.ics)</button>
          <Link className="mini" to="/notifs"><IBell />Rappel 15 min avant</Link>
        </div>
      </div>
    </div>
  )
}

export default function Programme() {
  const { items: all, ready } = useSchedule(62, 42)
  const site = useSite()
  const { view: pv, who: pw } = useParams()
  const oldRes = pv === 'resultats'
  const navP = useNavigate()
  const view = (pv === 'semaine' || pv === 'mois' ? pv : 'liste') as 'liste' | 'semaine' | 'mois'
  const who = pw || 'all'
  const goP = (v: string, w: string) => navP('/programme' + (v === 'liste' && w === 'all' ? '' : '/' + v + (w === 'all' ? '' : '/' + w)), { replace: true })
  const setView = (v: string) => goP(v, who)
  const setWho = (w: string) => goP(view, w)
  const [sel, setSel] = useState<ScheduleItem | null>(null)
  const [off, setOff] = useState(0)
  const today0 = new Date().setHours(0, 0, 0, 0)
  const listAll = all.filter(e => who === 'all' || e.channel === who || e.casters.includes(who as never))
  const list = listAll.filter(e => e.when >= today0) // liste : à partir d'aujourd'hui, ce qui est déjà passé aujourd'hui reste grisé

  const grp = useUx('agenda')
  const [days, setDays] = useState(14)
  const weekly = useMemo(() => { const m = new Map<string, ScheduleItem>(); list.forEach(e => { if (e.repeat === 'weekly' && !m.has(e.id)) m.set(e.id, e) }); return [...m.values()].sort((a, b) => (new Date(a.when).getDay() + 6) % 7 - (new Date(b.when).getDay() + 6) % 7 || hm(a.when).localeCompare(hm(b.when))) }, [list])
  const multi = useMemo(() => { const m = new Map<string, ScheduleItem>(); listAll.forEach(e => { if (e.dates && e.dates.length > 1 && e.dates[e.dates.length - 1] >= today0 && !m.has(e.id)) m.set(e.id, e) }); return [...m.values()].sort((a, b) => a.dates![0] - b.dates![0]) }, [listAll, today0])
  const oneDay = useMemo(() => { const m: Record<string, ScheduleItem[]> = {}; const lim = Date.now() + days * 864e5; list.filter(e => e.repeat !== 'weekly' && !(e.dates && e.dates.length > 1) && e.when >= today0 + 5 * 864e5 && e.when <= lim).forEach(e => (m[dayKey(e.when)] ||= []).push(e)); return m }, [list, days, today0])
  const hasMore = list.some(e => e.repeat !== 'weekly' && !(e.dates && e.dates.length > 1) && e.when > Date.now() + days * 864e5)
  const byDay = useMemo(() => { const m: Record<string, ScheduleItem[]> = {}; list.forEach(e => (m[dayKey(e.when)] ||= []).push(e)); return m }, [list])
  const byDayAll = useMemo(() => { const m: Record<string, ScheduleItem[]> = {}; listAll.forEach(e => (m[dayKey(e.when)] ||= []).push(e)); return m }, [listAll])
  const Ev = ({ e, compact }: { e: ScheduleItem; compact?: boolean }) => (
    <button className={'ev u-' + uniOf(e) + (compact ? ' c' : '') + (isPast(e) ? ' past' : '')} onClick={() => setSel(e)}>
      <b>{hm(e.when)}</b><span>{e.title}</span>{!compact && e.repeat === 'weekly' ? <em>hebdo</em> : null}
    </button>
  )

  const SRow = ({ e }: { e: ScheduleItem }) => (
    <button className={'srow u-' + uniOf(e) + (isPast(e) ? ' past' : '')} onClick={() => setSel(e)}>
      <span className="sw"><b>{hm(e.when)}</b><small>{isPast(e) ? 'Terminé' : KIND[e.kind] || 'Live'}</small></span>
      <span className="st"><b>{e.title}</b><small><span className="uch">{UNIVERSES[uniOf(e)].name}</span>{['', e.repeat === 'weekly' ? 'chaque semaine' : e.dates && e.dates.length > 1 ? `jour ${e.dates.indexOf(e.when) + 1}/${e.dates.length}` : '', e.source === 'twitch' ? 'planning Twitch' : e.source === 'discord' ? 'événement Discord' : ''].filter((x, i) => i === 0 || x).join(' · ')}</small></span>
      <span className="sdot" /><img className="sav" src={uniOf(e) === 'cbtv' ? '/img/logo.jpg' : `/img/${uniOf(e)}.jpg`} alt="" />
    </button>
  )
  // jours empilés à la verticale, un bloc par jour (vide compris)
  const DayStack = ({ start, n }: { start: number; n: number }) => (
    <div className="dstack">{Array.from({ length: n }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); const t = d.getTime(); const es = byDayAll[dayKey(t)] || []; const rel = Math.round((t - today0) / 864e5); return (
      <section key={t} className={'dsd' + (rel === 0 ? ' today' : '') + (rel < 0 ? ' gone' : '') + (es.length ? '' : ' none')}>
        <div className="dsh"><small>{d.toLocaleDateString('fr-FR', { weekday: 'short' })}</small><b>{d.getDate()}</b><em>{rel === 0 ? <><span className="dlg">Aujourd'hui</span><span className="dsm">Auj.</span></> : rel === 1 ? 'Demain' : d.toLocaleDateString('fr-FR', { month: 'short' })}</em></div>
        {es.length ? <div className="card slist">{es.map(e => <SRow key={e.id + (e.occ || '')} e={e} />)}</div> : <p className="dsn">Rien de prévu</p>}
      </section>
    ) })}</div>
  )
  const weekStart = startOfWeek(Date.now()) + off * 7 * 864e5
  const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0); month.setMonth(month.getMonth() + off)
  const gridStart = startOfWeek(month.getTime())
  const icsBase = `${location.host}/agenda`
  const nvA = useUx('pagenda')
  const { admin } = useAuth()
  if (oldRes) return <Navigate to="/commu/resultats" replace />
  return (
    <div className="page agenda">
      <div className="tirow"><h1 className="ti">Agenda</h1>{admin || import.meta.env.VITE_PROTO === '1' ? <Link className="btn sm" to="/admin/agenda">+ Ajouter un rendez-vous</Link> : null}</div>
      <p className="lead">Tous les rendez-vous de la CBTV, de TKL, de FunKa et de Koka. Touche un rendez-vous pour l'ajouter à ton agenda ou y aller.</p>
      <div className="chips">
        {([['liste', 'Liste'], ['semaine', 'Semaine'], ['mois', 'Mois']] as const).map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => { setView(k); setOff(0) }}>{l}</button>)}
      </div>
      <div className="chips who">
          {[['all', 'Tout le monde'], ...site.channels.map(c => [c.id, c.label])].map(([k, l]) => <button key={k} className={(who === k ? 'on ' : '') + 'u-' + k} onClick={() => setWho(k)}><i />{l}</button>)}
        </div>

      {view === 'liste' && nvA && who === 'all' ? <section className="sec agrail"><div className="sh"><h2>Bientôt</h2></div><EventRail /></section> : null}
      {view === 'liste' ? (<>
        <section className="sec"><div className="sh"><h2>Les 5 prochains jours</h2></div><DayStack start={today0} n={5} /></section>
        {weekly.length ? <section className="sec"><div className="sh"><h2>Chaque semaine</h2></div>
          <div className="card slist">{weekly.map(e => (
            <button key={e.id} className={'srow u-' + uniOf(e)} onClick={() => setSel(e)}>
              <span className="sw"><b>{hm(e.when)}</b><small>{new Date(e.when).toLocaleDateString('fr-FR', { weekday: 'long' })}</small></span>
              <span className="st"><b>{e.title}</b><small>{[UNIVERSES[uniOf(e)].name, 'tous les ' + new Date(e.when).toLocaleDateString('fr-FR', { weekday: 'long' }) + 's'].join(' · ')}</small></span>
              <span className="sdot" /><img className="sav" src={uniOf(e) === 'cbtv' ? '/img/logo.jpg' : `/img/${uniOf(e)}.jpg`} alt="" />
            </button>
          ))}</div>
        </section> : null}
        {multi.length ? <section className="sec"><div className="sh"><h2>Sur plusieurs jours</h2></div>
          <div className="card slist">{multi.map(e => { const next = e.dates!.find(t => t >= Date.now() - 3 * 3600e3) ?? e.dates![e.dates!.length - 1]; return (
            <button key={e.id} className={'srow mrow u-' + uniOf(e)} onClick={() => setSel({ ...e, when: next, occ: next })}>
              <span className="sw"><b>{hm(e.dates![0])}</b><small>{e.dates!.length} dates</small></span>
              <span className="st"><b>{e.title}</b><span className="mdates">{e.dates!.map(t => <i key={t} className={(t < Date.now() - 3 * 3600e3 ? 'past' : '') + (t === next ? ' nx' : '')}>{new Date(t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</i>)}</span></span>
              <span className="sdot" /><img className="sav" src={uniOf(e) === 'cbtv' ? '/img/logo.jpg' : `/img/${uniOf(e)}.jpg`} alt="" />
            </button>
          ) })}</div>
        </section> : null}
        <section className="sec"><div className="sh"><h2>Plus tard</h2><small className="mut">jusqu'à {days} jours</small></div></section>
        {Object.keys(oneDay).length ? Object.entries(oneDay).map(([k, es]) => (
          <section key={k} className="sec agd"><div className="sh"><h2 className="cap">{new Date(es[0].when).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</h2></div>
            <div className="card slist">{es.map(e => (
              <button key={e.id + (e.occ || '')} className={'srow u-' + uniOf(e) + (isPast(e) ? ' past' : '')} onClick={() => setSel(e)}>
                <span className="sw"><b>{hm(e.when)}</b><small>{isPast(e) ? 'Terminé' : KIND[e.kind] || 'Live'}</small></span>
                <span className="st"><b>{e.title}</b><small>{[UNIVERSES[uniOf(e)].name, e.source === 'twitch' ? 'planning Twitch' : e.source === 'discord' ? 'événement Discord' : ''].filter(Boolean).join(' · ')}</small></span>
                <span className="sdot" /><img className="sav" src={uniOf(e) === 'cbtv' ? '/img/logo.jpg' : `/img/${uniOf(e)}.jpg`} alt="" />
              </button>
            ))}</div>
          </section>
        )) : <Empty>Pas d'autre événement ponctuel prévu pour l'instant.</Empty>}
        {hasMore ? <button className="mini agmore2" onClick={() => setDays(d => d + 14)}>Voir les 2 semaines suivantes</button> : null}
      </>) : view === 'semaine' ? (<>
        <div className="calnav"><button className="mini" onClick={() => setOff(off - 1)}>‹</button><b>Semaine du {new Date(weekStart).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</b><button className="mini" onClick={() => setOff(off + 1)}>›</button></div>
        <DayStack start={weekStart} n={7} />
      </>) : view === 'mois' ? (<>
        <div className="calnav"><button className="mini" onClick={() => setOff(off - 1)}>‹</button><b className="cap">{month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</b><button className="mini" onClick={() => setOff(off + 1)}>›</button></div>
        <div className="month">
          {DOW.map(d => <h5 key={d}>{d}</h5>)}
          {Array.from({ length: 42 }, (_, i) => { const t = gridStart + i * 864e5; const dt = new Date(t); const es = byDayAll[dayKey(t)] || []; return (
            <div key={i} className={'mday' + (dt.getMonth() !== month.getMonth() ? ' out' : '') + (dayKey(t) === dayKey(Date.now()) ? ' today' : '')}>
              <span>{dt.getDate()}</span>{es.slice(0, 3).map(e => <Ev key={e.id + (e.occ || '')} e={e} compact />)}{es.length > 3 ? <small>+{es.length - 3}</small> : null}
            </div>
          ) })}
        </div>
      </>) : null}

      <section className="sec">
          <div className="sh"><h2>S'abonner à l'agenda</h2></div>
          <div className="card pad subcal">
            <p>Ajoute l'agenda de la CBTV à ton Google Agenda, Apple Calendrier ou Outlook : il se met à jour tout seul, avec les nouveaux rendez-vous.</p>
            <div className="evb">
              {[['all', 'Tout'], ...site.channels.map(c => [c.id, c.label])].map(([k, l]) => (
                <span key={k} className="subrow"><b>{l}</b>
                  <a className="mini" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(`webcal://${icsBase}/${k}.ics`)}`} target="_blank" rel="noopener">Google</a>
                  <a className="mini" href={`webcal://${icsBase}/${k}.ics`}>Apple / Outlook</a>
                </span>
              ))}
            </div>
          </div>
        </section>
      {sel ? <EventSheet e={sel} onClose={() => setSel(null)} /> : null}
    </div>
  )
}
