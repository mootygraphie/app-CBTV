import { Link } from 'react-router-dom'
import { UniRows, useUniRows } from '../components/Universes'
import { useCagnottes, useSchedule, useSite, useVideos, fmtN, fmtWhen, icsFor, useLive } from '../lib/data'
import { useLiveCount } from '../components/Layout'
import { QuizCard } from '../components/Fun'
import { CagnotteDeck, Empty, ScheduleRow, Section, Socials, VideoCard, usePlay } from '../components/UI'
import { ILive, IMic, ICoffee } from '../components/Icons'
import { usePronos, useClips } from '../lib/game'
import { PronoCard, Leaderboard } from '../components/Game'
import { SupportWall } from './Commu'
import { FeedCard } from './Notifs'
import { useFeed, useFollows, follows } from '../lib/notifs'
import { useAuth } from '../lib/auth'
import { useUx, useMQ } from '../lib/ux'
import { quizOf, qDay } from '../lib/fun'
import { CREATORS } from '../lib/notifs'

export default function Home() {
  const site = useSite()
  const { on, live } = useLiveCount()
  const { items: allVids } = useVideos(80)
  const vids = allVids.filter(v => !v.lane)
  const { items: sched } = useSchedule()
  const cags = useCagnottes()
  const play = usePlay()
  const potes = vids.filter(v => v.source === 'potes')
  const latest = vids.filter(v => v.source !== 'potes').slice(0, 4)
  const next = sched.find(e => e.when > Date.now())
  const nextPotes = sched.find(e => e.kind === 'potes' && e.when > Date.now())
  const { items: pronos } = usePronos()
  const { items: clips } = useClips()
  const prono = pronos.find(p => p.status === 'open')
  const { user } = useAuth()
  const { items: feed } = useFeed(30)
  const [fol] = useFollows(user?.uid)
  // fil actu : un live en cours n'y figure pas (il est déjà juste au-dessus) ; il y arrive une fois terminé
  const myFeed = feed.filter(i => { if (i.type !== 'live') return true; const lv = live.channels[i.creator]; return !(lv?.live && (!lv.startedAt || lv.startedAt <= i.at + 15 * 60e3)) }).slice(0, 5)
  const main = on[0]
  const info = main ? live.channels[main.id] : null
  const compact = useUx('accueil'), phone = useMQ('(max-width: 767px)')
  const heroFirst = useUx('accueilpc')

  const hero = main && info ? (
            <Link to={`/live/${main.id}`} className="card hero">
              <span className="hbg" style={{ backgroundImage: `url(${info.thumb || '/img/v-rsl.jpg'})` }} />
              <span className="htop"><span className="live">● LIVE</span>{info.viewers ? <span className="vw">{fmtN(info.viewers)} spectateurs</span> : null}{on.length > 1 ? <span className="vw">{on.length} lives</span> : null}</span>
              <span className="hbot"><small>{main.label}{info.game ? ` · ${info.game}` : ''}</small><b>{info.title || 'En direct'}</b><span className="btn"><ILive />Regarder</span></span>
            </Link>
          ) : (
            <div className="card nxt">
              <span className="nxl"><i />Personne en live pour l'instant</span>
              {next ? (<>
                <b>{fmtWhen(next.when).day} · {fmtWhen(next.when).time}</b>
                <small>{next.title}</small>
                <div className="row"><button className="btn" onClick={() => icsFor(next)}>Me rappeler</button><Link className="btn ghost" to="/videos">Dernières vidéos</Link></div>
              </>) : (<>
                <b>Le prochain live arrive bientôt</b>
                <small>En attendant, rattrape les dernières vidéos.</small>
                <div className="row"><Link className="btn" to="/videos">Dernières vidéos</Link></div>
              </>)}
            </div>
          )

  if (compact && phone) {
    const q = quizOf(qDay())
    const okClips = clips.filter(c => c.status === 'ok')
    const cag = cags[0]
    return (
      <div className="page home hc">
        {hero}
        <ChanPills />
        {cag ? (
          <Link to="/soutenir" className="card hccag">
            <span className="hctop"><small>{cags.length > 1 ? `Cagnotte · ${cags.length} en cours` : 'Cagnotte en cours'}</small><em>{Math.round(Math.min(100, cag.raised / (cag.goal || 1) * 100))} %</em></span>
            <b>{cag.title}</b>
            <span className="hcbar"><i style={{ width: Math.min(100, cag.raised / (cag.goal || 1) * 100) + '%' }} /></span>
            <span className="hcam"><span><b>{cag.raised.toLocaleString('fr-FR')} €</b> sur {cag.goal.toLocaleString('fr-FR')} €{cag.donors ? ` · ${cag.donors} donateurs` : ''}</span><span className="hcgo">Participer</span></span>
          </Link>
        ) : null}
        <Section title="À jouer aujourd'hui" more={<Link to="/commu/jeu">Tout le jeu</Link>}>
          <div className="hcrail">
            {prono ? <Link to="/commu/jeu" className="hcplay"><small>Prono{prono.closesAt ? ` · ferme à ${new Date(prono.closesAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}</small><b>{prono.title}</b><span>{prono.options.slice(0, 2).join(' ou ')}</span><em>Voter · +100 pts</em></Link> : null}
            <Link to="/commu/jeu" className="hcplay"><small>Quiz du jour</small><b>{q.q}</b><span>{q.a.length} réponses possibles</span><em>Répondre · +15 pts</em></Link>
            {okClips.length ? <Link to="/commu/qg" className="hcplay"><small>Clip de la semaine</small><b>{okClips.length} clips en lice</b><span>{okClips[0].title}</span><em>Voter · +5 pts</em></Link> : null}
            <Link to="/commu/album" className="hcplay"><small>Album</small><b>Ton booster t'attend</b><span>5 cartes, offert à minuit et à midi</span><em>Ouvrir</em></Link>
          </div>
        </Section>
        <Section title="Prochains rendez-vous" more={<Link to="/programme">Agenda</Link>}>
          {sched.length ? <div className="card slist">{sched.filter(e => e.when > Date.now()).slice(0, 3).map(e => <ScheduleRow key={e.id + (e.occ || '')} e={e} />)}</div> : <Empty>Le programme des casts sera publié ici.</Empty>}
        </Section>
        <Section title="Dernières vidéos" more={<Link to="/videos">Tout voir</Link>}>
          <div className="hcvids">{[...potes.slice(0, 1), ...latest].map(v => <VideoCard key={v.id} v={v} />)}</div>
        </Section>
        <Section title="Fil d'actu" more={<Link to="/notifs">Tout voir</Link>}>
          {myFeed.length ? <div className="feed">{myFeed.slice(0, 3).map(i => <FeedCard key={i.id} it={i} />)}</div> : <Empty>Les nouveaux lives, vidéos et annonces arriveront ici.</Empty>}
        </Section>
      </div>
    )
  }

  return (
    <div className="page home">
      <div className="hgrid">
        <div className="hmain">
          {heroFirst ? <>{hero}<ChanPills /></> : <UniList />}
          {heroFirst ? null : hero}

          {prono ? <Section title="Prono en cours" more={<Link to="/commu">Tout le jeu</Link>}><PronoCard p={prono} /></Section> : null}


          {/* téléphone : fil d'actu ici, cagnottes dans la colonne d'après ; ordinateur : l'inverse */}
          <div className="h-mob"><Section title="Fil d'actu" more={<Link to="/notifs">Tout voir</Link>}>
            {myFeed.length ? <div className="feed">{myFeed.map(i => <FeedCard key={i.id} it={i} />)}</div> : <Empty>Les nouveaux lives, vidéos, rendez-vous et annonces arriveront ici. <Link to="/notifs">Choisir qui suivre</Link></Empty>}
          </Section></div>
          <div className="h-desk"><CagnotteDeck list={cags} /></div>

          {/* Les Potes Casters : la série chill, mise en avant */}
          <section className="potes-spot">
            <div className="pshead">
              <span className="pskick"><ICoffee />La série chill du trio</span>
              <h2>Les Potes Casters</h2>
              <p>{site.potes.pitch}</p>
            </div>
            {potes[0] ? (
              <button className="psep" onClick={() => play(potes[0])}>
                <span className="th" style={{ backgroundImage: `url(${potes[0].thumb})` }}><em>Dernier épisode</em></span>
                <b>{potes[0].title}</b>
              </button>
            ) : <Empty>Les épisodes apparaîtront ici dès la première synchro YouTube.</Empty>}
            <div className="psfoot">
              <span className="psnext"><IMic />{nextPotes ? <>Prochain épisode <b>{fmtWhen(nextPotes.when).day} · {fmtWhen(nextPotes.when).time}</b></> : <>Rendez-vous <b>{site.potes.day}</b></>}</span>
              <Link className="btn" to="/potes#question">Pose ta question</Link>
              <Link className="btn ghost" to="/potes">Tous les épisodes</Link>
            </div>
          </section>

          <Section title="Dernières vidéos" more={<Link to="/videos">Tout voir</Link>}>
            {latest.length ? <div className="vgrid">{latest.map(v => <VideoCard key={v.id} v={v} />)}</div> : <Empty>Les vidéos YouTube s'afficheront ici.</Empty>}
          </Section>
        </div>

        <aside className="haside">
          <div className="h-mob"><CagnotteDeck list={cags} /></div>
          <div className="h-desk"><Section title="Fil d'actu" more={<Link to="/notifs">Tout voir</Link>}>
            {myFeed.length ? <div className="feed">{myFeed.map(i => <FeedCard key={i.id} it={i} />)}</div> : <Empty>Les nouveaux lives, vidéos, rendez-vous et annonces arriveront ici. <Link to="/notifs">Choisir qui suivre</Link></Empty>}
          </Section></div>
          <Section title="Programme" more={<Link to="/programme">Tout voir</Link>}>
            {sched.length ? <div className="card slist">{sched.slice(0, 4).map(e => <ScheduleRow key={e.id} e={e} />)}</div> : <Empty>Le programme des casts sera publié ici.</Empty>}
          </Section>
          <Section title="Quiz du jour"><QuizCard compact /></Section>
          <Section title="Classement du mois" more={<Link to="/commu">Jouer</Link>}><Leaderboard max={5} mini /></Section>
          {clips.some(c => c.status === 'ok') ? <Section title="Clip de la semaine" more={<Link to="/commu">Voter</Link>}>
            <Link to="/commu" className="card pad cteaser"><b>{clips.filter(c => c.status === 'ok').length} clips en lice</b><small>{clips.filter(c => c.status === 'ok').slice(0, 3).map(c => c.title).join(' · ')}</small></Link>
          </Section> : null}
          <Section title="Mur des soutiens" more={<Link to="/soutenir">Soutenir</Link>}><SupportWall max={3} /></Section>
          <Section title="Suivre partout">
            <Socials items={[
              { k: 'twitch', label: 'Twitch', url: site.links.twitch },
              { k: 'youtube', label: 'YouTube', url: site.links.youtube },
              { k: 'discord', label: 'Discord', url: site.links.discord },
              { k: 'x', label: 'X', url: site.links.x },
              { k: 'kofi', label: 'Ko‑fi', url: site.links.kofi },
              { k: 'tiktok', label: 'TikTok', url: site.links.tiktok },
              { k: 'instagram', label: 'Instagram', url: site.links.instagram },
              ...(site.extras?.cbtv || []).map(e => ({ k: 'web' as const, label: e.label, url: e.url })),
            ]} />
          </Section>
        </aside>
      </div>
    </div>
  )
}

// Univers en liste stylisée (3 présentations à comparer) : un appui ouvre l'univers
function UniList() {
  const rows = useUniRows()
  return <div className="hunis"><Section title="Les chaînes"><UniRows rows={rows} /></Section></div>
}

// les chaînes en pastilles : live (spectateurs) ou prochain rendez-vous
function ChanPills() {
  const { live } = useLiveCount()
  const site = useSite()
  const { items: sched } = useSchedule()
  return (
    <div className="hcpills">
      {site.channels.map(c => {
        const i = live.channels[c.id]
        const nx = sched.find(e => e.channel === c.id && e.when > Date.now())
        const img = CREATORS.find(x => x.id === c.id)?.img
        return (
          <Link key={c.id} to={i?.live ? `/live/${c.id}` : `/caster/${c.id}`} className={'hcpill u-' + c.id + (i?.live ? ' on' : '')}>
            {img ? <img src={img} alt="" /> : null}<b>{c.label}</b><small>{i?.live ? (i.viewers ? fmtN(i.viewers) : 'live') : nx ? fmtWhen(nx.when).time : ''}</small>
          </Link>
        )
      })}
    </div>
  )
}
