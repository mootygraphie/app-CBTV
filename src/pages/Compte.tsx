import { useUx } from '../lib/ux'
import { useEffect, useState } from 'react'
import { openTuto } from '../components/Tuto'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { doc, setDoc } from 'firebase/firestore'
import { onSnapshot } from '../lib/boot'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { useSite, DEMO } from '../lib/data'
import { useMyPoints, useBoard, level, earnedBadges, BADGES, ym, useNoSpoil } from '../lib/game'
import { enablePush, disablePush, pushAvailable, pushToken, setPushTopics } from '../lib/push'
import { startConnect, finishConnect, type Linked } from '../lib/connect'
import { IBell, IShield, IShare, ILink, IUser } from '../components/Icons'
import { BrandIcon } from '../components/Icons'
import { Empty, Section, VideoCard } from '../components/UI'
import { LoginPanel } from '../components/Members'

type Prefs = { pseudo?: string; hidden?: boolean; accounts?: { twitch?: Linked; discord?: Linked }; topics?: string[] }
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

export default function Compte() {
  const { user, admin, caster, logout, saved } = useAuth()
  const btnNew = useUx('boutons')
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
    setPrefs({}); setPseudo(''); setMsg('')
    if (!user || !db || DEMO) return
    let first = true
    return onSnapshot(doc(db, 'users', user.uid), s => { const d = (s.data() || {}) as Prefs; setPrefs(d); if (first) { setPseudo(d.pseudo || ''); first = false } }, () => {})
  }, [user?.uid])
  // retour de Twitch ou Discord
  useEffect(() => {
    if (!user || !location.hash.includes('access_token')) return
    finishConnect(site.oauth, site.channels.find(c => c.id === 'cbtv')?.twitch || '', user.uid)
      .then(r => { if (r && db) return setDoc(doc(db, 'users', user.uid), { accounts: { [r.provider]: r.data } }, { merge: true }).then(() => setMsg(`Compte ${r.provider === 'twitch' ? 'Twitch' : 'Discord'} relié ✓`)) })
      .catch(e => setMsg((e as Error).message))
  }, [user?.uid, site.oauth.twitch])

  if (!user) return <div className="page"><h1 className="ti">Mon compte</h1><LoginPanel /></div>

  const save = (d: Partial<Prefs>) => { setPrefs(p => ({ ...p, ...d })); if (db && !DEMO) setDoc(doc(db, 'users', user.uid), d, { merge: true }).catch(() => {}) }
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
        <span className="pbg fduo u-cbtv" aria-hidden="true"><i className="dph" style={{ backgroundImage: 'url(/img/v-rsl.jpg)' }} /><i className="dtn" /><i className="dsh" /><i className="dgr" /></span>
        <div><b>{prefs.pseudo || user.displayName || 'Membre CBTV'}</b><small>Niv. {lv.n} · {lv.title} · {(me?.total || 0).toLocaleString('fr-FR')} pts</small>
          <span className="plv"><i style={{ width: lv.pct + '%' }} /></span><small className="plvt">{lv.next ? `Plus que ${lv.toNext.toLocaleString('fr-FR')} pts avant « ${lv.next} »` : 'Niveau maximum !'}</small>
          <span className="bdgs"><em className="mb">Membre</em>{admin ? <em>Équipe</em> : null}{caster ? <em>Caster</em> : null}{acc.twitch?.sub ? <em>Sub Twitch</em> : null}{earnedBadges(me).map(k => <em key={k} title={BADGES[k].desc}>{BADGES[k].label}</em>)}</span>
        </div>
        {btnNew ? null : <button className="btn ghost" onClick={logout}>Déconnexion</button>}
      </div>
      {msg ? <p className="note">{msg}</p> : null}

      <Section title="Ton mois sur la CBTV">
        <div className="card recap">
          <div className="rgrid">
            <span className="t1"><i className="ric">⚡</i><b>{monthPts.toLocaleString('fr-FR')}</b><small>points ce mois</small></span>
            <span className="t2"><i className="ric">🏆</i><b>{rank ? `#${rank}` : '–'}</b><small>au classement</small></span>
            <span className="t3"><i className="ric">🎯</i><b>{stats.pronoOk || 0}/{stats.pronoN || 0}</b><small>pronos gagnés</small></span>
            <span className="t4"><i className="ric">📅</i><b>{stats.days || 0}</b><small>jours de présence</small></span>
            <span className="t5"><i className="ric">🔥</i><b>{stats.quizStreak || 0}</b><small>jours de quiz d'affilée</small></span>
            <span className="t6"><i className="ric">🚀</i><b>{lv.pct} %</b><small>vers « {lv.next || 'max'} »</small></span>
          </div>
          <div className="row"><button className="btn" onClick={shareRecap}><IShare />Partager mon récap</button><Link className="btn ghost" to="/commu">Jouer</Link></div>
        </div>
      </Section>

      {site.oauth.twitch ? (
        <Section title="Compte Twitch">
          <div className="card accs">
            {(() => { const a = acc.twitch; return (
              <div className="setr acc">
                <span className="si tw"><BrandIcon k="twitch" /></span>
                <div><b>Twitch{a ? ` · ${a.name}` : ''}</b><small>{a ? [a.sub ? 'Abonné à la CBTV ✓' : 'Pas abonné à la CBTV', a.follow ? 'suit la chaîne' : ''].filter(Boolean).join(' · ') : 'Affiche ton pseudo Twitch et ton badge de sub sur ton profil.'}</small></div>
                {a ? <button className="mini" onClick={() => unlink('twitch')}>Délier</button> : <button className="mini" onClick={() => startConnect('twitch', site.oauth.twitch, user.uid)}><ILink />Relier</button>}
              </div>
            ) })()}
          </div>
        </Section>
      ) : null}

      <Section title="Ma liste" more={saved.length ? <span className="lbl">{saved.length} vidéo{saved.length > 1 ? 's' : ''}</span> : undefined}>
        {saved.length ? <div className="vgrid">{saved.map(v => <VideoCard key={v.id} v={v} />)}</div>
          : <Empty>Ouvre une vidéo et touche « Ma liste » pour la garder de côté.</Empty>}
      </Section>

      <Section title="Premiers pas"><button className="btn ghost" onClick={openTuto}>Revoir le petit tuto</button></Section>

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

      {caster ? (
        <Section title="Caster">
          <Link className={'card setr u-' + caster} to="/espace"><IUser /><div><b>Mon espace caster</b><small>Ma photo, ma bio, mes liens (Twitch, Discord, Ko‑fi…) et mes annonces sur la CBTV ou ma page.</small></div></Link>
        </Section>
      ) : null}
      {admin ? (
        <Section title="Équipe">
          <Link className="card setr" to="/admin"><IShield /><div><b>Espace admin</b><small>Programme, pronos, cartes, clips, résultats, soutiens, réglages.</small></div></Link>
        </Section>
      ) : null}
      {btnNew ? <button className="logout" onClick={logout}>Se déconnecter</button> : null}
      <p className="fine">On garde ton pseudo, ton avatar, ta liste, tes votes et tes points. Rien n'est revendu. Pour supprimer ton compte et tes données, écris à l'équipe sur Discord.</p>
    </div>
  )
}
