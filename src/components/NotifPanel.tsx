// Notifications : petit menu flottant sous la cloche (ou à côté sur ordinateur) ; l'app reste visible derrière.
import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useSite } from '../lib/data'
import { useFeed, useFollows, useSeen, follows, markSeen, CREATORS, TYPES } from '../lib/notifs'
import { enablePush, disablePush, pushAvailable, pushToken } from '../lib/push'
import { FeedCard, FollowGrid, BoosterToggle } from '../pages/Notifs'
import { IBell, IClose, ICheck, IGear } from './Icons'

export default function NotifPanel({ onClose, tab0 = 'fil' }: { onClose: () => void; tab0?: 'fil' | 'reglages' }) {
  const { user } = useAuth()
  const site = useSite()
  const { items, ready } = useFeed()
  const [f] = useFollows(user?.uid)
  const seen = useSeen(user?.uid)
  const [tab, setTab] = useState<'fil' | 'abos' | 'reglages'>(tab0)
  const [canPush, setCanPush] = useState(false)
  const [push, setPush] = useState(Boolean(pushToken()))
  const [msg, setMsg] = useState('')
  useEffect(() => { pushAvailable().then(setCanPush) }, [])
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [onClose])
  // position : accroché à la cloche visible (en-tête sur téléphone, barre de gauche sur ordinateur)
  const [pos, setPos] = useState<CSSProperties>({})
  useLayoutEffect(() => {
    const place = () => {
      const el = [...document.querySelectorAll<HTMLElement>('.gact .bell, .rme .ri')].find(e => e.offsetParent)
      if (!el) return
      const r = el.getBoundingClientRect()
      if (innerWidth >= 768) setPos({ left: r.right + 12, bottom: Math.max(10, innerHeight - r.bottom - 10) })
      else setPos({ top: r.bottom + 10, right: 8, ['--ax' as string]: `${innerWidth - 8 - (r.left + r.width / 2) - 7}px` } as CSSProperties)
    }
    place(); addEventListener('resize', place); return () => removeEventListener('resize', place)
  }, [])
  // le fil montre toutes les actus ; les abonnements ne règlent que les notifications
  const list = items
  const unread = list.filter(i => i.at > seen).length
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const togglePush = async () => {
    setMsg('')
    try { if (push) { await disablePush(); setPush(false) } else { await enablePush(site.vapidKey, user?.uid, ['live', ...f]); setPush(true); setMsg('Notifications activées sur cet appareil.') } }
    catch (e) { setMsg((e as Error).message) }
  }
  return (
    <div className="npanel" onClick={onClose}>
      <div className="nbox npop" role="dialog" aria-label="Notifications" style={pos} onClick={e => e.stopPropagation()}>
        <div className="nhd">
          <b>Notifications{unread ? <em>{unread}</em> : null}</b>
          <button className="mini" onClick={() => markSeen(user?.uid)} disabled={!unread} title="Tout marquer comme lu" aria-label="Tout marquer comme lu"><ICheck />Tout lu</button>
          <button className="mini ic" onClick={onClose} aria-label="Fermer"><IClose /></button>
        </div>
        <div className="chips ntabs">
          {([['fil', 'Fil d\'actu'], ['abos', 'Mes abonnements']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
          <button className={'ngear' + (tab === 'reglages' ? ' on' : '')} onClick={() => setTab('reglages')} aria-label="Paramètres des notifications (toutes les chaînes)" title="Paramètres des notifications"><IGear /></button>
        </div>
        <div className="nbody">
          {tab === 'fil' ? (
            list.length ? <div className="feed">{list.map(i => <div key={i.id} className={i.at > seen ? 'nunread' : ''}><FeedCard it={i} /></div>)}</div>
              : <p className="note">{ready ? 'Rien de neuf pour l\'instant. Les nouveaux lives, vidéos et rendez-vous de ceux que tu suis apparaîtront ici.' : 'Chargement…'}</p>
          ) : tab === 'abos' ? (
            <div className="nabos">
              {CREATORS.map(c => {
                const on = TYPES.filter(t => f.includes(`${t.id}_${c.id}`))
                return (
                  <Link key={c.id} to={`/caster/${c.id}`} onClick={onClose} className={'nabo u-' + c.id + (on.length ? '' : ' off')}>
                    <img src={c.img} alt="" />
                    <span><b>{c.name}</b><small>{on.length === TYPES.length ? 'Tout' : on.length ? on.map(t => t.name).join(' · ') : 'Aucune alerte'}</small></span>
                    <i className="ulgo" aria-hidden="true">›</i>
                  </Link>
                )
              })}
              <button className="mini" onClick={() => setTab('reglages')}><IGear />Tout régler</button>
            </div>
          ) : (<>
            <p className="note">Coche ce qui t'intéresse : le fil d'actu et les notifications suivent ces choix.</p>
            <FollowGrid />
            <div style={{ marginTop: 14 }}><BoosterToggle /></div>
            <div className="card setr" style={{ marginTop: 14 }}>
              <IBell />
              <div><b>Notifications sur cet appareil</b><small>{canPush ? 'Selon tes abonnements. Tu peux tout couper à tout moment.' : ios ? 'Sur iPhone et iPad : installe d\'abord l\'app sur l\'écran d\'accueil (Safari > Partager > Sur l\'écran d\'accueil).' : 'Non disponible sur ce navigateur.'}</small></div>
              <button className={'tgl' + (push ? ' on' : '')} onClick={togglePush} disabled={!canPush} aria-pressed={push} aria-label="Notifications sur cet appareil" />
            </div>
            {msg ? <p className="note">{msg}</p> : null}
            {!user ? <p className="note"><Link to="/compte" onClick={onClose}>Connecte-toi</Link> pour retrouver tes abonnements sur tous tes appareils.</p> : null}
          </>)}
        </div>
      </div>
    </div>
  )
}
