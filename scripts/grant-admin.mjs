// Donne le rôle admin à un compte existant, repéré par l'empreinte SHA-256 de son e-mail
// (l'e-mail n'apparaît jamais en clair dans le dépôt ni dans les journaux GitHub).
// Usage : Actions > « Ajouter un admin » > empreinte = sha256(email en minuscules)
import { createHash } from 'node:crypto'
import { initializeApp, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'

const want = (process.env.EMAIL_SHA256 || '').trim().toLowerCase()
if (!/^[0-9a-f]{64}$/.test(want)) { console.log('Empreinte invalide.'); process.exit(1) }
initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) })
const db = getFirestore()
let token, found = 0
do {
  const page = await getAuth().listUsers(1000, token)
  for (const u of page.users) {
    if (!u.email) continue
    if (createHash('sha256').update(u.email.trim().toLowerCase()).digest('hex') !== want) continue
    await db.doc(`admins/${u.uid}`).set({ role: 'admin', since: FieldValue.serverTimestamp() }, { merge: true })
    found++
  }
  token = page.pageToken
} while (token)
console.log(found ? `Admin ajouté (${found} compte).` : "Aucun compte avec cet e-mail : connecte-toi d'abord une fois sur l'app.")
process.exit(found ? 0 : 1)
