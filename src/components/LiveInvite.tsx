// « X vient de lancer son live : rejoindre ? » — proposé pendant qu'on regarde une autre chaîne, sans jamais couper
// ni recouvrir le lecteur (Twitch met en pause un lecteur masqué)
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export type InviteKind = 'tab' | 'toast' | 'banner'
export const inviteKey = (id: string, start?: number) => `cbtv-inv:${id}:${start || 0}`
// en attente du choix : pas encore de pop-in, seul l'onglet de la chaîne clignote
const DEFAULT: InviteKind | null = import.meta.env.VITE_LIVEINV === '1' ? 'tab' : null
export function useInviteStyle(): InviteKind | null {
  const rd = () => (localStorage.getItem('cbtv-inv') as InviteKind | null) || DEFAULT
  const [k, setK] = useState(rd)
  useEffect(() => { const f = () => setK(rd()); addEventListener('cbtv-inv', f); return () => removeEventListener('cbtv-inv', f) }, [])
  return k
}

type P = { kind: InviteKind; label: string; uni: string; img?: string; title?: string; thumb?: string; stay: string; onJoin: () => void; onLater: () => void }

export default function LiveInvite({ kind, label, uni, img, title, thumb, stay, onJoin, onLater }: P) {
  const box = useRef<HTMLDivElement>(null)
  const [arrow, setArrow] = useState<number | null>(null)
  // pastille : la bulle pointe vers l'onglet de la chaîne
  useLayoutEffect(() => {
    if (kind !== 'tab') return
    const place = () => {
      const t = document.querySelector('.ltabs button.new') as HTMLElement | null, b = box.current
      if (!t || !b) return setArrow(null)
      const r = t.getBoundingClientRect(), br = b.getBoundingClientRect()
      setArrow(Math.max(18, Math.min(br.width - 18, r.left + r.width / 2 - br.left)))
    }
    place(); addEventListener('resize', place)
    const tabs = document.querySelector('.ltabs'); tabs?.addEventListener('scroll', place)
    return () => { removeEventListener('resize', place); tabs?.removeEventListener('scroll', place) }
  }, [kind, label])
  // toast : se retire tout seul au bout de 20 s (l'onglet garde sa pastille)
  const [left, setLeft] = useState(20)
  useEffect(() => {
    if (kind !== 'toast') return
    setLeft(20)
    const t = setInterval(() => setLeft(s => { if (s <= 1) { clearInterval(t); onLater() } return s - 1 }), 1000)
    return () => clearInterval(t)
  }, [kind, label]) // eslint-disable-line react-hooks/exhaustive-deps

  const av = img ? <img className="liav" src={img} alt="" /> : <span className={'liav u-' + uni} />
  if (kind === 'tab') return (
    <div ref={box} className="linv tab" role="status" style={arrow != null ? { ['--ax' as string]: arrow + 'px' } : undefined}>
      <span className="lipulse" aria-hidden="true" />
      <p><b>{label}</b> vient de lancer son live. Rejoindre ?</p>
      <button className="mini hot" onClick={onJoin}>Oui</button>
      <button className="mini" onClick={onLater}>Non</button>
    </div>
  )
  if (kind === 'banner') return (
    <div className="linv banner" role="status">
      <span className="lithumb" style={thumb ? { backgroundImage: `url(${thumb})` } : undefined}>{av}<i>LIVE</i></span>
      <span className="litx"><small>Nouveau live</small><b>{label} est en direct</b>{title ? <em>{title}</em> : null}</span>
      <span className="libtn"><button className="btn sm" onClick={onJoin}>Rejoindre</button><button className="mini" onClick={onLater}>Rester sur {stay}</button></span>
    </div>
  )
  return (
    <div className="linv toast" role="status">
      <div className="lirow">
        <span className="liavw">{av}<i aria-hidden="true" /></span>
        <span className="litx"><b>{label} est en live</b>{title ? <em>{title}</em> : <em>Rejoindre son live ?</em>}</span>
        <button className="lix" onClick={onLater} aria-label="Fermer">✕</button>
      </div>
      <div className="libtn"><button className="btn sm" onClick={onJoin}>Rejoindre</button><button className="mini" onClick={onLater}>Rester sur {stay}</button></div>
      <span className="libar" aria-hidden="true"><i style={{ width: (left / 20 * 100) + '%' }} /></span>
    </div>
  )
}

// démo uniquement : choisir l'alternative et simuler l'arrivée d'un live
export function InviteLab() {
  const k = useInviteStyle()
  const set = (v: InviteKind) => { localStorage.setItem('cbtv-inv', v); dispatchEvent(new Event('cbtv-inv')) }
  const L: [InviteKind, string][] = [['tab', 'A · Pastille'], ['toast', 'B · Carte'], ['banner', 'C · Bandeau']]
  return (
    <div className="invlab">
      <b>Essai : un autre live démarre</b>
      <div>{L.map(([v, n]) => <button key={v} className={'mini' + (k === v ? ' on' : '')} onClick={() => set(v)}>{n}</button>)}</div>
      <button className="btn sm" onClick={() => dispatchEvent(new CustomEvent('cbtv-sim-live', { detail: 'tkl' }))}>{'▶'} TKL lance son live</button>
    </div>
  )
}
