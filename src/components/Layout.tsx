import { NavLink, Link, useLocation } from 'react-router-dom'
import { useEffect, type ReactNode } from 'react'
import { IHeart, IUser, IHome, IVideos, ILive, IMic, ICal, IChat } from './Icons'
import { useLive, useSite, useAnnonce } from '../lib/data'
import { UNIVERSES, type UniId } from '../lib/config'
import { useAuth } from '../lib/auth'

export function useLiveCount() {
  const live = useLive()
  const site = useSite()
  const on = site.channels.filter(c => live.channels[c.id]?.live)
  return { on, live }
}

function useUni(): UniId {
  const { pathname } = useLocation()
  const m = pathname.match(/^\/(caster|live)\/(\w+)/)
  if (m && m[2] in UNIVERSES) return m[2] as UniId
  return 'cbtv'
}

const TOP = [
  { to: '/', label: 'Accueil', end: true },
  { to: '/potes', label: 'Potes Casters' },
  { to: '/programme', label: 'Programme' },
  { to: '/commu', label: 'Commu' },
]

export default function Layout({ children }: { children: ReactNode }) {
  const uni = useUni()
  const { on } = useLiveCount()
  const { user } = useAuth()
  const annonce = useAnnonce()
  const { pathname } = useLocation()
  const isLive = on.length > 0
  useEffect(() => {
    const u = UNIVERSES[uni]
    const r = document.documentElement
    r.dataset.uni = uni
    r.style.setProperty('--acc', u.color)
    r.style.setProperty('--acc2', u.soft)
    r.style.setProperty('--on', u.on)
  }, [uni])
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  const centerTo = isLive ? '/live' : '/videos'
  const centerOn = isLive ? pathname.startsWith('/live') : pathname.startsWith('/videos')

  const RAIL = [
    { to: '/', label: 'Accueil', icon: <IHome />, end: true },
    { to: '/live', label: 'Live', icon: <ILive />, badge: on.length || undefined },
    { to: '/videos', label: 'Vidéos', icon: <IVideos /> },
    { to: '/potes', label: 'Potes Casters', icon: <IMic /> },
    { to: '/programme', label: 'Programme', icon: <ICal /> },
    { to: '/commu', label: 'Commu', icon: <IChat /> },
    { to: '/soutenir', label: 'Soutenir', icon: <IHeart /> },
    { to: '/compte', label: 'Compte', icon: <IUser /> },
  ]

  return (
    <div className="shell">
      <aside className="rail" aria-label="Navigation">
        <Link to="/" className="rbrand"><img src="/img/logo.jpg" alt="" /><span>COMEBACK<b>TV</b></span></Link>
        <nav>
          {RAIL.map(r => (
            <NavLink key={r.to} to={r.to} end={r.end} className={({ isActive }) => 'ri' + (isActive ? ' on' : '') + (r.to === '/live' && isLive ? ' hot' : '')}>
              {r.icon}<span className="rl"><i className="led" />{r.label}</span>{r.badge ? <em className="rbdg">{r.badge}</em> : null}
            </NavLink>
          ))}
        </nav>
        <div className="rfoot">{isLive ? <span className="onair"><i />{on.length} en live</span> : <span className="offair">Personne en live</span>}</div>
      </aside>

      <div className="main">
        <header className="gh">
          <Link to="/" className="gbrand" aria-label="Accueil">
            <img src="/img/logo.jpg" alt="" />
            <span className="gw"><span className="gn">COMEBACK<b>TV</b></span><span className="uchip"><i />UNIVERS {UNIVERSES[uni].name.toUpperCase()}</span></span>
          </Link>
          <Link to="/compte" className={'me' + (user ? ' in' : '')} aria-label="Mon compte">
            {user?.photoURL ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" /> : user ? <b>{(user.displayName || user.email || '?')[0].toUpperCase()}</b> : <IUser />}
          </Link>
        </header>
        <nav className="topnav" aria-label="Rubriques">
          {TOP.map(t => <NavLink key={t.to} to={t.to} end={t.end}>{t.label}</NavLink>)}
        </nav>
        {annonce.active && annonce.text ? (
          <a className="annonce" href={annonce.link || undefined} target={annonce.link ? '_blank' : undefined} rel="noopener">{annonce.text}</a>
        ) : null}
        <main className="content">{children}</main>
      </div>

      <nav className="dock" aria-label="Navigation principale">
        <NavLink to="/soutenir" className={({ isActive }) => 'db' + (isActive ? ' on' : '')}><IHeart /><span className="dl"><i className="led" />Soutenir</span></NavLink>
        <Link to={centerTo} className={'dc' + (isLive ? ' hot' : '') + (centerOn ? ' on' : '')} aria-label={isLive ? 'Live' : 'Vidéos'}>
          <span className="dcb">{isLive ? <ILive /> : <IVideos />}</span>
          <span className="dl"><i className="led" />{isLive ? 'Live' : 'Vidéos'}</span>
          {isLive ? <em className="dbdg">{on.length}</em> : null}
        </Link>
        <NavLink to="/compte" className={({ isActive }) => 'db' + (isActive ? ' on' : '')}><IUser /><span className="dl"><i className="led" />Compte</span></NavLink>
      </nav>
    </div>
  )
}
