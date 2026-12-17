// Espace admin : jeu, clips, résultats, soutiens et membres.
import { useEffect, useState, type ReactNode } from 'react'
import { addDoc, arrayRemove, arrayUnion, collection, deleteDoc, doc, getDocs, increment, limit, orderBy, query, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore'
import { onSnapshot } from '../lib/boot'
import { db } from '../lib/firebase'
import { useSite } from '../lib/data'
import { bingoGrid, bingoLines, POINTS, type Bingo, usePronos, useBingos, useTierLists, useResults, useSupporters, useVotes, BADGES, TIERS, type Clip, type Points } from '../lib/game'
import { Empty } from '../components/UI'

const F = ({ l, children }: { l: string; children: ReactNode }) => <label className="fld"><span>{l}</span>{children}</label>
const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)
const fdb = () => db!

export function AdPronos() {
  const { items } = usePronos()
  const site = useSite()
  const [f, setF] = useState({ title: '', opts: '', mult: 1, mins: 5, channel: '', bo: 3 })
  const create = async () => {
    const o = lines(f.opts)
    if (!f.title || o.length < 2) return
    await addDoc(collection(fdb(), 'pronos'), { title: f.title, options: o.slice(0, 4), mult: +f.mult || 1, bo: +f.bo || 3, status: 'open', channel: f.channel, createdAt: serverTimestamp(), ...(f.mins > 0 ? { closesAt: Timestamp.fromMillis(Date.now() + f.mins * 60e3) } : {}) })
    setF({ ...f, title: '', opts: '' })
  }
  return (
    <div className="card pad form">
      <h3>Lancer un prono</h3>
      <F l="Question"><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Qui gagne la partie 4 ? Clem vs Serral" /></F>
      <F l="Réponses (une par ligne, 2 à 4)"><textarea rows={3} value={f.opts} onChange={e => setF({ ...f, opts: e.target.value })} placeholder={'Clem\nSerral'} /></F>
      <div className="row3">
        <F l="Fermeture auto (min, 0 = manuelle)"><input type="number" min={0} value={f.mins} onChange={e => setF({ ...f, mins: +e.target.value })} /></F>
        <F l="Format du match (pour Aligulac)"><select value={f.bo} onChange={e => setF({ ...f, bo: +e.target.value })}>{[1, 3, 5, 7].map(n => <option key={n} value={n}>BO{n}</option>)}</select></F>
        <F l="Multiplicateur"><select value={f.mult} onChange={e => setF({ ...f, mult: +e.target.value })}><option value={1}>x1</option><option value={2}>x2</option><option value={3}>x3 (série)</option></select></F>
        <F l="Live concerné"><select value={f.channel} onChange={e => setF({ ...f, channel: e.target.value })}><option value="">Tous</option>{site.channels.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></F>
      </div>
      <button className="btn" onClick={create}>Lancer le prono</button>
      <h3>Pronos</h3>
      {items.length ? items.map(p => <PronoAdminRow key={p.id} id={p.id} title={p.title} options={p.options} status={p.status} winner={p.winner} suggest={p.suggest} />) : <Empty>Aucun prono.</Empty>}
    </div>
  )
}
function PronoAdminRow({ id, title, options, status, winner, suggest }: { id: string; title: string; options: string[]; status: string; winner?: number; suggest?: { winner: number; score: string } }) {
  const votes = useVotes<{ choice: number }>(`pronos/${id}/votes`)
  const n = Object.keys(votes).length
  return (
    <div className="arow col">
      <span><b>{title}</b><small>{status === 'open' ? 'Ouvert' : status === 'closed' ? 'Fermé, en attente du résultat' : `Résolu : ${options[winner ?? 0]}`} · {n} votes · {options.map((o, i) => `${o} ${Object.values(votes).filter(v => v.choice === i).length}`).join(' / ')}</small></span>
      {suggest && status !== 'resolved' ? <div className="sugg">Résultat trouvé sur Aligulac : <b>{options[suggest.winner]} {suggest.score}</b> <button className="btn" onClick={() => confirm(`Valider « ${options[suggest.winner]} » (${suggest.score}) ? Les points seront distribués.`) && updateDoc(doc(fdb(), 'pronos', id), { status: 'resolved', winner: suggest.winner, resolvedAt: serverTimestamp() })}>Valider ce résultat</button></div> : null}
      <div className="abtns">
        {status === 'open' ? <button className="mini" onClick={() => updateDoc(doc(fdb(), 'pronos', id), { status: 'closed', closesAt: Timestamp.now() })}>Fermer les votes</button> : null}
        {status !== 'resolved' ? options.map((o, i) => <button key={i} className="mini" onClick={() => confirm(`Valider « ${o} » comme bonne réponse ? Les points seront distribués.`) && updateDoc(doc(fdb(), 'pronos', id), { status: 'resolved', winner: i, resolvedAt: serverTimestamp() })}>✓ {o}</button>) : null}
        <button className="mini" onClick={() => confirm('Supprimer ce prono ?') && deleteDoc(doc(fdb(), 'pronos', id))}>Supprimer</button>
      </div>
    </div>
  )
}

export function AdBingo() {
  const { items } = useBingos()
  const [f, setF] = useState({ title: 'Bingo du cast', cases: '' })
  const create = async () => {
    const c = lines(f.cases)
    if (c.length < 16) return alert('Il faut au moins 16 cases (une par ligne).')
    await addDoc(collection(fdb(), 'bingo'), { title: f.title, cases: c.slice(0, 40), validated: [], status: 'open', createdAt: serverTimestamp() })
  }
  const b = items[0]
  // valider une case : toutes les grilles se mettent à jour, et chaque nouvelle ligne est annoncée à tous
  const validate = async (bg: Bingo, i: number) => {
    const on = !(bg.validated || []).includes(i)
    const val = on ? [...(bg.validated || []), i] : (bg.validated || []).filter(x => x !== i)
    await updateDoc(doc(fdb(), 'bingo', bg.id), { validated: on ? arrayUnion(i) : arrayRemove(i) })
    if (!on) return
    const best: Record<string, number> = (bg as Bingo & { best?: Record<string, number> }).best || {}
    const upd: Record<string, number> = {}
    for (const c of (await getDocs(collection(fdb(), 'bingo', bg.id, 'cards'))).docs) {
      const n = bingoLines(bingoGrid(c.id, bg.id, bg.cases.length), val)
      if (n > (best[c.id] || 0)) {
        upd['best.' + c.id] = n
        for (let k = (best[c.id] || 0) + 1; k <= n; k++)
          await addDoc(collection(fdb(), 'bingo', bg.id, 'events'), { uid: c.id, name: c.get('name') || 'Membre', photo: c.get('photo') || '', lines: k, pts: POINTS.bingoLine, at: serverTimestamp() })
      }
    }
    if (Object.keys(upd).length) await updateDoc(doc(fdb(), 'bingo', bg.id), upd)
  }
  return (
    <div className="card pad form">
      <h3>Nouveau bingo</h3>
      <F l="Titre"><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></F>
      <F l="Cases (une par ligne, 16 minimum : chaque membre a une grille différente)"><textarea rows={8} value={f.cases} onChange={e => setF({ ...f, cases: e.target.value })} placeholder={'TKL crie\nCannon rush\nGG avant 5 min\n…'} /></F>
      <button className="btn" onClick={create}>Ouvrir le bingo</button>
      {b ? (<>
        <h3>{b.title} · {b.status === 'open' ? 'en cours' : 'terminé'}</h3>
        <p className="note">Touche une case quand elle arrive pendant le cast : elle passe au vert sur toutes les grilles, et chaque ligne complétée est annoncée à tout le monde.</p>
        <div className="bgrid admin">{b.cases.map((c, i) => <button key={i} className={b.validated?.includes(i) ? 'v m' : ''} onClick={() => validate(b, i)}>{c}</button>)}</div>
        <div className="abtns">
          {b.status === 'open' ? <button className="mini" onClick={() => confirm('Terminer le bingo ? Les points seront distribués.') && updateDoc(doc(fdb(), 'bingo', b.id), { status: 'closed' })}>Terminer et distribuer les points</button> : null}
          <button className="mini" onClick={() => confirm('Supprimer ce bingo ?') && deleteDoc(doc(fdb(), 'bingo', b.id))}>Supprimer</button>
        </div>
      </>) : null}
    </div>
  )
}

export function AdTiers() {
  const { items } = useTierLists()
  const [f, setF] = useState({ title: '', players: '' })
  const [ref, setRef] = useState<Record<string, string>>({})
  const t = items[0]
  useEffect(() => { if (t) setRef(t.ref || {}) }, [t?.id])
  return (
    <div className="card pad form">
      <h3>Nouvelle tier list</h3>
      <F l="Titre"><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Les joueurs de la saison" /></F>
      <F l="Joueurs ou équipes (un par ligne)"><textarea rows={6} value={f.players} onChange={e => setF({ ...f, players: e.target.value })} /></F>
      <button className="btn" onClick={async () => { const p = lines(f.players); if (f.title && p.length > 1) { await addDoc(collection(fdb(), 'tierlists'), { title: f.title, players: p.slice(0, 30), ref: {}, open: true, createdAt: serverTimestamp() }); setF({ title: '', players: '' }) } }}>Ouvrir la tier list</button>
      {t ? (<>
        <h3>{t.title} · la tier list des Potes Casters</h3>
        {t.players.map(pl => <div key={pl} className="arow"><span><b>{pl}</b></span><span className="tlb">{TIERS.map(x => <button key={x} className={'t' + x + (ref[pl] === x ? ' on' : '')} onClick={() => setRef({ ...ref, [pl]: x })}>{x}</button>)}</span></div>)}
        <div className="abtns">
          <button className="mini" onClick={() => updateDoc(doc(fdb(), 'tierlists', t.id), { ref })}>Enregistrer la tier list des Potes</button>
          <button className="mini" onClick={() => updateDoc(doc(fdb(), 'tierlists', t.id), { open: !t.open })}>{t.open ? 'Fermer (distribue les points)' : 'Rouvrir'}</button>
          <button className="mini" onClick={() => confirm('Supprimer ?') && deleteDoc(doc(fdb(), 'tierlists', t.id))}>Supprimer</button>
        </div>
      </>) : null}
    </div>
  )
}

export function AdClips() {
  const [all, setAll] = useState<Clip[]>([])
  const [f, setF] = useState({ title: '', url: '' })
  useEffect(() => onSnapshot(query(collection(fdb(), 'clips'), orderBy('createdAt', 'desc'), limit(60)), q => setAll(q.docs.map(d => ({ ...(d.data() as Clip), id: d.id })))), [])
  const closeWeek = async () => {
    const ok = all.filter(c => c.status === 'ok')
    if (!ok.length || !confirm('Clôturer la semaine ? Le clip le plus voté gagne, tous les votes rapportent des points.')) return
    const n = await Promise.all(ok.map(async c => [c.id, (await getDocs(collection(fdb(), 'clips', c.id, 'votes'))).size] as const))
    const top = [...n].sort((a, b) => b[1] - a[1])[0]
    await Promise.all(ok.map(c => updateDoc(doc(fdb(), 'clips', c.id), { status: 'archived', winner: c.id === top[0] && top[1] > 0 })))
  }
  return (
    <div className="card pad form">
      <h3>Ajouter un clip</h3>
      <div className="row2"><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Titre" /><input value={f.url} onChange={e => setF({ ...f, url: e.target.value })} placeholder="Lien Twitch ou YouTube" /></div>
      <button className="btn" onClick={async () => { if (f.title && f.url) { await addDoc(collection(fdb(), 'clips'), { ...f, by: 'L\'équipe', status: 'ok', createdAt: serverTimestamp() }); setF({ title: '', url: '' }) } }}>Mettre en lice</button>
      <button className="btn ghost" onClick={closeWeek}>Clôturer la semaine</button>
      <h3>À valider</h3>
      {all.filter(c => c.status === 'pending').map(c => <div key={c.id} className="arow"><span><b>{c.title}</b><small>{c.by} · <a href={c.url} target="_blank" rel="noopener">{c.url}</a></small></span><button className="mini" onClick={() => updateDoc(doc(fdb(), 'clips', c.id), { status: 'ok' })}>Valider</button><button className="mini" onClick={() => deleteDoc(doc(fdb(), 'clips', c.id))}>Refuser</button></div>)}
      {!all.some(c => c.status === 'pending') ? <Empty>Aucun clip proposé en attente.</Empty> : null}
      <h3>En lice</h3>
      {all.filter(c => c.status === 'ok').map(c => <div key={c.id} className="arow"><span><b>{c.title}</b><small>{c.by}</small></span><button className="mini" onClick={() => deleteDoc(doc(fdb(), 'clips', c.id))}>Retirer</button></div>)}
    </div>
  )
}

export function AdResults() {
  const { items } = useResults()
  const [f, setF] = useState({ event: '', round: '', p1: '', r1: 'T', p2: '', r2: 'Z', s1: 0, s2: 0, vod: '', when: '' })
  const R = (k: 'r1' | 'r2') => <select value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })}>{['T', 'Z', 'P', 'R'].map(x => <option key={x}>{x}</option>)}</select>
  return (
    <div className="card pad form">
      <h3>Ajouter un résultat</h3>
      <div className="row2"><input value={f.event} onChange={e => setF({ ...f, event: e.target.value })} placeholder="Tournoi" /><input value={f.round} onChange={e => setF({ ...f, round: e.target.value })} placeholder="Finale, demi-finale…" /></div>
      <div className="rform"><input value={f.p1} onChange={e => setF({ ...f, p1: e.target.value })} placeholder="Joueur 1" />{R('r1')}<input type="number" value={f.s1} onChange={e => setF({ ...f, s1: +e.target.value })} /><input type="number" value={f.s2} onChange={e => setF({ ...f, s2: +e.target.value })} />{R('r2')}<input value={f.p2} onChange={e => setF({ ...f, p2: e.target.value })} placeholder="Joueur 2" /></div>
      <div className="row2"><input value={f.vod} onChange={e => setF({ ...f, vod: e.target.value })} placeholder="Lien VOD (avec le moment du match : ?t=1h02m)" /><input type="datetime-local" value={f.when} onChange={e => setF({ ...f, when: e.target.value })} /></div>
      <button className="btn" onClick={async () => { if (f.p1 && f.p2) { await addDoc(collection(fdb(), 'results'), { ...f, when: Timestamp.fromDate(f.when ? new Date(f.when) : new Date()) }); setF({ ...f, p1: '', p2: '', s1: 0, s2: 0, vod: '' }) } }}>Ajouter</button>
      <h3>Résultats</h3>
      {items.map(r => <div key={r.id} className="arow"><span><b>{r.p1} {r.s1}–{r.s2} {r.p2}</b><small>{r.event} · {r.round}</small></span><button className="mini" onClick={() => deleteDoc(doc(fdb(), 'results', r.id))}>Supprimer</button></div>)}
    </div>
  )
}

export function AdSupporters() {
  const { items } = useSupporters()
  const [f, setF] = useState({ name: '', kind: 'don', amount: '', msg: '' })
  return (
    <div className="card pad form">
      <h3>Remercier un soutien</h3>
      <p className="note">Ajoute ici les dons Ko-fi, subs offerts et participations à la cagnotte (avec l'accord de la personne) : ils s'affichent sur le mur des soutiens.</p>
      <div className="row2"><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Pseudo" /><select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="don">Don</option><option value="sub">Sub</option><option value="cagnotte">Cagnotte</option><option value="autre">Autre</option></select></div>
      <div className="row2"><input value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} placeholder="5 €, sub offert…" /><input value={f.msg} onChange={e => setF({ ...f, msg: e.target.value })} placeholder="Son message (facultatif)" /></div>
      <button className="btn" onClick={async () => { if (f.name) { await addDoc(collection(fdb(), 'supporters'), { ...f, at: serverTimestamp() }); setF({ name: '', kind: 'don', amount: '', msg: '' }) } }}>Ajouter au mur</button>
      {items.map(s => <div key={s.id} className="arow"><span><b>{s.name} · {s.amount}</b><small>{s.msg}</small></span><button className="mini" onClick={() => deleteDoc(doc(fdb(), 'supporters', s.id))}>Retirer</button></div>)}
    </div>
  )
}

export function AdMembers() {
  const [q, setQ] = useState('')
  const [list, setList] = useState<Points[]>([])
  useEffect(() => onSnapshot(query(collection(fdb(), 'points'), orderBy('total', 'desc'), limit(100)), s => setList(s.docs.map(d => ({ ...(d.data() as Points), uid: d.id })))), [])
  const shown = list.filter(p => !q || (p.name || '').toLowerCase().includes(q.toLowerCase()))
  const tog = (p: Points, b: string) => updateDoc(doc(fdb(), 'points', p.uid), { badges: (p.badges || []).includes(b) ? arrayRemove(b) : arrayUnion(b) })
  const bonus = (p: Points) => { const n = Number(prompt(`Points bonus pour ${p.name} (négatif pour retirer)`, '50')); if (n) updateDoc(doc(fdb(), 'points', p.uid), { total: increment(n), [`months.${new Date().toISOString().slice(0, 7)}`]: increment(n) }) }
  return (
    <div className="card pad form">
      <h3>Membres classés</h3>
      <p className="note">Donne des badges (Soutien, Sub, Modo, OG) ou des points bonus. Les membres apparaissent ici dès leurs premiers points.</p>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Chercher un pseudo" />
      {shown.length ? shown.map(p => (
        <div key={p.uid} className="arow col">
          <span><b>{p.name} · {p.total} pts</b><small>{(p.badges || []).map(b => BADGES[b]?.label).join(', ') || 'Aucun badge donné'}</small></span>
          <div className="abtns">{['soutien', 'sub', 'modo', 'og'].map(b => <button key={b} className={'mini' + ((p.badges || []).includes(b) ? ' on' : '')} onClick={() => tog(p, b)}>{BADGES[b].label}</button>)}<button className="mini" onClick={() => bonus(p)}>± points</button></div>
        </div>
      )) : <Empty>Personne n'a encore de points.</Empty>}
    </div>
  )
}


/* ---------- actus : un post de l'équipe, avec un post X ou Instagram intégré ---------- */
export function AdNews() {
  const [f, setF] = useState({ creator: 'cbtv', title: '', body: '', embed: '', link: '', img: '', push: true })
  const [list, setList] = useState<{ id: string; title: string; body: string; creator: string; type: string }[]>([])
  const [ok, setOk] = useState('')
  useEffect(() => onSnapshot(query(collection(fdb(), 'feed'), orderBy('at', 'desc'), limit(30)), s => setList(s.docs.map(d => ({ id: d.id, ...(d.data() as { title: string; body: string; creator: string; type: string }) })))), [])
  const post = async () => {
    if (!f.title && !f.body && !f.embed) return setOk('Écris un texte ou colle un lien de post.')
    const name = { cbtv: 'La CBTV', tkl: 'TKL', funka: 'FunKa', koka: 'Koka' }[f.creator]
    await addDoc(collection(fdb(), 'feed'), { type: 'news', creator: f.creator, title: f.title || name, body: f.body, embed: f.embed.trim(), link: f.link.trim() || f.embed.trim(), img: f.img.trim(), at: Date.now(), pushed: !f.push })
    setF({ ...f, title: '', body: '', embed: '', link: '', img: '' }); setOk(f.push ? 'Publié ✓ Notification envoyée aux abonnés à la prochaine synchro.' : 'Publié ✓')
  }
  return (
    <div className="card pad form">
      <h3>Publier une actu</h3>
      <p className="note">Elle apparaît dans le fil d'actu de l'app (et en notification pour ceux qui suivent). Pour relayer un post X ou Instagram, colle simplement son lien : il s'affiche intégré.</p>
      <F l="De la part de"><select value={f.creator} onChange={e => setF({ ...f, creator: e.target.value })}><option value="cbtv">CBTV</option><option value="tkl">TKL</option><option value="funka">FunKa</option><option value="koka">Koka</option></select></F>
      <F l="Titre"><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Ce soir 21h : finale RSL !" maxLength={90} /></F>
      <F l="Texte"><textarea rows={3} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} maxLength={500} /></F>
      <F l="Lien d'un post X ou Instagram (facultatif)"><input value={f.embed} onChange={e => setF({ ...f, embed: e.target.value })} placeholder="https://x.com/comeback_tv/status/… ou https://www.instagram.com/p/…" /></F>
      <div className="row2"><F l="Lien (facultatif)"><input value={f.link} onChange={e => setF({ ...f, link: e.target.value })} /></F><F l="Image (lien, facultatif)"><input value={f.img} onChange={e => setF({ ...f, img: e.target.value })} /></F></div>
      <label className="chk"><input type="checkbox" checked={f.push} onChange={e => setF({ ...f, push: e.target.checked })} />Envoyer une notification aux abonnés</label>
      <button className="btn" onClick={post}>Publier</button>{ok ? <p className="note">{ok}</p> : null}
      <h3>Fil d'actu</h3>
      {list.map(n => <div key={n.id} className="arow"><span><b>{n.title}</b><small>{n.type} · {n.creator} · {(n.body || '').slice(0, 80)}</small></span><button className="mini" onClick={() => confirm('Retirer du fil ?') && deleteDoc(doc(fdb(), 'feed', n.id))}>Retirer</button></div>)}
    </div>
  )
}

/* ---------- modération : tout au même endroit ---------- */
export function AdModeration() {
  const site = useSite()
  const [qs, setQs] = useState<{ id: string; text: string; name: string }[]>([])
  const [clips, setClips] = useState<Clip[]>([])
  useEffect(() => onSnapshot(query(collection(fdb(), 'questions'), orderBy('createdAt', 'desc'), limit(30)), s => setQs(s.docs.filter(d => !d.get('done')).map(d => ({ id: d.id, ...(d.data() as { text: string; name: string }) }))), () => {}), [])
  useEffect(() => onSnapshot(query(collection(fdb(), 'clips'), orderBy('createdAt', 'desc'), limit(30)), s => setClips(s.docs.filter(d => d.get('status') === 'pending').map(d => ({ ...(d.data() as Clip), id: d.id }))), () => {}), [])
  const yt = site.links.youtube
  return (
    <div className="card pad form">
      <h3>Chats des lives</h3>
      <p className="note">Les outils de modération de chaque plateforme, à un clic. Twitch Mod View : timeout, ban, mode lent, AutoMod et journal des modos.</p>
      <div className="modg">
        {site.channels.filter(c => c.twitch).map(c => <a key={c.id} className="mini" href={`https://www.twitch.tv/moderator/${c.twitch}`} target="_blank" rel="noopener">Twitch · {c.label}</a>)}
        <a className="mini" href="https://studio.youtube.com/" target="_blank" rel="noopener">YouTube Studio · chat en direct</a>
        {yt ? <a className="mini" href={yt} target="_blank" rel="noopener">Chaîne YouTube</a> : null}
        {site.links.discord ? <a className="mini" href={site.links.discord} target="_blank" rel="noopener">Discord</a> : null}
      </div>
      <h3>Dans l'app : à traiter ({qs.length + clips.length})</h3>
      {clips.map(c => <div key={c.id} className="arow"><span><b>Clip proposé · {c.title}</b><small>{c.by} · <a href={c.url} target="_blank" rel="noopener">voir</a></small></span><button className="mini" onClick={() => updateDoc(doc(fdb(), 'clips', c.id), { status: 'ok' })}>Valider</button><button className="mini" onClick={() => deleteDoc(doc(fdb(), 'clips', c.id))}>Refuser</button></div>)}
      {qs.map(q => <div key={q.id} className="arow"><span><b>Question · {q.text}</b><small>{q.name}</small></span><button className="mini" onClick={() => updateDoc(doc(fdb(), 'questions', q.id), { done: true })}>Lue ✓</button><button className="mini" onClick={() => deleteDoc(doc(fdb(), 'questions', q.id))}>Supprimer</button></div>)}
      {!qs.length && !clips.length ? <Empty>Rien à modérer dans l'app.</Empty> : null}
    </div>
  )
}
