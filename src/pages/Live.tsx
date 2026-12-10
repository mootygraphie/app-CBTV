import { useParams, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useSite, useLive, fmtN, DEMO } from '../lib/data'
import { IExpand, IShrink, IShare, IExt } from '../components/Icons'
import { Empty } from '../components/UI'
import { MembersOnly } from '../components/Members'
import { useAuth } from '../lib/auth'

export default function Live() {
  const site = useSite()
  const live = useLive()
  const nav = useNavigate()
  const { ch } = useParams()
  const [chatFull, setChatFull] = useState(false)
  const { user } = useAuth()
  const chans = site.channels.filter(c => c.twitch || DEMO)
  const sorted = [...chans].sort((a, b) => Number(!!live.channels[b.id]?.live) - Number(!!live.channels[a.id]?.live))
  const cur = sorted.find(c => c.id === ch) || sorted.find(c => live.channels[c.id]?.live) || sorted[0]
  const info = cur ? live.channels[cur.id] : undefined
  const host = location.hostname
  const share = () => {
    const url = `${location.origin}/live/${cur?.id}`
    if (navigator.share) navigator.share({ title: `${cur?.label} en live sur la CBTV`, url }).catch(() => {})
    else navigator.clipboard?.writeText(url)
  }
  if (!cur) return <div className="page"><Empty>Aucune chaîne Twitch configurée (Admin &gt; Réglages).</Empty></div>
  return (
    <div className={'page livep' + (chatFull ? ' chatfull' : '')}>
      <div className="ltabs" role="tablist">
        {sorted.map(c => {
          const on = live.channels[c.id]?.live
          return (
            <button key={c.id} role="tab" aria-selected={c.id === cur.id} className={(c.id === cur.id ? 'on ' : '') + (on ? 'hot' : 'off')} onClick={() => nav(`/live/${c.id}`, { replace: true })}>
              <span className={'ldot u-' + c.uni} /><span><b>{c.label}</b><small>{on ? (live.channels[c.id]?.viewers ? fmtN(live.channels[c.id]!.viewers!) + ' spect.' : 'En live') : 'Hors ligne'}</small></span>
            </button>
          )
        })}
      </div>
      <div className="lgrid">
        <div className="lplayer">
          <div className="ratio">
            {cur.twitch ? (
              <iframe key={cur.twitch} src={`https://player.twitch.tv/?channel=${cur.twitch}&parent=${host}&autoplay=true&muted=false`} title={`Live ${cur.label}`} allow="autoplay; fullscreen" allowFullScreen />
            ) : (
              <div className="demoembed" style={{ backgroundImage: `url(${info?.thumb || '/img/v-rsl.jpg'})` }}><span>Aperçu : le lecteur Twitch s'affiche ici</span></div>
            )}
          </div>
          <div className="linfo">
            <div><b>{info?.title || `${cur.label} · ${info?.live ? 'en direct' : 'hors ligne'}`}</b><small>{info?.game || cur.sub}</small></div>
            <div className="lact">
              <button className="mini" onClick={share}><IShare />Partager</button>
              {cur.twitch ? <a className="mini" href={`https://www.twitch.tv/${cur.twitch}`} target="_blank" rel="noopener"><IExt />Twitch</a> : null}
            </div>
          </div>
        </div>
        <div className="lchat">
          <div className="lchath"><b>Chat</b><span className="lbl">{user ? 'Pour écrire, connecte ton Twitch dans le chat' : 'Membres'}</span>
            {user ? <button className="mini" onClick={() => setChatFull(!chatFull)} aria-label={chatFull ? 'Réduire le chat' : 'Chat en grand'}>{chatFull ? <IShrink /> : <IExpand />}{chatFull ? 'Réduire' : 'Grand écran'}</button> : null}
          </div>
          {!user ? <div className="lockwrap"><MembersOnly what="Le chat du live" /></div>
            : cur.twitch ? <iframe key={'c' + cur.twitch} className="chatf" src={`https://www.twitch.tv/embed/${cur.twitch}/chat?parent=${host}&darkpopout`} title="Chat Twitch" />
            : <div className="demochat">{[['Lucie_Toss', 'BINGO « c\'est fini… ah non »'], ['Overlord92', 'depuis YouTube on est là aussi 👋'], ['GGwpLaurent', 'LE GRAND CHLEM EST EN MARCHE'], ['ZergRushFR', 'Koka a vu le truc avant tout le monde']].map(([n, t]) => <p key={n}><b>{n}</b> {t}</p>)}<small>Aperçu : le vrai chat Twitch s'affiche ici.</small></div>}
        </div>
      </div>
    </div>
  )
}
