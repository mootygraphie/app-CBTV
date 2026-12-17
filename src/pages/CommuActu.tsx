// Commu › Actu : l'actu StarCraft (TL.net) puis l'actu de la CBTV, une ligne par info avec son bouton
import { Link } from 'react-router-dom'
import { useMemo } from 'react'
import { useDoc } from '../lib/game'
import { ago, useCagnottes, useLive, usePolls } from '../lib/data'
import { useFeed, CREATORS, type FeedItem } from '../lib/notifs'
import { Empty, Section } from '../components/UI'
import { IExt } from '../components/Icons'

type TLItem = { title: string; url: string; at: number; img?: string }
type TL = { id: string; items: TLItem[]; at: number }
const DEMO_TL: TL = { id: 'tlnews', at: Date.now(), items: [
  { title: 'Exemple : la dernière actu TL.net s\'affiche ici, en grand avec son image', url: 'https://tl.net/', at: Date.now() - 3 * 36e5, img: '/img/v-rsl.jpg' },
  { title: 'Exemple : résultats et annonces de la scène StarCraft II', url: 'https://tl.net/', at: Date.now() - 20 * 36e5, img: '/img/v-chlem.jpg' },
  { title: 'Exemple : patch, équilibrage et cartes du ladder', url: 'https://tl.net/', at: Date.now() - 30 * 36e5, img: '/img/sc-protoss.jpg' },
  { title: 'Exemple : tournois à venir', url: 'https://tl.net/', at: Date.now() - 50 * 36e5 },
  { title: 'Exemple : interviews et analyses', url: 'https://tl.net/', at: Date.now() - 70 * 36e5 },
] }

type Row = { key: string; ic: string; title: string; meta: string; btn: string; to?: string; href?: string; at: number; hot?: boolean }
const ICON: Record<string, string> = { live: '🔴', video: '▶️', agenda: '📅', news: '📣', cagnotte: '💝', poll: '🗳️' }
const BTN: Record<string, string> = { live: 'Regarder', video: 'Voir', agenda: 'Agenda', news: 'Lire' }
const TYPE: Record<string, string> = { live: 'Live', video: 'Vidéo', agenda: 'Agenda', news: 'Actu' }

function Line({ r }: { r: Row }) {
  const btn = r.href ? <a className={'mini' + (r.hot ? ' hot' : '')} href={r.href} target="_blank" rel="noopener">{r.btn} <IExt /></a> : <Link className={'mini' + (r.hot ? ' hot' : '')} to={r.to || '/'}>{r.btn}</Link>
  return (
    <div className={'arow2' + (r.hot ? ' hot' : '')}>
      <span className="aic" aria-hidden="true">{r.ic}</span>
      <span className="atx"><b>{r.title}</b><small>{r.meta}</small></span>
      {btn}
    </div>
  )
}

export function ActuBody() {
  const tl = useDoc<TL>('public/tlnews', DEMO_TL)
  const { items: feed } = useFeed(30)
  const cags = useCagnottes()
  const polls = usePolls()
  const live = useLive()
  const rows = useMemo(() => {
    const name = (c: string) => CREATORS.find(x => x.id === c)?.name || 'CBTV'
    const fromFeed = (it: FeedItem): Row | null => {
      if (it.type === 'prono') return null
      const on = it.type === 'live' && !!live.channels[it.creator]?.live && (live.channels[it.creator]?.startedAt || 0) <= it.at + 15 * 60e3
      if (it.type === 'live' && !on) return null // live terminé : il n'a plus rien à faire dans l'actu
      return { key: it.id, ic: ICON[it.type], title: it.title, meta: `${name(it.creator)} · ${TYPE[it.type]} · ${ago(it.at)}`, btn: BTN[it.type], to: it.url, href: !it.url ? it.link : undefined, at: on ? Date.now() + 1 : it.at, hot: on }
    }
    const out: Row[] = feed.map(fromFeed).filter((x): x is Row => !!x)
    // cagnottes : seulement l'annonce d'une nouvelle, à sa date de création (pas les anciennes ni les tips)
    cags.filter(c => c.active && c.kind !== 'tip' && (c.since || 0) > 0).forEach((c, i) => out.push({ key: 'cag' + i, ic: ICON.cagnotte, title: c.title || 'Nouvelle cagnotte', meta: `${name(c.creator || 'cbtv')} · Nouvelle cagnotte · ${ago(c.since!)}`, btn: 'Soutenir', to: '/soutenir', at: c.since! }))
    polls.forEach(p => out.push({ key: 'poll' + p.id, ic: ICON.poll, title: p.question, meta: `CBTV · Sondage · ${ago(p.createdAt)}`, btn: 'Voter', to: '/commu/compte', at: p.createdAt }))
    return out.sort((a, b) => b.at - a.at).slice(0, 10)
  }, [feed, cags, polls, live])
  const news = (tl?.items || []).slice(0, 5)
  const [top, ...rest] = news
  return (
    <div className="cacc actu">
      <Section title="L'actu StarCraft" more={<a href="https://tl.net/" target="_blank" rel="noopener">Toute l'actu <IExt /></a>}>
        {top ? (
          <div className="tlgrid">
            <a className="card tlfeat" href={top.url} target="_blank" rel="noopener">
              {top.img ? <span className="tlimg" style={{ backgroundImage: `url(${top.img})` }} /> : <span className="tlimg none"><b>TL.net</b></span>}
              <span className="tlbody"><small>À la une · TL.net{top.at ? ' · ' + ago(top.at) : ''}</small><b>{top.title}</b><em className="mini">Lire l'article <IExt /></em></span>
            </a>
            {rest.length ? <div className="card alist tlrest">{rest.map((n, i) => (
              <a key={i} className="arow2 tlrow" href={n.url} target="_blank" rel="noopener">
                {n.img ? <span className="tlth" style={{ backgroundImage: `url(${n.img})` }} /> : <span className="aic" aria-hidden="true">🌐</span>}
                <span className="atx"><b>{n.title}</b><small>TL.net{n.at ? ' · ' + ago(n.at) : ''}</small></span>
                <em className="mini">Lire <IExt /></em>
              </a>
            ))}<a className="tlall" href="https://tl.net/" target="_blank" rel="noopener">Voir toute l'actu sur TL.net <IExt /></a></div> : null}
          </div>
        ) : <Empty>Les dernières actus de TL.net arrivent à la prochaine synchro.</Empty>}
      </Section>
      <Section title="L'actu de la CBTV" more={<Link to="/notifs">Tout le fil</Link>}>
        {rows.length ? <div className="card alist">{rows.map(r => <Line key={r.key} r={r} />)}</div> : <Empty>Les lives, vidéos, rendez-vous et cagnottes de la CBTV s'afficheront ici.</Empty>}
      </Section>
    </div>
  )
}
