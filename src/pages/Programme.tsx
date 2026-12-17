import { useMemo, useState } from 'react'
import { JySerai } from '../components/Fun'
import { EventRail } from '../components/HomeFun'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useSchedule, useSite, ago, googleCal, icsFor, type ScheduleItem } from '../lib/data'
import { useResults, useNoSpoil, useRevealed, RACES, type Result } from '../lib/game'
import { CASTERS, UNIVERSES, type UniId } from '../lib/config'
import { Empty } from '../components/UI'
import { IExt, ICal, IBell, IClose } from '../components/Icons'
import { useUx } from '../lib/ux'
import { PROTO } from '../lib/firebase'
import { Results, RES_VIEWS, type ResView } from '../components/Results'

const KIND: Record<string, string> = { cast: 'Cast', potes: 'Potes Casters', event: 'Événement', show: 'Émission' }
const DOW = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const dayKey = (t: number) => new Date(t).toDateString()
const hm = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const startOfWeek = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime() }
const uniOf = (e: ScheduleItem) => (e.channel in UNIVERSES ? e.channel : 'cbtv') as UniId

function ResultRow({ r, hide }: { r: Result; hide: boolean }) {
  const [isShown, reveal] = useRevealed()
  const show = isShown(r.id), setShow = (on: boolean) => reveal([r.id], on)
  const masked = hide && !show
  const w1 = r.s1 > r.s2
  return (
    <div className="rrow">
      <div className="rev"><b>{r.event}</b><small>{r.round} · {ago(r.when)}</small></div>
      <div className="rmatch">
        <span className={'rp' + (!masked && w1 ? ' w' : '')}><i className={'race r' + r.r1} title={RACES[r.r1]}>{r.r1}</i>{r.p1}</span>
        <button className={'rsc' + (masked ? ' masked' : '')} onClick={() => setShow(!show)} aria-label={masked ? 'Afficher le score' : 'Score'}>{masked ? 'Score caché' : `${r.s1} – ${r.s2}`}</button>
        <span className={'rp r' + (!masked && !w1 ? ' w' : '')}>{r.p2}<i className={'race r' + r.r2} title={RACES[r.r2]}>{r.r2}</i></span>
      </div>
      {r.vod ? <a className="mini" href={r.vod} target="_blank" rel="noopener">Revoir <IExt /></a> : null}
    </div>
  )
}

function EventSheet({ e, onClose }: { e: ScheduleItem; onClose: () => void }) {
  const u = UNIVERSES[uniOf(e)]
  const names = e.casters.map(c => CASTERS.find(x => x.id === c)?.name).filter(Boolean).join(', ')
  const d = new Date(e.when)
  const series = e.repeat === 'weekly' ? { ...e, occ: undefined } : e
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={e.title} onClick={onClose}>
      <div className="card evs" onClick={x => x.stopPropagation()} style={{ ['--acc' as string]: u.color }}>
        <button className="mini ic evx" onClick={onClose} aria-label="Fermer"><IClose /></button>
        <span className="tg">{KIND[e.kind] || 'Live'}{e.repeat === 'weekly' ? ' · chaque semaine' : ''}</span>
        <h3>{e.title}</h3>
        <p className="evw">{d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} · {hm(e.when)}{e.duration ? ` – ${hm(e.when + e.duration * 60e3)}` : ''}</p>
        {names ? <p className="evc">Avec {names} · sur la chaîne {u.name}</p> : <p className="evc">Sur la chaîne {u.name}</p>}
        {e.desc ? <p className="evd">{e.desc}</p> : null}
        <div className="evb">
          <Link className="btn" to={`/live/${e.channel}`}>Aller au live</Link>
          {e.when > Date.now() ? <JySerai e={e} /> : null}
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
  const { items, ready } = useSchedule(62)
  const site = useSite()
  const { items: results } = useResults()
  const [noSpoil, setNoSpoil] = useNoSpoil()
  const [rv, setRv] = useState<ResView>(() => (localStorage.getItem('cbtv-resview') as ResView) || 'onglets')
  const { view: pv, who: pw } = useParams()
  const navP = useNavigate()
  const view = (pv === 'semaine' || pv === 'mois' ? pv : pv === 'resultats' ? 'res' : 'liste') as 'liste' | 'semaine' | 'mois' | 'res'
  const who = pw || 'all'
  const goP = (v: string, w: string) => navP('/programme' + (v === 'liste' && w === 'all' ? '' : '/' + (v === 'res' ? 'resultats' : v) + (w === 'all' ? '' : '/' + w)), { replace: true })
  const setView = (v: string) => goP(v, who)
  const setWho = (w: string) => goP(view, w)
  const [sel, setSel] = useState<ScheduleItem | null>(null)
  const [off, setOff] = useState(0)
  const list = items.filter(e => who === 'all' || e.channel === who || e.casters.includes(who as never))

  const grp = useUx('agenda')
  const [days, setDays] = useState(14)
  const weekly = useMemo(() => { const m = new Map<string, ScheduleItem>(); list.forEach(e => { if (e.repeat === 'weekly' && !m.has(e.id)) m.set(e.id, e) }); return [...m.values()].sort((a, b) => (new Date(a.when).getDay() + 6) % 7 - (new Date(b.when).getDay() + 6) % 7 || hm(a.when).localeCompare(hm(b.when))) }, [list])
  const oneDay = useMemo(() => { const m: Record<string, ScheduleItem[]> = {}; const lim = Date.now() + days * 864e5; list.filter(e => e.repeat !== 'weekly' && e.when <= lim).forEach(e => (m[dayKey(e.when)] ||= []).push(e)); return m }, [list, days])
  const hasMore = list.some(e => e.repeat !== 'weekly' && e.when > Date.now() + days * 864e5)
  const byDay = useMemo(() => { const m: Record<string, ScheduleItem[]> = {}; list.forEach(e => (m[dayKey(e.when)] ||= []).push(e)); return m }, [list])
  const Ev = ({ e, compact }: { e: ScheduleItem; compact?: boolean }) => (
    <button className={'ev u-' + uniOf(e) + (compact ? ' c' : '')} onClick={() => setSel(e)}>
      <b>{hm(e.when)}</b><span>{e.title}</span>{!compact && e.repeat === 'weekly' ? <em>hebdo</em> : null}
    </button>
  )

  const weekStart = startOfWeek(Date.now()) + off * 7 * 864e5
  const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0); month.setMonth(month.getMonth() + off)
  const gridStart = startOfWeek(month.getTime())
  const icsBase = `${location.host}/agenda`
  const nvA = useUx('pagenda')
  return (
    <div className="page agenda">
      <h1 className="ti">Agenda</h1>
      <p className="lead">Tous les rendez-vous de la CBTV, de TKL, de FunKa et de Koka. Touche un rendez-vous pour l'ajouter à ton agenda ou y aller.</p>
      <div className="chips">
        {([['liste', 'Liste'], ['semaine', 'Semaine'], ['mois', 'Mois'], ['res', 'Résultats']] as const).map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => { setView(k); setOff(0) }}>{l}</button>)}
      </div>
      {view !== 'res' ? (
        <div className="chips who">
          {[['all', 'Tout le monde'], ...site.channels.map(c => [c.id, c.label])].map(([k, l]) => <button key={k} className={(who === k ? 'on ' : '') + 'u-' + k} onClick={() => setWho(k)}><i />{l}</button>)}
        </div>
      ) : null}

      {view === 'liste' && nvA && who === 'all' ? <section className="sec agrail"><div className="sh"><h2>Bientôt</h2></div><EventRail /></section> : null}
      {view === 'liste' && grp ? (<>
        {weekly.length ? <section className="sec"><div className="sh"><h2>Chaque semaine</h2></div>
          <div className="card slist">{weekly.map(e => (
            <button key={e.id} className={'srow u-' + uniOf(e)} onClick={() => setSel(e)}>
              <span className="sw"><b>{hm(e.when)}</b><small>{new Date(e.when).toLocaleDateString('fr-FR', { weekday: 'long' })}</small></span>
              <span className="st"><b>{e.title}</b><small>{[UNIVERSES[uniOf(e)].name, 'tous les ' + new Date(e.when).toLocaleDateString('fr-FR', { weekday: 'long' }) + 's'].join(' · ')}</small></span>
              <span className="sdot" /><img className="sav" src={uniOf(e) === 'cbtv' ? '/img/logo.jpg' : `/img/${uniOf(e)}.jpg`} alt="" />
            </button>
          ))}</div>
        </section> : null}
        <section className="sec"><div className="sh"><h2>Événements à venir</h2><small className="mut">{days} prochains jours</small></div></section>
        {Object.keys(oneDay).length ? Object.entries(oneDay).map(([k, es]) => (
          <section key={k} className="sec agd"><div className="sh"><h2 className="cap">{new Date(es[0].when).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</h2></div>
            <div className="card slist">{es.map(e => (
              <button key={e.id + (e.occ || '')} className={'srow u-' + uniOf(e)} onClick={() => setSel(e)}>
                <span className="sw"><b>{hm(e.when)}</b><small>{KIND[e.kind] || 'Live'}</small></span>
                <span className="st"><b>{e.title}</b><small>{[UNIVERSES[uniOf(e)].name, e.source === 'twitch' ? 'planning Twitch' : e.source === 'discord' ? 'événement Discord' : ''].filter(Boolean).join(' · ')}</small></span>
                <span className="sdot" /><img className="sav" src={uniOf(e) === 'cbtv' ? '/img/logo.jpg' : `/img/${uniOf(e)}.jpg`} alt="" />
              </button>
            ))}</div>
          </section>
        )) : <Empty>Pas d'événement ponctuel dans les {days} prochains jours.</Empty>}
        {hasMore ? <button className="mini agmore2" onClick={() => setDays(d => d + 14)}>Voir les 2 semaines suivantes</button> : null}
      </>) : view === 'liste' ? (
        Object.keys(byDay).length ? Object.entries(byDay).slice(0, 30).map(([k, es]) => (
          <section key={k} className="sec"><div className="sh"><h2 className="cap">{new Date(es[0].when).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</h2></div>
            <div className="card slist">{es.map(e => (
              <button key={e.id + (e.occ || '')} className={'srow u-' + uniOf(e)} onClick={() => setSel(e)}>
                <span className="sw"><b>{hm(e.when)}</b><small>{KIND[e.kind] || 'Live'}</small></span>
                <span className="st"><b>{e.title}</b><small>{[UNIVERSES[uniOf(e)].name, e.repeat === 'weekly' ? 'chaque semaine' : '', e.source === 'twitch' ? 'planning Twitch' : e.source === 'discord' ? 'événement Discord' : ''].filter(Boolean).join(' · ')}</small></span>
                <span className="sdot" /><img className="sav" src={uniOf(e) === 'cbtv' ? '/img/logo.jpg' : `/img/${uniOf(e)}.jpg`} alt="" />
              </button>
            ))}</div>
          </section>
        )) : <Empty>{ready ? 'Aucun rendez-vous prévu pour le moment.' : 'Chargement…'}</Empty>
      ) : view === 'semaine' ? (<>
        <div className="calnav"><button className="mini" onClick={() => setOff(off - 1)}>‹</button><b>Semaine du {new Date(weekStart).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</b><button className="mini" onClick={() => setOff(off + 1)}>›</button></div>
        <div className="week">
          {DOW.map((d, i) => { const t = weekStart + i * 864e5; const es = byDay[dayKey(t)] || []; const today = dayKey(t) === dayKey(Date.now()); return (
            <div key={d} className={'wday' + (today ? ' today' : '')}><h5>{d} <span>{new Date(t).getDate()}</span></h5>{es.length ? es.map(e => <Ev key={e.id + (e.occ || '')} e={e} />) : <small className="wnone">–</small>}</div>
          ) })}
        </div>
      </>) : view === 'mois' ? (<>
        <div className="calnav"><button className="mini" onClick={() => setOff(off - 1)}>‹</button><b className="cap">{month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</b><button className="mini" onClick={() => setOff(off + 1)}>›</button></div>
        <div className="month">
          {DOW.map(d => <h5 key={d}>{d}</h5>)}
          {Array.from({ length: 42 }, (_, i) => { const t = gridStart + i * 864e5; const dt = new Date(t); const es = byDay[dayKey(t)] || []; return (
            <div key={i} className={'mday' + (dt.getMonth() !== month.getMonth() ? ' out' : '') + (dayKey(t) === dayKey(Date.now()) ? ' today' : '')}>
              <span>{dt.getDate()}</span>{es.slice(0, 3).map(e => <Ev key={e.id + (e.occ || '')} e={e} compact />)}{es.length > 3 ? <small>+{es.length - 3}</small> : null}
            </div>
          ) })}
        </div>
      </>) : (<>
        <label className="card setr spoil"><div><b>Mode sans spoil</b><small>Activé de base. Touche un match pour voir son score : il reste dévoilé à ta prochaine visite.</small></div>
          <button className={'tgl' + (noSpoil ? ' on' : '')} onClick={() => setNoSpoil(!noSpoil)} aria-pressed={noSpoil} aria-label="Mode sans spoil" /></label>
        {PROTO ? (<>
          <div className="card rpick"><b>Présentation à tester</b>
            <div className="seg">{RES_VIEWS.map(([k, l]) => <button key={k} className={rv === k ? 'on' : ''} onClick={() => { setRv(k); localStorage.setItem('cbtv-resview', k) }}>{l}</button>)}</div>
            <small>{RES_VIEWS.find(x => x[0] === rv)?.[2]}</small></div>
          {results.length ? <Results results={results} noSpoil={noSpoil} view={rv} /> : <Empty>Les résultats des matchs castés apparaîtront ici.</Empty>}
        </>) : results.length ? <div className="card rlist">{results.map(r => <ResultRow key={r.id} r={r} hide={noSpoil} />)}</div> : <Empty>Les résultats des matchs castés apparaîtront ici.</Empty>}
      </>)}

      {view !== 'res' ? (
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
      ) : null}
      {sel ? <EventSheet e={sel} onClose={() => setSel(null)} /> : null}
    </div>
  )
}
