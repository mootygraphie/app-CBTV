import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { doc, onSnapshot, setDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { useSite, DEMO } from '../lib/data'
import { useMyPoints, useBoard, level, earnedBadges, BADGES, ym, useNoSpoil } from '../lib/game'
import { enablePush, disablePush, pushAvailable, pushToken, setPushTopics } from '../lib/push'
import { startConnect, finishConnect, type Linked } from '../lib/connect'
import { IBell, IShield, IShare, ILink } from '../components/Icons'
import { BrandIcon } from '../components/Icons'
import { Empty, Section, VideoCard } from '../components/UI'
import { LoginPanel } from '../components/Members'

type Prefs = { pseudo?: string; hidden?: boolean; accounts?: { twitch?: Linked; discord?: Linked }; topics?: string[] }
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

export default function Compte() {
  const { user, admin, logout, saved } = useAuth()
  const site = useSite()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const next = sp.get('next')
  const me = useMyPoints(user?.uid)
  const board = useBoard()
  const [noSpoil, setNoSpoil] = useNoSpoil()
  const [prefs, setPrefs] = useState<Prefs>({})
  const [canPush, setCanPush] = useState(false)
  const [push, setPush] = useState(Boolean(pushToken()))
  const [msg, setMsg] = useState('')
  const [pseudo, setPseudo] = useState('')
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = matchMedia('(display-mode: standalone)').matches
  useEffect(() => { pushAvailable().then(setCanPush) }, [])
  useEffect(() => { if (user && next) nav(next, { replace: true }) }, [user])
  useEffect(() => {
    if (!user || !db || DEMO) return
    return onSnapshot(doc(db, 'users', user.uid), s => { const d = (s.data() || {}) as Prefs; setPrefs(d); setPseudo(p => p || d.pseudo || '') }, () => {})
  }, [user?.uid])
  // retour de Twitch ou Discord
  useEffect(() => {
    if (!user || !location.hash.includes('access_token')) return
    finishConnect(site.oauth, site.channels.find(c => c.id === 'cbtv')?.twitch || '')
      .then(r => { if (r && db) return setDoc(doc(db, 'users', user.uid), { accounts: { [r.provider]: r.data } }, { merge: true }).then(() => setMsg(`Compte ${r.provider === 'twitch' ? 'Twitch' : 'Discord'} relié ✓`)) })
      .catch(e => setMsg((e as Error).message))
  }, [user?.uid, site.oauth.twitch])

  if (!user) return <div className="page"><h1 className="ti">Mon compte</h1><LoginPanel /></div>

  const save = (d: Partial<Prefs>) => { setPrefs(p => ({ ...p, ...d })); if (db && !DEMO) setDoc(doc(db, 'users', user.uid), d, { merge: true }).catch(() => {}) }
  const topics = prefs.topics || site.channels.filter(c => c.twitch || c.youtube).map(c => 'live_' + c.id)
  const toggle = async () => {
    setMsg('')
    try {
      if (push) { await disablePush(); setPush(false) }
      else { await enablePush(site.vapidKey, user.uid, topics); setPush(true); setMsg('Alertes activées : tu seras prévenu dès qu\'un live démarre.') }
    } catch (e) { setMsg((e as Error).message) }
  }
  const togTopic = (t: string) => { const n = topics.includes(t) ? topics.filter(x => x !== t) : [...topics, t]; save({ topics: n }); setPushTopics(n).catch(() => {}) }
  const unlink = (k: 'twitch' | 'discord') => save({ accounts: { ...prefs.accounts, [k]: null as unknown as Linked } })

  const lv = level(me?.total || 0)
  const cur = ym()
  const monthPts = me?.months?.[cur] || 0
  const rank = (board?.month || []).findIndex(p => p.uid === user.uid) + 1
  const stats = me?.stats || {}
  const recap = `Mon mois de ${MONTHS[new Date().getMonth()]} sur la CBTV : ${monthPts} pts${rank ? `, ${rank}e du classement` : ''}, ${stats.pronoOk || 0} pronos gagnés, niveau ${lv.n} « ${lv.title} ». ${location.origin}`
  const shareRecap = () => { if (navigator.share) navigator.share({ text: recap }).catch(() => {}); else { navigator.clipboard?.writeText(recap); setMsg('Récap copié ✓') } }
  const acc = prefs.accounts || {}

  return (
    <div className="page compte">
      <h1 className="ti">Mon compte</h1>
      <div className="card prof">
        {user.photoURL ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" /> : <span className="pav">{(user.displayName || user.email || '?')[0].toUpperCase()}</span>}
        <div><b>{prefs.pseudo || user.displayName || 'Membre CBTV'}</b><small>Niv. {lv.n} · {lv.title} · {(me?.total || 0).toLocaleString('fr-FR')} pts</small>
          <span className="bdgs"><em className="mb">Membre</em>{admin ? <em>Équipe</em> : null}{acc.twitch?.sub ? <em>Sub Twitch</em> : null}{earnedBadges(me).map(k => <em key={k} title={BADGES[k].desc}>{BADGES[k].label}</em>)}</span>
        </div>
        <button className="btn ghost" onClick={logout}>Déconnexion</button>
      </div>
      {msg ? <p className="note">{msg}</p> : null}

      <Section title="Ton mois sur la CBTV">
        <div className="card recap">
          <div className="rgrid">
            <span><b>{monthPts.toLocaleString('fr-FR')}</b><small>points ce mois</small></span>
            <span><b>{rank ? `#${rank}` : '–'}</b><small>au classement</small></span>
            <span><b>{stats.pronoOk || 0}/{stats.pronoN || 0}</b><small>pronos gagnés</small></span>
            <span><b>{stats.days || 0}</b><small>jours de présence</small></span>
            <span><b>{stats.bingoLines || 0}</b><small>lignes de bingo</small></span>
            <span><b>{lv.pct} %</b><small>vers « {lv.next || 'max'} »</small></span>
          </div>
          <div className="row"><button className="btn" onClick={shareRecap}><IShare />Partager mon récap</button><Link className="btn ghost" to="/jeu">Jouer</Link></div>
        </div>
      </Section>

      <Section title="Comptes reliés">
        <div className="card accs">
          {([['twitch', 'Twitch', 'Affiche ton pseudo Twitch et ton badge de sub.'], ['discord', 'Discord', 'Retrouve-toi plus facilement sur le serveur de la commu.']] as const).map(([k, label, why]) => {
            const a = acc[k]
            const id = site.oauth[k]
            return (
              <div key={k} className="setr acc">
                <span className={'si ' + (k === 'twitch' ? 'tw' : 'dc')}><BrandIcon k={k} /></span>
                <div><b>{label}{a ? ` · ${a.name}` : ''}</b><small>{a ? (k === 'twitch' ? [a.sub ? 'Abonné à la CBTV ✓' : 'Pas abonné à la CBTV', a.follow ? 'suit la chaîne' : ''].filter(Boolean).join(' · ') : 'Relié') : id ? why : 'Bientôt disponible : l\'équipe doit d\'abord créer l\'appli ' + label + '.'}</small></div>
                {a ? <button className="mini" onClick={() => unlink(k)}>Délier</button> : <button className="mini" disabled={!id} onClick={() => startConnect(k, id)}><ILink />Relier</button>}
              </div>
            )
          })}
          <div className="setr acc"><span className="si gg"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285f4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3zM12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22zM6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2zM12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 6 12 6z" /></svg></span>
            <div><b>Google · YouTube</b><small>{user.email ? `Connecté : ${user.email}` : 'Connexion par e-mail'}</small></div><span className="okc">✓</span></div>
          {([['x', 'X (Twitter)', 'X ne propose plus de connexion gratuite pour les applis : on affiche les posts de la CBTV dans le fil d\'actu.'], ['instagram', 'Instagram', 'Instagram ne permet pas de relier un compte de fan : les posts de la CBTV arrivent dans le fil d\'actu.'], ['battlenet', 'Battle.net', 'Ton rang StarCraft II sur ton profil : demande un petit serveur (prévu dans une prochaine version).']] as const).map(([k, label, why]) => (
            <div key={k} className="setr acc off"><span className={'si ' + k}><BrandIcon k={k} /></span><div><b>{label}</b><small>{why}</small></div><span className="soon">Bientôt</span></div>
          ))}
          <small className="hint">Relier un compte est facultatif. On lit seulement ton pseudo (et ton statut de sub pour Twitch), on ne publie jamais rien à ta place. Pour écrire dans le chat, la connexion Twitch se fait directement dans le chat du live.</small>
        </div>
      </Section>

      <Section title="Ma liste" more={saved.length ? <span className="lbl">{saved.length} vidéo{saved.length > 1 ? 's' : ''}</span> : undefined}>
        {saved.length ? <div className="vgrid">{saved.map(v => <VideoCard key={v.id} v={v} />)}</div>
          : <Empty>Ouvre une vidéo et touche « Ma liste » pour la garder de côté.</Empty>}
      </Section>

      <Section title="Notifications">
        <Link className="card setr" to="/notifs"><IBell /><div><b>Mes abonnements et notifications</b><small>Choisis qui suivre (CBTV, TKL, FunKa, Koka) et quoi : lives, vidéos, agenda, actus.</small></div></Link>
      </Section>

      <Section title="Préférences">
        <div className="card form pad">
          <label className="fld"><span>Pseudo affiché au classement</span>
            <div className="row2"><input value={pseudo} onChange={e => setPseudo(e.target.value)} maxLength={24} placeholder={user.displayName || 'Ton pseudo'} /><button className="mini" onClick={() => { save({ pseudo: pseudo.trim().slice(0, 24) }); setMsg('Pseudo enregistré ✓ (visible au prochain calcul du classement)') }}>Enregistrer</button></div>
          </label>
          <div className="setr flat"><div><b>Apparaître au classement</b><small>Désactive pour jouer sans être affiché publiquement.</small></div><button className={'tgl' + (!prefs.hidden ? ' on' : '')} onClick={() => save({ hidden: !prefs.hidden })} aria-pressed={!prefs.hidden} aria-label="Apparaître au classement" /></div>
          <div className="setr flat"><div><b>Mode sans spoil</b><small>Cache les scores tant que tu n'as pas vu le match.</small></div><button className={'tgl' + (noSpoil ? ' on' : '')} onClick={() => setNoSpoil(!noSpoil)} aria-pressed={noSpoil} aria-label="Mode sans spoil" /></div>
        </div>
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
          <Link className="card setr" to="/admin"><IShield /><div><b>Espace admin</b><small>Programme, pronos, bingo, tier lists, clips, résultats, soutiens, réglages.</small></div></Link>
        </Section>
      ) : null}
      <p className="fine">On garde ton pseudo, ton avatar, ta liste, tes votes et tes points. Rien n'est revendu. Pour supprimer ton compte et tes données, écris à l'équipe sur Discord.</p>
    </div>
  )
}
