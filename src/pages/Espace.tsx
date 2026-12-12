import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { DEMO, useProfiles, useSite, useTwitchBios, type Profile } from '../lib/data'
import { UNIVERSES, type UniId } from '../lib/config'
import { AnnonceManager } from '../components/Annonces'
import { Empty, Section } from '../components/UI'

const F = ({ l, children }: { l: string; children: ReactNode }) => <label className="fld"><span>{l}</span>{children}</label>
const FIELDS: [keyof Profile, string, string][] = [
  ['twitch', 'Twitch (identifiant)', 'iamtkl'],
  ['youtube', 'YouTube (@chaîne ou lien)', '@iamtkl'],
  ['soop', 'SOOP (identifiant)', 'iamtkl'],
  ['x', 'X (lien)', 'https://x.com/…'],
  ['instagram', 'Instagram (lien)', 'https://instagram.com/…'],
  ['tiktok', 'TikTok (lien)', 'https://tiktok.com/@…'],
  ['discord', 'Discord (invitation)', 'https://discord.gg/…'],
  ['kofi', 'Ko-fi (lien)', 'https://ko-fi.com/…'],
]

// Espace d'un caster : son profil (photo, bio, liens) et ses annonces. Adresses : /espace/profil · /espace/annonces
export default function Espace() {
  const { user, caster, ready } = useAuth()
  const { tab } = useParams()
  const nav = useNavigate()
  const site = useSite()
  const me = site.casters.find(c => c.id === caster)
  const prof = useProfiles()
  const tw = useTwitchBios()
  const [f, setF] = useState<Profile>({})
  const [ok, setOk] = useState('')
  useEffect(() => { if (me) setF({ name: me.name, photo: me.photo, role: me.role, bio: prof[me.id]?.bio || '', twitch: me.twitch, youtube: me.youtube, soop: site.channels.find(c => c.id === me.id)?.soop || me.soop || '', x: me.x, instagram: me.instagram || '', tiktok: me.tiktok || '', discord: me.discord, kofi: me.kofi }) }, [me?.id])
  if (!ready) return <div className="page"><Empty>Chargement…</Empty></div>
  if (!user) return <Navigate to="/compte?next=/espace" replace />
  if (!caster || !me) return (
    <div className="page"><h1 className="ti">Espace caster</h1>
      <div className="card pad"><p>Ce compte n'est pas encore relié à une chaîne. Demande à l'équipe de le relier dans Admin &gt; Comptes casters.</p>
        <button className="mini" onClick={() => navigator.clipboard?.writeText(user.uid)}>Copier mon identifiant</button></div>
    </div>
  )
  const t = tab === 'annonces' ? 'annonces' : 'profil'
  const save = async () => {
    const data = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v || '').trim().slice(0, k === 'bio' ? 400 : 200)]))
    if (db && !DEMO) await setDoc(doc(db, 'profiles', me.id), { ...data, updatedAt: serverTimestamp() }, { merge: true })
    setOk('Profil enregistré ✓'); setTimeout(() => setOk(''), 2500)
  }
  return (
    <div className={'page espace u-' + me.id}>
      <header className="ehead">
        <img src={f.photo || me.photo} alt="" />
        <div><small>Mon espace caster</small><h1 className="ti">{UNIVERSES[me.id as UniId].name}</h1></div>
        <Link className="mini" to={`/caster/${me.id}`}>Voir ma page</Link>
      </header>
      <div className="seg" role="tablist">
        {([['profil', 'Profil et liens'], ['annonces', 'Annonces']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={t === k} className={t === k ? 'on' : ''} onClick={() => nav('/espace/' + k, { replace: true })}>{l}</button>)}
      </div>
      {t === 'profil' ? (
        <Section title="Profil">
          <div className="card pad form">
            <F l="Nom affiché"><input value={f.name || ''} maxLength={40} onChange={e => setF({ ...f, name: e.target.value })} /></F>
            <F l="Photo (lien d'image, carrée de préférence)"><input value={f.photo || ''} onChange={e => setF({ ...f, photo: e.target.value })} placeholder="https://…" /></F>
            <F l="Accroche (sous le nom)"><input value={f.role || ''} maxLength={80} onChange={e => setF({ ...f, role: e.target.value })} /></F>
            <F l="Présentation (400 caractères max) · vide = ta bio Twitch"><textarea rows={4} value={f.bio || ''} maxLength={400} placeholder={tw[me.id] || me.bio} onChange={e => setF({ ...f, bio: e.target.value })} /></F>
            <h4 className="cap">Liens</h4>
            {FIELDS.map(([k, l, ph]) => <F key={k} l={l}><input value={(f[k] as string) || ''} placeholder={ph} onChange={e => setF({ ...f, [k]: e.target.value })} /></F>)}
            <div className="row"><button className="btn" onClick={save}>Enregistrer</button>{ok ? <span className="ok">{ok}</span> : null}</div>
            <p className="note">Tout s'affiche sur ta page et dans l'app dès l'enregistrement. Le Ko-fi est lu par la synchro : tes objectifs et tips apparaissent dans les cagnottes, à ta couleur.</p>
          </div>
        </Section>
      ) : (
        <Section title="Mes annonces">
          <AnnonceManager allowed={['cbtv', me.id]} by={me.id} />
        </Section>
      )}
    </div>
  )
}
