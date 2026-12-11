import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useVideos, useSchedule, useSite, fmtWhen, icsFor } from '../lib/data'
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
  const [f, setF] = useState<string>('all')
  const { user, saved } = useAuth()
  const serie = site.series.find(x => 's:' + x.name === f)
  const list = f === 'all' ? items : f === 'mine' ? saved : f === 'lane:lives' || f === 'lane:lab' ? items.filter(v => v.lane === f.slice(5)) : serie ? items.filter(v => v.title.toLowerCase().includes(serie.match.toLowerCase())) : items.filter(v => v.source === f && !v.lane)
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
        {site.series.filter(x => items.some(v => v.title.toLowerCase().includes(x.match.toLowerCase()))).map(x => <button key={x.name} className={'serie' + (f === 's:' + x.name ? ' on' : '')} onClick={() => setF('s:' + x.name)}>{x.name}</button>)}
        <button className={'mine' + (f === 'mine' ? ' on' : '')} onClick={() => setF('mine')}>★ Ma liste</button>
      </div>
      {f === 'mine' && !user ? <MembersOnly what="Ma liste" /> : list.length ? <div className="vgrid wide">{list.map(v => <VideoCard key={v.id} v={v} />)}</div>
        : <Empty>{ready ? 'Aucune vidéo pour ce filtre.' : 'Chargement…'}</Empty>}
    </div>
  )
}
