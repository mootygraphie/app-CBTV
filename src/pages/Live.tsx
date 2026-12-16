import { useParams, useNavigate, Link } from 'react-router-dom'
import LiveOff from '../components/LiveOff'
import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react'
import { useSite, useLive, fmtN, DEMO, usePolls, useSchedule, useVideos } from '../lib/data'
import { useUx, useMQ } from '../lib/ux'
import { ScheduleRow, VideoCard } from '../components/UI'
import { PollCard } from './Commu'
import { IShare, IExt, ITrophy, IGrid, IChat } from '../components/Icons'
import { Empty } from '../components/UI'
import { MembersOnly } from '../components/Members'
import { PronoCard, BingoBoard } from '../components/Game'
import { usePlayer, pickPlatform, platformsOf, chatSrc, type Platform } from '../components/Player'
import { usePronos, useBingos } from '../lib/game'
import { useAuth } from '../lib/auth'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'

const PREF = 'cbtv-platform'

export default function Live() {
  const site = useSite()
  const live = useLive()
  const nav = useNavigate()
  const { ch, panel: pp } = useParams()
  const { user } = useAuth()
  const { watch, stop, setSlot, cur: playing } = usePlayer()
  const slot = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  const PANELS = ['chat', 'prono', 'bingo', 'sondage'] as const
  const urlPanel = PANELS.find(k => k === pp)
  const [panel, setPanelS] = useState<(typeof PANELS)[number]>(urlPanel || 'chat')
  useEffect(() => { if (urlPanel) setPanelS(urlPanel) }, [urlPanel])
  const polls = usePolls().filter(p => p.open !== false)
  const phone = usePhone()
  const [snap, setSnap] = useState<'peek' | 'half' | 'full'>('half')
  // chat seul en plein écran (téléphone) : pour regarder sur l'app Twitch à côté ; le lecteur de l'app est coupé (pas de son en double)
  const [solo, setSolo] = useState(false)
  const [dragH, setDragH] = useState<number | null>(null)
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const pick = (k: typeof panel) => { setPanel(k); if (snap === 'peek') setSnap('half') }
  const down = (e: RPE) => { drag.current = { y: e.clientY, h: sheet.current?.offsetHeight || 0, moved: false }; (e.target as Element).setPointerCapture?.(e.pointerId) }
  const move = (e: RPE) => { const d = drag.current; if (!d) return; const dy = d.y - e.clientY; if (Math.abs(dy) > 4) d.moved = true; if (d.moved) setDragH(Math.max(120, Math.min(innerHeight - 120, d.h + dy))) }
  const up = () => {
    const d = drag.current; drag.current = null
    if (!d) return
    if (!d.moved) { setSnap(snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'peek'); return }
    const h = dragH ?? d.h, H = innerHeight
    setSnap(h < H * 0.32 ? 'peek' : h < H * 0.68 ? 'half' : 'full'); setDragH(null)
  }
  const [pref, setPref] = useState<Platform | null>(() => localStorage.getItem(PREF) as Platform | null)
  const { items: pronos } = usePronos()
  const { items: bingos } = useBingos()

  const chans = site.channels.filter(c => c.twitch || live.channels[c.id]?.yt || DEMO)
  const sorted = [...chans].sort((a, b) => Number(!!live.channels[b.id]?.live) - Number(!!live.channels[a.id]?.live))
  const cur = sorted.find(c => c.id === ch) || sorted.find(c => live.channels[c.id]?.live) || sorted[0]
  const info = cur ? live.channels[cur.id] : undefined
  const plats = cur ? platformsOf(cur, info) : []
  const platform = cur ? pickPlatform(cur, info, pref) : 'twitch'
  const openProno = pronos.find(p => p.status === 'open' && (!p.channel || p.channel === cur?.id))
  const openBingo = bingos.find(b => b.status === 'open')
  const uxLive = useUx('livepc'), wide = useMQ('(min-width: 1100px)'), under = uxLive && wide
  const { items: sched } = useSchedule()
  const { items: vids } = useVideos(20)

  // le lecteur vit dans la coque de l'app : il continue quand on change de page
  // personne en direct (une fois l'état chargé) : écran « prochain live », et surtout pas de lecteur
  const off = Boolean((DEMO || live.updatedAt) && !sorted.some(c => live.channels[c.id]?.live))
  useEffect(() => { if (solo) { stop(); return } if (cur && !DEMO && !off) watch({ ch: cur, platform, yt: info?.yt }) }, [cur?.id, platform, info?.yt, off, solo])
  useEffect(() => { if (!solo) return; const b = document.body.style, o = b.overflow; b.overflow = 'hidden'; return () => { b.overflow = o } }, [solo])
  useEffect(() => { setSlot(slot.current); return () => setSlot(null) }, [cur?.id])
  // présence devant le live (membres connectés) : sert à l'équipe pour offrir des cartes aux viewers du moment
  useEffect(() => {
    if (DEMO || !db || !user || off || !cur) return
    const ping = () => { if (document.visibilityState === 'visible') setDoc(doc(db!, 'presence', user.uid), { at: serverTimestamp(), ch: cur.id }).catch(() => {}) }
    ping(); const t = setInterval(ping, 120e3)
    return () => clearInterval(t)
  }, [user?.uid, cur?.id, off])
  // onglet du volet dans l'adresse : /live/<chaîne>/<onglet>
  const setPanel = (k: typeof panel) => { setPanelS(k); if (cur) nav(`/live/${cur.id}${k === 'chat' ? '' : '/' + k}`, { replace: true }) }
  useEffect(() => { if (openProno && panel === 'chat' && !user && !urlPanel) setPanelS('prono') }, [openProno?.id])

  const share = () => {
    const url = `${location.origin}/live/${cur?.id}`
    if (navigator.share) navigator.share({ title: `${cur?.label} en live sur la CBTV`, url }).catch(() => {})
    else navigator.clipboard?.writeText(url)
  }
  const choose = (p: Platform) => { setPref(p); localStorage.setItem(PREF, p) }
  if (!cur) return <div className="page"><Empty>Aucune chaîne configurée (Admin &gt; Réglages).</Empty></div>
  if (off) return <LiveOff />
  const chatCur = playing && playing.ch.id === cur.id ? playing : { ch: cur, platform, yt: info?.yt }

  return (
    <div className={'page livep' + (under ? ' lfree' : '')}>
      <div className="ltabs" role="tablist">
        {sorted.map(c => {
          const on = live.channels[c.id]?.live
          return (
            <button key={c.id} role="tab" aria-selected={c.id === cur.id} className={(c.id === cur.id ? 'on ' : '') + (on ? 'hot' : 'off')} onClick={() => nav(`/live/${c.id}${panel === 'chat' ? '' : '/' + panel}`, { replace: true })}>
              <span className={'ldot u-' + c.uni} /><b>{c.label}</b>{on && live.channels[c.id]?.viewers ? <small>{fmtN(live.channels[c.id]!.viewers!)}</small> : null}
            </button>
          )
        })}
      </div>
      <div className="lgrid">
        <div className="lplayer">
          <div className="ratio" ref={slot}>
            {DEMO ? <div className="demoembed" style={{ backgroundImage: `url(${info?.thumb || '/img/v-rsl.jpg'})` }}><span>Aperçu : le lecteur s'affiche ici</span></div> : null}
          </div>
          <div className={'linfo' + (more ? ' open' : '')}>
            <button className="lt" onClick={() => setMore(!more)} aria-expanded={more}>
              <b>{info?.title || `${cur.label} · ${info?.live ? 'en direct' : 'hors ligne'}`}</b>
              <small>{info?.live ? <span className="lvdot" /> : null}{info?.game || cur.sub}{info?.viewers ? ` · ${fmtN(info.viewers)} spectateurs` : ''}</small>
            </button>
            <div className="lact">
              {plats.length > 1 ? (
                <span className="pf" role="group" aria-label="Plateforme">
                  {plats.map(p => <button key={p} className={platform === p ? 'on' : ''} onClick={() => choose(p)}>{p === 'twitch' ? 'Twitch' : 'YouTube'}</button>)}
                </span>
              ) : null}
              <button className="mini ic" onClick={share} aria-label="Partager"><IShare /></button>
              <a className="mini ic" href={platform === 'youtube' && info?.yt ? `https://www.youtube.com/watch?v=${info.yt}` : `https://www.twitch.tv/${cur.twitch}`} target="_blank" rel="noopener" aria-label="Ouvrir sur la plateforme"><IExt /></a>
              {cur.soop ? <a className="mini" href={`https://www.sooplive.com/station/${cur.soop}`} target="_blank" rel="noopener">SOOP</a> : null}
            </div>
          </div>
          {under ? (
            <div className="lunder">
              {openProno ? <div className="card pad"><h3 className="cap">Prono en cours</h3><PronoCard p={openProno} compact /></div> : null}
              <div className="card pad"><h3 className="cap">Prochains lives · {cur.label}</h3>
                {sched.filter(e => e.when > Date.now() && (e.channel === cur.id || cur.id === 'cbtv')).slice(0, 3).map(e => <ScheduleRow key={e.id + (e.occ || '')} e={e} />)}
              </div>
              <div className="lvids">{vids.filter(v => !v.lane).slice(0, 3).map(v => <VideoCard key={v.id} v={v} />)}</div>
            </div>
          ) : null}
        </div>
        <div ref={sheet} className={'lside' + (phone ? ' lsheet s-' + snap + (dragH != null ? ' dragging' : '') + (solo ? ' solo' : '') : '')} style={dragH != null && !solo ? { height: dragH } : undefined}>
          {phone && solo ? <div className="lsolo"><span><b>Chat · {cur.label}</b><small>Lecteur de l'app coupé</small></span><button className="mini" onClick={() => setSolo(false)}>Revenir au lecteur</button></div> : null}
          {phone && !solo ? <div className="lgrab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="button" aria-label="Agrandir ou réduire le volet"><span /><small>{snap === 'full' ? 'Glisse vers le bas' : 'Glisse vers le haut'}</small></div> : null}
          <div className="lpt" role="tablist">
            <button className={panel === 'chat' ? 'on' : ''} onClick={() => pick('chat')}><IChat />Chat</button>
            {phone && !solo ? <button className="lfs" onClick={() => { setPanel('chat'); setSolo(true) }} aria-label="Chat en plein écran (pour regarder sur Twitch à côté)" title="Chat en plein écran"><IFull /></button> : null}
            <button className={panel === 'prono' ? 'on' : ''} onClick={() => pick('prono')}><ITrophy />Prono{openProno ? <i className="dotn" /> : null}</button>
            <button className={panel === 'bingo' ? 'on' : ''} onClick={() => pick('bingo')}><IGrid />Bingo{openBingo ? <i className="dotn" /> : null}</button>
            <button className={panel === 'sondage' ? 'on' : ''} onClick={() => pick('sondage')}><ICheckSq />Sondage{polls.length ? <i className="dotn" /> : null}</button>
          </div>
          <div className="lpanel">
            {panel === 'chat' ? (
              DEMO ? <DemoChat />
                : !user ? <div className="lockwrap"><MembersOnly what="Le chat du live" /></div>
                : <iframe key={'c' + chatCur.platform + cur.id + (chatCur.yt || '')} className="chatf" src={chatSrc(chatCur)} title="Chat du live" />
            ) : panel === 'sondage' ? (
              <div className="lscroll">{polls.length ? polls.slice(0, 2).map(p => <PollCard key={p.id} p={p} />) : <Empty>Pas de sondage en cours.</Empty>}</div>
            ) : panel === 'prono' ? (
              <div className="lscroll">{openProno ? <PronoCard p={openProno} compact /> : <Empty>Pas de prono en cours sur ce live. <Link to="/commu">Voir le jeu</Link></Empty>}</div>
            ) : (
              <div className="lscroll">{openBingo ? <BingoBoard b={openBingo} /> : <Empty>Pas de bingo en cours. <Link to="/commu">Voir le jeu</Link></Empty>}</div>
            )}
          </div>
          {panel === 'chat' && user && !DEMO ? <small className="chint">Pour écrire, connecte-toi à {chatCur.platform === 'youtube' ? 'YouTube' : 'Twitch'} dans le chat (une seule fois).</small> : null}
        </div>
      </div>
    </div>
  )
}

function usePhone() {
  const [p, setP] = useState(() => matchMedia('(max-width: 767px)').matches)
  useEffect(() => { const m = matchMedia('(max-width: 767px)'); const h = () => setP(m.matches); m.addEventListener('change', h); return () => m.removeEventListener('change', h) }, [])
  return p
}
const IFull = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
const ICheckSq = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M8 12l3 3 5-6" /></svg>

// chat d'aperçu : les messages arrivent tout seuls, et on peut écrire
const SEED: [string, string][] = [['Lucie_Toss', 'BINGO « c\'est fini… ah non »'], ['Overlord92', 'depuis YouTube on est là aussi'], ['GGwpLaurent', 'LE GRAND CHLEM EST EN MARCHE'], ['ZergRushFR', 'Koka a vu le truc avant tout le monde']]
const MORE: [string, string][] = [['Mila_SC2', 'le cannon rush de Clem mdr'], ['Boris', 'Serral va retourner ça, je le sens'], ['TKL', 'Merci pour les subs les amis !'], ['Max_Zergling', 'prono Clem 3-1'], ['Koka', 'regardez le minimap !!'], ['Lucie_Toss', 'GG WP'], ['FunKa', 'ça me rappelle WC3 tout ça']]
function DemoChat() {
  const [msgs, setMsgs] = useState(SEED)
  const [t, setT] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { let i = 0; const id = setInterval(() => setMsgs(m => [...m, MORE[i++ % MORE.length]].slice(-40)), 3500); return () => clearInterval(id) }, [])
  useEffect(() => { box.current?.scrollTo({ top: 1e6, behavior: 'smooth' }) }, [msgs.length])
  const send = () => { if (t.trim()) { setMsgs(m => [...m, ['Toi', t.trim()]]); setT('') } }
  return (
    <div className="dchat">
      <div className="dcmsgs" ref={box}>{msgs.map(([n, x], i) => <p key={i} className={n === 'Toi' ? 'me' : ''}><b className={['TKL', 'Koka', 'FunKa'].includes(n) ? 'cast' : ''}>{n}</b> {x}</p>)}</div>
      <form className="dcin" onSubmit={e => { e.preventDefault(); send() }}><input value={t} onChange={e => setT(e.target.value)} placeholder="Écris dans le chat…" aria-label="Message" /><button className="btn">Envoyer</button></form>
    </div>
  )
}
