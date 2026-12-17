// Commu › Accueil : le profil (photo, pseudo, niveau), le quiz et les sondages, le classement, le barème et les réglages du compte
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useUx } from '../lib/ux'
import { openTuto } from '../components/Tuto'
import { useAuth } from '../lib/auth'
import { usePolls } from '../lib/data'
import { useMyPoints, useBoard, level, earnedBadges, ym, useNoSpoil, POINTS } from '../lib/game'
import { QUIZ_PTS, XP, XP_BOOSTER } from '../lib/fun'
import { IBell, IShield, IShare, IUser } from '../components/Icons'
import { Empty, Section, VideoCard } from '../components/UI'
import { LoginPanel } from '../components/Members'
import { Leaderboard } from '../components/Game'
import { QuizCard } from '../components/Fun'
import ProfileHead from '../components/Profile'
import { PollCard } from './Commu'

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const TABS = [['jouer', 'Jouer'], ['classement', 'Classement'], ['points', 'Points'], ['reglages', 'Réglages']] as const

export function AccueilBody() {
  const { user, admin, caster, logout, saved, profile, saveProfile } = useAuth()
  const btnNew = useUx('boutons')
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const next = sp.get('next')
  const { sub, sub2 } = useParams()
  const tab = sub === 'classement' ? 'classement' : sub === 'bareme' || sub === 'points' ? 'points' : sub === 'reglages' ? 'reglages' : 'jouer'
  const setTab = (k: string) => nav(k === 'jouer' ? '/commu/accueil' : '/commu/accueil/' + k, { replace: true })
  const me = useMyPoints(user?.uid)
  const board = useBoard()
  const polls = usePolls()
  const [noSpoil, setNoSpoil] = useNoSpoil()
  const [login, setLogin] = useState(Boolean(next))
  const [msg, setMsg] = useState('')
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = matchMedia('(display-mode: standalone)').matches
  useEffect(() => { if (user && next) nav(next, { replace: true }) }, [user])

  const lv = level(me?.total || 0)
  const monthPts = me?.months?.[ym()] || 0
  const rank = user ? (board?.month || []).findIndex(p => p.uid === user.uid) + 1 : 0
  const stats = me?.stats || {}
  const recap = `Mon mois de ${MONTHS[new Date().getMonth()]} sur la CBTV : ${monthPts} pts${rank ? `, ${rank}e du classement` : ''}, niveau ${lv.n} « ${lv.title} ». ${location.origin}`
  const shareRecap = () => { if (navigator.share) navigator.share({ text: recap }).catch(() => {}); else { navigator.clipboard?.writeText(recap); setMsg('Récap copié ✓') } }

  return (
    <div className="jeu cacc">
      {user ? <ProfileHead /> : login ? <LoginPanel /> : (
        <div className="card mylv guest"><div className="lvt"><b>Rejoins la commu</b><small>Quiz du jour, sondages, album de cartes : gagne des points, monte de niveau et grimpe au classement.</small></div><button className="btn" onClick={() => setLogin(true)}>Se connecter</button></div>
      )}
      {user ? (
        <div className="card recap rcp2">
          <div className="rgrid">
            <span className="t1"><i className="ric">⚡</i><b>{monthPts.toLocaleString('fr-FR')}</b><small>points ce mois</small></span>
            <span className="t2"><i className="ric">🏆</i><b>{rank ? `#${rank}` : '–'}</b><small>au classement</small></span>
            <span className="t3"><i className="ric">🧠</i><b>{stats.quizOk || 0}</b><small>quiz réussis</small></span>
            <span className="t4"><i className="ric">📅</i><b>{stats.days || 0}</b><small>jours de présence</small></span>
            <span className="t5"><i className="ric">🔥</i><b>{stats.quizStreak || 0}</b><small>jours de quiz d'affilée</small></span>
            <span className="t6"><i className="ric">🏅</i><b>{earnedBadges(me).length}</b><small>badges</small></span>
          </div>
          <div className="row"><button className="btn ghost" onClick={shareRecap}><IShare />Partager mon mois</button>{msg ? <small className="mut">{msg}</small> : null}</div>
        </div>
      ) : null}

      <div className="chips">
        {TABS.filter(([k]) => user || k !== 'reglages').map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === 'jouer' ? (<>
        <Section title="Quiz du jour"><QuizCard /></Section>
        <Section title="Sondages">{polls.length ? <div className="g2">{polls.slice(0, 4).map(p => <PollCard key={p.id} p={p} />)}</div> : <Empty>Pas de sondage en ce moment. Pendant les lives, les prédictions se font directement sur Twitch.</Empty>}</Section>
      </>) : tab === 'classement' ? (
        <Section title="Classement"><Leaderboard tab={sub2 === 'total' ? 'all' : 'month'} onTab={t => nav(t === 'all' ? '/commu/accueil/classement/total' : '/commu/accueil/classement', { replace: true })} /></Section>
      ) : tab === 'points' ? (
        <Section title="Comment gagner des points">
          <div className="card pad rules">
            {[
              ['Bonne réponse au quiz du jour', `${QUIZ_PTS} pts · badges à 7 et 30 jours d'affilée`],
              ['Album : nouvelle carte', `${XP.unc} à ${XP.myth} pts selon la rareté · ${XP_BOOSTER} pts par booster`],
              ['Album : hauts faits', 'De 20 à 1 000 pts par palier, et des boosters offerts'],
              ['Vote au clip de la semaine', `${POINTS.clipVote} pts · ${POINTS.clipWin} pts si ton clip gagne`],
              ['Passer sur l\'app (connecté)', `${POINTS.day} pts par jour`],
            ].map(([a, b]) => <div key={a} className="arow"><span><b>{a}</b></span><em>{b}</em></div>)}
            <p className="note">Les points sont calculés automatiquement quelques minutes plus tard. Le classement repart à zéro chaque mois, le total, lui, reste.</p>
          </div>
        </Section>
      ) : user ? (<>
        <Section title="Ma liste" more={saved.length ? <span className="lbl">{saved.length} vidéo{saved.length > 1 ? 's' : ''}</span> : undefined}>
          {saved.length ? <div className="vgrid">{saved.map(v => <VideoCard key={v.id} v={v} />)}</div> : <Empty>Ouvre une vidéo et touche « Ma liste » pour la garder de côté.</Empty>}
        </Section>
        <Section title="Notifications">
          <Link className="card setr" to="/notifs"><IBell /><div><b>Mes abonnements et notifications</b><small>Choisis qui suivre (CBTV, TKL, FunKa, Koka) et quoi : lives, vidéos, agenda, actus.</small></div></Link>
        </Section>
        <Section title="Préférences">
          <div className="card form pad">
            <div className="setr flat"><div><b>Apparaître au classement</b><small>Désactive pour jouer sans être affiché publiquement.</small></div><button className={'tgl' + (!profile.prefs.hidden ? ' on' : '')} onClick={() => saveProfile({ hidden: !profile.prefs.hidden })} aria-pressed={!profile.prefs.hidden} aria-label="Apparaître au classement" /></div>
            <div className="setr flat"><div><b>Mode sans spoil</b><small>Cache les scores tant que tu n'as pas vu le match.</small></div><button className={'tgl' + (noSpoil ? ' on' : '')} onClick={() => setNoSpoil(!noSpoil)} aria-pressed={noSpoil} aria-label="Mode sans spoil" /></div>
          </div>
        </Section>
        {!standalone ? (
          <Section title="Installer l'app">
            <div className="card setr"><IShare /><div><b>{ios ? 'iPhone et iPad' : 'Android et ordinateur'}</b><small>{ios ? 'Dans Safari : bouton Partager, puis « Sur l\'écran d\'accueil ».' : 'Menu du navigateur, puis « Installer l\'application ».'}</small></div></div>
          </Section>
        ) : null}
        <Section title="Premiers pas"><button className="btn ghost" onClick={openTuto}>Revoir le petit tuto</button></Section>
        {caster ? <Section title="Caster"><Link className={'card setr u-' + caster} to="/espace"><IUser /><div><b>Mon espace caster</b><small>Ma photo, ma bio, mes liens et mes annonces.</small></div></Link></Section> : null}
        {admin ? <Section title="Équipe"><Link className="card setr" to="/admin"><IShield /><div><b>Espace admin</b><small>Programme, cartes, clips, résultats, soutiens, réglages.</small></div></Link></Section> : null}
        <button className={btnNew ? 'logout' : 'btn ghost'} onClick={logout}>Se déconnecter</button>
        <p className="fine">On garde ton pseudo, ta photo, ta liste, tes votes et tes points. Rien n'est revendu. Pour supprimer ton compte et tes données, écris à l'équipe sur Discord.</p>
      </>) : null}
    </div>
  )
}
