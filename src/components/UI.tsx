import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { JaugeMini } from './Jauge'
import { ago, fmtN, fmtWhen, icsFor, type Cagnotte, type ScheduleItem, type Video, vDate } from '../lib/data'
import { CASTERS, UNIVERSES, type Source } from '../lib/config'
import { BrandIcon, Brand, IExt, ICal } from './Icons'

export function Section({ title, more, children, className = '' }: { title: string; more?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={'sec ' + className}>
      <div className="sh"><h2>{title}</h2>{more}</div>
      {children}
    </section>
  )
}

export const SRC_LABEL: Record<Source, string> = { cbtv: 'CBTV', tkl: 'TKL', funka: 'FunKa', koka: 'Koka', potes: 'Les Potes Casters' }

/* ---- lecteur vidéo YouTube en surimpression ---- */
const PlayerCtx = createContext<(v: Video) => void>(() => {})
export function VideoPlayerProvider({ children }: { children: ReactNode }) {
  const [v, setV] = useState<Video | null>(null)
  const { user, saved, toggleSave } = useAuth()
  const nav = useNavigate()
  const isSaved = v ? saved.some(s => s.id === v.id) : false
  return (
    <PlayerCtx.Provider value={setV}>
      {children}
      {v && (
        <div className="modal" role="dialog" aria-modal="true" aria-label={v.title} onClick={() => setV(null)}>
          <div className="mbox" onClick={e => e.stopPropagation()}>
            <div className="ratio">
              {v.id.startsWith('demo') ? <div className="demoembed" style={{ backgroundImage: `url(${v.thumb})` }}><span>Aperçu : la vraie vidéo YouTube se lance ici</span></div>
                : <iframe src={`https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0`} title={v.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />}
            </div>
            <div className="mbar">
              <div><b>{v.title}</b><small>{SRC_LABEL[v.source]}{v.published ? ` · ${vDate(v)}` : ""}</small></div>
              <button className={'btn ghost' + (isSaved ? ' saved' : '')} onClick={() => (user ? toggleSave(v) : (setV(null), nav('/compte?next=/videos')))} title={user ? '' : 'Réservé aux membres'}>{isSaved ? '✓ Dans ma liste' : '+ Ma liste'}</button>
              <a className="btn ghost" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noopener">YouTube <IExt /></a>
              <button className="btn ghost" onClick={() => setV(null)}>Fermer</button>
            </div>
          </div>
        </div>
      )}
    </PlayerCtx.Provider>
  )
}
export const usePlay = () => useContext(PlayerCtx)

export function VideoCard({ v, big }: { v: Video; big?: boolean }) {
  const play = usePlay()
  return (
    <button className={'vcard card' + (big ? ' big' : '')} onClick={() => play(v)}>
      <span className="th"><img src={v.thumb} alt="" loading="lazy" decoding="async" /><em>{v.source === 'potes' ? 'Potes Casters' : v.lane === 'lives' ? 'Replay · ' + SRC_LABEL[v.source] : v.lane === 'lab' ? 'Lab · ' + SRC_LABEL[v.source] : SRC_LABEL[v.source]}</em></span>
      <span className="vt"><b>{v.title}</b><small>{[vDate(v), v.views ? `${fmtN(v.views)} vues` : ''].filter(Boolean).join(' · ') || SRC_LABEL[v.source]}</small></span>
    </button>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

export function ScheduleRow({ e }: { e: ScheduleItem }) {
  const w = fmtWhen(e.when)
  const names = e.casters.map(c => CASTERS.find(x => x.id === c)?.name).filter(Boolean).join(', ')
  return (
    <div className={'srow' + (e.kind === 'potes' ? ' potes' : '')}>
      <span className="sw"><b>{w.time}</b><small>{w.day}</small></span>
      <span className="st"><b>{e.title}</b><small>{e.kind === 'potes' ? 'Les Potes Casters · ' : ''}{names}</small></span>
      <button className="mini" onClick={() => icsFor(e)} aria-label="Ajouter à mon agenda"><ICal />Rappel</button>
    </div>
  )
}

const WHO: Record<string, { name: string; img: string }> = { cbtv: { name: 'CBTV', img: '/img/logo.jpg' }, tkl: { name: 'TKL', img: '/img/tkl.jpg' }, funka: { name: 'FunKa', img: '/img/funka.jpg' }, koka: { name: 'Koka', img: '/img/koka.jpg' } }

// Cagnottes en cours en cartes qu'on fait glisser (une seule : carte simple)
export function CagnotteDeck({ list, compact }: { list: Cagnotte[]; compact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(0)
  if (!list.length) return null
  if (list.length === 1) return <CagnotteCard c={list[0]} compact={compact} />
  const go = (n: number) => { const el = ref.current; if (!el) return; const k = Math.max(0, Math.min(list.length - 1, n)); el.scrollTo({ left: (el.children[k] as HTMLElement).offsetLeft - el.offsetLeft, behavior: 'smooth' }) }
  const onScroll = () => { const el = ref.current; if (el) setI(Math.round(el.scrollLeft / Math.max(1, (el.children[0] as HTMLElement).offsetWidth + 12))) }
  return (
    <div className="cdeck">
      <div className="cdhead"><b>{list.length} cagnottes en cours</b><span><button className="mini ic" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Cagnotte précédente">‹</button><button className="mini ic" onClick={() => go(i + 1)} disabled={i >= list.length - 1} aria-label="Cagnotte suivante">›</button></span></div>
      <div className="cdtrack" ref={ref} onScroll={onScroll}>{list.map((c, k) => <CagnotteCard key={k} c={c} compact={compact} />)}</div>
      <div className="cddots">{list.map((_, k) => <button key={k} className={k === i ? 'on' : ''} onClick={() => go(k)} aria-label={`Cagnotte ${k + 1}`} />)}</div>
    </div>
  )
}

// places d'une cagnotte d'event : « 23 places restantes · 37 / 60 vendues »
function Seats({ c }: { c: Cagnotte }) {
  const left = c.left ?? (c.total ? Math.max(0, c.total - (c.sold || 0)) : null)
  const price = c.price ? `${c.price.toLocaleString('fr-FR')} € la place` : ''
  if (left == null) return <p className="cnote"><b className="copen">Places disponibles</b>{price ? ` · ${price}` : ''}</p>
  const s = left > 1 ? 's' : ''
  return (<>
    {c.total ? <div className="cbar" role="progressbar" aria-valuenow={c.sold || 0} aria-valuemin={0} aria-valuemax={c.total}><i style={{ width: Math.min(100, Math.round(((c.sold || 0) / c.total) * 100)) + '%' }} /></div> : null}
    <div className="cnum"><span><b>{left}</b> place{s} restante{s}</span><span>{[c.total ? `${c.sold || 0} / ${c.total} vendues` : c.sold ? `${c.sold} vendues` : '', price].filter(Boolean).join(' · ')}</span></div>
  </>)
}

// espaces et tiret insécables : pas de « € » ou de « fi » seuls en début de ligne
const NB = '\u202f', NBH = '\u2011'
const eur = (n: number) => n.toLocaleString('fr-FR') + NB + '€'

export function CagnotteCard({ c, compact }: { c: Cagnotte; compact?: boolean }) {
  const [more, setMore] = useState(false)
  if (!c.active) return null
  const cr = c.creator && WHO[c.creator] ? c.creator : 'cbtv'
  const who = WHO[cr]
  const pct = Math.min(100, c.pct != null ? c.pct : Math.round((c.raised / Math.max(1, c.goal)) * 100))
  return (
    <div className={'card camp wimg u-' + (c.creator || 'cbtv')}>
      {c.img && (cr === 'cbtv' || c.kind === 'commission') ? <span className="cimg" style={{ backgroundImage: `url(${c.img})` }}><i className="cimg-who">{(who || WHO.cbtv).name}</i></span> : (
        <span className={'cimg std u-' + cr} aria-hidden="true">
          <span className="cimg-bg" style={{ backgroundImage: `url(${(who || WHO.cbtv).img})` }} />
          <img src={(who || WHO.cbtv).img} alt="" />
          <span className="cimg-t"><b>{cr === 'cbtv' ? 'CBTV' : (who || WHO.cbtv).name}</b><small>{c.kind === 'commission' ? 'Cagnotte d\'event' : c.kind === 'tip' ? 'Tip sur Ko‑fi' : cr === 'cbtv' ? 'Cagnotte de la chaîne' : 'Ko‑fi perso'}</small></span>
        </span>
      )}
      <span className="ctop"><span className="tg">{c.kind === 'commission' ? 'Cagnotte d\'event' : c.kind === 'tip' ? 'Tip' : 'Appel aux dons'}</span>{who ? <span className="cwho"><img src={who.img} alt="" />{who.name}</span> : null}</span>
      <h3>{c.title}</h3>
      {!compact && c.text ? (more ? <p className="ctext">{c.text} <button className="cmore" onClick={() => setMore(false)} aria-expanded="true">− Masquer</button></p> : <button className="cmore" onClick={() => setMore(true)} aria-expanded="false">+ Détails</button>) : null}
      {c.kind === 'tip' ? <p className="cnote">Un café, un pourboire : chaque tip aide {who.name} à continuer les casts et les lives.{c.supporters ? <> · {c.supporters.toLocaleString('fr-FR')}{NB}soutiens sur Ko{NBH}fi</> : ''}</p> : c.goal ? <><div className="cbar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }} /></div>
      <div className="cnum">
        {c.pct != null ? <span><b>{pct}{NB}%</b><small>de l'objectif de {eur(c.goal)}</small></span> : <span><b>{eur(c.raised)}</b><small>sur {eur(c.goal)}</small></span>}
        {c.donors ? <span><b>{c.donors.toLocaleString('fr-FR')}</b><small>donateurs</small></span> : c.supporters ? <span><b>{c.supporters.toLocaleString('fr-FR')}</b><small>soutiens sur Ko{NBH}fi</small></span> : null}
        {c.deadline ? <em>{c.deadline}</em> : null}
      </div></> : <Seats c={c} />}
      {c.url ? <a className="btn" href={c.url} target="_blank" rel="noopener">{c.kind === 'commission' ? 'Participer' : c.kind === 'tip' ? 'Faire un tip' : 'Donner à la cagnotte'}</a> : <Link className="btn" to="/soutenir">Donner à la cagnotte</Link>}
    </div>
  )
}

export function Socials({ items }: { items: { k: keyof typeof Brand; label: string; url: string; sub?: string }[] }) {
  const list = items.filter(i => i.url)
  if (!list.length) return <Empty>Les liens arrivent bientôt.</Empty>
  return (
    <div className="socs">
      {list.map(i => (
        <a key={i.k + i.url} className={'card soc ' + i.k} href={i.url} target="_blank" rel="noopener">
          <span className="si"><BrandIcon k={i.k} /></span><b>{i.label}</b>{i.sub ? <small>{i.sub}</small> : null}
        </a>
      ))}
    </div>
  )
}


// menu déroulant aux couleurs de l'app (pas celui du téléphone)
export function Pick<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', h); document.addEventListener('keydown', k)
    return () => { document.removeEventListener('pointerdown', h); document.removeEventListener('keydown', k) }
  }, [open])
  const cur = options.find(o => o[0] === value)
  return (
    <div className={'pick' + (open ? ' on' : '')} ref={ref}>
      <button type="button" className="pickb" onClick={() => setOpen(!open)} aria-haspopup="listbox" aria-expanded={open} aria-label={label}>{cur?.[1] || label}<i aria-hidden="true" /></button>
      {open ? <div className="pickl" role="listbox" aria-label={label}>{options.map(([v, l]) => <button key={v} type="button" role="option" aria-selected={v === value} className={v === value ? 'on' : ''} onClick={() => { onChange(v); setOpen(false) }}>{l}</button>)}</div> : null}
    </div>
  )
}

// Cagnottes en cours, version condensée (accueil téléphone) : une tuile par cagnotte, on fait glisser
export function CagnotteStrip({ list }: { list: Cagnotte[] }) {
  const act = list.filter(c => c.active)
  if (!act.length) return null
  return (
    <div className="cstrip">
      {act.map((c, k) => {
        const cr = c.creator && WHO[c.creator] ? c.creator : 'cbtv', who = WHO[cr]
        const pct = Math.min(100, c.pct != null ? c.pct : Math.round((c.raised / Math.max(1, c.goal)) * 100))
        const kind = c.kind === 'commission' ? 'Cagnotte d\'event' : c.kind === 'tip' ? 'Tip sur Ko‑fi' : cr === 'cbtv' ? 'Cagnotte de la chaîne' : 'Cagnotte perso'
        const inner = (<>
          <span className={'csban' + (!c.img && cr === 'cbtv' ? ' logo' : '')} style={c.img || cr !== 'cbtv' ? { backgroundImage: `url(${c.img || who.img})` } : undefined}>
            <span className="cshd"><img src={who.img} alt="" /><span><b>{who.name}</b><small>{kind}</small></span></span>
            {c.goal && c.kind !== 'tip' ? <em className={'cspct' + (pct >= 100 ? ' done' : '')}>{pct >= 100 ? 'Objectif atteint !' : `${pct}${NB}%`}</em> : null}
          </span>
          <b className="cst">{c.title}</b>
          {c.kind === 'tip' ? <small className="csn">{c.supporters ? `${c.supporters.toLocaleString('fr-FR')} soutiens sur Ko‑fi` : 'Un café pour soutenir les casts'}</small>
            : c.goal ? <><span className="csbar"><i style={{ width: pct + '%' }} /></span><small className="csn">{c.pct != null ? `objectif ${eur(c.goal)}` : <><b>{eur(c.raised)}</b> sur {eur(c.goal)}</>}{c.donors ? ` · ${c.donors} donateurs` : ''}</small></>
            : <small className="csn">{c.left != null ? `${c.left} places restantes` : 'Places disponibles'}</small>}
          {c.paliers?.length ? <JaugeMini c={c} /> : null}
          <span className="csgo">{c.kind === 'commission' ? 'Participer' : c.kind === 'tip' ? 'Faire un tip' : 'Donner'}</span>
        </>)
        return c.url ? <a key={k} href={c.url} target="_blank" rel="noopener" className={'card cstile u-' + cr}>{inner}</a> : <Link key={k} to="/soutenir" className={'card cstile u-' + cr}>{inner}</Link>
      })}
    </div>
  )
}
