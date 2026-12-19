import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { deleteField, doc, setDoc, updateDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { DEMO } from '../lib/data'
import { useDoc } from '../lib/game'

// Dédicaces : une signature dessinée au doigt ou au stylet sur une carte de son album.
// Rangée dans dedi/{uid}, sous l'id de la carte : elle appartient au membre, pas à la carte,
// donc un double échangé ou donné part toujours sans dédicace.
export type Dedi = { d: string; col: string; at: number }
export type Dedis = Record<string, Dedi>
export const VB_W = 1000, VB_H = 1400 // repère des dédicaces (étiré sur la carte, format 3/4)
export const DEDI_COLS = ['#ffd75e', '#ffffff', '#16181d', '#f0507a', '#3d8bff']
const DEMO_KEY = 'cbtv-demo-dedi'
const SHOW_KEY = 'cbtv-dedi-show'
const EV = 'cbtv-dedi'

export function useDedis(uid: string | null | undefined): Dedis {
  const remote = useDoc<Dedis & { id?: string }>(!DEMO && uid ? `dedi/${uid}` : null, null)
  const [demo, setDemo] = useState<Dedis>(() => (DEMO ? JSON.parse(localStorage.getItem(DEMO_KEY) || '{}') : {}))
  useEffect(() => {
    if (!DEMO) return
    const f = () => setDemo(JSON.parse(localStorage.getItem(DEMO_KEY) || '{}'))
    window.addEventListener(EV, f); return () => window.removeEventListener(EV, f)
  }, [])
  if (DEMO) return demo
  const o: Dedis = {}
  if (remote) for (const [k, v] of Object.entries(remote)) if (v && typeof v === 'object' && typeof (v as Dedi).d === 'string') o[k] = v as Dedi
  return o
}

export async function saveDedi(uid: string, card: string, v: Dedi | null) {
  if (DEMO || !db) {
    const o: Dedis = JSON.parse(localStorage.getItem(DEMO_KEY) || '{}')
    if (v) o[card] = v; else delete o[card]
    localStorage.setItem(DEMO_KEY, JSON.stringify(o)); window.dispatchEvent(new Event(EV)); return
  }
  if (v) await setDoc(doc(db, 'dedi', uid), { [card]: v }, { merge: true })
  else await updateDoc(doc(db, 'dedi', uid), { [card]: deleteField() })
}

// afficher ou masquer les dédicaces dans l'album (réglage gardé sur l'appareil)
export function useDediShow(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(() => localStorage.getItem(SHOW_KEY) !== '0')
  return [v, (x: boolean) => { localStorage.setItem(SHOW_KEY, x ? '1' : '0'); setV(x) }]
}

export function DediSvg({ v, className = 'adedi' }: { v: Dedi; className?: string }) {
  return (
    <svg className={className} viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={v.d} fill="none" stroke={v.col} strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

type Pt = [number, number]
const toD = (strokes: Pt[][]) => strokes.map(s => s.length === 1 ? `M${s[0][0]} ${s[0][1]}l0 0` : 'M' + s.map(p => p[0] + ' ' + p[1]).join('L')).join('')

// la carte passe en plein écran, on signe dessus, on enregistre
export function SignPad({ card, initial, onClose, onSave }: { card: React.ReactNode; initial?: Dedi; onClose: () => void; onSave: (v: Dedi | null) => Promise<void> }) {
  const [strokes, setStrokes] = useState<Pt[][]>([])
  const [col, setCol] = useState(initial?.col || DEDI_COLS[0])
  const [keepOld, setKeepOld] = useState(!!initial) // la dédicace déjà posée reste tant qu'on n'efface pas
  const [busy, setBusy] = useState(false)
  const cur = useRef<Pt[] | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const [, force] = useState(0)

  useEffect(() => {
    const b = document.body.style, o = b.overflow; b.overflow = 'hidden'
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => { b.overflow = o; window.removeEventListener('keydown', k) }
  }, [])

  const pt = (e: { clientX: number; clientY: number }): Pt => {
    const r = svg.current!.getBoundingClientRect()
    return [Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * VB_W), Math.round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * VB_H)]
  }
  const down = (e: React.PointerEvent<SVGSVGElement>) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); cur.current = [pt(e)]; force(n => n + 1) }
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const s = cur.current; if (!s) return
    const evs = (e.nativeEvent.getCoalescedEvents?.() || [e.nativeEvent]) as PointerEvent[]
    for (const ev of evs) {
      const p = pt(ev), l = s[s.length - 1]
      if (Math.abs(p[0] - l[0]) + Math.abs(p[1] - l[1]) >= 5) s.push(p) // trait allégé
    }
    force(n => n + 1)
  }
  const up = () => { const s = cur.current; if (s) setStrokes(x => [...x, s]); cur.current = null }

  const live = cur.current ? [...strokes, cur.current] : strokes
  const d = (keepOld && initial ? initial.d : '') + toD(live)
  const save = async () => {
    setBusy(true)
    try { await onSave(d ? { d: d.slice(0, 60000), col, at: Date.now() } : null); onClose() } catch { setBusy(false) }
  }

  return createPortal(
    <div className="sign" role="dialog" aria-modal="true" aria-label="Dédicacer la carte">
      <p className="signh">Signe la carte au doigt ou au stylet</p>
      <div className="signc">
        <div className="signcard">
          {card}
          <svg ref={svg} className="signsvg" viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="none" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            {d ? <path d={d} fill="none" stroke={col} strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" /> : null}
          </svg>
        </div>
      </div>
      <div className="signbar">
        <div className="signcols" role="radiogroup" aria-label="Couleur de l'encre">{DEDI_COLS.map(x => <button key={x} role="radio" aria-checked={col === x} aria-label={'Encre ' + x} className={col === x ? 'on' : ''} style={{ background: x }} onClick={() => setCol(x)} />)}</div>
        <div className="signact">
          <button className="tback" onClick={() => setStrokes(s => s.slice(0, -1))} disabled={!strokes.length}>Annuler le trait</button>
          <button className="tback" onClick={() => { setStrokes([]); setKeepOld(false) }} disabled={!d}>Tout effacer</button>
        </div>
        <div className="signact">
          <button className="tback" onClick={onClose}>Fermer</button>
          <button className="btn" onClick={save} disabled={busy || (!d && !initial)}>{!d && initial ? 'Retirer la dédicace' : 'Enregistrer'}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
