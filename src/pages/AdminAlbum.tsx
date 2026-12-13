import { useEffect, useState } from 'react'
import { addDoc, collection, deleteField, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, Timestamp, where } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { useImg } from '../lib/data'
import { useBoard } from '../lib/game'
import { RAR, RAR_ORDER, DEFAULT_EXTRA, DEFAULT_PANTHEON, DEFAULT_SC2, type Extra, type Rarity } from '../lib/fun'
import { CardView, useAlbumCards } from './Album'

// Image carrée (600 px) envoyée dans « media », comme les images de l'agenda
async function shrinkSq(file: File): Promise<string> {
  const bmp = await createImageBitmap(file)
  const s = Math.min(bmp.width, bmp.height), k = Math.min(1, 600 / s)
  const c = document.createElement('canvas'); c.width = c.height = Math.round(s * k)
  c.getContext('2d')!.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, c.width, c.height)
  for (const q of [0.85, 0.7, 0.5]) { const d = c.toDataURL('image/jpeg', q); if (d.length < 500e3) return d }
  throw new Error('trop lourde')
}
const slug = (s: string) => 'm-' + s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20)

function Thumb({ img, name }: { img?: string; name: string }) {
  const src = useImg(img)
  return <span className="axthumb" style={src ? { backgroundImage: `url(${src})` } : undefined}>{src ? null : name.slice(0, 2).toUpperCase()}</span>
}

/* ---------- cartes spéciales ---------- */
function Specials({ kind = 'cards' }: { kind?: 'cards' | 'pantheon' | 'sc2' }) {
  const { extra: ex, pantheon, sc2 } = useAlbumCards()
  const pan = kind !== 'cards', field = kind
  const extra = kind === 'pantheon' ? pantheon : kind === 'sc2' ? sc2 : ex, def = kind === 'pantheon' ? DEFAULT_PANTHEON : kind === 'sc2' ? DEFAULT_SC2 : DEFAULT_EXTRA
  const [list, setList] = useState<Extra[] | null>(null)
  const [nn, setNn] = useState({ name: '', set: '', sub: '', tier: 'myth' as Rarity })
  const [msg, setMsg] = useState('')
  useEffect(() => { if (!list) setList(extra || def) }, [extra])
  const l = list || []
  const upd = (i: number, p: Partial<Extra>) => setList(l.map((x, k) => (k === i ? { ...x, ...p } : x)))
  const upload = async (i: number, f?: File) => {
    if (!f) return
    try { const data = await shrinkSq(f); const r = await addDoc(collection(db!, 'media'), { data, at: serverTimestamp(), kind: 'card' }); upd(i, { img: 'media:' + r.id }) }
    catch { setMsg('Image illisible, essaie un JPG ou un PNG.') }
  }
  const add = () => {
    if (!nn.name.trim()) return
    const id = (kind === 'pantheon' ? 'h-' : kind === 'sc2' ? 'sc-' : 'm-') + slug(nn.name).replace(/^m-/, '')
    if (l.some(x => x.id === id) || ['m-cbtv', 'm-tkl', 'm-funka', 'm-koka'].includes(id)) return setMsg('Une carte porte déjà ce nom.')
    setList([...l, { id, name: nn.name.trim(), set: kind === 'pantheon' ? 'Panthéon' : kind === 'sc2' ? 'StarCraft II' : nn.set.trim() || 'Spéciales', sub: nn.sub.trim() || (kind === 'pantheon' ? 'Légende' : nn.set.trim()), tier: nn.tier }]); setNn({ ...nn, name: '', sub: '' }); setMsg('')
  }
  const save = async () => { await setDoc(doc(db!, 'config', 'album'), { [field]: l, updatedAt: Date.now() }, { merge: true }); setMsg('Enregistré ✓ Les nouvelles cartes peuvent sortir des paquets dans les 10 minutes.') }
  return (
    <div className="card pad form">
      <h3>{kind === 'pantheon' ? 'Panthéon' : kind === 'sc2' ? 'StarCraft II (races et personnages)' : 'Cartes spéciales'}</h3>
      {kind === 'pantheon' ? <p className="note">Les légendes de StarCraft II : légendaires, et mythiques pour les plus titrés. La synchro cherche leur photo (Wikimedia Commons, avatar Twitch connu) ; tu peux en mettre une à la main.</p> : kind === 'sc2' ? <p className="note">Les 3 races et les personnages clés du jeu. Les images officielles de Blizzard ne sont pas libres : la synchro ne trouve que ce qui est sur Wikimedia Commons, sinon la carte affiche l'emblème de la race. Tu peux mettre une image à la main.</p> : <p className="note">Les 4 cartes de la CBTV (CBTV, TKL, FunKa, Koka) sont fixes. Ajoute ici les copains, Loulou, l'album de rap… avec une image carrée. Retirer une carte la retire des paquets, mais ceux qui l'ont la gardent.</p>}
      <div className="axlist">{l.map((x, i) => (
        <div key={x.id} className="axrow">
          <Thumb img={x.img} name={x.name} />
          <input value={x.name} onChange={e => upd(i, { name: e.target.value })} aria-label="Nom" />
          <input value={x.sub || ''} onChange={e => upd(i, { sub: e.target.value })} placeholder="Sous-titre (Copains…)" aria-label="Sous-titre" />
          <select value={x.tier} onChange={e => upd(i, { tier: e.target.value as Rarity })} aria-label="Rareté">{RAR_ORDER.map(r => <option key={r} value={r}>{RAR[r].label}</option>)}</select>
          <label className="mini">Image<input type="file" accept="image/*" hidden onChange={e => upload(i, e.target.files?.[0])} /></label>
          <button className="mini" onClick={() => setList(l.filter((_, k) => k !== i))}>Retirer</button>
        </div>
      ))}</div>
      <div className="axrow axnew">
        <input value={nn.name} onChange={e => setNn({ ...nn, name: e.target.value })} placeholder={kind === 'pantheon' ? 'Nouvelle légende : Polt' : kind === 'sc2' ? 'Nouveau personnage : Selendis' : 'Nouvelle carte : Loulou'} aria-label="Nom de la nouvelle carte" />
        <input value={nn.sub} onChange={e => setNn({ ...nn, sub: e.target.value })} placeholder="Sous-titre : le lapin de Koka" aria-label="Sous-titre" />
        <select value={nn.tier} onChange={e => setNn({ ...nn, tier: e.target.value as Rarity })} aria-label="Rareté">{RAR_ORDER.map(r => <option key={r} value={r}>{RAR[r].label}</option>)}</select>
        <button className="mini" onClick={add}>Ajouter</button>
      </div>
      <div className="row"><button className="btn" onClick={save}>Enregistrer les cartes</button></div>
      {msg ? <p className="note">{msg}</p> : null}
    </div>
  )
}

/* ---------- offrir des cartes ---------- */
type Gift = { id: string; cards: string[]; target: string; ch?: string; names?: string[]; hours?: number; msg?: string; status: string; n?: number; missing?: string[]; reason?: string; at?: { toMillis?: () => number } }
const TARGETS: [string, string][] = [['names', 'Un membre ou une liste'], ['now', 'Devant le live en ce moment'], ['today', 'Venus sur l\'app aujourd\'hui'], ['all', 'Tout le monde']]
// remise à zéro d'un album (le sien ou celui d'un membre) : la synchro vide l'album et redonne les 10 boosters de bienvenue
function Reset() {
  const { user } = useAuth()
  const [name, setName] = useState('')
  const [msg, setMsg] = useState('')
  const go = async (uid: string, who: string) => {
    if (!confirm(`Remettre à zéro l'album de ${who} ? Toutes ses cartes seront retirées, et il recevra 10 boosters de bienvenue.`)) return
    await addDoc(collection(db!, 'albumResets'), { uid, who, by: user?.uid || '', status: 'pending', at: serverTimestamp() })
    setMsg(`C'est parti : l'album de ${who} sera remis à zéro dans la minute.`)
  }
  const byName = async () => {
    const n = name.trim(); if (!n) return
    const r = await getDocs(query(collection(db!, 'album'), where('name', '==', n), limit(2)))
    if (r.size !== 1) return setMsg(r.size ? 'Plusieurs membres portent ce nom.' : 'Aucun album à ce nom (le nom doit être exact).')
    go(r.docs[0].id, n)
  }
  return (
    <div className="card pad form">
      <h3>Remettre un album à zéro</h3>
      <p className="note">Retire toutes les cartes et annule les échanges en cours. Le membre reçoit ensuite 10 boosters de bienvenue.</p>
      <div className="row"><button className="btn ghost" onClick={() => user && go(user.uid, 'ton compte')}>Remettre mon album à zéro</button></div>
      <div className="row"><button className="btn ghost" onClick={async () => {
        if (!confirm('Vider TOUS les albums ? Toutes les cartes de tous les membres seront retirées et les échanges en cours annulés. Chaque compte recevra 10 boosters.')) return
        if (prompt('Pour confirmer, tape TOUT') !== 'TOUT') return
        await addDoc(collection(db!, 'albumResets'), { all: true, by: user?.uid || '', status: 'pending', at: serverTimestamp() })
        setMsg('C\'est parti : tous les albums seront remis à zéro dans la minute.')
      }}>Remettre tous les albums à zéro</button></div>
      <div className="row2"><input value={name} onChange={e => setName(e.target.value)} placeholder="Nom exact du membre" aria-label="Nom du membre" /><button className="mini" onClick={byName}>Remettre à zéro</button></div>
      {msg ? <p className="note">{msg}</p> : null}
    </div>
  )
}

function Gifts() {
  const { user } = useAuth()
  const { cards, byId } = useAlbumCards()
  const board = useBoard()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string[]>([])
  const [target, setTarget] = useState('names')
  const [names, setNames] = useState('')
  const [hours, setHours] = useState(6)
  const [ch, setCh] = useState('')
  const [present, setPresent] = useState<{ uid: string; ch: string }[]>([])
  useEffect(() => {
    if (!db || target !== 'now') return
    const f = () => onSnapshot(query(collection(db!, 'presence'), where('at', '>', Timestamp.fromMillis(Date.now() - 5 * 60e3))), s => setPresent(s.docs.map(d => ({ uid: d.id, ch: d.get('ch') }))), () => {})
    let un = f(); const t = setInterval(() => { un(); un = f() }, 60e3)
    return () => { un(); clearInterval(t) }
  }, [target])
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState('')
  const [hist, setHist] = useState<Gift[]>([])
  useEffect(() => db ? onSnapshot(query(collection(db, 'albumGifts'), orderBy('at', 'desc'), limit(10)), s => setHist(s.docs.map(d => ({ ...(d.data() as Gift), id: d.id }))), () => {}) : undefined, [])
  const found = q.trim() ? cards.filter(x => x.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 12) : cards.filter(x => x.kind === 'm').slice(0, 12)
  const list = names.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean)
  const known = [...new Set([...(board?.all || []), ...(board?.month || [])].map(p => p.name))]
  const send = async () => {
    if (!sel.length) return setOk('Choisis au moins une carte.')
    if (target === 'names' && !list.length) return setOk('Écris au moins un pseudo.')
    if (target === 'all' && !confirm(`Offrir ${sel.length} carte${sel.length > 1 ? 's' : ''} à tous les membres ?`)) return
    await addDoc(collection(db!, 'albumGifts'), { cards: sel, target, ...(target === 'names' ? { names: list.slice(0, 500) } : {}), ...(target === 'live' ? { hours } : {}), ...(target === 'now' && ch ? { ch } : {}), ...(msg.trim() ? { msg: msg.trim().slice(0, 140) } : {}), by: user?.uid || '', status: 'pending', at: serverTimestamp() })
    setOk('Envoyé ✓ Les cartes arrivent dans les albums d\'ici une minute.'); setSel([]); setMsg('')
  }
  const who = (g: Gift) => g.target === 'all' ? 'tout le monde' : g.target === 'now' ? `devant le live${g.ch ? ' ' + g.ch : ''}` : g.target === 'live' ? `ont réagi (${g.hours || 6} h)` : g.target === 'today' ? 'venus aujourd\'hui' : (g.names || []).slice(0, 4).join(', ') + ((g.names || []).length > 4 ? '…' : '')
  return (
    <div className="card pad form">
      <h3>Offrir des cartes</h3>
      <div className="fld"><span>1. Les cartes ({sel.length}/10)</span>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Chercher une carte : Clem, Team Liquid, Yogo…" />
        <div className="agrid tpick axpick">{found.map(x => <div key={x.id} className={sel.includes(x.id) ? 'sel' : ''}><CardView c={x} n={1} onClick={() => setSel(sel.includes(x.id) ? sel.filter(i => i !== x.id) : sel.length < 10 ? [...sel, x.id] : sel)} /></div>)}</div>
        {sel.length ? <div className="chips">{sel.map(id => <button key={id} className="on" onClick={() => setSel(sel.filter(i => i !== id))}>{byId.get(id)?.name || id} ✕</button>)}</div> : null}
      </div>
      <div className="fld"><span>2. À qui</span><div className="chips">{TARGETS.map(([k, l]) => <button key={k} className={target === k ? 'on' : ''} onClick={() => setTarget(k)}>{l}</button>)}</div></div>
      {target === 'names' ? <label className="fld"><span>Pseudos (un par ligne ou séparés par des virgules)</span><textarea rows={4} value={names} onChange={e => setNames(e.target.value)} placeholder={known.slice(0, 3).join('\n') || 'Lucie_Toss\nOverlord92'} />
        {known.length ? <small className="note">Membres du classement : {known.slice(0, 12).map(n => <button key={n} className="linkb" onClick={() => setNames(names ? names + '\n' + n : n)}>{n}</button>)}</small> : null}</label> : null}
      {target === 'now' ? <div className="fld"><span>Chaîne ({present.filter(p => !ch || p.ch === ch).length} membre{present.filter(p => !ch || p.ch === ch).length > 1 ? 's' : ''} connecté{present.filter(p => !ch || p.ch === ch).length > 1 ? 's' : ''} devant le live, ces 5 dernières minutes)</span><div className="chips">{[['', 'Toutes'], ['cbtv', 'CBTV'], ['tkl', 'TKL'], ['funka', 'FunKa'], ['koka', 'Koka']].map(([k, l]) => <button key={k} className={ch === k ? 'on' : ''} onClick={() => setCh(k)}>{l}</button>)}</div><small className="note">Parfait pendant un marathon : seuls les membres connectés qui ont la page Live ouverte comptent.</small></div> : null}
      {target === 'live' ? <label className="fld"><span>Ont réagi au hype-mètre dans les dernières… (heures)</span><input type="number" min={1} max={48} value={hours} onChange={e => setHours(+e.target.value || 6)} /></label> : null}
      <label className="fld"><span>3. Un mot (facultatif, affiché avec la carte)</span><input value={msg} onChange={e => setMsg(e.target.value)} maxLength={140} placeholder="Merci d'avoir suivi la finale !" /></label>
      <div className="row"><button className="btn" onClick={send}>Offrir</button></div>
      {ok ? <p className="note">{ok}</p> : null}
      {hist.length ? <><h4 className="cap">Derniers envois</h4>{hist.map(g => (
        <div key={g.id} className="arow"><span><b>{g.cards.map(id => byId.get(id)?.name || id).join(', ')}</b><small> → {who(g)}{g.missing?.length ? ` · introuvables : ${g.missing.join(', ')}` : ''}</small></span><em>{g.status === 'done' ? `${g.n} membre${(g.n || 0) > 1 ? 's' : ''} ✓` : g.status === 'pending' ? 'En cours…' : g.reason || g.status}</em></div>
      ))}</> : null}
    </div>
  )
}

/* ---------- photos et logos : corriger une image trouvée automatiquement ---------- */
function Pictures() {
  const { cards, over, focus } = useAlbumCards()
  const [fo, setFo] = useState<[number, number, number] | null>(null)
  const [q, setQ] = useState('')
  const [url, setUrl] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const found = q.trim() ? cards.filter(x => x.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : []
  const c = cards.find(x => x.id === sel)
  const set = async (v: string | null) => {
    if (!c) return
    await setDoc(doc(db!, 'config', 'album'), { media: { [c.id]: v === null ? deleteField() : v } }, { merge: true })
    setMsg(v === null ? 'Image automatique remise ✓' : v ? 'Image changée ✓' : 'Image retirée ✓'); setUrl('')
  }
  const upload = async (f?: File) => {
    if (!f) return
    try { const data = await shrinkSq(f); const r = await addDoc(collection(db!, 'media'), { data, at: serverTimestamp(), kind: 'card' }); await set('media:' + r.id) }
    catch { setMsg('Image illisible, essaie un JPG ou un PNG.') }
  }
  return (
    <div className="card pad form">
      <h3>Photos et logos</h3>
      <p className="note">Trouvés chaque semaine par la synchro : photos libres de Wikimedia Commons (Wikidata et articles Wikipédia), logos d'équipes, et avatars Twitch des chaînes vérifiées. Une image fausse ou mal cadrée ? Recadre-la, remplace-la (adresse ou fichier) ou retire-la ici. Marche pour toutes les cartes.</p>
      <input value={q} onChange={e => { setQ(e.target.value); setSel(null) }} placeholder="Chercher une carte : joueur, équipe, Panthéon, StarCraft II, copain…" />
      {found.length && !sel ? <div className="agrid tpick axpick">{found.map(x => <div key={x.id}><CardView c={x} n={1} onClick={() => { setSel(x.id); const f = (focus[x.id] || '50,50,1').split(',').map(Number); setFo([f[0], f[1], f[2] || 1]) }} /></div>)}</div> : null}
      {c ? (
        <div className="axrow">
          <div style={{ width: 120 }}><CardView c={fo ? { ...c, focus: fo.join(',') } : c} n={1} /></div>
          <div style={{ display: 'grid', gap: 8, flex: 1, minWidth: 200 }}>
            <small className="note">{c.id in over ? (over[c.id] ? 'Image choisie par l\'équipe' : 'Image retirée par l\'équipe') : c.by ? `Automatique : ${c.by}` : 'Pas d\'image trouvée'}</small>
            <div className="row2"><input value={url} onChange={e => setUrl(e.target.value)} placeholder="Adresse d'une image (https://…)" /><button className="mini" onClick={() => url.trim() && set(url.trim())}>Utiliser</button></div>
            <div className="row">
              <label className="mini">Envoyer une image<input type="file" accept="image/*" hidden onChange={e => upload(e.target.files?.[0])} /></label>
              <button className="mini" onClick={() => set('')}>Aucune image</button>
              {c.id in over ? <button className="mini" onClick={() => set(null)}>Revenir à l'automatique</button> : null}
            </div>
            {fo && c.img ? <div className="axfocus">
              <b>Cadrage</b> <small className="note">(la tête est coupée ? déplace et zoome, l'aperçu suit)</small>
              <label>Gauche ↔ droite<input type="range" min={0} max={100} value={fo[0]} onChange={e => setFo([+e.target.value, fo[1], fo[2]])} /></label>
              <label>Haut ↕ bas<input type="range" min={0} max={100} value={fo[1]} onChange={e => setFo([fo[0], +e.target.value, fo[2]])} /></label>
              <label>Zoom<input type="range" min={1} max={3} step={0.05} value={fo[2]} onChange={e => setFo([fo[0], fo[1], +e.target.value])} /></label>
              <div className="row"><button className="mini" onClick={async () => { await setDoc(doc(db!, 'config', 'album'), { focus: { [c.id]: fo.join(',') } }, { merge: true }); setMsg('Cadrage enregistré ✓') }}>Enregistrer le cadrage</button>
                {focus[c.id] ? <button className="mini" onClick={async () => { await setDoc(doc(db!, 'config', 'album'), { focus: { [c.id]: deleteField() } }, { merge: true }); setFo([50, 50, 1]); setMsg('Cadrage par défaut ✓') }}>Cadrage par défaut</button> : null}</div>
            </div> : null}
          </div>
        </div>
      ) : null}
      {msg ? <p className="note">{msg}</p> : null}
    </div>
  )
}

export function AdAlbum() {
  return <><Gifts /><Pictures /><Specials kind="pantheon" /><Specials kind="sc2" /><Specials /><Reset /></>
}
