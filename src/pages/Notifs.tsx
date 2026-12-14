import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { useSite, useLive, useProfiles, ago } from '../lib/data'
import { CREATORS, TYPES, useFeed, useFollows, follows, markSeen, postEmbed, type FeedItem } from '../lib/notifs'
import { enablePush, disablePush, pushAvailable, pushToken } from '../lib/push'
import { Empty, Section } from '../components/UI'
import { IBell, ILive, IVideos, ICal, IChat, ITrophy, IExt, IGear, IClose, BrandIcon } from '../components/Icons'

// live : l'icône de la plateforme de diffusion (anciennes actus sans plateforme : Twitch)
const PLAT = { twitch: 'Twitch', youtube: 'YouTube', soop: 'SOOP' }
const ICON = { live: <ILive />, video: <IVideos />, agenda: <ICal />, news: <IChat />, prono: <ITrophy /> }

export function FeedCard({ it, full }: { it: FeedItem; full?: boolean }) {
  const c = CREATORS.find(x => x.id === it.creator) || CREATORS[0]
  const emb = full ? postEmbed(it.embed) : null
  // actu « X est en live » : encore en cours ? (chaîne en direct, et pas un live plus récent commencé après)
  const lv = useLive().channels[it.creator]
  const isLive = it.type === 'live' && !!lv?.live && (!lv.startedAt || lv.startedAt <= it.at + 15 * 60e3)
  const ended = it.type === 'live' && !isLive
  const title = ended ? it.title.replace(/ est en live$/, ' était en live') : it.title
  // live terminé (l'aperçu Twitch n'existe plus) ou sans image : avatar de la chaîne en duotone, recalculé depuis sa photo
  const avatar = useProfiles()[c.id]?.photo || c.img
  const duo = it.type === 'live' && (ended || !it.img)
  const inner = (<>
    <span className="fav"><img src={c.img} alt="" />{it.type === 'live' ? <i className={'fty p-' + (it.platform || 'twitch')} title={`En live sur ${PLAT[it.platform || 'twitch']}`}><BrandIcon k={it.platform || 'twitch'} /></i> : <i className={'fty t-' + it.type}>{ICON[it.type]}</i>}</span>
    <span className="fbody">
      <span className="fmeta"><b>{c.name}</b> · {TYPES.find(t => t.id === it.type)?.name.replace(/s$/, '') || 'Jeu'} · {ago(it.at)}</span>
      <b className="ftitle">{it.type === 'live' ? <em className={'flv' + (ended ? ' end' : '')}>{ended ? 'Live terminé' : 'En direct'}</em> : null}{title}</b>
      {it.body ? <span className="ftext">{it.body}</span> : null}
      {emb ? <iframe className={'femb ' + emb.kind} src={emb.src} title="Publication" loading="lazy" /> : null}
      {full && it.link ? <a className="mini" href={it.link} target="_blank" rel="noopener">Ouvrir <IExt /></a> : null}
    </span>
    {duo ? <span className={'fimg fduo u-' + c.id} aria-hidden="true"><i className="dph" style={{ backgroundImage: `url(${avatar})` }} /><i className="dtn" /><i className="dsh" /><i className="dgr" /><span className="dlb">{c.name}<small>{ended ? 'Live terminé' : 'En live'}</small></span></span>
      : it.img ? <span className="fimg" style={{ backgroundImage: `url(${it.img})` }} /> : null}
  </>)
  const cls = 'fcard t-' + it.type + ' u-' + c.id + (ended ? ' ended' : '')
  return it.url ? <Link to={it.url} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>
}

// Notifications d'une chaîne : un interrupteur général, puis le détail dans un volet (roue dentée ↔ X)
function FollowOne({ one, f, tog, set }: { one: (typeof CREATORS)[number]; f: string[]; tog: (k: string) => void; set: (l: string[]) => void }) {
  const [open, setOpen] = useState(false)
  const keys = TYPES.map(t => `${t.id}_${one.id}`)
  const on = keys.some(k => f.includes(k))
  const master = () => { if (on) { set(f.filter(k => !keys.includes(k))); setOpen(false) } else set([...new Set([...f, ...keys])]) }
  return (
    <div className={'card fone u-' + one.id}>
      <div className="fmain">
        <button className={'fopt' + (on ? ' on' : '')} onClick={master} aria-pressed={on}>
          <span><b>Notifications de {one.name}</b><small>{on ? keys.filter(k => f.includes(k)).length === keys.length ? 'Lives, vidéos, agenda et actus' : TYPES.filter(t => f.includes(`${t.id}_${one.id}`)).map(t => t.name).join(' · ') : 'Désactivées'}</small></span><i className="ftog" aria-hidden="true" />
        </button>
        {on ? <button className={'fgear' + (open ? ' open' : '')} onClick={() => setOpen(v => !v)} aria-expanded={open} aria-label={open ? 'Fermer le détail des notifications' : 'Régler le détail des notifications'}>{open ? <IClose /> : <IGear />}</button> : null}
      </div>
      {on && open ? (
        <div className="fdet">
          {TYPES.map(t => { const k = `${t.id}_${one.id}`; return (
            <button key={k} className={'fopt' + (f.includes(k) ? ' on' : '')} onClick={() => tog(k)} aria-pressed={f.includes(k)}>
              <span><b>{t.name}</b><small>{t.desc}</small></span><i className="ftog" aria-hidden="true" />
            </button>
          ) })}
        </div>
      ) : null}
    </div>
  )
}

export function FollowGrid({ only }: { only?: string }) {
  const { user } = useAuth()
  const [f, tog, set] = useFollows(user?.uid)
  // sur une page de chaîne : seulement les alertes de cette chaîne
  const one = only ? CREATORS.find(c => c.id === only) : undefined
  if (one) return <FollowOne one={one} f={f} tog={tog} set={set} />
  const setK = (n: string[]) => set([...n, ...f.filter(x => x.startsWith('-'))])
  return (
    <div className="card fgrid">
      <div className="fgh"><span /> {TYPES.map(t => <b key={t.id} title={t.desc}>{t.name}</b>)}</div>
      {CREATORS.map(c => (
        <div key={c.id} className="fgr">
          <span className="fgc"><img src={c.img} alt="" />{c.name}</span>
          {TYPES.map(t => { const k = `${t.id}_${c.id}`; return <button key={k} className={'fgt' + (f.includes(k) ? ' on' : '')} onClick={() => tog(k)} aria-pressed={f.includes(k)} aria-label={`${t.name} de ${c.name}`}><i /></button> })}
        </div>
      ))}
      <div className="row"><button className="mini" onClick={() => setK(CREATORS.flatMap(c => TYPES.map(t => `${t.id}_${c.id}`)))}>Tout suivre</button><button className="mini" onClick={() => setK(TYPES.map(t => `${t.id}_cbtv`))}>Seulement la CBTV</button><button className="mini" onClick={() => setK(CREATORS.map(c => `live_${c.id}`))}>Seulement les lives</button></div>
    </div>
  )
}

// album : boosters (minuit, midi) et échanges (propositions reçues, cadeaux, échanges acceptés) ; activés par défaut
function AlbumToggle({ k, title, desc }: { k: string; title: string; desc: string }) {
  const { user } = useAuth()
  const [f, tog] = useFollows(user?.uid)
  const on = !f.includes('-' + k)
  return (
    <div className="card setr">
      <IBell />
      <div><b>{title}</b><small>{desc}</small></div>
      <button className={'tgl' + (on ? ' on' : '')} onClick={() => tog('-' + k)} aria-pressed={on} aria-label={title} />
    </div>
  )
}
export function BoosterToggle() {
  return (<>
    <AlbumToggle k="boosters" title="Boosters de l'album" desc="Préviens-moi quand un nouveau booster est dispo, à minuit et à midi." />
    <div style={{ height: 10 }} />
    <AlbumToggle k="trades" title="Échanges de cartes" desc="Propositions d'échange reçues, cadeaux et échanges acceptés." />
  </>)
}

export default function Notifs() {
  const { user } = useAuth()
  const site = useSite()
  const { items, ready } = useFeed()
  const [f] = useFollows(user?.uid)
  const [tab, setTab] = useState<'fil' | 'reglages'>('fil')
  const [canPush, setCanPush] = useState(false)
  const [push, setPush] = useState(Boolean(pushToken()))
  const [msg, setMsg] = useState('')
  useEffect(() => { pushAvailable().then(setCanPush); const t = setTimeout(() => markSeen(user?.uid), 1500); return () => clearTimeout(t) }, [user?.uid])
  // le fil montre toutes les actus ; les abonnements ne règlent que les notifications
  const list = items
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const togglePush = async () => {
    setMsg('')
    try { if (push) { await disablePush(); setPush(false) } else { await enablePush(site.vapidKey, user?.uid, ['live', ...f]); setPush(true); setMsg('Notifications activées sur cet appareil.') } }
    catch (e) { setMsg((e as Error).message) }
  }
  return (
    <div className="page">
      <h1 className="ti">Notifications</h1>
      <div className="chips">{([['fil', 'Fil d\'actu'], ['reglages', 'Mes abonnements']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'fil' ? (
        list.length ? <div className="feed">{list.map(i => <FeedCard key={i.id} it={i} full />)}</div>
          : <Empty>{ready ? 'Rien de neuf pour l\'instant. Les nouveaux lives, vidéos et rendez-vous de ceux que tu suis apparaîtront ici.' : 'Chargement…'}</Empty>
      ) : (<>
        <Section title="Qui et quoi suivre"><p className="lead">Coche ce qui t'intéresse : le fil d'actu et les notifications suivent ces choix.</p><FollowGrid /><BoosterToggle /></Section>
        <Section title="Notifications sur cet appareil">
          <div className="card setr">
            <IBell />
            <div><b>Recevoir les notifications</b><small>{canPush ? 'Selon tes abonnements ci-dessus. Tu peux tout couper à tout moment.' : ios ? 'Sur iPhone et iPad : installe d\'abord l\'app sur l\'écran d\'accueil (Safari > Partager > Sur l\'écran d\'accueil).' : 'Non disponible sur ce navigateur.'}</small></div>
            <button className={'tgl' + (push ? ' on' : '')} onClick={togglePush} disabled={!canPush} aria-pressed={push} aria-label="Notifications" />
          </div>
          {msg ? <p className="note">{msg}</p> : null}
          {!user ? <p className="note">Astuce : <Link to="/compte?next=/notifs">connecte-toi</Link> pour retrouver tes abonnements sur tous tes appareils.</p> : null}
        </Section>
      </>)}
    </div>
  )
}
