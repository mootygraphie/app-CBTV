import { useEffect } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useVideos, useSchedule, useSite, fmtWhen, icsFor, usePlaylists } from '../lib/data'
import { Empty, VideoCard, SRC_LABEL, usePlay } from '../components/UI'
import type { Source } from '../lib/config'
import { useAuth } from '../lib/auth'
import { MembersOnly } from '../components/Members'

const F: (Source | 'all')[] = ['all', 'potes', 'cbtv', 'tkl', 'funka', 'koka']
export default function Videos() {
  const { items, ready } = useVideos(200)
  const { items: sched } = useSchedule()
  const site = useSite()
  const [sp] = useSearchParams()
  const play = usePlay()
  useEffect(() => { const v = sp.get('v'); const hit = v && items.find(x => x.id === v); if (hit) play(hit) }, [sp.get('v'), items.length])
  const { f: pf, s: ps } = useParams()
  const playlists = usePlaylists()
  const navV = useNavigate()
  const slug = (n: string) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const f = !pf ? 'all' : pf === 'replays' ? 'lane:lives' : pf === 'lab' ? 'lane:lab' : pf === 'ma-liste' ? 'mine' : pf === 'serie' ? 's:' + (playlists.find(x => slug(x.title) === ps)?.title || site.series.find(x => slug(x.name) === ps)?.name || '') : pf
  const setF = (k: string) => navV(k === 'all' ? '/videos' : k === 'lane:lives' ? '/videos/replays' : k === 'lane:lab' ? '/videos/lab' : k === 'mine' ? '/videos/ma-liste' : k.startsWith('s:') ? '/videos/serie/' + slug(k.slice(2)) : '/videos/' + k, { replace: true })
  const { user, saved } = useAuth()
  // catégories : les playlists de la chaîne YouTube (importées par la synchro), sinon les séries des réglages
  const potesPl = (site.potes.playlist.match(/(PL[\w-]+)/) || [])[1]
  const pls = playlists.filter(p => p.id !== potesPl)
  const pl = pls.find(p => 's:' + p.title === f)
  const serie = site.series.find(x => 's:' + x.name === f)
  const byId = new Map(items.map(v => [v.id, v]))
  const list = f === 'all' ? items : f === 'mine' ? saved : f === 'lane:lives' || f === 'lane:lab' ? items.filter(v => v.lane === f.slice(5))
    : pl ? pl.videos.map(x => byId.get(x.id) || { id: x.id, title: x.title, source: 'cbtv' as const, published: 0, thumb: `https://i.ytimg.com/vi/${x.id}/hqdefault.jpg` })
    : serie ? items.filter(v => v.title.toLowerCase().includes(serie.match.toLowerCase())) : items.filter(v => v.source === f && !v.lane)
  const next = sched.find(e => e.when > Date.now())
  return (
    <div className="page">
      <h1 className="ti">Vidéos</h1>
      {next ? (
        <div className="card nxt slim">
          <span className="nxl"><i />Prochain live</span>
          <b>{fmtWhen(next.when).day} · {fmtWhen(next.when).time}</b><small>{next.title}</small>
          <div className="row"><button className="mini" onClick={() => icsFor(next)}>Me rappeler</button></div>
        </div>
      ) : null}
      <div className="chips" role="tablist">
        {F.map(k => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{k === 'all' ? 'Tout' : SRC_LABEL[k]}</button>)}
        {(['lives', 'lab'] as const).filter(l => items.some(v => v.lane === l)).map(l => <button key={l} className={'serie' + (f === 'lane:' + l ? ' on' : '')} onClick={() => setF('lane:' + l)}>{l === 'lives' ? 'Replays des lives' : 'CBTV Lab'}</button>)}
        {pls.length ? pls.map(p => <button key={p.id} className={'serie' + (f === 's:' + p.title ? ' on' : '')} onClick={() => setF('s:' + p.title)}>{p.title}</button>)
          : site.series.filter(x => items.some(v => v.title.toLowerCase().includes(x.match.toLowerCase()))).map(x => <button key={x.name} className={'serie' + (f === 's:' + x.name ? ' on' : '')} onClick={() => setF('s:' + x.name)}>{x.name}</button>)}
        <button className={'mine' + (f === 'mine' ? ' on' : '')} onClick={() => setF('mine')}>★ Ma liste</button>
      </div>
      {f === 'mine' && !user ? <MembersOnly what="Ma liste" /> : list.length ? <div className="vgrid wide">{list.map(v => <VideoCard key={v.id} v={v} />)}</div>
        : <Empty>{ready ? 'Aucune vidéo pour ce filtre.' : 'Chargement…'}</Empty>}
    </div>
  )
}
