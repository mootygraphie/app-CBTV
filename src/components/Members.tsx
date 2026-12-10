import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth, authMsg } from '../lib/auth'
import { hasFirebase } from '../lib/firebase'

export const PERKS = [
  ['Le chat en direct', 'Discute avec le trio et la commu pendant les lives.'],
  ['Sondages', 'Vote pour les pronos et les débats de la commu.'],
  ['Questions aux Potes Casters', 'Les meilleures sont lues pendant l\'épisode.'],
  ['Alertes de live', 'Une notification dès qu\'un des trois lance son stream.'],
  ['Ma liste', 'Garde des vidéos de côté pour plus tard, sur tous tes appareils.'],
] as const

// Encart affiché aux visiteurs à la place d'une fonction réservée aux membres.
export function MembersOnly({ what, compact }: { what: string; compact?: boolean }) {
  const { pathname } = useLocation()
  return (
    <div className={'card lock' + (compact ? ' compact' : '')}>
      <span className="lki" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg></span>
      <div><b>{what}</b><small>Réservé aux membres. C'est gratuit et ça prend 10 secondes.</small></div>
      <Link className="btn" to={`/compte?next=${encodeURIComponent(pathname)}`}>Se connecter</Link>
    </div>
  )
}

export function LoginPanel({ onDone }: { onDone?: () => void }) {
  const { login, loginEmail, resetPw } = useAuth()
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [name, setName] = useState('')
  const [msg, setMsg] = useState<{ t: 'ok' | 'err'; m: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (f: () => Promise<void>, ok?: string) => {
    setBusy(true); setMsg(null)
    try { await f(); if (ok) setMsg({ t: 'ok', m: ok }); else onDone?.() } catch (e) { setMsg({ t: 'err', m: authMsg(e) }) }
    setBusy(false)
  }
  return (
    <div className="login">
      <div className="card lpanel">
        <h2>{mode === 'up' ? 'Créer mon compte' : mode === 'reset' ? 'Mot de passe oublié' : 'Connexion'}</h2>
        <p className="lsub">Tout le contenu reste en accès libre. Le compte débloque le chat, les votes et tes alertes.</p>
        {mode !== 'reset' && (<>
          <button className="btn gbtn" onClick={() => run(login)} disabled={busy}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z" /><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z" /><path fill="#FBBC05" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2z" /><path fill="#EA4335" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 6 12 6z" /></svg>
            Continuer avec Google
          </button>
          <div className="or"><span>ou par e-mail</span></div>
        </>)}
        <form onSubmit={e => { e.preventDefault(); if (mode === 'reset') run(() => resetPw(email), 'E-mail envoyé : suis le lien pour choisir un nouveau mot de passe.'); else run(() => loginEmail(email, pw, mode === 'up' ? name : undefined)) }}>
          {mode === 'up' && <label className="fld"><span>Pseudo</span><input value={name} onChange={e => setName(e.target.value)} required maxLength={30} autoComplete="nickname" /></label>}
          <label className="fld"><span>E-mail</span><input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" /></label>
          {mode !== 'reset' && <label className="fld"><span>Mot de passe</span><input type="password" value={pw} onChange={e => setPw(e.target.value)} required minLength={6} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} /></label>}
          <button className="btn" type="submit" disabled={busy}>{mode === 'up' ? 'Créer mon compte' : mode === 'reset' ? 'Recevoir le lien' : 'Se connecter'}</button>
        </form>
        {msg ? <p className={msg.t}>{msg.m}</p> : null}
        <div className="lswitch">
          {mode === 'in' ? <><button onClick={() => setMode('up')}>Créer un compte</button><button onClick={() => setMode('reset')}>Mot de passe oublié</button></>
            : <button onClick={() => setMode('in')}>‹ J'ai déjà un compte</button>}
        </div>
        {!hasFirebase ? <p className="fine">Démo : la connexion est simulée, rien n'est envoyé.</p> : null}
      </div>
      <div className="perks">
        <h3>Avec un compte</h3>
        {PERKS.map(([t, d]) => <div key={t} className="perk"><i className="led on" /><div><b>{t}</b><small>{d}</small></div></div>)}
      </div>
    </div>
  )
}
