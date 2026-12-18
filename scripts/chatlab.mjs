// Test : lecture du chat Twitch en direct (connexion anonyme officielle, lecture seule), analyse des messages, sondage des API
const ID = process.env.TWITCH_CLIENT_ID, SEC = process.env.TWITCH_CLIENT_SECRET, DUR = +(process.env.SECONDS || 300) * 1000
const log = (...a) => console.log(...a)
// 1. clé API Twitch
let tok = null
if (ID && SEC) { const r = await fetch(`https://id.twitch.tv/oauth2/token?client_id=${ID}&client_secret=${SEC}&grant_type=client_credentials`, { method: 'POST' }); tok = r.ok ? (await r.json()).access_token : null; log('CLÉ TWITCH : jeton', r.ok ? 'obtenu' : 'refusé ' + r.status) } else log('CLÉ TWITCH : absente (secrets TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET non configurés)')
const H = { 'Client-Id': ID, Authorization: `Bearer ${tok}` }
const helix = async p => { const r = await fetch('https://api.twitch.tv/helix/' + p, { headers: H }); let j = null; try { j = await r.json() } catch {} return { status: r.status, j } }
// 2. chaînes : CBTV + grosses chaînes SC2 + grosses chaînes FR/EN (chat saturé) ; on garde celles qui parlent
const CB = ['comebacktv', 'iamtkl', 'funkatv', 'koka']
let chans = [...CB, 'esl_sc2', 'wardiii', 'harstem', 'heromarine', 'lowkotv', 'beastyqt', 'pig_sc2', 'uthermal', 'clem_sc2', 'zerator', 'squeezie', 'kamet0', 'ibai', 'kaicenat', 'xqc', 'jynxzi', 'zackrawrr', 'caedrel']
if (tok) {
  const sc2 = (await helix('streams?game_id=490422&first=5')).j?.data || [], top = (await helix('streams?first=3')).j?.data || []
  chans = [...new Set([...CB, ...sc2.map(s => s.user_login), ...top.map(s => s.user_login), ...chans])]
  log('SC2 en live :', sc2.map(s => `${s.user_login} (${s.viewer_count})`).join(', '))
  const b = (await helix('users?login=comebacktv')).j?.data?.[0]?.id
  for (const p of ['polls', 'predictions', 'hypetrain/events', 'chat/settings', 'chat/chatters', 'chat/badges/global', 'chat/emotes/global']) {
    const r = await helix(`${p}?broadcaster_id=${b}&moderator_id=${b}`)
    log(`API ${p} → ${r.status} ${r.j?.message || (Array.isArray(r.j?.data) ? r.j.data.length + ' éléments' : '')}`)
  }
}
// 3. émotes tierces (7TV / BTTV / FFZ) des chaînes CBTV, invisibles dans le chat natif sans extension
for (const c of CB) {
  try {
    const s7 = await (await fetch(`https://7tv.io/v3/users/twitch/${c}`)).json().catch(() => null)
    const ff = await (await fetch(`https://api.frankerfacez.com/v1/room/${c}`)).json().catch(() => null)
    log(`ÉMOTES ${c} : 7TV ${s7?.emote_set?.emotes?.length ?? '—'} · FFZ ${ff?.sets ? Object.values(ff.sets).reduce((t, s) => t + (s.emoticons?.length || 0), 0) : '—'}`)
  } catch (e) { log('émotes', c, String(e)) }
}
// 4. capture
const lines = []
await new Promise(res => {
  const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443')
  ws.onopen = () => { ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands'); ws.send('PASS SCHMOOPIIE'); ws.send('NICK justinfan' + Math.floor(1e4 + Math.random() * 8e4)); for (const c of chans) ws.send('JOIN #' + c) }
  ws.onmessage = e => { for (const l of String(e.data).split('\r\n')) { if (!l) continue; if (l.startsWith('PING')) { ws.send('PONG :tmi.twitch.tv'); continue } lines.push({ t: Date.now(), l }) } }
  ws.onerror = e => log('erreur', e.message)
  setTimeout(() => { ws.close(); res() }, DUR)
})
log('Capture :', lines.length, 'lignes en', DUR / 1000, 's')
// 5. analyse
const parse = l => {
  let tags = {}, rest = l
  if (l[0] === '@') { const i = l.indexOf(' '); for (const kv of l.slice(1, i).split(';')) { const j = kv.indexOf('='); tags[kv.slice(0, j)] = kv.slice(j + 1) } rest = l.slice(i + 1) }
  const m = rest.match(/^(?::(\S+) )?(\S+)(?: #(\S+))?(?: :(.*))?$/) || []
  return { tags, user: (m[1] || '').split('!')[0], cmd: m[2], ch: m[3], text: m[4] || '' }
}
const BOTS = new Set(['nightbot', 'streamelements', 'moobot', 'fossabot', 'wizebot', 'sery_bot', 'streamlabs', 'soundalerts', 'kofistreambot', 'pokemoncommunitygame', 'botrixoficial', 'blerp', 'commanderroot', 'own3d', 'tangiabot', 'frostytoolsdotcom', 'creatisbot', 'lattemotte', 'streamstickers', 'sery_bot'])
const ev = lines.map(x => ({ t: x.t, ...parse(x.l) })).filter(x => x.ch)
const byCh = {}
for (const e of ev) (byCh[e.ch] ||= []).push(e)
for (const [ch, es] of Object.entries(byCh)) {
  const msgs = es.filter(e => e.cmd === 'PRIVMSG')
  if (msgs.length < 15) { if (CB.includes(ch)) log(`\n#${ch} : ${msgs.length} message(s) (hors live ou chat calme)`); continue }
  const span = Math.max(60e3, msgs[msgs.length - 1].t - msgs[0].t) / 60e3
  const deleted = new Set(es.filter(e => e.cmd === 'CLEARMSG').map(e => e.tags['target-msg-id']))
  const banned = new Set(es.filter(e => e.cmd === 'CLEARCHAT' && e.tags['target-user-id']).map(e => e.tags['target-user-id']))
  const norm = s => s.toLowerCase().replace(/\s+/g, ' ').replace(/(.)\1{2,}/g, '$1$1').trim()
  // jetons « réaction » : mots utilisés par au moins 4 personnes différentes (émotes, W, KEKW, gg…)
  const tokUsers = {}
  for (const m of msgs) for (const w of new Set(m.text.split(/\s+/).filter(Boolean))) (tokUsers[w] ||= new Set()).add(m.user)
  const reactTok = new Set(Object.entries(tokUsers).filter(([, u]) => u.size >= 4).map(([w]) => w))
  // vagues : même texte posté par 3+ personnes en 30 s
  const wave = new Map()
  for (const m of msgs) { const k = norm(m.text); (wave.get(k) || wave.set(k, []).get(k)).push(m) }
  const waveIds = new Set(); const waves = []
  for (const [k, ms] of wave) { const us = new Set(ms.map(m => m.user)); if (us.size >= 3) { ms.forEach(m => waveIds.add(m)); waves.push([k, ms.length]) } }
  const cat = { bot: 0, commande: 0, 'émotes/réaction': 0, vague: 0, 'supprimé/banni': 0, conversation: 0 }
  const ex = { question: 0, réponse: 0, mention: 0, lien: 0, premier: 0, staff: 0, bits: 0, abonné: 0 }
  const conv = []
  for (const m of msgs) {
    const b = m.tags.badges || '', words = m.text.split(/\s+/).filter(Boolean)
    if (m.tags.bits) ex.bits++; if (/subscriber|founder/.test(b)) ex.abonné++
    if (/broadcaster|moderator|vip/.test(b)) ex.staff++
    if (m.tags['first-msg'] === '1') ex.premier++
    let c
    if (BOTS.has(m.user) || /bot$/.test(m.user)) c = 'bot'
    else if (deleted.has(m.tags.id) || banned.has(m.tags['user-id'])) c = 'supprimé/banni'
    else if (/^[!]/.test(m.text)) c = 'commande'
    else if (m.tags['emote-only'] === '1' || m.text.trim().length <= 3 || (words.length <= 4 && words.every(w => reactTok.has(w) || /^[A-Z][a-z]+[A-Z]\w*$/.test(w) || /^[^\p{L}\p{N}]+$/u.test(w)))) c = 'émotes/réaction'
    else if (waveIds.has(m)) c = 'vague'
    else c = 'conversation'
    cat[c]++
    if (c === 'conversation') { conv.push(m); if (m.tags['reply-parent-msg-id']) ex.réponse++; if (/\?/.test(m.text) && m.text.length > 12) ex.question++; if (/@\w/.test(m.text)) ex.mention++; if (/https?:\/\//.test(m.text)) ex.lien++ }
  }
  const pc = n => Math.round(n / msgs.length * 100) + ' %'
  // pic : nombre max de messages sur 10 s
  const bk = {}; for (const m of msgs) bk[Math.floor(m.t / 1e4)] = (bk[Math.floor(m.t / 1e4)] || 0) + 1
  const un = es.filter(e => e.cmd === 'USERNOTICE').reduce((o, e) => (o[e.tags['msg-id']] = (o[e.tags['msg-id']] || 0) + 1, o), {})
  const rs = es.find(e => e.cmd === 'ROOMSTATE')?.tags || {}
  log(`\n#${ch} : ${msgs.length} messages en ${span.toFixed(1)} min = ${Math.round(msgs.length / span)}/min · pic ${Math.max(...Object.values(bk))} en 10 s · ${new Set(msgs.map(m => m.user)).size} personnes`)
  log('  tri :', Object.entries(cat).map(([k, v]) => `${k} ${v} (${pc(v)})`).join(' · '))
  log(`  → après filtrage : ${Math.round(cat.conversation / span)}/min au lieu de ${Math.round(msgs.length / span)}/min`)
  log('  dans la conversation :', Object.entries(ex).map(([k, v]) => `${k} ${v}`).join(' · '))
  log('  événements :', JSON.stringify(un), '· modération :', es.filter(e => e.cmd === 'CLEARMSG').length, 'suppressions,', es.filter(e => e.cmd === 'CLEARCHAT').length, 'timeouts/bans · réglages :', `slow ${rs.slow || 0}s, emote-only ${rs['emote-only'] || 0}, followers ${rs['followers-only'] ?? '?'}, subs-only ${rs['subs-only'] || 0}`)
  log('  vagues les plus fortes :', waves.sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `« ${k.slice(0, 18)} » ×${n}`).join(' · '))
  log('  exemples de questions gardées :', conv.filter(m => /\?/.test(m.text) && m.text.length > 15).slice(0, 4).map(m => `« ${m.text.slice(0, 70)} »`).join(' | '))
}
