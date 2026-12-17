import { Link } from 'react-router-dom'
import { UniRows, useUniRows } from '../components/Universes'
import { useCagnottes, useSchedule, useSite, useVideos, fmtN, fmtWhen, icsFor, useLive } from '../lib/data'
import { useLiveCount } from '../components/Layout'
import { QuizCard } from '../components/Fun'
import { Stories, NextPoster, PlayDeck, EventRail, Podium } from '../components/HomeFun'
import { CagnotteDeck, CagnotteStrip, Empty, ScheduleRow, Section, Socials, VideoCard, usePlay } from '../components/UI'
import { ILive, IMic, ICoffee } from '../components/Icons'
import { useClips } from '../lib/game'
import { Leaderboard } from '../components/Game'
import { SupportWall } from './Commu'
import { LatestResults } from '../components/Results'
import { FeedCard } from './Notifs'
import { useFeed, useFollows, follows } from '../lib/notifs'
import { useAuth } from '../lib/auth'
import { useUx, useMQ } from '../lib/ux'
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
  // dernières vidéos : tout ce qui sort (vidéos, replays de lives, Lab, Potes Casters, chaînes des casters), du plus récent au plus ancien
  const recent = [...allVids].sort((a, b) => b.published - a.published)
  const latest = recent.slice(0, 6)
  const next = sched.find(e => e.when > Date.now())
  const nextPotes = sched.find(e => e.kind === 'potes' && e.when > Date.now())
  const { items: clips } = useClips()
  const { user } = useAuth()
  const { items: feed } = useFeed(30)
  const [fol] = useFollows(user?.uid)
  // fil actu : un live en cours n'y figure pas (il est déjà juste au-dessus) ; il y arrive une fois terminé
  const myFeed = feed.filter(i => { if (i.type !== 'live') return true; const lv = live.channels[i.creator]; return !(lv?.live && (!lv.startedAt || lv.startedAt <= i.at + 15 * 60e3)) }).slice(0, 5)
  const main = on[0]
  const info = main ? live.channels[main.id] : null
  const compact = useUx('accueil'), phone = useMQ('(max-width: 767px)')
  const heroFirst = useUx('accueilpc'), fun = useUx('fun')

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

  if ((compact && phone) || fun) {
    return (
      <div className={'page home hc' + (phone ? '' : ' hcw')}>
        <div className="hcm">
        <Stories />
        {main && info ? hero : <NextPoster e={next} />}
        <Section title="À jouer aujourd'hui" more={<Link to="/commu/compte">Mes points</Link>}><PlayDeck /></Section>
        <Section title="Derniers résultats" more={<Link to="/commu/resultats">Tous les résultats</Link>}><LatestResults /></Section>
        {phone ? null : <Section title="Prochains rendez-vous" more={<Link to="/programme">Agenda</Link>}><EventRail /></Section>}
        {phone ? null : <Section title="Dernières vidéos" more={<Link to="/videos">Tout voir</Link>}><div className="hcvids">{recent.slice(0, 12).map(v => <VideoCard key={v.id} v={v} />)}</div></Section>}
        </div>
        <div className="hca">
        {cags.length ? <Section title={cags.length > 1 ? `${cags.length} cagnottes en cours` : 'Cagnotte en cours'} more={<Link to="/soutenir">Tout voir</Link>}><CagnotteStrip list={cags} /></Section> : null}
        {phone ? <Section title="Prochains rendez-vous" more={<Link to="/programme">Agenda</Link>}><EventRail /></Section> : null}
        {phone ? <Section title="Dernières vidéos" more={<Link to="/videos">Tout voir</Link>}>
          <div className="hcvids">{recent.slice(0, 12).map(v => <VideoCard key={v.id} v={v} />)}</div>
        </Section> : null}
        <Section title="Classement du mois" more={<Link to="/commu/compte">Classement</Link>}><Podium /></Section>
        <Section title="Fil d'actu" more={<Link to="/notifs">Tout voir</Link>}>
          {myFeed.length ? <div className="feed">{myFeed.slice(0, 3).map(i => <FeedCard key={i.id} it={i} />)}</div> : <Empty>Les nouveaux lives, vidéos et annonces arriveront ici.</Empty>}
        </Section>
        </div>
      </div>
    )
  }

  return (
    <div className="page home">
      <div className="hgrid">
        <div className="hmain">
          {heroFirst ? <>{hero}<ChanPills /></> : <UniList />}
          {heroFirst ? null : hero}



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
          <Section title="Derniers résultats" more={<Link to="/commu/resultats">Tous les résultats</Link>}><LatestResults /></Section>
          <Section title="Quiz du jour"><QuizCard compact /></Section>
          <Section title="Classement du mois" more={<Link to="/commu/compte">Classement</Link>}><Leaderboard max={5} mini /></Section>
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
