// Synchro lancée toutes les 10 min par GitHub Actions (.github/workflows/sync.yml).
// 1. Statut des lives Twitch  -> Firestore public/live (+ notification quand un live démarre)
// 2. Dernières vidéos YouTube -> Firestore videos/*
// 3. Abonne les appareils aux alertes de live (par chaîne)
// 4. Calcule les points du jeu et le classement
// Variables : FIREBASE_SERVICE_ACCOUNT (JSON), TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET (facultatives pour YouTube seul)
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore'
import { getMessaging } from 'firebase-admin/messaging'

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}')
if (!sa.project_id) { console.log('FIREBASE_SERVICE_ACCOUNT absent : rien à synchroniser.'); process.exit(0) }
initializeApp({ credential: cert(sa) })
const db = getFirestore()
const SITE_URL = process.env.SITE_URL || 'https://app-cbtv.web.app'

// Valeurs par défaut, complétées par config/site (page Admin > Réglages)
const DEF = {
  channels: [{ id: 'cbtv', twitch: 'comebacktv', youtube: '' }, { id: 'tkl', twitch: 'iamtkl', youtube: '@iamtkl' }, { id: 'funka', twitch: 'funkatv', youtube: '@FunKaSC2' }, { id: 'koka', twitch: 'koka', youtube: '@KokaSC2' }],
  youtube: { cbtv: '', tkl: '@iamtkl', funka: '@FunKaSC2', koka: '@KokaSC2' },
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
if (site.links?.youtube) yt.cbtv = site.links.youtube
const playlist = (site.potes?.playlist || 'PLshBJe--UYzq1-6dvgqkj4V8tlssiZS1a').match(/(PL[\w-]+)/)?.[1] || ''

/* ---------- Lives : Twitch (prioritaire) et YouTube ---------- */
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

async function twitchStreams(logins) {
  const id = process.env.TWITCH_CLIENT_ID, secret = process.env.TWITCH_CLIENT_SECRET
  if (!logins.length) return []
  if (id && secret) {
    const tok = await (await fetch(`https://id.twitch.tv/oauth2/token?client_id=${id}&client_secret=${secret}&grant_type=client_credentials`, { method: 'POST' })).json()
    const q = logins.map(l => 'user_login=' + encodeURIComponent(l)).join('&')
    return (await (await fetch(`https://api.twitch.tv/helix/streams?${q}`, { headers: { 'Client-Id': id, Authorization: `Bearer ${tok.access_token}` } })).json()).data || []
  }
  console.log('Twitch : pas de clés API, secours via DecAPI.')
  return (await Promise.all(logins.map(decapi))).filter(Boolean)
}
// Direct YouTube : la page /live d'une chaîne pointe vers la vidéo en cours quand elle est en direct
async function youtubeLive(handle) {
  const h = handleOf(handle)
  if (!h) return null
  try {
    const html = await (await fetch(`https://www.youtube.com/${h.startsWith('@') || h.startsWith('channel/') ? h : '@' + h}/live`, { headers: { 'Accept-Language': 'fr' } })).text()
    if (!/"isLiveNow":true/.test(html)) return null
    const vid = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)?.[1] || html.match(/"videoId":"([\w-]{11})"/)?.[1]
    if (!vid) return null
    const title = (html.match(/<meta name="title" content="([^"]*)"/)?.[1] || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    const viewers = Number((html.match(/"concurrentViewers":"(\d+)"/) || [])[1]) || 0
    return { vid, title, viewers }
  } catch { return null }
}
async function lives() {
  const ref = db.doc('public/live')
  const prev = (await ref.get()).data()?.channels || {}
  const streams = await twitchStreams(channels.filter(c => c.twitch).map(c => c.twitch))
  const out = {}
  for (const c of channels) {
    if (!c.twitch && !c.youtube) continue
    const s = c.twitch ? streams.find(x => x.user_login.toLowerCase() === c.twitch.toLowerCase()) : null
    const y = await youtubeLive(c.youtube)
    if (s) out[c.id] = { live: true, tw: true, title: s.title, game: s.game_name, viewers: s.viewer_count + (y?.viewers || 0), thumb: s.thumbnail_url.replace('{width}', '640').replace('{height}', '360') + '?t=' + Date.now(), startedAt: Date.parse(s.started_at), ...(y ? { yt: y.vid } : {}) }
    else if (y) out[c.id] = { live: true, tw: false, yt: y.vid, title: y.title, viewers: y.viewers, thumb: `https://i.ytimg.com/vi/${y.vid}/hqdefault_live.jpg`, startedAt: Date.now() }
    else out[c.id] = { live: false }
    if (out[c.id].live && !prev[c.id]?.live) {
      const label = c.id === 'cbtv' ? 'La CBTV' : (site.casters || []).find(x => x.id === c.id)?.name || c.id.toUpperCase()
      await getMessaging().send({
        condition: `'live' in topics || 'live_${c.id}' in topics`,
        notification: { title: `${label} est en live`, body: out[c.id].title || "Rejoins le live sur l'app CBTV" },
        webpush: { fcmOptions: { link: `${SITE_URL}/live/${c.id}` }, notification: { icon: `${SITE_URL}/img/icon-192.png` } },
      }).then(() => console.log('Notification envoyée :', c.id)).catch(e => console.log('Notification échouée :', e.message))
    }
  }
  await ref.set({ channels: out, updatedAt: Date.now() })
  console.log('Lives :', Object.entries(out).map(([k, v]) => `${k}=${v.live ? (v.tw ? 'TWITCH' : '') + (v.yt ? '+YT' : '') : 'off'}`).join(' '))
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

/* ---------- notifications : abonnement des appareils aux chaînes choisies ---------- */
async function tokens() {
  const snap = await db.collection('pushTokens').where('subscribed', '==', false).limit(500).get()
  if (snap.empty) return
  const all = ['live', ...channels.map(c => 'live_' + c.id)]
  const list = snap.docs.map(d => ({ ref: d.ref, id: d.id, topics: (d.get('topics') || ['live']).filter(t => all.includes(t)) }))
  const bad = new Set()
  // on repart de zéro pour chaque appareil, puis on l'abonne à ses chaînes
  for (const t of all) {
    await getMessaging().unsubscribeFromTopic(list.map(x => x.id), t).catch(() => {})
    const want = list.filter(x => x.topics.includes(t))
    if (!want.length) continue
    const r = await getMessaging().subscribeToTopic(want.map(x => x.id), t)
    r.errors.forEach(e => bad.add(want[e.index].id))
  }
  const b = db.batch()
  list.forEach(x => (bad.has(x.id) ? b.delete(x.ref) : b.update(x.ref, { subscribed: true })))
  await b.commit()
  console.log('Notifications :', list.length - bad.size, 'appareils à jour')
}

/* ---------- points du jeu ---------- */
const POINTS = { pronoPlay: 10, pronoWin: 100, poll: 5, bingoLine: 50, tier: 20, clipVote: 5, clipWin: 50, day: 10 }
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function bingoGrid(uid, sid, n) { const r = rng(hash(uid + ':' + sid)), a = Array.from({ length: n }, (_, i) => i); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a.slice(0, 16) }
const LINES = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11], [12, 13, 14, 15], [0, 4, 8, 12], [1, 5, 9, 13], [2, 6, 10, 14], [3, 7, 11, 15], [0, 5, 10, 15], [3, 6, 9, 12]]

async function scores() {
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
  // bingo : une ligne compte si toutes ses cases sont cochées ET validées
  for (const d of (await db.collection('bingo').where('status', '==', 'closed').get()).docs) {
    if (d.get('scored')) continue
    const val = d.get('validated') || [], n = (d.get('cases') || []).length
    for (const c of (await d.ref.collection('cards').get()).docs) {
      const g = bingoGrid(c.id, d.id, n), marks = c.get('marks') || []
      const l = LINES.filter(line => line.every(i => marks.includes(g[i]) && val.includes(g[i]))).length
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
  // présence du jour, depuis le dernier passage
  const stRef = db.doc('meta/score')
  const st = (await stRef.get()).data() || {}
  const since = st.checkins || Timestamp.fromMillis(0)
  const ck = await db.collection('checkins').where('at', '>', since).orderBy('at').limit(5000).get()
  ck.docs.forEach(d => add(d.get('uid'), POINTS.day, 'days'))
  const lastCk = ck.docs.length ? ck.docs[ck.docs.length - 1].get('at') : since

  const uids = Object.keys(gain)
  const month = new Date().toISOString().slice(0, 7)
  for (let i = 0; i < uids.length; i += 200) {
    const part = uids.slice(i, i + 200)
    const users = await Promise.all(part.map(uid => db.doc(`users/${uid}`).get().then(s => s.data() || {})))
    const b = db.batch()
    part.forEach((uid, k) => {
      const u = users[k], g = gain[uid]
      const upd = { name: String(u.pseudo || u.name || 'Membre').slice(0, 24), photo: u.photo || '', hidden: !!u.hidden, total: FieldValue.increment(g.pts), months: { [month]: FieldValue.increment(g.pts) }, stats: {} }
      for (const [s, n] of Object.entries(g.stats)) upd.stats[s] = FieldValue.increment(n)
      b.set(db.doc(`points/${uid}`), upd, { merge: true })
    })
    await b.commit()
  }
  for (let i = 0; i < done.length; i += 400) { const b = db.batch(); done.slice(i, i + 400).forEach(r => b.update(r, { scored: true })); await b.commit() }
  await stRef.set({ checkins: lastCk }, { merge: true })

  // classement : recalculé si des points ont bougé, ou au moins une fois par heure (pseudos à jour)
  const lb = db.doc('public/leaderboard')
  const old = (await lb.get()).data()
  if (uids.length || !old || Date.now() - (old.updatedAt || 0) > 3600e3 || old.ym !== month) {
    const pick = d => ({ uid: d.id, name: d.get('name') || 'Membre', photo: d.get('photo') || '', total: d.get('total') || 0, months: { [month]: d.get('months')?.[month] || 0 }, stats: d.get('stats') || {}, badges: d.get('badges') || [] })
    const all = (await db.collection('points').orderBy('total', 'desc').limit(80).get()).docs.filter(d => !d.get('hidden')).slice(0, 50).map(pick)
    const mon = (await db.collection('points').orderBy(`months.${month}`, 'desc').limit(80).get()).docs.filter(d => !d.get('hidden')).slice(0, 50).map(pick)
    await lb.set({ all, month: mon, ym: month, updatedAt: Date.now() })
  }
  console.log('Points :', uids.length, 'membres crédités,', done.length, 'jeux clôturés,', ck.size, 'présences')
}

// Une exécution reste active LOOP_MINUTES minutes : lives et points toutes les minutes,
// vidéos et abonnements aux alertes une fois sur cinq.
const run = async (name, f) => { try { await f() } catch (e) { console.log(name, 'erreur :', e.message) } }
const end = Date.now() + (Number(process.env.LOOP_MINUTES) || 0) * 60e3
let i = 0
do {
  const t0 = Date.now()
  await run('lives', lives)
  if (i % 5 === 0) { await run('youtube', youtube); await run('tokens', tokens) }
  await run('points', scores)
  i++
  const wait = 60e3 - (Date.now() - t0)
  if (Date.now() + wait < end) await new Promise(r => setTimeout(r, Math.max(0, wait)))
  else break
} while (true)
process.exit(0)
