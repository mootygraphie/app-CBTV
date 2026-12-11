import { useEffect, useState, type ReactNode } from 'react'
import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { useAnnonce, useCagnotte, useKofiPages, type KofiPage, usePolls, useSchedule, useSite, fmtWhen } from '../lib/data'
import { DEFAULT_SITE, type CasterId, type SiteConfig } from '../lib/config'
import { Empty } from '../components/UI'
import { AdPronos, AdBingo, AdTiers, AdClips, AdResults, AdSupporters, AdMembers, AdNews, AdModeration } from './AdminGame'

const TABS = ['Agenda', 'Actus', 'Modération', 'Pronos', 'Bingo', 'Tier list', 'Clips', 'Résultats', 'Sondages', 'Questions', 'Cagnotte', 'Soutiens', 'Annonce', 'Membres', 'Réglages'] as const
const F = ({ l, children }: { l: string; children: ReactNode }) => <label className="fld"><span>{l}</span>{children}</label>

export default function Admin() {
  const { user, admin, ready, login } = useAuth()
  const [tab, setTab] = useState<(typeof TABS)[number]>('Agenda')
  if (!db) return <div className="page"><h1 className="ti">Admin</h1><Empty>Branche Firebase pour activer l'espace admin.</Empty></div>
  if (!ready) return <div className="page"><Empty>Chargement…</Empty></div>
  if (!user) return <div className="page"><h1 className="ti">Admin</h1><button className="btn" onClick={login}>Connexion Google</button></div>
  if (!admin) return (
    <div className="page"><h1 className="ti">Admin</h1>
      <div className="card pad"><p>Ce compte n'est pas encore admin. Dans la console Firebase, Firestore : crée le document <code>admins/{user.uid}</code> (n'importe quel champ), puis recharge la page.</p>
        <button className="mini" onClick={() => navigator.clipboard?.writeText(user.uid)}>Copier mon identifiant</button></div>
    </div>
  )
  return (
    <div className="page admin">
      <h1 className="ti">Admin</h1>
      <div className="chips">{TABS.map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab === 'Agenda' && <><p className="note">L'agenda : ajoute un live ponctuel ou un rendez-vous hebdomadaire. Les abonnés sont prévenus, reçoivent un rappel 15 min avant, et les agendas Google/Apple abonnés se mettent à jour.</p><AdSchedule /></>}
      {tab === 'Cagnotte' && <AdCagnotte />}
      {tab === 'Annonce' && <AdAnnonce />}
      {tab === 'Sondages' && <AdPolls />}
      {tab === 'Questions' && <AdQuestions />}
      {tab === 'Réglages' && <AdSite />}
      {tab === 'Pronos' && <AdPronos />}
      {tab === 'Actus' && <AdNews />}
      {tab === 'Modération' && <AdModeration />}
      {tab === 'Bingo' && <AdBingo />}
      {tab === 'Tier list' && <AdTiers />}
      {tab === 'Clips' && <AdClips />}
      {tab === 'Résultats' && <AdResults />}
      {tab === 'Soutiens' && <AdSupporters />}
      {tab === 'Membres' && <AdMembers />}
    </div>
  )
}

function Saved({ on }: { on: boolean }) { return on ? <span className="ok">Enregistré ✓</span> : null }

function AdSchedule() {
  const { raw } = useSchedule()
  const blank = { title: '', when: '', kind: 'cast', channel: 'cbtv', casters: ['tkl', 'koka'] as CasterId[], link: '', repeat: '', duration: 120, desc: '' }
  const [f, setF] = useState(blank)
  const [ok, setOk] = useState('')
  const add = async () => {
    if (!f.title || !f.when) return setOk('Il faut un titre et une date.')
    await addDoc(collection(db!, 'schedule'), { ...f, duration: +f.duration || 120, when: Timestamp.fromDate(new Date(f.when)), source: 'app', announced: false })
    setF({ ...blank, channel: f.channel, casters: f.casters, kind: f.kind }); setOk('Ajouté ✓ Les abonnés sont prévenus à la prochaine synchro (1 min).')
  }
  const tog = (c: CasterId) => setF({ ...f, casters: f.casters.includes(c) ? f.casters.filter(x => x !== c) : [...f.casters, c] })
  const sorted = [...raw].sort((a, b) => a.when - b.when)
  return (
    <div className="card pad form">
      <h3>Ajouter un rendez-vous</h3>
      <F l="Titre"><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Finale RSL : Clem vs Serral" /></F>
      <div className="row2"><F l="Date et heure (première date si hebdo)"><input type="datetime-local" value={f.when} onChange={e => setF({ ...f, when: e.target.value })} /></F><F l="Durée (min)"><input type="number" value={f.duration} onChange={e => setF({ ...f, duration: +e.target.value })} /></F></div>
      <label className="chk"><input type="checkbox" checked={f.repeat === 'weekly'} onChange={e => setF({ ...f, repeat: e.target.checked ? 'weekly' : '' })} />Rendez-vous hebdomadaire (chaque semaine, même jour, même heure)</label>
      <div className="row2"><F l="Type"><select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="cast">Cast</option><option value="show">Émission régulière</option><option value="potes">Les Potes Casters</option><option value="event">Événement</option></select></F>
        <F l="Chaîne"><select value={f.channel} onChange={e => setF({ ...f, channel: e.target.value })}>{DEFAULT_SITE.channels.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></F></div>
      <div className="fld"><span>Casters</span><div className="chips">{(['tkl', 'funka', 'koka'] as CasterId[]).map(c => <button key={c} className={f.casters.includes(c) ? 'on' : ''} onClick={() => tog(c)}>{c.toUpperCase()}</button>)}</div></div>
      <F l="Lien infos (Liquipedia, tournoi, Discord…)"><input value={f.link} onChange={e => setF({ ...f, link: e.target.value })} placeholder="https://liquipedia.net/starcraft2/…" /></F>
      <F l="Description (facultatif)"><input value={f.desc} onChange={e => setF({ ...f, desc: e.target.value })} /></F>
      <button className="btn" onClick={add}>Ajouter à l'agenda</button>{ok ? <p className="note">{ok}</p> : null}
      <h3>Rendez-vous</h3>
      {sorted.length ? sorted.map(e => (
        <div key={e.id} className="arow"><span><b>{e.title}</b><small>{e.repeat === 'weekly' ? `Chaque ${new Date(e.when).toLocaleDateString('fr-FR', { weekday: 'long' })} à ${fmtWhen(e.when).time}` : `${fmtWhen(e.when).day} · ${fmtWhen(e.when).time}`} · {e.channel}{e.source && e.source !== 'app' ? ` · importé de ${e.source}` : ''}</small></span>
          <button className="mini" onClick={() => confirm('Supprimer ce rendez-vous ?') && deleteDoc(doc(db!, 'schedule', e.id))}>Supprimer</button></div>
      )) : <Empty>Rien de prévu.</Empty>}
    </div>
  )
}

function AdCagnotte() {
  const c = useCagnotte()
  const pages = useKofiPages()
  const [f, setF] = useState(c)
  const [ok, setOk] = useState(false)
  useEffect(() => setF(c), [c.title, c.raised, c.goal, c.donors, c.active])
  const save = async () => { await setDoc(doc(db!, 'public', 'cagnotte'), { ...f, goal: +f.goal, raised: +f.raised, donors: +f.donors, auto: f.auto !== false }); setOk(true) }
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
      <button className="btn" onClick={save}>Enregistrer</button> <Saved on={ok} />
      <KofiHook />
      <h4 className="lbl" style={{ marginTop: 22 }}>Pages Ko-fi trouvées automatiquement</h4>
      <p className="note">La synchro cherche les pages Ko-fi de la CBTV et du trio (réglages et descriptions des vidéos YouTube) toutes les 5 minutes. Dès qu'un objectif est en cours, la cagnotte s'affiche dans l'app ; elle disparaît quand l'objectif est retiré de Ko-fi.</p>
      {pages.length ? pages.map(p => (
        p.kind === 'commission' ? <Seats key={p.id} p={p} /> :
        <div key={p.id} className="arow"><div><b>{p.title || p.name || p.url}</b><small>{p.url.replace('https://', '')} · {p.active ? `objectif en cours : ${p.pct != null ? p.pct + ' % de ' : ''}${p.goal} €` : 'pas d\'objectif en cours'}{p.syncedAt ? ` · lu le ${new Date(p.syncedAt).toLocaleString('fr-FR')}` : ''}</small></div><a className="mini" href={p.url} target="_blank" rel="noopener">Ouvrir</a></div>
      )) : <p className="note">Aucune page lue pour l'instant.</p>}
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

function AdAnnonce() {
  const a = useAnnonce()
  const [f, setF] = useState(a)
  const [ok, setOk] = useState(false)
  useEffect(() => setF(a), [a.text, a.active])
  return (
    <div className="card pad form">
      <label className="chk"><input type="checkbox" checked={f.active} onChange={e => setF({ ...f, active: e.target.checked })} />Afficher le bandeau</label>
      <F l="Texte du bandeau"><input value={f.text} onChange={e => setF({ ...f, text: e.target.value })} placeholder="Ce soir 21h : finale RSL en direct !" /></F>
      <F l="Lien (optionnel)"><input value={f.link} onChange={e => setF({ ...f, link: e.target.value })} /></F>
      <button className="btn" onClick={async () => { await setDoc(doc(db!, 'public', 'annonce'), f); setOk(true) }}>Enregistrer</button> <Saved on={ok} />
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
  const L = (k: keyof SiteConfig['links'], l: string) => <F l={l}><input value={f.links[k]} onChange={e => setF({ ...f, links: { ...f.links, [k]: e.target.value } })} placeholder="https://…" /></F>
  const setC = (i: number, k: 'twitch' | 'youtube' | 'kofi' | 'x', v: string) => setF({ ...f, casters: f.casters.map((c, j) => (j === i ? { ...c, [k]: v } : c)) })
  const setCh = (i: number, k: 'twitch' | 'youtube' | 'soop', v: string) => setF({ ...f, channels: f.channels.map((c, j) => (j === i ? { ...c, [k]: v } : c)) })
  const save = async () => {
    await setDoc(doc(db!, 'config', 'site'), {
      links: f.links, potes: f.potes, vapidKey: f.vapidKey, oauth: f.oauth, discord: f.discord, aligulac: f.aligulac, series: f.series.filter(x => x.name && x.match),
      casters: f.casters.map(c => ({ id: c.id, twitch: c.twitch, youtube: c.youtube, kofi: c.kofi, x: c.x })),
      channels: f.channels.map(c => ({ id: c.id, twitch: c.twitch, youtube: c.youtube, soop: c.soop })),
    }, { merge: true })
    setOk(true)
  }
  return (
    <div className="card pad form">
      <h3>Liens de la CBTV</h3>
      {L('twitch', 'Twitch')}{L('youtube', 'YouTube')}{L('discord', 'Discord (invitation)')}{L('kofi', 'Ko-fi')}{L('x', 'X')}{L('instagram', 'Instagram')}{L('tiktok', 'TikTok')}
      <h3>Chaînes de live</h3>
      <p className="note">Twitch est joué en priorité. Si la chaîne est aussi en direct sur YouTube, le viewer peut basculer. SOOP : bouton vers la chaîne.</p>
      {f.channels.map((c, i) => (
        <div key={c.id} className="row4 r3">
          <b>{c.label}</b>
          <F l="Twitch (ex : iamtkl)"><input value={c.twitch} onChange={e => setCh(i, 'twitch', e.target.value)} /></F>
          <F l="YouTube (@…)"><input value={c.youtube} onChange={e => setCh(i, 'youtube', e.target.value)} /></F>
          <F l="SOOP (identifiant)"><input value={c.soop} onChange={e => setCh(i, 'soop', e.target.value)} /></F>
        </div>
      ))}
      <h3>Casters</h3>
      {f.casters.map((c, i) => (
        <div key={c.id} className="row4">
          <b>{c.name}</b>
          <F l="Twitch"><input value={c.twitch} onChange={e => setC(i, 'twitch', e.target.value)} /></F>
          <F l="YouTube (@…)"><input value={c.youtube} onChange={e => setC(i, 'youtube', e.target.value)} /></F>
          <F l="Ko-fi (lien)"><input value={c.kofi} onChange={e => setC(i, 'kofi', e.target.value)} /></F>
          <F l="X (lien)"><input value={c.x} onChange={e => setC(i, 'x', e.target.value)} /></F>
        </div>
      ))}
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
      <p className="note">Leurs résultats arrivent seuls dans l'onglet Résultats, et un prono « Joueur A / Joueur B » affiche le pronostic Aligulac puis propose le résultat à valider (clé dans le secret GitHub ALIGULAC_API_KEY).</p>
      <F l="Clé VAPID (Firebase > Cloud Messaging > Certificats push web)"><input value={f.vapidKey} onChange={e => setF({ ...f, vapidKey: e.target.value })} /></F>
      <button className="btn" onClick={save}>Enregistrer</button> <Saved on={ok} />
    </div>
  )
}
