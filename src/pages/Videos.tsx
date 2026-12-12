import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useVideos, useSchedule, useSite, fmtWhen, icsFor, usePlaylists, type Video } from '../lib/data'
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
  const f = !pf ? 'all' : pf === 'replays' ? 'lane:lives' : pf === 'lab' ? 'lane:lab' : pf === 'ma-liste' ? 'mine' : pf === 'serie' ? 's:' + (playlists.find(x => slug(x.title) === ps)?.title || [{ name: 'Maestros of the Game' }, { name: 'Best of' }, { name: 'Marathons' }, ...site.series].find(x => slug(x.name) === ps)?.name || '') : pf
  const setF = (k: string) => navV(k === 'all' ? '/videos' : k === 'lane:lives' ? '/videos/replays' : k === 'lane:lab' ? '/videos/lab' : k === 'mine' ? '/videos/ma-liste' : k.startsWith('s:') ? '/videos/serie/' + slug(k.slice(2)) : '/videos/' + k, { replace: true })
  const { user, saved } = useAuth()
  // toutes les vidéos connues : celles de l'app, puis la liste complète de chaque chaîne et les playlists (importées par la synchro)
  const pool = useMemo(() => {
    const m = new Map<string, Video>(items.map(v => [v.id, v]))
    for (const p of playlists) for (const x of p.videos) { const cur = m.get(x.id); if (!cur) m.set(x.id, { id: x.id, title: x.title, source: ((p.chan || 'cbtv') as Source), published: x.at || 0, approx: true, views: x.views || 0, thumb: `https://i.ytimg.com/vi/${x.id}/hqdefault.jpg` }); else if (!cur.views && x.views) m.set(x.id, { ...cur, views: x.views }) }
    return [...m.values()]
  }, [items, playlists])
  const potesPl = (site.potes.playlist.match(/(PL[\w-]+)/) || [])[1]
  // regroupements par titre (best of, marathons) puis séries des réglages
  const AUTO = [{ name: 'Maestros of the Game', match: /maestros ?of ?the ?game|\bmog ?\d*\b|#maestrosofthegame/i }, { name: 'Best of', match: /best ?of/i }, { name: 'Marathons', match: /marathon/i }]
  const groups = [...AUTO, ...site.series.filter(x => !AUTO.some(a => a.name.toLowerCase() === x.name.toLowerCase())).map(x => ({ name: x.name, match: new RegExp(x.match.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }))]
    .map(g => ({ ...g, videos: pool.filter(v => g.match.test(v.title)) })).filter(g => g.videos.length >= 2)
  // catégories issues des playlists YouTube : seulement celles de plus de 10 vidéos (hors Potes et Best of, déjà regroupés)
  const pls = playlists.filter(p => !p.hidden && p.count > 10 && p.id !== potesPl && !/best ?of/i.test(p.title))
  const pl = pls.find(p => 's:' + p.title === f)
  const grp = groups.find(g => 's:' + g.name === f)
  const byId = new Map(pool.map(v => [v.id, v]))
  // recherche à la main : tous les mots, sans accents ni majuscules
  const q = sp.get('q') || ''
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const words = norm(q).split(/\s+/).filter(Boolean)
  const setQ = (v: string) => navV(v ? `/videos?q=${encodeURIComponent(v)}` : '/videos', { replace: true })
  const list = words.length ? pool.filter(v => { const t = norm(v.title); return words.every(w => t.includes(w)) })
    : f === 'all' ? items : f === 'mine' ? saved : f === 'lane:lives' || f === 'lane:lab' ? items.filter(v => v.lane === f.slice(5))
    : pl ? pl.videos.map(x => byId.get(x.id)!).filter(Boolean)
    : grp ? grp.videos : items.filter(v => v.source === f && !v.lane)
  // toujours de la plus récente à la plus ancienne (sans date : à la fin)
  const sorted = [...list].sort((a, b) => (b.published || 0) - (a.published || 0))
  // chargement progressif : 10 vidéos, puis 10 de plus à l'approche du bas de la liste
  const [shown, setShown] = useState(10)
  const more = useRef<HTMLDivElement>(null)
  useEffect(() => { setShown(10) }, [f, q])
  useEffect(() => {
    const el = more.current
    if (!el) return
    const io = new IntersectionObserver(e => { if (e[0].isIntersecting) setShown(n => n + 10) }, { rootMargin: '600px' })
    io.observe(el)
    return () => io.disconnect()
  }, [sorted.length > shown])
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
      <label className="vsearch">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m20 20-4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Chercher une vidéo : Clem, MOG, Warcraft…" aria-label="Chercher une vidéo" />
        {q ? <button onClick={() => setQ('')} aria-label="Effacer la recherche">×</button> : null}
      </label>
      {q ? <p className="note vres">{list.length ? `${list.length} vidéo${list.length > 1 ? 's' : ''} pour « ${q} »` : `Aucune vidéo pour « ${q} »`}</p> : null}
      <div className="chips" role="tablist">
        {F.map(k => <button key={k} className={!q && f === k ? 'on' : ''} onClick={() => setF(k)}>{k === 'all' ? 'Tout' : SRC_LABEL[k]}</button>)}
        {(['lives', 'lab'] as const).filter(l => items.some(v => v.lane === l)).map(l => <button key={l} className={'serie' + (f === 'lane:' + l ? ' on' : '')} onClick={() => setF('lane:' + l)}>{l === 'lives' ? 'Replays des lives' : 'CBTV Lab'}</button>)}
        {pls.map(p => <button key={p.id} className={'serie' + (!q && f === 's:' + p.title ? ' on' : '')} onClick={() => setF('s:' + p.title)}>{p.title}</button>)}
        {groups.map(g => <button key={g.name} className={'serie' + (!q && f === 's:' + g.name ? ' on' : '')} onClick={() => setF('s:' + g.name)}>{g.name}</button>)}
        <button className={'mine' + (f === 'mine' ? ' on' : '')} onClick={() => setF('mine')}>★ Ma liste</button>
      </div>
      {f === 'mine' && !user ? <MembersOnly what="Ma liste" /> : sorted.length ? <><div className="vgrid wide">{sorted.slice(0, shown).map(v => <VideoCard key={v.id} v={v} />)}</div>{sorted.length > shown ? <div ref={more} className="vmore"><button className="mini" onClick={() => setShown(n => n + 10)}>Voir plus ({sorted.length - shown})</button></div> : null}</>
        : <Empty>{q ? 'Essaie un autre mot : un joueur, une compétition, un jeu.' : ready ? 'Aucune vidéo pour ce filtre.' : 'Chargement…'}</Empty>}
    </div>
  )
}
