import { useParams, useNavigate, Link } from 'react-router-dom'
import LiveOff from '../components/LiveOff'
import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react'
import { useSite, useLive, fmtN, DEMO, usePolls, useSchedule, useVideos, useCagnotte } from '../lib/data'
import Jauge, { JaugeMini } from '../components/Jauge'
import { useUx, useMQ } from '../lib/ux'
import { ScheduleRow, VideoCard } from '../components/UI'
import { PollCard } from './Commu'
import { IShare, IExt, ITrophy, IChat } from '../components/Icons'
import { Empty } from '../components/UI'
import { MembersOnly } from '../components/Members'
import { PronoCard } from '../components/Game'
import AligulacPanel from '../components/AligulacPanel'
import { usePlayer, pickPlatform, platformsOf, chatSrc, type Platform } from '../components/Player'
import { usePronos } from '../lib/game'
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
  const PANELS = ['chat', 'prono', 'infos', 'cagnotte', 'sondage'] as const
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
  const cag = useCagnotte()
  const gauge = cag.active && !!cag.paliers?.length

  const chans = site.channels.filter(c => c.twitch || live.channels[c.id]?.yt || DEMO)
  const sorted = [...chans].sort((a, b) => Number(!!live.channels[b.id]?.live) - Number(!!live.channels[a.id]?.live))
  const cur = sorted.find(c => c.id === ch) || sorted.find(c => live.channels[c.id]?.live) || sorted[0]
  const info = cur ? live.channels[cur.id] : undefined
  const plats = cur ? platformsOf(cur, info) : []
  const platform = cur ? pickPlatform(cur, info, pref) : 'twitch'
  const openProno = pronos.find(p => p.status === 'open' && (!p.channel || p.channel === cur?.id))
  const uxLive = useUx('livepc'), wide = useMQ('(min-width: 1100px)'), under = uxLive && wide
  const { items: sched } = useSchedule()
  const { items: vids } = useVideos(20)

  // le lecteur vit dans la coque de l'app : il continue quand on change de page
  // personne en direct (une fois l'état chargé) : écran « prochain live », et surtout pas de lecteur
  const off = Boolean((DEMO || live.updatedAt) && !sorted.some(c => live.channels[c.id]?.live))
  // sur ordinateur, le chat et le live peuvent sortir dans leur propre fenêtre
  const [popChat, setPopChat] = useState<Window | null>(null)
  const [popLive, setPopLive] = useState<Window | null>(null)
  useEffect(() => {
    if (!popChat && !popLive) return
    const t = setInterval(() => { if (popChat?.closed) setPopChat(null); if (popLive?.closed) setPopLive(null) }, 800)
    return () => clearInterval(t)
  }, [popChat, popLive])
  useEffect(() => { if (solo || popLive) { stop(); return } if (cur && !DEMO && !off) watch({ ch: cur, platform, yt: info?.yt }) }, [cur?.id, platform, info?.yt, off, solo, popLive])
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
  const yt = chatCur.platform === 'youtube' && chatCur.yt
  const outChat = () => {
    const u = yt ? `https://www.youtube.com/live_chat?is_popout=1&v=${chatCur.yt}` : `https://www.twitch.tv/popout/${cur.twitch}/chat?popout=`
    const w = window.open(DEMO ? 'about:blank' : u, 'cbtv-chat', 'popup,width=420,height=' + Math.min(900, screen.availHeight - 40))
    if (w) { setPopChat(w); setPanel('chat') }
  }
  const outLive = () => {
    const u = platform === 'youtube' && info?.yt ? `https://www.youtube.com/embed/${info.yt}?autoplay=1` : `https://player.twitch.tv/?channel=${cur.twitch}&parent=${location.hostname}&autoplay=true`
    const w = window.open(DEMO ? 'about:blank' : u, 'cbtv-live', 'popup,width=1280,height=720')
    if (w) setPopLive(w)
  }
  const back = (w: Window | null, set: (v: null) => void) => { try { w?.close() } catch { /* fenêtre déjà fermée */ } set(null) }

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
            {popLive ? <div className="lout"><b>Le live est dans une fenêtre à part</b><button className="btn" onClick={() => back(popLive, setPopLive)}>Remettre le live ici</button></div>
              : DEMO ? <div className="demoembed" style={{ backgroundImage: `url(${info?.thumb || '/img/v-rsl.jpg'})` }}><span>Aperçu : le lecteur s'affiche ici</span></div> : null}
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
              {!phone ? <button className="mini" onClick={outLive} disabled={!!popLive} title="Ouvrir le lecteur dans une fenêtre à part">Sortir le live</button> : null}
              <button className="mini ic" onClick={share} aria-label="Partager"><IShare /></button>
              <a className="mini ic" href={platform === 'youtube' && info?.yt ? `https://www.youtube.com/watch?v=${info.yt}` : `https://www.twitch.tv/${cur.twitch}`} target="_blank" rel="noopener" aria-label="Ouvrir sur la plateforme"><IExt /></a>
              {cur.soop ? <a className="mini" href={`https://www.sooplive.com/station/${cur.soop}`} target="_blank" rel="noopener">SOOP</a> : null}
            </div>
          </div>
          {gauge ? <div className="lgauge"><JaugeMini c={cag} fete onClick={() => pick('cagnotte')} /></div> : null}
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
            <button className={panel === 'infos' ? 'on' : ''} onClick={() => pick('infos')}><IStats />Infos</button>
            {gauge ? <button className={panel === 'cagnotte' ? 'on' : ''} onClick={() => pick('cagnotte')}><IHeart />Cagnotte</button> : null}
            {polls.length ? <button className={panel === 'sondage' ? 'on' : ''} onClick={() => pick('sondage')}><ICheckSq />Sondage<i className="dotn" /></button> : null}
            {!phone && panel === 'chat' && !popChat ? <button className="lfs" onClick={outChat} aria-label="Sortir le chat dans une fenêtre à part" title="Sortir le chat"><IPop /></button> : null}
          </div>
          <div className="lpanel">
            {panel === 'chat' ? (
              popChat ? <div className="lout"><b>Le chat est dans une fenêtre à part</b><button className="btn" onClick={() => back(popChat, setPopChat)}>Remettre le chat ici</button></div>
                : DEMO ? <DemoChat />
                : !user ? <div className="lockwrap"><MembersOnly what="Le chat du live" /></div>
                : <iframe key={'c' + chatCur.platform + cur.id + (chatCur.yt || '')} className="chatf" src={chatSrc(chatCur)} title="Chat du live" />
            ) : panel === 'sondage' ? (
              <div className="lscroll">{polls.length ? polls.slice(0, 2).map(p => <PollCard key={p.id} p={p} />) : <Empty>Pas de sondage en cours.</Empty>}</div>
            ) : panel === 'cagnotte' ? (
              <div className="lscroll">{gauge ? <><b className="lcagt">{cag.title}</b><Jauge c={cag} />{cag.url ? <a className="btn lcgo" href={cag.url} target="_blank" rel="noopener">Donner</a> : null}</> : <Empty>Pas de cagnotte en cours.</Empty>}</div>
            ) : panel === 'prono' ? (
              <div className="lscroll">{openProno ? <PronoCard p={openProno} compact /> : <Empty>Pas de prono en cours sur ce live. <Link to="/commu">Voir le jeu</Link></Empty>}</div>
            ) : (
              <div className="lscroll"><AligulacPanel prono={openProno} /></div>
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
const IHeart = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
const IStats = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
const IPop = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
const IFull = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
const ICheckSq = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M8 12l3 3 5-6" /></svg>

// chat d'aperçu : les messages arrivent tout seuls, et on peut écrire
const SEED: [string, string][] = [['Lucie_Toss', 'Clem a l\'air en forme aujourd\'hui'], ['Overlord92', 'depuis YouTube on est là aussi'], ['GGwpLaurent', 'LE GRAND CHLEM EST EN MARCHE'], ['ZergRushFR', 'Koka a vu le truc avant tout le monde']]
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
