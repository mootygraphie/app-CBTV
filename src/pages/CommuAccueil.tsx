// Commu : Accueil (mon compte + mon activité), Jouer (quiz, sondages, classement), Réglages
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useUx } from '../lib/ux'
import { openTuto } from '../components/Tuto'
import { useAuth } from '../lib/auth'
import { usePolls } from '../lib/data'
import { useMyPoints, useBoard, useDoc, ym, useNoSpoil, POINTS, type Points } from '../lib/game'
import { QUIZ_PTS, XP, XP_BOOSTER, type MyAlbum } from '../lib/fun'
import { DEMO_MYALBUM } from '../lib/demoGame'
import { IBell, IShield, IShare, IUser } from '../components/Icons'
import { Empty, Section, VideoCard } from '../components/UI'
import { LoginPanel } from '../components/Members'
import { Leaderboard } from '../components/Game'
import { QuizCard } from '../components/Fun'
import ProfileHead from '../components/Profile'
import { PollCard } from './Commu'

// connexion (avec ?next=) : affichée à la place des onglets réservés aux membres
function Login() {
  const { user } = useAuth()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const next = sp.get('next')
  const [open, setOpen] = useState(Boolean(next))
  useEffect(() => { if (user && next) nav(next, { replace: true }) }, [user])
  return open ? <LoginPanel /> : (
    <div className="card mylv guest"><div className="lvt"><b>Rejoins la commu</b><small>Quiz du jour, sondages, album de cartes : gagne des points, monte de niveau et grimpe au classement.</small></div><button className="btn" onClick={() => setOpen(true)}>Se connecter</button></div>
  )
}

/* ---------- Ton activité CBTV : jour, semaine, mois, année, et la période d'avant ---------- */
type Scale = 'jour' | 'semaine' | 'mois' | 'annee'
const SCALES: [Scale, string][] = [['jour', 'Jour'], ['semaine', 'Semaine'], ['mois', 'Mois'], ['annee', 'Année']]
const NOW_L: Record<Scale, string> = { jour: "aujourd'hui", semaine: 'cette semaine', mois: 'ce mois', annee: 'cette année' }
const PREV_L: Record<Scale, string> = { jour: 'hier', semaine: 'la semaine dernière', mois: 'le mois dernier', annee: "l'an dernier" }
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function period(s: Scale, back: number): [Date, Date] {
  const n = new Date(); n.setHours(0, 0, 0, 0)
  let a: Date, b: Date
  if (s === 'jour') { a = new Date(n); a.setDate(a.getDate() - back); b = new Date(a); b.setDate(b.getDate() + 1) }
  else if (s === 'semaine') { a = new Date(n); a.setDate(a.getDate() - ((a.getDay() + 6) % 7) - 7 * back); b = new Date(a); b.setDate(b.getDate() + 7) }
  else if (s === 'mois') { a = new Date(n.getFullYear(), n.getMonth() - back, 1); b = new Date(a.getFullYear(), a.getMonth() + 1, 1) }
  else { a = new Date(n.getFullYear() - back, 0, 1); b = new Date(a.getFullYear() + 1, 0, 1) }
  return [a, b]
}
function sums(me: Points | null, album: MyAlbum | null, s: Scale, back: number) {
  const [a, b] = period(s, back)
  const o: Record<string, number> = {}
  for (const d = new Date(a); d < b && d.getTime() <= Date.now(); d.setDate(d.getDate() + 1)) {
    const x = me?.act?.[key(d)]
    if (x) for (const [k, v] of Object.entries(x)) o[k] = (o[k] || 0) + (v || 0)
  }
  // points : l'historique par mois existe depuis le début (le jour par jour, seulement depuis décembre 2026)
  const m = me?.months || {}
  const fromMonths = s === 'mois' ? m[`${a.getFullYear()}-${String(a.getMonth() + 1).padStart(2, '0')}`] || 0
    : s === 'annee' ? Object.entries(m).filter(([k]) => k.startsWith(String(a.getFullYear()))).reduce((t, [, v]) => t + v, 0) : 0
  const cards = Object.values(album?.t || {}).filter(t => t >= a.getTime() && t < b.getTime()).length
  return { pts: Math.max(o.p || 0, fromMonths), quiz: o.quizOk || 0, days: o.days || 0, cards, votes: (o.clips || 0) + (o.polls || 0) }
}

function Activity() {
  const { user } = useAuth()
  const me = useMyPoints(user?.uid)
  const album = useDoc<MyAlbum & { id: string }>(user ? `album/${user.uid}` : null, DEMO_MYALBUM)
  const board = useBoard()
  const [s, setS] = useState<Scale>(() => (localStorage.getItem('cbtv-act-scale') as Scale) || 'mois')
  const [cmp, setCmp] = useState(() => localStorage.getItem('cbtv-act-cmp') === '1')
  const [msg, setMsg] = useState('')
  const cur = useMemo(() => sums(me, album, s, 0), [me, album, s])
  const prev = useMemo(() => sums(me, album, s, 1), [me, album, s])
  const rank = user ? (board?.month || []).findIndex(p => p.uid === user.uid) + 1 : 0
  const streak = me?.stats?.quizStreak || 0
  const tiles: [string, string, string, number, number][] = [
    ['t1', '⚡', 'points', cur.pts, prev.pts],
    ['t3', '🧠', 'quiz réussis', cur.quiz, prev.quiz],
    ['t4', '📅', s === 'jour' ? 'passage sur l\'app' : 'jours de présence', cur.days, prev.days],
    ['t5', '🃏', 'cartes obtenues', cur.cards, prev.cards],
    ['t6', '🗳️', 'votes (clips, sondages)', cur.votes, prev.votes],
  ]
  const share = () => {
    const t = `Mon activité CBTV ${NOW_L[s]} : ${cur.pts.toLocaleString('fr-FR')} pts, ${cur.quiz} quiz réussis, ${cur.cards} cartes${rank && s === 'mois' ? `, ${rank}e du classement` : ''}. ${location.origin}`
    if (navigator.share) navigator.share({ text: t }).catch(() => {}); else { navigator.clipboard?.writeText(t); setMsg('Copié ✓') }
  }
  return (
    <div className="card recap actc">
      <div className="acth">
        <div className="seg actseg" role="tablist" aria-label="Période">{SCALES.map(([k, l]) => <button key={k} role="tab" aria-selected={s === k} className={s === k ? 'on' : ''} onClick={() => { setS(k); localStorage.setItem('cbtv-act-scale', k) }}>{l}</button>)}</div>
        <label className="actcmp"><input type="checkbox" checked={cmp} onChange={e => { setCmp(e.target.checked); localStorage.setItem('cbtv-act-cmp', e.target.checked ? '1' : '0') }} />Comparer avec {PREV_L[s]}</label>
      </div>
      <div className="rgrid">
        {tiles.map(([c, ic, l, v, p]) => {
          const d = v - p
          return (
            <span key={l} className={c}><i className="ric">{ic}</i><b>{v.toLocaleString('fr-FR')}</b><small>{l} {NOW_L[s]}</small>
              {cmp ? <em className={'actd ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'eq')}>{d > 0 ? '▲' : d < 0 ? '▼' : '='} {d ? Math.abs(d).toLocaleString('fr-FR') : ''} <small>{PREV_L[s]} : {p.toLocaleString('fr-FR')}</small></em> : null}
            </span>
          )
        })}
        <span className="t2"><i className="ric">🏆</i><b>{rank ? `#${rank}` : '–'}</b><small>au classement du mois</small>{cmp ? <em className="actd eq"><small>série de quiz : {streak} jour{streak > 1 ? 's' : ''}</small></em> : null}</span>
      </div>
      <div className="row"><button className="btn ghost" onClick={share}><IShare />Partager</button>{msg ? <small className="mut">{msg}</small> : null}</div>
    </div>
  )
}

function PointsRules() {
  return (
    <details className="ptsmini">
      <summary>Comment gagner des points</summary>
      {[
        ['Bonne réponse au quiz du jour', `${QUIZ_PTS} pts · badges à 7 et 30 jours d'affilée`],
        ['Album : nouvelle carte', `${XP.unc} à ${XP.myth} pts selon la rareté · ${XP_BOOSTER} pts par booster`],
        ['Album : hauts faits', 'De 20 à 1 000 pts par palier, et des boosters offerts'],
        ['Vote au clip de la semaine', `${POINTS.clipVote} pts · ${POINTS.clipWin} pts si ton clip gagne`],
        ['Passer sur l\'app (connecté)', `${POINTS.day} pts par jour`],
      ].map(([a, b]) => <p key={a}><span>{a}</span><em>{b}</em></p>)}
      <p className="ptsn">Les points arrivent quelques minutes plus tard. Le classement repart à zéro chaque mois, le total reste.</p>
    </details>
  )
}

export function AccueilBody() {
  const { user } = useAuth()
  if (!user) return <div className="cacc"><Login /></div>
  return (
    <div className="cacc">
      <Section title="Mon compte"><ProfileHead /></Section>
      <Section title="Ton activité CBTV"><Activity /><PointsRules /></Section>
    </div>
  )
}

export function JouerBody() {
  const polls = usePolls()
  const { sub } = useParams()
  const nav = useNavigate()
  return (
    <div className="cacc">
      <Section title="Quiz du jour"><QuizCard /></Section>
      <Section title="Sondages">{polls.length ? <div className="g2">{polls.slice(0, 4).map(p => <PollCard key={p.id} p={p} />)}</div> : <Empty>Pas de sondage en ce moment. Pendant les lives, les prédictions se font directement sur Twitch.</Empty>}</Section>
      <Section title="Classement"><Leaderboard tab={sub === 'total' ? 'all' : 'month'} onTab={t => nav(t === 'all' ? '/commu/jouer/total' : '/commu/jouer', { replace: true })} /></Section>
    </div>
  )
}

export function ReglagesBody() {
  const { user, admin, caster, logout, saved, profile, saveProfile } = useAuth()
  const btnNew = useUx('boutons')
  const [noSpoil, setNoSpoil] = useNoSpoil()
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = matchMedia('(display-mode: standalone)').matches
  if (!user) return <div className="cacc"><Login /></div>
  return (
    <div className="cacc">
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
    </div>
  )
}

// garde l'ancien nom utilisé ailleurs
