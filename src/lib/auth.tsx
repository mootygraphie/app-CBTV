import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, updateProfile,
} from 'firebase/auth'
import { arrayRemove, arrayUnion, deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore'
import { onSnapshot, track } from './boot'
import { auth, db } from './firebase'
import type { Video } from './data'

export type Member = { uid: string; displayName: string | null; email: string | null; photoURL: string | null }
type Ctx = {
  user: Member | null; admin: boolean; ready: boolean
  // compte caster : la chaîne qu'il gère (attribuée par l'équipe dans Admin > Équipe)
  caster: string | null
  login: () => Promise<void>
  loginEmail: (email: string, pw: string, create?: string) => Promise<void>
  resetPw: (email: string) => Promise<void>
  logout: () => Promise<void>
  saved: Video[]; toggleSave: (v: Video) => void
  // profil affiché partout : pseudo et photo choisis dans Commu › Accueil, sinon ceux du compte
  profile: { name: string; photo: string; prefs: Prefs }
  saveProfile: (d: Partial<Prefs>) => Promise<void>
}
export type Linked = { name: string; login?: string; avatar?: string; sub?: string | null; follow?: string | null; at: number }
export type Prefs = { pseudo?: string; avatar?: string; handles?: { twitch?: string; x?: string; discord?: string }; hidden?: boolean; accounts?: { twitch?: Linked | null; discord?: Linked | null }; topics?: string[] }
const AuthCtx = createContext<Ctx>(null as unknown as Ctx)
const DEMO_KEY = 'cbtv-demo-user', SAVE_KEY = 'cbtv-demo-saved', PREFS_KEY = 'cbtv-demo-prefs'

const ERR: Record<string, string> = {
  'auth/invalid-credential': 'E-mail ou mot de passe incorrect.',
  'auth/email-already-in-use': 'Un compte existe déjà avec cet e-mail.',
  'auth/weak-password': 'Mot de passe trop court (6 caractères minimum).',
  'auth/invalid-email': 'Adresse e-mail invalide.',
  'auth/too-many-requests': 'Trop d\'essais, réessaie dans quelques minutes.',
  'auth/popup-closed-by-user': 'Fenêtre Google fermée avant la fin.',
  'auth/cancelled-popup-request': 'Fenêtre Google fermée avant la fin.',
  'auth/unauthorized-domain': 'Ce domaine n\'est pas autorisé dans Firebase (Authentication > Paramètres).',
  'auth/operation-not-allowed': 'Ce mode de connexion n\'est pas activé dans Firebase.',
  'auth/network-request-failed': 'Problème de réseau, réessaie.',
}
export const authMsg = (e: unknown) => ERR[(e as { code?: string }).code || ''] || `Connexion impossible (${(e as { code?: string }).code || 'erreur inconnue'}).`

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Member | null>(() => (!auth && localStorage.getItem(DEMO_KEY) ? JSON.parse(localStorage.getItem(DEMO_KEY)!) : null))
  const [admin, setAdmin] = useState(false)
  const [caster, setCaster] = useState<string | null>(null)
  const [ready, setReady] = useState(!auth)
  const [saved, setSaved] = useState<Video[]>(() => (!auth ? JSON.parse(localStorage.getItem(SAVE_KEY) || '[]') : []))
  const [prefs, setPrefs] = useState<Prefs>(() => (!auth ? JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') : {}))
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs

  useEffect(() => {
    if (!auth) return
    const end = track()
    const off = onAuthStateChanged(auth, async u => {
      // changement de compte : rien de l'ancien compte ne reste (admin compris) le temps de vérifier le nouveau
      setAdmin(false); setSaved([])
      setUser(u ? { uid: u.uid, displayName: u.displayName, email: u.email, photoURL: u.photoURL } : null)
      const isAdmin = u && db ? (await getDoc(doc(db, 'admins', u.uid)).catch(() => null))?.exists() ?? false : false
      if (auth!.currentUser?.uid === u?.uid) setAdmin(isAdmin)
      setReady(true); end()
    })
    return () => { end(); off() }
  }, [])
  useEffect(() => {
    if (!user) { setCaster(null); return }
    if (!db) { setCaster('tkl'); return } // démo : le compte de démo gère l'espace de TKL
    return onSnapshot(doc(db, 'staff', user.uid), s => setCaster((s.get('caster') as string) || null), () => setCaster(null))
  }, [user?.uid])
  // « Ma liste » : synchronisée sur le compte
  useEffect(() => {
    if (!db || !user) { if (auth) { setSaved([]); setPrefs({}) } return }
    return onSnapshot(doc(db, 'users', user.uid), s => { setSaved((s.get('saved') as Video[]) || []); setPrefs((s.data() || {}) as Prefs) }, () => {})
  }, [user?.uid])

  const demoLogin = (name = 'Max_Zergling', email = 'demo@cbtv.fr') => {
    const m = { uid: 'demo', displayName: name, email, photoURL: null }
    localStorage.setItem(DEMO_KEY, JSON.stringify(m)); setUser(m)
  }
  const login = async () => {
    if (!auth) return demoLogin()
    const p = new GoogleAuthProvider()
    try { await signInWithPopup(auth, p) }
    catch (e) { if ((e as { code?: string }).code === 'auth/popup-blocked') await signInWithRedirect(auth, p); else throw e }
  }
  const loginEmail = async (email: string, pw: string, create?: string) => {
    if (!auth) return demoLogin(create || email.split('@')[0], email)
    if (create !== undefined) {
      const c = await createUserWithEmailAndPassword(auth, email, pw)
      if (create) { await updateProfile(c.user, { displayName: create }); setUser(u => (u ? { ...u, displayName: create } : u)) }
    } else await signInWithEmailAndPassword(auth, email, pw)
  }
  const resetPw = async (email: string) => { if (auth) await sendPasswordResetEmail(auth, email) }
  const logout = async () => { if (auth) await signOut(auth); else { localStorage.removeItem(DEMO_KEY); setUser(null) } }
  const toggleSave = (v: Video) => {
    if (!user) return
    const has = saved.some(s => s.id === v.id)
    const lite = { id: v.id, title: v.title, source: v.source, published: v.published, thumb: v.thumb }
    if (!db) {
      const n = has ? saved.filter(s => s.id !== v.id) : [lite, ...saved]
      localStorage.setItem(SAVE_KEY, JSON.stringify(n)); setSaved(n); return
    }
    const cur = saved.find(s => s.id === v.id)
    setDoc(doc(db, 'users', user.uid), { saved: has ? arrayRemove(cur) : arrayUnion(lite) }, { merge: true })
  }
  const saveProfile = async (d: Partial<Prefs>) => {
    if (!user) return
    // fusion sur la dernière valeur connue : deux enregistrements rapprochés ne s'écrasent pas
    const cur = prefsRef.current
    const n = { ...cur, ...d, accounts: d.accounts ? { ...cur.accounts, ...d.accounts } : cur.accounts }
    prefsRef.current = n; setPrefs(n)
    if (!db) { localStorage.setItem(PREFS_KEY, JSON.stringify(n)); return }
    await setDoc(doc(db, 'users', user.uid), d, { merge: true })
    // photo envoyée depuis l'appareil : copie publique (lisible par tous) pour le classement
    if ('avatar' in d) {
      const r = doc(db, 'avatars', user.uid)
      if (d.avatar?.startsWith('data:')) await setDoc(r, { img: d.avatar }).catch(() => {})
      else await deleteDoc(r).catch(() => {})
    }
  }
  // photos envoyées avant l'arrivée de avatars/{uid} : on recopie une fois par session
  const av = prefs.avatar
  useEffect(() => { if (db && user && av?.startsWith('data:')) setDoc(doc(db, 'avatars', user.uid), { img: av }).catch(() => {}) }, [user?.uid, !!av])
  const profile = { name: prefs.pseudo || user?.displayName || 'Membre CBTV', photo: prefs.avatar || user?.photoURL || '', prefs }
  return <AuthCtx.Provider value={{ user, admin, caster, ready, login, loginEmail, resetPw, logout, saved, toggleSave, profile, saveProfile }}>{children}</AuthCtx.Provider>
}
export const useAuth = () => useContext(AuthCtx)
