// Bandeau du profil (Commu › Accueil) : photo et pseudo modifiables, import depuis Twitch, Google, X ou Discord
import { useEffect, useRef, useState } from 'react'
import { GoogleAuthProvider, linkWithPopup } from 'firebase/auth'
import { auth } from '../lib/firebase'
import { useAuth, authMsg, type Linked } from '../lib/auth'
import { useSite, DEMO } from '../lib/data'
import { useMyPoints, level, earnedBadges, BADGES } from '../lib/game'
import { finishConnect } from '../lib/connect'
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
  const [ask, setAsk] = useState<Src | ''>('')
  const [handle, setHandle] = useState('')
  const [last, setLast] = useState<Src | ''>('')
  const file = useRef<HTMLInputElement>(null)
  const acc = profile.prefs.accounts || {}
  const hs = (profile.prefs.handles || {}) as Partial<Record<Src, string>>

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
    setMsg(photo ? `Pseudo et photo repris de ${LBL[k]} ✓` : `Pseudo repris de ${LBL[k]} ✓`)
  }
  const fromProvider = (k: Src) => {
    const pid = PID[k]
    const pd = pid ? auth?.currentUser?.providerData.find(p => p.providerId === pid) : null
    return pd ? { name: pd.displayName, photo: pd.photoURL } : null
  }
  const linked = (k: Src): Linked | { name: string | null; avatar: string | null } | null | undefined =>
    k === 'twitch' || k === 'discord' ? acc[k] : (() => { const d = fromProvider(k); return d ? { name: d.name, avatar: d.photo } : null })()

  // Importer depuis son compte PERSO, sans aucun réglage côté admin :
  // Google : la connexion Google de l'app (fenêtre Google) ; Twitch, X, Discord : on donne son pseudo, l'app retrouve la photo publique
  const importFrom = async (k: Src) => {
    setMsg('')
    const l = linked(k)
    if (l && !DEMO) { setBusy(k); try { await take(k, { name: l.name, photo: l.avatar }) } finally { setBusy('') } return }
    // compte déjà donné une fois : on le reprend directement, sans retaper
    if (k !== 'google' && hs[k]) { setAsk(''); setLast(k); await lookup(k, hs[k]!); return }
    if (k !== 'google') { setAsk(ask === k ? '' : k); setHandle(''); return }
    setBusy(k)
    try {
      if (DEMO) { await take(k, { name: 'Max Dupont', photo: '/img/sc-protoss.jpg' }); return }
      const r = await linkWithPopup(auth!.currentUser!, new GoogleAuthProvider())
      const pd = r.user.providerData.find(p => p.providerId === 'google.com')
      await take(k, { name: pd?.displayName, photo: pd?.photoURL })
    } catch (e) {
      const c = (e as { code?: string }).code
      setMsg(c === 'auth/credential-already-in-use' ? 'Ce compte Google sert déjà à un autre compte CBTV : connecte-toi avec lui, ou choisis ta photo depuis ton appareil.' : authMsg(e))
    } finally { setBusy('') }
  }
  const lookup = async (k: Src, raw: string) => {
    const h = raw.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?(twitch\.tv|x\.com|twitter\.com)\//i, '').split(/[/?#\s]/)[0]
    if (!h) return
    setBusy(k); setMsg('')
    // le pseudo tapé est gardé sur le compte : on le retrouve la prochaine fois
    if (k !== 'google' && hs[k] !== h) saveProfile({ handles: { ...hs, [k]: h } }).catch(() => {})
    try {
      if (k === 'twitch') {
        if (!/^\w{3,25}$/.test(h)) { setMsg('Ce pseudo Twitch n\'a pas l\'air valide.'); return }
        // DecAPI (déjà utilisé pour le statut des lives) : renvoie l'adresse de la photo de profil Twitch
        const av = await fetch(`https://decapi.me/twitch/avatar/${h}`, { cache: 'no-store' }).then(r => r.ok ? r.text() : '').then(t => t.trim()).catch(() => '')
        if (!/^https:\/\/static-cdn\.jtvnw\.net\//.test(av)) { setMsg(`Pas de compte Twitch « ${h} » trouvé. Vérifie le pseudo.`); return }
        await take(k, { name: h, photo: av })
      } else if (k === 'x') {
        if (!/^\w{1,15}$/.test(h)) { setMsg('Ce @ n\'a pas l\'air valide.'); return }
        const url = `https://unavatar.io/x/${h}?fallback=false`
        const ok = await new Promise<boolean>(res => { const i = new Image(); const t = setTimeout(() => res(false), 8000); i.onload = () => { clearTimeout(t); res(i.naturalWidth > 1) }; i.onerror = () => { clearTimeout(t); res(false) }; i.src = url })
        await take(k, { name: h, photo: ok ? url : '' })
        if (!ok) setMsg('Pseudo repris. La photo X n\'a pas pu être récupérée : choisis-la depuis ton appareil (appareil photo sur ta photo).')
      } else {
        await take(k, { name: h.slice(0, 24) })
        setMsg('Pseudo repris. Discord ne montre pas les photos sans connexion : choisis-la depuis ton appareil (appareil photo sur ta photo).')
      }
      setAsk('')
    } finally { setBusy('') }
  }
  const pickFile = async (f?: File) => {
    if (!f) return
    try { await saveProfile({ avatar: await squash(f) }); setMsg('Photo mise à jour ✓') } catch { setMsg('Cette image ne passe pas, essaie un JPG ou un PNG.') }
  }
  const saveName = async () => { const n = name.trim().slice(0, 24); if (n) { await saveProfile({ pseudo: n }); setMsg('Pseudo enregistré ✓') } setEdit(false) }
  const srcs: Src[] = ['twitch', 'google', 'x', 'discord']
  const gmail = auth?.currentUser?.providerData.find(p => p.providerId === 'google.com')?.displayName || (DEMO ? 'Max Dupont' : '')
  const PH: Partial<Record<Src, string>> = { twitch: 'Ton pseudo Twitch (ex. tkl_sc2)', x: 'Ton @ sur X', discord: 'Ton pseudo Discord' }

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
              <button key={k} className={'pim ' + k + (on ? ' on' : '') + (ask === k ? ' sel' : '')} onClick={() => importFrom(k)} disabled={!!busy} title={`Reprendre pseudo et photo de mon compte ${LBL[k]}`} aria-expanded={k !== 'google' ? ask === k : undefined}>
                {k === 'google' ? <GoogleG /> : <BrandIcon k={k} />}<span>{LBL[k]}</span>{(k === 'google' ? gmail : hs[k]) ? <small className="pimh">{k === 'x' ? '@' : ''}{k === 'google' ? gmail : hs[k]}</small> : null}{on ? <i className="pok" aria-label="relié" /> : null}
              </button>
            )
          })}
        </div>
      {ask ? (
        <form className="pask" onSubmit={e => { e.preventDefault(); lookup(ask, handle) }}>
          <label><span>{ask === 'discord' ? 'Ton pseudo Discord' : `Ton compte ${LBL[ask]} perso`}</span>
            <input value={handle} onChange={e => setHandle(e.target.value)} placeholder={PH[ask]} autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={60} /></label>
          <button className="btn" type="submit" disabled={!handle.trim() || !!busy}>{busy ? 'Recherche…' : 'Reprendre'}</button>
          <button className="mini" type="button" onClick={() => setAsk('')}>Annuler</button>
        </form>
      ) : null}
      {msg ? <p className="pmsg" role="status">{msg}{last && !ask && hs[last] ? <button className="pchg" onClick={() => { setAsk(last); setHandle(hs[last] || ''); setMsg('') }}>Pas le bon compte ? Changer</button> : null}</p> : null}
    </div>
  )
}
