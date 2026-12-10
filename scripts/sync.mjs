// Synchro lancée toutes les 10 min par GitHub Actions (.github/workflows/sync.yml).
// 1. Statut des lives Twitch  -> Firestore public/live (+ notification quand un live démarre)
// 2. Dernières vidéos YouTube -> Firestore videos/*
// 3. Abonne les nouveaux appareils au sujet de notification « live »
// Variables : FIREBASE_SERVICE_ACCOUNT (JSON), TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET (facultatives pour YouTube seul)
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { getMessaging } from 'firebase-admin/messaging'

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}')
if (!sa.project_id) { console.log('FIREBASE_SERVICE_ACCOUNT absent : rien à synchroniser.'); process.exit(0) }
initializeApp({ credential: cert(sa) })
const db = getFirestore()
const SITE_URL = process.env.SITE_URL || 'https://app-cbtv.web.app'

// Valeurs par défaut, complétées par config/site (page Admin > Réglages)
const DEF = {
  channels: [{ id: 'cbtv', twitch: 'comebacktv' }, { id: 'tkl', twitch: 'iamtkl' }, { id: 'funka', twitch: 'funkatv' }, { id: 'koka', twitch: '' }],
  youtube: { cbtv: '', tkl: '@iamtkl', funka: '@FunKaSC2', koka: '@KokaSC2' },
}
const site = await db.doc('config/site').get().then(d => d.data() || {}).catch(e => {
  console.log(/SERVICE_DISABLED|NOT_FOUND/.test(String(e.message) + JSON.stringify(e.errorInfoMetadata || ''))
    ? 'Firestore n\'est pas encore créé sur le projet : console Firebase > Firestore Database > Créer une base de données.'
    : 'Lecture de config/site impossible : ' + e.message)
  process.exit(1)
})
const channels = DEF.channels.map(c => ({ ...c, ...Object.fromEntries(Object.entries((site.channels || []).find(x => x.id === c.id) || {}).filter(([, v]) => v)) }))
const yt = { ...DEF.youtube }
for (const c of site.casters || []) if (c.youtube) yt[c.id] = c.youtube
if (site.links?.youtube) yt.cbtv = site.links.youtube
const playlist = (site.potes?.playlist || '').match(/(PL[\w-]+)/)?.[1] || ''

/* ---------- Twitch ---------- */
// Secours sans clé : DecAPI renvoie du texte brut, remis au format de l'API Helix.
async function decapi(login) {
  const get = p => fetch(`https://decapi.me/twitch/${p}`).then(r => r.ok ? r.text() : '').then(t => t.trim()).catch(() => '')
  const up = await get(`uptime/${login}?offline_msg=OFFLINE`)
  if (!up || /offline|not found|error/i.test(up) || !/\d/.test(up)) return null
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

async function twitch() {
  const id = process.env.TWITCH_CLIENT_ID, secret = process.env.TWITCH_CLIENT_SECRET
  const logins = channels.filter(c => c.twitch)
  if (!logins.length) return console.log('Twitch : aucune chaîne renseignée.')
  let r
  if (id && secret) {
    const tok = await (await fetch(`https://id.twitch.tv/oauth2/token?client_id=${id}&client_secret=${secret}&grant_type=client_credentials`, { method: 'POST' })).json()
    const q = logins.map(c => 'user_login=' + encodeURIComponent(c.twitch)).join('&')
    r = await (await fetch(`https://api.twitch.tv/helix/streams?${q}`, { headers: { 'Client-Id': id, Authorization: `Bearer ${tok.access_token}` } })).json()
  } else {
    console.log('Twitch : pas de clés API, secours via DecAPI.')
    r = { data: (await Promise.all(logins.map(c => decapi(c.twitch)))).filter(Boolean) }
  }
  const ref = db.doc('public/live')
  const prev = (await ref.get()).data()?.channels || {}
  const out = {}
  for (const c of logins) {
    const s = (r.data || []).find(x => x.user_login.toLowerCase() === c.twitch.toLowerCase())
    out[c.id] = s
      ? { live: true, title: s.title, game: s.game_name, viewers: s.viewer_count, thumb: s.thumbnail_url.replace('{width}', '640').replace('{height}', '360') + '?t=' + Date.now(), startedAt: Date.parse(s.started_at) }
      : { live: false }
    if (s && !prev[c.id]?.live) {
      const label = c.id === 'cbtv' ? 'La CBTV' : (site.casters || []).find(x => x.id === c.id)?.name || c.id.toUpperCase()
      await getMessaging().send({
        topic: 'live',
        notification: { title: `${label} est en live`, body: s.title },
        webpush: { fcmOptions: { link: `${SITE_URL}/live/${c.id}` }, notification: { icon: `${SITE_URL}/img/icon-192.png` } },
      }).then(() => console.log('Notification envoyée :', c.id)).catch(e => console.log('Notification échouée :', e.message))
    }
  }
  await ref.set({ channels: out, updatedAt: Date.now() })
  console.log('Twitch :', Object.entries(out).map(([k, v]) => `${k}=${v.live ? 'LIVE' : 'off'}`).join(' '))
}

/* ---------- YouTube (flux RSS publics, sans clé) ---------- */
async function channelId(h) {
  if (!h) return ''
  const m = h.match(/(UC[\w-]{22})/)
  if (m) return m[1]
  const handle = h.replace(/^https?:\/\/(www\.)?youtube\.com\//, '').replace(/^\/?/, '')
  const html = await (await fetch(`https://www.youtube.com/${handle.startsWith('@') ? handle : '@' + handle}`, { headers: { 'Accept-Language': 'fr' } })).text()
  return html.match(/"(?:channelId|externalId)":"(UC[\w-]{22})"/)?.[1] || html.match(/channel\/(UC[\w-]{22})/)?.[1] || ''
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
  const batch = db.batch()
  let n = 0
  const potes = new Set()
  if (playlist) {
    const xml = await (await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${playlist}`)).text()
    for (const v of parse(xml, 'potes')) { potes.add(v.id); batch.set(db.doc(`videos/${v.id}`), v, { merge: true }); n++ }
  }
  for (const [src, h] of Object.entries(yt)) {
    try {
      const cid = await channelId(h)
      if (!cid) { if (h) console.log('YouTube : chaîne introuvable', h); continue }
      const xml = await (await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${cid}`)).text()
      for (const v of parse(xml, src)) {
        // un épisode des Potes Casters reste rangé dans la série
        const isPotes = potes.has(v.id) || /potes ?casters/i.test(v.title)
        batch.set(db.doc(`videos/${v.id}`), { ...v, source: isPotes ? 'potes' : src }, { merge: true }); n++
      }
    } catch (e) { console.log('YouTube :', src, e.message) }
  }
  if (n) await batch.commit()
  console.log('YouTube :', n, 'vidéos mises à jour')
}

/* ---------- notifications : abonnement des nouveaux appareils ---------- */
async function tokens() {
  const snap = await db.collection('pushTokens').where('subscribed', '==', false).limit(500).get()
  if (snap.empty) return
  const list = snap.docs.map(d => d.id)
  const r = await getMessaging().subscribeToTopic(list, 'live')
  const b = db.batch()
  snap.docs.forEach((d, i) => (r.errors.some(e => e.index === i) ? b.delete(d.ref) : b.update(d.ref, { subscribed: true })))
  await b.commit()
  console.log('Notifications :', r.successCount, 'appareils abonnés')
}

for (const [name, f] of [['twitch', twitch], ['youtube', youtube], ['tokens', tokens]]) {
  try { await f() } catch (e) { console.log(name, 'erreur :', e.message) }
}
process.exit(0)
