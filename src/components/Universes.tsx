import { Link } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import { useLive, useSchedule, useSite, fmtN, fmtWhen } from '../lib/data'
import { UNIVERSES, type UniId } from '../lib/config'

export type UniRow = { id: UniId; name: string; photo: string; role: string; on: boolean; viewers?: number; title?: string; next: string }

// Les 4 univers avec leur état : en live (titre, viewers) ou prochain rendez-vous
export function useUniRows(): UniRow[] {
  const site = useSite()
  const live = useLive()
  const { items: sched } = useSchedule()
  const base = [{ id: 'cbtv' as UniId, name: 'CBTV', photo: '/img/logo.jpg', role: 'La chaîne du trio' }, ...site.casters.map(c => ({ id: c.id as UniId, name: c.name, photo: c.photo, role: c.role || 'Caster' }))]
  return base.map(r => {
    const info = live.channels[r.id]
    const n = sched.find(e => e.when > Date.now() && (e.channel === r.id || (e.casters as string[]).includes(r.id)))
    return { ...r, on: !!info?.live, viewers: info?.viewers, title: info?.title, next: n ? `${fmtWhen(n.when).day} · ${fmtWhen(n.when).time}` : '' }
  })
}

export function UniRows({ rows, cur, onPick }: { rows: UniRow[]; cur?: UniId; onPick?: () => void }) {
  return (
    <div className="ul ul1">
      {rows.map(r => (
        <Link key={r.id} to={`/caster/${r.id}`} onClick={onPick} className={'ulr u-' + r.id + (r.on ? ' on' : '') + (cur === r.id ? ' cur' : '')} aria-current={cur === r.id ? 'page' : undefined}>
          <img src={r.photo} alt="" />
          <span className="ult"><b>{r.name}</b>{r.on || r.next ? <small>{r.on ? (r.title || 'En direct') : `Prochain live · ${r.next}`}</small> : null}</span>
          {r.on ? <span className="ullive"><i />Live{r.viewers ? ` · ${fmtN(r.viewers)}` : ''}</span> : <span className="ulgo" aria-hidden="true">›</span>}
        </Link>
      ))}
    </div>
  )
}

// Liste flottante sous le logo du header : on change d'univers en un tap
export function UniPop({ cur, anchor, onClose }: { cur: UniId; anchor: string; onClose: () => void }) {
  const rows = useUniRows()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = document.querySelector(anchor) as HTMLElement | null
    const b = box.current
    if (el && b) {
      const r = el.getBoundingClientRect()
      b.style.top = r.bottom + 10 + 'px'
      b.style.left = Math.max(8, r.left) + 'px'
      b.style.setProperty('--ax', Math.min(r.width / 2, 40) + 'px')
    }
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [anchor, onClose])
  return (
    <div className="upop-bg" onClick={onClose}>
      <div className="upop" ref={box} role="dialog" aria-label="Changer d'univers" onClick={e => e.stopPropagation()}>
        <div className="uphd"><b>Les univers</b><small>Tu es sur {UNIVERSES[cur].name}</small></div>
        <UniRows rows={rows} cur={cur} onPick={onClose} />
      </div>
    </div>
  )
}
