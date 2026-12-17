import { useEffect, useState, type ReactNode } from 'react'
import { addDoc, collection, deleteDoc, deleteField, doc, orderBy, query, serverTimestamp, Timestamp, updateDoc, where } from 'firebase/firestore'
import { onSnapshot } from '../lib/boot'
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
  const [edit, setEdit] = useState<string | null>(null)
  // date pour le champ datetime-local (heure locale)
  const local = (ms?: number) => (ms ? new Date(ms - new Date(ms).getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '')
  const startEdit = (a: Row) => { setEdit(a.id); setErr(''); setF({ text: a.text, link: a.link || '', until: local(a.until), targets: a.targets.filter(t => allowed.includes(t)) }); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const cancel = () => { setEdit(null); setF(blank) }
  useEffect(() => {
    if (!db || DEMO) return
    const q = mine ? query(collection(db, 'annonces'), where('by', '==', by)) : query(collection(db, 'annonces'), orderBy('createdAt', 'desc'))
    return onSnapshot(q, s => setL(s.docs.map(d => ({ id: d.id, text: d.get('text'), link: d.get('link'), active: d.get('active') !== false, until: d.get('until')?.toMillis?.(), targets: d.get('targets')?.length ? d.get('targets') : ['cbtv'], by: d.get('by') || 'admin' })).sort((a, b) => Number(b.active) - Number(a.active))), () => {})
  }, [by])
  const tog = (t: string) => setF(x => ({ ...x, targets: x.targets.includes(t) ? x.targets.filter(y => y !== t) : [...x.targets, t] }))
  const add = async () => {
    setErr('')
    if (!f.text.trim() || !f.targets.length) return
    if (edit) {
      const ch = { text: f.text.trim().slice(0, 160), link: f.link.trim(), targets: f.targets }
      if (!db || DEMO) { setL(x => x.map(y => (y.id === edit ? { ...y, ...ch, until: f.until ? Date.parse(f.until) : undefined } : y))); cancel(); return }
      try { await updateDoc(doc(db, 'annonces', edit), { ...ch, until: f.until ? Timestamp.fromDate(new Date(f.until)) : deleteField(), editedAt: serverTimestamp() }); cancel() } catch (e) { setErr('Modification refusée : ' + (e as Error).message) }
      return
    }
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
      <div className="row">
        <button className="btn" onClick={add} disabled={!f.text.trim() || !f.targets.length}>{edit ? 'Enregistrer les modifications' : 'Publier l\'annonce'}</button>
        {edit ? <button className="mini" onClick={cancel}>Annuler</button> : null}
      </div>
      {edit ? <p className="note aedit">Tu modifies une annonce déjà publiée : elle est mise à jour partout dès l'enregistrement.</p> : null}
      {err ? <p className="note">{err}</p> : null}
      <p className="note">« Toute l'app » : le bandeau s'affiche partout sur la CBTV. « Espace » : seulement sur la page et le live de ce caster. Chaque membre peut fermer le bandeau ; une nouvelle annonce le fait réapparaître.</p>
      {l.length ? <h4 className="cap">{mine ? 'Mes annonces publiées' : 'Annonces publiées'} · {l.length}</h4> : null}
      {l.length ? l.map(a => {
        const over = !!a.until && a.until < Date.now()
        const st = !a.active ? 'pause' : over ? 'fin' : 'on'
        return (
          <div key={a.id} className={'anrow st-' + st + (edit === a.id ? ' editing' : '')}>
            <p className="antx">{a.text}</p>
            <div className="anmeta">
              <span className={'anst ' + st}><i />{st === 'on' ? 'En ligne' : st === 'pause' ? 'En pause' : 'Terminée'}</span>
              {a.targets.map(t => <span key={t} className={'antg u-' + t}>{t === 'cbtv' ? 'Toute l\'app' : UNIVERSES[t as UniId]?.name || t}</span>)}
              {!mine && a.by !== 'admin' ? <span className="anby">par {UNIVERSES[a.by as UniId]?.name || a.by}</span> : null}
            </div>
            {a.until || a.link ? <p className="aninfo">{a.until ? `Jusqu'au ${new Date(a.until).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}{a.until && a.link ? ' · ' : ''}{a.link ? `Lien : ${a.link}` : ''}</p> : null}
            <div className="anbtns">
              <button className="mini" onClick={() => startEdit(a)} disabled={edit === a.id}>{edit === a.id ? 'En cours…' : 'Modifier'}</button>
              <button className="mini" onClick={() => upd(a, { active: !a.active })}>{a.active ? 'Pause' : 'Remettre'}</button>
              <button className="mini anx" onClick={() => del(a)}>Supprimer</button>
            </div>
          </div>
        )
      }) : <Empty>Aucune annonce pour l'instant.</Empty>}
    </div>
  )
}
