import { Component, useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnnonceManager } from '../components/Annonces'
import { AdLinks } from './AdminLinks'
import { AdAlbum, SeedNums } from './AdminAlbum'
import { addDoc, collection, deleteDoc, deleteField, doc, limit, orderBy, query, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore'
import { onSnapshot } from '../lib/boot'
import { db, PROTO } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { useAnnonces, useCagnotte, useKofiPages, type KofiPage, usePolls, useSchedule, useSite, useImg, fmtWhen, type ScheduleItem, type Cagnotte } from '../lib/data'
import { DEFAULT_SITE, UNIVERSES, type CasterId, type SiteConfig, type UniId } from '../lib/config'
import { Empty } from '../components/UI'
import { usePronos } from '../lib/game'
import { AdPronos, AdClips, AdResults, AdSupporters, AdMembers, AdNews, AdModeration } from './AdminGame'
import Jauge, { JaugeMini, JAUGES, type JaugeKind, type Palier } from '../components/Jauge'

const F = ({ l, children }: { l: string; children: ReactNode }) => <label className="fld"><span>{l}</span>{children}</label>

// Espace admin : sur téléphone, seulement l'urgent (pendant un live) ; tout le reste sur tablette et ordinateur
type Sec = { id: string; label: string; desc: string; group: string; phone?: boolean; ic?: string }
const SECS: Sec[] = [
  { id: 'dash', ic: '📊', label: 'Tableau de bord', desc: 'Ce qui demande ton attention maintenant', group: 'En direct', phone: true },
  { id: 'annonces', ic: '📣', label: 'Annonces', desc: 'Le bandeau défilant : sur la CBTV, l\'espace d\'un caster, ou les deux', group: 'En direct', phone: true },
  { id: 'moderation', ic: '🛡️', label: 'Modération', desc: 'Clips à valider, questions, outils Twitch / YouTube / Discord', group: 'En direct', phone: true },
  { id: 'agenda', ic: '📅', label: 'Agenda', desc: 'Lives ponctuels et rendez-vous hebdomadaires', group: 'Contenu', phone: true },
  { id: 'actus', ic: '📰', label: 'Actus', desc: 'Annonces du fil d\'actu, posts X / Instagram', group: 'Contenu' },
  { id: 'sondages', ic: '🗳️', label: 'Sondages', desc: 'Les votes de la commu', group: 'Contenu' },
  { id: 'questions', ic: '🎙️', label: 'Questions', desc: 'Questions pour Les Potes Casters', group: 'Contenu' },
  { id: 'clips', ic: '🎬', label: 'Clips', desc: 'Clip de la semaine', group: 'Contenu' },
  { id: 'resultats', ic: '🎯', label: 'Résultats', desc: 'Scores des matchs (Aligulac les ajoute seuls)', group: 'Contenu' },
  { id: 'album', ic: '🃏', label: 'Cartes', desc: 'Chercher, créer et modifier les cartes ; offrir des cartes', group: 'Contenu', phone: true },
  { id: 'cagnotte', ic: '💖', label: 'Cagnottes', desc: 'Ko-fi : objectif, cagnottes d\'event, dons en direct', group: 'Soutiens', phone: true },
  { id: 'soutiens', ic: '🙏', label: 'Mur des soutiens', desc: 'Remercier un soutien', group: 'Soutiens' },
  { id: 'membres', ic: '👥', label: 'Membres', desc: 'Points et badges', group: 'Soutiens' },
  { id: 'equipe', ic: '🎧', label: 'Comptes casters', desc: 'Relier les comptes de TKL, FunKa et Koka à leur espace', group: 'Réglages' },
  { id: 'reglages', ic: '⚙️', label: 'Réglages', desc: 'Liens, chaînes, clés, séries', group: 'Réglages' },
]
const GRP: Record<string, string> = { 'En direct': 'g-live', Contenu: 'g-cont', Soutiens: 'g-sout', 'Réglages': 'g-regl' }
// une section qui plante (dans la démo, sans base de données) n'emporte pas tout l'admin
class Safe extends Component<{ children: ReactNode }, { err: boolean }> {
  state = { err: false }
  static getDerivedStateFromError() { return { err: true } }
  render() { return this.state.err ? <Empty>{PROTO ? 'Cette section a besoin de la vraie base de données : elle s\'affiche dans l\'app en ligne.' : 'Cette section n\'a pas pu s\'afficher. Recharge la page.'}</Empty> : this.props.children }
}
const usePhone = () => {
  const [p, setP] = useState(() => matchMedia('(max-width: 767px)').matches)
  useEffect(() => { const m = matchMedia('(max-width: 767px)'); const h = () => setP(m.matches); m.addEventListener('change', h); return () => m.removeEventListener('change', h) }, [])
  return p
}
// compteurs « à traiter »
function useTodo() {
  const [t, setT] = useState({ clips: 0, questions: 0 })
  useEffect(() => db ? onSnapshot(query(collection(db, 'clips'), orderBy('createdAt', 'desc'), limit(50)), s => setT(x => ({ ...x, clips: s.docs.filter(d => d.get('status') === 'pending').length })), () => {}) : undefined, [])
  useEffect(() => db ? onSnapshot(query(collection(db, 'questions'), orderBy('createdAt', 'desc'), limit(50)), s => setT(x => ({ ...x, questions: s.docs.filter(d => !d.get('done')).length })), () => {}) : undefined, [])
  return t
}

export default function Admin() {
  const { user, admin, ready, login } = useAuth()
  const phone = usePhone()
  const { sec: sp } = useParams()
  const navA = useNavigate()
  const old = location.hash.slice(1)
  const sec = sp && SECS.some(x => x.id === sp) ? sp : old && SECS.some(x => x.id === old) ? old : 'dash'
  const setSec = (id: string) => navA(id === 'dash' ? '/admin' : `/admin/${id}`)
  const todo = useTodo()
  useEffect(() => { window.scrollTo(0, 0) }, [sec])
  if (!db && !PROTO) return <div className="page"><h1 className="ti">Admin</h1><Empty>Branche Firebase pour activer l'espace admin.</Empty></div>
  if (PROTO) { /* démo : l'admin s'ouvre en aperçu, rien n'est enregistré */ }
  else if (!ready) return <div className="page"><Empty>Chargement…</Empty></div>
  else if (!user) return <div className="page"><h1 className="ti">Admin</h1><button className="btn" onClick={login}>Connexion Google</button></div>
  else if (!admin) return (
    <div className="page"><h1 className="ti">Admin</h1>
      <div className="card pad"><p>Ce compte n'est pas encore admin. Dans la console Firebase, Firestore : crée le document <code>admins/{user.uid}</code> (n'importe quel champ), puis recharge la page.</p>
        <button className="mini" onClick={() => navigator.clipboard?.writeText(user.uid)}>Copier mon identifiant</button></div>
    </div>
  )
  const list = SECS.filter(x => !phone || x.phone)
  const cur = SECS.find(x => x.id === sec && (!phone || x.phone)) || SECS[0]
  const badge = (id: string) => id === 'moderation' ? todo.clips + todo.questions : id === 'questions' ? todo.questions : id === 'clips' ? todo.clips : 0
  const groups = [...new Set(list.map(x => x.group))]
  return (
    <div className="page admin2">
      <aside className="anav">
        <h1 className="ti">Admin</h1>
        {groups.map(g => (
          <div key={g} className={'agrp ' + GRP[g]}><h5>{g}</h5>
            {list.filter(x => x.group === g).map(x => <button key={x.id} className={'aitem' + (cur.id === x.id ? ' on' : '')} onClick={() => setSec(x.id)}><i className="aic" aria-hidden="true">{x.ic}</i><span>{x.label}</span>{badge(x.id) ? <em>{badge(x.id)}</em> : null}</button>)}
          </div>
        ))}
        {phone ? <p className="note afoot">Actus, résultats, réglages… : ouvre l'admin sur une tablette ou un ordinateur.</p> : null}
      </aside>
      <section className="amain">
        {PROTO ? <p className="ademo">Aperçu de l'admin dans la démo : tu peux tout parcourir, rien n'est enregistré.</p> : null}
        <header className={'ahead ' + GRP[cur.group]}><i className="aic" aria-hidden="true">{cur.ic}</i><span><h2>{cur.label}</h2><p>{cur.desc}</p></span></header>
        <Safe key={cur.id}>
        {cur.id === 'dash' && <Dashboard go={setSec} todo={todo} phone={phone} />}
        {cur.id === 'annonces' && <AdAnnonces />}
        {cur.id === 'pronos' && <AdPronos />}
        {cur.id === 'moderation' && <AdModeration />}
        {cur.id === 'agenda' && <><p className="note">Les abonnés sont prévenus, reçoivent un rappel 15 min avant, et les agendas Google / Apple abonnés se mettent à jour.</p><AdSchedule /></>}
        {cur.id === 'actus' && <AdNews />}
        {cur.id === 'sondages' && <AdPolls />}
        {cur.id === 'questions' && <AdQuestions />}
        {cur.id === 'clips' && <AdClips />}
        {cur.id === 'resultats' && <AdResults />}
        {cur.id === 'cagnotte' && <AdCagnotte />}
        {cur.id === 'soutiens' && <AdSupporters />}
        {cur.id === 'membres' && <AdMembers />}
        <SeedNums />
        {cur.id === 'album' && <AdAlbum />}
        {cur.id === 'equipe' && <AdEquipe />}
        {cur.id === 'reglages' && <AdSite />}
        </Safe>
      </section>
    </div>
  )
}

function Dashboard({ go, todo, phone }: { go: (s: string) => void; todo: { clips: number; questions: number }; phone: boolean }) {
  const cag = useCagnotte()
  const annonces = useAnnonces()
  const { items: pronos } = usePronos()
  const { items: sched } = useSchedule(14)
  const cags = useKofiPages().filter(p => p.active)
  const open = pronos.filter(p => p.status !== 'resolved')
  const next = sched[0]
  const T = ({ id, n, label, sub, warn }: { id: string; n: number | string; label: string; sub: string; warn?: boolean }) => (
    <button className={'dtile ' + GRP[SECS.find(x => x.id === id)?.group || ''] + (warn ? ' warn' : '')} onClick={() => go(id)}><i className="aic" aria-hidden="true">{SECS.find(x => x.id === id)?.ic}</i><b className={typeof n === "string" ? "txt" : ""}>{n}</b><span>{label}</span><small>{sub}</small></button>
  )
  return (<>
    <div className="dgrid">
      <T id="annonces" n={annonces.length} label="Annonces en ligne" sub="Gérer le bandeau" />
      <T id="moderation" n={todo.clips} label="Clips à valider" sub="Modération" warn={todo.clips > 0} />
      <T id={phone ? 'moderation' : 'questions'} n={todo.questions} label="Questions non lues" sub="Potes Casters" warn={todo.questions > 0} />
      {!phone ? <T id="agenda" n={next ? fmtWhen(next.when).day : '—'} label="Prochain rendez-vous" sub={next ? `${fmtWhen(next.when).time} · ${next.title}` : 'Ajouter un rendez-vous'} /> : null}
      <T id="cagnotte" n={cags.length} label="Cagnottes affichées" sub="Ko-fi, mis à jour seul" />
    </div>
    {cag.active && cag.paliers?.length ? <button className="dcag" onClick={() => go('cagnotte')}><span><b>{cag.title}</b><small>Contreparties du marathon</small></span><JaugeMini c={cag} /></button> : null}
    <h4 className="lbl" style={{ marginTop: 22 }}>Actions rapides</h4>
    <div className="qact">
      <button className="btn" onClick={() => go('annonces')}>+ Annonce</button>
      {!phone ? <button className="btn ghost" onClick={() => go('agenda')}>+ Rendez-vous</button> : null}
      {!phone ? <button className="btn ghost" onClick={() => go('actus')}>+ Actu</button> : null}
    </div>
  </>)
}

// Plusieurs annonces : chacune s'affiche dans le bandeau défilant, avec une fin optionnelle
function AdAnnonces() {
  return <AnnonceManager allowed={['cbtv', 'tkl', 'funka', 'koka']} by="admin" />
}

// Comptes casters : relier un compte membre à une chaîne, pour qu'il remplisse son profil et publie ses annonces
function AdEquipe() {
  const [staff, setStaff] = useState<{ uid: string; caster: string }[]>([])
  const [users, setUsers] = useState<{ uid: string; name: string; photo: string }[]>([])
  const [q, setQ] = useState('')
  const [who, setWho] = useState('tkl')
  const [uid, setUid] = useState('')
  useEffect(() => onSnapshot(collection(db!, 'staff'), s => setStaff(s.docs.map(d => ({ uid: d.id, caster: d.get('caster') })))), [])
  useEffect(() => onSnapshot(query(collection(db!, 'users'), orderBy('seenAt', 'desc'), limit(300)), s => setUsers(s.docs.map(d => ({ uid: d.id, name: d.get('name') || '', photo: d.get('photo') || '' }))), () => {}), [])
  const nameOf = (u: string) => users.find(x => x.uid === u)?.name || u
  const hits = q.trim().length > 1 ? users.filter(u => u.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : []
  const link = async (u: string) => { if (!u.trim()) return; await setDoc(doc(db!, 'staff', u.trim()), { caster: who, at: serverTimestamp() }); setUid(''); setQ('') }
  return (
    <div className="card pad form">
      <p className="note">Le caster se connecte une première fois à l'app (Google ou e-mail), puis tu relies son compte à sa chaîne ici. Il trouve alors « Mon espace caster » dans son compte : profil, photo, liens, annonces.</p>
      <F l="Chaîne"><select value={who} onChange={e => setWho(e.target.value)}>{(['tkl', 'funka', 'koka'] as const).map(c => <option key={c} value={c}>{UNIVERSES[c].name}</option>)}</select></F>
      <F l="Chercher le membre par son nom"><input value={q} onChange={e => setQ(e.target.value)} placeholder="TKL, Rémi…" /></F>
      {hits.map(u => <div key={u.uid} className="arow"><span><b>{u.name || 'Sans nom'}</b><small>{u.uid}</small></span><button className="mini" onClick={() => link(u.uid)}>Relier à {UNIVERSES[who as UniId].name}</button></div>)}
      <F l="…ou coller son identifiant (Compte > Copier mon identifiant)"><input value={uid} onChange={e => setUid(e.target.value)} /></F>
      <button className="btn" onClick={() => link(uid)} disabled={!uid.trim()}>Relier ce compte</button>
      <h4 className="cap">Comptes reliés</h4>
      {staff.length ? staff.map(x => <div key={x.uid} className="arow"><span><b className={'u-' + x.caster} style={{ color: 'var(--uc)' }}>{UNIVERSES[x.caster as UniId]?.name || x.caster}</b><small>{nameOf(x.uid)}</small></span><button className="mini" onClick={() => confirm('Retirer l\'accès caster de ce compte ?') && deleteDoc(doc(db!, 'staff', x.uid))}>Retirer</button></div>) : <Empty>Aucun compte caster pour l'instant.</Empty>}
    </div>
  )
}

function Saved({ on }: { on: boolean }) { return on ? <span className="ok">Enregistré ✓</span> : null }

// Image de fond du « prochain live » sur l'écran Live : envoi d'une image (redimensionnée) ou adresse web.
// Sans image : photo de la chaîne ou du caster.
function EventImage({ value, onChange, e }: { value: string; onChange: (v: string) => void; e: ScheduleItem }) {
  const src = useImg(value)
  const [busy, setBusy] = useState('')
  const ch = e.channel && e.channel !== 'cbtv' ? e.channel : e.casters?.length === 1 ? e.casters[0] : 'cbtv'
  const pick = async (file?: File) => {
    if (!file) return
    setBusy('Envoi…')
    try {
      const data = await shrink(file)
      const r = await addDoc(collection(db!, 'media'), { data, at: serverTimestamp(), kind: 'event' })
      onChange('media:' + r.id); setBusy('')
    } catch { setBusy('Image illisible, essaie un JPG ou un PNG.') }
  }
  return (
    <div className="fld evimg">
      <span>Image de fond du prochain live (facultatif)</span>
      <div className="evprev" style={{ backgroundImage: `url(${src || (ch === 'cbtv' ? '/img/logo.jpg' : `/img/${ch}.jpg`)})` }}>{src ? null : <small>Image par défaut : {UNIVERSES[ch as UniId]?.name || 'CBTV'}</small>}</div>
      <div className="row">
        <label className="btn ghost">Choisir une image<input type="file" accept="image/*" hidden onChange={ev => pick(ev.target.files?.[0])} /></label>
        {value ? <button className="mini" onClick={() => onChange('')}>Retirer</button> : null}
      </div>
      <input placeholder="…ou coller l'adresse d'une image (https://…)" value={value.startsWith('media:') ? '' : value} onChange={ev => onChange(ev.target.value.trim())} />
      {busy ? <small className="note">{busy}</small> : <small className="note">Format paysage conseillé (16:9). L'image est réduite automatiquement.</small>}
    </div>
  )
}

// Réduit l'image à 1280 px de large en JPEG pour tenir dans un document (< 900 Ko)
async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, 1280 / bmp.width)
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  for (const q of [0.8, 0.65, 0.5, 0.35]) { const d = c.toDataURL('image/jpeg', q); if (d.length < 900e3) return d }
  throw new Error('trop lourde')
}

const local = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 6e4).toISOString().slice(0, 16)
function AdSchedule() {
  const { raw } = useSchedule()
  const blank = { title: '', when: '', more: [] as string[], kind: 'cast', channel: 'cbtv', casters: ['tkl', 'koka'] as CasterId[], link: '', repeat: '', desc: '', img: '' }
  const [f, setF] = useState(blank)
  const [edit, setEdit] = useState('')
  const [ok, setOk] = useState('')
  // modifier un rendez-vous existant : il est rechargé dans le formulaire
  const [editing, setEditing] = useState<ScheduleItem | null>(null)
  // le formulaire ne s'ouvre qu'à la demande : « + Nouveau RDV », Modifier ou Dupliquer
  const [open, setOpen] = useState(false)
  const startEdit = (e: ScheduleItem) => {
    setEditing(e); setOpen(true)
    const ds = e.dates?.length ? e.dates : [e.when]
    setF({ title: e.title, when: local(ds[0]), more: ds.slice(1).map(local), kind: e.kind, channel: e.channel, casters: [...(e.casters || [])], link: e.link || '', repeat: e.repeat || '', desc: e.desc || '', img: e.img || '' })
    setOk('')
    setTimeout(() => document.querySelector('.adsched')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0)
  }
  const cancelEdit = () => { setEditing(null); setF(blank); setOk(''); setOpen(false) }
  const startNew = () => { setEditing(null); setF(blank); setOk(''); setOpen(true); setTimeout(() => document.querySelector('.adsched')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0) }
  const [params, setParams] = useSearchParams()
  const want = params.get('modifier')
  useEffect(() => {
    if (!want) return
    const e = raw.find(x => x.id === want)
    if (e) { startEdit(e); params.delete('modifier'); setParams(params, { replace: true }) }
  }, [want, raw.length]) // eslint-disable-line react-hooks/exhaustive-deps
  // une ou plusieurs dates : plusieurs dates = un seul rendez-vous (when = la première, dates = toutes)
  const payload = (upd: boolean) => {
    const all = [f.when, ...f.more].filter(Boolean).map(x => new Date(x).getTime()).filter(x => !isNaN(x)).sort((a, b) => a - b)
    const { more: _m, ...rest } = f // eslint-disable-line @typescript-eslint/no-unused-vars
    const base = { ...rest, when: Timestamp.fromMillis(all[0]) }
    return all.length > 1 ? { ...base, repeat: '', multi: true, dates: all.map(t => Timestamp.fromMillis(t)) } : upd ? { ...base, multi: false, dates: deleteField() } : base
  }
  const save = async () => {
    if (!editing) return
    if (!f.title || !f.when) return setOk('Il faut un titre et une date.')
    // edited : la synchro ne réécrit plus un rendez-vous importé (Discord, Twitch) qu'on a corrigé à la main
    await updateDoc(doc(db!, 'schedule', editing.id), { ...payload(true), edited: true })
    setEditing(null); setF(blank); setOpen(false); setOk(`Modifié ✓ « ${f.title} » est à jour dans l'agenda.`)
  }
  const add = async () => {
    if (!f.title || !f.when) return setOk('Il faut un titre et une date.')
    await addDoc(collection(db!, 'schedule'), { ...payload(false), source: 'app', announced: false })
    setF({ ...blank, channel: f.channel, casters: f.casters, kind: f.kind }); setOpen(false); setOk('Ajouté ✓ Les abonnés sont prévenus à la prochaine synchro (1 min).')
  }
  // dupliquer : on recopie tout dans le formulaire, à la même heure une semaine plus tard (ou plus, jusqu'à tomber dans le futur)
  const dup = (e: ScheduleItem) => {
    const ds = e.dates?.length ? e.dates : [e.when]
    let shift = 7 * 864e5
    while (ds[0] + shift < Date.now()) shift += 7 * 864e5
    setEditing(null); setOpen(true)
    // même image (y compris une image importée : les deux rendez-vous la partagent)
    setF({ title: e.title, when: local(ds[0] + shift), more: ds.slice(1).map(t => local(t + shift)), kind: e.kind, channel: e.channel, casters: [...(e.casters || [])], link: e.link || '', repeat: e.repeat || '', desc: e.desc || '', img: e.img || '' })
    setOk(`Copie de « ${e.title} » prête : ajuste ${ds.length > 1 ? 'les dates' : 'la date et l\'heure'} puis « Ajouter à l'agenda ».`)
    setTimeout(() => document.querySelector('.adsched')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0)
  }
  const tog = (c: CasterId) => setF({ ...f, casters: f.casters.includes(c) ? f.casters.filter(x => x !== c) : [...f.casters, c] })
  const sorted = [...raw].sort((a, b) => a.when - b.when)
  return (
    <div className="card pad form adsched">
      {!open ? <div className="adnew"><button className="btn" onClick={startNew}>+ Nouveau RDV</button></div> : null}
      {!open && ok ? <p className="note">{ok}</p> : null}
      {open ? <>
      <h3>{editing ? 'Modifier le rendez-vous' : 'Nouveau rendez-vous'}</h3>
      {editing ? <p className="note aedit">Tu modifies « {editing.title} »{editing.repeat === 'weekly' ? ' (toutes les semaines)' : ''}. {editing.source && editing.source !== 'app' ? 'Importé de ' + editing.source + ' : tes changements ne seront plus écrasés par la synchro.' : ''}</p> : null}
      {ok.startsWith('Copie') ? <p className="note aedit">{ok}</p> : null}
      <F l="Titre"><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Finale RSL : Clem vs Serral" /></F>
      <F l={f.more.length ? 'Date 1' : 'Heure de début (première date si hebdo)'}><input type="datetime-local" value={f.when} onChange={e => setF({ ...f, when: e.target.value })} /></F>
      {f.more.map((m, i) => (
        <div key={i} className="adate"><F l={`Date ${i + 2}`}><input type="datetime-local" value={m} onChange={e => setF({ ...f, more: f.more.map((x, j) => j === i ? e.target.value : x) })} /></F>
          <button className="mini ic" onClick={() => setF({ ...f, more: f.more.filter((_, j) => j !== i) })} aria-label={`Retirer la date ${i + 2}`}>✕</button></div>
      ))}
      {f.repeat !== 'weekly' ? <button className="mini adadd" onClick={() => { const last = [f.when, ...f.more].filter(Boolean).pop(); setF({ ...f, more: [...f.more, last ? local(new Date(last).getTime() + 864e5) : ''] }) }}>+ Ajouter une date (même événement sur plusieurs jours)</button> : null}
      {!f.more.length ? <label className="chk"><input type="checkbox" checked={f.repeat === 'weekly'} onChange={e => setF({ ...f, repeat: e.target.checked ? 'weekly' : '' })} />Rendez-vous hebdomadaire (chaque semaine, même jour, même heure)</label> : null}
      <div className="row2"><F l="Type"><select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="cast">Cast</option><option value="show">Émission régulière</option><option value="potes">Les Potes Casters</option><option value="event">Événement</option></select></F>
        <F l="Chaîne"><select value={f.channel} onChange={e => setF({ ...f, channel: e.target.value })}>{DEFAULT_SITE.channels.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></F></div>
      <div className="fld"><span>Casters</span><div className="chips">{(['tkl', 'funka', 'koka'] as CasterId[]).map(c => <button key={c} className={f.casters.includes(c) ? 'on' : ''} onClick={() => tog(c)}>{c.toUpperCase()}</button>)}</div></div>
      <F l="Lien infos (Liquipedia, tournoi, Discord…)"><input value={f.link} onChange={e => setF({ ...f, link: e.target.value })} placeholder="https://liquipedia.net/starcraft2/…" /></F>
      <F l="Description (facultatif)"><input value={f.desc} onChange={e => setF({ ...f, desc: e.target.value })} /></F>
      <EventImage value={f.img} onChange={img => setF({ ...f, img })} e={f as unknown as ScheduleItem} />
      {editing ? <div className="row"><button className="btn" onClick={save}>Enregistrer les modifications</button><button className="mini" onClick={cancelEdit}>Annuler</button></div> : <div className="row"><button className="btn" onClick={add}>Ajouter à l'agenda</button><button className="mini" onClick={cancelEdit}>Annuler</button></div>}{ok && !ok.startsWith('Copie') ? <p className="note">{ok}</p> : null}
      </> : null}
      <h3>Prochains rendez-vous</h3>
      {sorted.length ? sorted.map(e => (
        <div key={e.id} className="arow"><span><b>{e.title}</b><small>{e.dates && e.dates.length > 1 ? `${e.dates.length} dates · du ${fmtWhen(e.dates[0]).day} au ${fmtWhen(e.dates[e.dates.length - 1]).day} à ${fmtWhen(e.dates[0]).time}` : e.repeat === 'weekly' ? `Chaque ${new Date(e.when).toLocaleDateString('fr-FR', { weekday: 'long' })} à ${fmtWhen(e.when).time}` : `${fmtWhen(e.when).day} · ${fmtWhen(e.when).time}`} · {e.channel}{e.source && e.source !== 'app' ? ` · importé de ${e.source}` : ''}</small></span>
          <span className="row"><button className={'mini' + (edit === e.id ? ' on' : '')} onClick={() => setEdit(edit === e.id ? '' : e.id)}>{e.img ? 'Image ✓' : 'Image'}</button>
          <button className={'mini' + (editing?.id === e.id ? ' on' : '')} onClick={() => startEdit(e)}>Modifier</button>
          <button className="mini" onClick={() => dup(e)} title="Dupliquer : recopie ce rendez-vous dans le formulaire">Dupliquer</button>
          <button className="mini" onClick={() => { if (!confirm('Supprimer ce rendez-vous ?')) return; deleteDoc(doc(db!, 'schedule', e.id)); if (e.img?.startsWith('media:') && !raw.some(x => x.id !== e.id && x.img === e.img)) deleteDoc(doc(db!, 'media', e.img.slice(6))).catch(() => {}) }}>Supprimer</button></span>
          {edit === e.id ? <div className="aredit"><EventImage value={e.img || ''} e={e} onChange={img => updateDoc(doc(db!, 'schedule', e.id), { img })} /></div> : null}</div>
      )) : <Empty>Rien de prévu.</Empty>}
    </div>
  )
}

function AdCagnotte() {
  const c = useCagnotte()
  const pages = useKofiPages()
  const [f, setF] = useState(c)
  const [ok, setOk] = useState(false)
  useEffect(() => setF(c), [c.title, c.raised, c.goal, c.donors, c.active, JSON.stringify(c.paliers), c.jauge])
  const save = async () => { await setDoc(doc(db!, 'public', 'cagnotte'), { ...f, since: f.active && (f.title !== c.title || !c.active) ? Date.now() : (c.since || 0), goal: +f.goal, raised: +f.raised, donors: +f.donors, auto: f.auto !== false, paliers: (f.paliers || []).filter(p => p.at > 0 && p.label.trim()).sort((x, y) => x.at - y.at) }); setOk(true) }
  return (
    <div className="card pad form">
      <label className="chk"><input type="checkbox" checked={f.active} onChange={e => setF({ ...f, active: e.target.checked })} />Afficher la cagnotte</label>
      <F l="Titre"><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></F>
      <F l="Texte"><input value={f.text} onChange={e => setF({ ...f, text: e.target.value })} /></F>
      <div className="row3">
        <F l="Objectif (€)"><input type="number" value={f.goal} onChange={e => setF({ ...f, goal: +e.target.value })} /></F>
        <F l="Récolté (€)"><input type="number" value={f.raised} onChange={e => setF({ ...f, raised: +e.target.value })} /></F>
        <F l="Donateurs"><input type="number" value={f.donors} onChange={e => setF({ ...f, donors: +e.target.value })} /></F>
      </div>
      <F l="Lien de don (Ko-fi, HelloAsso…)"><input value={f.url} onChange={e => setF({ ...f, url: e.target.value })} placeholder="https://ko-fi.com/…" /></F>
      <label className="chk"><input type="checkbox" checked={f.auto !== false} onChange={e => setF({ ...f, auto: e.target.checked })} />Mettre à jour automatiquement depuis Ko-fi (objectif, récolté, donateurs, toutes les 5 min)</label>
      {f.auto !== false ? <p className="note">{c.syncedAt ? `Dernière lecture de Ko-fi : ${new Date(c.syncedAt).toLocaleString('fr-FR')}. ` : ''}Mets ici le lien de la page Ko-fi qui affiche l'objectif. Les chiffres saisis à la main servent tant que Ko-fi n'a pas été lu.</p> : null}
      <F l="Échéance (texte libre)"><input value={f.deadline} onChange={e => setF({ ...f, deadline: e.target.value })} placeholder="J-12" /></F>
      <Paliers f={f} setF={setF} />
      <button className="btn" onClick={save}>Enregistrer</button> <Saved on={ok} />
      {PROTO ? null : <KofiHook />}
      <h4 className="lbl" style={{ marginTop: 22 }}>Pages Ko-fi trouvées automatiquement</h4>
      <p className="note">La synchro cherche les pages Ko-fi de la CBTV et du trio (réglages et descriptions des vidéos YouTube) toutes les 5 minutes. Dès qu'un objectif est en cours, la cagnotte s'affiche dans l'app ; elle disparaît quand l'objectif est retiré de Ko-fi.</p>
      {pages.length ? pages.map(p => (
        p.kind === 'commission' ? <Seats key={p.id} p={p} /> :
        <div key={p.id} className="arow"><div><b>{p.title || p.name || p.url}</b><small>{p.url.replace('https://', '')} · {p.active ? `objectif en cours : ${p.pct != null ? p.pct + ' % de ' : ''}${p.goal} €` : 'pas d\'objectif en cours'}{p.syncedAt ? ` · lu le ${new Date(p.syncedAt).toLocaleString('fr-FR')}` : ''}</small></div><a className="mini" href={p.url} target="_blank" rel="noopener">Ouvrir</a></div>
      )) : <p className="note">Aucune page lue pour l'instant.</p>}
    </div>
  )
}

// contreparties du marathon : un palier = un montant atteint et ce que le trio fait en échange
function Paliers({ f, setF }: { f: Cagnotte; setF: (c: Cagnotte) => void }) {
  const ps = f.paliers || []
  const put = (i: number, v: Partial<Palier>) => setF({ ...f, paliers: ps.map((p, j) => (j === i ? { ...p, ...v } : p)) })
  return (
    <div className="apal">
      <h4 className="lbl">Contreparties (paliers)</h4>
      <p className="note">Pendant un marathon : à chaque montant atteint, une contrepartie se débloque. L'app affiche la jauge en direct, ce qui manque avant la prochaine, et fait la fête quand un palier tombe.</p>
      {ps.map((p, i) => (
        <div key={i} className="apalr">
          <input type="number" min={0} value={p.at || ''} onChange={e => put(i, { at: +e.target.value })} placeholder="€" aria-label="Montant" />
          <input value={p.label} onChange={e => put(i, { label: e.target.value })} placeholder="Ex. : Koka caste en cosplay" aria-label="Contrepartie" />
          <button className="mini" onClick={() => setF({ ...f, paliers: ps.filter((_, j) => j !== i) })} aria-label="Retirer">✕</button>
        </div>
      ))}
      <button className="mini" onClick={() => setF({ ...f, paliers: [...ps, { at: (ps.at(-1)?.at || 0) + 250, label: '' }] })}>+ Ajouter une contrepartie</button>
      {ps.length ? (<>
        <h4 className="lbl" style={{ marginTop: 16 }}>Forme de la jauge</h4>
        <div className="apalk">{JAUGES.map(([k, t]) => <button key={k} className={(f.jauge || 'echelle') === k ? 'on' : ''} onClick={() => setF({ ...f, jauge: k })}>{t}</button>)}</div>
        <div className="apalpv"><Jauge c={f} kind={(f.jauge || 'echelle') as JaugeKind} /></div>
        <Link className="mini" to="/jauges">Comparer les 5 jauges</Link>
      </>) : null}
    </div>
  )
}

// Webhook Ko-fi (fonction serveur) : dons, abonnements et places en direct
const HOOK = 'https://europe-west1-app-cbtv.cloudfunctions.net/kofi'
type Hook = { token?: string; pending?: string; pendingAt?: number; pendingFrom?: string; lastAt?: number; lastType?: string; lastTest?: boolean }
type Tx = { id: string; type: string; amount: number; currency: string; name: string; message: string; public: boolean; at: number }
function KofiHook() {
  const [h, setH] = useState<Hook | null>(null)
  const [tx, setTx] = useState<Tx[]>([])
  const [copied, setCopied] = useState(false)
  useEffect(() => db ? onSnapshot(doc(db, 'private', 'kofi'), s => setH((s.data() as Hook) || {}), () => setH({})) : undefined, [])
  useEffect(() => db ? onSnapshot(query(collection(db, 'kofi_tx'), orderBy('at', 'desc'), limit(8)), q => setTx(q.docs.map(d => ({ ...(d.data() as Tx), id: d.id }))), () => {}) : undefined, [])
  const on = !!h?.token
  return (
    <div className="hook">
      <h4 className="lbl" style={{ marginTop: 22 }}>Dons Ko-fi en direct (webhook)</h4>
      <p className="note">{on ? 'Branché : chaque don, abonnement ou place achetée arrive tout de suite (mur des soutiens si le don est public, places des cagnottes d\'event).' : 'À faire une fois, par quelqu\'un qui a accès au compte Ko-fi de la CBTV :'}</p>
      {!on ? <ol className="steps">
        <li>Sur Ko-fi : <b>Settings › More › API</b> (ko-fi.com/manage/webhooks).</li>
        <li>Colle cette adresse dans <b>Webhook URL</b>, puis <b>Update</b> :<span className="hurl"><code>{HOOK}</code><button className="mini" onClick={() => navigator.clipboard.writeText(HOOK).then(() => setCopied(true))}>{copied ? 'Copiée ✓' : 'Copier'}</button></span></li>
        <li>Clique sur <b>Send Single Donation Test</b>, puis reviens ici valider.</li>
      </ol> : null}
      {h?.pending && h.pending !== h.token ? (
        <div className="arow"><div><b>Ko-fi s'est présenté{h.pendingAt ? ` le ${new Date(h.pendingAt).toLocaleString('fr-FR')}` : ''}</b><small>Valide si c'est bien toi qui viens d'envoyer le test depuis Ko-fi. Jeton se terminant par …{h.pending.slice(-4)}</small></div>
          <span className="abtns"><button className="btn" onClick={() => setDoc(doc(db!, 'private', 'kofi'), { token: h.pending, pending: null }, { merge: true })}>Valider</button><button className="mini" onClick={() => setDoc(doc(db!, 'private', 'kofi'), { pending: null }, { merge: true })}>Ignorer</button></span></div>
      ) : null}
      {on ? <p className="note">Dernier appel de Ko-fi : {h?.lastAt ? `${new Date(h.lastAt).toLocaleString('fr-FR')} (${h.lastTest ? 'test' : h.lastType})` : 'aucun pour l\'instant'} · <button className="mini" onClick={() => { if (confirm('Débrancher le webhook ? Il faudra le revalider avec un test Ko-fi.')) setDoc(doc(db!, 'private', 'kofi'), { token: null, pending: null }, { merge: true }) }}>Débrancher</button></p> : null}
      {tx.map(t => <div key={t.id} className="arow"><div><b>{t.name} · {t.amount.toLocaleString('fr-FR')} {t.currency === 'EUR' ? '€' : t.currency}</b><small>{t.type} · {new Date(t.at).toLocaleString('fr-FR')}{t.public ? '' : ' · privé'}{t.message ? ` · « ${t.message} »` : ''}</small></div></div>)}
    </div>
  )
}

// Cagnotte d'event (commission Ko-fi) : l'équipe indique les places vendues / total ; sold out = masquée
function Seats({ p }: { p: KofiPage }) {
  const [sold, setSold] = useState(p.sold ?? 0)
  const [total, setTotal] = useState(p.total ?? 0)
  const [open, setOpen] = useState(p.open ?? p.active)
  const left = Math.max(0, total - sold)
  const shown = total > 0 ? left > 0 : open
  const save = () => setDoc(doc(db!, 'cagnottes', p.id), { sold: +sold, total: +total, left, open, active: shown }, { merge: true })
  return (
    <div className="arow col"><div><b>{p.title} <small className="tg">cagnotte d'event</small></b><small>{p.url.replace('https://', '')} · {p.active ? (p.left ? `affichée : ${p.left} place(s) restante(s)` : 'affichée : places disponibles') : total && !left ? 'sold out : masquée' : 'masquée'}</small></div>
      <label className="chk"><input type="checkbox" checked={open} onChange={e => setOpen(e.target.checked)} />Ouverte (il reste des places) : décoche si c'est sold out</label>
      <div className="row3"><label className="fld"><span className="lbl">Vendues</span><input type="number" min={0} value={sold} onChange={e => setSold(+e.target.value)} /></label><label className="fld"><span className="lbl">Total</span><input type="number" min={0} value={total} onChange={e => setTotal(+e.target.value)} /></label><span className="abtns"><button className="btn" onClick={save}>Enregistrer</button><a className="mini" href={p.url} target="_blank" rel="noopener">Ouvrir</a></span></div>
    </div>
  )
}

function AdPolls() {
  const polls = usePolls()
  const [q, setQ] = useState('')
  const [opts, setOpts] = useState('')
  const create = async () => {
    const o = opts.split('\n').map(s => s.trim()).filter(Boolean)
    if (!q || o.length < 2) return
    await addDoc(collection(db!, 'polls'), { question: q, options: o, open: true, createdAt: serverTimestamp() })
    setQ(''); setOpts('')
  }
  return (
    <div className="card pad form">
      <h3>Nouveau sondage</h3>
      <F l="Question"><input value={q} onChange={e => setQ(e.target.value)} /></F>
      <F l="Réponses (une par ligne)"><textarea rows={4} value={opts} onChange={e => setOpts(e.target.value)} /></F>
      <button className="btn" onClick={create}>Publier</button>
      <h3>Sondages</h3>
      {polls.map(p => (
        <div key={p.id} className="arow"><span><b>{p.question}</b><small>{p.open ? 'Ouvert' : 'Fermé'}</small></span>
          <button className="mini" onClick={() => updateDoc(doc(db!, 'polls', p.id), { open: !p.open })}>{p.open ? 'Fermer' : 'Rouvrir'}</button>
          <button className="mini" onClick={() => deleteDoc(doc(db!, 'polls', p.id))}>Supprimer</button></div>
      ))}
    </div>
  )
}

function AdQuestions() {
  const [qs, setQs] = useState<{ id: string; text: string; name: string; done: boolean }[]>([])
  useEffect(() => onSnapshot(query(collection(db!, 'questions'), orderBy('createdAt', 'desc')), s => setQs(s.docs.map(d => ({ id: d.id, ...(d.data() as { text: string; name: string; done: boolean }) })))), [])
  return (
    <div className="card pad form">
      <h3>Questions pour Les Potes Casters</h3>
      {qs.length ? qs.map(q => (
        <div key={q.id} className={'arow' + (q.done ? ' done' : '')}><span><b>{q.text}</b><small>{q.name}</small></span>
          <button className="mini" onClick={() => updateDoc(doc(db!, 'questions', q.id), { done: !q.done })}>{q.done ? 'À lire' : 'Lue ✓'}</button>
          <button className="mini" onClick={() => deleteDoc(doc(db!, 'questions', q.id))}>Supprimer</button></div>
      )) : <Empty>Aucune question pour l'instant.</Empty>}
    </div>
  )
}

function AdSite() {
  const s = useSite()
  const [f, setF] = useState<SiteConfig>(s)
  const [ok, setOk] = useState(false)
  useEffect(() => setF(s), [s])
  const save = async () => {
    await setDoc(doc(db!, 'config', 'site'), {
      potes: f.potes, vapidKey: f.vapidKey, oauth: f.oauth, discord: f.discord, aligulac: f.aligulac, series: f.series.filter(x => x.name && x.match),
    }, { merge: true })
    setOk(true)
  }
  return (
    <div className="card pad form">
      <h3>Liens des chaînes et des casters</h3>
      <AdLinks />
      <h3>Les Potes Casters</h3>
      <F l="Playlist YouTube (lien ou identifiant)"><input value={f.potes.playlist} onChange={e => setF({ ...f, potes: { ...f.potes, playlist: e.target.value } })} /></F>
      <F l="Rendez-vous"><input value={f.potes.day} onChange={e => setF({ ...f, potes: { ...f.potes, day: e.target.value } })} /></F>
      <F l="Présentation"><textarea rows={3} value={f.potes.pitch} onChange={e => setF({ ...f, potes: { ...f.potes, pitch: e.target.value } })} /></F>
      <h3>Séries de vidéos</h3>
      <p className="note">Une série regroupe les vidéos dont le titre contient le mot-clé. Une par ligne : Nom | mot-clé</p>
      <textarea rows={4} value={f.series.map(x => `${x.name} | ${x.match}`).join('\n')} onChange={e => setF({ ...f, series: e.target.value.split('\n').map(l => { const [name, match] = l.split('|').map(x => (x || '').trim()); return { name, match: match || name } }) })} />
      <h3>Relier les comptes des membres</h3>
      <F l="Client ID de l'appli Twitch (dev.twitch.tv)"><input value={f.oauth.twitch} onChange={e => setF({ ...f, oauth: { ...f.oauth, twitch: e.target.value } })} /></F>
      <F l="Client ID de l'appli Discord (discord.com/developers)"><input value={f.oauth.discord} onChange={e => setF({ ...f, oauth: { ...f.oauth, discord: e.target.value } })} /></F>
      <h3>Serveur Discord</h3>
      <p className="note">Identifiant du serveur : Discord &gt; Paramètres &gt; Avancés &gt; Mode développeur, puis clic droit sur le serveur &gt; Copier l'identifiant. Active aussi le widget (Paramètres du serveur &gt; Widget) pour afficher les membres en ligne.</p>
      <div className="row2"><F l="Identifiant du serveur"><input value={f.discord.guild} onChange={e => setF({ ...f, discord: { ...f.discord, guild: e.target.value.trim() } })} /></F><F l="Salon d'annonces (identifiant)"><input value={f.discord.channel} onChange={e => setF({ ...f, discord: { ...f.discord, channel: e.target.value.trim() } })} /></F></div>
      <h3>Notifications</h3>
      <F l="Joueurs suivis sur Aligulac (un par ligne ; vide = les 20 meilleurs pros)"><textarea rows={3} value={f.aligulac.players} onChange={e => setF({ ...f, aligulac: { players: e.target.value } })} placeholder={'Clem\nSerral\nherO'} /></F>
      <p className="note">Leurs résultats arrivent seuls dans l'onglet Résultats (clé dans le secret GitHub ALIGULAC_API_KEY). Sous le live, le classement mondial s'affiche, et les deux joueurs quand le titre du live contient « Joueur A vs Joueur B ».</p>
      <F l="Clé VAPID (Firebase > Cloud Messaging > Certificats push web)"><input value={f.vapidKey} onChange={e => setF({ ...f, vapidKey: e.target.value })} /></F>
      <button className="btn" onClick={save}>Enregistrer</button> <Saved on={ok} />
    </div>
  )
}
