import { useEffect, useState, type ReactNode } from 'react'
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, Timestamp, updateDoc, where } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { DEMO } from '../lib/data'
import { UNIVERSES, type UniId } from '../lib/config'
import { Empty } from './UI'

const F = ({ l, children }: { l: string; children: ReactNode }) => <label className="fld"><span>{l}</span>{children}</label>
const WHERE: Record<string, string> = { cbtv: 'Toute l\'app (CBTV)', tkl: 'Espace TKL', funka: 'Espace FunKa', koka: 'Espace Koka' }
type Row = { id: string; text: string; link?: string; active: boolean; until?: number; targets: string[]; by: string }

// Publier des annonces dans le bandeau : sur la CBTV, sur un espace caster, ou les deux.
// Équipe : toutes les cibles, toutes les annonces. Caster : la CBTV et son espace, ses annonces seulement.
export function AnnonceManager({ allowed, by }: { allowed: string[]; by: string }) {
  const mine = by !== 'admin'
  const [l, setL] = useState<Row[]>([])
  const blank = { text: '', link: '', until: '', targets: [allowed.includes('cbtv') && !mine ? 'cbtv' : allowed[allowed.length - 1]] }
  const [f, setF] = useState(blank)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (!db || DEMO) return
    const q = mine ? query(collection(db, 'annonces'), where('by', '==', by)) : query(collection(db, 'annonces'), orderBy('createdAt', 'desc'))
    return onSnapshot(q, s => setL(s.docs.map(d => ({ id: d.id, text: d.get('text'), link: d.get('link'), active: d.get('active') !== false, until: d.get('until')?.toMillis?.(), targets: d.get('targets')?.length ? d.get('targets') : ['cbtv'], by: d.get('by') || 'admin' })).sort((a, b) => Number(b.active) - Number(a.active))), () => {})
  }, [by])
  const tog = (t: string) => setF(x => ({ ...x, targets: x.targets.includes(t) ? x.targets.filter(y => y !== t) : [...x.targets, t] }))
  const add = async () => {
    setErr('')
    if (!f.text.trim() || !f.targets.length) return
    const data = { text: f.text.trim().slice(0, 160), link: f.link.trim(), active: true, targets: f.targets, by, createdAt: serverTimestamp(), ...(f.until ? { until: Timestamp.fromDate(new Date(f.until)) } : {}) }
    if (!db || DEMO) { setL(x => [{ id: String(Date.now()), ...data, until: f.until ? Date.parse(f.until) : undefined }, ...x]); setF(blank); return }
    try { await addDoc(collection(db, 'annonces'), data); setF(blank) } catch (e) { setErr('Publication refusée : ' + (e as Error).message) }
  }
  const upd = (a: Row, v: Partial<Row>) => (db && !DEMO ? updateDoc(doc(db, 'annonces', a.id), v) : setL(x => x.map(y => (y.id === a.id ? { ...y, ...v } : y))))
  const del = (a: Row) => confirm('Supprimer cette annonce ?') && (db && !DEMO ? deleteDoc(doc(db, 'annonces', a.id)) : setL(x => x.filter(y => y.id !== a.id)))
  return (
    <div className="card pad form">
      <F l="Texte de l'annonce (160 caractères max)"><input value={f.text} maxLength={160} onChange={e => setF({ ...f, text: e.target.value })} placeholder="Ce soir 21h : finale RSL en direct !" /></F>
      <F l="Lien (facultatif) : /live, /soutenir ou https://…"><input value={f.link} onChange={e => setF({ ...f, link: e.target.value })} placeholder="/live" /></F>
      <F l="Fin automatique (facultatif)"><input type="datetime-local" value={f.until} onChange={e => setF({ ...f, until: e.target.value })} /></F>
      <div className="fld"><span>Diffuser sur</span>
        <div className="atargets">
          {allowed.map(t => <button key={t} type="button" className={'atg u-' + t + (f.targets.includes(t) ? ' on' : '')} aria-pressed={f.targets.includes(t)} onClick={() => tog(t)}><i />{WHERE[t] || t}</button>)}
        </div>
      </div>
      <button className="btn" onClick={add} disabled={!f.text.trim() || !f.targets.length}>Publier l'annonce</button>
      {err ? <p className="note">{err}</p> : null}
      <p className="note">« Toute l'app » : le bandeau s'affiche partout sur la CBTV. « Espace » : seulement sur la page et le live de ce caster. Chaque membre peut fermer le bandeau ; une nouvelle annonce le fait réapparaître.</p>
      {l.length ? l.map(a => {
        const over = a.until && a.until < Date.now()
        return (
          <div key={a.id} className={'arow' + (!a.active || over ? ' done' : '')}>
            <span><b>{a.text}</b>
              <small className="atgs">{a.targets.map(t => <em key={t} className={'u-' + t}>{t === 'cbtv' ? 'CBTV' : UNIVERSES[t as UniId]?.name || t}</em>)}{!mine && a.by !== 'admin' ? ` par ${UNIVERSES[a.by as UniId]?.name || a.by}` : ''} · {!a.active ? 'En pause' : over ? 'Terminée' : 'En ligne'}{a.until ? ` · jusqu'au ${new Date(a.until).toLocaleString('fr-FR')}` : ''}{a.link ? ` · ${a.link}` : ''}</small>
            </span>
            <span className="abtns"><button className="mini" onClick={() => upd(a, { active: !a.active })}>{a.active ? 'Mettre en pause' : 'Remettre en ligne'}</button><button className="mini" onClick={() => del(a)}>Supprimer</button></span>
          </div>
        )
      }) : <Empty>Aucune annonce pour l'instant.</Empty>}
    </div>
  )
}
