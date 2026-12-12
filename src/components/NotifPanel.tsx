// Volet des notifications : s'ouvre par-dessus l'app (le live continue derrière).
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useSite } from '../lib/data'
import { useFeed, useFollows, useSeen, follows, markSeen } from '../lib/notifs'
import { enablePush, disablePush, pushAvailable, pushToken } from '../lib/push'
import { FeedCard, FollowGrid } from '../pages/Notifs'
import { IBell, IClose, ICheck } from './Icons'

export default function NotifPanel({ onClose }: { onClose: () => void }) {
  const { user } = useAuth()
  const site = useSite()
  const { items, ready } = useFeed()
  const [f] = useFollows(user?.uid)
  const seen = useSeen(user?.uid)
  const [tab, setTab] = useState<'fil' | 'reglages'>('fil')
  const [canPush, setCanPush] = useState(false)
  const [push, setPush] = useState(Boolean(pushToken()))
  const [msg, setMsg] = useState('')
  useEffect(() => { pushAvailable().then(setCanPush) }, [])
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [onClose])
  const list = items.filter(i => follows(f, i))
  const unread = list.filter(i => i.at > seen).length
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const togglePush = async () => {
    setMsg('')
    try { if (push) { await disablePush(); setPush(false) } else { await enablePush(site.vapidKey, user?.uid, ['live', ...f]); setPush(true); setMsg('Notifications activées sur cet appareil.') } }
    catch (e) { setMsg((e as Error).message) }
  }
  return (
    <div className="npanel" role="dialog" aria-modal="true" aria-label="Notifications" onClick={onClose}>
      <div className="nbox" onClick={e => e.stopPropagation()}>
        <div className="nhd">
          <b>Notifications{unread ? <em>{unread}</em> : null}</b>
          <button className="mini" onClick={() => markSeen(user?.uid)} disabled={!unread}><ICheck />Tout marquer comme lu</button>
          <button className="mini ic" onClick={onClose} aria-label="Fermer"><IClose /></button>
        </div>
        <div className="chips ntabs">{([['fil', 'Fil d\'actu'], ['reglages', 'Mes abonnements']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <div className="nbody">
          {tab === 'fil' ? (
            list.length ? <div className="feed">{list.map(i => <div key={i.id} className={i.at > seen ? 'nunread' : ''}><FeedCard it={i} full /></div>)}</div>
              : <p className="note">{ready ? 'Rien de neuf pour l\'instant. Les nouveaux lives, vidéos et rendez-vous de ceux que tu suis apparaîtront ici.' : 'Chargement…'}</p>
          ) : (<>
            <p className="note">Coche ce qui t'intéresse : le fil d'actu et les notifications suivent ces choix.</p>
            <FollowGrid />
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
