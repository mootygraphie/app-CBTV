import { useState } from 'react'
import { useVideos, useSchedule, fmtWhen, icsFor } from '../lib/data'
import { Empty, VideoCard, SRC_LABEL } from '../components/UI'
import type { Source } from '../lib/config'
import { useAuth } from '../lib/auth'
import { MembersOnly } from '../components/Members'

const F: (Source | 'all')[] = ['all', 'potes', 'cbtv', 'tkl', 'funka', 'koka']
export default function Videos() {
  const { items, ready } = useVideos(120)
  const { items: sched } = useSchedule()
  const [f, setF] = useState<Source | 'all' | 'mine'>('all')
  const { user, saved } = useAuth()
  const list = f === 'all' ? items : f === 'mine' ? saved : items.filter(v => v.source === f)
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
        <button className={'mine' + (f === 'mine' ? ' on' : '')} onClick={() => setF('mine')}>★ Ma liste</button>
      </div>
      {f === 'mine' && !user ? <MembersOnly what="Ma liste" /> : list.length ? <div className="vgrid wide">{list.map(v => <VideoCard key={v.id} v={v} />)}</div>
        : <Empty>{ready ? 'Aucune vidéo pour ce filtre.' : 'Chargement…'}</Empty>}
    </div>
  )
}
