import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { usePronos, useBingos, useTierLists, useMyPoints, level, POINTS, earnedBadges, BADGES } from '../lib/game'
import { PronoCard, BingoBoard, TierListCard, Leaderboard } from '../components/Game'
import { Empty, Section } from '../components/UI'
import { QuizCard } from '../components/Fun'
import { QUIZ_PTS, XP, XP_BOOSTER } from '../lib/fun'

// /jeu est maintenant un onglet de la page Commu
export default function Jeu() { const p = useParams(); const rest = p['*'] ? '/' + p['*'] : ''; return <Navigate to={'/commu/jeu' + rest} replace /> }

export function JeuBody() {
  const { user } = useAuth()
  const me = useMyPoints(user?.uid)
  const { items: pronos } = usePronos()
  const { items: bingos } = useBingos()
  const { items: tiers } = useTierLists()
  // adresses : /commu/jeu · /commu/jeu/classement(/total) · /commu/jeu/bareme
  const { sub, sub2 } = useParams()
  const navJ = useNavigate()
  const tab = sub === 'classement' ? 'classement' : sub === 'bareme' ? 'regles' : 'jouer'
  const setTab = (k: string) => navJ(k === 'jouer' ? '/commu/jeu' : k === 'classement' ? '/commu/jeu/classement' : '/commu/jeu/bareme', { replace: true })
  const open = pronos.filter(p => p.status === 'open')
  const past = pronos.filter(p => p.status !== 'open').slice(0, 6)
  const lv = level(me?.total || 0)
  return (
    <div className="jeu">
      {user ? (
        <div className="card mylv">
          <div className="lvring" style={{ ['--p' as string]: lv.pct + '%' }}><b>{lv.n}</b><small>niv.</small></div>
          <div className="lvt">
            <b>{lv.title}</b>
            <small>{(me?.total || 0).toLocaleString('fr-FR')} pts{lv.next ? ` · encore ${lv.toNext.toLocaleString('fr-FR')} pour « ${lv.next} »` : ''}</small>
            <div className="lvbar"><i style={{ width: lv.pct + '%' }} /></div>
            <span className="bdgs">{earnedBadges(me).map(k => <em key={k} title={BADGES[k].desc}>{BADGES[k].label}</em>)}</span>
          </div>
        </div>
      ) : (
        <div className="card mylv guest"><div className="lvt"><b>Joue avec la commu</b><small>Pronos, bingo du cast, tier lists : gagne des points, monte de niveau et grimpe au classement.</small></div><Link className="btn" to="/compte?next=/commu">Se connecter</Link></div>
      )}
      <div className="chips">
        {([['jouer', 'Jouer'], ['classement', 'Classement'], ['regles', 'Comment gagner des points']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'jouer' ? (<>
        <Section title="Quiz du jour"><QuizCard /></Section>
        <Section title="Pronos">{open.length ? <div className="g2">{open.map(p => <PronoCard key={p.id} p={p} />)}</div> : <Empty>Pas de prono ouvert. Ils s'ouvrent pendant les casts : active les alertes de live pour ne rien rater.</Empty>}</Section>
        <Section title="Bingo du cast">{bingos[0] ? <BingoBoard b={bingos[0]} /> : <Empty>Le bingo s'ouvre pendant les grands casts.</Empty>}</Section>
        <Section title="Tier list de la commu">{tiers[0] ? <TierListCard t={tiers[0]} /> : <Empty>Prochaine tier list pendant un épisode des Potes Casters.</Empty>}</Section>
        {past.length ? <Section title="Pronos passés"><div className="g2">{past.map(p => <PronoCard key={p.id} p={p} />)}</div></Section> : null}
      </>) : tab === 'classement' ? (
        <Section title="Classement"><Leaderboard tab={sub2 === 'total' ? 'all' : 'month'} onTab={t => navJ(t === 'all' ? '/commu/jeu/classement/total' : '/commu/jeu/classement', { replace: true })} /></Section>
      ) : (
        <Section title="Barème">
          <div className="card pad rules">
            {[
              ['Prono gagné', `${POINTS.pronoWin} pts (x2 ou x3 sur les pronos spéciaux)`],
              ['Bonne réponse au quiz du jour', `${QUIZ_PTS} pts · badges à 7 et 30 jours d'affilée`],
              ['Participer à un prono', `${POINTS.pronoPlay} pts`],
              ['Ligne de bingo validée', `${POINTS.bingoLine} pts`],
              ['Tier list remplie', `${POINTS.tier} pts`],
              ['Album : nouvelle carte', `${XP.unc} à ${XP.myth} pts selon la rareté · ${XP_BOOSTER} pts par booster`],
              ['Album : hauts faits', 'De 20 à 1 000 pts par palier, et des boosters offerts'],
              ['Vote au clip de la semaine', `${POINTS.clipVote} pts · ${POINTS.clipWin} pts si ton clip gagne`],
              ['Passer sur l\'app (connecté)', `${POINTS.day} pts par jour`],
            ].map(([a, b]) => <div key={a} className="arow"><span><b>{a}</b></span><em>{b}</em></div>)}
            <p className="note">Les points sont calculés automatiquement quelques minutes après la clôture (prono résolu, bingo fermé…). Le classement repart à zéro chaque mois, le total, lui, reste.</p>
          </div>
        </Section>
      )}
    </div>
  )
}
