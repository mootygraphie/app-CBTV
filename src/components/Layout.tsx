import { Pic } from './MemberAv'
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { doc, setDoc, serverTimestamp } from 'firebase/firestore'
import { IHeart, IUser, IHome, IVideos, ILive, IMic, ICal, ITrophy, IMenu, IClose, IShield, IBell, IGear } from './Icons'
import { useFeed, useFollows, useUnread, CREATORS } from '../lib/notifs'
import { useLive, useSite, useAnnonces, DEMO, type AnnonceItem } from '../lib/data'
import { refreshPush } from '../lib/push'
import NotifPanel from './NotifPanel'
import Tuto from './Tuto'
import { UniPop } from './Universes'
import { useMyPoints, level, useDoc } from '../lib/game'
import { UNIVERSES, type UniId } from '../lib/config'
import { useAuth } from '../lib/auth'
import { db } from '../lib/firebase'
import { parisSlot } from '../lib/fun'
import { useUx, useMQ } from '../lib/ux'

import { usePlayer } from './Player'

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

// Présence du jour (1 par jour et par membre, comptée dans les points) + nom public à jour
function usePresence() {
  const { user } = useAuth()
  useEffect(() => {
    if (!user || !db || DEMO) return
    const day = Math.floor(Date.now() / 864e5)
    const k = `cbtv-day-${user.uid}`
    if (localStorage.getItem(k) === String(day)) return
    setDoc(doc(db, 'checkins', `${user.uid}_${day}`), { uid: user.uid, at: serverTimestamp() })
      .catch(() => {}).finally(() => localStorage.setItem(k, String(day)))
    setDoc(doc(db, 'users', user.uid), { name: user.displayName || '', photo: user.photoURL || '', seenAt: serverTimestamp() }, { merge: true }).catch(() => {})
  }, [user?.uid])
  // booster du créneau (minuit, midi) : réclamé dès que l'app est ouverte, et au passage de midi/minuit si elle reste ouverte
  useEffect(() => {
    if (!user || !db || DEMO) return
    const claim = () => {
      const s = parisSlot(), k = `cbtv-pack-${user.uid}`
      if (localStorage.getItem(k) === String(s) || document.hidden) return
      localStorage.setItem(k, String(s))
      setDoc(doc(db!, 'packs', `${user.uid}_${s}`), { uid: user.uid, at: serverTimestamp() }).catch(() => {})
    }
    claim()
    const t = setInterval(claim, 30e3); document.addEventListener('visibilitychange', claim)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', claim) }
  }, [user?.uid])
}

const HUD_SPEED = 35 // pixels par seconde

// Bandeau d'annonces façon HUD : reste en haut, défile, et chacun peut le fermer (par compte)
function AnnonceBar({ items, uid, extra }: { items: AnnonceItem[]; uid?: string; extra?: ReactNode }) {
  const key = `cbtv-ann-closed:${uid || 'invite'}`
  const [closed, setClosed] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(key) || '[]') } catch { return [] } })
  useEffect(() => { try { setClosed(JSON.parse(localStorage.getItem(key) || '[]')) } catch { setClosed([]) } }, [key])
  const show = items.filter(a => !closed.includes(a.id))
  // même vitesse de défilement partout (accueil, espaces des casters), quelle que soit la longueur des annonces
  const track = useRef<HTMLDivElement>(null)
  const sig = show.map(a => a.id + a.text).join('|')
  useEffect(() => {
    const el = track.current
    if (!el) return
    const set = () => { el.style.animationDuration = Math.max(6, el.scrollWidth / 2 / HUD_SPEED) + 's' }
    set()
    const ro = new ResizeObserver(set); ro.observe(el)
    return () => ro.disconnect()
  }, [sig])
  useEffect(() => { document.body.classList.toggle('has-hud', show.length > 0); return () => document.body.classList.remove('has-hud') }, [show.length])
  if (!show.length) return null
  const close = () => { const n = [...new Set([...closed, ...show.map(a => a.id)])].slice(-60); localStorage.setItem(key, JSON.stringify(n)); setClosed(n) }
  const one = (a: AnnonceItem, i: number) => {
    const inner = <><i className="hdot" />{a.text}</>
    return a.link ? (a.link.startsWith('/') ? <Link key={a.id + i} to={a.link} className="hitem">{inner}</Link> : <a key={a.id + i} href={a.link} target="_blank" rel="noopener" className="hitem">{inner}</a>) : <span key={a.id + i} className="hitem">{inner}</span>
  }
  return (
    <div className="hud" role="region" aria-label="Annonces">
      <span className="htag">{show.length > 1 ? `INFO ×${show.length}` : 'INFO'}</span>
      <div className="hwin"><div className="htrack" ref={track}>{show.map(one)}<span aria-hidden="true" className="hdup">{show.map(one)}</span></div></div>
      {extra}
      <button className="hx" onClick={close} aria-label={show.length > 1 ? 'Fermer les annonces' : 'Fermer l\'annonce'}><IClose /></button>
    </div>
  )
}

const ILogout = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11" /></svg>

export default function Layout({ children }: { children: ReactNode }) {
  const uni = useUni()
  const { on } = useLiveCount()
  const { user, admin, caster, profile, logout } = useAuth()
  const [accm, setAccm] = useState(false)
  const ph = profile.photo, ini = (profile.name || '?')[0].toUpperCase()
  // boosters à ouvrir : pastille sur Commu (seulement s'il y en a)
  const myAlbum = useDoc<{ id: string; sq?: string[]; op?: number }>(user ? `album/${user.uid}` : null, DEMO ? { id: 'demo', sq: Array(15).fill('x'), op: 0 } : null)
  const nBoost = user ? Math.max(0, Math.floor((myAlbum?.sq || []).length / 5) - (myAlbum?.op || 0)) : 0
  const me = useMyPoints(user?.uid)
  const annonces = useAnnonces()
  const [notif, setNotif] = useState<false | 'fil' | 'reglages'>(false)
  const navTo = useNavigate()
  const { pathname } = useLocation()
  const [menu, setMenu] = useState(false)
  const [upop, setUpop] = useState('')
  const closeUpop = useCallback(() => setUpop(''), [])
  const uniImg = uni === 'cbtv' ? '/img/logo.jpg' : `/img/${uni}.jpg`
  const isLive = on.length > 0
  usePresence()
  const { setFloat } = usePlayer()
  useEffect(() => { setFloat(!!notif || menu) }, [notif, menu])
  useEffect(() => {
    const u = UNIVERSES[uni]
    const r = document.documentElement
    r.dataset.uni = uni
    r.style.setProperty('--acc', u.color)
    r.style.setProperty('--acc2', u.soft)
    r.style.setProperty('--on', u.on)
  }, [uni])
  useEffect(() => {
    // l'ancienne page /notifs ouvre le volet par-dessus l'accueil
    if (pathname.startsWith('/notifs')) { setNotif(pathname === '/notifs/reglages' ? 'reglages' : 'fil'); if (history.length > 1 && history.state?.idx > 0) navTo(-1); else navTo('/', { replace: true }); return }
    setMenu(false); setNotif(false); setUpop('')
  }, [pathname])
  // on remonte en haut quand on change de page (pas quand on change d'onglet dans la page)
  const page = '/' + (pathname.split('/')[1] || '') + (/^\/(caster|live)\//.test(pathname) ? '/' + pathname.split('/')[2] : '')
  useEffect(() => { window.scrollTo(0, 0) }, [page])
  useEffect(() => { document.body.classList.toggle('noscroll', menu) }, [menu])
    const lv = level(me?.total || 0)
  const { items: feed } = useFeed(40)
  const [fol] = useFollows(user?.uid)
  const { vapidKey } = useSite()
  useEffect(() => { if (!DEMO) refreshPush(vapidKey).catch(() => {}) }, [vapidKey])
  const unread = useUnread(feed, fol, user?.uid)

  const ent = useUx('entete'), onebar = useUx('accueilpc'), desk = useMQ('(min-width: 768px)')
  const pill = isLive ? <Link to="/live" className="gl" aria-label={on.length > 1 ? `${on.length} lives en cours` : `${on[0].label} en live`}>
            <span className="glav">{on.slice(0, 3).map(o => { const im = CREATORS.find(x => x.id === o.id)?.img; return im ? <img key={o.id} src={im} alt="" /> : null })}</span>
            <i /><span className="glt">{on.length > 1 ? `${on.length} lives` : `${on[0].label} en live`}</span><span className="gls">Live</span>
          </Link> : null

  const NAV = [
    { to: '/', label: 'Accueil', icon: <IHome />, end: true },
    { to: '/live', label: 'Live', icon: <ILive />, badge: on.length || undefined },
    { to: '/videos', label: 'Vidéos', icon: <IVideos /> },
    { to: '/potes', label: 'Potes Casters', icon: <IMic /> },
    { to: '/programme', label: 'Agenda', icon: <ICal /> },
    { to: '/notifs', label: 'Notifications', icon: <IBell />, badge: unread || undefined, panel: true },
    { to: '/commu', label: 'Commu', icon: <ITrophy />, badge: nBoost || undefined },
    { to: '/soutenir', label: 'Soutenir', icon: <IHeart /> },
    { to: '/compte', label: 'Compte', icon: <IUser /> },
  ]

  return (
    <div className="shell">
      <aside className="rail" aria-label="Navigation">
        <button className={'rbrand ubtn u-' + uni} onClick={() => setUpop(v => v ? '' : '.rbrand')} aria-expanded={!!upop} aria-haspopup="dialog" aria-label="Changer de chaîne">
          <img src={uniImg} alt="" />{uni === 'cbtv' ? <span>COMEBACK<b>TV</b></span> : <span className="uname2">{UNIVERSES[uni].name}</span>}<i className="uchev" aria-hidden="true" />
        </button>
        <nav>
          {NAV.filter(r => !r.panel && r.to !== '/compte').map(r => r.panel ? (
            <button key={r.to} className={'ri' + (notif ? ' on' : '')} onClick={() => setNotif('fil')}>
              {r.icon}<span className="rl"><i className="led" />{r.label}</span>{r.badge ? <em className="rbdg n">{r.badge}</em> : null}
            </button>
          ) : (
            <NavLink key={r.to} to={r.to} end={r.end} className={({ isActive }) => 'ri' + (isActive ? ' on' : '') + (r.to === '/live' && isLive ? ' hot' : '')}>
              {r.icon}<span className="rl"><i className="led" />{r.label}</span>{r.badge ? <em className={'rbdg' + (r.to === '/notifs' ? ' n' : '')}>{r.badge}</em> : null}
            </NavLink>
          ))}
        </nav>
        <div className="rme">
          <button className={'ri' + (notif ? ' on' : '')} onClick={() => setNotif(v => (v ? false : 'fil'))} aria-expanded={!!notif}>
            <IBell /><span className="rl"><i className="led" />Notifications</span>{unread ? <em className="rbdg n">{unread > 9 ? '9+' : unread}</em> : null}
          </button>
          {caster ? <NavLink to="/espace" className={({ isActive }) => 'ri' + (isActive ? ' on' : '')}><IUser /><span className="rl"><i className="led" />Mon espace</span></NavLink> : null}
          {admin ? <NavLink to="/admin" className={({ isActive }) => 'ri radm' + (isActive ? ' on' : '')}><IShield /><span className="rl"><i className="led" />Admin</span></NavLink> : null}
          {user ? (
            <div className="raccw">
              <button className={'ri racc' + (accm ? ' on' : '')} onClick={() => setAccm(!accm)} aria-expanded={accm} aria-haspopup="menu">
                <Pic src={ph} fb={<b className="rini">{ini}</b>} /><span className="rl"><i className="led" />{profile.name.split(' ')[0]}</span>
              </button>
              {accm ? (<>
                <div className="raccbg" onClick={() => setAccm(false)} />
                <div className="raccm" role="menu">
                  <Link to="/commu/compte" role="menuitem" onClick={() => setAccm(false)}>Mon profil</Link>
                  <Link to="/reglages" role="menuitem" onClick={() => setAccm(false)}>Réglages</Link>
                  <button role="menuitem" onClick={() => { setAccm(false); logout() }}>Se déconnecter</button>
                </div>
              </>) : null}
            </div>
          ) : (
            <NavLink to="/commu/compte" className="ri racc rlog"><IUser /><span className="rl"><i className="led" />Se connecter</span></NavLink>
          )}
        </div>
        <div className="rfoot">{isLive ? <span className="onair"><i />{on.length} en live</span> : <span className="offair">Personne en live</span>}</div>
      </aside>

      <div className="main">
        <header className="gh">
          <button className={'gbrand ubtn u-' + uni} onClick={() => setUpop(v => v ? '' : '.gbrand')} aria-expanded={!!upop} aria-haspopup="dialog" aria-label="Changer de chaîne">
            <img src={uniImg} alt="" />
            {uni === 'cbtv' ? <span className="gn">COMEBACK<b>TV</b></span> : <span className="gn uname2">{UNIVERSES[uni].name}</span>}
            <i className="uchev" aria-hidden="true" />
          </button>
          {onebar && desk ? null : pill}
          <div className="gact">
          <button className="bell" onClick={() => setNotif(v => (v ? false : 'fil'))} aria-expanded={!!notif} aria-label={`Notifications${unread ? ` (${unread} nouvelles)` : ''}`}><IBell />{unread ? <em>{unread > 9 ? '9+' : unread}</em> : null}</button>
          <button className="burger" onClick={() => setMenu(true)} aria-label="Menu" aria-expanded={menu}><IMenu /></button>
          {ent && !desk ? <button className={'me' + (user ? ' in' : '')} onClick={() => setMenu(true)} aria-label="Menu et compte" aria-expanded={menu}>
            {user ? <Pic src={ph} fb={<b>{ini}</b>} /> : <IUser />}
          </button> : <Link to="/commu/compte" className={'me' + (user ? ' in' : '')} aria-label={user ? 'Mon profil' : 'Se connecter'}>
            {user ? <Pic src={ph} fb={<b>{ini}</b>} /> : <IUser />}
          </Link>}
          </div>
        </header>
        <AnnonceBar items={annonces.filter(a => (a.targets || ['cbtv']).includes(uni))} uid={user?.uid} extra={onebar && desk ? pill : null} />
        <main className="content">{children}</main>
      </div>

      {menu ? (
        <div className="sheet" role="dialog" aria-modal="true" aria-label="Menu" onClick={() => setMenu(false)}>
          <div className="sbox" onClick={e => e.stopPropagation()}>
            {user ? (
              <div className="sacc">
                <button className="sx" onClick={() => setMenu(false)} aria-label="Fermer"><IClose /></button>
                <Link to="/commu/compte" className="sme" onClick={() => setMenu(false)}>
                  <Pic src={ph} fb={<span className="pav">{ini}</span>} />
                  <span><b>{profile.name}</b><small>Niv. {lv.n} · {lv.title} · {(me?.total || 0).toLocaleString('fr-FR')} pts</small>
                    <i className="slv" aria-hidden="true"><i style={{ width: lv.pct + '%' }} /></i></span>
                </Link>
                <div className="sacts">
                  <Link to="/commu/compte" onClick={() => setMenu(false)}><IUser />Mon profil</Link>
                  <Link to="/reglages" onClick={() => setMenu(false)}><IGear />Réglages</Link>
                  <button onClick={() => { setMenu(false); logout() }}><ILogout />Déconnexion</button>
                </div>
              </div>
            ) : (
              <div className="shd">
                <Link to="/commu/compte" className="btn" onClick={() => setMenu(false)}>Se connecter</Link>
                <button className="mini" onClick={() => setMenu(false)} aria-label="Fermer"><IClose /></button>
              </div>
            )}
            <nav className="sgrid">
              {NAV.filter(n => n.to !== '/compte').map(n => n.panel ? (
                <button key={n.to} className="sit" onClick={() => { setMenu(false); setNotif('fil') }}>
                  {n.icon}<span><i className="led" />{n.label}</span>{n.badge ? <em>{n.badge}</em> : null}
                </button>
              ) : (
                <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => 'sit' + (isActive ? ' on' : '') + (n.to === '/live' && isLive ? ' hot' : '')}>
                  {n.icon}<span><i className="led" />{n.label}</span>{n.badge ? <em>{n.badge}</em> : null}
                </NavLink>
              ))}
              {caster ? <NavLink to="/espace" className="sit"><IUser /><span><i className="led" />Mon espace caster</span></NavLink> : null}
              {admin ? <NavLink to="/admin" className="sit"><IShield /><span><i className="led" />Admin</span></NavLink> : null}
            </nav>
            <h4 className="cap">Les chaînes</h4>
            <nav className="sunis">
              {(['cbtv', 'tkl', 'funka', 'koka'] as UniId[]).map(id => (
                <Link key={id} to={`/caster/${id}`} className={'suni u-' + id}>
                  <img src={id === 'cbtv' ? '/img/logo.jpg' : `/img/${id}.jpg`} alt="" /><span>{UNIVERSES[id].name}</span>{on.some(c => c.id === id) ? <i /> : null}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      ) : null}

      <nav className="dock d5" aria-label="Navigation principale">
        <NavLink to="/" end className={({ isActive }) => 'db' + (isActive ? ' on' : '')}><IHome /><span className="dl"><i className="led" />Accueil</span></NavLink>
        <NavLink to="/videos" className={({ isActive }) => 'db' + (isActive ? ' on' : '')}><IVideos /><span className="dl"><i className="led" />Vidéos</span></NavLink>
        <Link to="/live" className={'dc' + (isLive ? ' hot' : '') + (pathname.startsWith('/live') ? ' on' : '')} aria-label="Live">
          <span className="dcb"><ILive /></span>
          <span className="dl"><i className="led" />Live</span>
          {isLive ? <em className="dbdg">{on.length}</em> : null}
        </Link>
        <NavLink to="/commu" className={({ isActive }) => 'db' + (isActive ? ' on' : '')} aria-label={nBoost ? `Commu, ${nBoost} booster${nBoost > 1 ? 's' : ''} à ouvrir` : undefined}><ITrophy /><span className="dl"><i className="led" />Commu</span>{nBoost ? <em className="dbdg bst">{nBoost}</em> : null}</NavLink>
        <NavLink to="/soutenir" className={({ isActive }) => 'db' + (isActive ? ' on' : '')}><IHeart /><span className="dl"><i className="led" />Soutenir</span></NavLink>
      </nav>
      {notif ? <NotifPanel tab0={notif} onClose={() => setNotif(false)} /> : null}
      <Tuto />

      {upop ? <UniPop cur={uni} anchor={upop} onClose={closeUpop} /> : null}
    </div>
  )
}
