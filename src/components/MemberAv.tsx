// Photo d'un membre dans les classements : la sienne vient du profil (toujours à jour),
// celle des autres du classement ; « avatar » = photo envoyée depuis l'appareil, lue dans avatars/{uid}.
import { useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'

const cache = new Map<string, Promise<string>>()
function useAvatarDoc(uid: string, on: boolean) {
  const [v, setV] = useState('')
  useEffect(() => {
    if (!on || !db) return
    if (!cache.has(uid)) cache.set(uid, getDoc(doc(db, 'avatars', uid)).then(s => String(s.get('img') || '')).catch(() => ''))
    let live = true
    cache.get(uid)!.then(x => { if (live) setV(x) })
    return () => { live = false }
  }, [uid, on])
  return v
}

export function useMember(p: { uid: string; name?: string; photo?: string }) {
  const { user, profile } = useAuth()
  const self = !!user && user.uid === p.uid
  const stored = useAvatarDoc(p.uid, !self && p.photo === 'avatar')
  return self ? { name: profile.name, photo: profile.photo } : { name: p.name || 'Membre', photo: p.photo === 'avatar' ? stored : p.photo || '' }
}

export function MemberAv({ p, fallback = 'span' }: { p: { uid: string; name?: string; photo?: string }; fallback?: 'span' | 'b' }) {
  const m = useMember(p)
  if (m.photo) return <img src={m.photo} alt="" referrerPolicy="no-referrer" />
  const L = (m.name || '?')[0].toUpperCase()
  return fallback === 'b' ? <b>{L}</b> : <span className="bav">{L}</span>
}
export function MemberName({ p }: { p: { uid: string; name?: string; photo?: string } }) { return <>{useMember(p).name}</> }
