import { initializeApp, type FirebaseApp } from 'firebase/app'
import { getFirestore, type Firestore } from 'firebase/firestore'
import { getAuth, type Auth } from 'firebase/auth'
import { firebaseConfig } from '../firebase-config'

// Sans configuration Firebase, l'app tourne en mode démo (données d'exemple).
export const PROTO = import.meta.env.VITE_PROTO === '1'
export const hasFirebase = !PROTO && Boolean(firebaseConfig.apiKey && firebaseConfig.projectId)

export const app: FirebaseApp | null = hasFirebase ? initializeApp(firebaseConfig) : null
export const db: Firestore | null = app ? getFirestore(app) : null
export const auth: Auth | null = app ? getAuth(app) : null
