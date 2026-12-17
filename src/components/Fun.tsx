import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { collection, doc, increment, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore'
import { onSnapshot } from '../lib/boot'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/auth'
import { DEMO, useImg, fmtWhen, type LiveInfo, type ScheduleItem } from '../lib/data'
import { useDoc, useMyPoints } from '../lib/game'
import { UNIVERSES, type UniId } from '../lib/config'
import { quizOf, qDay, QUIZ_PTS, EMO, hypeKey, type EmoKey } from '../lib/fun'
import { IShare } from './Icons'
import { celebrate } from '../lib/celebrate'

/* ================= Quiz SC2 du jour ================= */
type QuizAns = { choice: number; day: number }
type QuizStats = { day: number; counts: number[]; n: number }
export function QuizCard({ compact }: { compact?: boolean }) {
  const { user } = useAuth()
  const day = qDay(), q = quizOf(day)
  const me = useMyPoints(user?.uid)
  const id = user ? `${user.uid}_${day}` : null
  const [ans, setAns] = useState<QuizAns | null>(null)
  const [busy, setBusy] = useState(false)
  const [nudge, setNudge] = useState(false)
  const stats = useDoc<QuizStats>('public/quiz', { id: 'quiz', day, counts: [12, 41, 6, 9], n: 68 } as QuizStats & { id: string })
  useEffect(() => {
    setAns(null)
    if (!id) return
    if (DEMO || !db) { const v = localStorage.getItem('cbtv-quiz:' + id); setAns(v ? JSON.parse(v) : null); return }
    return onSnapshot(doc(db, 'quiz', id), s => setAns(s.exists() ? (s.data() as QuizAns) : null), () => {})
  }, [id])
  const pick = async (i: number) => {
    if (!user) { setNudge(true); return }
    if (ans || busy) return
    const a = { choice: i, day }
    setAns(a)
    if (i === q.ok) celebrate(`Bonne réponse ! +${QUIZ_PTS} pts`)
    if (DEMO || !db) { localStorage.setItem('cbtv-quiz:' + id, JSON.stringify(a)); return }
    setBusy(true)
    await setDoc(doc(db, 'quiz', id!), { uid: user.uid, day, choice: i, at: serverTimestamp() }).catch(() => setAns(null))
    setBusy(false)
  }
  const st = me?.stats as Record<string, number> | undefined
  // série : calculée par la synchro ; on l'avance tout de suite si la réponse du jour n'est pas encore comptée
  const base = st?.quizDay === day || st?.quizDay === day - 1 ? st?.quizStreak || 0 : 0
  const streak = ans && st?.quizDay !== day ? base + 1 : base
  const live = stats && stats.day === day && stats.n ? stats : null
  const pct = (i: number) => (live ? Math.round((live.counts[i] || 0) * 100 / live.n) : null)
  const okPct = live ? Math.round((live.counts[q.ok] || 0) * 100 / live.n) : null
  const left = 864e5 - (Date.now() % 864e5), lh = Math.floor(left / 36e5), lm = Math.floor(left / 6e4) % 60
  return (
    <div className={'card quiz' + (compact ? ' compact' : '')}>
      <div className="qzh"><span className="tg">Quiz du jour</span>{user ? <span className={'qstreak' + (streak ? ' on' : '')} title="Jours d'affilée">🔥 {streak} jour{streak > 1 ? 's' : ''}</span> : null}</div>
      <h3>{q.q}</h3>
      <div className="qopts">
        {q.a.map((o, i) => {
          const p = ans ? pct(i) : null
          const cls = !ans ? '' : i === q.ok ? 'ok' : i === ans.choice ? 'ko' : 'dim'
          return <button key={i} className={cls} onClick={() => pick(i)} disabled={!!ans}>{p != null ? <i style={{ width: p + '%' }} /> : null}<span>{o}{ans && i === q.ok ? <b className="qmark">✓ Bonne réponse</b> : null}{ans && i === ans.choice ? <b className="qme">Toi</b> : null}</span>{p != null ? <em>{p} %<small>{live!.counts[i] || 0} vote{(live!.counts[i] || 0) > 1 ? 's' : ''}</small></em> : null}</button>
        })}
      </div>
      {ans && okPct != null ? (
        <div className="qsum">
          <div className="qsbar"><i className="g" style={{ width: okPct + '%' }} /><i className="r" style={{ width: 100 - okPct + '%' }} /></div>
          <div className="qsl"><span className="g"><b>{okPct} %</b> ont trouvé</span><span className="n">{live!.n} votant{live!.n > 1 ? 's' : ''}</span><span className="r"><b>{100 - okPct} %</b> se sont trompés</span></div>
          <p>{ans.choice === q.ok ? `Tu fais partie des ${okPct} % qui ont trouvé${okPct < 35 ? ' : bravo, c\'était dur !' : '.'}` : `Tu es avec les ${100 - okPct} % qui se sont trompés${okPct < 35 ? ' : c\'était un piège.' : '.'}`}</p>
        </div>
      ) : null}
      {nudge && !user ? (
        <div className="qlog"><b>Connecte-toi pour répondre</b><small>Une question par jour, la même pour tout le monde : réponds, gagne des points et compare-toi aux autres.</small><Link className="btn" to="/compte?next=/commu/jeu">Me connecter</Link></div>
      ) : null}
      {ans ? (
        <p className="qwhy"><b>{ans.choice === q.ok ? `Bien joué ! +${QUIZ_PTS} pts` : 'Raté !'}</b> {q.why}<small>Prochaine question dans {lh} h {String(lm).padStart(2, '0')}. Réponds chaque jour pour allonger ta série (badges à 7 et 30 jours).</small></p>
      ) : null}
    </div>
  )
}

/* ================= Hype-mètre ================= */
type Float = { id: number; e: string; x: number; d: number }
let fid = 0
export function HypeBar({ ch, info }: { ch: string; info?: LiveInfo }) {
  const { user } = useAuth()
  const key = hypeKey(ch, info)
  const prev = useRef<Record<string, number> | null>(null)
  const events = useRef<[number, number][]>([]) // [instant, nombre de réactions]
  const [floats, setFloats] = useState<Float[]>([])
  const [, tick] = useState(0)
  const [cool, setCool] = useState(false)
  const [hint, setHint] = useState(false)
  const meta = useDoc<{ id: string; start?: number; peaks?: { m: number; n: number }[] }>(`hype/${key}`, { id: key, start: Date.now() - 95 * 6e4, peaks: [{ m: 12, n: 40 }, { m: 47, n: 85 }, { m: 81, n: 52 }] })

  const spawn = (e: string, n: number) => {
    const add = Array.from({ length: Math.min(n, 6) }, () => ({ id: ++fid, e, x: 8 + Math.random() * 84, d: 1.8 + Math.random() * 0.9 }))
    setFloats(f => [...f, ...add].slice(-36))
    add.forEach(a => setTimeout(() => setFloats(f => f.filter(x => x.id !== a.id)), a.d * 1000 + 50))
  }
  const apply = (sums: Record<string, number>) => {
    const p = prev.current; prev.current = sums
    if (!p) return // premier chargement : pas d'animation pour l'historique
    let tot = 0
    for (const [k, e] of EMO) { const d = (sums[k] || 0) - (p[k] || 0); if (d > 0) { spawn(e, d); tot += d } }
    if (tot) events.current.push([Date.now(), tot])
  }
  useEffect(() => {
    prev.current = null; events.current = []
    if (DEMO || !db) {
      prev.current = {}
      const s: Record<string, number> = {}
      const t = setInterval(() => { const k = EMO[Math.floor(Math.random() * (Math.random() < 0.5 ? 1 : EMO.length))][0]; s[k] = (s[k] || 0) + 1 + Math.floor(Math.random() * 3); apply({ ...s }) }, 700)
      return () => clearInterval(t)
    }
    return onSnapshot(collection(db, 'hype', key, 's'), q => {
      const sums: Record<string, number> = {}
      q.forEach(d => { for (const [k] of EMO) sums[k] = (sums[k] || 0) + (Number(d.get(k)) || 0) })
      apply(sums)
    }, () => {})
  }, [key])
  useEffect(() => { const t = setInterval(() => { const lim = Date.now() - 15e3; events.current = events.current.filter(e => e[0] > lim); tick(n => n + 1) }, 500); return () => clearInterval(t) }, [])

  const rate = events.current.reduce((a, e) => a + e[1], 0)
  const target = Math.max(8, Math.min(120, Math.round((info?.viewers || 60) / 8)))
  const pct = Math.min(1, rate / target), hype = pct >= 1
  const tap = (k: EmoKey) => {
    if (!user) { setHint(true); setTimeout(() => setHint(false), 2500); return }
    if (cool) return
    setCool(true); setTimeout(() => setCool(false), 1100)
    navigator.vibrate?.(12)
    if (DEMO || !db) { spawn(EMO.find(e => e[0] === k)![1], 1); events.current.push([Date.now(), 1]); return }
    const b = writeBatch(db)
    b.set(doc(db, 'hypeTaps', user.uid), { at: serverTimestamp(), k: key })
    b.set(doc(db, 'hype', key, 's', String(Math.floor(Math.random() * 10))), { [k]: increment(1), n: increment(1) }, { merge: true })
    b.commit().catch(() => {})
  }
  const peaks = (meta?.peaks || []).filter(p => p.n >= 5)
  const hm = (m: number) => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
  return (
    <div className={'hype' + (hype ? ' full' : '')}>
      <div className="hfloats" aria-hidden="true">{floats.map(f => <span key={f.id} style={{ left: f.x + '%', animationDuration: f.d + 's' }}>{f.e}</span>)}</div>
      <div className="hrow">
        <div className="hmeter" role="meter" aria-label="Hype du live" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: pct * 100 + '%' }} /><b>{hype ? 'HYPE !' : 'Hype'}</b>
        </div>
        <div className={'hbtns' + (cool ? ' cool' : '')}>{EMO.map(([k, e]) => <button key={k} onClick={() => tap(k)} aria-label={'Réagir ' + e}>{e}</button>)}</div>
      </div>
      {hint ? <small className="hhint"><Link to="/compte?next=/live">Connecte-toi</Link> pour réagir au live.</small>
        : peaks.length ? <small className="hpeaks">Moments forts : {peaks.map(p => <em key={p.m}>{hm(p.m)}</em>)}</small> : null}
    </div>
  )
}

/* ================= Carte « J'y serai » ================= */
const uniOf = (e: ScheduleItem) => ((e.channel in UNIVERSES ? e.channel : 'cbtv') as UniId)
const photoOf = (id: string) => (id === 'cbtv' ? '/img/logo.jpg' : `/img/${id}.jpg`)
const load = (src: string) => new Promise<HTMLImageElement | null>(ok => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src })
function cover(x: CanvasRenderingContext2D, img: HTMLImageElement, X: number, Y: number, W: number, H: number) {
  const r = Math.max(W / img.width, H / img.height), w = img.width * r, h = img.height * r
  x.drawImage(img, X + (W - w) / 2, Y + (H - h) / 2, w, h)
}
function wrap(x: CanvasRenderingContext2D, t: string, max: number) {
  const out: string[] = []; let l = ''
  for (const w of t.split(/\s+/)) { const n = l ? l + ' ' + w : w; if (x.measureText(n).width > max && l) { out.push(l); l = w } else l = n }
  if (l) out.push(l)
  return out
}
async function story(e: ScheduleItem, img: string, pseudo: string, avatar?: string | null): Promise<Blob | null> {
  await document.fonts?.ready
  const W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H
  const x = c.getContext('2d')!
  const u = uniOf(e), col = UNIVERSES[u].color
  x.fillStyle = '#07080d'; x.fillRect(0, 0, W, H)
  const pic = (await load(img)) || (await load(photoOf(u)))
  if (pic) { x.save(); x.globalAlpha = 0.9; cover(x, pic, 0, 0, W, 1250); x.restore() }
  let g = x.createLinearGradient(0, 500, 0, 1300); g.addColorStop(0, 'rgba(7,8,13,0)'); g.addColorStop(1, '#07080d'); x.fillStyle = g; x.fillRect(0, 500, W, 800)
  g = x.createRadialGradient(W / 2, 1500, 50, W / 2, 1500, 900); g.addColorStop(0, col + '55'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 900, W, 1020)
  // pastille « J'Y SERAI »
  x.font = '400 46px Michroma, sans-serif'; const lab = "J'Y SERAI", lw = x.measureText(lab).width + 90
  x.fillStyle = col; x.beginPath(); x.roundRect(80, 1080, lw, 96, 48); x.fill()
  x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(lab, 125, 1130)
  // titre
  x.textBaseline = 'alphabetic'; x.font = '800 88px Sora, system-ui, sans-serif'
  const lines = wrap(x, e.title, W - 160).slice(0, 4); let y = 1290
  lines.forEach(l => { x.fillText(l, 80, y); y += 104 })
  const w = fmtWhen(e.when)
  x.font = '600 50px Sora, system-ui, sans-serif'; x.fillStyle = col; x.fillText(`${w.day} · ${w.time}`.replace(/^./, s => s.toUpperCase()), 80, y + 20)
  x.font = '500 40px Sora, system-ui, sans-serif'; x.fillStyle = 'rgba(255,255,255,.75)'; x.fillText(`Sur la chaîne ${UNIVERSES[u].name}`, 80, y + 85)
  // le membre : sa photo de profil et son pseudo
  const av = avatar ? await load(avatar) : null
  let px = 80
  if (av) {
    x.save(); x.beginPath(); x.arc(80 + 55, y + 160, 55, 0, 7); x.clip(); cover(x, av, 80, y + 105, 110, 110); x.restore()
    x.strokeStyle = col; x.lineWidth = 6; x.beginPath(); x.arc(80 + 55, y + 160, 58, 0, 7); x.stroke()
    px = 220
  } else if (pseudo) {
    // pas de photo : l'initiale du pseudo dans la couleur de la chaîne
    x.fillStyle = col; x.beginPath(); x.arc(80 + 55, y + 160, 55, 0, 7); x.fill()
    x.font = '800 56px Sora, system-ui, sans-serif'; x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'
    x.fillText(pseudo.trim()[0]?.toUpperCase() || '?', 135, y + 163); x.textAlign = 'left'; x.textBaseline = 'alphabetic'
    px = 220
  }
  x.font = '800 52px Sora, system-ui, sans-serif'; x.fillStyle = '#fff'
  const name = pseudo.length > 22 ? pseudo.slice(0, 21) + '…' : pseudo
  x.fillText(name, px, y + 150)
  x.font = '500 38px Sora, system-ui, sans-serif'; x.fillStyle = 'rgba(255,255,255,.75)'; x.fillText('sera devant le live', px, y + 205)
  // pied : logo + adresse
  const logo = await load('/img/logo.jpg')
  if (logo) { x.save(); x.beginPath(); x.arc(140, 1780, 60, 0, 7); x.clip(); x.drawImage(logo, 80, 1720, 120, 120); x.restore() }
  x.font = '400 30px Michroma, sans-serif'; x.fillStyle = '#fff'; x.fillText('COMEBACK TV', 230, 1772)
  x.font = '500 30px "IBM Plex Mono", monospace'; x.fillStyle = 'rgba(255,255,255,.6)'; x.fillText(`${location.host}/live/${e.channel}`, 230, 1818)
  return new Promise(ok => { try { c.toBlob(b => ok(b), 'image/png') } catch { ok(null) } })
}
// pseudo et photo du compte, pour les images à partager
type Prefs = { id: string; pseudo?: string; accounts?: { twitch?: { name?: string; avatar?: string } | null } }
function useShareId() {
  const { user } = useAuth()
  const p = useDoc<Prefs>(user ? `users/${user.uid}` : null, DEMO ? { id: 'demo', pseudo: user?.displayName || 'Max_Zergling' } : null)
  const tw = p?.accounts?.twitch
  return { user, pseudo: p?.pseudo || tw?.name || user?.displayName || '', avatar: tw?.avatar || user?.photoURL || '' }
}
const SK = 'cbtv-share-pseudo'
export function JySerai({ e, className = 'btn ghost' }: { e: ScheduleItem; className?: string }) {
  const id = useShareId()
  const img = useImg(e.img) || photoOf(uniOf(e) !== 'cbtv' ? uniOf(e) : e.casters.length === 1 ? e.casters[0] : 'cbtv')
  const [open, setOpen] = useState(false)
  const [pseudo, setPseudo] = useState('')
  const [withPic, setWithPic] = useState(true)
  const [keep, setKeep] = useState(false)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [prev, setPrev] = useState('')
  const start = () => { setPseudo(localStorage.getItem(SK) || id.pseudo); setKeep(false); setOpen(true) }
  const name = pseudo.trim() || 'Un membre de la CBTV'
  const pic = withPic && id.avatar ? id.avatar : null
  // aperçu recalculé quand le pseudo ou la photo changent
  useEffect(() => {
    if (!open) return
    let off = false
    const t = setTimeout(async () => { const b = await story(e, img, name, pic); if (off) return; setBlob(b); setPrev(u => { if (u) URL.revokeObjectURL(u); return b ? URL.createObjectURL(b) : '' }) }, 250)
    return () => { off = true; clearTimeout(t) }
  }, [open, name, pic])
  const close = () => { setOpen(false); setPrev(u => { if (u) URL.revokeObjectURL(u); return '' }); setBlob(null) }
  const remember = () => {
    localStorage.setItem(SK, pseudo.trim())
    if (keep && id.user && db && !DEMO && pseudo.trim()) setDoc(doc(db, 'users', id.user.uid), { pseudo: pseudo.trim().slice(0, 24) }, { merge: true }).catch(() => {})
  }
  const url = `${location.origin}/live/${e.channel}`
  const text = `J'y serai : ${e.title} · ${fmtWhen(e.when).day} ${fmtWhen(e.when).time} sur la CBTV`
  const file = blob ? new File([blob], 'jy-serai-cbtv.png', { type: 'image/png' }) : null
  const share = () => { remember(); if (file && navigator.canShare?.({ files: [file] })) navigator.share({ files: [file], title: e.title, text: text + ' ' + url }).catch(() => {}); else if (navigator.share) navigator.share({ title: e.title, text, url }).catch(() => {}); else dl() }
  const dl = () => { remember(); if (!file) return; const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000) }
  return (<>
    <button className={className} onClick={start}><IShare />J'y serai</button>
    {open ? createPortal(
      <div className="shsh" role="dialog" aria-modal="true" aria-label="Partager « J'y serai »" onClick={close}>
        <div className="shbox" onClick={ev => ev.stopPropagation()}>
          <div className="shhd"><b>J'y serai</b><button className="mini" onClick={close}>Fermer</button></div>
          <div className="shpv">{prev ? <img src={prev} alt="Aperçu de l'image à partager" /> : <span>Création de l'image…</span>}</div>
          <label className="fld"><span>Ton pseudo sur l'image</span><input value={pseudo} onChange={ev => setPseudo(ev.target.value)} maxLength={24} placeholder="Un membre de la CBTV" /></label>
          {id.avatar ? <label className="chk"><input type="checkbox" checked={withPic} onChange={ev => setWithPic(ev.target.checked)} />Avec ma photo de profil</label> : null}
          {id.user && pseudo.trim() && pseudo.trim() !== id.pseudo ? <label className="chk"><input type="checkbox" checked={keep} onChange={ev => setKeep(ev.target.checked)} />Garder ce pseudo pour mon compte (classement, profil)</label> : null}
          {!id.user ? <p className="note"><Link to="/compte">Connecte-toi</Link> pour ajouter ta photo de profil.</p> : null}
          <div className="shact"><button className="btn" onClick={share} disabled={!blob}><IShare />Partager</button><button className="mini" onClick={dl} disabled={!blob}>Télécharger</button></div>
        </div>
      </div>, document.body) : null}
  </>)
}
