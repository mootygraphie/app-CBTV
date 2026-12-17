import { useEffect, useLayoutEffect, useState, type ReactElement } from 'react'

// « Premiers pas » : 5 étapes animées, chacune montre où trouver la fonctionnalité (anneau sur le vrai bouton) et son principe en 3 mots
const KEY = 'cbtv-tuto-v1'
export const tutoSeen = () => !!localStorage.getItem(KEY)
export const openTuto = () => dispatchEvent(new Event('cbtv-tuto'))

type Step = { id: string; title: string; where: string; keys: string[]; sel: string[]; scene: ReactElement }
const STEPS: Step[] = [
  {
    id: 'live', title: 'Le live', where: 'Le gros bouton rouge, en bas', keys: ['Chat', 'Cagnotte', 'Classement Aligulac'],
    sel: ['.dock .dc', '.rail a[href$="/live"]'],
    scene: <div className="ts-live"><span className="tw1" /><span className="tw2" /><span className="tdot" /><i className="tb b1">GG !</i><i className="tb b2">Clem 3-1</i><i className="tb b3">🔥</i></div>,
  },
  {
    id: 'videos', title: 'Les vidéos', where: 'Onglet Vidéos', keys: ['Replays', 'Casts', 'Séries'],
    sel: ['.dock a[href$="/videos"]', '.rail a[href$="/videos"]'],
    scene: <div className="ts-vid"><i /><i /><i /><b>▶</b></div>,
  },
  {
    id: 'album', title: 'L\'album de vignettes', where: 'Commu › Album', keys: ['Boosters', 'Collection', 'Échanges'],
    sel: ['.dock a[href$="/commu"]', '.rail a[href$="/commu"]'],
    scene: <div className="ts-alb"><span className="pk" /><i className="c1" /><i className="c2" /><i className="c3" /></div>,
  },
  {
    id: 'notifs', title: 'Les notifications', where: 'La cloche, en haut', keys: ['Lives', 'Vidéos', 'Agenda'],
    sel: ['.gh .bell', '.rail a[href$="/notifs"]'],
    scene: <div className="ts-bell"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg><em>3</em></div>,
  },
  {
    id: 'jeux', title: 'Ton profil et tes points', where: 'Commu › Accueil', keys: ['Quiz du jour', 'Sondages', 'Classement'],
    sel: ['.dock a[href$="/commu"]', '.rail a[href$="/commu"]'],
    scene: <div className="ts-pts"><span className="tr">🏆</span><b className="p1">+10</b><b className="p2">+25</b><b className="p3">+5</b></div>,
  },
]

function rectOf(sels: string[]) {
  for (const s of sels) {
    const el = document.querySelector(s) as HTMLElement | null
    if (!el) continue
    const r = el.getBoundingClientRect()
    if (r.width && r.height && r.bottom > 0 && r.top < innerHeight && getComputedStyle(el).visibility !== 'hidden') return r
  }
  return null
}

export default function Tuto() {
  const [open, setOpen] = useState(false)
  const [i, setI] = useState(0)
  const [r, setR] = useState<DOMRect | null>(null)
  // première visite : le tuto s'ouvre tout seul ; ensuite, depuis le compte (« Revoir les premiers pas »)
  useEffect(() => {
    const h = () => { setI(0); setOpen(true) }
    addEventListener('cbtv-tuto', h)
    const t = tutoSeen() || /[?&]notuto/.test(location.search) ? 0 : setTimeout(h, 1200)
    return () => { removeEventListener('cbtv-tuto', h); if (t) clearTimeout(t) }
  }, [])
  const st = STEPS[i]
  useLayoutEffect(() => {
    if (!open) return
    const f = () => setR(rectOf(st.sel))
    f(); addEventListener('resize', f); const t = setTimeout(f, 300)
    return () => { removeEventListener('resize', f); clearTimeout(t) }
  }, [open, i])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft' && i) setI(i - 1) }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [open, i])
  if (!open) return null
  const close = () => { localStorage.setItem(KEY, '1'); setOpen(false) }
  const next = () => (i < STEPS.length - 1 ? setI(i + 1) : close())
  const pad = 8
  // la carte se place à l'opposé de l'élément mis en lumière
  const low = r ? r.top + r.height / 2 > innerHeight / 2 : true
  return (
    <div className="tuto" role="dialog" aria-modal="true" aria-label="Premiers pas">
      {r ? <span className="tring" style={{ left: r.left - pad, top: r.top - pad, width: r.width + pad * 2, height: r.height + pad * 2 }} /> : <span className="tdim" />}
      <div className={'tcard ' + (low ? 'up' : 'down')} key={st.id}>
        <div className="thead"><small>Premiers pas · {i + 1}/{STEPS.length}</small><button className="tskip" onClick={close}>Quitter</button></div>
        <div className="tscene">{st.scene}</div>
        <h3>{st.title}</h3>
        <p className="twhere"><i aria-hidden="true">📍</i>{st.where}</p>
        <div className="tkeys">{st.keys.map((k, n) => <em key={k} style={{ animationDelay: 0.35 + n * 0.12 + 's' }}>{k}</em>)}</div>
        <div className="tfoot">
          <div className="tdots">{STEPS.map((s, n) => <button key={s.id} className={n === i ? 'on' : ''} onClick={() => setI(n)} aria-label={`Étape ${n + 1}`} />)}</div>
          {i ? <button className="tback" onClick={() => setI(i - 1)}>Retour</button> : null}
          <button className="btn" onClick={next}>{i < STEPS.length - 1 ? 'Suivant' : 'C\'est parti !'}</button>
        </div>
      </div>
    </div>
  )
}
