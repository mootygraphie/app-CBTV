import { useParams, useNavigate } from 'react-router-dom'
import LiveOff from '../components/LiveOff'
import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react'
import { useSite, useLive, fmtN, DEMO, useVideos, useCagnotte } from '../lib/data'
import Jauge, { JaugeLive } from '../components/Jauge'
import { useUx, useMQ } from '../lib/ux'
import { VideoCard } from '../components/UI'
import { IShare, IExt, IChat } from '../components/Icons'
import { Empty } from '../components/UI'
import { MembersOnly } from '../components/Members'
import AligulacBox from '../components/AligulacPanel'
import { usePlayer, pickPlatform, platformsOf, chatSrc, type Platform } from '../components/Player'
import { useAuth } from '../lib/auth'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { CREATORS } from '../lib/notifs'
import LiveInvite, { InviteLab, inviteKey, useInviteStyle } from '../components/LiveInvite'

const PREF = 'cbtv-platform'

export default function Live() {
  const site = useSite()
  const live = useLive()
  const nav = useNavigate()
  const { ch, panel: pp } = useParams()
  const { user, profile } = useAuth()
  const myTw = (profile.prefs.accounts?.twitch?.login || '').toLowerCase()
  const { watch, stop, setSlot, cur: playing } = usePlayer()
  const slot = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  const PANELS = ['chat', 'youtube', 'cagnotte'] as const
  const urlPanel = PANELS.find(k => k === pp)
  const [panel, setPanelS] = useState<(typeof PANELS)[number]>(urlPanel || 'chat')
  useEffect(() => { if (urlPanel) setPanelS(urlPanel) }, [urlPanel])
  const phone = usePhone()
  const [snap, setSnap] = useState<'peek' | 'half' | 'full'>('half')
  // chat seul en plein écran (téléphone) : pour regarder sur l'app Twitch à côté ; le lecteur de l'app est coupé (pas de son en double)
  const [solo, setSolo] = useState(false)
  useEffect(() => { if (phone && !solo && panel === 'youtube') setPanelS('chat') }, [phone, solo, panel]) // eslint-disable-line react-hooks/exhaustive-deps
  // chat CBTV (simplifié, aux couleurs de l'app) ou chat Twitch : au choix en plein écran, CBTV imposé en petit
  const [chatPick, setChatPickS] = useState<'cbtv' | 'twitch'>(() => (localStorage.getItem('cbtv-chatsrc') === 'twitch' ? 'twitch' : 'cbtv'))
  const setChatPick = (v: 'cbtv' | 'twitch') => { setChatPickS(v); localStorage.setItem('cbtv-chatsrc', v) }
  // chat CBTV sous le stream (téléphone) : compact ; en plein écran : complet. On le lui dit sans recharger le cadre
  const chatFrame = useRef<HTMLIFrameElement>(null)
  const compactNow = phone && !solo
  const tellChat = () => chatFrame.current?.contentWindow?.postMessage({ cbtvChat: 1, compact: compactNow, me: myTw }, location.origin)
  useEffect(tellChat, [compactNow, myTw])
  useEffect(() => { if (!solo) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setSolo(false) }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [solo])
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
  const cag = useCagnotte()
  const gauge = cag.active && !!cag.paliers?.length

  const chans = site.channels.filter(c => c.twitch || live.channels[c.id]?.yt || DEMO)
  const sorted = [...chans].sort((a, b) => Number(!!live.channels[b.id]?.live) - Number(!!live.channels[a.id]?.live))
  // la chaîne qu'on regarde reste la même quand une autre lance son live (plus de bascule automatique) ;
  // on ne passe à une autre chaîne que si celle-ci n'est plus en direct
  const stick = useRef<string | null>(playing?.ch.id ?? null)
  const isLive = (id: string | null) => !!id && !!live.channels[id]?.live
  const cur = sorted.find(c => c.id === ch) || (isLive(stick.current) ? sorted.find(c => c.id === stick.current) : undefined) || sorted.find(c => live.channels[c.id]?.live) || sorted[0]
  stick.current = cur?.id ?? null
  const info = cur ? live.channels[cur.id] : undefined
  const plats = cur ? platformsOf(cur, info) : []
  const platform = cur ? pickPlatform(cur, info, pref) : 'twitch'
  const uxLive = useUx('livepc'), wide = useMQ('(min-width: 1100px)'), under = uxLive && wide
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
  useEffect(() => { if (solo || popLive) { stop(); return } if (cur && !DEMO && !off) watch({ ch: cur, platform, yt: info?.yt, start: info?.live && info.startedAt ? Math.floor(info.startedAt / 6e4) : undefined }) }, [cur?.id, platform, info?.yt, off, solo, popLive, info?.startedAt])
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
  // une autre chaîne lance son live pendant qu'on regarde : on propose de la rejoindre, sans rien couper
  const [invite, setInvite] = useState<string | null>(null)
  const prevLive = useRef<Set<string> | null>(null)
  const liveKey = sorted.filter(c => live.channels[c.id]?.live).map(c => c.id).join(',')
  useEffect(() => {
    const now = new Set(liveKey ? liveKey.split(',') : [])
    const before = prevLive.current
    prevLive.current = now
    if (!before || !cur || !now.has(cur.id)) return
    const fresh = [...now].find(id => !before.has(id) && id !== cur.id && !sessionStorage.getItem(inviteKey(id, live.channels[id]?.startedAt)))
    if (fresh) setInvite(fresh)
  }, [liveKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (invite && invite === cur?.id) setInvite(null) }, [cur?.id, invite])
  // démo : simuler l'arrivée d'un live
  useEffect(() => {
    if (!DEMO) return
    const f = (e: Event) => { const d = (e as CustomEvent<string>).detail, id = d && d !== cur?.id ? d : sorted.find(c => c.id !== cur?.id)?.id; if (id) setInvite(id) }
    addEventListener('cbtv-sim-live', f); return () => removeEventListener('cbtv-sim-live', f)
  }, [cur?.id, sorted.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const invCh = invite ? sorted.find(c => c.id === invite) : undefined
  const invInfo = invite ? live.channels[invite] : undefined
  const join = () => { if (invCh) nav(`/live/${invCh.id}${panel === 'chat' ? '' : '/' + panel}`, { replace: true }); setInvite(null) }
  const later = () => { if (invite) sessionStorage.setItem(inviteKey(invite, invInfo?.startedAt), '1'); setInvite(null) }
  const invStyle = useInviteStyle()
  const inv = invCh && invStyle ? <LiveInvite kind={invStyle} label={invCh.label} uni={invCh.uni} img={CREATORS.find(c => c.id === invCh.id)?.img} title={invInfo?.title} thumb={invInfo?.thumb} stay={cur?.label || ''} onJoin={join} onLater={later} /> : null
  const setPanel = (k: typeof panel) => { setPanelS(k); if (cur) nav(`/live/${cur.id}${k === 'chat' ? '' : '/' + k}`, { replace: true }) }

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
  const canCbtv = !yt && !!chatCur.ch.twitch
  // v : change l'adresse quand le chat change, pour qu'aucun téléphone ne garde une ancienne copie
  const cbtvChat = `/labs/chat/?ch=${encodeURIComponent(chatCur.ch.twitch || '')}&embed=1&v=${CHAT_V}`
  const useCbtv = canCbtv && (!solo || chatPick === 'cbtv')
  // live aussi diffusé sur YouTube : son chat dans un onglet à part (sauf si le chat principal est déjà celui de YouTube)
  // sur téléphone : seulement avec le chat en plein écran (sous le lecteur, le chat reste celui de l'app)
  const ytTab = !yt && !!info?.yt && (!phone || solo)
  const outChat = () => {
    const u = yt ? `https://www.youtube.com/live_chat?is_popout=1&dark_theme=1&v=${chatCur.yt}` : chatPick === 'cbtv' ? cbtvChat : `https://www.twitch.tv/popout/${cur.twitch}/chat?popout=`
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
      {invStyle === 'toast' ? inv : null}
      {import.meta.env.VITE_LIVEINV === '1' ? <InviteLab /> : null}
      <div className="ltabs" role="tablist">
        {sorted.map(c => {
          const on = live.channels[c.id]?.live
          return (
            <button key={c.id} role="tab" aria-selected={c.id === cur.id} className={(c.id === cur.id ? 'on ' : '') + (on ? 'hot' : 'off') + (c.id === invite ? ' new' : '')} onClick={() => nav(`/live/${c.id}${panel === 'chat' ? '' : '/' + panel}`, { replace: true })}>
              <span className={'ldot u-' + c.uni} /><b>{c.label}</b>{on && live.channels[c.id]?.viewers ? <small>{fmtN(live.channels[c.id]!.viewers!)}</small> : null}
            </button>
          )
        })}
      </div>
      {invStyle === 'tab' ? inv : null}
      <div className="lgrid">
        <div className="lplayer">
          <div className="ratio" ref={slot}>
            {popLive ? <div className="lout"><b>Le live est dans une fenêtre à part</b><button className="btn" onClick={() => back(popLive, setPopLive)}>Remettre le live ici</button></div>
              : DEMO ? <div className="demoembed" style={{ backgroundImage: `url(${info?.thumb || '/img/v-rsl.jpg'})` }}><span>Aperçu : le lecteur s'affiche ici</span></div> : null}
          </div>
          {invStyle === 'banner' ? inv : null}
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
          {gauge ? <div className="lgauge card"><JaugeLive c={cag} onClick={() => pick('cagnotte')} /></div> : null}
          <div className="lunder">
            <AligulacBox title={info?.title || ''} />
            {under ? <div className="lvids">{vids.filter(v => !v.lane).slice(0, 3).map(v => <VideoCard key={v.id} v={v} />)}</div> : null}
          </div>
        </div>
        <div ref={sheet} className={'lside' + (phone ? ' lsheet s-' + snap + (dragH != null ? ' dragging' : '') : '') + (solo ? ' solo' : '')} style={dragH != null && !solo ? { height: dragH } : undefined}>
          {solo ? (
            <div className="lsolo">
              <button className="lsback" onClick={() => setSolo(false)} aria-label="Revenir au lecteur" title="Revenir au lecteur"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg></button>
              <span><b>Chat · {cur.label}</b><small>Lecteur de l'app coupé</small></span>
              {canCbtv || ytTab ? (
                <span className="pf lchs" role="tablist" aria-label="Quel chat">
                  {canCbtv ? <>
                    <button role="tab" aria-selected={panel !== 'youtube' && chatPick === 'cbtv'} className={panel !== 'youtube' && chatPick === 'cbtv' ? 'on' : ''} onClick={() => { setChatPick('cbtv'); setPanel('chat') }}>CBTV</button>
                    <button role="tab" aria-selected={panel !== 'youtube' && chatPick === 'twitch'} className={panel !== 'youtube' && chatPick === 'twitch' ? 'on' : ''} onClick={() => { setChatPick('twitch'); setPanel('chat') }}>Twitch</button>
                  </> : null}
                  {ytTab ? <button role="tab" aria-selected={panel === 'youtube'} className={panel === 'youtube' ? 'on' : ''} onClick={() => setPanel('youtube')}>YouTube</button> : null}
                </span>
              ) : null}
            </div>
          ) : null}
          {phone && !solo ? <div className="lgrab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="button" aria-label="Agrandir ou réduire le volet"><span /><small>{snap === 'full' ? 'Glisse vers le bas' : 'Glisse vers le haut'}</small></div> : null}
          <div className="lpt" role="tablist">
            <button className={panel === 'chat' ? 'on' : ''} onClick={() => pick('chat')}><IChat />Chat</button>
            {!solo && !popChat ? <button className="lfs" onClick={() => { setPanel('chat'); setSolo(true) }} aria-label="Chat en plein écran (pour regarder sur Twitch à côté)" title="Chat en plein écran"><IFull /></button> : null}
            {ytTab || (panel === 'youtube' && (!phone || solo)) ? <button className={'lyt' + (panel === 'youtube' ? ' on' : '')} onClick={() => pick('youtube')}><IYt />YouTube</button> : null}
            {gauge ? <button className={panel === 'cagnotte' ? 'on' : ''} onClick={() => pick('cagnotte')}><IHeart />Cagnotte</button> : null}
            {!phone && panel === 'chat' && !popChat ? <button className="lfs" onClick={outChat} aria-label="Sortir le chat dans une fenêtre à part" title="Sortir le chat"><IPop /></button> : null}
          </div>
          <div className="lpanel">
            {panel === 'chat' ? (
              popChat ? <div className="lout"><b>Le chat est dans une fenêtre à part</b><button className="btn" onClick={() => back(popChat, setPopChat)}>Remettre le chat ici</button></div>
                : DEMO ? <DemoChat />
                : !user ? <div className="lockwrap"><MembersOnly what="Le chat du live" /></div>
                : <iframe ref={chatFrame} onLoad={tellChat} key={'c' + chatCur.platform + cur.id + (chatCur.yt || '') + (useCbtv ? 'cb' : 'tw')} className="chatf" src={useCbtv ? cbtvChat : chatSrc(chatCur)} title="Chat du live" allow="clipboard-write" />
            ) : panel === 'youtube' ? (
              DEMO ? <div className="lscroll"><Empty>Aperçu : le chat YouTube du live s'affiche ici.</Empty></div>
                : !user ? <div className="lockwrap"><MembersOnly what="Le chat du live" /></div>
                : ytTab ? <iframe key={'y' + info!.yt} className="chatf" src={`https://www.youtube.com/live_chat?v=${info!.yt}&embed_domain=${location.hostname}&dark_theme=1`} title="Chat YouTube du live" />
                : <div className="lscroll"><Empty>Pas de live YouTube en ce moment sur cette chaîne.</Empty></div>
            ) : (
              <div className="lscroll">{gauge ? <><b className="lcagt">{cag.title}</b><Jauge c={cag} />{cag.url ? <a className="btn lcgo" href={cag.url} target="_blank" rel="noopener">Donner</a> : null}</> : <Empty>Pas de cagnotte en cours.</Empty>}</div>
            )}
          </div>
          {(panel === 'chat' && user && !DEMO && !useCbtv) || (panel === 'youtube' && user && !DEMO && ytTab) ? <small className="chint">Pour écrire, connecte-toi à {chatCur.platform === 'youtube' || panel === 'youtube' ? 'YouTube' : 'Twitch'} dans le chat (une seule fois).</small> : null}
        </div>
      </div>
    </div>
  )
}

const IYt = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2 31 31 0 0 0 .5 12a31 31 0 0 0 .5 4.8 3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.8 31 31 0 0 0-.5-4.8ZM9.7 15.1V8.9L15.5 12l-5.8 3.1Z"/></svg>
const CHAT_V = 22
function usePhone() {
  const [p, setP] = useState(() => matchMedia('(max-width: 767px)').matches)
  useEffect(() => { const m = matchMedia('(max-width: 767px)'); const h = () => setP(m.matches); m.addEventListener('change', h); return () => m.removeEventListener('change', h) }, [])
  return p
}
const IHeart = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
const IPop = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
const IFull = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>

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
