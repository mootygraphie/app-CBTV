import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { addDoc, collection, deleteField, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, Timestamp, where } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { useImg } from '../lib/data'
import { useBoard } from '../lib/game'
import { RAR, RAR_ORDER, DEFAULT_EXTRA, DEFAULT_PANTHEON, DEFAULT_SC2, COPAINS, COP_IDS, type Card, type Extra, type Rarity } from '../lib/fun'
import { CardImg, CardView, useAlbumCards } from './Album'
import { IClose } from '../components/Icons'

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

/* ---------- cartes : chercher, créer, modifier (au même endroit) ---------- */
type Field = 'cards' | 'pantheon' | 'sc2'
const SECTIONS: { k: string; label: string; field: Field; set: string }[] = [
  { k: 'cop', label: 'Les copains', field: 'cards', set: 'Copains' },
  { k: 'h', label: 'Panthéon', field: 'pantheon', set: 'Panthéon' },
  { k: 'sc2', label: 'StarCraft II', field: 'sc2', set: 'StarCraft II' },
  { k: 'cbtv', label: 'Équipe CBTV', field: 'cards', set: 'CBTV' },
  { k: 'x', label: 'Spéciales', field: 'cards', set: 'Spéciales' },
]
const FIXED = ['m-cbtv', 'm-tkl', 'm-funka', 'm-koka']
const RACES: [string, string][] = [['', 'Pas de race'], ['T', 'Terran'], ['Z', 'Zerg'], ['P', 'Protoss'], ['R', 'Aléatoire']]
const secOf = (c: Card) => c.set === 'CBTV' ? 'cbtv' : c.set === 'Copains' ? 'cop' : c.set === 'Panthéon' ? 'h' : c.set === 'StarCraft II' ? 'sc2' : c.kind === 'p' ? 'p' : c.kind === 't' ? 't' : 'x'
const SEC_LABEL: Record<string, string> = { cop: 'Les copains', h: 'Panthéon', sc2: 'StarCraft II', cbtv: 'Équipe CBTV', x: 'Spéciales', p: 'Joueurs', t: 'Équipes' }
type Draft = { id: string; isNew: boolean; name: string; sub: string; tier: Rarity; race: string; sec: string; img?: string | null; fo: [number, number, number] }

function CardsEditor() {
  const { cards, extra, pantheon, sc2, over, focus } = useAlbumCards()
  const lists: Record<Field, Extra[]> = { cards: extra || DEFAULT_EXTRA, pantheon: pantheon || DEFAULT_PANTHEON, sc2: sc2 || DEFAULT_SC2 }
  const fieldOf = (id: string): Field | null => (['cards', 'pantheon', 'sc2'] as Field[]).find(f => lists[f].some(x => x.id === id)) || (COP_IDS.has(id) ? 'cards' : null)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const [max, setMax] = useState(30)
  const [d, setD] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [url, setUrl] = useState('')
  useEffect(() => { if (!d) return; const b = document.body.style, o = b.overflow; b.overflow = 'hidden'; return () => { b.overflow = o } }, [!!d])

  const qq = q.trim().toLowerCase()
  const found = cards.filter(x => (cat === 'all' || secOf(x) === cat) && (!qq || x.name.toLowerCase().includes(qq) || (x.team || '').toLowerCase().includes(qq) || (x.sub || '').toLowerCase().includes(qq)))
    .sort((a, b) => (a.no || 0) - (b.no || 0))
  const orig = d ? cards.find(x => x.id === d.id) : undefined
  const field = d ? fieldOf(d.id) : null
  const editable = !!d && (d.isNew || (!!field && !FIXED.includes(d.id)))

  const open = (c: Card) => {
    const f = (focus[c.id] || '50,50,1').split(',').map(Number)
    setD({ id: c.id, isNew: false, name: c.name, sub: c.sub || '', tier: c.tier, race: c.race || '', sec: secOf(c), fo: [f[0], f[1], f[2] || 1] }); setUrl(''); setMsg('')
  }
  const create = () => { setD({ id: '', isNew: true, name: q.trim(), sub: '', tier: 'epic', race: '', sec: 'cop', fo: [50, 50, 1] }); setUrl(''); setMsg('') }
  const upload = async (f?: File) => {
    if (!f || !d) return
    try { const data = await shrinkSq(f); const r = await addDoc(collection(db!, 'media'), { data, at: serverTimestamp(), kind: 'card' }); setD({ ...d, img: 'media:' + r.id }) }
    catch { setMsg('Image illisible, essaie un JPG ou un PNG.') }
  }

  const save = async () => {
    if (!d || busy) return
    const name = d.name.trim(); if (!name) return setMsg('Il faut un nom.')
    const sec = SECTIONS.find(x => x.k === d.sec)
    const upd: Record<string, unknown> = { updatedAt: Date.now() }
    let id = d.id
    if (editable && sec) {
      if (d.isNew) {
        id = (sec.field === 'pantheon' ? 'h-' : sec.field === 'sc2' ? 'sc-' : 'm-') + slug(name).replace(/^m-/, '')
        if (cards.some(x => x.id === id)) return setMsg('Une carte porte déjà ce nom.')
      }
      const base = (field && lists[field].find(x => x.id === id)) || (COPAINS.find(x => x.id === id) as Extra | undefined) || ({} as Extra)
      const item: Extra = { ...base, id, name, tier: d.tier, set: sec.set }
      if (d.sub.trim()) item.sub = d.sub.trim(); else delete item.sub
      if (d.race) item.race = d.race; else delete item.race
      delete item.off
      if (field && field !== sec.field) upd[field] = lists[field].filter(x => x.id !== id)
      const tgt = lists[sec.field]
      upd[sec.field] = tgt.some(x => x.id === id) ? tgt.map(x => (x.id === id ? item : x)) : [...tgt, item]
    }
    if (d.img !== undefined) upd.media = { [id]: d.img === null ? deleteField() : d.img }
    const fo = d.fo.join(',')
    if (fo !== (focus[id] || '50,50,1')) upd.focus = { [id]: fo === '50,50,1' ? deleteField() : fo }
    setBusy(true)
    try { await setDoc(doc(db!, 'config', 'album'), upd, { merge: true }); setMsg(`${name} enregistrée ✓${d.isNew ? ' Elle peut sortir des boosters dans les 10 minutes.' : ''}`); setD(null) }
    catch { setMsg('Enregistrement impossible, réessaie.') }
    setBusy(false)
  }
  const remove = async () => {
    if (!d || !field || !confirm(`Retirer « ${d.name} » des boosters ? Ceux qui l'ont la gardent.`)) return
    // un copain de base reste marqué « retiré » (sinon il reviendrait du fichier)
    const cop = COPAINS.find(x => x.id === d.id) as Extra | undefined
    const nl = cop ? [...lists[field].filter(x => x.id !== d.id), { ...cop, off: true }] : lists[field].filter(x => x.id !== d.id)
    await setDoc(doc(db!, 'config', 'album'), { [field]: nl, updatedAt: Date.now() }, { merge: true })
    setMsg(`${d.name} retirée ✓`); setD(null)
  }

  const secK = d?.sec || 'x', secDef = SECTIONS.find(x => x.k === secK)
  const pimg = d?.img === undefined ? orig?.img : d.img === null ? (orig?.id && orig.id in over ? undefined : orig?.img) : d.img || undefined
  const preview: Card | null = d ? { ...(orig || { kind: 'm' as const }), id: d.id || 'new', name: d.name || 'Nouvelle carte', sub: d.sub || secDef?.label, tier: d.tier, race: d.race || undefined, set: secDef?.set || orig?.set, img: pimg, focus: d.fo.join(','), no: orig?.no } as Card : null

  return (
    <div className="card pad form ced">
      <h3>Cartes</h3>
      <div className="cedtop">
        <input value={q} onChange={e => { setQ(e.target.value); setMax(30) }} placeholder="Chercher une carte…" aria-label="Chercher une carte" />
        <button className="btn" onClick={create}>+ Nouvelle</button>
      </div>
      <div className="chips cedcats">{[['all', 'Toutes'], ...Object.entries(SEC_LABEL)].map(([k, l]) => <button key={k} className={cat === k ? 'on' : ''} onClick={() => { setCat(k); setMax(30) }}>{l}</button>)}</div>
      {msg ? <p className="note">{msg}</p> : null}
      <div className="cedlist">
        {found.slice(0, max).map(x => (
          <button key={x.id} className="cedrow" onClick={() => open(x)}>
            <span className="axthumb cedth">{x.img ? <CardImg c={x} /> : x.name.slice(0, 2).toUpperCase()}</span>
            <span><b>{x.name}</b><small>{SEC_LABEL[secOf(x)]} · <i style={{ color: RAR[x.tier].color }}>{RAR[x.tier].label}</i>{x.no ? ` · n° ${String(x.no).padStart(3, '0')}` : ''}</small></span>
            <em aria-hidden="true">›</em>
          </button>
        ))}
        {!found.length ? <p className="note">Aucune carte. <button className="mini" onClick={create}>Créer « {q.trim() || 'une carte'} »</button></p> : null}
        {found.length > max ? <button className="mini" onClick={() => setMax(max + 30)}>Voir plus ({found.length - max})</button> : null}
      </div>

      {d && preview ? createPortal(
        <div className="modal cedm" role="dialog" aria-modal="true" aria-label={d.isNew ? 'Nouvelle carte' : d.name} onClick={() => setD(null)}>
          <div className="cedin" onClick={e => e.stopPropagation()}>
            <div className="cedh"><b>{d.isNew ? 'Nouvelle carte' : 'Modifier la carte'}</b><button className="mini ic" onClick={() => setD(null)} aria-label="Fermer"><IClose /></button></div>
            <div className="cedprev"><CardView c={preview} n={1} /></div>
            {editable ? (
              <div className="cedf">
                <label>Nom<input value={d.name} onChange={e => setD({ ...d, name: e.target.value })} placeholder="Loulou" /></label>
                <label>Sous-titre<input value={d.sub} onChange={e => setD({ ...d, sub: e.target.value })} placeholder="Le lapin de Koka" /></label>
                <label>Section<select value={d.sec} onChange={e => setD({ ...d, sec: e.target.value })}>{SECTIONS.map(x => <option key={x.k} value={x.k}>{x.label}</option>)}</select></label>
                <label>Rareté<select value={d.tier} onChange={e => setD({ ...d, tier: e.target.value as Rarity })}>{RAR_ORDER.map(r => <option key={r} value={r}>{RAR[r].label}</option>)}</select></label>
                <label>Race<select value={d.race} onChange={e => setD({ ...d, race: e.target.value })}>{RACES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              </div>
            ) : <p className="note">{FIXED.includes(d.id) ? 'Carte de l\'équipe CBTV : fixe.' : orig?.kind === 'p' || orig?.kind === 't' ? 'Carte automatique, tirée du classement Aligulac chaque semaine.' : 'Carte de base de l\'app.'} Tu peux changer son image et son cadrage.</p>}
            <div className="cedimg">
              <b>Image</b>
              <div className="row">
                <label className="btn ghost">Envoyer une photo<input type="file" accept="image/*" hidden onChange={e => upload(e.target.files?.[0])} /></label>
                <button className="mini" onClick={() => setD({ ...d, img: '' })}>Aucune image</button>
                {!d.isNew && (d.id in over || d.img) ? <button className="mini" onClick={() => setD({ ...d, img: null })}>Image automatique</button> : null}
              </div>
              <div className="row2"><input value={url} onChange={e => setUrl(e.target.value)} placeholder="Ou l'adresse d'une image (https://…)" /><button className="mini" onClick={() => url.trim() && setD({ ...d, img: url.trim() })}>Utiliser</button></div>
              {preview.img ? <div className="axfocus">
                <b>Cadrage</b>
                <label>Gauche ↔ droite<input type="range" min={0} max={100} value={d.fo[0]} onChange={e => setD({ ...d, fo: [+e.target.value, d.fo[1], d.fo[2]] })} /></label>
                <label>Haut ↕ bas<input type="range" min={0} max={100} value={d.fo[1]} onChange={e => setD({ ...d, fo: [d.fo[0], +e.target.value, d.fo[2]] })} /></label>
                <label>Zoom<input type="range" min={1} max={3} step={0.05} value={d.fo[2]} onChange={e => setD({ ...d, fo: [d.fo[0], d.fo[1], +e.target.value] })} /></label>
                <button className="mini" onClick={() => setD({ ...d, fo: [50, 50, 1] })}>Cadrage par défaut</button>
              </div> : null}
            </div>
            {msg ? <p className="note">{msg}</p> : null}
            <div className="cedact">
              {editable && !d.isNew ? <button className="mini" onClick={remove}>Retirer la carte</button> : <span />}
              <button className="btn" onClick={save} disabled={busy}>{d.isNew ? 'Créer la carte' : 'Enregistrer'}</button>
            </div>
          </div>
        </div>
      , document.body) : null}
    </div>
  )
}

export function AdAlbum() {
  return <><CardsEditor /><Reset /><Gifts /></>
}
