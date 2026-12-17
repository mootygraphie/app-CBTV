// Aligulac sous le live : le match à l'écran (d'après le titre du live) et le classement mondial (top 5, « Voir plus » pour le reste)
import { useMemo, useState } from 'react'
import { useDoc } from '../lib/game'
import { ago } from '../lib/data'
import { DEMO_ALBUM } from '../lib/demoGame'
import type { AlbumData } from '../lib/fun'

type P = { id: number; tag: string; race: string; cc: string; team: string; rank: number; rating: number }
const flag = (cc: string) => (cc && cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map(c => 0x1f1a5 + c.charCodeAt(0))) : '')
const RACE: Record<string, string> = { T: 'Terran', Z: 'Zerg', P: 'Protoss', R: 'Random' }
const cote = (r: number) => Math.round(r * 1000 + 1000)
const alUrl = (id: number) => `https://aligulac.com/players/${id}/`

export function useAligulac() {
  const d = useDoc<AlbumData & { id: string }>('public/album', DEMO_ALBUM)
  return useMemo(() => {
    const teams = new Map((d?.teams || []).map(t => [t[0], t[1]]))
    const players: P[] = (d?.players || []).filter(p => p[5] > 0).map(p => ({ id: p[0], tag: p[1], race: p[2], cc: p[3], team: teams.get(p[4]) || '', rank: p[5], rating: p[6] })).sort((a, b) => a.rank - b.rank)
    return { players, at: d?.at || 0, period: d?.period }
  }, [d])
}

// « Clem vs Serral », « Clem contre Serral », « Clem - Serral » dans le titre du live
export function duoFromTitle(title: string, players: P[]): P[] | null {
  const m = title.match(/([\p{L}\p{N}_.]+)\s+(?:vs\.?|v\.?|contre|–|-)\s+([\p{L}\p{N}_.]+)/iu)
  if (!m) return null
  const f = (t: string) => players.find(p => p.tag.toLowerCase() === t.toLowerCase())
  const a = f(m[1]), b = f(m[2])
  return a && b ? [a, b] : null
}

function Row({ p, hl }: { p: P; hl?: boolean }) {
  return (
    <a className={'alrow' + (hl ? ' hl' : '')} href={alUrl(p.id)} target="_blank" rel="noopener">
      <span className="alrk">{p.rank}</span>
      <i className={'race r' + p.race} title={RACE[p.race]}>{p.race}</i>
      <span className="alnm"><b>{flag(p.cc)} {p.tag}</b><small>{p.team || 'Sans équipe'}</small></span>
      <span className="alct">{cote(p.rating)}</span>
    </a>
  )
}

export default function AligulacBox({ title = '' }: { title?: string }) {
  const { players, at } = useAligulac()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [race, setRace] = useState('')
  const duo = duoFromTitle(title, players)
  const qq = q.trim().toLowerCase()
  const list = players.filter(p => (!race || p.race === race) && (!qq || p.tag.toLowerCase().includes(qq) || p.team.toLowerCase().includes(qq)))
  if (!players.length) return null
  return (
    <div className={'card alp albox' + (open ? ' open' : '')}>
      {duo ? (
        <section className="alsec">
          <h4>À l'écran</h4>
          <div className="alduo">
            {duo.map(p => (
              <a key={p.id} className="alpl" href={alUrl(p.id)} target="_blank" rel="noopener">
                <i className={'race r' + p.race}>{p.race}</i>
                <b>{flag(p.cc)} {p.tag}</b>
                <small>#{p.rank} mondial · {cote(p.rating)}</small>
              </a>
            ))}
          </div>
        </section>
      ) : null}
      <section className="alsec">
        <h4>Classement mondial Aligulac</h4>
        {open ? (
          <div className="alf">
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Joueur ou équipe…" aria-label="Chercher un joueur" />
            <span className="alrc">{[['', 'Tous'], ['T', 'T'], ['Z', 'Z'], ['P', 'P']].map(([k, l]) => <button key={k} className={race === k ? 'on' : ''} onClick={() => setRace(k)}>{l}</button>)}</span>
          </div>
        ) : null}
        <div className="allist">
          {(open ? list.slice(0, 100) : players.slice(0, 5)).map(p => <Row key={p.id} p={p} hl={!!duo?.some(d => d.id === p.id)} />)}
          {open && !list.length ? <p className="alnone">Personne dans le top 100 pour cette recherche.</p> : null}
        </div>
        <button className="mini alall" onClick={() => { setOpen(!open); setQ(''); setRace('') }} aria-expanded={open}>{open ? 'Réduire' : 'Voir plus'}</button>
      </section>
      <p className="alsrc">Données <a href="https://aligulac.com" target="_blank" rel="noopener">Aligulac</a>{at ? ` · mises à jour ${ago(at)}` : ''}</p>
    </div>
  )
}
