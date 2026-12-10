import { useParams, useNavigate, Link } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { useSite, useLive, fmtN, DEMO } from '../lib/data'
import { IShare, IExt, ITrophy, IGrid, IChat } from '../components/Icons'
import { Empty } from '../components/UI'
import { MembersOnly } from '../components/Members'
import { PronoCard, BingoBoard } from '../components/Game'
import { usePlayer, pickPlatform, platformsOf, chatSrc, type Platform } from '../components/Player'
import { usePronos, useBingos } from '../lib/game'
import { useAuth } from '../lib/auth'

const PREF = 'cbtv-platform'

export default function Live() {
  const site = useSite()
  const live = useLive()
  const nav = useNavigate()
  const { ch } = useParams()
  const { user } = useAuth()
  const { watch, setSlot, cur: playing } = usePlayer()
  const slot = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  const [panel, setPanel] = useState<'chat' | 'prono' | 'bingo'>('chat')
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

  // le lecteur vit dans la coque de l'app : il continue quand on change de page
  useEffect(() => { if (cur && !DEMO) watch({ ch: cur, platform, yt: info?.yt }) }, [cur?.id, platform, info?.yt])
  useEffect(() => { setSlot(slot.current); return () => setSlot(null) }, [cur?.id])
  useEffect(() => { if (openProno && panel === 'chat' && !user) setPanel('prono') }, [openProno?.id])

  const share = () => {
    const url = `${location.origin}/live/${cur?.id}`
    if (navigator.share) navigator.share({ title: `${cur?.label} en live sur la CBTV`, url }).catch(() => {})
    else navigator.clipboard?.writeText(url)
  }
  const choose = (p: Platform) => { setPref(p); localStorage.setItem(PREF, p) }
  if (!cur) return <div className="page"><Empty>Aucune chaîne configurée (Admin &gt; Réglages).</Empty></div>
  const chatCur = playing && playing.ch.id === cur.id ? playing : { ch: cur, platform, yt: info?.yt }

  return (
    <div className="page livep">
      <div className="ltabs" role="tablist">
        {sorted.map(c => {
          const on = live.channels[c.id]?.live
          return (
            <button key={c.id} role="tab" aria-selected={c.id === cur.id} className={(c.id === cur.id ? 'on ' : '') + (on ? 'hot' : 'off')} onClick={() => nav(`/live/${c.id}`, { replace: true })}>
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
              {cur.soop ? <a className="mini" href={`https://ch.sooplive.co.kr/${cur.soop}`} target="_blank" rel="noopener">SOOP</a> : null}
            </div>
          </div>
        </div>
        <div className="lside">
          <div className="lpt" role="tablist">
            <button className={panel === 'chat' ? 'on' : ''} onClick={() => setPanel('chat')}><IChat />Chat</button>
            <button className={panel === 'prono' ? 'on' : ''} onClick={() => setPanel('prono')}><ITrophy />Prono{openProno ? <i className="dotn" /> : null}</button>
            <button className={panel === 'bingo' ? 'on' : ''} onClick={() => setPanel('bingo')}><IGrid />Bingo{openBingo ? <i className="dotn" /> : null}</button>
          </div>
          <div className="lpanel">
            {panel === 'chat' ? (
              !user ? <div className="lockwrap"><MembersOnly what="Le chat du live" /></div>
                : DEMO ? <div className="demochat">{[['Lucie_Toss', 'BINGO « c\'est fini… ah non »'], ['Overlord92', 'depuis YouTube on est là aussi 👋'], ['GGwpLaurent', 'LE GRAND CHLEM EST EN MARCHE'], ['ZergRushFR', 'Koka a vu le truc avant tout le monde']].map(([n, t]) => <p key={n}><b>{n}</b> {t}</p>)}<small>Aperçu : le vrai chat s'affiche ici.</small></div>
                : <iframe key={'c' + chatCur.platform + cur.id + (chatCur.yt || '')} className="chatf" src={chatSrc(chatCur)} title="Chat du live" />
            ) : panel === 'prono' ? (
              <div className="lscroll">{openProno ? <PronoCard p={openProno} compact /> : <Empty>Pas de prono en cours sur ce live. <Link to="/jeu">Voir le jeu</Link></Empty>}</div>
            ) : (
              <div className="lscroll">{openBingo ? <BingoBoard b={openBingo} /> : <Empty>Pas de bingo en cours. <Link to="/jeu">Voir le jeu</Link></Empty>}</div>
            )}
          </div>
          {panel === 'chat' && user && !DEMO ? <small className="chint">Pour écrire, connecte-toi à {chatCur.platform === 'youtube' ? 'YouTube' : 'Twitch'} dans le chat (une seule fois).</small> : null}
        </div>
      </div>
    </div>
  )
}
