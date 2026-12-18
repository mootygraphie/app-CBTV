// Test : lecture du chat Twitch en direct (connexion anonyme officielle, lecture seule) + sondage des API
import { writeFileSync, appendFileSync } from 'node:fs'
const ID = process.env.TWITCH_CLIENT_ID, SEC = process.env.TWITCH_CLIENT_SECRET, DUR = +(process.env.SECONDS || 300) * 1000
const out = {}
const tok = (await (await fetch(`https://id.twitch.tv/oauth2/token?client_id=${ID}&client_secret=${SEC}&grant_type=client_credentials`, { method: 'POST' })).json()).access_token
const H = { 'Client-Id': ID, Authorization: `Bearer ${tok}` }
const helix = async p => { const r = await fetch('https://api.twitch.tv/helix/' + p, { headers: H }); let j = null; try { j = await r.json() } catch {} return { status: r.status, j } }
// chaînes : les casters CBTV s'ils sont en live, le top StarCraft II, et une très grosse chaîne (chat saturé)
const cbtv = ['iamtkl', 'funkatv', 'koka', 'comebacktv']
const live = (await helix(`streams?${cbtv.map(l => 'user_login=' + l).join('&')}`)).j?.data || []
const sc2 = (await helix('streams?game_id=490422&first=5')).j?.data || []
const top = (await helix('streams?first=3')).j?.data || []
const pick = [...live, ...sc2.slice(0, 3), ...top.slice(0, 1)].filter((s, i, a) => a.findIndex(x => x.user_login === s.user_login) === i)
out.channels = pick.map(s => ({ login: s.user_login, id: s.user_id, viewers: s.viewer_count, game: s.game_name, lang: s.language }))
console.log('Chaînes :', out.channels.map(c => `${c.login} (${c.viewers} vues, ${c.game})`).join(' · '))
// API : ce qu'un jeton d'application peut ou ne peut pas lire
const b0 = pick[0]?.user_id
out.api = {}
for (const p of [`polls?broadcaster_id=${b0}`, `predictions?broadcaster_id=${b0}`, `hypetrain/events?broadcaster_id=${b0}`, `chat/settings?broadcaster_id=${b0}`, `chat/badges/global`, `chat/emotes/global`, `chat/chatters?broadcaster_id=${b0}&moderator_id=${b0}`]) {
  const r = await helix(p); out.api[p.split('?')[0]] = { status: r.status, msg: r.j?.message || null, n: Array.isArray(r.j?.data) ? r.j.data.length : undefined, sample: r.status === 200 ? JSON.stringify(r.j?.data?.[0] || r.j?.data || null).slice(0, 300) : undefined }
}
// émotes tierces (7TV, BTTV, FFZ) que le chat natif n'affiche pas
out.third = {}
for (const c of out.channels) {
  const g = async u => { try { const r = await fetch(u); return r.ok ? await r.json() : { err: r.status } } catch (e) { return { err: String(e) } } }
  const s7 = await g(`https://7tv.io/v3/users/twitch/${c.id}`), bt = await g(`https://api.betterttv.net/3/cached/users/twitch/${c.id}`), ff = await g(`https://api.frankerfacez.com/v1/room/id/${c.id}`)
  out.third[c.login] = { seventv: s7?.emote_set?.emotes?.length ?? s7?.err ?? 0, bttv: (bt?.channelEmotes?.length || 0) + (bt?.sharedEmotes?.length || 0) || bt?.err || 0, ffz: ff?.sets ? Object.values(ff.sets).reduce((t, s) => t + (s.emoticons?.length || 0), 0) : ff?.err ?? 0 }
}
writeFileSync('probe.json', JSON.stringify(out, null, 1))
// chat en direct : connexion anonyme (justinfan), tags + commandes (subs, raids, suppressions, timeouts…)
writeFileSync('irc.jsonl', '')
await new Promise(res => {
  const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443')
  ws.onopen = () => { ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands'); ws.send('PASS SCHMOOPIIE'); ws.send('NICK justinfan' + Math.floor(1e4 + Math.random() * 8e4)); for (const c of out.channels) ws.send('JOIN #' + c.login) }
  ws.onmessage = e => { for (const l of String(e.data).split('\r\n')) { if (!l) continue; if (l.startsWith('PING')) { ws.send('PONG :tmi.twitch.tv'); continue } appendFileSync('irc.jsonl', JSON.stringify({ t: Date.now(), l }) + '\n') } }
  ws.onerror = e => console.log('erreur', e.message)
  setTimeout(() => { ws.close(); res() }, DUR)
})
console.log('Capture terminée')
