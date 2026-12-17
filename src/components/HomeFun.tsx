// Accueil téléphone, version vivante : stories des chaînes, compte à rebours illustré, jeux jouables sur place,
// rendez-vous en affiches, podium du mois.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useSite, useSchedule, useImg, fmtWhen, icsFor, DEMO, type ScheduleItem } from '../lib/data'
import { useLiveCount } from './Layout'
import { UNIVERSES, CASTERS, type UniId } from '../lib/config'
import { CREATORS } from '../lib/notifs'
import { QuizCard, JySerai } from './Fun'
import { PronoCard } from './Game'
import { usePronos, useClips, useBoard, useDoc, ym, level } from '../lib/game'
import { useAuth } from '../lib/auth'
import { DEMO_MYALBUM } from '../lib/demoGame'
import { boostersToOpen, nextBoosterIn, fmtWait } from '../pages/Album'
import type { MyAlbum } from '../lib/fun'
import { ICal } from './Icons'

const uniOf = (id: string) => (id in UNIVERSES ? id : 'cbtv') as UniId
const photo = (id: string) => (id === 'cbtv' ? '/img/logo.jpg' : CREATORS.find(c => c.id === id)?.img || `/img/${id}.jpg`)
const evPhoto = (e: ScheduleItem) => (uniOf(e.channel) !== 'cbtv' ? photo(e.channel) : e.casters.length === 1 ? photo(e.casters[0]) : '/img/logo.jpg')

function useNow(ms = 1000) {
  const [n, setN] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return n
}
const until = (ms: number) => { const m = Math.max(0, Math.round(ms / 6e4)); return m < 60 ? `dans ${m} min` : m < 1440 ? `dans ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `dans ${Math.round(m / 1440)} j` }

/* ---------- les chaînes en « stories » ---------- */
export function Stories() {
  const { live } = useLiveCount()
  const site = useSite()
  const { items: sched } = useSchedule()
  const now = useNow(30e3)
  return (
    <nav className="hstories" aria-label="Les chaînes">
      {site.channels.map(c => {
        const i = live.channels[c.id], on = !!i?.live
        const nx = sched.find(e => e.channel === c.id && e.when > now)
        const soon = nx && nx.when - now < 864e5
        return (
          <Link key={c.id} to={on ? `/live/${c.id}` : `/caster/${c.id}`} className={'hst' + (on ? ' on' : '')} style={{ ['--uc' as string]: UNIVERSES[uniOf(c.id)].color }}>
            <span className="hstr"><img src={photo(c.id)} alt="" /></span>
            {on ? <em className="hstl">LIVE</em> : soon ? <em className="hstt">{fmtWhen(nx.when).time}</em> : null}
            <b>{c.label}</b>
          </Link>
        )
      })}
    </nav>
  )
}

/* ---------- personne en live : grande affiche du prochain rendez-vous, avec compte à rebours ---------- */
export function NextPoster({ e }: { e?: ScheduleItem }) {
  const now = useNow()
  const img = useImg(e?.img) || (e ? evPhoto(e) : '/img/logo.jpg')
  if (!e) return (
    <div className="card npost" style={{ ['--uc' as string]: UNIVERSES.cbtv.color }}>
      <span className="npbg" style={{ backgroundImage: 'url(/img/v-rsl.jpg)' }} />
      <span className="npin"><small className="npk"><i />Personne en live</small><b className="npt">Le prochain live arrive bientôt</b>
        <span className="row"><Link className="btn" to="/videos">Rattraper les vidéos</Link></span></span>
    </div>
  )
  const u = UNIVERSES[uniOf(e.channel)]
  const left = Math.max(0, e.when - now)
  const d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24, m = Math.floor(left / 6e4) % 60, s = Math.floor(left / 1e3) % 60
  const blocks: [number, string][] = d ? [[d, 'jours'], [h, 'h'], [m, 'min']] : [[h, 'h'], [m, 'min'], [s, 's']]
  const who = e.casters.map(c => CASTERS.find(x => x.id === c)).filter(Boolean)
  return (
    <div className="card npost" style={{ ['--uc' as string]: u.color }}>
      <span className="npbg" style={{ backgroundImage: `url(${img})` }} />
      <span className="npin">
        <small className="npk"><i />Personne en live · prochain rendez-vous</small>
        <span className="npcd" role="timer" aria-label={until(left)}>{blocks.map(([v, l]) => <span key={l}><b>{String(v).padStart(2, '0')}</b><small>{l}</small></span>)}</span>
        <b className="npt">{e.title}</b>
        <span className="npw">
          <span className="npav">{(who.length ? who : [{ id: e.channel, name: u.name }]).slice(0, 3).map(c => <img key={c!.id} src={photo(c!.id)} alt="" />)}</span>
          <small>{fmtWhen(e.when).day} · {fmtWhen(e.when).time} · {who.length ? who.map(c => c!.name).join(', ') : u.name}</small>
        </span>
        <span className="row"><button className="btn" onClick={() => icsFor(e)}><ICal />Me rappeler</button><JySerai e={e} /></span>
      </span>
    </div>
  )
}

/* ---------- à jouer : un paquet de cartes qu'on fait glisser, jouables sur place ---------- */
export function PlayDeck() {
  const { items: pronos } = usePronos()
  const { items: clips } = useClips()
  const prono = pronos.find(p => p.status === 'open')
  const ok = clips.filter(c => c.status === 'ok')
  const cards: [string, ReactNode][] = [
    ['quiz', <QuizCard compact />],
    ...(prono ? [['prono', <PronoCard p={prono} compact />] as [string, ReactNode]] : []),
    ['booster', <BoosterTile />],
    ...(ok.length ? [['clip', (
      <Link to="/commu/qg" className="card pdclip">
        <span className="tg">Clip de la semaine</span>
        <b>{ok.length} clips en lice</b>
        <ol>{ok.slice(0, 3).map(c => <li key={c.id}>{c.title}</li>)}</ol>
        <span className="btn">Voter · +5 pts</span>
      </Link>
    )] as [string, ReactNode]] : []),
  ]
  const ref = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(0)
  const onScroll = () => { const el = ref.current; if (!el || !el.children[0]) return; setI(Math.round(el.scrollLeft / ((el.children[0] as HTMLElement).offsetWidth + 12))) }
  const go = (k: number) => { const el = ref.current; const c = el?.children[k] as HTMLElement | undefined; if (el && c) el.scrollTo({ left: c.offsetLeft - el.offsetLeft, behavior: 'smooth' }) }
  return (
    <div className="pdeck">
      <div className="pdtabs" role="tablist">{cards.map(([k], n) => <button key={k} role="tab" aria-selected={i === n} className={i === n ? 'on' : ''} onClick={() => go(n)}>{({ quiz: 'Quiz', prono: 'Prono', booster: 'Booster', clip: 'Clip' } as Record<string, string>)[k]}</button>)}</div>
      <div className="pdtrack" ref={ref} onScroll={onScroll}>{cards.map(([k, c]) => <div key={k} className={'pdc pd-' + k}>{c}</div>)}</div>
    </div>
  )
}

function BoosterTile() {
  const { user } = useAuth()
  const mine = useDoc<MyAlbum & { id: string }>(user ? `album/${user.uid}` : null, DEMO ? DEMO_MYALBUM : null)
  const now = useNow(30e3)
  const left = user ? boostersToOpen(mine || {}) : 0
  return (
    <Link to={user ? '/commu/album' : '/compte?next=/commu/album'} className={'card pdbst' + (left ? ' on' : '')}>
      <span className="pdpack" aria-hidden="true"><span className="pdzip" /><img src="/img/logo.jpg" alt="" /><b>BOOSTER</b><small>5 cartes</small><span className="pdzip b" />{left ? <em>×{left}</em> : null}</span>
      <span className="pdbt">
        <span className="tg">Album</span>
        <b>{!user ? '10 boosters offerts' : left ? `${left} booster${left > 1 ? 's' : ''} à ouvrir` : 'Prochain booster'}</b>
        <small>{!user ? 'Connecte-toi et commence ta collection de cartes CBTV.' : `Le prochain arrive dans ${fmtWait(nextBoosterIn(now))}.`}</small>
        <span className="btn">{!user ? 'Commencer' : left ? 'Ouvrir' : 'Voir mon album'}</span>
      </span>
    </Link>
  )
}

/* ---------- prochains rendez-vous en affiches ---------- */
export function EventRail() {
  const { items } = useSchedule()
  const now = useNow(30e3)
  const list = items.filter(e => e.when > now - 2 * 36e5).slice(0, 8)
  if (!list.length) return <div className="empty">Le programme des casts sera publié ici.</div>
  return (
    <div className="evrail">
      {list.map(e => {
        const u = UNIVERSES[uniOf(e.channel)], w = fmtWhen(e.when)
        const who = e.casters.map(c => CASTERS.find(x => x.id === c)).filter(Boolean)
        return (
          <Link key={e.id + (e.occ || '')} to="/programme" className="evp" style={{ ['--uc' as string]: u.color }}>
            <EvBg e={e} />
            <span className="evpt"><em>{w.day}</em>{e.repeat === 'weekly' ? <small>chaque semaine</small> : null}</span>
            <span className="evpb">
              <b className="evph">{w.time}</b>
              <b className="evpn">{e.title}</b>
              <small>{e.when > now ? until(e.when - now) : 'en cours'}{who.length ? ' · ' + who.map(c => c!.name).join(', ') : ''}</small>
            </span>
            <button className="evpr" onClick={x => { x.preventDefault(); x.stopPropagation(); navigator.vibrate?.(10); icsFor(e) }} aria-label="Me rappeler"><ICal /></button>
          </Link>
        )
      })}
    </div>
  )
}
function EvBg({ e }: { e: ScheduleItem }) {
  const img = useImg(e.img) || evPhoto(e)
  return <span className="evpbg" style={{ backgroundImage: `url(${img})` }} />
}

/* ---------- podium du mois ---------- */
export function Podium() {
  const board = useBoard()
  const { user } = useAuth()
  const cur = ym()
  const rows = (board?.month || []).filter(p => (p.months?.[cur] || 0) > 0)
  if (!rows.length) return <div className="empty">Le classement démarre avec les premiers points : quiz, pronos, présence…</div>
  const me = user ? rows.findIndex(p => p.uid === user.uid) : -1
  const order = [rows[1], rows[0], rows[2]]
  return (
    <div className="card podium">
      <div className="pods">
        {order.map((p, k) => p ? (
          <div key={p.uid} className={'pod p' + [2, 1, 3][k] + (p.uid === user?.uid ? ' pme' : '')}>
            <span className="podav">{p.photo ? <img src={p.photo} alt="" referrerPolicy="no-referrer" /> : <b>{(p.name || '?')[0].toUpperCase()}</b>}{[2, 1, 3][k] === 1 ? <i className="podcr" aria-hidden="true" /> : null}</span>
            <b className="podn">{p.name || 'Membre'}</b>
            <small>{(p.months?.[cur] || 0).toLocaleString('fr-FR')} pts</small>
            <span className="podst"><em>{[2, 1, 3][k]}</em></span>
          </div>
        ) : <div key={k} className="pod empty" />)}
      </div>
      <div className="podme">
        {me >= 0 ? <span>Toi : <b>#{me + 1}</b> · {(rows[me].months?.[cur] || 0).toLocaleString('fr-FR')} pts · niv. {level(rows[me].total).n}</span> : <span>Pas encore classé ce mois-ci</span>}
        <Link className="mini" to="/commu/jeu">Gagner des points</Link>
      </div>
    </div>
  )
}
