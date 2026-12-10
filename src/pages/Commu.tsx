import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { collection, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { usePolls, useSite, DEMO, type Poll } from '../lib/data'
import { Empty, Section, Socials } from '../components/UI'

function PollCard({ p }: { p: Poll }) {
  const { user } = useAuth()
  const nav = useNavigate()
  const [counts, setCounts] = useState<number[]>(DEMO ? [41, 33, 18, 8] : p.options.map(() => 0))
  const [mine, setMine] = useState<number | null>(null)
  useEffect(() => {
    if (DEMO || !db) return
    return onSnapshot(collection(db, 'polls', p.id, 'votes'), q => {
      const c = p.options.map(() => 0)
      q.forEach(d => { const i = d.get('choice'); if (typeof i === 'number' && c[i] !== undefined) c[i]++ })
      setCounts(c)
    }, () => {})
  }, [p.id])
  useEffect(() => {
    if (!user || !db) return
    getDoc(doc(db, 'polls', p.id, 'votes', user.uid)).then(s => s.exists() && setMine(s.get('choice'))).catch(() => {})
  }, [user, p.id])
  const total = counts.reduce((a, b) => a + b, 0)
  const vote = async (i: number) => {
    if (mine !== null || !p.open) return
    if (!user) return nav('/compte?next=/commu')
    if (DEMO || !db) { setMine(i); setCounts(c => c.map((n, k) => (k === i ? n + 1 : n))); return }
    setMine(i)
    await setDoc(doc(db, 'polls', p.id, 'votes', user.uid), { choice: i, at: serverTimestamp() }).catch(() => setMine(null))
  }
  const show = mine !== null || !p.open
  return (
    <div className="card poll">
      <div className="ph"><span className="tg">{p.open ? 'Sondage en cours' : 'Sondage terminé'}</span><small>{total} votes</small></div>
      <h3>{p.question}</h3>
      <div className="opts">
        {p.options.map((o, i) => {
          const pct = total ? Math.round((counts[i] / total) * 100) : 0
          return (
            <button key={i} className={mine === i ? 'pick' : ''} onClick={() => vote(i)} disabled={show && mine !== i}>
              <i style={{ width: show ? pct + '%' : 0 }} /><span>{o}</span>{show ? <em>{pct} %</em> : null}
            </button>
          )
        })}
      </div>
      {!user && p.open ? <small className="hint">Membres : connecte-toi pour voter (un vote par compte).</small> : null}
    </div>
  )
}

export default function Commu() {
  const polls = usePolls()
  const site = useSite()
  return (
    <div className="page">
      <h1 className="ti">Commu</h1>
      <Section title="Sondages">{polls.length ? <div className="polls">{polls.map(p => <PollCard key={p.id} p={p} />)}</div> : <Empty>Pas de sondage en cours.</Empty>}</Section>
      <Section title="Le QG">
        <Socials items={[
          { k: 'discord', label: 'Discord', url: site.links.discord, sub: 'Discussions, events, coaching' },
          { k: 'twitch', label: 'Twitch', url: site.links.twitch, sub: 'Le chat en direct' },
        ]} />
      </Section>
    </div>
  )
}
