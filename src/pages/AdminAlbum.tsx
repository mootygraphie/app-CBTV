import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { addDoc, arrayUnion, collection, deleteField, doc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, Timestamp, where } from 'firebase/firestore'
import { onSnapshot } from '../lib/boot'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { useImg } from '../lib/data'
import { useBoard } from '../lib/game'
import { RAR, RAR_ORDER, DEFAULT_EXTRA, DEFAULT_PANTHEON, DEFAULT_SC2, COPAINS, COP_IDS, catSys, type Card, type Extra, type Rarity } from '../lib/fun'
import { CardImg, CardView, demoCfg, useAlbumCards } from './Album'
import { IClose, IEdit } from '../components/Icons'

// Image de carte envoyée dans « media » : format d'origine gardé (pas de recadrage), au plus 750 × 1000 px
// (les visuels des cartes sont en 3:4, ex. 1086 × 1448)
async function shrinkCard(file: File): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, 750 / bmp.width, 1000 / bmp.height)
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  for (const q of [0.88, 0.75, 0.6, 0.45]) { const d = c.toDataURL('image/jpeg', q); if (d.length < 700e3) return d }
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
  { k: 'ev', label: 'Events (QR code sur place)', field: 'cards', set: 'Events' },
  { k: 'cbtv', label: 'Équipe CBTV', field: 'cards', set: 'CBTV' },
  { k: 'x', label: 'Spéciales', field: 'cards', set: 'Spéciales' },
]
const FIXED = ['m-cbtv', 'm-tkl', 'm-funka', 'm-koka']
const RACES: [string, string][] = [['', 'Pas de race'], ['T', 'Terran'], ['Z', 'Zerg'], ['P', 'Protoss'], ['R', 'Aléatoire']]
const secOf = (c: Card) => c.set === 'CBTV' ? 'cbtv' : c.set === 'Copains' ? 'cop' : c.set === 'Panthéon' ? 'h' : c.set === 'StarCraft II' ? 'sc2' : c.set === 'Events' ? 'ev' : c.kind === 'p' ? 'p' : c.kind === 't' ? 't' : 'x'
const SEC_LABEL: Record<string, string> = { cop: 'Les copains', h: 'Panthéon', sc2: 'StarCraft II', ev: 'Events', cbtv: 'Équipe CBTV', x: 'Spéciales', p: 'Joueurs', t: 'Équipes' }
type Draft = { id: string; isNew: boolean; name: string; sub: string; tier: Rarity; race: string; sec: string; img?: string | null; fo: [number, number, number]; date: string; place: string; cat?: string; tov?: string }

const fmtDay = (d: string) => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
// code secret d'un event : 8 caractères faciles à recopier (sans O/0, I/1)
const genCode = () => { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(8)); return [...r].map(x => a[x % a.length]).join('') }
type EvCode = { id: string; card: string; date?: string; place?: string; uses?: number; off?: boolean; at?: number }
// un seul code actif par carte : on le crée s'il manque, sinon on met à jour sa date et son lieu
async function syncEventCode(card: string, date: string, place: string, by: string) {
  const r = await getDocs(query(collection(db!, 'eventCodes'), where('card', '==', card)))
  const act = r.docs.find(x => !x.get('off'))
  if (act) await setDoc(act.ref, { date: date || null, place }, { merge: true })
  else await setDoc(doc(db!, 'eventCodes', genCode()), { card, date: date || null, place, uses: 0, at: Date.now(), by })
}
const scanUrl = (code: string) => `${location.origin}/scan/${code}`

function EventQr({ card, name, date, place }: { card: string; name: string; date: string; place: string }) {
  const { user } = useAuth()
  const [codes, setCodes] = useState<EvCode[]>([])
  const [png, setPng] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => onSnapshot(query(collection(db!, 'eventCodes'), where('card', '==', card)), q => setCodes(q.docs.map(x => ({ id: x.id, ...(x.data() as Omit<EvCode, 'id'>) })).sort((a, b) => (b.at || 0) - (a.at || 0))), () => {}), [card])
  const act = codes.find(x => !x.off)
  useEffect(() => {
    if (!act) { setPng(''); return }
    import('qrcode').then(Q => Q.toDataURL(scanUrl(act.id), { width: 900, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#06070f', light: '#ffffff' } })).then(setPng).catch(() => setPng(''))
  }, [act?.id])
  const file = `qr-${name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-')}.png`
  const share = async () => {
    if (!act || !png) return
    const blob = await (await fetch(png)).blob(), f = new File([blob], file, { type: 'image/png' })
    const text = `Scanne ce QR code sur place pour débloquer la carte « ${name} » dans l'album CBTV !`
    try {
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: name, text })
      else if (navigator.share) await navigator.share({ title: name, text, url: scanUrl(act.id) })
      else { await navigator.clipboard.writeText(scanUrl(act.id)); setMsg('Lien copié ✓') }
    } catch { /* partage annulé */ }
  }
  const renew = async () => {
    if (!act || !confirm('Créer un nouveau QR code ? L\'ancien ne marchera plus (utile s\'il a fuité en ligne).')) return
    await setDoc(doc(db!, 'eventCodes', act.id), { off: true }, { merge: true })
    await setDoc(doc(db!, 'eventCodes', genCode()), { card, date: date || null, place, uses: 0, at: Date.now(), by: user?.uid || '' })
  }
  return (
    <div className="evqr">
      <b>QR code de l'event</b>
      {act ? <>
        <div className="evqrimg">{png ? <img src={png} alt={`QR code de la carte ${name}`} /> : <i className="spin" />}</div>
        <div className="evqrcode"><span>Code</span><b>{act.id}</b><small>{act.uses || 0} carte{(act.uses || 0) > 1 ? 's' : ''} débloquée{(act.uses || 0) > 1 ? 's' : ''}</small></div>
        <p className="note">{date ? `Valable le ${fmtDay(date)}, de minuit à 6 h le lendemain.` : 'Sans date : valable tout le temps.'}{place ? ` Lieu : ${place}.` : ''} Affiche-le sur place (écran, flyer, stand) : les membres le scannent avec l'appareil photo du téléphone ou depuis l'album.</p>
        <div className="row">
          <button className="btn" onClick={share}>Partager</button>
          {png ? <a className="mini" href={png} download={file}>Télécharger</a> : null}
          <button className="mini" onClick={async () => { await navigator.clipboard?.writeText(scanUrl(act.id)); setMsg('Lien copié ✓') }}>Copier le lien</button>
          <button className="mini" onClick={renew}>Nouveau code</button>
        </div>
      </> : <div className="row"><button className="btn" onClick={() => syncEventCode(card, date, place, user?.uid || '')}>Créer le QR code</button></div>}
      {msg ? <p className="note">{msg}</p> : null}
    </div>
  )
}

// catégories de l'album : ordre (glisser-déposer ou flèches), renommer, créer, supprimer (ses cartes vont dans une autre catégorie)
// une catégorie vide reste visible ici mais n'apparaît pas dans l'album des membres
type Cats = ReturnType<typeof catSys>
async function saveCfg(upd: Record<string, unknown>, nk?: string) {
  if (!db) { // démo : on applique en mémoire
    const v = demoCfg.v as Record<string, unknown>
    for (const [k, x] of Object.entries(upd)) {
      if (k === 'catNew') { v.catNew = [...((v.catNew as string[]) || []), nk!]; continue }
      if (x && typeof x === 'object' && !Array.isArray(x)) { const m = { ...((v[k] as Record<string, unknown>) || {}) }; for (const [a, b] of Object.entries(x)) { if (typeof b === 'string') m[a] = b; else delete m[a] } v[k] = m }
      else v[k] = x
    }
    dispatchEvent(new Event('cbtv-demo-cfg')); return true
  }
  try { await setDoc(doc(db, 'config', 'album'), { ...upd, updatedAt: Date.now() }, { merge: true }); return true } catch { return false }
}
function CatOrder({ cats, cards }: { cats: Cats; cards: Card[] }) {
  const order = cats.order
  const [list, setList] = useState(order)
  const [drag, setDrag] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [ren, setRen] = useState<{ k: string; v: string } | null>(null)
  const [del, setDel] = useState<{ k: string; to: string } | null>(null)
  const [nw, setNw] = useState('')
  const [names, setNames] = useState<Record<string, string>>({}) // démo / affichage immédiat
  const [gone, setGone] = useState<string[]>([])
  const box = useRef<HTMLOListElement>(null)
  useEffect(() => { if (!drag) setList(order) }, [order.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const label = (k: string) => names[k] || cats.label(k)
  const n = (k: string) => cards.filter(x => x.cat === k && !x.out).length
  const shown = list.filter(k => !gone.includes(k))
  const done = (ok: boolean, txt: string) => setMsg(ok ? txt + (db ? '' : ' (démo)') : 'Impossible d\'enregistrer, réessaie.')
  const saveOrder = async (l: string[]) => { setList(l); done(await saveCfg({ catOrder: l }), 'Ordre enregistré : l\'album des membres suit ce nouvel ordre.') }
  const move = (i: number, d: number) => { const l = [...shown], j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; saveOrder(l) }
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return
    const rows = [...(box.current?.children || [])] as HTMLElement[]
    let to = rows.findIndex(r => { const b = r.getBoundingClientRect(); return e.clientY < b.top + b.height / 2 }); if (to < 0) to = rows.length - 1
    const from = shown.indexOf(drag)
    if (to !== from) { const l = shown.filter(k => k !== drag); l.splice(to, 0, drag); setList(l); navigator.vibrate?.(5) }
  }
  const end = () => { if (!drag) return; setDrag(null); if (shown.join() !== order.join()) saveOrder(shown) }
  const rename = async () => {
    if (!ren) return; const v = ren.v.trim(); if (!v) return
    setNames({ ...names, [ren.k]: v }); setRen(null)
    done(await saveCfg({ catNames: { [ren.k]: v } }), `Catégorie renommée en « ${v} ».`)
  }
  const remove = async () => {
    if (!del) return; const { k, to } = del, c = n(k)
    if (c && !to) return setMsg('Choisis où ranger ses cartes.')
    setGone([...gone, k]); setDel(null)
    done(await saveCfg({ catMerge: { [k]: c ? to : (to || shown.find(x => x !== k) || 'x') } }), c ? `« ${label(k)} » supprimée : ses ${c} cartes sont maintenant dans « ${label(to)} ».` : `« ${label(k)} » supprimée.`)
  }
  const restore = async (k: string) => { setGone(gone.filter(x => x !== k)); done(await saveCfg({ catMerge: { [k]: deleteField() } }), `« ${label(k)} » est de retour.`) }
  const create = async () => {
    const v = nw.trim(); if (!v) return
    const k = 'c' + Date.now().toString(36)
    setNw(''); setNames({ ...names, [k]: v }); setList([...shown, k])
    done(await saveCfg({ catNew: arrayUnion(k), catNames: { [k]: v }, catOrder: [...shown, k] }, k), `Catégorie « ${v} » créée. Range-y des cartes depuis leur fiche (champ « Catégorie »).`)
  }
  return (
    <div className="card pad form cord">
      <h3>Catégories de l'album</h3>
      <p className="note">Glisse pour réordonner : l'album des membres et les filtres des cartes suivent cet ordre (les numéros des cartes, eux, ne changent jamais). Une catégorie vide n'apparaît pas pour les membres.</p>
      <ol className={'cordl' + (drag ? ' dragging' : '')} ref={box} onPointerMove={onMove} onPointerUp={end} onPointerCancel={end}>
        {shown.map((k, i) => (
          <li key={k} className={(drag === k ? 'on' : '') + (n(k) ? '' : ' void')}>
            {ren?.k === k ? <>
              <input autoFocus value={ren.v} onChange={e => setRen({ k, v: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setRen(null) }} aria-label="Nouveau nom" />
              <button className="mini" onClick={rename}>OK</button><button className="mini" onClick={() => setRen(null)}>Annuler</button>
            </> : del?.k === k ? <>
              <b className="cdelq">Supprimer « {label(k)} » ?</b>
              {n(k) ? <select value={del.to} onChange={e => setDel({ k, to: e.target.value })} aria-label="Ranger ses cartes dans"><option value="">Ranger ses {n(k)} cartes dans…</option>{shown.filter(x => x !== k).map(x => <option key={x} value={x}>{label(x)}</option>)}</select> : null}
              <button className="mini danger" onClick={remove}>Supprimer</button><button className="mini" onClick={() => setDel(null)}>Annuler</button>
            </> : <>
              <span className="cgrip" aria-hidden="true" onPointerDown={e => { e.preventDefault(); box.current?.setPointerCapture(e.pointerId); setDrag(k); navigator.vibrate?.(10) }}>⋮⋮</span>
              <em>{i + 1}</em><b>{label(k)}</b><small>{n(k) ? `${n(k)} carte${n(k) > 1 ? 's' : ''}` : 'vide · masquée'}</small>
              <span className="cmv">
                <button className="mini ic" onClick={() => move(i, -1)} disabled={!i} aria-label={`Monter ${label(k)}`}>▲</button>
                <button className="mini ic" onClick={() => move(i, 1)} disabled={i === shown.length - 1} aria-label={`Descendre ${label(k)}`}>▼</button>
                <button className="mini ic" onClick={() => { setDel(null); setRen({ k, v: label(k) }) }} aria-label={`Renommer ${label(k)}`}><IEdit /></button>
                <button className="mini ic" onClick={() => { setRen(null); setDel({ k, to: '' }) }} aria-label={`Supprimer ${label(k)}`}><IClose /></button>
              </span>
            </>}
          </li>
        ))}
      </ol>
      <div className="row2 cnew"><input value={nw} onChange={e => setNw(e.target.value)} onKeyDown={e => e.key === 'Enter' && create()} placeholder="Nouvelle catégorie (ex. : Les légendes FR)" aria-label="Nom de la nouvelle catégorie" /><button className="btn" onClick={create} disabled={!nw.trim()}>+ Créer</button></div>
      {cats.removed.filter(k => !list.includes(k) || gone.includes(k)).length || gone.length ? <p className="note">Supprimées : {[...new Set([...cats.removed, ...gone])].map(k => <button key={k} className="mini" onClick={() => restore(k)}>↺ {label(k)}</button>)}</p> : null}
      {msg ? <p className="note">{msg}</p> : null}
    </div>
  )
}

// envoi groupé : chaque fichier est rangé sur la carte qui porte son nom (« dimaga.png » → Dimaga)
const normName = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')
type BulkRow = { file: File; url: string; id: string; cands: string[] }
function BulkCards({ cards, over, onDone }: { cards: Card[]; over: Record<string, string>; onDone: (m: string) => void }) {
  const [rows, setRows] = useState<BulkRow[]>([])
  const [reset, setReset] = useState(true)
  const [busy, setBusy] = useState('')
  useEffect(() => () => rows.forEach(r => URL.revokeObjectURL(r.url)), [rows])
  const sorted = [...cards].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  const byId = new Map(cards.map(c => [c.id, c]))
  const label = (c: Card) => `${c.name} · ${c.catN || c.sub || ''}${c.no ? ' · n° ' + String(c.no).padStart(3, '0') : ''}`
  const match = (fname: string) => {
    const n = normName(fname.replace(/\.[a-z0-9]+$/i, '')), nt = n.replace(/^team/, '')
    let c = cards.filter(x => normName(x.name) === n || normName(x.id) === n)
    if (!c.length && nt) c = cards.filter(x => normName(x.name).replace(/^team/, '') === nt)
    // en premier : les cartes qui ont déjà une image envoyée (on remplace celles qui avaient été recadrées)
    return c.sort((a, b) => Number(b.id in over) - Number(a.id in over)).map(x => x.id)
  }
  const pick = (fl: FileList | null) => {
    if (!fl) return
    setRows([...fl].filter(f => f.type.startsWith('image/')).map(f => { const cands = match(f.name); return { file: f, url: URL.createObjectURL(f), id: cands[0] || '', cands } }))
  }
  const ok = rows.filter(r => r.id)
  const dup = new Set(ok.map(r => r.id).filter((id, i, a) => a.indexOf(id) !== i))
  const send = async () => {
    if (!ok.length || busy) return
    const media: Record<string, string> = {}, foc: Record<string, unknown> = {}
    let i = 0, bad = 0
    for (const r of ok) {
      setBusy(`Envoi ${++i}/${ok.length}…`)
      try {
        const data = await shrinkCard(r.file)
        media[r.id] = db ? 'media:' + (await addDoc(collection(db, 'media'), { data, at: serverTimestamp(), kind: 'card' })).id : data
        if (reset) foc[r.id] = deleteField()
      } catch { bad++ }
    }
    const n = Object.keys(media).length
    const done = n ? await saveCfg(reset ? { media, focus: foc } : { media }) : true
    setBusy(''); setRows([])
    onDone(done ? `${n} image${n > 1 ? 's' : ''} enregistrée${n > 1 ? 's' : ''} ✓${bad ? ` · ${bad} illisible${bad > 1 ? 's' : ''} (essaie en JPG ou PNG)` : ''}` : 'Enregistrement impossible, réessaie.')
  }
  return (
    <div className="bulk">
      <div className="bulkh">
        <label className="btn ghost">Envoi groupé<input type="file" accept="image/*" multiple hidden onChange={e => { pick(e.target.files); e.target.value = '' }} /></label>
        <small>Sélectionne plusieurs visuels : chacun va sur la carte qui porte son nom (ex. « dimaga.png » → Dimaga).</small>
      </div>
      {rows.length ? <>
        <p className="note">{ok.length} reconnue{ok.length > 1 ? 's' : ''} sur {rows.length}{rows.length > ok.length ? ` · ${rows.length - ok.length} à choisir à la main` : ''}{dup.size ? ` · ${dup.size} carte${dup.size > 1 ? 's' : ''} reçoi${dup.size > 1 ? 'vent' : 't'} deux images (la dernière gagne)` : ''}</p>
        <div className="bulkl">
          {rows.map((r, k) => {
            const others = sorted.filter(c => !r.cands.includes(c.id))
            return (
              <div key={k} className={'bulkr' + (r.id ? '' : ' no') + (dup.has(r.id) ? ' dup' : '')}>
                <img src={r.url} alt="" />
                <span><b>{r.file.name}</b>
                  <select value={r.id} onChange={e => setRows(rows.map((x, j) => (j === k ? { ...x, id: e.target.value } : x)))} aria-label={'Carte pour ' + r.file.name}>
                    <option value="">— Ne pas envoyer —</option>
                    {r.cands.length ? <optgroup label="Même nom">{r.cands.map(id => byId.get(id)).filter(Boolean).map(c => <option key={c!.id} value={c!.id}>{label(c!)}</option>)}</optgroup> : null}
                    <optgroup label="Toutes les cartes">{others.map(c => <option key={c.id} value={c.id}>{label(c)}</option>)}</optgroup>
                  </select>
                </span>
              </div>
            )
          })}
        </div>
        <label className="abmiss"><input type="checkbox" checked={reset} onChange={e => setReset(e.target.checked)} /> Remettre le cadrage par défaut sur ces cartes (conseillé)</label>
        <div className="row bulka">
          <button className="mini" onClick={() => setRows([])} disabled={!!busy}>Annuler</button>
          <button className="btn" onClick={send} disabled={!ok.length || !!busy}>{busy || `Envoyer ${ok.length} image${ok.length > 1 ? 's' : ''}`}</button>
        </div>
      </> : null}
    </div>
  )
}

function CardsEditor({ cats, direct, onDone }: { cats: Cats; direct?: string; onDone?: () => void }) {
  const { user } = useAuth()
  const { cards, extra, pantheon, sc2, over, focus, cardCat, tierOver } = useAlbumCards()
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
  const found = cards.filter(x => (cat === 'all' || x.cat === cat) && (!qq || x.name.toLowerCase().includes(qq) || (x.team || '').toLowerCase().includes(qq) || (x.sub || '').toLowerCase().includes(qq)))
    .sort((a, b) => (a.no || 0) - (b.no || 0))
  const orig = d ? cards.find(x => x.id === d.id) : undefined
  const field = d ? fieldOf(d.id) : null
  const editable = !!d && (d.isNew || (!!field && !FIXED.includes(d.id)))

  const open = (c: Card) => {
    const f = (focus[c.id] || '50,50,1').split(',').map(Number)
    setD({ id: c.id, isNew: false, name: c.name, sub: c.sub || '', tier: c.tier, race: c.race || '', sec: secOf(c), fo: [f[0], f[1], f[2] || 1], date: c.date || '', place: c.place || '', cat: cardCat[c.id] || '', tov: tierOver[c.id] || '' }); setUrl(''); setMsg('')
  }
  // fiche ouverte depuis l'album : elle s'ouvre seule, et se refermer rend la main à l'album
  const asked = useRef(false), shown = useRef(false)
  useEffect(() => { if (!direct || asked.current) return; const c = cards.find(x => x.id === direct); if (c) { asked.current = true; open(c) } }, [direct, cards.length]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (d) shown.current = true; else if (direct && shown.current) onDone?.() }, [d]) // eslint-disable-line react-hooks/exhaustive-deps
  // arrivée depuis l'album (« Modifier la carte ») : la fiche de la carte s'ouvre directement
  const [sp, setSp] = useSearchParams()
  const want = sp.get('card')
  useEffect(() => {
    if (!want) return
    const c = cards.find(x => x.id === want); if (!c) return
    open(c); const n = new URLSearchParams(sp); n.delete('card'); setSp(n, { replace: true })
  }, [want, cards.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const create = () => { setD({ id: '', isNew: true, name: q.trim(), sub: '', tier: 'epic', race: '', sec: cat === 'ev' ? 'ev' : 'cop', fo: [50, 50, 1], date: '', place: '' }); setUrl(''); setMsg('') }
  const upload = async (f?: File) => {
    if (!f || !d) return
    try { const data = await shrinkCard(f); const r = await addDoc(collection(db!, 'media'), { data, at: serverTimestamp(), kind: 'card' }); setD({ ...d, img: 'media:' + r.id }) }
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
      if (d.sec === 'ev') { // date et lieu de l'event : sous-titre automatique si vide
        if (d.date) item.date = d.date; else delete item.date
        if (d.place.trim()) item.place = d.place.trim(); else delete item.place
        if (!item.sub) item.sub = [d.place.trim(), d.date ? fmtDay(d.date) : ''].filter(Boolean).join(' · ') || 'Event'
      } else { delete item.date; delete item.place }
      if (field && field !== sec.field) upd[field] = lists[field].filter(x => x.id !== id)
      const tgt = lists[sec.field]
      upd[sec.field] = tgt.some(x => x.id === id) ? tgt.map(x => (x.id === id ? item : x)) : [...tgt, item]
    }
    if (d.img !== undefined) upd.media = { [id]: d.img === null ? deleteField() : d.img }
    if (!editable && (d.tov || '') !== (tierOver[id] || '')) upd.tierOver = { [id]: d.tov ? d.tov : deleteField() }
    if ((d.cat || '') !== (cardCat[id] || '')) upd.cardCat = { [id]: d.cat ? d.cat : deleteField() }
    const fo = d.fo.join(',')
    if (fo !== (focus[id] || '50,50,1')) upd.focus = { [id]: fo === '50,50,1' ? deleteField() : fo }
    setBusy(true)
    try {
      await setDoc(doc(db!, 'config', 'album'), upd, { merge: true })
      if (d.sec === 'ev') {
        // carte d'event : son QR code est créé tout de suite, et la fiche reste ouverte pour le partager
        await syncEventCode(id, d.date, d.place.trim(), user?.uid || '')
        setMsg(`${name} enregistrée ✓ Partage son QR code ci-dessous.`); setD({ ...d, id, isNew: false, img: undefined })
      } else { setMsg(`${name} enregistrée ✓${d.isNew ? ' Elle peut sortir des boosters dans les 10 minutes.' : ''}`); setD(null) }
    }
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
  const preview: Card | null = d ? { ...(orig || { kind: 'm' as const }), id: d.id || 'new', name: d.name || 'Nouvelle carte', sub: d.sub || secDef?.label, tier: editable ? d.tier : ((d.tov || orig?.tier0 || orig?.tier || d.tier) as Rarity), race: d.race || undefined, set: secDef?.set || orig?.set, img: pimg, focus: d.fo.join(','), no: orig?.no } as Card : null

  const modal = d && preview ? createPortal(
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
                {d.sec === 'ev' ? <>
                  <label>Date de l'event<input type="date" value={d.date} onChange={e => setD({ ...d, date: e.target.value })} /></label>
                  <label>Lieu<input value={d.place} onChange={e => setD({ ...d, place: e.target.value })} placeholder="Paris Games Week" /></label>
                </> : null}
                <label>Race<select value={d.race} onChange={e => setD({ ...d, race: e.target.value })}>{RACES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              </div>
            ) : <p className="note">{FIXED.includes(d.id) ? 'Carte de l\'équipe CBTV : fixe.' : orig?.kind === 'p' || orig?.kind === 't' ? 'Carte automatique, tirée du classement Aligulac chaque semaine.' : 'Carte de base de l\'app.'} Tu peux changer sa rareté, son image et son cadrage.</p>}
            {!editable && orig ? <label className="cedcat">Rareté<select value={d.tov || ''} onChange={e => setD({ ...d, tov: e.target.value })}><option value="">Automatique ({RAR[orig.tier0 || orig.tier].label})</option>{RAR_ORDER.map(r => <option key={r} value={r}>{RAR[r].label}</option>)}</select></label> : null}
            <label className="cedcat">Catégorie dans l'album<select value={d.cat || ''} onChange={e => setD({ ...d, cat: e.target.value })}><option value="">Automatique{orig?.cat && !d.cat ? ` (${orig.catN})` : ''}</option>{cats.order.map(k => <option key={k} value={k}>{cats.label(k)}</option>)}</select></label>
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
                {([['Horizontal (gauche ↔ droite, %)', 0, 100, 1], ['Vertical (haut ↕ bas, %)', 0, 100, 1], ['Zoom (×)', 1, 3, 0.05]] as const).map(([l, mn, mx, st], i) => {
                  const set = (v: number) => { if (Number.isNaN(v)) return; const fo = [...d.fo] as typeof d.fo; fo[i] = Math.min(mx, Math.max(mn, v)); setD({ ...d, fo }) }
                  return <label key={i}>{l}<span className="fov"><input type="range" min={mn} max={mx} step={st} value={d.fo[i]} onChange={e => set(+e.target.value)} /><input type="number" min={mn} max={mx} step={st} value={d.fo[i]} onChange={e => set(parseFloat(e.target.value.replace(',', '.')))} aria-label={l} /></span></label>
                })}
                <button className="mini" onClick={() => setD({ ...d, fo: [50, 50, 1] })}>Cadrage par défaut</button>
              </div> : null}
            </div>
            {d.sec === 'ev' && !d.isNew && orig?.set === 'Events' ? <EventQr card={d.id} name={d.name} date={d.date} place={d.place} /> : d.sec === 'ev' ? <p className="note">Le QR code à partager se crée dès que tu enregistres la carte. Elle ne sort jamais des boosters : on la débloque seulement en scannant sur place{d.date ? ', le jour de l\'event' : ''}.</p> : null}
            {msg ? <p className="note">{msg}</p> : null}
            <div className="cedact">
              {editable && !d.isNew ? <button className="mini" onClick={remove}>Retirer la carte</button> : <span />}
              <button className="btn" onClick={save} disabled={busy}>{d.isNew ? (d.sec === 'ev' ? 'Créer la carte et son QR code' : 'Créer la carte') : 'Enregistrer'}</button>
            </div>
          </div>
        </div>
      , document.body) : null
  // ouverte depuis l'album : seulement la fiche, par-dessus l'album
  if (direct) return modal
  return (
    <div className="card pad form ced">
      <h3>Cartes</h3>
      <div className="cedtop">
        <input value={q} onChange={e => { setQ(e.target.value); setMax(30) }} placeholder="Chercher une carte…" aria-label="Chercher une carte" />
        <button className="btn" onClick={create}>+ Nouvelle</button>
      </div>
      <BulkCards cards={cards} over={over} onDone={setMsg} />
      <div className="chips cedcats">{[['all', 'Toutes'], ...cats.order.map(k => [k, cats.label(k)])].map(([k, l]) => <button key={k} className={cat === k ? 'on' : ''} onClick={() => { setCat(k); setMax(30) }}>{l}<span className="cedn">{k === 'all' ? cards.length : cards.filter(x => x.cat === k).length}</span></button>)}</div>
      {msg ? <p className="note">{msg}</p> : null}
      <div className="cedlist">
        {found.slice(0, max).map(x => (
          <button key={x.id} className="cedrow" onClick={() => open(x)}>
            <span className="axthumb cedth">{x.img ? <CardImg c={x} /> : x.name.slice(0, 2).toUpperCase()}</span>
            <span><b>{x.name}</b><small>{x.catN} · <i style={{ color: RAR[x.tier].color }}>{RAR[x.tier].label}</i>{x.no ? ` · n° ${String(x.no).padStart(3, '0')}` : ''}</small></span>
            <em aria-hidden="true">›</em>
          </button>
        ))}
        {!found.length ? <p className="note">Aucune carte. <button className="mini" onClick={create}>Créer « {q.trim() || 'une carte'} »</button></p> : null}
        {found.length > max ? <button className="mini" onClick={() => setMax(max + 30)}>Voir plus ({found.length - max})</button> : null}
      </div>

      {modal}
    </div>
  )
}

// numéros figés : à la première visite d'un admin, on enregistre les numéros actuels (ensuite la synchro numérote les nouvelles)
export function useSeedNums() {
  const { seed } = useAlbumCards()
  useEffect(() => { if (seed && db) setDoc(doc(db, 'config', 'album'), { nums: seed }, { merge: true }).catch(() => {}) }, [!!seed]) // eslint-disable-line react-hooks/exhaustive-deps
}
export function SeedNums() { useSeedNums(); return null }
// fiche de modification d'une carte, ouverte directement depuis l'album (admins)
export function CardEdit({ id, onDone }: { id: string; onDone: () => void }) {
  const { cats } = useAlbumCards()
  return <CardsEditor cats={cats} direct={id} onDone={onDone} />
}
export function AdAlbum() {
  const { cards, cats } = useAlbumCards()
  return <><CatOrder cats={cats} cards={cards} /><CardsEditor cats={cats} /><Reset /><Gifts /></>
}
