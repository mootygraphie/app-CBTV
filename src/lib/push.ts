import { getMessaging, getToken, isSupported } from 'firebase/messaging'
import { doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore'
import { app, db } from './firebase'

const KEY = 'cbtv-push-token'
export const pushToken = () => localStorage.getItem(KEY)

export async function pushAvailable() {
  return Boolean(app && 'Notification' in window && 'serviceWorker' in navigator && (await isSupported().catch(() => false)))
}

// Active les notifications : le token est stocké, la synchro lui envoie les alertes choisies (topics).
export async function enablePush(vapidKey: string, uid?: string, topics: string[] = ['live']) {
  topics = [...(topics.includes('-boosters') ? [] : ['boosters']), ...topics.filter(x => x !== '-boosters')].slice(0, 20)
  if (!app || !db) throw new Error('Firebase non configuré')
  if (!vapidKey) throw new Error('Clé VAPID manquante (Admin > Réglages)')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Notifications refusées dans le navigateur')
  const reg = await navigator.serviceWorker.ready
  const token = await getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration: reg })
  await setDoc(doc(db, 'pushTokens', token), { token, uid: uid || null, topics, subscribed: false, createdAt: serverTimestamp() })
  localStorage.setItem(KEY, token)
  return token
}
export async function disablePush() {
  const t = pushToken()
  if (t && db) await deleteDoc(doc(db, 'pushTokens', t)).catch(() => {})
  localStorage.removeItem(KEY)
}
// Choix des chaînes suivies : la synchro n'envoie à l'appareil que ce qu'il a choisi
// (un appareil = un compte à la fois : à chaque changement de compte, il reçoit les notifications du compte connecté)
let lastSig = ''
let lastData: Record<string, unknown> | null = null
export async function setPushTopics(topics: string[], uid?: string | null) {
  const t = pushToken()
  if (!t || !db) return
  const data: Record<string, unknown> = { token: t, topics: ['live', ...(topics.includes('-boosters') ? [] : ['boosters']), ...topics.filter(x => x !== 'live' && x !== '-boosters')].slice(0, 20), subscribed: false }
  if (uid !== undefined) data.uid = uid
  const sig = JSON.stringify(data)
  if (sig === lastSig) return
  lastSig = sig
  lastData = data
  await setDoc(doc(db, 'pushTokens', t), data, { merge: true })
  // points d'abonnement : notifications activées pour un compte (CBTV, TKL, FunKa, Koka), une seule fois par compte
  if (uid) for (const c of ['cbtv', 'tkl', 'funka', 'koka']) {
    if (!topics.some(x => x.endsWith('_' + c))) continue
    const k = `cbtv-sub:${uid}_${c}`
    if (localStorage.getItem(k)) continue
    localStorage.setItem(k, '1')
    setDoc(doc(db, 'subs', `${uid}_${c}`), { uid, c, at: serverTimestamp() }).catch(() => {})
  }
}
// À l'ouverture de l'app : le jeton d'un appareil peut changer, et l'autorisation peut avoir été retirée dans le navigateur.
// On remet l'inscription à jour, pour que le bouton « activé » dise vrai.
export async function refreshPush(vapidKey: string) {
  const old = pushToken()
  if (!old || !app || !db || !vapidKey || !(await pushAvailable())) return
  if (Notification.permission !== 'granted') return disablePush()
  const reg = await navigator.serviceWorker.ready
  const token = await getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration: reg })
  if (!token || token === old || pushToken() !== old) return
  localStorage.setItem(KEY, token)
  lastSig = ''
  if (lastData) await setDoc(doc(db, 'pushTokens', token), { ...lastData, token }, { merge: true })
  await deleteDoc(doc(db, 'pushTokens', old)).catch(() => {})
}
