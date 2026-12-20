// Photo d'un membre dans les classements : la sienne vient du profil (toujours à jour),
// celle des autres du classement ; « avatar » = photo envoyée depuis l'appareil, lue dans avatars/{uid}.
import { useEffect, useState, type ReactNode } from 'react'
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
  const L = (m.name || '?')[0].toUpperCase()
  return <Pic src={m.photo} fb={fallback === 'b' ? <b>{L}</b> : <span className="bav">{L}</span>} />
}
export function MemberName({ p }: { p: { uid: string; name?: string; photo?: string } }) { return <>{useMember(p).name}</> }

// photo de profil : si l'image ne charge pas (lien expiré, site qui la refuse), on affiche l'initiale à la place
export function Pic({ src, fb }: { src?: string | null; fb: ReactNode }) {
  const [bad, setBad] = useState('')
  return src && bad !== src ? <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setBad(src)} /> : <>{fb}</>
}
