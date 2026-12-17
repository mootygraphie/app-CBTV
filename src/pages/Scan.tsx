import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { onSnapshot } from '../lib/boot'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { DEMO } from '../lib/data'
import { MembersOnly } from '../components/Members'
import { CardView, useAlbumCards } from './Album'

// Cartes Events : on scanne sur place le QR code de l'event (avec l'appareil photo du téléphone ou ici).
// Le QR code contient l'adresse https://app-cbtv.web.app/scan/CODE ; la synchro vérifie le code et donne la carte.
export const parseCode = (txt: string) => {
  const t = String(txt || '').trim()
  const m = t.match(/\/scan\/([A-Za-z0-9]{4,16})/) || t.match(/^([A-Za-z0-9]{4,16})$/)
  return m ? m[1].toUpperCase() : ''
}

type Claim = { status: string; card?: string; reason?: string }

export default function Scan() {
  const { code: raw } = useParams()
  const code = parseCode(raw || '')
  const nav = useNavigate()
  if (!code) return <div className="page scanp"><h1 className="ti">Scanner</h1><Scanner onCode={c => nav('/scan/' + c, { replace: true })} /></div>
  return <div className="page scanp"><h1 className="ti">Carte d'event</h1><Claimer code={code} /></div>
}

function Claimer({ code }: { code: string }) {
  const { user, ready } = useAuth()
  const { byId, cards } = useAlbumCards()
  const [st, setSt] = useState<Claim | null>(null)
  useEffect(() => {
    if (!user) return
    if (DEMO || !db) { const t = setTimeout(() => setSt({ status: 'done', card: cards.find(x => x.set === 'Events')?.id || 'm-koka' }), 900); setSt({ status: 'pending' }); return () => clearTimeout(t) }
    const ref = doc(db, 'claims', `${user.uid}_${code}`)
    let un = () => {}, gone = false
    ;(async () => {
      const s = await getDoc(ref).catch(() => null)
      const old = s?.exists() ? (s.data() as Claim).status : ''
      if (old === 'bad' || old === 'already') await deleteDoc(ref).catch(() => {})
      if (!old || old === 'bad' || old === 'already') await setDoc(ref, { uid: user.uid, code, status: 'pending', at: serverTimestamp() }).catch(() => setSt({ status: 'bad', reason: 'Envoi impossible, vérifie ta connexion et réessaie.' }))
      if (!gone) un = onSnapshot(ref, d => d.exists() && setSt(d.data() as Claim), () => {})
    })()
    return () => { gone = true; un() }
  }, [user?.uid, code])

  if (!ready) return <p className="note">Chargement…</p>
  if (!user) return <MembersOnly what="Connecte-toi pour débloquer la carte de l'event" />
  const card = st?.card ? byId.get(st.card) : undefined
  if (!st || st.status === 'pending') return <div className="card pad scanst"><i className="spin" aria-hidden="true" /><b>Vérification du code…</b><small>Ça prend quelques secondes.</small></div>
  if (st.status === 'done' || st.status === 'already') return (
    <div className="card pad scanst ok">
      <b>{st.status === 'done' ? 'Carte débloquée !' : 'Tu as déjà cette carte'}</b>
      {card ? <div className="scancard flip"><CardView c={card} n={1} big /></div> : null}
      <small>{st.status === 'done' ? 'Elle est rangée dans ton album, dans le classeur Events.' : 'Elle est déjà dans ton album.'}</small>
      <div className="row"><Link className="btn" to="/commu/album">Voir mon album</Link><Link className="mini" to="/scan">Scanner un autre code</Link></div>
    </div>
  )
  return (
    <div className="card pad scanst">
      <b>Ce code ne marche pas</b>
      <small>{st.reason || 'Code inconnu.'}</small>
      <div className="row"><Link className="btn" to="/scan">Réessayer</Link></div>
    </div>
  )
}

type Det = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
function Scanner({ onCode }: { onCode: (c: string) => void }) {
  const v = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState('')
  const [on, setOn] = useState(false)
  const [manual, setManual] = useState('')
  useEffect(() => {
    let stop = false, timer = 0, stream: MediaStream | null = null
    ;(async () => {
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }) }
      catch { setErr('Caméra indisponible. Autorise la caméra pour cette page, ou tape le code écrit sous le QR code.'); return }
      if (stop) { stream.getTracks().forEach(t => t.stop()); return }
      const el = v.current!; el.srcObject = stream; await el.play().catch(() => {}); setOn(true)
      const BD = (window as unknown as { BarcodeDetector?: new (o: object) => Det }).BarcodeDetector
      const det = BD ? new BD({ formats: ['qr_code'] }) : null
      const jsQR = det ? null : (await import('jsqr')).default
      const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true })!
      const tick = async () => {
        if (stop) return
        if (el.readyState >= 2 && el.videoWidth) {
          let txt = ''
          if (det) txt = (await det.detect(el).catch(() => []))[0]?.rawValue || ''
          else {
            const k = Math.min(1, 720 / Math.max(el.videoWidth, el.videoHeight))
            cv.width = Math.round(el.videoWidth * k); cv.height = Math.round(el.videoHeight * k)
            ctx.drawImage(el, 0, 0, cv.width, cv.height)
            txt = jsQR!(ctx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height)?.data || ''
          }
          const c = parseCode(txt)
          if (c) { stop = true; navigator.vibrate?.(60); onCode(c); return }
        }
        timer = window.setTimeout(tick, 180)
      }
      tick()
    })()
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()) }
  }, [])
  return (
    <div className="scanner">
      <p className="note">Vise le QR code affiché sur place : la carte de l'event arrive dans ton album. Tu peux aussi le scanner avec l'appareil photo de ton téléphone.</p>
      <div className={'scanv' + (on ? ' on' : '')}>
        <video ref={v} playsInline muted />
        <span className="scanf" aria-hidden="true"><i /><i /><i /><i /></span>
        {!on && !err ? <small>Ouverture de la caméra…</small> : null}
      </div>
      {err ? <p className="note">{err}</p> : null}
      <form className="row2 scanman" onSubmit={e => { e.preventDefault(); const c = parseCode(manual); if (c) onCode(c) }}>
        <input value={manual} onChange={e => setManual(e.target.value.toUpperCase())} placeholder="Ou tape le code (8 caractères)" aria-label="Code de l'event" autoCapitalize="characters" autoComplete="off" />
        <button className="btn" disabled={!parseCode(manual)}>Valider</button>
      </form>
    </div>
  )
}
