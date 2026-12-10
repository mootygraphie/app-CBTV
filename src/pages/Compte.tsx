import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useSite } from '../lib/data'
import { enablePush, disablePush, pushAvailable, pushToken } from '../lib/push'
import { IBell, IShield, IShare } from '../components/Icons'
import { Empty, Section, VideoCard } from '../components/UI'
import { LoginPanel } from '../components/Members'

export default function Compte() {
  const { user, admin, logout, saved } = useAuth()
  const site = useSite()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const next = sp.get('next')
  const [canPush, setCanPush] = useState(false)
  const [push, setPush] = useState(Boolean(pushToken()))
  const [msg, setMsg] = useState('')
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = matchMedia('(display-mode: standalone)').matches
  useEffect(() => { pushAvailable().then(setCanPush) }, [])
  useEffect(() => { if (user && next) nav(next, { replace: true }) }, [user])

  if (!user) return <div className="page"><h1 className="ti">Mon compte</h1><LoginPanel /></div>

  const toggle = async () => {
    setMsg('')
    try {
      if (push) { await disablePush(); setPush(false) }
      else { await enablePush(site.vapidKey, user.uid); setPush(true); setMsg('Alertes activées : tu seras prévenu dès qu\'un live démarre.') }
    } catch (e) { setMsg((e as Error).message) }
  }
  return (
    <div className="page">
      <h1 className="ti">Mon compte</h1>
      <div className="card prof">
        {user.photoURL ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" /> : <span className="pav">{(user.displayName || user.email || '?')[0].toUpperCase()}</span>}
        <div><b>{user.displayName || 'Membre CBTV'}</b><small>{user.email}</small><span className="mbadge">Membre</span></div>
        <button className="btn ghost" onClick={logout}>Déconnexion</button>
      </div>

      <Section title="Ma liste" more={saved.length ? <span className="lbl">{saved.length} vidéo{saved.length > 1 ? 's' : ''}</span> : undefined}>
        {saved.length ? <div className="vgrid">{saved.map(v => <VideoCard key={v.id} v={v} />)}</div>
          : <Empty>Ouvre une vidéo et touche « Ma liste » pour la garder de côté.</Empty>}
      </Section>

      <Section title="Alertes de live">
        <div className="card setr">
          <IBell />
          <div><b>Prévenu quand un live démarre</b><small>{canPush ? 'Une notification par live, rien d\'autre.' : ios && !standalone ? 'Sur iPhone et iPad : installe d\'abord l\'app sur l\'écran d\'accueil (voir ci-dessous).' : 'Non disponible sur ce navigateur.'}</small></div>
          <button className={'tgl' + (push ? ' on' : '')} onClick={toggle} disabled={!canPush} aria-pressed={push} aria-label="Alertes de live" />
        </div>
        {msg ? <p className="note">{msg}</p> : null}
      </Section>

      {!standalone ? (
        <Section title="Installer l'app">
          <div className="card setr">
            <IShare />
            <div><b>{ios ? 'iPhone et iPad' : 'Android et ordinateur'}</b><small>{ios ? 'Dans Safari : bouton Partager, puis « Sur l\'écran d\'accueil ».' : 'Menu du navigateur, puis « Installer l\'application ».'}</small></div>
          </div>
        </Section>
      ) : null}

      {admin ? (
        <Section title="Équipe">
          <Link className="card setr" to="/admin"><IShield /><div><b>Espace admin</b><small>Programme, cagnotte, annonces, sondages, questions, liens.</small></div></Link>
        </Section>
      ) : null}
      <p className="fine">On garde ton pseudo, ton avatar, ta liste et tes votes. Rien n'est revendu, et tu peux demander la suppression de ton compte à tout moment.</p>
    </div>
  )
}
