// Vérifie que Twitch accepte le Client ID de l'app et les adresses de redirection (sans se connecter)
const r = await fetch('https://firestore.googleapis.com/v1/projects/app-cbtv/databases/(default)/documents/config/site?key=AIzaSyDNtydTu0G6IcsJ2ef13kfQQ7s32YBBiKQ&mask.fieldPaths=oauth')
const id = (await r.json()).fields?.oauth?.mapValue?.fields?.twitch?.stringValue || ''
for (const [ru, cid] of [['https://app-cbtv.web.app/labs/chat/', 0], ['https://exemple-faux.invalid/', 0], ['https://app-cbtv.web.app/labs/chat/', 1]]) {
  const q = new URLSearchParams({ response_type: 'token', client_id: cid ? 'abcdefghijklmnopqrstuvwxyz1234' : id, redirect_uri: ru, scope: 'user:write:chat user:read:chat user:read:emotes' })
  const a = await fetch('https://id.twitch.tv/oauth2/authorize?' + q, { redirect: 'manual' })
  const loc = a.headers.get('location') || ''
  const body = a.status === 200 ? (await a.text()) : ''
  const err = (loc.match(/error[^&]*/g) || []).join(' ') || (body.match(/redirect_mismatch|invalid client|Invalid client|parameter redirect_uri does not match/i) || [''])[0]
  console.log(cid ? '(faux client id)' : '', ru, '→', a.status, loc ? new URL(loc, 'https://id.twitch.tv').pathname : '', err ? 'ERREUR ' + decodeURIComponent(err) : 'ok')
}
