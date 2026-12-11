import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { DEMO } from '../lib/data'
import { POINTS, TIERS, bingoGrid, bingoLines, level, useBoard, useDoc, useVotes, ym, earnedBadges, BADGES, type Bingo, type Points, type Prono, type TierList } from '../lib/game'
import { ICheck } from './Icons'

function useNeedLogin() {
  const nav = useNavigate()
  const { pathname } = useLocation()
  return () => nav(`/compte?next=${encodeURIComponent(pathname)}`)
}
function useNow(every = 1000) {
  const [n, setN] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setN(Date.now()), every); return () => clearInterval(t) }, [every])
  return n
}
const mmss = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/* ---------- pronostic ---------- */
export function PronoCard({ p, compact }: { p: Prono; compact?: boolean }) {
  const { user } = useAuth()
  const need = useNeedLogin()
  const now = useNow()
  const votes = useVotes<{ choice: number }>(`pronos/${p.id}/votes`, DEMO ? { a: { choice: 0 }, b: { choice: 0 }, c: { choice: 1 }, d: { choice: 0 }, e: { choice: 1 } } : {})
  const [local, setLocal] = useState<number | null>(null)
  const mine = user ? votes[user.uid]?.choice ?? local : null
  const counts = p.options.map((_, i) => Object.values(votes).filter(v => v.choice === i).length + (local === i && !(user && votes[user.uid]) ? 1 : 0))
  const total = counts.reduce((a, b) => a + b, 0)
  const closed = p.status !== 'open' || (p.closesAt ? now > p.closesAt : false)
  const mult = p.mult || 1
  const vote = async (i: number) => {
    if (closed || mine !== null && mine !== undefined) return
    if (!user) return need()
    setLocal(i)
    if (DEMO || !db) return
    await setDoc(doc(db, 'pronos', p.id, 'votes', user.uid), { choice: i, at: serverTimestamp() }).catch(() => setLocal(null))
  }
  const show = mine !== null && mine !== undefined || closed
  const res = p.status === 'resolved' && mine !== null && mine !== undefined ? (mine === p.winner ? 'win' : 'lose') : null
  return (
    <div className={'card prono' + (compact ? ' compact' : '')}>
      <div className="ph">
        <span className="tg">{p.status === 'resolved' ? 'Résultat' : closed ? 'Votes fermés' : 'Prono en cours'}</span>
        <small>{mult > 1 ? <b className="mult">x{mult}</b> : null}{!closed && p.closesAt ? `Ferme dans ${mmss(p.closesAt - now)}` : `${total} votes`}</small>
      </div>
      <h3>{p.title}</h3>
      <div className={'popts n' + p.options.length}>
        {p.options.map((o, i) => {
          const pct = total ? Math.round((counts[i] / total) * 100) : 0
          const cls = (mine === i ? ' pick' : '') + (p.status === 'resolved' && p.winner === i ? ' win' : '')
          return (
            <button key={i} className={cls} onClick={() => vote(i)} disabled={closed || (show && mine !== i)}>
              <i style={{ width: show ? pct + '%' : 0 }} />
              <span>{o}{p.status === 'resolved' && p.winner === i ? <ICheck /> : null}</span>
              {show ? <em>{pct} %</em> : null}
            </button>
          )
        })}
      </div>
      {p.aligulac && p.options.length === 2 ? <small className="alig" title="Probabilités calculées par Aligulac">Aligulac (BO{p.aligulac.bo}) : {p.options[0]} {p.aligulac.a} % · {p.options[1]} {p.aligulac.b} %</small> : null}
      <small className="hint">
        {res === 'win' ? <b className="okc">Bien vu ! +{POINTS.pronoWin * mult + POINTS.pronoPlay} pts</b>
          : res === 'lose' ? <>Raté cette fois, +{POINTS.pronoPlay} pts pour la participation.</>
          : !user && !closed ? 'Connecte-toi pour jouer : bonne réponse = ' + POINTS.pronoWin * mult + ' pts.'
          : mine !== null && mine !== undefined && !closed ? 'Vote enregistré. Résultat à la fin du match.'
          : !closed ? `Bonne réponse = ${POINTS.pronoWin * mult} pts.` : null}
      </small>
    </div>
  )
}

/* ---------- bingo du cast ---------- */
export function BingoBoard({ b }: { b: Bingo }) {
  const { user } = useAuth()
  const need = useNeedLogin()
  const uid = user?.uid || 'invite'
  const grid = useMemo(() => bingoGrid(uid, b.id, b.cases.length), [uid, b.id, b.cases.length])
  const card = useDoc<{ marks: number[] }>(user ? `bingo/${b.id}/cards/${user.uid}` : null, DEMO ? { marks: [grid[0], grid[5], grid[10]] } : null)
  const [marks, setMarks] = useState<number[]>([])
  useEffect(() => { if (card?.marks) setMarks(card.marks) }, [card?.marks?.join()])
  const open = b.status === 'open'
  const tog = (c: number) => {
    if (!user) return need()
    if (!open) return
    const n = marks.includes(c) ? marks.filter(x => x !== c) : [...marks, c]
    setMarks(n)
    if (!DEMO && db) setDoc(doc(db, 'bingo', b.id, 'cards', user.uid), { marks: n, at: serverTimestamp() }).catch(() => {})
  }
  const lines = bingoLines(grid, marks, b.validated || [])
  return (
    <div className="card bingo">
      <div className="ph"><span className="tg">{open ? 'Bingo en cours' : 'Bingo terminé'}</span><small><b>{lines}</b> ligne{lines > 1 ? 's' : ''} · {lines * POINTS.bingoLine} pts</small></div>
      <h3>{b.title}</h3>
      <div className="bgrid">
        {grid.map(c => {
          const m = marks.includes(c), v = (b.validated || []).includes(c)
          return <button key={c} className={(m ? 'm' : '') + (v ? ' v' : '')} onClick={() => tog(c)} aria-pressed={m}>{b.cases[c]}{v ? <i aria-label="validé" /> : null}</button>
        })}
      </div>
      <small className="hint">Coche ce qui arrive pendant le cast. Le point vert = validé par l'équipe. Une ligne complète et validée = {POINTS.bingoLine} pts.</small>
    </div>
  )
}

/* ---------- tier list de la commu ---------- */
const TV: Record<string, number> = { S: 5, A: 4, B: 3, C: 2, D: 1 }
export function TierListCard({ t }: { t: TierList }) {
  const { user } = useAuth()
  const need = useNeedLogin()
  const all = useVotes<{ tiers: Record<string, string> }>(`tierlists/${t.id}/votes`, DEMO ? { a: { tiers: { Clem: 'S', Serral: 'A', Maru: 'A', Reynor: 'S', herO: 'B', MaxPax: 'A', Dark: 'C', Classic: 'C' } } } : {})
  const [mine, setMine] = useState<Record<string, string>>({})
  useEffect(() => { if (user && all[user.uid]) setMine(all[user.uid].tiers) }, [user?.uid, all])
  const set = (pl: string, tier: string) => {
    if (!user) return need()
    if (!t.open) return
    const n = { ...mine, [pl]: tier }
    setMine(n)
    if (!DEMO && db) setDoc(doc(db, 'tierlists', t.id, 'votes', user.uid), { tiers: n, at: serverTimestamp() }).catch(() => {})
  }
  const avg = (pl: string) => {
    const vs = Object.values(all).map(v => TV[v.tiers?.[pl]]).filter(Boolean)
    if (!vs.length) return '–'
    const a = vs.reduce((x, y) => x + y, 0) / vs.length
    return TIERS[Math.min(4, Math.max(0, Math.round(5 - a)))]
  }
  const voters = Object.keys(all).length
  return (
    <div className="card tierl">
      <div className="ph"><span className="tg">{t.open ? 'Tier list ouverte' : 'Tier list fermée'}</span><small>{voters} avis</small></div>
      <h3>{t.title}</h3>
      <div className="tlh"><span>Joueur</span><span>Ton classement</span><span>Commu</span><span>Potes</span></div>
      {t.players.map(pl => (
        <div key={pl} className="tlr">
          <b>{pl}</b>
          <span className="tlb">{TIERS.map(x => <button key={x} className={'t' + x + (mine[pl] === x ? ' on' : '')} onClick={() => set(pl, x)} disabled={!t.open}>{x}</button>)}</span>
          <em className={'tt t' + avg(pl)}>{avg(pl)}</em>
          <em className={'tt t' + (t.ref?.[pl] || '')}>{t.ref?.[pl] || '–'}</em>
        </div>
      ))}
      <small className="hint">Ton avis comparé à celui de la commu et à la tier list des Potes Casters. Remplir la tier list = {POINTS.tier} pts.</small>
    </div>
  )
}

/* ---------- classement ---------- */
export function Leaderboard({ max = 50, mini }: { max?: number; mini?: boolean }) {
  const board = useBoard()
  const { user } = useAuth()
  const [tab, setTab] = useState<'month' | 'all'>('month')
  const cur = ym()
  const list = (tab === 'month' ? board?.month : board?.all) || []
  const pts = (p: Points) => (tab === 'month' ? p.months?.[cur] || 0 : p.total)
  const rows = list.filter(p => pts(p) > 0).slice(0, max)
  return (
    <div className={'card board' + (mini ? ' bmini' : '')}>
      {!mini ? <div className="chips">{([['month', 'Ce mois-ci'], ['all', 'Depuis le début']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div> : null}
      {rows.length ? rows.map((p, i) => {
        const lv = level(p.total)
        return (
          <div key={p.uid} className={'brow' + (user?.uid === p.uid ? ' me' : '') + (i < 3 ? ' top' + (i + 1) : '')}>
            <span className="brk">{i + 1}</span>
            {p.photo ? <img src={p.photo} alt="" referrerPolicy="no-referrer" /> : <span className="bav">{(p.name || '?')[0].toUpperCase()}</span>}
            <span className="bnm"><b>{p.name || 'Membre'}</b><small>Niv. {lv.n} · {lv.title}{earnedBadges(p).slice(0, 2).map(k => ' · ' + BADGES[k].label).join('')}</small></span>
            <span className="bpt">{pts(p).toLocaleString('fr-FR')}<small>pts</small></span>
          </div>
        )
      }) : <div className="empty">Le classement démarre avec les premiers points : pronos, bingo, présence…</div>}
    </div>
  )
}
