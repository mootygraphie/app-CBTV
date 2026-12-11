// Relier son compte Twitch ou Discord (connexion OAuth côté navigateur, sans serveur).
// Le jeton n'est jamais stocké : on lit le profil une fois, puis on l'oublie.
export type Linked = { name: string; login?: string; avatar?: string; sub?: string | null; follow?: string | null; at: number }
const KEY = 'cbtv-oauth-state'
const redirect = () => `${location.origin}/compte`

export function startConnect(provider: 'twitch' | 'discord', clientId: string, uid = '') {
  const nonce = crypto.getRandomValues(new Uint32Array(2)).join('')
  sessionStorage.setItem(KEY, `${provider}:${nonce}`)
  sessionStorage.setItem(KEY + ':uid', uid)
  const q = new URLSearchParams({ response_type: 'token', client_id: clientId, redirect_uri: redirect(), state: `${provider}:${nonce}` })
  if (provider === 'twitch') { q.set('scope', 'user:read:subscriptions user:read:follows'); location.href = `https://id.twitch.tv/oauth2/authorize?${q}` }
  else { q.set('scope', 'identify'); location.href = `https://discord.com/oauth2/authorize?${q}` }
}

// Au retour sur /compte : lit le jeton dans l'URL, récupère le profil, nettoie l'URL.
export async function finishConnect(clients: { twitch: string; discord: string }, channelLogin: string, uid = ''): Promise<{ provider: 'twitch' | 'discord'; data: Linked } | null> {
  const h = new URLSearchParams(location.hash.slice(1))
  const token = h.get('access_token'), state = h.get('state') || ''
  if (!token) return null
  history.replaceState(null, '', location.pathname)
  const forUid = sessionStorage.getItem(KEY + ':uid')
  if (state !== sessionStorage.getItem(KEY)) throw new Error('Connexion expirée, réessaie.')
  sessionStorage.removeItem(KEY); sessionStorage.removeItem(KEY + ':uid')
  if (forUid && forUid !== uid) throw new Error('Cette liaison a été lancée depuis un autre compte : reconnecte-toi avec lui, puis réessaie.')
  const provider = state.split(':')[0] as 'twitch' | 'discord'
  if (provider === 'discord') {
    const u = await (await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${token}` } })).json()
    return { provider, data: { name: u.global_name || u.username, login: u.username, avatar: u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=96` : '', at: Date.now() } }
  }
  const H = { 'Client-Id': clients.twitch, Authorization: `Bearer ${token}` }
  const get = async (p: string) => { const r = await fetch(`https://api.twitch.tv/helix/${p}`, { headers: H }); return r.ok ? r.json() : null }
  const me = (await get('users'))?.data?.[0]
  if (!me) throw new Error('Twitch n\'a pas répondu, réessaie.')
  let sub: string | null = null, follow: string | null = null
  const b = channelLogin ? (await get(`users?login=${channelLogin}`))?.data?.[0] : null
  if (b) {
    sub = (await get(`subscriptions/user?broadcaster_id=${b.id}&user_id=${me.id}`))?.data?.[0]?.tier || null
    follow = (await get(`channels/followed?user_id=${me.id}&broadcaster_id=${b.id}`))?.data?.[0]?.followed_at || null
  }
  return { provider, data: { name: me.display_name, login: me.login, avatar: me.profile_image_url, sub, follow, at: Date.now() } }
}
