import { useEffect, useMemo, useState } from 'react'
import { addDoc, collection, doc, getDocs, limit, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { DEMO, ago } from '../lib/data'
import { RAR, type Card, type MyAlbum, type Trade } from '../lib/fun'
import { CardView } from './Album'
import { Empty, Section } from '../components/UI'
import { IClose } from '../components/Icons'

type Member = { uid: string; name: string; c: Record<string, number> }
const dups = (c: Record<string, number>) => Object.keys(c).filter(k => c[k] >= 2)

/* ---------- données ---------- */
const DEMO_TRADES = (uid: string): Trade[] => [
  { id: 'dt1', from: 'u2', to: uid, fromName: 'Lucie_Toss', toName: 'Moi', give: ['p1004'], want: ['p1033'], status: 'open', at: Date.now() - 18e5, msg: 'Il me manque Krystianer !' },
  { id: 'dt2', from: uid, to: 'u3', fromName: 'Moi', toName: 'Overlord92', give: ['p1015'], want: ['p1001'], status: 'open', at: Date.now() - 36e5 },
  { id: 'dt3', from: 'u4', to: uid, fromName: 'GGwpLaurent', toName: 'Moi', give: ['p1008'], want: [], status: 'done', at: Date.now() - 864e5 },
]
function useTrades() {
  const { user } = useAuth()
  const [inc, setInc] = useState<Trade[]>([])
  const [out, setOut] = useState<Trade[]>([])
  useEffect(() => {
    if (!user) return
    if (DEMO || !db) { const t = DEMO_TRADES(user.uid); setInc(t.filter(x => x.to === user.uid)); setOut(t.filter(x => x.from === user.uid)); return }
    const map = (s: { docs: { id: string; data: () => Record<string, unknown> }[] }) => s.docs.map(d => { const x = d.data(); const at = x.at as { toMillis?: () => number } | number; return { ...x, id: d.id, at: typeof at === 'number' ? at : at?.toMillis?.() || Date.now() } as Trade }).sort((a, b) => b.at - a.at)
    const a = onSnapshot(query(collection(db, 'trades'), where('to', '==', user.uid), limit(40)), s => setInc(map(s)), () => {})
    const b = onSnapshot(query(collection(db, 'trades'), where('from', '==', user.uid), limit(40)), s => setOut(map(s)), () => {})
    return () => { a(); b() }
  }, [user?.uid])
  return { inc, out }
}
export function useTradeBadge() { return useTrades().inc.filter(t => t.status === 'open').length }

function useMembers(me: string, cards: Card[]) {
  const [list, setList] = useState<Member[]>([])
  useEffect(() => {
    if (DEMO || !db) {
      // membres fictifs : des doubles et des manques tirés au hasard
      const ids = cards.map(c => c.id)
      setList(['Lucie_Toss', 'Overlord92', 'GGwpLaurent', 'ZergRushFR', 'Mila_SC2'].map((name, i) => ({ uid: 'u' + (i + 2), name, c: Object.fromEntries(ids.filter((_, k) => (k * (i + 3)) % 5 < 2).map((id, k) => [id, 1 + ((k + i) % 3)])) })))
      return
    }
    getDocs(query(collection(db, 'album'), limit(400))).then(s => setList(s.docs.filter(d => d.id !== me && !d.get('hidden')).map(d => ({ uid: d.id, name: d.get('name') || 'Membre', c: d.get('c') || {} })))).catch(() => {})
  }, [me, cards.length])
  return list
}

/* ---------- vue ---------- */
const ST: Record<string, string> = { open: 'En attente', accepted: 'Acceptée, en cours…', gift: 'Envoi en cours…', declined: 'Refusée', cancelled: 'Annulée', done: 'Faite ✓', failed: 'Impossible' }

export function AlbumTrade({ mine, cards, byId }: { mine: MyAlbum; cards: Card[]; byId: Map<string, Card> }) {
  const { user } = useAuth()
  const { inc, out } = useTrades()
  const members = useMembers(user?.uid || '', cards)
  const [with_, setWith] = useState<Member | null>(null)
  const [q, setQ] = useState('')
  const [local, setLocal] = useState<Record<string, string>>({}) // démo : statuts changés à la main
  const c = mine.c || {}
  // doubles réservés : engagés dans mes propositions en attente (ou acceptées, en cours de traitement)
  const res: Record<string, number> = {}
  out.filter(t => ['open', 'accepted', 'gift'].includes(local[t.id] || t.status)).forEach(t => t.give.forEach(id => { res[id] = (res[id] || 0) + 1 }))
  const freeC = Object.fromEntries(Object.entries(c).map(([k, n]) => [k, n - (res[k] || 0)]))
  const canGive = (id: string) => (freeC[id] || 0) >= 2
  const myDups = dups(freeC)
  const nRes = Object.values(res).reduce((a, b) => a + b, 0)
  const st = (t: Trade) => local[t.id] || t.status
  const answer = async (t: Trade, s: 'accepted' | 'declined' | 'cancelled') => {
    if (DEMO || !db) return setLocal({ ...local, [t.id]: s === 'accepted' ? 'done' : s })
    await updateDoc(doc(db, 'trades', t.id), { status: s, answeredAt: serverTimestamp() }).catch(() => {})
  }
  const ranked = useMemo(() => members.map(m => {
    const theyHave = dups(m.c).filter(k => !c[k] && byId.get(k)), theyMiss = myDups.filter(k => !m.c[k] && byId.get(k))
    return { m, theyHave, theyMiss, score: Math.min(theyHave.length, theyMiss.length) * 10 + theyHave.length + theyMiss.length }
  }).sort((a, b) => b.score - a.score), [members, c, byId])
  const shown = ranked.filter(r => !q || r.m.name.toLowerCase().includes(q.toLowerCase())).slice(0, q ? 30 : 12)
  const Mini = ({ ids }: { ids: string[] }) => <span className="tmini">{ids.map(id => { const x = byId.get(id); return x ? <em key={id} style={{ ['--rc' as string]: RAR[x.tier].color }}>{x.name}</em> : null })}</span>
  const pend = inc.filter(t => st(t) === 'open'), mineOpen = out.filter(t => st(t) === 'open')
  const hist = [...inc, ...out].filter(t => !['open'].includes(st(t))).sort((a, b) => b.at - a.at).slice(0, 8)

  return (
    <div className="trade">
      <div className="card abhead tsum">
        <div className="abt"><b>{myDups.length} double{myDups.length > 1 ? 's' : ''} à échanger{nRes ? ` · ${nRes} réservé${nRes > 1 ? 's' : ''}` : ''}</b><small>Seuls les doubles s'échangent ou se donnent : tu gardes toujours un exemplaire de chaque carte. Un double proposé dans un échange est réservé jusqu'à la réponse.</small></div>
      </div>

      {pend.length ? <Section title="Propositions reçues">{pend.map(t => (
        <div key={t.id} className="card tprop">
          <div><b>{t.fromName}</b> <small>{ago(t.at)}</small></div>
          <p>{t.give.length ? <>Te donne <Mini ids={t.give} /></> : 'Ne donne rien'}{t.want.length ? <> contre <Mini ids={t.want} /></> : null}</p>
          {t.want.some(id => !canGive(id)) ? <small className="note">Il te faut ces cartes en double, et pas déjà réservées par un autre échange.</small> : null}
          {t.msg ? <p className="tmsg">« {t.msg} »</p> : null}
          <div className="row"><button className="btn" onClick={() => answer(t, 'accepted')} disabled={t.want.some(id => !canGive(id))}>Accepter</button><button className="btn ghost" onClick={() => answer(t, 'declined')}>Refuser</button></div>
        </div>
      ))}</Section> : null}

      {mineOpen.length ? <Section title="Mes propositions">{mineOpen.map(t => (
        <div key={t.id} className="card tprop">
          <div><b>À {t.toName}</b> <small>{ago(t.at)} · en attente · tes cartes sont réservées</small></div>
          <p>{t.give.length ? <>Tu donnes <Mini ids={t.give} /></> : 'Tu ne donnes rien'}{t.want.length ? <> contre <Mini ids={t.want} /></> : null}</p>
          <div className="row"><button className="mini" onClick={() => answer(t, 'cancelled')}>Annuler</button></div>
        </div>
      ))}</Section> : null}

      <Section title="Bourse aux échanges">
        <input className="tsearch" value={q} onChange={e => setQ(e.target.value)} placeholder="Chercher un membre (pour échanger ou faire un don)…" aria-label="Chercher un membre" />
        {shown.length ? <div className="tlist">{shown.map(({ m, theyHave, theyMiss }) => (
          <button key={m.uid} className="card trow" onClick={() => setWith(m)}>
            <span className="tav">{m.name.slice(0, 1).toUpperCase()}</span>
            <span className="trt"><b>{m.name}</b><small><em className="tg1">{theyHave.length}</em> de tes manques en double · <em className="tg2">{theyMiss.length}</em> de tes doubles lui manquent</small></span>
            <span className="mini">Voir</span>
          </button>
        ))}</div> : <Empty>{q ? 'Aucun membre à ce nom.' : 'Les autres collectionneurs apparaîtront ici dès leurs premières cartes.'}</Empty>}
      </Section>

      {hist.length ? <Section title="Historique">{hist.map(t => (
        <div key={t.id} className="thist"><b>{t.from === user?.uid ? `À ${t.toName}` : `De ${t.fromName}`}</b><Mini ids={[...t.give, ...t.want]} /><em className={'ts-' + st(t)}>{ST[st(t)] || st(t)}</em>{t.reason ? <small>{t.reason}</small> : null}</div>
      ))}</Section> : null}

      {with_ ? <Composer m={with_} myName={mine.name || user?.displayName || 'Membre'} mine={c} free={freeC} nRes={nRes} byId={byId} onClose={() => setWith(null)} onSent={() => setWith(null)} /> : null}
    </div>
  )
}

function Composer({ m, myName, mine, free, nRes, byId, onClose, onSent }: { m: Member; myName: string; mine: Record<string, number>; free: Record<string, number>; nRes: number; byId: Map<string, Card>; onClose: () => void; onSent: () => void }) {
  const { user } = useAuth()
  const [give, setGive] = useState<string[]>([])
  const [want, setWant] = useState<string[]>([])
  const [all, setAll] = useState(false)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState('')
  const theirs = dups(m.c).filter(k => !mine[k] && byId.get(k))
  const mineD = dups(free).filter(k => byId.get(k) && (all || !m.c[k]))
  const missing = Object.keys(m.c).length ? [...byId.values()].filter(x => !x.out && !m.c[x.id]).length : null
  const tog = (l: string[], set: (v: string[]) => void, id: string) => set(l.includes(id) ? l.filter(x => x !== id) : l.length < 10 ? [...l, id] : l)
  const send = async () => {
    if (!user || (!give.length && !want.length)) return
    const gift = !want.length
    if (DEMO || !db) { setBusy(gift ? 'Cadeau envoyé ✓' : 'Proposition envoyée ✓'); setTimeout(onSent, 900); return }
    setBusy('Envoi…')
    const r = await addDoc(collection(db, 'trades'), { from: user.uid, to: m.uid, fromName: myName.slice(0, 30), toName: m.name.slice(0, 30), give, want, status: gift ? 'gift' : 'open', at: serverTimestamp(), ...(msg.trim() ? { msg: msg.trim().slice(0, 140) } : {}) }).catch(() => null)
    setBusy(r ? (gift ? 'Cadeau envoyé ✓ (arrive en moins d\'une minute)' : `Proposition envoyée ✓ ${m.name} doit l'accepter`) : 'Envoi impossible, réessaie.')
    if (r) setTimeout(onSent, 1400)
  }
  const grid = (ids: string[], sel: string[], set: (v: string[]) => void, counts: Record<string, number>) => ids.length
    ? <div className="agrid tpick">{ids.map(id => { const x = byId.get(id)!; return <div key={id} className={sel.includes(id) ? 'sel' : ''}><CardView c={x} n={counts[id]} onClick={() => tog(sel, set, id)} /></div> })}</div>
    : <p className="note">Rien pour l'instant.</p>
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={'Échange avec ' + m.name} onClick={onClose}>
      <div className="card tcomp" onClick={e => e.stopPropagation()}>
        <button className="mini ic evx" onClick={onClose} aria-label="Fermer"><IClose /></button>
        <h3>Avec {m.name}</h3>
        <small className="note">{missing != null ? `Il lui manque ${missing} carte${missing > 1 ? 's' : ''}. ` : ''}Choisis jusqu'à 10 cartes de chaque côté.</small>
        <h4 className="cap">Ses doubles qui te manquent ({theirs.length})</h4>
        {grid(theirs, want, setWant, m.c)}
        <h4 className="cap">{all ? 'Tous tes doubles' : 'Tes doubles qui lui manquent'} ({mineD.length})</h4>
        <label className="abmiss"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />Voir tous mes doubles</label>
        {grid(mineD, give, setGive, mine)}
        {nRes ? <small className="note">{nRes} double{nRes > 1 ? 's' : ''} réservé{nRes > 1 ? 's' : ''} par tes échanges en attente (non proposable{nRes > 1 ? 's' : ''} ici).</small> : null}
        <input value={msg} onChange={e => setMsg(e.target.value)} maxLength={140} placeholder="Un petit mot (facultatif)" aria-label="Message" />
        <div className="tbar">
          <span>{give.length} donnée{give.length > 1 ? 's' : ''} · {want.length} demandée{want.length > 1 ? 's' : ''}</span>
          <button className="btn" disabled={(!give.length && !want.length) || !!busy} onClick={send}>{!want.length && give.length ? `Offrir ${give.length > 1 ? 'ces cartes' : 'cette carte'}` : !give.length ? 'Demander' : "Proposer l'échange"}</button>
        </div>
        {busy ? <p className="note">{busy}</p> : null}
      </div>
    </div>
  )
}
