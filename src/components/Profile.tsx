// Bandeau du profil (Commu › Accueil) : photo et pseudo modifiables, import depuis Twitch, Google, X ou Discord
import { useEffect, useRef, useState } from 'react'
import { GoogleAuthProvider, TwitterAuthProvider, linkWithPopup, type AuthProvider } from 'firebase/auth'
import { auth } from '../lib/firebase'
import { useAuth, authMsg, type Linked } from '../lib/auth'
import { useSite, DEMO } from '../lib/data'
import { useMyPoints, level, earnedBadges, BADGES } from '../lib/game'
import { startConnect, finishConnect } from '../lib/connect'
import { BrandIcon } from './Icons'

type Src = 'twitch' | 'google' | 'x' | 'discord'
const LBL: Record<Src, string> = { twitch: 'Twitch', google: 'Google', x: 'X', discord: 'Discord' }
const PID: Partial<Record<Src, string>> = { google: 'google.com', x: 'twitter.com' }
const AFTER = 'cbtv-import-after'
export const GoogleG = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z" /><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z" /><path fill="#FBBC05" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2z" /><path fill="#EA4335" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 6 12 6z" /></svg>
const ICam = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
const IPen = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg>

// photo choisie sur l'appareil : recadrée en carré, 160 px, gardée sur le compte
function squash(f: File): Promise<string> {
  return new Promise((ok, ko) => {
    const img = new Image(), url = URL.createObjectURL(f)
    img.onload = () => {
      const n = 160, c = document.createElement('canvas'); c.width = c.height = n
      const s = Math.min(img.width, img.height)
      c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, n, n)
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('Image illisible')) }
    img.src = url
  })
}

export default function ProfileHead() {
  const { user, admin, caster, profile, saveProfile } = useAuth()
  const site = useSite()
  const me = useMyPoints(user?.uid)
  const [edit, setEdit] = useState(false)
  const [name, setName] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState<Src | ''>('')
  const file = useRef<HTMLInputElement>(null)
  const acc = profile.prefs.accounts || {}

  // retour de Twitch ou Discord (relier le compte), puis import si c'était demandé
  useEffect(() => {
    if (!user || !location.hash.includes('access_token')) return
    finishConnect(site.oauth, site.channels.find(c => c.id === 'cbtv')?.twitch || '', user.uid)
      .then(async r => {
        if (!r) return
        await saveProfile({ accounts: { [r.provider]: r.data } })
        if (sessionStorage.getItem(AFTER) === r.provider) await take(r.provider, { name: r.data.name, photo: r.data.avatar || '' })
        else setMsg(`Compte ${LBL[r.provider]} relié ✓`)
        sessionStorage.removeItem(AFTER)
      })
      .catch(e => setMsg((e as Error).message))
  }, [user?.uid, site.oauth.twitch])

  if (!user) return null
  const lv = level(me?.total || 0)

  const take = async (k: Src, d: { name?: string | null; photo?: string | null }) => {
    const photo = (d.photo || '').replace('_normal.', '_400x400.')
    await saveProfile({ ...(d.name ? { pseudo: d.name.slice(0, 24) } : {}), ...(photo ? { avatar: photo } : {}) })
    setMsg(`Pseudo${photo ? ' et photo' : ''} importés depuis ${LBL[k]} ✓`)
  }
  const fromProvider = (k: Src) => {
    const pid = PID[k]
    const pd = pid ? auth?.currentUser?.providerData.find(p => p.providerId === pid) : null
    return pd ? { name: pd.displayName, photo: pd.photoURL } : null
  }
  const linked = (k: Src): Linked | { name: string | null; avatar: string | null } | null | undefined =>
    k === 'twitch' || k === 'discord' ? acc[k] : (() => { const d = fromProvider(k); return d ? { name: d.name, avatar: d.photo } : null })()

  const importFrom = async (k: Src) => {
    setMsg(''); setBusy(k)
    try {
      if (DEMO) { await take(k, { name: { twitch: 'MaxZergling_TV', google: 'Max Dupont', x: 'MaxZerg', discord: 'max.zerg' }[k], photo: '/img/sc-protoss.jpg' }); return }
      const l = linked(k)
      if (l) { await take(k, { name: l.name, photo: l.avatar }); return }
      if (k === 'twitch' || k === 'discord') {
        const cid = site.oauth[k]
        if (!cid) { setMsg(`La liaison ${LBL[k]} n'est pas encore configurée (Admin › Réglages).`); return }
        sessionStorage.setItem(AFTER, k); startConnect(k, cid, user.uid); return
      }
      const prov: AuthProvider = k === 'google' ? new GoogleAuthProvider() : new TwitterAuthProvider()
      const r = await linkWithPopup(auth!.currentUser!, prov)
      const pd = r.user.providerData.find(p => p.providerId === PID[k])
      await take(k, { name: pd?.displayName, photo: pd?.photoURL })
    } catch (e) {
      const c = (e as { code?: string }).code
      setMsg(c === 'auth/credential-already-in-use' ? `Ce compte ${LBL[k]} est déjà utilisé par un autre compte CBTV.` : c === 'auth/operation-not-allowed' ? `La connexion ${LBL[k]} n'est pas encore activée sur l'app.` : authMsg(e))
    } finally { setBusy('') }
  }
  const pickFile = async (f?: File) => {
    if (!f) return
    try { await saveProfile({ avatar: await squash(f) }); setMsg('Photo mise à jour ✓') } catch { setMsg('Cette image ne passe pas, essaie un JPG ou un PNG.') }
  }
  const saveName = async () => { const n = name.trim().slice(0, 24); if (n) { await saveProfile({ pseudo: n }); setMsg('Pseudo enregistré ✓') } setEdit(false) }
  const srcs: Src[] = ['twitch', 'google', 'x', ...(site.oauth.discord || DEMO ? ['discord' as Src] : [])]

  return (
    <div className="card prof prof2">
      <span className="pbg fduo u-cbtv" aria-hidden="true"><i className="dph" style={{ backgroundImage: 'url(/img/v-rsl.jpg)' }} /><i className="dtn" /><i className="dsh" /><i className="dgr" /></span>
      <div className="phead">
        <button className="pavw" onClick={() => file.current?.click()} aria-label="Changer ma photo" title="Changer ma photo">
          {profile.photo ? <img src={profile.photo} alt="" referrerPolicy="no-referrer" /> : <span className="pav">{profile.name[0]?.toUpperCase() || '?'}</span>}
          <i className="pcam"><ICam /></i>
        </button>
        <input ref={file} type="file" accept="image/*" hidden onChange={e => { pickFile(e.target.files?.[0]); e.target.value = '' }} />
        <div className="pid">
          {edit ? (
            <form className="pname ed" onSubmit={e => { e.preventDefault(); saveName() }}>
              <input value={name} onChange={e => setName(e.target.value)} maxLength={24} autoFocus aria-label="Pseudo" />
              <button className="mini" type="submit">OK</button><button className="mini" type="button" onClick={() => setEdit(false)}>Annuler</button>
            </form>
          ) : <button className="pname" onClick={() => { setName(profile.name); setEdit(true) }} title="Changer mon pseudo"><b>{profile.name}</b><IPen /></button>}
          <small className="plvl">Niv. {lv.n} · {lv.title} · {(me?.total || 0).toLocaleString('fr-FR')} pts</small>
          <span className="bdgs"><em className="mb">Membre</em>{admin ? <em>Équipe</em> : null}{caster ? <em>Caster</em> : null}{acc.twitch?.sub ? <em>Sub Twitch</em> : null}{earnedBadges(me).map(k => <em key={k} title={BADGES[k].desc}>{BADGES[k].label}</em>)}</span>
        </div>
      </div>
      <div className="pprog">
        <span className="plv"><i style={{ width: lv.pct + '%' }} /></span>
        <small className="plvt">{lv.next ? `Plus que ${lv.toNext.toLocaleString('fr-FR')} pts avant « ${lv.next} »` : 'Niveau maximum !'}</small>
      </div>
      <div className="pimp">
          <small>Reprendre pseudo et photo de :</small>
          {srcs.map(k => {
            const on = !!linked(k)
            return (
              <button key={k} className={'pim ' + k + (on ? ' on' : '')} onClick={() => importFrom(k)} disabled={!!busy} title={on ? `Importer depuis ${LBL[k]}` : `Relier ${LBL[k]} puis importer`}>
                {k === 'google' ? <GoogleG /> : <BrandIcon k={k} />}<span>{LBL[k]}</span>{on ? <i className="pok" aria-label="relié" /> : null}
              </button>
            )
          })}
        </div>
      {msg ? <p className="pmsg" role="status">{msg}</p> : null}
    </div>
  )
}
