import { useState } from 'react'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { useSchedule, useSite, useVideos, fmtWhen, icsFor, DEMO } from '../lib/data'
import { Empty, VideoCard, usePlay } from '../components/UI'
import { ICoffee, IMic } from '../components/Icons'
import { MembersOnly } from '../components/Members'

export default function Potes() {
  const site = useSite()
  const { items } = useVideos(120)
  const { items: sched } = useSchedule()
  const { user, login } = useAuth()
  const play = usePlay()
  const [q, setQ] = useState('')
  const [sent, setSent] = useState<'' | 'ok' | 'err'>('')
  const eps = items.filter(v => v.source === 'potes')
  const next = sched.find(e => e.kind === 'potes' && e.when > Date.now())
  const send = async () => {
    if (q.trim().length < 4) return
    if (!user) return login()
    if (DEMO || !db) { setSent('ok'); setQ(''); return }
    try {
      await addDoc(collection(db, 'questions'), { text: q.trim().slice(0, 280), uid: user.uid, name: user.displayName || 'Anonyme', createdAt: serverTimestamp(), done: false })
      setSent('ok'); setQ('')
    } catch { setSent('err') }
  }
  return (
    <div className="page potesp">
      <header className="phero">
        <span className="pskick"><ICoffee />La série chill du trio</span>
        <h1>Les Potes Casters</h1>
        <p>{site.potes.pitch}</p>
        <div className="pnext">
          <IMic />
          {next ? <span>Prochain épisode <b>{fmtWhen(next.when).day} · {fmtWhen(next.when).time}</b></span> : <span>Rendez-vous <b>{site.potes.day}</b></span>}
          {next ? <button className="mini" onClick={() => icsFor(next)}>Me rappeler</button> : null}
        </div>
      </header>

      <div className="pgrid">
        <div>
          {eps[0] ? (
            <button className="psep big" onClick={() => play(eps[0])}>
              <span className="th" style={{ backgroundImage: `url(${eps[0].thumb})` }}><em>Dernier épisode</em></span>
              <b>{eps[0].title}</b>
            </button>
          ) : null}
          <h2 className="sti">Tous les épisodes</h2>
          {eps.length > 1 ? <div className="vgrid">{eps.slice(1).map(v => <VideoCard key={v.id} v={v} />)}</div>
            : <Empty>Les épisodes apparaîtront ici (playlist YouTube à renseigner dans Admin &gt; Réglages).</Empty>}
        </div>
        <aside>
          <details className="card ask" id="question" open={location.hash === '#question' || undefined}>
            <summary><span><b>Pose ta question au trio</b><small>Les meilleures sont lues pendant l'épisode.</small></span><i aria-hidden="true" /></summary>
            {user ? (<>
              <textarea value={q} maxLength={280} onChange={e => { setQ(e.target.value); setSent('') }} placeholder="Ta question, ton débat, ta tier list…" rows={4} />
              <div className="row"><small>{q.length}/280</small><button className="btn" onClick={send} disabled={q.trim().length < 4}>Envoyer</button></div>
              {sent === 'ok' ? <p className="ok">Question envoyée, merci !</p> : sent === 'err' ? <p className="err">Envoi impossible, réessaie.</p> : null}
            </>) : <MembersOnly what="Pose ta question au trio" />}
          </details>
        </aside>
      </div>
    </div>
  )
}
