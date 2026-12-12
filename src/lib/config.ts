// Réglages par défaut. Tout ce qui est ici peut être complété ou remplacé
// depuis la page Admin (document Firestore config/site), sans redéployer.

export type UniId = 'cbtv' | 'tkl' | 'funka' | 'koka'
export type CasterId = 'tkl' | 'funka' | 'koka'
export type Source = UniId | 'potes'

export const UNIVERSES: Record<UniId, { name: string; color: string; soft: string; on: string }> = {
  cbtv: { name: 'CBTV', color: '#f0507a', soft: '#c9ccd4', on: '#2a0712' },
  tkl: { name: 'TKL', color: '#ef3b36', soft: '#f2b8a8', on: '#2a0505' },
  funka: { name: 'FunKa', color: '#3d8bff', soft: '#a9cbff', on: '#04122a' },
  koka: { name: 'Koka', color: '#9b5cff', soft: '#d3bcff', on: '#14052a' },
}

export type Caster = {
  id: CasterId
  name: string
  photo: string
  role: string
  bio: string
  twitch: string
  youtube: string
  kofi: string
  discord: string
  x: string
  instagram?: string
  tiktok?: string
  soop?: string
}

export const CASTERS: Caster[] = [
  { id: 'tkl', name: 'TKL', photo: '/img/tkl.jpg', role: 'Caster · fondateur de la CBTV', bio: 'Cast pro StarCraft II, compétitions et grands tournois.', twitch: 'iamtkl', youtube: '@iamtkl', kofi: 'https://ko-fi.com/iamtkl', discord: 'https://discord.gg/iamTKL', x: 'https://x.com/iamTKL_', instagram: 'https://www.instagram.com/iamtkl_/' },
  { id: 'funka', name: 'FunKa', photo: '/img/funka.jpg', role: 'Caster · streamer', bio: 'StarCraft II, Warcraft 3 et marathons de campagne.', twitch: 'funkatv', youtube: '@FunKaSC2', kofi: 'https://ko-fi.com/funka', discord: '', x: 'https://x.com/FunKaStarcraft', instagram: 'https://www.instagram.com/funkasc2/' },
  { id: 'koka', name: 'Koka', photo: '/img/koka.jpg', role: 'Caster', bio: 'Cast pro StarCraft II et Les Potes Casters.', twitch: 'koka', youtube: '@KokaSC2', kofi: 'https://ko-fi.com/kokalafrip', discord: '', x: 'https://x.com/KokaStarcraft', instagram: 'https://www.instagram.com/kokahosaure/' },
]

// Une chaîne peut diffuser sur plusieurs plateformes : Twitch (prioritaire), YouTube, SOOP.
export type Channel = { id: string; label: string; sub: string; twitch: string; youtube: string; soop: string; uni: UniId }

// Chaînes Twitch affichées dans l'onglet Live, dans l'ordre.
export const CHANNELS: Channel[] = [
  { id: 'cbtv', label: 'CBTV', sub: 'Cast du trio', twitch: 'comebacktv', youtube: '@comebacktv2425', soop: '', uni: 'cbtv' },
  { id: 'tkl', label: 'TKL', sub: 'Chaîne perso', twitch: 'iamtkl', youtube: '@iamtkl', soop: 'iamtkl', uni: 'tkl' },
  { id: 'funka', label: 'FunKa', sub: 'Chaîne perso', twitch: 'funkatv', youtube: '@FunKaSC2', soop: '', uni: 'funka' },
  { id: 'koka', label: 'Koka', sub: 'Chaîne perso', twitch: 'koka', youtube: '@KokaSC2', soop: '', uni: 'koka' },
]

export type SiteConfig = {
  links: { discord: string; kofi: string; youtube: string; twitch: string; x: string; tiktok: string; instagram: string }
  casters: Caster[]
  channels: Channel[]
  // liens en plus (autres sites) par chaîne : cbtv, tkl, funka, koka
  extras?: Record<string, { label: string; url: string }[]>
  // 2 = liens enregistrés par le nouvel éditeur (un champ vide veut dire « pas de lien »)
  linksV?: number
  potes: { playlist: string; day: string; pitch: string }
  vapidKey: string
  // séries de vidéos repérées par un mot du titre
  series: { name: string; match: string }[]
  // identifiants publics des applis Twitch et Discord, pour relier son compte
  oauth: { twitch: string; discord: string }
  // serveur Discord : identifiant (widget, événements) et salon d'annonces
  discord: { guild: string; channel: string }
  aligulac: { players: string }
}

export const DEFAULT_SITE: SiteConfig = {
  links: {
    discord: 'https://discord.gg/mJXWsKeatM',
    kofi: 'https://ko-fi.com/c/45935c875d',
    youtube: 'https://www.youtube.com/@comebacktv2425',
    twitch: 'https://www.twitch.tv/comebacktv',
    x: 'https://x.com/comeback_tv',
    tiktok: '',
    instagram: 'https://www.instagram.com/comeback_tv/',
  },
  casters: CASTERS,
  channels: CHANNELS,
  potes: {
    playlist: 'PLshBJe--UYzq1-6dvgqkj4V8tlssiZS1a',
    day: 'Jeudi · 20h',
    pitch: 'Le talk-show chill du trio : tier lists, débats, actus de la scène et vos questions. Sans pression, entre potes.',
  },
  vapidKey: '',
  // catégories par mot du titre, choisies par l'équipe (Best of et Marathons sont automatiques)
  series: [],
  oauth: { twitch: '', discord: '' },
  discord: { guild: '', channel: '' },
  aligulac: { players: '' },
}
