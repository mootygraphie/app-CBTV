import { Link, useParams } from 'react-router-dom'
import { useCagnottes, useLive, useProfiles, useSchedule, useSite, useTwitchBios, useVideos } from '../lib/data'
import { CagnotteDeck, Empty, ScheduleRow, Section, Socials, VideoCard } from '../components/UI'
import { ILive } from '../components/Icons'
import { useFeed } from '../lib/notifs'
import { FeedCard, FollowGrid } from './Notifs'

export default function Caster() {
  const { id } = useParams()
  const site = useSite()
  const live = useLive()
  const { items } = useVideos(120)
  const { items: sched } = useSchedule()
  const { items: feed } = useFeed(60)
  const cags = useCagnottes()
  const bios = useTwitchBios()
  const prof = useProfiles()
  const cb = site.channels.find(x => x.id === 'cbtv')
  const c = id === 'cbtv'
    ? { id: 'cbtv' as const, name: 'ComeBack TV', photo: '/img/logo.jpg', role: 'La chaîne du trio', bio: 'Les casts pro StarCraft II de TKL, FunKa et Koka, les grands tournois et Les Potes Casters.', twitch: cb?.twitch || '', youtube: site.links.youtube.replace(/^https?:\/\/(www\.)?youtube\.com\//, ''), kofi: site.links.kofi, discord: site.links.discord, x: site.links.x }
    : site.casters.find(x => x.id === id)
  if (!c) return <div className="page"><Empty>Caster introuvable.</Empty></div>
  const own = live.channels[c.id]
  const inCast = c.id !== 'cbtv' && !own?.live && live.channels.cbtv?.live && (live.channels.cbtv.title || '').toLowerCase().includes(c.name.toLowerCase())
  const vids = items.filter(v => (v.source === c.id && !v.lane) || (c.id === 'cbtv' && v.source === 'potes')).slice(0, 6)
  const next = sched.filter(e => (c.id === 'cbtv' ? e.channel === 'cbtv' : e.casters.includes(c.id))).slice(0, 4)
  return (
    <div className="page casterp">
      <header className="ucov">
        <span className={'ucbg fduo u-' + c.id} aria-hidden="true"><i className="dph" style={{ backgroundImage: `url(${c.photo})` }} /><i className="dtn" /><i className="dsh" /><i className="dgr" /></span>
        <Link to="/" className="uback">‹ Toute la CBTV</Link>
        <div className="uid">
          <img className="uph" src={c.photo} alt="" />
          <div><h1 className="uname">{c.name}</h1><p className="ubio">{(id && prof[id]?.bio) || (id && bios[id]) || c.bio}</p></div>
        </div>
        {own?.live || inCast ? <div className="ulive"><span className="live">● LIVE</span>{own?.live ? own.title : live.channels.cbtv?.title}</div> : null}
        <div className="row">
          <Link className="btn" to={own?.live ? `/live/${c.id}` : inCast ? '/live/cbtv' : '/live'}><ILive />Regarder</Link>
          {c.kofi ? <a className="btn ghost" href={c.kofi} target="_blank" rel="noopener">Ko‑fi</a> : null}
        </div>
      </header>
      {cags.some(x => (x.creator || 'cbtv') === c.id) ? <CagnotteDeck list={cags.filter(x => (x.creator || 'cbtv') === c.id)} /> : null}
      <Section title="Actu">{feed.filter(i => i.creator === c.id).length ? <div className="feed">{feed.filter(i => i.creator === c.id).slice(0, 6).map(i => <FeedCard key={i.id} it={i} full />)}</div> : <Empty>Les prochains lives, vidéos et annonces s'afficheront ici.</Empty>}</Section>
      <Section title="Suivre">
        <Socials items={[
          { k: 'twitch', label: 'Twitch', url: c.twitch ? `https://www.twitch.tv/${c.twitch}` : '', sub: c.twitch },
          { k: 'youtube', label: 'YouTube', url: c.youtube ? (c.youtube.startsWith('http') ? c.youtube : `https://www.youtube.com/${c.youtube}`) : '', sub: c.youtube.startsWith('http') ? '' : c.youtube },
          { k: 'x', label: 'X', url: c.x },
          ...(own0 => (own0?.soop ? [{ k: 'soop' as const, label: 'SOOP', url: `https://www.sooplive.com/station/${own0.soop}`, sub: own0.soop }] : []))(site.channels.find(x => x.id === c.id)),
          { k: 'discord', label: 'Discord', url: c.discord, sub: 'Rejoindre le serveur' },
          { k: 'kofi', label: 'Ko‑fi', url: c.kofi },
          ...(c.id === 'cbtv' ? [{ k: 'instagram' as const, label: 'Instagram', url: site.links.instagram }, { k: 'tiktok' as const, label: 'TikTok', url: site.links.tiktok }] : [{ k: 'instagram' as const, label: 'Instagram', url: c.instagram || '' }, { k: 'tiktok' as const, label: 'TikTok', url: c.tiktok || '' }]),
          ...(site.extras?.[c.id] || []).map(e => ({ k: 'web' as const, label: e.label, url: e.url })),
        ]} />
      </Section>
      <Section title="Vidéos">{vids.length ? <div className="vgrid">{vids.map(v => <VideoCard key={v.id} v={v} />)}</div> : <Empty>Les vidéos YouTube s'afficheront ici.</Empty>}</Section>
      <Section title="Prochains rendez-vous" more={<Link to="/programme">Agenda</Link>}>{next.length ? <div className="card slist">{next.map(e => <ScheduleRow key={e.id} e={e} />)}</div> : <Empty>Rien de prévu pour le moment.</Empty>}</Section>
      <Section title="Notifications"><FollowGrid only={c.id} /></Section>
    </div>
  )
}
