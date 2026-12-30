// Synchro lancée toutes les 10 min par GitHub Actions (.github/workflows/sync.yml).
// 1. Statut des lives Twitch  -> Firestore public/live (+ notification quand un live démarre)
// 2. Dernières vidéos YouTube -> Firestore videos/*
// 3. Abonne les appareils aux alertes de live (par chaîne)
// 4. Calcule les points du jeu et le classement
// Variables : FIREBASE_SERVICE_ACCOUNT (JSON), TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET (facultatives pour YouTube seul)
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { getAuth } from 'firebase-admin/auth'
import { readFileSync } from 'node:fs'
import { soopLive, soopStart } from './soop.mjs'

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}')
if (!sa.project_id) { console.log('FIREBASE_SERVICE_ACCOUNT absent : rien à synchroniser.'); process.exit(0) }
initializeApp({ credential: cert(sa) })
const db = getFirestore()
const SITE_URL = process.env.SITE_URL || 'https://app-cbtv.web.app'

// Valeurs par défaut, complétées par config/site (page Admin > Réglages)
const DEF = {
  channels: [{ id: 'cbtv', twitch: 'comebacktv', youtube: '@comebacktv2425' }, { id: 'tkl', twitch: 'iamtkl', youtube: '@iamtkl', soop: 'iamtkl' }, { id: 'funka', twitch: 'funkatv', youtube: '@FunKaSC2' }, { id: 'koka', twitch: 'koka', youtube: '@KokaSC2' }],
  youtube: { cbtv: 'UCd-hHWxyArYeJ95Mp_8k4AA', tkl: '@iamtkl', funka: '@FunKaSC2', koka: '@KokaSC2' },
  links: { kofi: 'https://ko-fi.com/c/45935c875d' },
  casters: [{ id: 'tkl', kofi: 'https://ko-fi.com/iamtkl' }, { id: 'funka', kofi: 'https://ko-fi.com/funka' }, { id: 'koka', kofi: 'https://ko-fi.com/kokalafrip' }],
}
const site = await db.doc('config/site').get().then(d => d.data() || {}).catch(e => {
  console.log(/SERVICE_DISABLED|NOT_FOUND/.test(String(e.message) + JSON.stringify(e.errorInfoMetadata || ''))
    ? 'Firestore n\'est pas encore créé sur le projet : console Firebase > Firestore Database > Créer une base de données.'
    : 'Lecture de config/site impossible : ' + e.message)
  process.exit(1)
})
const channels = DEF.channels.map(c => ({ ...c, ...Object.fromEntries(Object.entries((site.channels || []).find(x => x.id === c.id) || {}).filter(([, v]) => v)) }))
const handleOf = h => (h || '').replace(/^https?:\/\/(www\.)?youtube\.com\//, '').replace(/^\/+|\/+$/g, '')
if (site.links?.youtube) { const c = channels.find(x => x.id === 'cbtv'); if (c && !c.youtube) c.youtube = handleOf(site.links.youtube) }
const yt = { ...DEF.youtube }
for (const c of site.casters || []) if (c.youtube) yt[c.id] = c.youtube
if (site.links?.youtube && !/@comebacktv2425/.test(site.links.youtube)) yt.cbtv = site.links.youtube
const playlist = (site.potes?.playlist || 'PLshBJe--UYzq1-6dvgqkj4V8tlssiZS1a').match(/(PL[\w-]+)/)?.[1] || ''

/* ---------- Lives : Twitch (prioritaire), YouTube et SOOP ---------- */
const LIVE_TIMEOUT = 8e3 // au-delà, le contrôle est considéré comme raté (et non « hors ligne »)
const LIVE_KEEP = 10 * 60e3 // contrôles ratés : dernier état connu gardé au plus 10 min
const SAME_START = 3 * 60e3 // l'heure de début déduite de DecAPI bouge un peu : en dessous, c'est le même live
// Secours sans clé : DecAPI renvoie du texte brut, remis au format de l'API Helix.
// null = hors ligne (réponse claire) ; undefined = contrôle raté, on ne sait pas.
async function decapi(login) {
  let why = ''
  const get = p => fetch(`https://decapi.me/twitch/${p}`, { signal: AbortSignal.timeout(LIVE_TIMEOUT) })
    .then(async r => { if (!r.ok) throw new Error('HTTP ' + r.status); return (await r.text()).trim() }).catch(e => { why ||= e.message; return '' })
  const up = await get(`uptime/${login}?offline_msg=OFFLINE`)
  if (/offline|not found/i.test(up)) return null
  if (!/^\d+\s*(day|hour|minute|second)/.test(up)) { console.log(`Twitch : contrôle raté pour ${login} (${why || up.slice(0, 80) || 'réponse vide'})`); return undefined }
  const u = { day: 864e5, hour: 36e5, minute: 6e4, second: 1e3 }
  let ms = 0
  for (const [, n, k] of up.matchAll(/(\d+)\s*(day|hour|minute|second)/g)) ms += Number(n) * u[k]
  const [title, game, viewers] = await Promise.all([get(`title/${login}`), get(`game/${login}`), get(`viewercount/${login}`)])
  return {
    user_login: login, title, game_name: game, viewer_count: Number(viewers) || 0,
    thumbnail_url: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login.toLowerCase()}-{width}x{height}.jpg`,
    started_at: new Date(Date.now() - ms).toISOString(),
  }
}

// -> { streams, failed } ; failed = comptes (en minuscules) dont on n'a pas pu connaître l'état
async function twitchStreams(logins) {
  const id = process.env.TWITCH_CLIENT_ID, secret = process.env.TWITCH_CLIENT_SECRET
  if (!logins.length) return { streams: [], failed: new Set() }
  if (id && secret) {
    try {
      const json = async (u, o) => { const r = await fetch(u, { ...o, signal: AbortSignal.timeout(LIVE_TIMEOUT) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() }
      const tok = await json(`https://id.twitch.tv/oauth2/token?client_id=${id}&client_secret=${secret}&grant_type=client_credentials`, { method: 'POST' })
      const q = logins.map(l => 'user_login=' + encodeURIComponent(l)).join('&')
      const { data } = await json(`https://api.twitch.tv/helix/streams?${q}`, { headers: { 'Client-Id': id, Authorization: `Bearer ${tok.access_token}` } })
      if (!Array.isArray(data)) throw new Error('réponse inattendue')
      return { streams: data, failed: new Set() }
    } catch (e) { console.log('Twitch : API officielle en échec, secours via DecAPI :', e.message) }
  } else console.log('Twitch : pas de clés API, secours via DecAPI.')
  const res = await Promise.all(logins.map(decapi))
  return { streams: res.filter(Boolean), failed: new Set(logins.filter((_, i) => res[i] === undefined).map(l => l.toLowerCase())) }
}
// Direct YouTube : la page /live d'une chaîne pointe vers la vidéo en cours quand elle est en direct
async function youtubeLive(handle) {
  const h = handleOf(handle)
  if (!h) return null
  try {
    // SOCS : évite la page de consentement aux cookies que YouTube sert à certains serveurs (sans elle, le direct n'est pas visible)
    const html = await (await fetch(`https://www.youtube.com/${h.startsWith('@') || h.startsWith('channel/') ? h : '@' + h}/live`, { headers: { 'Accept-Language': 'fr', Cookie: 'SOCS=CAI' }, signal: AbortSignal.timeout(LIVE_TIMEOUT) })).text()
    // deux formats de page selon les serveurs : l'ancien (isLiveNow + lien canonique) et le nouveau (compteur « en cours » + currentVideoEndpoint)
    const vc = html.match(/"videoViewCountRenderer":\{"viewCount":\{"runs":\[\{"text":"([^"]*)"\}[^\]]*\]\},"isLive":true/)
    if (!/"isLiveNow":true/.test(html) && !vc) return null
    const vid = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)?.[1] || html.match(/"currentVideoEndpoint":\{[^]{0,400}?"watchEndpoint":\{"videoId":"([\w-]{11})"/)?.[1] || html.match(/"videoId":"([\w-]{11})"/)?.[1]
    if (!vid) return null
    const un = t => t.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\\u0026/g, '&').replace(/\\"/g, '"')
    const title = un(html.match(/<meta name="title" content="([^"]+)"/)?.[1] || html.match(/"videoPrimaryInfoRenderer":\{"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/)?.[1] || '')
    const viewers = Number((html.match(/"concurrentViewers":"(\d+)"/) || [])[1]) || Number((vc?.[1] || '').replace(/\D/g, '')) || 0
    return { vid, title, viewers }
  } catch { return null }
}
async function lives() {
  const ref = db.doc('public/live')
  const prev = (await ref.get()).data()?.channels || {}
  const { streams, failed } = await twitchStreams(channels.filter(c => c.twitch).map(c => c.twitch))
  const out = {}
  for (const c of channels) {
    if (!c.twitch && !c.youtube && !c.soop) continue
    const s = c.twitch ? streams.find(x => x.user_login.toLowerCase() === c.twitch.toLowerCase()) : null
    let y = await youtubeLive(c.youtube)
    // un contrôle raté de temps en temps ne doit pas faire disparaître le direct YouTube : on attend 3 ratés d'affilée
    const was = prev[c.id]
    if (y) y.miss = 0
    else if (was?.live && was.yt && (was.ytMiss || 0) < 2) y = { vid: was.yt, title: was.title || '', viewers: 0, miss: (was.ytMiss || 0) + 1 }
    // SOOP : contrôle raté pendant un live = dernier état gardé un moment, comme pour Twitch
    const sp = await soopLive(c.soop, LIVE_TIMEOUT)
    const spFail = sp === undefined && was?.live && was.soop ? was.soopFail || Date.now() : 0
    const onSoop = !!sp || (!!spFail && Date.now() - spFail < LIVE_KEEP)
    const soop = onSoop ? { soop: true, ...(spFail ? { soopFail: spFail } : {}) } : {}
    // Twitch injoignable alors que la chaîne était en live : on garde le dernier état connu un moment
    const twFail = !s && c.twitch && failed.has(c.twitch.toLowerCase()) && was?.live && was.tw ? was.twFail || Date.now() : 0
    // heure de début du dernier live connu : sert à reconnaître le même live après une coupure
    const lastStart = was?.startedAt || was?.lastStart || 0
    if (twFail && Date.now() - twFail < LIVE_KEEP) {
      const { yt: _yt, ytMiss: _miss, soop: _soop, soopFail: _spFail, ...keep } = was
      out[c.id] = { ...keep, twFail, ...(y ? { yt: y.vid, ytMiss: y.miss } : {}), ...soop }
    } else if (s) out[c.id] = { live: true, tw: true, title: s.title || was?.title || '', game: s.game_name || was?.game || '', viewers: s.viewer_count + (y?.viewers || 0), thumb: s.thumbnail_url.replace('{width}', '640').replace('{height}', '360') + '?t=' + Date.now(), startedAt: Date.parse(s.started_at), ...(y ? { yt: y.vid, ytMiss: y.miss } : {}), ...soop }
    else if (y) out[c.id] = { live: true, tw: false, yt: y.vid, ytMiss: y.miss, title: y.title, viewers: y.viewers, thumb: `https://i.ytimg.com/vi/${y.vid}/hqdefault_live.jpg`, startedAt: prev[c.id]?.live && prev[c.id].startedAt ? prev[c.id].startedAt : Date.now(), ...soop }
    else if (onSoop) out[c.id] = { live: true, tw: false, title: sp?.title || was?.title || '', thumb: '', startedAt: was?.live && was.startedAt ? was.startedAt : await soopStart(c.soop, LIVE_TIMEOUT) || Date.now(), ...soop }
    else out[c.id] = { live: false, ...(lastStart ? { lastStart } : {}) }
    // même live qu'avant : même heure de début (points et réactions y sont rattachés), pas de nouvelle notification
    const same = out[c.id].live && lastStart && Math.abs(out[c.id].startedAt - lastStart) < SAME_START
    if (same) out[c.id].startedAt = lastStart
    if (out[c.id].live && !was?.live && !same) {
      const label = nameOf(c.id)
      await feed({ id: `live_${c.id}_${Date.now()}`, type: 'live', creator: c.id, title: `${label} est en live`, body: out[c.id].title || '', img: out[c.id].thumb, url: `/live/${c.id}`, at: Date.now(), platform: out[c.id].tw ? 'twitch' : out[c.id].yt ? 'youtube' : 'soop' })
      await notify(`live_${c.id}`, `${label} est en live`, out[c.id].title || "Rejoins le live sur l'app CBTV", `/live/${c.id}`)
    }
  }
  await ref.set({ channels: out, updatedAt: Date.now() })
  await run('hype', () => hypeTrack(out))
  console.log('Lives :', Object.entries(out).map(([k, v]) => `${k}=${v.live ? (v.tw ? 'TWITCH' : '') + (v.yt ? '+YT' : '') + (v.soop ? '+SOOP' : '') + (v.twFail || v.soopFail ? '(état gardé)' : '') : 'off'}`).join(' '))
}

/* ---------- YouTube (flux RSS publics, sans clé) ---------- */
async function channelId(h) {
  if (!h) return ''
  const m = h.match(/(UC[\w-]{22})/)
  if (m) return m[1]
  const handle = h.replace(/^https?:\/\/(www\.)?youtube\.com\//, '').replace(/^\/?/, '')
  const html = await (await fetch(`https://www.youtube.com/${handle.startsWith('@') ? handle : '@' + handle}`, { headers: { 'Accept-Language': 'fr' } })).text()
  // la page peut citer d'autres chaînes (chaînes mises en avant) : l'adresse canonique et externalId sont ceux de la chaîne elle-même
  return html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})/)?.[1] || html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] || html.match(/"channelId":"(UC[\w-]{22})"/)?.[1] || ''
}
function parse(xml, source) {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
    const g = re => e.match(re)?.[1] || ''
    const id = g(/<yt:videoId>([^<]+)/)
    const dec = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    return { id, title: dec(g(/<title>([^<]+)/)), published: Timestamp.fromDate(new Date(g(/<published>([^<]+)/))), thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, views: Number(g(/views="(\d+)"/)) || 0, source }
  }).filter(v => v.id)
}
async function youtube() {
  const all = new Map()
  const potes = new Set()
  if (playlist) {
    const xml = await (await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${playlist}`)).text()
    for (const v of parse(xml, 'potes')) { potes.add(v.id); all.set(v.id, v) }
    kofiScan(xml, 'cbtv')
  }
  for (const [src, h] of Object.entries(yt)) {
    try {
      const cid = await channelId(h)
      if (!cid) { if (h) console.log('YouTube : chaîne introuvable', h); continue }
      const xml = await (await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${cid}`)).text()
      kofiScan(xml, src)
      for (const v of parse(xml, src)) {
        // un épisode des Potes Casters reste rangé dans la série
        const isPotes = potes.has(v.id) || /potes ?casters/i.test(v.title)
        all.set(v.id, { ...v, source: isPotes ? 'potes' : src, channel: src })
      }
    } catch (e) { console.log('YouTube :', src, e.message) }
  }
  // autres chaînes de la CBTV : replays des lives et Lab (autres RTS), rangées à part dans Vidéos
  for (const [lane, cid] of Object.entries({ lives: 'UCzMPPSQqX3AgfuKPl--J0Wg', lab: 'UCYf1kxZTd3J-aFeiBRe4oEQ' })) {
    try {
      const xml = await (await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${cid}`)).text()
      kofiScan(xml, 'cbtv')
      for (const v of parse(xml, 'cbtv')) if (!all.has(v.id)) all.set(v.id, { ...v, channel: 'cbtv', lane })
    } catch (e) { console.log('YouTube :', lane, e.message) }
  }
  if (!all.size) return
  const refs = [...all.keys()].map(id => db.doc(`videos/${id}`))
  const existing = new Set((await db.getAll(...refs)).filter(d => d.exists).map(d => d.id))
  const batch = db.batch()
  for (const [id, v] of all) batch.set(db.doc(`videos/${id}`), v, { merge: true })
  await batch.commit()
  // toutes les sorties YouTube des 14 derniers jours vont dans le fil d'actu (CBTV, casters, replays, Lab) ;
  // notification seulement pour une vraie nouveauté (moins de 2 jours) des chaînes principales
  const recent = [...all.values()].filter(v => Date.now() - v.published.toMillis() < 14 * 864e5)
  const inFeed = new Set(recent.length ? (await db.getAll(...recent.map(v => db.doc(`feed/video_${v.id}`)))).filter(d => d.exists).map(d => d.id.slice(6)) : [])
  const fresh = recent.filter(v => !existing.has(v.id) && !v.lane && Date.now() - v.published.toMillis() < 2 * 864e5)
  for (const v of recent.filter(v => !inFeed.has(v.id))) {
    const creator = v.channel || (v.source === 'potes' ? 'cbtv' : v.source)
    const title = v.source === 'potes' ? 'Nouvel épisode des Potes Casters' : v.lane === 'lives' ? 'Nouveau replay' : v.lane === 'lab' ? 'Nouvelle vidéo · Lab' : `Nouvelle vidéo de ${nameOf(creator)}`
    await feed({ id: `video_${v.id}`, type: 'video', creator, title, body: v.title, img: v.thumb, url: `/videos?v=${v.id}`, at: v.published.toMillis() })
  }
  for (const v of fresh) {
    const creator = v.channel || (v.source === 'potes' ? 'cbtv' : v.source)
    await notify(`video_${creator}`, `${nameOf(creator)} : nouvelle vidéo`, v.title, `/videos?v=${v.id}`)
  }
  console.log('YouTube :', all.size, 'vidéos à jour,', fresh.length, 'nouvelles')
}

/* ---------- fil d'actu et notifications ---------- */
function nameOf(id) { return id === 'cbtv' ? 'La CBTV' : (site.casters || []).find(x => x.id === id)?.name || { tkl: 'TKL', funka: 'FunKa', koka: 'Koka' }[id] || id }
async function feed(item) {
  const { id, ...rest } = item
  await db.doc(`feed/${id}`).set({ ...rest, at: rest.at || Date.now() }, { merge: true })
}
// Envoi direct à chaque appareil inscrit qui a choisi ce type d'alerte. Pas de « sujets » Firebase : le compte de service
// n'arrive pas à y abonner les appareils (0 abonné du 12 au 28 décembre 2026).
async function notify(topic, title, body, path) {
  try {
    const ids = (await db.collection('pushTokens').where('topics', 'array-contains', topic).get()).docs.map(d => d.id)
    const ok = await pushTo(ids, title, body, path)
    console.log(`Notification ${topic} : ${ok} envoi(s) accepté(s) sur ${ids.length}`)
  } catch (e) { console.log('Notification échouée :', topic, e.message) }
}
async function pushTo(ids, title, body, path) {
  let ok = 0
  for (let k = 0; k < ids.length; k += 500) {
    const part = ids.slice(k, k + 500)
    const r = await getMessaging().sendEachForMulticast({
      tokens: part, notification: { title, body: body || '' },
      // urgence haute : Android réveille le téléphone au lieu d'attendre qu'il soit utilisé
      webpush: { headers: { Urgency: 'high' }, fcmOptions: { link: `${SITE_URL}${path || '/'}` }, notification: { icon: `${SITE_URL}/img/icon-192.png`, badge: `${SITE_URL}/img/badge-96.png` } },
    })
    ok += r.successCount
    const errs = {}
    for (const [n, x] of r.responses.entries()) {
      if (x.success) continue
      const code = x.error?.code || 'inconnue'
      errs[code] = (errs[code] || 0) + 1
      // seul un appareil que Firebase déclare désinscrit est retiré ; toute autre erreur le laisse inscrit
      if (code === 'messaging/registration-token-not-registered') await db.doc(`pushTokens/${part[n]}`).delete().catch(() => {})
    }
    if (Object.keys(errs).length) console.log('Notification, erreurs :', JSON.stringify(errs))
  }
  return ok
}

// Agenda : annonce des nouveaux rendez-vous, rappels 15 min avant, actus de l'équipe
async function agenda() {
  const now = Date.now()
  for (const d of (await db.collection('schedule').where('announced', '==', false).limit(20).get()).docs) {
    const e = d.data(), w = e.when.toMillis(), ch = e.channel || 'cbtv'
    const quand = new Date(w).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })
    const ds = (e.dates || []).map(x => x.toMillis())
    const txt = ds.length > 1 ? `${ds.length} dates : ${ds.map(x => new Date(x).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Paris' })).join(', ')} à ${new Date(w).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}` : e.repeat === 'weekly' ? `Chaque ${new Date(w).toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'Europe/Paris' })} à ${new Date(w).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}` : quand
    await feed({ id: `agenda_${d.id}`, type: 'agenda', creator: ch, title: `Nouveau rendez-vous · ${nameOf(ch)}`, body: `${e.title} · ${txt}`, url: '/programme', at: now })
    if (Math.max(w, ...ds) > now) await notify(`agenda_${ch}`, `${nameOf(ch)} : nouveau rendez-vous`, `${e.title} · ${txt}`, '/programme')
    await d.ref.update({ announced: true })
  }
  // rappels : rendez-vous qui commencent dans les 15 prochaines minutes (y compris les hebdomadaires)
  const soon = await db.collection('schedule').where('when', '>', Timestamp.fromMillis(now)).where('when', '<=', Timestamp.fromMillis(now + 16 * 60e3)).get()
  const weekly = await db.collection('schedule').where('repeat', '==', 'weekly').get()
  const multi = await db.collection('schedule').where('multi', '==', true).get()
  const wk = 7 * 864e5
  const due = [...multi.docs.flatMap(d => (d.get('dates') || []).map(x => [d, x.toMillis()])), ...soon.docs.map(d => [d, d.get('when').toMillis()]), ...weekly.docs.map(d => { let t = d.get('when').toMillis(); if (t < now) t += Math.ceil((now - t) / wk) * wk; return [d, t] })]
    .filter(([, t]) => t > now && t <= now + 16 * 60e3)
    .filter(([d, t], i, all) => all.findIndex(([d2, t2]) => d2.id === d.id && t2 === t) === i)
  for (const [d, t] of due) {
    if ((d.get('remindedAt') || 0) === t) continue
    const ch = d.get('channel') || 'cbtv'
    await notify(`agenda_${ch}`, `Dans 15 min · ${nameOf(ch)}`, d.get('title'), `/live/${ch}`)
    await d.ref.update({ remindedAt: t })
  }
  // actus publiées par l'équipe
  for (const d of (await db.collection('feed').where('pushed', '==', false).limit(10).get()).docs) {
    const n = d.data()
    await notify(`news_${n.creator || 'cbtv'}`, n.title || nameOf(n.creator), n.body || '', n.url || '/notifs')
    await d.ref.update({ pushed: true })
  }
  await icsRefresh()
}

// Si l'agenda a changé, on relance le déploiement pour régénérer les fichiers .ics
async function icsRefresh() {
  const snap = await db.collection('schedule').get()
  const sig = snap.docs.map(d => [d.id, d.get('title'), d.get('when')?.toMillis?.(), d.get('repeat') || '', d.get('duration') || 0, d.get('link') || '', (d.get('dates') || []).map(x => x.toMillis()).join(',')].join('|')).sort().join('\n')
  let h = 0; for (let i = 0; i < sig.length; i++) h = (Math.imul(h, 31) + sig.charCodeAt(i)) | 0
  const st = db.doc('meta/score'), cur = (await st.get()).data() || {}
  if (cur.icsHash === h) return
  const repo = process.env.GITHUB_REPOSITORY, tok = process.env.GITHUB_TOKEN
  if (!repo || !tok) return
  const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/deploy.yml/dispatches`, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.github+json' }, body: JSON.stringify({ ref: 'main' }) })
  console.log('Agenda modifié : régénération des .ics', r.status)
  if (r.ok) await st.set({ icsHash: h }, { merge: true })
}

// Discord (facultatif) : événements programmés -> agenda, salon d'annonces -> fil d'actu
async function discord() {
  const tok = process.env.DISCORD_BOT_TOKEN, g = site.discord?.guild, ch = site.discord?.channel
  if (!tok || !g) return
  const api = p => fetch(`https://discord.com/api/v10/${p}`, { headers: { Authorization: `Bot ${tok}` } }).then(r => (r.ok ? r.json() : Promise.reject(new Error(`Discord ${r.status}`))))
  const evs = await api(`guilds/${g}/scheduled-events`)
  for (const e of evs) {
    const ref = db.doc(`schedule/dc_${e.id}`), ex = await ref.get()
    if (ex.exists && ex.get('edited')) continue // corrigé à la main dans l'admin : on n'y touche plus
    const data = { title: e.name, when: Timestamp.fromDate(new Date(e.scheduled_start_time)), desc: (e.description || '').slice(0, 300), link: `https://discord.com/events/${g}/${e.id}`, source: 'discord', channel: 'cbtv', casters: [], kind: 'event' }
    await ref.set(ex.exists ? data : { ...data, announced: false }, { merge: true })
  }
  if (ch) {
    const msgs = await api(`channels/${ch}/messages?limit=10`)
    for (const m of msgs) {
      const at = Date.parse(m.timestamp)
      if (Date.now() - at > 14 * 864e5 || !m.content) continue
      const ref = db.doc(`feed/dc_${m.id}`)
      if ((await ref.get()).exists) continue
      const img = m.attachments?.find(a => /^image\//.test(a.content_type || ''))?.url || ''
      await ref.set({ type: 'news', creator: 'cbtv', title: 'Annonce Discord', body: m.content.replace(/<[@#&!]+\d+>/g, '').slice(0, 400), img, link: `https://discord.com/channels/${g}/${ch}/${m.id}`, at, pushed: Date.now() - at > 3600e3 })
    }
  }
  console.log('Discord :', evs.length, 'événements')
}

// Planning Twitch (facultatif, avec les clés Twitch) : les créneaux réguliers arrivent dans l'agenda
async function twitchSchedule() {
  const id = process.env.TWITCH_CLIENT_ID, secret = process.env.TWITCH_CLIENT_SECRET
  if (!id || !secret) return
  const tok = (await (await fetch(`https://id.twitch.tv/oauth2/token?client_id=${id}&client_secret=${secret}&grant_type=client_credentials`, { method: 'POST' })).json()).access_token
  const H = { 'Client-Id': id, Authorization: `Bearer ${tok}` }
  let n = 0
  for (const c of channels.filter(c => c.twitch)) {
    const u = (await (await fetch(`https://api.twitch.tv/helix/users?login=${c.twitch}`, { headers: H })).json()).data?.[0]
    if (!u) continue
    const r = await fetch(`https://api.twitch.tv/helix/schedule?broadcaster_id=${u.id}&first=20`, { headers: H })
    if (!r.ok) continue
    const segs = (await r.json()).data?.segments || []
    for (const s of segs.filter(s => !s.canceled_until && Date.parse(s.start_time) < Date.now() + 21 * 864e5)) {
      const ref = db.doc(`schedule/tw_${s.id.slice(0, 120).replace(/[^\w-]/g, '')}`), ex = await ref.get()
      if (ex.exists && ex.get('edited')) continue // corrigé à la main dans l'admin : on n'y touche plus
      const data = { title: s.title || `${c.id.toUpperCase()} en live`, when: Timestamp.fromDate(new Date(s.start_time)), desc: s.category?.name || '', link: `https://www.twitch.tv/${c.twitch}/schedule`, source: 'twitch', channel: c.id, casters: c.id === 'cbtv' ? [] : [c.id], kind: 'show' }
      await ref.set(ex.exists ? data : { ...data, announced: false }, { merge: true }); n++
    }
  }
  console.log('Planning Twitch :', n, 'créneaux')
}

/* ---------- points du jeu ---------- */
const POINTS = { pronoPlay: 10, pronoWin: 100, poll: 5, bingoLine: 50, tier: 20, clipVote: 5, clipWin: 50, day: 10, watch: 20, sub: 30 }
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function bingoGrid(uid, sid, n) { const r = rng(hash(uid + ':' + sid)), a = Array.from({ length: n }, (_, i) => i); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a.slice(0, 16) }
const LINES = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11], [12, 13, 14, 15], [0, 4, 8, 12], [1, 5, 9, 13], [2, 6, 10, 14], [3, 7, 11, 15], [0, 5, 10, 15], [3, 6, 9, 12]]

/* ---------- quiz du jour (même calcul que src/lib/fun.ts) ---------- */
const PANTHEON = JSON.parse(readFileSync(new URL('../src/data/pantheon.json', import.meta.url), 'utf8'))
const COPAINS = JSON.parse(readFileSync(new URL('../src/data/copains.json', import.meta.url), 'utf8'))
const COP_IDS = new Set(COPAINS.map(e => e.id))
const SC2 = JSON.parse(readFileSync(new URL('../src/data/sc2.json', import.meta.url), 'utf8'))
const QUIZ = JSON.parse(readFileSync(new URL('../src/data/quiz.json', import.meta.url), 'utf8'))
const QUIZ_PTS = 15
function quizOf(day) {
  const n = QUIZ.length, cycle = Math.floor(day / n), r = rng(hash('cbtv-quiz:' + cycle))
  const order = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  return QUIZ[order[day % n]]
}

// Question du jour : un jour sur deux, une question « joueurs » tirée du classement Aligulac
// (nationalité, équipe, mieux classé), sinon la banque experte. Enregistrée dans quizq/{jour} : l'app la lit, le score s'y réfère.
const qCache = new Map()
const COUNTRY = new Intl.DisplayNames(['fr'], { type: 'region' })
const RACE_FR = { T: 'Terran', Z: 'Zerg', P: 'Protoss', R: 'Random' }
function playerQuestion(day, album) {
  const teams = new Map((album.teams || []).map(t => [t[0], t[1]]))
  const pl = (album.players || []).filter(p => p[5] > 0 && p[5] <= 60).map(p => ({ tag: p[1], race: p[2], cc: p[3], team: teams.get(p[4]) || '', rank: p[5] }))
  if (pl.length < 12) return null
  const r = rng(hash('cbtv-pq:' + day)), pick = a => a[Math.floor(r() * a.length)]
  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
  const build = (q, good, bad, why) => { const a = shuffle([good, ...bad.slice(0, 3)]); return { q, a, ok: a.indexOf(good), why, kind: 'joueurs' } }
  const name = cc => { try { return COUNTRY.of(cc.toUpperCase()) || cc } catch { return cc } }
  for (let t = 0; t < 12; t++) {
    const kind = Math.floor(r() * 4), p = pick(pl)
    if (kind === 0 && p.cc) {
      const others = shuffle([...new Set(pl.map(x => x.cc).filter(c => c && c !== p.cc))])
      if (others.length >= 3) return build(`De quel pays vient ${p.tag} ?`, name(p.cc), others.map(name), `${p.tag} (${RACE_FR[p.race] || p.race}) est n°${p.rank} mondial sur Aligulac.`)
    }
    if (kind === 1 && p.team) {
      const others = shuffle([...new Set(pl.map(x => x.team).filter(x => x && x !== p.team))])
      if (others.length >= 3) return build(`Pour quelle équipe joue ${p.tag} ?`, p.team, others, `${p.tag} défend les couleurs de ${p.team} (classement Aligulac du moment).`)
    }
    if (kind === 2) {
      const four = shuffle(pl).slice(0, 4), best = four.reduce((a, b) => (a.rank < b.rank ? a : b))
      return build('Lequel de ces joueurs est le mieux classé sur Aligulac en ce moment ?', best.tag, four.filter(x => x !== best).map(x => x.tag), four.sort((a, b) => a.rank - b.rank).map(x => `${x.tag} n°${x.rank}`).join(' · '))
    }
    if (kind === 3 && p.cc) {
      const others = shuffle(pl.filter(x => x.cc && x.cc !== p.cc)).map(x => x.tag)
      if (others.length >= 3) return build(`Lequel de ces joueurs est originaire de ce pays : ${name(p.cc)} ?`, p.tag, others, `${p.tag} : ${name(p.cc)}, ${RACE_FR[p.race] || p.race}, n°${p.rank} mondial.`)
    }
  }
  return null
}
async function questionFor(day) {
  if (qCache.has(day)) return qCache.get(day)
  const ref = db.doc(`quizq/${day}`), cur = (await ref.get()).data()
  let q = cur?.q ? cur : null
  if (!q) {
    const today = Math.floor(Date.now() / 864e5)
    if (day === today) {
      const album = day % 2 === 0 ? (await db.doc('public/album').get()).data() : null
      q = (album && playerQuestion(day, album)) || { ...quizOf(day), kind: 'expert' }
      await ref.set({ ...q, day })
    } else q = quizOf(day)
  }
  qCache.set(day, q)
  return q
}

/* ---------- actus StarCraft de TL.net (flux RSS public), pour Commu › Actu ---------- */
async function tlNews() {
  const dec = t => t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]+>/g, '').trim()
  for (const url of ['https://tl.net/rss/news.xml', 'https://www.teamliquid.net/rss/news.xml']) {
    const r = await fetch(url, { headers: { 'User-Agent': 'CBTV-album-sync/1.0' } }).catch(e => { console.log('TL.net :', url, e.message); return null })
    if (!r?.ok) { console.log('TL.net :', url, r?.status); continue }
    const xml = await r.text()
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
      const g = k => dec((m[1].match(new RegExp(`<${k}[^>]*>([\\s\\S]*?)</${k}>`)) || [])[1] || '')
      // image : pièce jointe du flux, media:content / thumbnail, ou première image de la description
      const raw = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
      const img = (raw.match(/<(?:enclosure|media:content|media:thumbnail)[^>]*url="([^"]+)"/) || raw.match(/<img[^>]*src="([^"]+)"/) || [])[1] || ''
      return { title: g('title').slice(0, 160), url: g('link'), at: Date.parse(g('pubDate')) || 0, img: /^https:\/\//.test(img) ? img : '' }
    }).filter(x => x.title && /^https:\/\/(www\.)?(tl|teamliquid)\.net\//.test(x.url)).slice(0, 6)
    if (!items.length) { console.log('TL.net : flux vide', url); continue }
    // sans image dans le flux : l'image de partage de l'article (og:image), pour les 5 premières seulement
    const old = (await db.doc('public/tlnews').get()).data()?.items || []
    for (const it of items.slice(0, 5)) {
      if (it.img) continue
      const known = old.find(o => o.url === it.url && o.img)
      if (known) { it.img = known.img; continue }
      const h = await fetch(it.url, { headers: { 'User-Agent': 'CBTV-album-sync/1.0' } }).then(r => (r.ok ? r.text() : '')).catch(() => '')
      const og = (h.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || h.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) || [])[1] || ''
      if (/^https:\/\//.test(og)) it.img = og.replace(/&amp;/g, '&')
    }
    await db.doc('public/tlnews').set({ items, at: Date.now(), src: url })
    console.log('TL.net :', items.length, 'actus,', items.filter(x => x.img).length, 'avec image')
    return
  }
}

/* ---------- album de cartes : tirages faits ici, jamais sur le téléphone ---------- */
const grants = {} // uid -> { n, rare, live }
function grant(uid, n, o = {}) { if (!uid) return; const g = (grants[uid] ||= { n: 0, rare: 0, live: false, pk: [] }); g.n += n; g.rare += o.rare || 0; if (o.live) g.live = true; if (o.pk !== undefined) g.pk.push(o.pk) }
// boosters : un à minuit, un à midi (heure de Paris) ; créneau = demi-journée de Paris
const parisOff = t => { const p = new Date(t).toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }); return Date.parse(p.replace(' ', 'T') + 'Z') - Math.floor(t / 1000) * 1000 }
const parisSlot = t => Math.floor((t + parisOff(t)) / 432e5)
const DROP = { myth: 0.01, leg: 0.05, epic: 0.14, rare: 0.3, unc: 0.5, com: 0 }
const pTier = r => (r <= 10 ? 'leg' : r <= 25 ? 'epic' : r <= 50 ? 'rare' : 'unc')
const tTier = r => (r <= 2 ? 'leg' : r <= 5 ? 'epic' : r <= 10 ? 'rare' : 'unc')
const MYTHS = ['m-cbtv', 'm-tkl', 'm-funka', 'm-koka']
let albumCache = null
async function albumPool() {
  if (albumCache && Date.now() - albumCache.at < 600e3) return albumCache
  const d = (await db.doc('public/album').get()).data()
  // cartes spéciales réglées dans l'admin (Yogo par défaut)
  const cfg = (await db.doc('config/album').get()).data() || {}
  // spéciales (copains…), Panthéon (Yogo compris) et personnages de StarCraft II, chacun avec sa rareté
  const cfgIds = new Set((cfg.cards || []).map(e => e.id)) // un copain modifié dans l'admin remplace celui du fichier (off = retiré)
  const extra = [...COPAINS.filter(e => !cfgIds.has(e.id)), ...(cfg.cards || []).filter(e => !e.off), ...(cfg.pantheon || PANTHEON).filter(e => !COP_IDS.has(e.id)).map(e => ({ ...e, tier: e.tier || 'leg' })), ...(cfg.sc2 || SC2)]
  const pool = { myth: [...MYTHS], leg: [], epic: [], rare: [], unc: [], com: [] }, tier = Object.fromEntries(MYTHS.map(m => [m, 'myth']))
  // les cartes Events ne sortent jamais des boosters : elles se débloquent en scannant le QR code sur place
  for (const e of extra) if (e.id && pool[e.tier]) { if (e.set !== 'Events') pool[e.tier].push(e.id); tier[e.id] = e.tier }
  for (const [id, , , , , rank] of d?.players || []) { const t = rank ? pTier(rank) : 'com'; tier['p' + id] = t; if (rank) pool[t].push('p' + id) }
  for (const [id, , rank] of d?.teams || []) { const t = rank ? tTier(rank) : 'unc'; tier['t' + id] = t; if (rank) pool[t].push('t' + id) }
  // rareté changée à la main dans l'admin (config/album.tierOver) : la carte change de paquet pour les tirages
  for (const [id, t] of Object.entries(cfg.tierOver || {})) {
    if (!tier[id] || !pool[t] || tier[id] === t) continue
    const was = pool[tier[id]].indexOf(id); if (was >= 0) { pool[tier[id]].splice(was, 1); pool[t].push(id) }
    tier[id] = t
  }
  // numéros de cartes figés : chaque nouvelle carte prend le numéro libre suivant, une fois pour toutes
  // (les numéros de départ sont enregistrés depuis l'admin, à l'identique de ce que voyaient les membres)
  if (d && cfg.nums && Object.keys(cfg.nums).length) {
    const RO = ['myth', 'leg', 'epic', 'rare', 'unc', 'com']
    const miss = Object.keys(tier).filter(id => !(id in cfg.nums)).sort((a, b) => RO.indexOf(tier[a]) - RO.indexOf(tier[b]) || a.localeCompare(b))
    if (miss.length) {
      let k = Math.max(0, ...Object.values(cfg.nums))
      const add = Object.fromEntries(miss.map(id => [id, ++k]))
      await db.doc('config/album').set({ nums: add }, { merge: true })
      console.log('Album :', miss.length, 'nouvelle(s) carte(s) numérotée(s)', `(${Object.values(add)[0]} à ${k})`)
    }
  }
  albumCache = { at: Date.now(), ready: !!d, pool, tier }
  return albumCache
}
function drawOne(pool, rareUp) {
  const ts = Object.keys(DROP).filter(t => DROP[t] > 0 && pool[t].length && (!rareUp || ['myth', 'leg', 'epic', 'rare'].includes(t)))
  const sum = ts.reduce((a, t) => a + DROP[t], 0)
  let r = Math.random() * sum
  for (const t of ts) { r -= DROP[t]; if (r <= 0) return pool[t][Math.floor(Math.random() * pool[t].length)] }
  const t = ts[ts.length - 1]; return pool[t][Math.floor(Math.random() * pool[t].length)]
}
// remise à zéro demandée depuis l'admin (albumResets) : l'album du membre repart de zéro, avec ses 10 boosters de bienvenue
let resetAllDone = false
async function albumResets() {
  if (process.env.RESET_ALL_ALBUMS && !resetAllDone) { resetAllDone = true; await db.collection('albumResets').add({ all: true, points: process.env.RESET_ALL_ALBUMS === 'tout', status: 'pending', at: Date.now(), by: 'workflow' }) }
  for (const d of (await db.collection('albumResets').where('status', '==', 'pending').limit(20).get()).docs) {
    if (d.get('all')) { // tous les albums : vidés, échanges en cours annulés, 10 boosters de bienvenue pour chaque compte
      const uids = new Set([...(await db.collection('album').select().get()).docs.map(x => x.id), ...(await db.collection('users').select().get()).docs.map(x => x.id)])
      const albums = (await db.collection('album').select().get()).docs
      for (let i = 0; i < albums.length; i += 400) { const b = db.batch(); albums.slice(i, i + 400).forEach(x => b.delete(x.ref)); await b.commit() }
      for (const st of ['open', 'accepted', 'gift']) for (const t of (await db.collection('trades').where('status', '==', st).get()).docs) await t.ref.update({ status: 'cancelled', reason: 'Remise à zéro des albums' })
      if (d.get('points')) { const ps = (await db.collection('points').select().get()).docs; for (let i = 0; i < ps.length; i += 400) { const b = db.batch(); ps.slice(i, i + 400).forEach(x => b.delete(x.ref)); await b.commit() } }
      const slot = parisSlot(Date.now()); uids.forEach(uid => grant(uid, 0, { pk: slot }))
      await d.ref.update({ status: 'done', doneAt: Date.now(), n: uids.size, albums: albums.length })
      console.log('Album : remise à zéro générale,', albums.length, 'albums vidés,', uids.size, 'comptes avec 10 boosters')
      continue
    }
    const uid = d.get('uid')
    if (uid) {
      await db.doc(`album/${uid}`).delete()
      grant(uid, 0, { pk: parisSlot(Date.now()) }) // 10 boosters de bienvenue tout de suite
      for (const t of (await db.collection('trades').where('from', '==', uid).where('status', '==', 'open').get()).docs) await t.ref.update({ status: 'cancelled' })
      for (const t of (await db.collection('trades').where('to', '==', uid).where('status', '==', 'open').get()).docs) await t.ref.update({ status: 'declined' })
    }
    await d.ref.update({ status: uid ? 'done' : 'failed', doneAt: Date.now() })
    console.log('Album : remise à zéro', uid ? 'faite' : 'sans membre')
  }
}
// expérience : chaque nouvelle carte rapporte des points Commu selon sa rareté, chaque booster aussi
const XP = { myth: 40, leg: 15, epic: 8, rare: 4, unc: 2, com: 1 }, XP_BOOSTER = 5
const ACH = JSON.parse(readFileSync(new URL('../src/data/achievements.json', import.meta.url), 'utf8'))
function achStats(cur, c, A) {
  const total = Object.values(A.pool).reduce((a, l) => a + l.length, 0), drawable = new Set(Object.values(A.pool).flat())
  const own = Object.keys(c).filter(id => c[id] > 0)
  return {
    comp: total ? Math.floor(own.filter(id => drawable.has(id)).length * 100 / total) : 0,
    packs: cur.nb || 0, leg: own.filter(id => A.tier[id] === 'leg').length, myth: own.filter(id => A.tier[id] === 'myth').length,
    trades: cur.ntr || 0, gifts: cur.ngf || 0,
  }
}
// tire n cartes, compte l'expérience, débloque les hauts faits (points + boosters offerts, tirés dans la foulée)
// hauts faits atteints avec les cartes collées : points et boosters offerts (scellés, à ouvrir)
function achCheck(cur, c, A) {
  const ach = { ...(cur.ach || {}) }, achLast = [...(cur.achLast || [])], unlocked = []
  let xp = 0, bonus = 0
  const st = achStats(cur, c, A)
  for (const a of ACH.filter(x => x.grp !== 'commu')) {
    const reached = a.tiers.filter(t => st[a.id] >= t).length
    for (let k = ach[a.id] || 0; k < reached; k++) { xp += a.pts[k]; bonus += a.boosters[k]; unlocked.push(`${a.label} ${k + 1}`); achLast.unshift({ id: a.id, t: k + 1, at: Date.now() }) }
    ach[a.id] = Math.max(ach[a.id] || 0, reached)
  }
  return { ach, achLast: achLast.slice(0, 12), xp, bonus, unlocked }
}
// hauts faits de la Commu (présence, lives, quiz, pronos, sondages…) : d'après les stats de points/{uid} ;
// mêmes récompenses que ceux de l'album (points + boosters offerts, scellés) et même liste de paliers dans album/{uid}.ach
const ACH_C = ACH.filter(x => x.grp === 'commu')
async function commuAch(uids) {
  let A = null, n = 0
  const month = new Date().toISOString().slice(0, 7), dayParis = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
  for (const uid of uids) {
    const s = (await db.doc(`points/${uid}`).get()).get('stats') || {}
    const pre = (await db.doc(`album/${uid}`).get()).get('ach') || {}
    if (!ACH_C.some(a => a.tiers.filter(t => (s[a.stat] || 0) >= t).length > (pre[a.id] || 0))) continue
    if (!A) A = await albumPool()
    let res = null
    await db.runTransaction(async tx => {
      const ref = db.doc(`album/${uid}`), snap = await tx.get(ref), cur = snap.data() || {}
      const ach = { ...(cur.ach || {}) }, achLast = [...(cur.achLast || [])], unlocked = []
      let xp = 0, bonus = 0
      for (const a of ACH_C) {
        const reached = a.tiers.filter(t => (s[a.stat] || 0) >= t).length
        for (let k = ach[a.id] || 0; k < reached; k++) { xp += a.pts[k]; bonus += a.boosters[k]; unlocked.push(`${a.label} ${k + 1}`); achLast.unshift({ id: a.id, t: k + 1, at: Date.now() }) }
        ach[a.id] = Math.max(ach[a.id] || 0, reached)
      }
      if (!unlocked.length) return
      const upd = { ach, achLast: achLast.slice(0, 12) }
      // boosters offerts : tirés tout de suite si l'album existe et que le classement Aligulac est prêt, sinon mis de côté
      if (bonus) { if (A.ready && snap.exists) upd.sq = [...(cur.sq || []), ...drawN(A, bonus * 5)]; else upd.pending = (cur.pending || 0) + bonus * 5 }
      tx.set(ref, upd, { merge: true })
      res = { xp, unlocked }
    })
    if (!res) continue
    n++
    if (res.xp) await db.doc(`points/${uid}`).set({ total: FieldValue.increment(res.xp), months: { [month]: FieldValue.increment(res.xp) }, stats: { achXp: FieldValue.increment(res.xp) }, act: { [dayParis]: { p: FieldValue.increment(res.xp) } } }, { merge: true })
    await userNotify(uid, 'boosters', 'Haut fait débloqué !', res.unlocked.join(' · ') + ' : points et boosters offerts', '/commu/album')
  }
  if (n) console.log('Hauts faits Commu débloqués :', n, 'membre(s)')
}
const drawN = (A, n) => Array.from({ length: n }, () => drawOne(A.pool, false))
// boosters : les cartes sont tirées mais restent SCELLÉES (sq) jusqu'à l'ouverture par le membre
async function albumApply(uid, n, A, add, meta = {}) {
  const ref = db.doc(`album/${uid}`), cur = (await ref.get()).data() || {}
  const r = achCheck(cur, cur.c || {}, A) // après un échange ou un don
  if (!n && !r.unlocked.length && !meta.set) return 0
  const u = (await db.doc(`users/${uid}`).get()).data() || {}
  await ref.set({ name: String(u.pseudo || u.name || cur.name || 'Membre').slice(0, 24), hidden: !!u.hidden, sq: [...(cur.sq || []), ...drawN(A, n + r.bonus * 5)], pending: 0, ach: r.ach, achLast: r.achLast, ...(meta.set || {}) }, { merge: true })
  if (r.xp) add(uid, r.xp, 'albumXp', r.xp)
  if (r.unlocked.length) await userNotify(uid, 'boosters', 'Haut fait débloqué !', r.unlocked.join(' · ') + ' : points et boosters offerts', '/commu/album')
  return n
}
// ouverture : le membre augmente op (boosters ouverts) ; les cartes passent alors des boosters scellés à l'album
async function albumOpens(A, add) {
  let opened = 0
  for (const d of (await db.collection('album').where('op', '>', 0).limit(300).get()).docs) {
    let res = null
    await db.runTransaction(async tx => {
      const cur = (await tx.get(d.ref)).data() || {}, sq = cur.sq || []
      const k = Math.min(cur.op || 0, Math.floor(sq.length / 5))
      if (!k) { tx.update(d.ref, { op: 0 }); res = null; return }
      const ids = sq.slice(0, k * 5), at = Date.now(), c = { ...(cur.c || {}) }, last = [...(cur.last || [])], t = {}
      let xp = XP_BOOSTER * k
      for (const id of ids) {
        const dup = !!c[id]
        if (!dup) { t[id] = at; xp += XP[A.tier[id]] || 1 }
        c[id] = (c[id] || 0) + 1
        last.unshift(dup ? { id, at, dup: true } : { id, at })
      }
      const nb = (cur.nb || 0) + k, r = achCheck({ ...cur, nb }, c, A)
      tx.update(d.ref, { c, t, last: last.slice(0, 60), nb, n: (cur.n || 0) + ids.length, op: (cur.op || 0) - k, sq: [...sq.slice(k * 5), ...drawN(A, r.bonus * 5)], ach: r.ach, achLast: r.achLast })
      res = { k, xp: xp + r.xp, unlocked: r.unlocked }
    })
    if (!res) continue
    opened += res.k
    add(d.id, res.xp, 'albumXp', res.xp)
    if (res.unlocked.length) await userNotify(d.id, 'boosters', 'Haut fait débloqué !', res.unlocked.join(' · ') + ' : points et boosters offerts', '/commu/album')
  }
  return opened
}
async function albumDraws(add) {
  await albumResets()
  const A = await albumPool()
  let drawn = 0
  // à minuit et à midi (heure de Paris) : un booster pour CHAQUE joueur, même s'il n'ouvre pas l'app (jusqu'à 10 en attente)
  const slot = parisSlot(Date.now()), slotRef = db.doc('meta/albumSlot'), lastSlot = (await slotRef.get()).get('slot')
  if (lastSlot !== slot) for (const d of (await db.collection('album').select('welcome', 'packSlot').get()).docs) if (d.get('welcome') && (d.get('packSlot') ?? 0) < slot) grant(d.id, 0, { pk: slot })
  for (const [uid, g] of Object.entries(grants)) {
    const ref = db.doc(`album/${uid}`), cur = (await ref.get()).data() || {}
    // les cartes ne viennent QUE des boosters : ceux des créneaux manqués s'additionnent, jusqu'à 10 boosters à ouvrir
    let n = 0
    const welcome = g.pk.length && !cur.welcome
    const sealed = Math.floor((cur.sq || []).length / 5) - (cur.op || 0) + Math.floor((cur.pending || 0) / 5)
    if (welcome) n = 50 // bienvenue : 10 boosters à ouvrir
    else if (g.pk.length) { const top = Math.max(...g.pk), from = cur.packSlot ?? top - 1; n = 5 * Math.max(0, Math.min(top - from, 10 - sealed)) }
    if (!n && !(cur.pending && A.ready)) continue
    const packs = g.pk.length ? { ...(welcome ? { welcome: true } : {}), packs: [...new Set([...g.pk, ...(cur.packs || [])])].sort((a, b) => b - a).slice(0, 4), packSlot: Math.max(...g.pk, cur.packSlot || 0) } : {}
    // sans classement Aligulac, on met les cartes de côté
    if (!A.ready) { await ref.set({ pending: FieldValue.increment(n), ...packs }, { merge: true }); continue }
    drawn += await albumApply(uid, n + (cur.pending || 0), A, add, { set: packs })
  }
  if (lastSlot !== slot) await slotRef.set({ slot, at: Date.now() })
  const op = A.ready ? await albumOpens(A, add) : 0
  const tr = A.ready ? await albumTrades(A, add) : 0
  const gf = await albumAdminGifts(A)
  const ev = await albumEvents(A)
  if (drawn || op || tr || gf || ev) console.log('Album :', drawn, 'cartes mises en boosters,', op, 'boosters ouverts,', tr, 'échanges ou dons,', gf, 'cadeaux de l\'équipe,', ev, 'cartes d\'event scannées')
}

// Échanges et dons entre membres : seulement des doubles, vérifiés et faits en une seule transaction
// notification à un membre précis (tous ses appareils), sauf s'il a coupé ce type dans ses réglages
async function userNotify(uid, kind, title, body, path) {
  if (!uid) return
  const f = (await db.doc(`users/${uid}`).get()).get('follows')
  if (Array.isArray(f) && f.includes('-' + kind)) return
  const tokens = (await db.collection('pushTokens').where('uid', '==', uid).limit(20).get()).docs.map(d => d.id)
  if (!tokens.length) return
  const ok = await pushTo(tokens, title, body, path).catch(e => (console.log('Notification membre échouée :', e.message), 0))
  if (ok) console.log('Notification membre :', kind, ok, 'appareil(s)')
}
const nCards = n => `${n} carte${n > 1 ? 's' : ''}`
async function albumTrades(A, add) {
  let n = 0
  // nouvelles propositions : prévenir le destinataire
  for (const d of (await db.collection('trades').where('status', '==', 'open').limit(300).get()).docs) {
    const t = d.data()
    if (t.notified) continue
    await userNotify(t.to, 'trades', (t.give || []).length ? 'Nouvelle proposition d\'échange' : 'Demande de carte', (t.give || []).length ? `${t.fromName || 'Un membre'} te propose ${nCards((t.give || []).length)} contre ${nCards((t.want || []).length)}` : `${t.fromName || 'Un membre'} te demande ${nCards((t.want || []).length)} en don (un de tes doubles)`, '/commu/album')
    await d.ref.update({ notified: true })
  }
  for (const d of (await db.collection('trades').where('status', 'in', ['accepted', 'gift']).limit(100).get()).docs) {
    const t = d.data()
    try {
      await db.runTransaction(async tx => {
        const ra = db.doc(`album/${t.from}`), rb = db.doc(`album/${t.to}`)
        const [a, b] = (await tx.getAll(ra, rb)).map(x => x.data() || {})
        const ca = { ...(a.c || {}) }, cb = { ...(b.c || {}) }
        const give = t.give || [], want = t.status === 'gift' ? [] : (t.want || [])
        // doubles réservés par les autres propositions en attente de chacun
        const resOf = async uid => { const r = {}; for (const o of (await tx.get(db.collection('trades').where('from', '==', uid).where('status', '==', 'open'))).docs) if (o.id !== d.id) for (const id of o.get('give') || []) r[id] = (r[id] || 0) + 1; return r }
        const rA = give.length ? await resOf(t.from) : {}, rB = want.length ? await resOf(t.to) : {}
        const okA = give.every(id => (ca[id] || 0) - (rA[id] || 0) >= 2), okB = want.every(id => (cb[id] || 0) - (rB[id] || 0) >= 2)
        if (!okA || !okB || (!give.length && !want.length)) {
          tx.update(d.ref, { status: 'failed', reason: !okA ? `${t.fromName || 'L\'expéditeur'} n'a plus ces doubles (ou ils sont réservés ailleurs)` : `${t.toName || 'Le destinataire'} n'a plus ces doubles (ou ils sont réservés ailleurs)`, doneAt: Date.now() }); return
        }
        const at = Date.now(), how = t.status === 'gift' ? 'gift' : 'trade'
        const tA = {}, tB = {}
        give.forEach(id => { ca[id]--; if (!cb[id]) tB[id] = at; cb[id] = (cb[id] || 0) + 1 })
        want.forEach(id => { cb[id]--; if (!ca[id]) tA[id] = at; ca[id] = (ca[id] || 0) + 1 })
        tx.set(ra, { c: ca, t: tA, last: [...want.map(id => ({ id, at, from: t.toName || 'un membre', how })), ...(a.last || [])].slice(0, 60) }, { merge: true })
        tx.set(rb, { c: cb, t: tB, last: [...give.map(id => ({ id, at, from: t.fromName || 'un membre', how, ...(t.msg ? { msg: t.msg } : {}) })), ...(b.last || [])].slice(0, 60) }, { merge: true })
        tx.update(d.ref, { status: 'done', doneAt: at })
      })
      n++
      // compteurs des hauts faits (échanges, cartes offertes) puis vérification des paliers
      await db.doc(`album/${t.from}`).set(t.status === 'gift' ? { ngf: FieldValue.increment((t.give || []).length) } : { ntr: FieldValue.increment(1) }, { merge: true })
      if (t.status !== 'gift') await db.doc(`album/${t.to}`).set({ ntr: FieldValue.increment(1) }, { merge: true })
      for (const u of [t.from, t.to]) await albumApply(u, 0, A, add)
      if (t.status === 'gift') await userNotify(t.to, 'trades', 'Tu as reçu un cadeau', `${t.fromName || 'Un membre'} t'offre ${nCards((t.give || []).length)}${t.msg ? ' : « ' + String(t.msg).slice(0, 60) + ' »' : ''}`, '/commu/album')
      else await userNotify(t.from, 'trades', 'Échange accepté', `${t.toName || 'Un membre'} a accepté ton échange`, '/commu/album')
    } catch (e) { console.log('Échange', d.id, 'erreur :', e.message) }
  }
  return n
}

// Cartes offertes par l'équipe : à tout le monde, à une liste de pseudos, aux viewers du live, aux membres venus aujourd'hui
async function albumAdminGifts(A) {
  let n = 0
  for (const d of (await db.collection('albumGifts').where('status', '==', 'pending').limit(10).get()).docs) {
    const g = d.data(), cards = (g.cards || []).filter(id => A.tier[id])
    if (!cards.length) { await d.ref.update({ status: 'failed', reason: 'Carte inconnue' }); continue }
    const uids = new Set(), missing = []
    if (g.target === 'all') { for (const col of ['users', 'points', 'album']) (await db.collection(col).select().get()).docs.forEach(x => uids.add(x.id)) }
    else if (g.target === 'now') { const since = Timestamp.fromMillis(Date.now() - 5 * 60e3); (await db.collection('presence').where('at', '>', since).get()).docs.forEach(x => { if (!g.ch || x.get('ch') === g.ch) uids.add(x.id) }) }
    else if (g.target === 'live') { const since = Timestamp.fromMillis(Date.now() - (Number(g.hours) || 6) * 3600e3); (await db.collection('hypeTaps').where('at', '>', since).get()).docs.forEach(x => uids.add(x.id)) }
    else if (g.target === 'today') { const since = Timestamp.fromMillis(Math.floor(Date.now() / 864e5) * 864e5); (await db.collection('checkins').where('at', '>=', since).get()).docs.forEach(x => uids.add(x.get('uid'))) }
    else {
      const idx = new Map()
      for (const col of ['points', 'album', 'users']) for (const x of (await db.collection(col).get()).docs) for (const k of [x.get('name'), x.get('pseudo')]) if (k) idx.set(String(k).trim().toLowerCase(), x.id)
      for (const nm of g.names || []) { const id = idx.get(String(nm).trim().toLowerCase()); if (id) uids.add(id); else missing.push(nm) }
    }
    const list = [...uids].filter(Boolean), at = Date.now()
    for (let i = 0; i < list.length; i += 200) {
      const part = list.slice(i, i + 200), docs = await db.getAll(...part.map(u => db.doc(`album/${u}`)))
      const b = db.batch()
      part.forEach((u, k) => {
        const cur = docs[k].data() || {}, c = { ...(cur.c || {}) }
        const tn = {}
        cards.forEach(id => { if (!c[id]) tn[id] = at; c[id] = (c[id] || 0) + 1 })
        b.set(docs[k].ref, { c, t: tn, last: [...cards.map(id => ({ id, at, from: 'La CBTV', how: 'admin', ...(g.msg ? { msg: String(g.msg).slice(0, 140) } : {}) })), ...(cur.last || [])].slice(0, 60) }, { merge: true })
      })
      await b.commit()
    }
    await d.ref.update({ status: 'done', n: list.length, missing, doneAt: at }); n++
  }
  return n
}

// Cartes Events : le membre scanne le QR code sur place (claims/{uid}_{code}) ; le code secret est vérifié ici
async function albumEvents(A) {
  let n = 0
  for (const d of (await db.collection('claims').where('status', '==', 'pending').limit(30).get()).docs) {
    const cl = d.data(), code = String(cl.code || '').toUpperCase(), now = Date.now()
    const bad = reason => d.ref.update({ status: 'bad', reason, doneAt: now })
    if (!cl.uid || d.id !== `${cl.uid}_${code}`) { await bad('Demande invalide.'); continue }
    const evRef = db.doc(`eventCodes/${code}`), ev = (await evRef.get()).data()
    if (!ev) { await bad('Code inconnu : vérifie le QR code.'); continue }
    if (ev.off) { await bad('Ce QR code a été désactivé.'); continue }
    if (!A.tier[ev.card]) { await bad('Cette carte n\'existe plus.'); continue }
    if (ev.date) { // valable le jour de l'event (heure de Paris), jusqu'à 6 h le lendemain
      const t0 = Date.parse(ev.date + 'T00:00:00Z') - parisOff(Date.parse(ev.date + 'T12:00:00Z')), t1 = t0 + 30 * 3600e3
      if (now < t0) { await bad('Trop tôt : ce code s\'ouvre le jour de l\'event.'); continue }
      if (now > t1) { await bad('L\'event est terminé : ce code n\'est plus valable.'); continue }
    }
    const ref = db.doc(`album/${cl.uid}`), cur = (await ref.get()).data() || {}
    if (cur.c?.[ev.card]) { await d.ref.update({ status: 'already', card: ev.card, doneAt: now }); continue }
    const u = cur.name ? {} : (await db.doc(`users/${cl.uid}`).get()).data() || {}
    await ref.set({ ...(cur.name ? {} : { name: String(u.pseudo || u.name || 'Membre').slice(0, 24) }), c: { [ev.card]: 1 }, t: { [ev.card]: now }, last: [{ id: ev.card, at: now, how: 'event', from: String(ev.place || 'l\'event').slice(0, 40) }, ...(cur.last || [])].slice(0, 60) }, { merge: true })
    await evRef.update({ uses: FieldValue.increment(1) })
    await d.ref.update({ status: 'done', card: ev.card, doneAt: now }); n++
  }
  return n
}

// photo publique d'un membre : lien d'image tel quel ; photo envoyée depuis l'appareil (data:) -> « avatar » (lue dans avatars/{uid})
const pubPhoto = u => { const a = u.avatar || ''; return a.startsWith('data:') ? 'avatar' : a || u.photo || '' }

/* ---------- album : photos des joueurs et logos des équipes ---------- */
// Sources vérifiées : Wikidata (identifiant Aligulac -> photo Wikimedia Commons, chaîne Twitch, logo),
// et Twitch seulement quand la chaîne est sûre (donnée par Wikidata, ou bio qui parle de StarCraft).
const WD_UA = { 'User-Agent': 'CBTV-album-sync/1.0 (https://app-cbtv.web.app)', Accept: 'application/sparql-results+json' }
async function sparql(q) {
  const r = await fetch('https://query.wikidata.org/sparql?query=' + encodeURIComponent(q), { headers: WD_UA })
  if (!r.ok) throw new Error('Wikidata ' + r.status)
  return (await r.json()).results.bindings.map(b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])))
}
async function wdProp(search) {
  const r = await fetch(`https://www.wikidata.org/w/api.php?action=wbsearchentities&type=property&language=en&format=json&search=${encodeURIComponent(search)}`, { headers: WD_UA })
  return (await r.json()).search?.[0]?.id || ''
}
const fileOf = u => decodeURIComponent(String(u).split('/Special:FilePath/')[1] || '')
async function commonsCredits(files) {
  const out = {}
  for (let i = 0; i < files.length; i += 40) {
    const t = files.slice(i, i + 40).map(f => 'File:' + f).join('|')
    const r = await fetch(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=360&titles=${encodeURIComponent(t)}`, { headers: WD_UA }).then(x => x.json()).catch(() => ({}))
    for (const pg of Object.values(r.query?.pages || {})) {
      const ii = pg.imageinfo?.[0]; if (!ii) continue
      const m = ii.extmetadata || {}, txt = h => String(h?.value || '').replace(/<[^>]+>/g, '').trim()
      out[pg.title.replace(/^File:/, '').replace(/ /g, '_')] = { img: ii.thumburl || ii.url, by: `${txt(m.Artist) || 'Auteur inconnu'} · ${txt(m.LicenseShortName) || 'licence libre'} · Wikimedia Commons`, src: ii.descriptionurl }
    }
  }
  return out
}
async function twitchCheck(login) {
  const h = await (await fetch(`https://www.twitch.tv/${login}`)).text().catch(() => '')
  const img = h.match(/property=["']og:image["'] content=["']([^"']+profile_image[^"']+)["']/)?.[1] || ''
  const bio = h.match(/name="description" content="([^"]*)"/)?.[1] || ''
  return { img: /user-default-pictures/.test(img) ? '' : img, bio, sc2: /starcraft|sc2|\bzerg\b|\bterran\b|\bprotoss\b/i.test(bio) }
}
// image LIBRE de l'article Wikipédia (pilicense=free : seulement ce qui est sur Commons), article vérifié par sa description
async function wpFree(name, re) {
  const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9\u3131-\uD79D]/g, '')
  for (const w of ['en', 'fr', 'ko', 'de', 'ru']) {
    const r = await fetch(`https://${w}.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=4&gsrsearch=${encodeURIComponent(name + ' StarCraft')}&prop=pageimages|description|extracts&exintro=1&explaintext=1&exchars=300&piprop=name&pilicense=free`, { headers: WD_UA }).then(x => x.json()).catch(() => ({}))
    const pages = Object.values(r.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0))
    const hit = pages.find(pg => pg.pageimage && norm(pg.title + ' ' + (pg.extract || '')).includes(norm(name)) && re.test((pg.description || '') + ' ' + (pg.extract || '')))
    if (hit) { const f = hit.pageimage.replace(/ /g, '_'), c = await commonsCredits([f]); if (c[f]) return c[f] }
    await new Promise(r => setTimeout(r, 250))
  }
  return null
}
// cartes StarCraft II : illustrations officielles (© Blizzard) publiées par le StarCraft Wiki (Fandom), sinon Wikipédia anglais
const FANDOM = 'https://starcraft.fandom.com/api.php?format=json&'
async function sc2Art(e) {
  const by = '© Blizzard Entertainment · StarCraft Wiki'
  if (e.sub === 'Race') { // emblème de la race : fichier « insignia / icon / logo » du wiki
    for (const q of [`${e.name} insignia`, `${e.name} icon`, `${e.name} logo`]) {
      const r = await fetch(FANDOM + `action=query&list=search&srnamespace=6&srlimit=10&srsearch=${encodeURIComponent(q)}`, { headers: WD_UA }).then(x => x.json()).catch(() => ({}))
      const f = (r.query?.search || []).map(x => x.title).find(t => new RegExp(e.name, 'i').test(t) && /insignia|icon|logo|emblem|symbol/i.test(t) && /\.(png|svg|jpe?g|webp)$/i.test(t))
      if (f) {
        const ii = await fetch(FANDOM + `action=query&prop=imageinfo&iiprop=url&iiurlwidth=400&titles=${encodeURIComponent(f)}`, { headers: WD_UA }).then(x => x.json()).catch(() => ({}))
        const pg = Object.values(ii.query?.pages || {})[0]?.imageinfo?.[0]
        if (pg) return { img: pg.thumburl || pg.url, by, src: pg.descriptionurl || '' }
      }
    }
    return null
  }
  const title = e.wiki || e.name
  const r = await fetch(FANDOM + `action=query&redirects=1&prop=pageimages|info&inprop=url&piprop=original|thumbnail&pithumbsize=500&titles=${encodeURIComponent(title)}`, { headers: WD_UA }).then(x => x.json()).catch(() => ({}))
  const pg = Object.values(r.query?.pages || {})[0]
  const src = pg?.thumbnail?.source || pg?.original?.source
  if (src) return { img: src, by, src: pg.fullurl || '' }
  const w = await fetch(`https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages|info&inprop=url&piprop=thumbnail&pithumbsize=500&titles=${encodeURIComponent(e.q || title)}`, { headers: WD_UA }).then(x => x.json()).catch(() => ({}))
  const wp = Object.values(w.query?.pages || {})[0]
  return wp?.thumbnail?.source ? { img: wp.thumbnail.source, by: '© Blizzard Entertainment · Wikipédia', src: wp.fullurl || '' } : null
}
// liens d'images cassés (avatar Twitch changé, fichier retiré) : vérifiés une fois par jour ;
// un avatar Twitch mort est remplacé par l'actuel, sinon l'image est retirée (la carte affiche sa race ou ses initiales)
async function albumMediaHeal() {
  const ref = db.doc('public/albumMedia'), cur = (await ref.get()).data() || {}
  if (!cur.at || Date.now() - (cur.healAt || 0) < 864e5) return
  const upd = { healAt: Date.now() }
  let n = 0, dead = 0, fixed = 0
  for (const sec of ['p', 't', 'h']) for (const [k, e] of Object.entries(cur[sec] || {})) {
    if (!e?.img) continue
    const st = await fetch(e.img, { method: 'HEAD', headers: { 'User-Agent': WD_UA['User-Agent'] } }).then(r => r.status).catch(() => 0); n++
    await new Promise(r => setTimeout(r, 150))
    if (st !== 404 && st !== 410) continue
    dead++
    const login = (e.src || '').match(/twitch\.tv\/([\w-]+)/)?.[1]
    const c = login ? await twitchCheck(login).catch(() => ({})) : {}
    ;(upd[sec] ||= {})[k] = c.img && c.img !== e.img ? { ...e, img: c.img } : FieldValue.delete()
    if (c.img && c.img !== e.img) fixed++
  }
  await ref.set(upd, { merge: true })
  console.log('Album médias : liens vérifiés', n, '· cassés', dead, '· remplacés', fixed)
}
async function albumMedia() {
  const ref = db.doc('public/albumMedia'), cur = (await ref.get()).data() || {}
  const album = (await db.doc('public/album').get()).data()
  if (cur.v === 7 && cur.at && Date.now() - cur.at < 6.5 * 864e5 && cur.n === (album?.players?.length || 0) && cur.nt === (album?.teams?.length || 0)) return
  const pAl = await wdProp('Aligulac player ID'), tw = await wdProp('Twitch channel ID') || 'P5797'
  if (!pAl) return console.log('Album médias : propriété Aligulac introuvable sur Wikidata')
  const rows = await sparql(`SELECT ?item ?label ?al ?img ?tw WHERE { ?item wdt:${pAl} ?al . OPTIONAL { ?item wdt:P18 ?img } OPTIONAL { ?item wdt:${tw} ?tw } OPTIONAL { ?item rdfs:label ?label FILTER(lang(?label) = "en") } }`)
  const players = album?.players || []
  const tagOf = new Map(players.map(p => [String(p[0]), p[1]]))
  const p = {}, files = new Set(), twitch = {}
  for (const r of rows) {
    const key = 'p' + String(r.al).replace(/\D.*$/, '')
    const e = (p[key] ||= { tag: tagOf.get(key.slice(1)) || r.label || '' })
    if (r.img && !e.file) { e.file = fileOf(r.img).replace(/ /g, '_'); files.add(e.file) }
    if (r.tw && !twitch[key]) twitch[key] = r.tw
  }
  const cred = await commonsCredits([...files])
  for (const [k, e] of Object.entries(p)) { if (e.file && cred[e.file]) Object.assign(e, cred[e.file]); delete e.file }
  // avatar Twitch : chaîne donnée par Wikidata (pas de photo Commons), sinon pseudo du joueur si sa bio parle de StarCraft (classés seulement, une fois)
  let tchk = 0
  const tried = new Set(cur.tried || [])
  const cand = [...Object.entries(twitch).filter(([k]) => !p[k]?.img).map(([k, l]) => [k, l, true]),
    ...players.filter(x => x[5] && x[5] <= 400 && !p['p' + x[0]]?.img && !twitch['p' + x[0]] && !tried.has(x[1].toLowerCase())).slice(0, 120).map(x => ['p' + x[0], x[1].toLowerCase(), false])]
  const prev = Object.fromEntries(Object.entries(cur.p || {}).filter(([, e]) => !/user-default-pictures/.test(e.img || '')))
  for (const c of cand) if (prev[c[0]]?.src === `https://www.twitch.tv/${c[1]}`) { p[c[0]] = { ...(p[c[0]] || {}), ...prev[c[0]] }; c[3] = 1 }
  for (const [k, login, sure] of cand.filter(c => !c[3]).slice(0, 300)) {
    const c = await twitchCheck(login); tchk++
    if (!sure) tried.add(login)
    if (c.img && (sure || c.sc2)) p[k] = { ...(p[k] || {}), img: c.img, by: `Avatar Twitch de ${login}`, src: `https://www.twitch.tv/${login}` }
    await new Promise(r => setTimeout(r, 700))
  }
  // joueurs encore sans photo : image libre de Wikipédia, puis variantes de pseudo Twitch (bio StarCraft obligatoire)
  const wpPrev = cur.wp || {}, wp = {}
  for (const x of players.filter(x => x[5] && !p['p' + x[0]]?.img).slice(0, 60)) {
    const k = 'p' + x[0]
    const v = wpPrev[x[1]] !== undefined ? wpPrev[x[1]] : await wpFree(x[1], /starcraft|e-?sports?|gamer|joueur|player|프로게이머|киберспорт/i)
    wp[x[1]] = v || false
    if (v) { p[k] = { ...(p[k] || {}), ...v }; continue }
    const base = x[1].toLowerCase().replace(/[^a-z0-9_]/g, '')
    if (base.length < 3) continue
    for (const login of [base + 'sc2', 'sc2' + base, base + '_sc2', base + 'sc']) {
      if (tried.has(login) || tchk > 420) continue
      const c = await twitchCheck(login); tchk++; tried.add(login)
      if (c.img && c.sc2) { p[k] = { ...(p[k] || {}), img: c.img, by: `Avatar Twitch de ${login}`, src: `https://www.twitch.tv/${login}` }; break }
      await new Promise(r => setTimeout(r, 500))
    }
  }
  // logos d'équipes : Wikidata (logo P154), par nom, entreprises d'e-sport
  const t = {}
  const teams = album?.teams || []
  const tPrev = cur.t || {}
  for (const tm of teams.filter(x => x[2]).slice(0, 40)) {
    const id = 't' + tm[0], name = tm[1]
    if (tPrev[id]?.img) { t[id] = tPrev[id]; continue }
    // 1) Wikidata : fiche d'une organisation d'e-sport à ce nom, logo (P154) ou image (P18) sur Commons
    const r = await fetch(`https://www.wikidata.org/w/api.php?action=wbsearchentities&type=item&language=en&limit=7&format=json&search=${encodeURIComponent(name)}`, { headers: WD_UA }).then(x => x.json()).catch(() => ({}))
    const hit = (r.search || []).find(x => /e-?sports?|gaming|video game|starcraft|clan|pro(fessional)? team/i.test(x.description || ''))
    if (hit) {
      const ent = await fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&props=claims&format=json&ids=${hit.id}`, { headers: WD_UA }).then(x => x.json()).catch(() => ({}))
      const cl = ent.entities?.[hit.id]?.claims || {}
      const file = (cl.P154 || cl.P18)?.[0]?.mainsnak?.datavalue?.value
      if (file) { const f = file.replace(/ /g, '_'), c = await commonsCredits([f]); if (c[f]) { t[id] = c[f]; continue } }
    }
    // 2) chaîne Twitch officielle de l'équipe (avatar = logo), vérifiée par sa description
    const base = name.toLowerCase().replace(/[^a-z0-9]/g, ''), short = base.replace(/^team|gaming$|esports?$|clan$/g, '')
    for (const login of [...new Set([base, 'team' + short, short + 'gaming', short + 'esports', short + 'gg', short])].filter(l => l.length >= 3).slice(0, 5)) {
      const c = await twitchCheck(login); tchk++
      const h = c.bio || ''
      if (c.img && /official|team|e-?sports?|gaming|clan|starcraft|sc2/i.test(h) && h.toLowerCase().replace(/[^a-z0-9]/g, '').includes(short)) { t[id] = { img: c.img, by: `Chaîne Twitch ${login}`, src: `https://www.twitch.tv/${login}` }; break }
    }
  }
  const clean = Object.fromEntries(Object.entries(p).filter(([, e]) => e.img).map(([k, e]) => [k, { img: e.img, by: e.by, src: e.src || '', tag: e.tag || '' }]))
  // Panthéon : photo Commons de la fiche Wikidata (recherche par nom, description StarCraft / e-sport), sinon avatar Twitch connu
  const h = {}
  const acfg = (await db.doc('config/album').get()).data() || {}
  const pan = [...COPAINS.filter(e => !e.noimg), ...(acfg.pantheon || PANTHEON).filter(e => !COP_IDS.has(e.id))].map(e => ({ ...e, re: /starcraft|e-?sports?|gamer|video game|caster|commentator|broadcaster|streamer/i })).concat((acfg.sc2 || SC2).map(e => ({ ...e, re: /starcraft/i })))
  // joueurs du Panthéon : d'abord la photo déjà trouvée par l'identifiant Aligulac (même pseudo)
  const byTag = new Map(Object.values(clean).map(e => [String(e.tag || '').toLowerCase(), e]))
  for (const e of pan.filter(x => !x.img && !x.noimg)) {
    const known = e.race && !e.id.startsWith('sc-') && byTag.get(e.name.toLowerCase())
    if (known) { h[e.id] = { img: known.img, by: known.by, src: known.src }; continue }
    const r = await fetch(`https://www.wikidata.org/w/api.php?action=wbsearchentities&type=item&language=en&limit=7&format=json&search=${encodeURIComponent(e.q || e.name)}`, { headers: WD_UA }).then(x => x.json()).catch(() => ({}))
    const hit = (r.search || []).find(x => e.re.test(x.description || ''))
    if (hit) {
      const ent = await fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&props=claims&format=json&ids=${hit.id}`, { headers: WD_UA }).then(x => x.json()).catch(() => ({}))
      const file = ent.entities?.[hit.id]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value
      if (file) { const c = await commonsCredits([file.replace(/ /g, '_')]); const v = c[file.replace(/ /g, '_')]; if (v) { h[e.id] = v; continue } }
    }
    if (e.tw) { const c = await twitchCheck(e.tw); if (c.img) h[e.id] = { img: c.img, by: `Avatar Twitch de ${e.tw}`, src: `https://www.twitch.tv/${e.tw}` } }
    else if (!e.id.startsWith('sc-')) {
      // chaîne Twitch au même pseudo, gardée seulement si sa bio parle de StarCraft
      const login = e.name.toLowerCase().replace(/[^a-z0-9_]/g, '')
      const c = login.length > 2 ? await twitchCheck(login) : {}
      if (c.img && c.sc2) h[e.id] = { img: c.img, by: `Avatar Twitch de ${login}`, src: `https://www.twitch.tv/${login}` }
    }
    await new Promise(r => setTimeout(r, 300))
  }
  // StarCraft II : illustration officielle en priorité (remplace une éventuelle photo de cosplay)
  let nsc = 0
  for (const e of pan.filter(x => x.id.startsWith('sc-') && !x.img)) { const v = await sc2Art(e).catch(() => null); if (v) { h[e.id] = v; nsc++ } else console.log('  StarCraft II sans image :', e.name); await new Promise(r => setTimeout(r, 300)) }
  console.log('Album médias : StarCraft II,', nsc, 'illustrations officielles')
  // Panthéon et StarCraft II encore sans image : image libre de l'article Wikipédia
  for (const e of pan.filter(x => !x.img && !x.noimg && !h[x.id])) {
    const v = wpPrev[e.name] !== undefined ? wpPrev[e.name] : await wpFree(e.q || e.name, e.re)
    wp[e.name] = v || false
    if (v) h[e.id] = v
  }
  await ref.set({ v: 7, at: Date.now(), n: players.length, nt: teams.length, p: clean, t, h, wp, tried: [...tried].slice(-2000) })
  console.log('Album médias :', rows.length, 'joueurs sur Wikidata,', Object.keys(clean).length, 'photos ou avatars (', tchk, 'chaînes Twitch vérifiées ),', Object.keys(t).length, 'logos d\'équipes,', Object.keys(h).length, '/', pan.length, 'cartes Panthéon et StarCraft II')
}

// notification « booster dispo » à minuit et à midi (une seule fois par créneau)
async function boosterNotif() {
  const now = Date.now(), slot = parisSlot(now), ref = db.doc('meta/boosters'), cur = (await ref.get()).data() || {}
  if (cur.slot === slot) return
  await ref.set({ slot })
  if (cur.slot && (now + parisOff(now)) % 432e5 < 20 * 60e3) await notify('boosters', slot % 2 ? 'Booster de midi dispo !' : 'Booster de minuit dispo !', '5 nouvelles cartes t\'attendent dans ton album CBTV', '/commu/album')
}

/* ---------- hype-mètre : réactions par minute, pour retrouver les moments forts ---------- */
async function hypeTrack(out) {
  for (const [ch, v] of Object.entries(out)) {
    if (!v.live || !v.startedAt) continue
    const key = `${ch}_${Math.floor(v.startedAt / 6e4)}`
    const shards = await db.collection(`hype/${key}/s`).get()
    const n = shards.docs.reduce((a, d) => a + (d.get('n') || 0), 0)
    const ref = db.doc(`hype/${key}`), cur = (await ref.get()).data() || {}
    const delta = n - (cur.last || 0)
    if (!delta && cur.ch) continue
    const m = Math.max(0, Math.floor((Date.now() - v.startedAt) / 6e4)), mins = { ...(cur.mins || {}) }
    if (delta > 0) mins[m] = (mins[m] || 0) + delta
    // 3 pics, espacés d'au moins 5 minutes
    const peaks = []
    for (const [k, c] of Object.entries(mins).sort((a, b) => b[1] - a[1])) { if (peaks.length < 3 && peaks.every(p => Math.abs(p.m - k) >= 5)) peaks.push({ m: +k, n: c }) }
    await ref.set({ ch, start: v.startedAt, last: n, mins, peaks: peaks.sort((a, b) => a.m - b.m) })
  }
}

async function scores() {
  for (const k in grants) delete grants[k]
  const gain = {} // uid -> { pts, stats }
  const add = (uid, pts, stat, n = 1) => { const g = (gain[uid] ||= { pts: 0, stats: {} }); g.pts += pts; if (stat) g.stats[stat] = (g.stats[stat] || 0) + n }
  const done = [] // jeux à marquer « comptés »
  for (const d of (await db.collection('pronos').where('status', '==', 'resolved').get()).docs) {
    if (d.get('scored')) continue
    const w = d.get('winner'), m = d.get('mult') || 1
    for (const v of (await d.ref.collection('votes').get()).docs) {
      add(v.id, POINTS.pronoPlay, 'pronoN')
      if (v.get('choice') === w) add(v.id, POINTS.pronoWin * m, 'pronoOk')
    }
    done.push(d.ref)
  }
  for (const d of (await db.collection('polls').where('open', '==', false).get()).docs) {
    if (d.get('scored')) continue
    for (const v of (await d.ref.collection('votes').get()).docs) add(v.id, POINTS.poll, 'polls')
    done.push(d.ref)
  }
  // bingo : une ligne compte dès que toutes ses cases sont validées par l'équipe
  for (const d of (await db.collection('bingo').where('status', '==', 'closed').get()).docs) {
    if (d.get('scored')) continue
    const val = d.get('validated') || [], n = (d.get('cases') || []).length
    for (const c of (await d.ref.collection('cards').get()).docs) {
      const g = bingoGrid(c.id, d.id, n)
      const l = LINES.filter(line => line.every(i => val.includes(g[i]))).length
      if (l) add(c.id, l * POINTS.bingoLine, 'bingoLines', l)
    }
    done.push(d.ref)
  }
  for (const d of (await db.collection('tierlists').where('open', '==', false).get()).docs) {
    if (d.get('scored')) continue
    for (const v of (await d.ref.collection('votes').get()).docs) add(v.id, POINTS.tier, 'tiers')
    done.push(d.ref)
  }
  for (const d of (await db.collection('clips').where('status', '==', 'archived').get()).docs) {
    if (d.get('scored')) continue
    for (const v of (await d.ref.collection('votes').get()).docs) add(v.id, POINTS.clipVote, 'clips')
    if (d.get('winner') && d.get('uid')) add(d.get('uid'), POINTS.clipWin, 'clipWins')
    done.push(d.ref)
  }
  // prono gagné : une carte pour l'album
  for (const d of done) if (d.parent.id === 'pronos') {
    const w = (await d.get()).get('winner')
  }
  // présence du jour, depuis le dernier passage
  const stRef = db.doc('meta/score')
  const st = (await stRef.get()).data() || {}
  const since = st.checkins || Timestamp.fromMillis(0)
  const ck = await db.collection('checkins').where('at', '>', since).orderBy('at').limit(5000).get()
  ck.docs.forEach(d => { add(d.get('uid'), POINTS.day, 'days'); }) // les cartes viennent des boosters (plus bas)
  // live regardé : watches/{uid}_{chaîne}_{minute de début du live}, une fois par épisode ; le live doit avoir existé (hype/{chaîne}_{début})
  const wSince = st.watches || Timestamp.fromMillis(0)
  const wt = await db.collection('watches').where('at', '>', wSince).orderBy('at').limit(5000).get()
  const liveOk = new Map()
  for (const d of wt.docs) {
    const uid = d.get('uid'), ch = d.get('ch'), start = d.get('start')
    if (d.id !== `${uid}_${ch}_${start}`) continue
    const k = `${ch}_${start}`
    if (!liveOk.has(k)) liveOk.set(k, (await db.doc(`hype/${k}`).get()).exists)
    if (liveOk.get(k)) add(uid, POINTS.watch, 'lives')
  }
  const lastWt = wt.size ? wt.docs[wt.size - 1].get('at') : wSince
  // abonnement à un compte (CBTV, TKL, FunKa, Koka) : subs/{uid}_{compte}, une seule fois par compte
  const sSince = st.subs || Timestamp.fromMillis(0)
  const sb = await db.collection('subs').where('at', '>', sSince).orderBy('at').limit(5000).get()
  for (const d of sb.docs) { const uid = d.get('uid'), c = d.get('c'); if (d.id === `${uid}_${c}` && ['cbtv', 'tkl', 'funka', 'koka'].includes(c)) add(uid, POINTS.sub, 'subs') }
  const lastSb = sb.size ? sb.docs[sb.size - 1].get('at') : sSince
  // boosters réclamés : packs/{uid}_{créneau}, un par demi-journée de Paris, 5 cartes chacun
  const pSince = st.packs || Timestamp.fromMillis(0)
  const pk = await db.collection('packs').where('at', '>', pSince).orderBy('at').limit(5000).get()
  for (const d of pk.docs) { const uid = d.get('uid'), slot = parisSlot(d.get('at').toMillis()); if (d.id === `${uid}_${slot}`) grant(uid, 0, { pk: slot }) }
  const lastPk = pk.size ? pk.docs[pk.size - 1].get('at') : pSince
  // quiz du jour : bonne réponse = points + une carte ; la série est mise à jour plus bas
  const qSince = st.quiz || Timestamp.fromMillis(0)
  const qz = await db.collection('quiz').where('at', '>', qSince).orderBy('at').limit(5000).get()
  const qDays = {} // uid -> jours joués
  for (const d of qz.docs) {
    const uid = d.get('uid'), day = d.get('day'), q = await questionFor(day)
    add(uid, 0, 'quizN')
    if (q && d.get('choice') === q.ok) add(uid, QUIZ_PTS, 'quizOk')
    ;(qDays[uid] ||= []).push(day)
  }
  const lastQz = qz.docs.length ? qz.docs[qz.docs.length - 1].get('at') : qSince
  // réactions pendant un live : une carte par jour
  const hSince = st.hype || Timestamp.fromMillis(0)
  const hy = await db.collection('hypeTaps').where('at', '>', hSince).orderBy('at').limit(5000).get()
  const lastHy = hy.docs.length ? hy.docs[hy.docs.length - 1].get('at') : hSince
  const lastCk = ck.docs.length ? ck.docs[ck.docs.length - 1].get('at') : since

  await run('album', () => albumDraws(add))
  const uids = Object.keys(gain)
  const month = new Date().toISOString().slice(0, 7)
  const dayParis = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
  for (let i = 0; i < uids.length; i += 200) {
    const part = uids.slice(i, i + 200)
    const users = await Promise.all(part.map(uid => db.doc(`users/${uid}`).get().then(s => s.data() || {})))
    const b = db.batch()
    part.forEach((uid, k) => {
      const u = users[k], g = gain[uid]
      const upd = { name: String(u.pseudo || u.name || 'Membre').slice(0, 24), photo: pubPhoto(u), hidden: !!u.hidden, total: FieldValue.increment(g.pts), months: { [month]: FieldValue.increment(g.pts) }, stats: {} }
      for (const [s, n] of Object.entries(g.stats)) upd.stats[s] = FieldValue.increment(n)
      // activité jour par jour (heure de Paris) : sert à « Ton activité CBTV » (jour, semaine, mois, année)
      const act = { p: FieldValue.increment(g.pts) }
      for (const [s, n] of Object.entries(g.stats)) act[s] = FieldValue.increment(n)
      upd.act = { [dayParis]: act }
      b.set(db.doc(`points/${uid}`), upd, { merge: true })
    })
    await b.commit()
  }
  for (let i = 0; i < done.length; i += 400) { const b = db.batch(); done.slice(i, i + 400).forEach(r => b.update(r, { scored: true })); await b.commit() }
  // séries du quiz (jours d'affilée) et badges
  for (const [uid, days] of Object.entries(qDays)) {
    const ref = db.doc(`points/${uid}`), cur = (await ref.get()).get('stats') || {}
    let last = cur.quizDay || 0, streak = cur.quizStreak || 0, best = cur.quizBest || 0
    for (const day of [...new Set(days)].sort((a, b) => a - b)) {
      if (day <= last) continue
      streak = day === last + 1 ? streak + 1 : 1; last = day; best = Math.max(best, streak)
    }
    await ref.set({ stats: { quizDay: last, quizStreak: streak, quizBest: best } }, { merge: true })
  }
  // première fois : tous les membres (paliers déjà atteints avant l'arrivée des hauts faits Commu), ensuite ceux qui ont bougé
  const achRef = db.doc('meta/achCommu'), achAll = (await achRef.get()).get('v') !== 1
  await run('hauts-faits', async () => {
    await commuAch(achAll ? (await db.collection('points').select().get()).docs.map(d => d.id) : [...new Set([...uids, ...Object.keys(qDays)])])
    if (achAll) await achRef.set({ v: 1, at: Date.now() })
  })
  await questionFor(Math.floor(Date.now() / 864e5))
  if (qz.size) {
    const day = Math.floor(Date.now() / 864e5), counts = [0, 0, 0, 0]
    for (const d of (await db.collection('quiz').where('day', '==', day).select('choice').get()).docs) { const c = d.get('choice'); if (counts[c] !== undefined) counts[c]++ }
    await db.doc('public/quiz').set({ day, counts, n: counts.reduce((a, b) => a + b, 0) })
  }
  await stRef.set({ checkins: lastCk, quiz: lastQz, hype: lastHy, packs: lastPk, watches: lastWt, subs: lastSb }, { merge: true })

  // classement : recalculé si des points ont bougé, ou au moins une fois par heure (pseudos à jour)
  const lb = db.doc('public/leaderboard')
  const old = (await lb.get()).data()
  if (uids.length || !old || Date.now() - (old.updatedAt || 0) > 3600e3 || old.ym !== month) {
    // pseudos et photos relus dans les profils : un changement de photo se voit sans attendre de gagner des points
    const fresh = {}
    const ids = [...new Set([...(await db.collection('points').orderBy('total', 'desc').limit(80).select().get()).docs, ...(await db.collection('points').orderBy(`months.${month}`, 'desc').limit(80).select().get()).docs].map(d => d.id))]
    const us = await Promise.all(ids.map(id => db.doc(`users/${id}`).get().then(s => s.data() || {}).catch(() => ({}))))
    const fb = db.batch()
    ids.forEach((id, k) => { const u = us[k]; fresh[id] = { name: String(u.pseudo || u.name || 'Membre').slice(0, 24), photo: pubPhoto(u), hidden: !!u.hidden }; fb.set(db.doc(`points/${id}`), fresh[id], { merge: true }) })
    await fb.commit()
    const pick = d => ({ uid: d.id, name: fresh[d.id]?.name || d.get('name') || 'Membre', photo: fresh[d.id]?.photo ?? (d.get('photo') || ''), total: d.get('total') || 0, months: { [month]: d.get('months')?.[month] || 0 }, stats: d.get('stats') || {}, badges: d.get('badges') || [] })
    const all = (await db.collection('points').orderBy('total', 'desc').limit(80).get()).docs.filter(d => !(fresh[d.id]?.hidden ?? d.get('hidden'))).slice(0, 50).map(pick)
    const mon = (await db.collection('points').orderBy(`months.${month}`, 'desc').limit(80).get()).docs.filter(d => !(fresh[d.id]?.hidden ?? d.get('hidden'))).slice(0, 50).map(pick)
    await lb.set({ all, month: mon, ym: month, updatedAt: Date.now() })
  }
  console.log('Points :', uids.length, 'membres crédités,', done.length, 'jeux clôturés,', ck.size, 'présences,', qz.size, 'réponses au quiz')
}

// Cagnottes : trouve tout seul les pages Ko-fi de la CBTV et du trio (réglages + descriptions
// des vidéos YouTube), lit leur objectif en cours et met à jour l'app.
const kofiFound = new Map() // lien -> créateur
function kofiNorm(u) {
  try {
    const x = new URL(/^https?:/i.test(u) ? u : 'https://' + u)
    if (!/(^|\.)ko-fi\.com$/i.test(x.hostname)) return ''
    const p = x.pathname.replace(/\/+$/, '')
    if (!p || /^\/(home|explore|manage|account|settings|s|post|album|i|summary|shop|login|signup)(\/|$)/i.test(p)) return ''
    return 'https://ko-fi.com' + p
  } catch { return '' }
}
function kofiScan(text, creator) {
  for (const m of String(text).matchAll(/(?:https?:\/\/)?(?:www\.)?ko-fi\.com\/[\w\-/]+/gi)) { const u = kofiNorm(m[0]); if (u && !kofiFound.has(u)) kofiFound.set(u, creator) }
}
const kNum = s => parseFloat(String(s).replace(/[\s ]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.'))
const kEnt = h => h.replace(/&#x([0-9a-f]+);/gi, (_, x) => String.fromCodePoint(parseInt(x, 16))).replace(/&#(\d+);/g, (_, x) => String.fromCodePoint(+x))
const kTxt = h => kEnt(h).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&euro;|&#8364;/g, '€').replace(/&pound;|&#163;/g, '£').replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ')
const kWait = ms => new Promise(r => setTimeout(r, ms))
async function kofiPage(url) {
  let r = await fetch(url, { redirect: 'follow', headers: { 'accept-language': 'en' } })
  if (r.status === 409 || r.status === 429) { await kWait(8000); r = await fetch(url, { redirect: 'follow', headers: { 'accept-language': 'en' } }) }
  const html = await r.text()
  if (!r.ok) return { url: r.url, error: r.status }
  const og = k => kEnt(html.match(new RegExp(`<meta property="og:${k}" content="([^"]*)"`, 'i'))?.[1] || '')
  // une « commission » Ko-fi (ko-fi.com/c/…) sert de cagnotte d'event : titre + visuel
  const alias = r.url.match(/commissionAlias=([\w-]+)/)?.[1] || url.match(/ko-fi\.com\/c\/([\w-]+)/)?.[1]
  if (alias) return { url: 'https://ko-fi.com/c/' + alias, kind: 'commission', title: og('title'), img: og('image'), name: og('title') }
  const t = kTxt(html)
  const root = (kofiNorm(r.url) || url).match(/^https:\/\/ko-fi\.com\/(c\/[\w-]+|[\w-]+)/)?.[0] || url
  const out = { url: root, pageId: html.match(/pageId\W{1,6}([A-Z0-9]{6,12})\b/)?.[1] || '' }
  out.name = (html.match(/<meta property="og:title" content="([^"]+)"/i)?.[1] || '').replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, '&')
  let m = t.match(/[€$£]\s?([\d.,]+)\s*(?:raised\s*)?of\s*(?:a\s*|the\s*)?[€$£]\s?([\d.,]+)/i) || t.match(/(\d[\d.,\s]*?)\s?[€$£]\s*(?:raised\s*)?(?:of|sur)\s*(\d[\d.,\s]*?)\s?[€$£]/i)
  if (m) { out.raised = kNum(m[1]); out.goal = kNum(m[2]) }
  const pg = t.match(/(\d{1,3}(?:[.,]\d+)?)\s*%\s*of\s*(?:the\s*|my\s*|our\s*)?[€$£]\s?([\d.,]+)\s*goal/i)
  if (pg && !out.goal) out.goal = kNum(pg[2])
  const pc = pg || t.match(/(\d{1,3}(?:[.,]\d+)?)\s*%\s*(?:of\s*(?:the\s*|my\s*|our\s*)?goal|funded|complete)/i)
  if (!out.goal) { const g = t.match(/goal[^€$£\d]{0,60}[€$£]\s?([\d.,]+)/i) || t.match(/[€$£]\s?([\d.,]+)\s*goal/i); if (g) out.goal = kNum(g[1]) }
  if (pc) out.pct = kNum(pc[1])
  if (out.raised == null && out.pct != null && out.goal) out.raised = Math.round(out.goal * out.pct / 100)
  // titre : le texte juste avant « 3% of €1500 goal » ; description : bloc goal-description
  const lab = html.match(/class="[^"]*goal-label[^"]*"[^>]*>([\s\S]{0,600}?)<\/(?:div|span|p|h\d)>/i)
  const labT = lab ? kTxt(lab[1]).trim() : ''
  if (labT && !/^(\d+\s*%|of\b)|goal\s*$/i.test(labT)) out.title = labT.replace(/\s*\d{1,3}(?:[.,]\d+)?\s*%\s*of[\s\S]*$/i, '').trim()
  if (!out.title && pg) { const before = t.slice(Math.max(0, pg.index - 160), pg.index).split(/\b(?:Bookings|Posts|Gallery|Membership|Join|About|Shop|Commissions)\b/).pop().trim(); if (before.length >= 3) out.title = before }
  const desc = html.match(/class="[^"]*goal-description[^"]*"[^>]*>([\s\S]{0,2000}?)<\/(?:div|p)>/i)
  if (desc) out.text = kTxt(desc[1].replace(/<br\s*\/?>/gi, '\n')).trim().slice(0, 400)
  const sup = t.match(/([\d,.]+)\s*Supporters\b/)
  if (sup) out.supporters = kNum(sup[1])
  for (const k of ['goal', 'raised', 'pct', 'supporters']) if (!Number.isFinite(out[k])) delete out[k]
  if (process.env.KOFI_DEBUG) {
    const around = (re, n = 160) => [...t.matchAll(re)].slice(0, 4).map(x => t.slice(Math.max(0, x.index - n), x.index + n)).join(' ¦ ')
    console.log('Ko-fi page', r.url, '· og:title', out.name, '\n  goal :', around(/goal/gi), '\n  % :', around(/\d\s*%/g, 100), '\n  supporters :', around(/support/gi, 80), '\n  label :', lab?.[1]?.slice(0, 300), '\n  titre :', out.title, '\n  texte :', out.text?.slice(0, 120), '\n  classes :', [...new Set([...html.matchAll(/class="([^"]*goal[^"]*)"/gi)].map(x => x[1]))].slice(0, 15).join(' | '))
  }
  return out
}
// Cagnottes d'event = commissions Ko-fi : la liste publique de la page donne nom, prix, visuel,
// sold out et places restantes. Une commission sold out ou retirée n'est jamais affichée.
async function kofiShop(pageId) {
  const r = await fetch(`https://ko-fi.com/shop/${pageId}/items/0/48?productType=1`, { headers: { accept: 'application/json' } })
  if (!r.ok) throw new Error('liste des commissions ' + r.status)
  const items = await r.json()
  if (!Array.isArray(items)) throw new Error('réponse inattendue')
  return items.map(it => {
    const soldKey = Object.keys(it).find(k => /^(OrderCount|OrdersCount|ItemsSold|SoldCount|NumberSold|Sold)$/i.test(k)) || Object.keys(it).find(k => /order.*count|sold.*count|count.*sold/i.test(k) && typeof it[k] === 'number')
    const sold = soldKey ? Number(it[soldKey]) || 0 : null
    const limited = !!it.LimitItemsEnabled
    const left = limited ? Math.max(0, Number(it.ItemsAvailable) || 0) : null
    return {
      alias: it.Alias, title: it.Name, price: it.Price ?? null, img: it.Previews?.[0]?.DisplayFileName || '',
      text: String(it.Description || '').trim().slice(0, 600), soldOut: !!it.IsSoldOut || (limited && left === 0),
      left, sold, total: limited && sold != null ? sold + left : null, soldKey,
    }
  }).filter(x => x.alias && x.title)
}
// cagnotte d'event affichée : places restantes confirmées, ou marquée « ouverte » par l'équipe (sold out = jamais)
const KOFI_OPEN = ['e1789073c3'] // Outsiders S1 - Top 4 : confirmée ouverte par l'équipe
// places relevées sur Ko-fi par l'équipe (appliquées une seule fois ; ensuite c'est l'admin qui fait foi)
const KOFI_SEATS = { e1789073c3: { sold: 37, total: 60 } }
const kOpen = k => (k.total > 0 ? k.left > 0 : k.open === true || (k.open == null && KOFI_OPEN.some(a => (k.url || '').endsWith('/' + a))))
async function kofi() {
  // jamais de cagnotte d'event sold out : sans places restantes confirmées, la carte est masquée
  const known = new Map()
  for (const d of (await db.collection('cagnottes').where('kind', '==', 'commission').get()).docs) {
    known.set(d.get('url'), d.data())
    if (d.get('active') && !kOpen(d.data())) await d.ref.update({ active: false })
  }
  const ref = db.doc('public/cagnotte')
  const c = (await ref.get()).data() || {}
  const memo = db.doc('meta/kofi')
  const prev = (await memo.get()).data()?.links || {}
  const add = (u, who) => { const n = kofiNorm(u || ''); if (n && !kofiFound.has(n)) kofiFound.set(n, who) }
  add(site.links?.kofi, 'cbtv'); add(DEF.links?.kofi, 'cbtv'); add(c.url, 'cbtv')
  // Ko-fi saisi par le caster dans son espace (profiles/{id}) d'abord, puis les réglages et les valeurs par défaut
  const profs = (await db.collection('profiles').get().catch(() => ({ docs: [] }))).docs.map(d => ({ id: d.id, kofi: d.get('kofi') }))
  for (const x of [...profs, ...(site.casters || []), ...DEF.casters]) add(x.kofi, x.id)
  for (const [u, who] of Object.entries(prev)) add(u, who)
  if (!kofiFound.size) return console.log('Ko-fi : aucune page Ko-fi trouvée.')
  const seen = new Set(), list = []
  const shopOk = new Set() // créateurs dont la boutique a été lue
  for (const [u, who] of [...kofiFound].sort(([a], [b]) => (a.includes('/c/') ? 1 : 0) - (b.includes('/c/') ? 1 : 0))) {
    if (shopOk.has(who) && u.includes('/c/')) continue
    const p = await kofiPage(u).catch(e => ({ url: u, error: e.message }))
    if (p.error) {
      console.log('Ko-fi : page inaccessible', u, p.error)
      // commission supprimée sur Ko-fi : sa carte disparaît de l'app
      const alias = u.match(/\/c\/([\w-]+)/)?.[1]
      if (alias && p.error === 404) await db.doc(`cagnottes/c_${alias}`).set({ active: false }, { merge: true })
      continue
    }
    if (seen.has(p.url)) continue
    seen.add(p.url)
    if (p.pageId && !p.kind) {
      try {
        const cs = await kofiShop(p.pageId)
        shopOk.add(who)
        const live = new Set()
        for (const c of cs) {
          const id = 'c_' + c.alias, url = 'https://ko-fi.com/c/' + c.alias
          live.add(id); seen.add(url)
          list.push({ url, kind: 'commission', creator: who, title: c.title, name: c.title, img: c.img, text: c.text, price: c.price, left: c.left, sold: c.sold, total: c.total, soldOut: c.soldOut, open: !c.soldOut, active: !c.soldOut, source: 'shop', syncedAt: Date.now() })
        }
        // une commission qui n'est plus en vente sur Ko-fi disparaît de l'app
        // (seulement celles de ce créateur : chaque Ko-fi a sa propre boutique)
        for (const d of (await db.collection('cagnottes').where('kind', '==', 'commission').get()).docs) if ((d.get('creator') || 'cbtv') === who && !live.has(d.id) && d.get('active')) await d.ref.update({ active: false, soldOut: true })
        if (cs.length && cs[0].soldKey == null) console.log('Ko-fi : nombre de places vendues introuvable dans la liste')
      } catch (e) { console.log('Ko-fi :', e.message) }
    }
    // une cagnotte d'event n'est affichée que si Ko-fi confirme qu'il reste des places (jamais les sold out)
    // places : saisies par l'équipe dans l'admin (vendues / total)
    let open = false
    if (p.kind === 'commission') {
      const seed = KOFI_SEATS[p.url.split('/').pop()]
      if (seed && !(known.get(p.url) || {}).total) { p.sold = seed.sold; p.total = seed.total }
      const k = { ...(known.get(p.url) || {}), ...(p.total ? { sold: p.sold, total: p.total } : {}), url: p.url }; if (k.total > 0) p.left = Math.max(0, k.total - (k.sold || 0)); open = kOpen({ ...k, left: p.left })
    }
    list.push({ ...p, kind: p.kind || 'goal', creator: who, active: p.kind === 'commission' ? !!p.title && open : !!p.goal, syncedAt: Date.now() })
    await kWait(3000)
  }
  await memo.set({ links: Object.fromEntries(kofiFound), at: Date.now() }, { merge: true })
  // date de création vue par la synchro : une cagnotte (ou un nouvel objectif) détectée pour la première fois
  // reçoit since = maintenant et entre dans le fil Actu ; celles déjà connues avant ce suivi gardent since = 0
  const prevC = new Map((await db.collection('cagnottes').get()).docs.map(d => [d.id, d.data()]))
  const cid = p => p.url.replace(/^https:\/\/ko-fi\.com\//, '').replace(/[^\w-]+/g, '_')
  for (const p of list) {
    const o = prevC.get(cid(p)), sig = `${p.kind}|${p.title || ''}|${p.goal || 0}`
    p.sig = sig
    p.since = !prevC.size || (o && !o.sig) ? (o?.since || 0) : o?.sig === sig ? (o.since || 0) : p.active ? Date.now() : 0
  }
  const batch = db.batch()
  for (const p of list) batch.set(db.doc(`cagnottes/${p.url.replace(/^https:\/\/ko-fi\.com\//, '').replace(/[^\w-]+/g, '_')}`), p, { merge: true })
  await batch.commit()
  console.log('Ko-fi :', list.length, 'page(s) lue(s) :', list.map(p => `${p.creator} ${p.url.replace('https://', '')} ${p.kind === 'commission' ? `« ${p.title} » ${p.active ? (p.left != null ? `${p.sold ?? '?'} vendues · ${p.left} restantes` : 'ouverte') : 'sold out : masquée'}` : p.goal ? `${p.raised ?? '?'} / ${p.goal}` : 'pas d\'objectif'}`).join(' · '))
  // Ko-fi injoignable (403, panne) : on ne touche à rien plutôt que de masquer les cagnottes
  if (!list.some(p => p.kind !== 'commission')) return console.log('Ko-fi : aucun profil lu, cagnottes laissées telles quelles')
  // la cagnotte affichée dans l'app suit l'objectif en cours (celui de la CBTV d'abord)
  if (c.auto === false) return
  const cur = list.filter(p => p.active && p.kind !== 'commission').sort((a, b) => (a.creator === 'cbtv' ? -1 : 0) - (b.creator === 'cbtv' ? -1 : 0))[0]
  if (cur) {
    const next = { active: true, goal: cur.goal, raised: cur.raised ?? 0, pct: cur.pct ?? null, donors: 0, supporters: cur.supporters ?? null, url: cur.url, source: 'kofi', creator: cur.creator, syncedAt: Date.now() }
    if (cur.text) next.text = cur.text
    if (cur.title) next.title = cur.title
    else if (!c.title || c.source !== 'kofi') next.title = c.title || `Objectif Ko-fi de ${nameOf(cur.creator)}`
    const changed = ['goal', 'raised', 'pct', 'url', 'title', 'text', 'active', 'supporters', 'donors'].some(k => k in next && next[k] !== c[k])
    if (changed) { await ref.set(next, { merge: true }); console.log('Cagnotte de l\'app mise à jour depuis Ko-fi') }
  } else if (c.source === 'kofi' && c.active) {
    await ref.set({ active: false, syncedAt: Date.now() }, { merge: true }); console.log('Plus d\'objectif Ko-fi en cours : cagnotte masquée')
  }
}

/* ---------- Bios Twitch : la présentation de chaque chaîne (balise description de la page publique) ---------- */
async function twitchBios() {
  const dec = t => t.replace(/&#34;|&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  const bios = {}
  for (const c of channels.filter(c => c.twitch)) {
    const html = await (await fetch(`https://www.twitch.tv/${c.twitch}`, { headers: { 'Accept-Language': 'fr' } })).text().catch(() => '')
    const m = html.match(/<meta name="description" content="([^"]*)"/)
    const bio = m ? dec(m[1]).replace(/\s*—\s*[^—]*streams live on Twitch![\s\S]*$/, '').trim() : ''
    if (bio) bios[c.id] = bio.slice(0, 600)
    await new Promise(r => setTimeout(r, 1000))
  }
  if (!Object.keys(bios).length) return console.log('Bios Twitch : aucune lue')
  await db.doc('public/twitch').set({ bios, at: Date.now() }, { merge: true })
  console.log('Bios Twitch :', Object.keys(bios).join(', '))
}

/* ---------- Playlists YouTube de la CBTV : les catégories de l'onglet Vidéos ---------- */
// Lecture des pages publiques « Playlists » de la chaîne et de chaque playlist (jusqu'à 100 vidéos chacune).
function ytData(html) {
  const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s)
  return m ? JSON.parse(m[1]) : null
}
function lockups(o, out = []) {
  if (Array.isArray(o)) { for (const v of o) lockups(v, out) }
  else if (o && typeof o === 'object') {
    if (o.lockupViewModel) out.push(o.lockupViewModel)
    for (const v of Object.values(o)) lockups(v, out)
  }
  return out
}
const lkTitle = l => l?.metadata?.lockupMetadataViewModel?.title?.content || ''
// date et vues d'une vidéo depuis sa vignette : « il y a 8 j », « il y a 11 m. », « 2,9 k »
const lkParts = l => (l?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || []).flatMap(r => (r.metadataParts || []).map(p => String(p.text?.content || '').replace(/\u00a0/g, ' ')))
function lkAgo(l) {
  const t = lkParts(l).find(x => /il y a/i.test(x)) || ''
  const m = t.match(/il y a (\d+)\s*(min|h|j|sem|mois|m\.|an)/i)
  if (!m) return null
  const u = { min: 6e4, h: 36e5, j: 864e5, sem: 6048e5, mois: 2592e6, 'm.': 2592e6, an: 31536e6 }[m[2].toLowerCase()]
  return { at: Date.now() - Number(m[1]) * u, fine: u <= 864e5 }
}
function lkViews(l) {
  const t = lkParts(l).find(x => /^[\d,.]+\s*(k|M|Md)?$/i.test(x.trim())) || ''
  const m = t.trim().match(/^([\d,.]+)\s*(k|M)?/i)
  return m ? Math.round(parseFloat(m[1].replace(',', '.')) * ({ k: 1e3, m: 1e6 }[(m[2] || '').toLowerCase()] || 1)) : 0
}
const prevAt = new Map() // date déjà estimée : gardée si la nouvelle est moins précise (mois, années)
function lkVideo(l) {
  const a = lkAgo(l), id = l.contentId
  const at = a ? (a.fine || !prevAt.has(id) ? a.at : prevAt.get(id)) : prevAt.get(id) || 0
  return { id, title: lkTitle(l), at: Math.round(at), views: lkViews(l) }
}
async function ytPlaylists() {
  for (const d of (await db.collection('playlists').get()).docs) for (const v of d.get('videos') || []) if (v.at) prevAt.set(v.id, v.at)
  const cid = await channelId(site.channels?.find(c => c.id === 'cbtv')?.youtube || DEF.youtube.cbtv).catch(() => '') || DEF.youtube.cbtv
  const page = ytData(await (await fetch(`https://www.youtube.com/channel/${cid}/playlists`, { headers: { 'Accept-Language': 'fr' } })).text())
  if (!page) return console.log('Playlists : page illisible')
  const pls = lockups(page).filter(l => /^PL[\w-]+$/.test(l.contentId || '')).map((l, order) => ({ id: l.contentId, title: lkTitle(l), order }))
  const uniq = [...new Map(pls.map(p => [p.id, p])).values()]
  if (!uniq.length) return console.log('Playlists : aucune trouvée')
  const out = []
  for (const p of uniq) {
    await new Promise(r => setTimeout(r, 1500))
    const d = ytData(await (await fetch(`https://www.youtube.com/playlist?list=${p.id}`, { headers: { 'Accept-Language': 'fr' } })).text())
    const videos = d ? [...new Map(lockups(d).filter(l => /^[\w-]{11}$/.test(l.contentId || '')).map(l => [l.contentId, lkVideo(l)])).values()].slice(0, 100) : []
    if (videos.length) out.push({ ...p, videos, count: videos.length })
  }
  // toutes les vidéos de chaque chaîne (liste « uploads », 100 dernières) : pour la recherche et les regroupements par titre
  for (const c of channels.filter(c => c.youtube)) {
    const ch = c.id === 'cbtv' ? cid : await channelId(DEF.youtube[c.id] || c.youtube).catch(() => '')
    if (!ch) continue
    await new Promise(r => setTimeout(r, 1500))
    const d = ytData(await (await fetch(`https://www.youtube.com/playlist?list=UU${ch.slice(2)}`, { headers: { 'Accept-Language': 'fr' } })).text())
    const videos = d ? [...new Map(lockups(d).filter(l => /^[\w-]{11}$/.test(l.contentId || '')).map(l => [l.contentId, lkVideo(l)])).values()].slice(0, 100) : []
    if (videos.length) out.push({ id: 'uploads_' + c.id, title: 'Toutes les vidéos', order: 999, videos, count: videos.length, hidden: true, chan: c.id })
  }
  const batch = db.batch()
  const keep = new Set(out.map(p => p.id))
  for (const p of out) batch.set(db.doc(`playlists/${p.id}`), { chan: 'cbtv', ...p, syncedAt: Date.now() })
  for (const d of (await db.collection('playlists').get()).docs) if (!keep.has(d.id)) batch.delete(d.ref)
  await batch.commit()
  console.log('Playlists :', out.map(p => `${p.hidden ? p.id : p.title} (${p.count})`).join(' · '))
}

/* ---------- Aligulac : résultats pro et pronostics (clé ALIGULAC_API_KEY) ---------- */
const AL_KEY = process.env.ALIGULAC_API_KEY || ''
const AL_DEF = ['Clem', 'Serral', 'herO', 'Maru', 'MaxPax', 'Reynor', 'Classic', 'Cure', 'Solar', 'Zoun', 'Dark', 'ByuN', 'SHIN', 'Oliveira', 'Spirit', 'Lambo', 'Gerald', 'Elazer', 'Rogue', 'GuMiho']
const alRace = r => ({ P: 'P', T: 'T', Z: 'Z', R: 'R' }[String(r || '').toUpperCase()] || 'R')
// Aligulac limite le débit : une requête toutes les 1,2 s au plus, et on patiente en cas de 429
let alLast = 0
async function al(path, q = {}) {
  const u = new URL(`https://aligulac.com/api/v1/${path}`)
  for (const [k, v] of Object.entries({ ...q, apikey: AL_KEY, format: 'json' })) u.searchParams.set(k, v)
  for (const wait of [0, 10e3, 30e3, 60e3]) {
    if (wait) await new Promise(r => setTimeout(r, wait))
    const gap = alLast + 1200 - Date.now(); if (gap > 0) await new Promise(r => setTimeout(r, gap))
    alLast = Date.now()
    const r = await fetch(u)
    if (r.status === 429) continue
    if (!r.ok) throw new Error(`Aligulac ${path} ${r.status}`)
    return r.json()
  }
  throw new Error(`Aligulac ${path} 429 (trop de requêtes)`)
}
const alId = x => (x && typeof x === 'object' ? Number(x.id) : Number(String(x || '').match(/(\d+)\/?$/)?.[1]) || 0)
async function alPlayers(memo, tags) {
  const ids = { ...(memo.ids || {}) }
  for (const t of tags) {
    if (ids[t.toLowerCase()]) continue
    const res = await al('player/', { tag__iexact: t, limit: 5 })
    // homonymes : on garde le mieux classé
    const best = (res.objects || []).sort((a, b) => (b.current_rating?.rating || 0) - (a.current_rating?.rating || 0))[0]
    if (best) ids[t.toLowerCase()] = { id: best.id, tag: best.tag, race: alRace(best.race) }
  }
  return ids
}
// Album : tous les joueurs classés (actifs) et leurs équipes, rafraîchi chaque semaine
async function albumData() {
  const ref = db.doc('public/album'), cur = (await ref.get()).data()
  if (cur && cur.v === 4 && Date.now() - (cur.at || 0) < 6.5 * 864e5) return
  const per = (await al('period/', { computed: 'true', order_by: '-id', limit: 1 })).objects?.[0]
  if (!per) return console.log('Album : période Aligulac introuvable')
  const rows = []
  let noDecay = false
  for (let off = 0; off < 100; off += 100) {
    const q = { period: per.id, order_by: '-rating', limit: 100, offset: off }
    let r
    try { r = await al('rating/', noDecay ? q : { ...q, decay__lt: 4 }) } catch (e) { if (noDecay || off) throw e; noDecay = true; r = await al('rating/', q) }
    const objs = (r.objects || []).filter(o => o.decay == null || o.decay < 4)
    rows.push(...objs)
    if ((r.objects || []).length < 100 || (noDecay && rows.length >= 1500)) break
  }
  // joueurs : objet complet, ou adresse à résoudre par lots
  // fiche complète de chaque joueur (équipe actuelle), par lots de 100
  const need = rows.map(o => alId(o.player)).filter(Boolean)
  const byId = new Map()
  for (let i = 0; i < need.length; i += 100) for (const p of (await al('player/', { id__in: need.slice(i, i + 100).join(','), limit: 100 })).objects || []) byId.set(p.id, p)
  const teams = new Map(), players = []
  rows.splice(100) // top 100 seulement
  rows.forEach((o, i) => {
    const p = byId.get(alId(o.player)) || (typeof o.player === 'object' ? o.player : null)
    if (!p) return
    const tm = (p.current_teams || [])[0], team = tm?.team || tm
    const tid = team && typeof team === 'object' ? Number(team.id) || 0 : 0
    if (tid && !teams.has(tid)) teams.set(tid, { id: tid, name: team.name || team.shortname || '?', r: [] })
    if (tid) teams.get(tid).r.push([o.rating || 0, p.tag])
    players.push([p.id, p.tag, alRace(p.race), String(p.country || '').toLowerCase(), tid, i + 1, Math.round((o.rating || 0) * 1000) / 1000])
  })
  const tl = [...teams.values()].filter(t => t.r.length >= 2).map(t => ({ ...t, s: t.r.sort((a, b) => b[0] - a[0]).slice(0, 3).reduce((a, x) => a + x[0], 0) })).sort((a, b) => b.s - a.s)
  const tOut = tl.map((t, i) => [t.id, t.name, i + 1, t.r.length, t.r[0][1]])
  // ceux qui ne sont plus classés restent dans l'album de ceux qui les ont (rang 0)
  const seenP = new Set(players.map(p => p[0])), seenT = new Set(tOut.map(t => t[0]))
  const keep = cur?.v === 4 ? cur : null // passage au top 100 : on repart de zéro
  for (const p of keep?.players || []) if (!seenP.has(p[0])) players.push([...p.slice(0, 5), 0, p[6]])
  for (const t of keep?.teams || []) if (!seenT.has(t[0])) tOut.push([t[0], t[1], 0, t[3], t[4]])
  await ref.set({ v: 4, at: Date.now(), period: per.id, players, teams: tOut })
  albumCache = null
  console.log('Album :', rows.length, 'joueurs classés,', tl.length, 'équipes, période', per.id)
}
async function aligulac() {
  if (!AL_KEY) return console.log('Aligulac : pas de clé (secret ALIGULAC_API_KEY), étape ignorée.')
  await run('album-data', albumData)
  const memoRef = db.doc('meta/aligulac')
  const memo = (await memoRef.get()).data() || {}
  const extra = String(site.aligulac?.players || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean)
  // joueurs suivis : liste des réglages + joueurs des pronos ouverts
  const pronos = (await db.collection('pronos').where('status', 'in', ['open', 'closed']).get()).docs
  const fromPronos = pronos.flatMap(d => (d.get('options') || []).length === 2 ? d.get('options') : []).map(x => String(x).trim()).filter(x => /^[\w.-]{2,20}$/.test(x))
  const tags = [...new Set([...(extra.length ? extra : AL_DEF), ...fromPronos])].slice(0, 40)
  const ids = await alPlayers(memo, tags)
  const byId = new Map(Object.values(ids).map(p => [p.id, p]))
  // 1. résultats récents des joueurs suivis -> onglet Résultats
  const since = new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10)
  const seen = new Map()
  for (const p of Object.values(ids).filter(p => tags.some(t => t.toLowerCase() === p.tag.toLowerCase()))) {
    for (const side of ['pla', 'plb']) {
      const res = await al('match/', { [side]: p.id, date__gte: since, order_by: '-date', limit: 20 })
      for (const m of res.objects || []) seen.set(m.id, m)
    }
  }
  const tagOf = async x => {
    const id = alId(x)
    if (x && typeof x === 'object' && x.tag) return { id, tag: x.tag, race: alRace(x.race) }
    if (byId.has(id)) return byId.get(id)
    const pl = await al(`player/${id}/`).catch(() => null)
    const o = pl ? { id, tag: pl.tag, race: alRace(pl.race) } : { id, tag: '?', race: 'R' }
    byId.set(id, o); return o
  }
  const batch = db.batch(); let n = 0
  const matches = []
  for (const m of seen.values()) {
    const a = await tagOf(m.pla), b = await tagOf(m.plb)
    const ev = m.eventobj && typeof m.eventobj === 'object' ? (m.eventobj.fullname || m.eventobj.name || '') : ''
    const when = new Date(m.date + 'T18:00:00Z').getTime()
    const r = { when, event: ev || 'Match en ligne', round: '', p1: a.tag, r1: alRace(m.rca || a.race), p2: b.tag, r2: alRace(m.rcb || b.race), s1: Number(m.sca) || 0, s2: Number(m.scb) || 0, vod: '', source: 'aligulac', alId: m.id }
    matches.push({ ...r, a: a.id, b: b.id })
    batch.set(db.doc(`results/al_${m.id}`), r, { merge: true }); n++
  }
  if (n) await batch.commit()
  // 2. pronos à deux joueurs : pronostic Aligulac + résultat proposé à l'équipe
  let pr = 0
  for (const d of pronos) {
    const o = d.get('options') || []
    if (o.length !== 2) continue
    const A = ids[String(o[0]).trim().toLowerCase()], B = ids[String(o[1]).trim().toLowerCase()]
    if (!A || !B) continue
    const bo = Number(d.get('bo')) || 3
    const upd = {}
    if (d.get('status') === 'open') {
      const pm = await al(`predictmatch/${A.id},${B.id}/`, { bo }).catch(() => null)
      if (pm && pm.proba != null) upd.aligulac = { a: Math.round(pm.proba * 100), b: Math.round(pm.probb * 100), bo, at: Date.now() }
    }
    const created = d.get('createdAt')?.toMillis?.() || 0
    const done = matches.find(m => ((m.a === A.id && m.b === B.id) || (m.a === B.id && m.b === A.id)) && m.when >= created - 864e5)
    if (done && !d.get('suggest')) {
      const aWins = (done.a === A.id ? done.s1 > done.s2 : done.s2 > done.s1)
      const sa = done.a === A.id ? done.s1 : done.s2, sb = done.a === A.id ? done.s2 : done.s1
      upd.suggest = { winner: aWins ? 0 : 1, score: `${sa}-${sb}`, at: Date.now() }
    }
    if (Object.keys(upd).length) { await d.ref.set(upd, { merge: true }); pr++ }
  }
  await memoRef.set({ ids, at: Date.now() }, { merge: true })
  console.log('Aligulac :', Object.keys(ids).length, 'joueurs suivis,', n, 'résultats,', pr, 'pronos enrichis')
}

// Chat CBTV : pseudo Twitch → avatar de l'app, pour les membres qui ont relié leur compte Twitch (public/twlinks).
// p = adresse de la photo, ou « a » quand c'est une photo envoyée depuis l'appareil (lue dans avatars/{u}).
async function twLinks() {
  const m = {}, need = []
  for (const d of (await db.collection('users').select('accounts', 'avatar', 'hidden').get()).docs) {
    const tw = d.get('accounts')?.twitch, login = String(tw?.login || '').toLowerCase()
    if (!/^\w{2,25}$/.test(login) || d.get('hidden')) continue
    const av = String(d.get('avatar') || '')
    m[login] = { u: d.id, p: av.startsWith('data:') ? 'a' : av }
    if (!av) need.push([login, d.id, String(tw.avatar || '')])
  }
  // sans photo choisie dans l'app : celle du compte de connexion (comme dans l'app), sinon celle du compte Twitch relié
  for (let k = 0; k < need.length; k += 100) {
    const part = need.slice(k, k + 100)
    const r = await getAuth().getUsers(part.map(([, uid]) => ({ uid }))).catch(() => ({ users: [] }))
    const ph = new Map(r.users.map(u => [u.uid, u.photoURL || '']))
    for (const [l, uid, twav] of part) m[l].p = ph.get(uid) || twav
  }
  const ref = db.doc('public/twlinks'), prev = (await ref.get()).data()?.m || {}
  if (JSON.stringify(prev) !== JSON.stringify(m)) await ref.set({ m, at: Date.now() })
  console.log('Chat : comptes Twitch reliés à l\'app :', Object.keys(m).length)
}

// Une exécution reste active LOOP_MINUTES minutes : lives et points toutes les minutes,
// vidéos une fois sur cinq.
const run = async (name, f) => { try { await f() } catch (e) { console.log(name, 'erreur :', e.message) } }
const end = Date.now() + (Number(process.env.LOOP_MINUTES) || 0) * 60e3
let i = 0
do {
  const t0 = Date.now()
  await run('lives', lives)
  await run('agenda', agenda)
  if (i % 5 === 0) { await run('youtube', youtube); await run('discord', discord) }
  if (i % 30 === 0) { await run('playlists', ytPlaylists); await run('twitch-bios', twitchBios); await run('album-media', albumMedia); await run('album-media-heal', albumMediaHeal) }
  if (i % 15 === 0) await run('kofi', kofi)
  if (i % 15 === 0) await run('aligulac', aligulac)
  if (i % 30 === 0) await run('tl-news', tlNews)
  if (i % 15 === 0) await run('twitch-planning', twitchSchedule)
  if (i % 5 === 0) await run('tw-links', twLinks)
  await run('boosters', boosterNotif)
  await run('points', scores)
  i++
  const wait = 60e3 - (Date.now() - t0)
  if (Date.now() + wait < end) await new Promise(r => setTimeout(r, Math.max(0, wait)))
  else break
} while (true)
process.exit(0)
