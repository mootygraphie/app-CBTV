// Direct SOOP (ex-AfreecaTV). Accès public mais non officiel : c'est celui du lecteur de leur site.
// S'il change un jour, le contrôle est « raté » : Twitch et YouTube continuent normalement.
const API = 'https://live.sooplive.com/afreeca/player_live_api.php'
const STATION = 'https://st.sooplive.com/api/get_station_status.php'

// -> { title } en live ; null = hors ligne (réponse claire) ; undefined = contrôle raté, on ne sait pas
export async function soopLive(login, timeout = 8e3) {
  if (!login) return null
  try {
    const r = await fetch(API, { method: 'POST', body: new URLSearchParams({ bid: login }), signal: AbortSignal.timeout(timeout) })
    if (!r.ok) throw new Error('HTTP ' + r.status)
    const c = (await r.json())?.CHANNEL
    const code = Number(c?.RESULT ?? NaN)
    if (code === 0) return null
    if (code !== 1 && code !== -6) throw new Error('réponse inattendue (' + (c?.RESULT ?? 'vide') + ')') // -6 : live réservé aux connectés
    return { title: String(c.TITLE || '') }
  } catch (e) { console.log(`SOOP : contrôle raté pour ${login} (${e.message})`); return undefined }
}

// heure de début annoncée par SOOP (heure de Corée), 0 si inconnue
export async function soopStart(login, timeout = 8e3) {
  try {
    const d = await (await fetch(`${STATION}?szBjId=${encodeURIComponent(login)}`, { signal: AbortSignal.timeout(timeout) })).json()
    const t = Date.parse(String(d?.DATA?.broad_start || '').replace(' ', 'T') + '+09:00')
    return t > Date.now() - 48 * 3600e3 && t <= Date.now() ? t : 0
  } catch { return 0 }
}
