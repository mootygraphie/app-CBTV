// Statut Twitch sans clé, via DecAPI (service public, CORS ouvert).
// Sert de secours quand la synchro serveur (GitHub Actions) n'a pas tourné récemment.
import type { LiveInfo } from './data'

const get = async (path: string) => {
  const r = await fetch(`https://decapi.me/twitch/${path}`, { cache: 'no-store' })
  if (!r.ok) throw new Error(String(r.status))
  return (await r.text()).trim()
}

// "1 hour, 23 minutes, 4 seconds" -> millisecondes
function parseUptime(s: string): number {
  const u: Record<string, number> = { day: 864e5, hour: 36e5, minute: 6e4, second: 1e3 }
  let t = 0
  for (const [, n, k] of s.matchAll(/(\d+)\s*(day|hour|minute|second)/g)) t += Number(n) * u[k]
  return t
}

export async function twitchStatus(login: string): Promise<LiveInfo | null> {
  try {
    const up = await get(`uptime/${login}?offline_msg=OFFLINE`)
    if (/offline|not found/i.test(up)) return { live: false }
    if (!/^\d+\s*(day|hour|minute|second)/.test(up)) return null // réponse inattendue : on ne sait pas, on garde l'état connu
    const [title, game, viewers] = await Promise.all([
      get(`title/${login}`).catch(() => ''),
      get(`game/${login}`).catch(() => ''),
      get(`viewercount/${login}`).catch(() => ''),
    ])
    return {
      live: true, title, game,
      viewers: Number(viewers) || undefined,
      thumb: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login.toLowerCase()}-640x360.jpg?t=${Math.floor(Date.now() / 6e4)}`,
      startedAt: Date.now() - parseUptime(up),
    }
  } catch { return null }
}
