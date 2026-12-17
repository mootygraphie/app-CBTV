import { useUx } from '../lib/ux'
import { IHome } from '../components/Icons'
import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AccueilBody } from './CommuAccueil'
import { ActuBody } from './CommuActu'
import { ResultsBody } from '../components/Results'
import { AlbumBody, boostersToOpen } from './Album'
import { useDoc } from '../lib/game'
import type { MyAlbum } from '../lib/fun'
import { DEMO_MYALBUM } from '../lib/demoGame'
import { addDoc, collection, deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { onSnapshot } from '../lib/boot'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { usePolls, useSite, DEMO, type Poll } from '../lib/data'
import { Empty, Section, Socials } from '../components/UI'
import { useClips, useSupporters, clipEmbed, POINTS, type Clip } from '../lib/game'
import { ago } from '../lib/data'
import { MembersOnly } from '../components/Members'
import { BrandIcon } from '../components/Icons'

export function PollCard({ p }: { p: Poll }) {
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

function ClipRow({ c, rank, votes, mine, onVote, open }: { c: Clip; rank: number; votes: number; mine: boolean; onVote: () => void; open: boolean }) {
  const [play, setPlay] = useState(false)
  const src = c.url ? clipEmbed(c.url) : null
  return (
    <div className={'clip' + (c.winner ? ' won' : '')}>
      <span className="crk">{rank}</span>
      <div className="cmid">
        <b>{c.title}</b><small>proposé par {c.by}{c.winner ? ' · 🏆 clip de la semaine' : ''}</small>
        {play && src ? <div className="ratio cplay"><iframe src={src} title={c.title} allow="autoplay; fullscreen" allowFullScreen /></div> : null}
      </div>
      {src ? <button className="mini" onClick={() => setPlay(!play)}>{play ? 'Fermer' : '▶ Voir'}</button> : c.url ? <a className="mini" href={c.url} target="_blank" rel="noopener">Voir</a> : null}
      <button className={'cvote' + (mine ? ' on' : '')} onClick={onVote} disabled={!open} aria-pressed={mine}>▲<b>{votes}</b></button>
    </div>
  )
}

function ClipsWeek() {
  const { items } = useClips()
  const { user } = useAuth()
  const nav = useNavigate()
  const live = items.filter(c => c.status === 'ok')
  const won = items.filter(c => c.winner).slice(0, 3)
  const [counts, setCounts] = useState<Record<string, string[]>>({})
  const [f, setF] = useState({ title: '', url: '' })
  const [sent, setSent] = useState('')
  useEffect(() => {
    if (DEMO) { setCounts({ c1: Array(412).fill('x'), c2: Array(287).fill('x'), c3: Array(198).fill('x') }); return }
    if (!db) return
    const offs = live.map(c => onSnapshot(collection(db!, 'clips', c.id, 'votes'), q => setCounts(o => ({ ...o, [c.id]: q.docs.map(d => d.id) })), () => {}))
    return () => offs.forEach(f => f())
  }, [live.map(c => c.id).join()])
  const vote = async (c: Clip) => {
    if (!user) return nav('/compte?next=/commu')
    const has = (counts[c.id] || []).includes(user.uid)
    setCounts(o => ({ ...o, [c.id]: has ? (o[c.id] || []).filter(x => x !== user.uid) : [...(o[c.id] || []), user.uid] }))
    if (DEMO || !db) return
    const r = doc(db, 'clips', c.id, 'votes', user.uid)
    await (has ? deleteDoc(r) : setDoc(r, { at: serverTimestamp() })).catch(() => {})
  }
  const propose = async () => {
    if (!user) return nav('/compte?next=/commu')
    if (f.title.trim().length < 3 || !/^https:\/\//.test(f.url)) return setSent('Il faut un titre et un lien de clip (Twitch ou YouTube).')
    if (!DEMO && db) await addDoc(collection(db, 'clips'), { title: f.title.trim().slice(0, 90), url: f.url.trim().slice(0, 300), by: user.displayName || 'Membre', uid: user.uid, status: 'pending', createdAt: serverTimestamp() })
    setF({ title: '', url: '' }); setSent('Merci ! L\'équipe valide les clips proposés avant le vote.')
  }
  const sorted = [...live].sort((a, b) => (counts[b.id]?.length || 0) - (counts[a.id]?.length || 0))
  return (<>
    <div className="card clips">
      {sorted.length ? sorted.map((c, i) => <ClipRow key={c.id} c={c} rank={i + 1} votes={counts[c.id]?.length || 0} mine={!!user && (counts[c.id] || []).includes(user.uid)} onVote={() => vote(c)} open />) : <div className="empty">Pas encore de clip en lice cette semaine. Propose le tien !</div>}
      {won.length ? <><h4 className="cap">Derniers gagnants</h4>{won.map((c, i) => <ClipRow key={c.id} c={c} rank={i + 1} votes={0} mine={false} onVote={() => {}} open={false} />)}</> : null}
    </div>
    {user ? (
      <div className="card pad form cprop">
        <h3>Proposer un clip</h3>
        <div className="row2"><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Titre : le cri de TKL…" maxLength={90} /><input value={f.url} onChange={e => setF({ ...f, url: e.target.value })} placeholder="https://clips.twitch.tv/…" /></div>
        <button className="btn" onClick={propose}>Proposer</button>{sent ? <p className="note">{sent}</p> : null}
        <small className="hint">Voter = {POINTS.clipVote} pts. Si ton clip gagne la semaine : {POINTS.clipWin} pts.</small>
      </div>
    ) : <MembersOnly what="Voter et proposer des clips" compact />}
  </>)
}

type DW = { name: string; instant_invite: string | null; presence_count: number; members: { id: string; username: string; avatar_url: string; status: string }[] }
export function DiscordCard() {
  const site = useSite()
  const [w, setW] = useState<DW | null>(null)
  const g = site.discord.guild
  useEffect(() => { if (!g) return; fetch(`https://discord.com/api/guilds/${g}/widget.json`).then(r => (r.ok ? r.json() : null)).then(setW).catch(() => {}) }, [g])
  const invite = site.links.discord || w?.instant_invite || ''
  if (!invite && !w) return null
  return (
    <div className="card dcard">
      <span className="si dc"><BrandIcon k="discord" /></span>
      <div className="dct"><b>{w?.name || 'Le Discord de la CBTV'}</b><small>{w ? `${w.presence_count} membres en ligne` : 'Discussions, watch parties, events, coaching'}</small>
        {w?.members?.length ? <span className="dcm">{w.members.slice(0, 8).map(m => <img key={m.id} src={m.avatar_url} alt="" title={m.username} />)}</span> : null}
      </div>
      {invite ? <a className="btn" href={invite} target="_blank" rel="noopener">Rejoindre</a> : null}
    </div>
  )
}

const KIND: Record<string, string> = { don: 'Don', sub: 'Sub', cagnotte: 'Cagnotte', autre: 'Soutien' }
export function SupportWall({ max = 12 }: { max?: number }) {
  const { items } = useSupporters()
  if (!items.length) return <Empty>Le mur des soutiens s'affichera ici. Merci à toutes celles et ceux qui aident la CBTV.</Empty>
  return (
    <div className="wall">
      {items.slice(0, max).map(s => (
        <div key={s.id} className="card wcard">
          <div className="wh"><b>{s.name}</b><em>{KIND[s.kind] || 'Soutien'}{s.amount ? ' · ' + s.amount : ''}</em></div>
          {s.msg ? <p>« {s.msg} »</p> : null}
          <small>{ago(s.at)}</small>
        </div>
      ))}
    </div>
  )
}

export default function Commu() {
  const site = useSite()
  const { user } = useAuth()
  // adresses : /commu/album · /commu/jeu · /commu/resultats · /commu/qg (anciens liens ?t= redirigés)
  const [sp] = useSearchParams()
  const { tab, sub, sub2 } = useParams()
  const navC = useNavigate()
  // les sondages sont retirés (les prédictions Twitch font mieux) : /commu/votes renvoie au QG, où vit le clip de la semaine
  const qgNew = useUx('qg')
  const t = tab === 'qg' || tab === 'votes' ? 'qg' : tab === 'album' || tab === 'resultats' || tab === 'actu' ? tab : 'compte'
  const go = (k: string) => navC('/commu/' + k, { replace: true })
  const legacy = sp.get('t')
  // l'album passe en premier : /commu ouvre l'album (les invités arrivent sur les jeux, l'album leur reste visible, verrouillé)
  const mine = useDoc<MyAlbum & { id: string }>(user ? `album/${user.uid}` : null, DEMO_MYALBUM)
  const nb = mine ? boostersToOpen(mine) : 0
  if (!tab || legacy) return <Navigate to={'/commu/' + (legacy === 'qg' || legacy === 'vote' ? 'qg' : 'compte')} replace />
  // anciens onglets « Jeux » et « Accueil » : répartis entre Mon compte, Jouer et Réglages
  if (tab === 'reglages') return <Navigate to="/reglages" replace />
  // ancien onglet « Jouer » : le classement et les sondages vivent dans la maison, le quiz sur l'accueil de l'app
  if (tab === 'jouer') return <Navigate to={'/commu/compte' + (sub === 'total' ? '/total' : '')} replace />
  if (tab === 'jeu' || tab === 'accueil') {
    if (sub === 'reglages') return <Navigate to="/reglages" replace />
    const to = 'compte' + (sub2 === 'total' || sub === 'total' ? '/total' : '')
    return <Navigate to={'/commu/' + to} replace />
  }
  return (
    <div className="page commu">
      <h1 className="ti">Commu</h1>
      <div className="seg" role="tablist" aria-label="Rubriques">
        {([['compte', ''], ['album', 'Album'], ['actu', 'Actu'], ['resultats', 'Résultats'], ['qg', 'Le QG']] as [string, string][]).map(([k, l]) => <button key={k} role="tab" aria-selected={t === k} aria-label={k === 'compte' ? 'Accueil de la Commu (mon compte)' : undefined} title={k === 'compte' ? 'Accueil de la Commu' : undefined} className={(t === k ? 'on' : '') + (k === 'compte' ? ' segh' : '')} onClick={() => go(k)}>{k === 'compte' ? <IHome /> : l}{k === 'album' && nb ? <em className="cnt bst">{nb}</em> : null}</button>)}
      </div>
      {t === 'compte' ? <AccueilBody /> : t === 'actu' ? <ActuBody /> : t === 'album' ? <AlbumBody /> : t === 'resultats' ? <ResultsBody /> : (<>
        <Section title="Le QG">
          <DiscordCard />
          {qgNew ? (
            <nav className="socrow" aria-label="Réseaux">
              {([['twitch', 'Twitch', site.links.twitch], ['youtube', 'YouTube', site.links.youtube], ['x', 'X', site.links.x], ['instagram', 'Instagram', site.links.instagram], ['tiktok', 'TikTok', site.links.tiktok], ['kofi', 'Ko‑fi', site.links.kofi]] as const).filter(r => r[2]).map(([k, l, u]) => (
                <a key={k} href={u} target="_blank" rel="noopener" className={'soc ' + k}><span className="si"><BrandIcon k={k} /></span><small>{l}</small></a>
              ))}
            </nav>
          ) : <Socials items={[
            { k: 'discord', label: 'Discord', url: site.links.discord, sub: 'Discussions, watch parties, events' },
            { k: 'twitch', label: 'Twitch', url: site.links.twitch, sub: 'Le chat en direct' },
            { k: 'x', label: 'X', url: site.links.x, sub: 'Les annonces' },
            { k: 'instagram', label: 'Instagram', url: site.links.instagram, sub: 'Photos et coulisses' },
            { k: 'youtube', label: 'YouTube', url: site.links.youtube, sub: 'Les VOD et best of' },
          ]} />}
        </Section>
        <Section title="Clip de la semaine" more={<span className="lbl">Vote jusqu'à dimanche</span>}><ClipsWeek /></Section>
        <Section title="Mur des soutiens"><SupportWall /></Section>
      </>)}
    </div>
  )
}
