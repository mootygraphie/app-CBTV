import { useEffect, useState, type ReactNode } from 'react'
import { addDoc, collection, deleteDoc, deleteField, doc, orderBy, query, serverTimestamp, Timestamp, updateDoc, where } from 'firebase/firestore'
import { onSnapshot } from '../lib/boot'
import { db } from '../lib/firebase'
import { DEMO } from '../lib/data'
import { UNIVERSES, type UniId } from '../lib/config'
import { Empty } from './UI'

const F = ({ l, children }: { l: string; children: ReactNode }) => <label className="fld"><span>{l}</span>{children}</label>
const WHERE: Record<string, string> = { cbtv: 'Toute l\'app (CBTV)', tkl: 'Espace TKL', funka: 'Espace FunKa', koka: 'Espace Koka' }
type Row = { id: string; text: string; link?: string; active: boolean; from?: number; until?: number; createdAt: number; targets: string[]; by: string }
const IPen = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></svg>
const IBin = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
const fmtD = (ms: number) => new Date(ms).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// Publier des annonces dans le bandeau : sur la CBTV, sur un espace caster, ou les deux.
// Équipe : toutes les cibles, toutes les annonces. Caster : la CBTV et son espace, ses annonces seulement.
export function AnnonceManager({ allowed, by }: { allowed: string[]; by: string }) {
  const mine = by !== 'admin'
  const [l, setL] = useState<Row[]>(() => DEMO ? [
    { id: 'd4', text: 'Test 01 !', active: false, createdAt: Date.now() - 5 * 864e5, targets: ['cbtv'], by: 'admin' },
    { id: 'd3', text: 'Outsiders S1 : plus que 23 places pour le top 4 à Paris', link: '/soutenir', active: true, createdAt: Date.now() - 3 * 864e5, until: Date.now() + 6 * 864e5, targets: ['cbtv', 'funka'], by: 'admin' },
    { id: 'd2', text: 'Ce soir 21h : finale RSL en direct sur la CBTV', active: true, createdAt: Date.now() - 864e5, targets: ['cbtv'], by: 'admin' },
    { id: 'd1', text: 'TKL : revue de la semaine dimanche 18h', active: true, createdAt: Date.now() - 36e5, from: Date.now() + 2 * 864e5, targets: ['tkl'], by: 'tkl' },
  ].sort((a, b) => b.createdAt - a.createdAt) : [])
  const blank = { text: '', link: '', from: '', until: '', targets: [allowed.includes('cbtv') && !mine ? 'cbtv' : allowed[allowed.length - 1]] }
  const [f, setF] = useState(blank)
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState<string | null>(null)
  // date pour le champ datetime-local (heure locale)
  const local = (ms?: number) => (ms ? new Date(ms - new Date(ms).getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '')
  const startEdit = (a: Row) => { setEdit(a.id); setErr(''); setF({ text: a.text, link: a.link || '', from: local(a.from), until: local(a.until), targets: a.targets.filter(t => allowed.includes(t)) }); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const cancel = () => { setEdit(null); setF(blank) }
  useEffect(() => {
    if (!db || DEMO) return
    const q = mine ? query(collection(db, 'annonces'), where('by', '==', by)) : query(collection(db, 'annonces'), orderBy('createdAt', 'desc'))
    return onSnapshot(q, s => setL(s.docs.map(d => ({ id: d.id, text: d.get('text'), link: d.get('link'), active: d.get('active') !== false, from: d.get('from')?.toMillis?.(), until: d.get('until')?.toMillis?.(), createdAt: d.get('createdAt')?.toMillis?.() || Date.now(), targets: d.get('targets')?.length ? d.get('targets') : ['cbtv'], by: d.get('by') || 'admin' })).sort((a, b) => b.createdAt - a.createdAt)), () => {})
  }, [by])
  const tog = (t: string) => setF(x => ({ ...x, targets: x.targets.includes(t) ? x.targets.filter(y => y !== t) : [...x.targets, t] }))
  const add = async () => {
    setErr('')
    if (!f.text.trim() || !f.targets.length) return
    if (edit) {
      const ch = { text: f.text.trim().slice(0, 160), link: f.link.trim(), targets: f.targets }
      if (!db || DEMO) { setL(x => x.map(y => (y.id === edit ? { ...y, ...ch, from: f.from ? Date.parse(f.from) : undefined, until: f.until ? Date.parse(f.until) : undefined } : y))); cancel(); return }
      try { await updateDoc(doc(db, 'annonces', edit), { ...ch, from: f.from ? Timestamp.fromDate(new Date(f.from)) : deleteField(), until: f.until ? Timestamp.fromDate(new Date(f.until)) : deleteField(), editedAt: serverTimestamp() }); cancel() } catch (e) { setErr('Modification refusée : ' + (e as Error).message) }
      return
    }
    const data = { text: f.text.trim().slice(0, 160), link: f.link.trim(), active: true, targets: f.targets, by, createdAt: serverTimestamp(), ...(f.from ? { from: Timestamp.fromDate(new Date(f.from)) } : {}), ...(f.until ? { until: Timestamp.fromDate(new Date(f.until)) } : {}) }
    if (!db || DEMO) { setL(x => [{ id: String(Date.now()), ...data, createdAt: Date.now(), from: f.from ? Date.parse(f.from) : undefined, until: f.until ? Date.parse(f.until) : undefined }, ...x]); setF(blank); return }
    try { await addDoc(collection(db, 'annonces'), data); setF(blank) } catch (e) { setErr('Publication refusée : ' + (e as Error).message) }
  }
  const upd = (a: Row, v: Partial<Row>) => (db && !DEMO ? updateDoc(doc(db, 'annonces', a.id), v) : setL(x => x.map(y => (y.id === a.id ? { ...y, ...v } : y))))
  const del = (a: Row) => confirm(`Supprimer définitivement l'annonce « ${a.text.slice(0, 60)} » ?`) && (db && !DEMO ? deleteDoc(doc(db, 'annonces', a.id)) : setL(x => x.filter(y => y.id !== a.id)))
  return (
    <div className="card pad form">
      <F l="Texte de l'annonce (160 caractères max)"><input value={f.text} maxLength={160} onChange={e => setF({ ...f, text: e.target.value })} placeholder="Ce soir 21h : finale RSL en direct !" /></F>
      <F l="Lien (facultatif) : /live, /soutenir ou https://…"><input value={f.link} onChange={e => setF({ ...f, link: e.target.value })} placeholder="/live" /></F>
      <div className="row2"><F l="Apparition programmée (facultatif)"><input type="datetime-local" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} /></F><F l="Disparition programmée (facultatif)"><input type="datetime-local" value={f.until} min={f.from || undefined} onChange={e => setF({ ...f, until: e.target.value })} /></F></div>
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
      {l.length ? <div className="anlist">{l.map(a => {
        const now = Date.now(), over = !!a.until && a.until < now, soon = !!a.from && a.from > now
        const st = !a.active ? 'pause' : over ? 'fin' : soon ? 'prog' : 'on'
        const lab = { on: 'En ligne', pause: 'En pause', fin: 'Terminée', prog: 'Programmée' }[st]
        return (
          <div key={a.id} className={'anrow st-' + st + (edit === a.id ? ' editing' : '')}>
            <button className={'tgl sm' + (a.active ? ' on' : '')} onClick={() => upd(a, { active: !a.active })} aria-pressed={a.active} aria-label={a.active ? 'Mettre en pause' : 'Remettre en ligne'} title={a.active ? 'Mettre en pause' : 'Remettre en ligne'} />
            <div className="anbody">
              <p className="antx" title={a.text}>{a.text}</p>
              <p className="anmeta">
                <span className={'anst ' + st}><i />{lab}</span>
                {a.targets.map(t => <span key={t} className={'antg u-' + t}>{t === 'cbtv' ? 'App' : UNIVERSES[t as UniId]?.name || t}</span>)}
                <span>créée le {fmtD(a.createdAt)}</span>
                {a.from ? <span>{soon ? 'apparaît' : 'apparue'} le {fmtD(a.from)}</span> : null}
                {a.until ? <span>{over ? 'finie' : 'jusqu\'au'} {fmtD(a.until)}</span> : null}
                {a.link ? <span>→ {a.link}</span> : null}
                {!mine && a.by !== 'admin' ? <span>par {UNIVERSES[a.by as UniId]?.name || a.by}</span> : null}
              </p>
            </div>
            <button className="anic" onClick={() => startEdit(a)} disabled={edit === a.id} aria-label="Modifier" title="Modifier"><IPen /></button>
            <button className="anic anx" onClick={() => del(a)} aria-label="Supprimer" title="Supprimer"><IBin /></button>
          </div>
        )
      })}</div> : <Empty>Aucune annonce pour l'instant.</Empty>}
    </div>
  )
}
