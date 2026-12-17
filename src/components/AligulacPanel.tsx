// Infos Aligulac pendant un live : le match en cours, le classement, les derniers résultats
import { useMemo, useState } from 'react'
import { useDoc, useResults, useNoSpoil, type Prono } from '../lib/game'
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

export default function AligulacPanel({ prono }: { prono?: Prono }) {
  const { players, at } = useAligulac()
  const { items: results } = useResults()
  const [noSpoil] = useNoSpoil()
  const [show, setShow] = useState<Record<string, boolean>>({})
  const [q, setQ] = useState('')
  const [race, setRace] = useState('')
  const [all, setAll] = useState(false)
  const find = (t: string) => players.find(p => p.tag.toLowerCase() === t.trim().toLowerCase())
  // match en cours : les deux joueurs du prono ouvert
  const duo = prono && prono.options.length === 2 ? prono.options.map(find) : null
  const qq = q.trim().toLowerCase()
  const list = players.filter(p => (!race || p.race === race) && (!qq || p.tag.toLowerCase().includes(qq) || p.team.toLowerCase().includes(qq)))
  return (
    <div className="alp">
      {prono && duo && (duo[0] || duo[1]) ? (
        <section className="alsec">
          <h4>Le match en cours</h4>
          <div className="alduo">
            {duo.map((p, i) => p ? (
              <a key={i} className="alpl" href={alUrl(p.id)} target="_blank" rel="noopener">
                <i className={'race r' + p.race}>{p.race}</i>
                <b>{flag(p.cc)} {p.tag}</b>
                <small>#{p.rank} mondial · {cote(p.rating)}</small>
                <small>{p.team || 'Sans équipe'}</small>
              </a>
            ) : <span key={i} className="alpl none"><b>{prono.options[i]}</b><small>hors top 100</small></span>)}
          </div>
          {prono.aligulac ? (
            <div className="alodds">
              <div className="alodb"><i style={{ width: prono.aligulac.a + '%' }} /></div>
              <div className="alodl"><span><b>{prono.aligulac.a} %</b> {prono.options[0]}</span><small>pronostic Aligulac · BO{prono.aligulac.bo}</small><span>{prono.options[1]} <b>{prono.aligulac.b} %</b></span></div>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="alsec">
        <h4>Classement mondial</h4>
        <div className="alf">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Joueur ou équipe…" aria-label="Chercher un joueur" />
          <span className="alrc">{[['', 'Tous'], ['T', 'T'], ['Z', 'Z'], ['P', 'P']].map(([k, l]) => <button key={k} className={race === k ? 'on' : ''} onClick={() => setRace(k)}>{l}</button>)}</span>
        </div>
        <div className="allist">
          {list.slice(0, all || qq ? 100 : 15).map(p => <Row key={p.id} p={p} hl={!!duo?.some(d => d?.id === p.id)} />)}
          {!list.length ? <p className="alnone">Personne dans le top 100 pour cette recherche.</p> : null}
        </div>
        {!qq && list.length > 15 ? <button className="mini alall" onClick={() => setAll(!all)}>{all ? 'Réduire' : `Voir le top ${Math.min(100, list.length)}`}</button> : null}
      </section>

      {results.length ? (
        <section className="alsec">
          <h4>Derniers résultats</h4>
          {results.slice(0, 6).map(r => {
            const hide = noSpoil && !show[r.id]
            return (
              <div key={r.id} className="alres">
                <span className="alrev"><b>{r.event}</b><small>{r.round ? r.round + ' · ' : ''}{ago(r.when)}</small></span>
                <span className="alrm"><span className={!hide && r.s1 > r.s2 ? 'w' : ''}>{r.p1}</span><button onClick={() => setShow(s => ({ ...s, [r.id]: true }))} className={hide ? 'masked' : ''}>{hide ? 'Score caché' : `${r.s1} – ${r.s2}`}</button><span className={!hide && r.s2 > r.s1 ? 'w' : ''}>{r.p2}</span></span>
              </div>
            )
          })}
        </section>
      ) : null}
      <p className="alsrc">Données <a href="https://aligulac.com" target="_blank" rel="noopener">Aligulac</a>{at ? ` · mises à jour ${ago(at)}` : ''}</p>
    </div>
  )
}
