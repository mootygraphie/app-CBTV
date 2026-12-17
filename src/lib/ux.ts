import { useSyncExternalStore } from 'react'
import { PROTO } from './firebase'

// Propositions UI/UX à comparer (avant / après). En démo : réglables depuis le panneau « Avant / Après ».
// En production : seules celles listées dans PROD sont actives.
export const UX = [
  { id: 'fun', nv: true, t: 'Accueil vivant, aussi sur ordinateur', dev: 'Tous', to: '/', d: "Stories des chaînes, affiche du prochain live avec compte à rebours, quiz jouable sur l'accueil, booster animé, rendez-vous en affiches, podium du mois." },
  { id: 'fete', nv: true, t: 'Confettis et récompenses', dev: 'Tous', to: '/', d: 'Une pluie de confettis et « +15 pts » quand tu trouves le quiz ou ouvres un booster. Le téléphone vibre un peu.' },
  { id: 'dockfx', nv: true, t: 'Bouton Live qui pulse', dev: 'Tous', to: '/', d: "Quand quelqu'un est en live, le bouton Live du bas (ou de la barre de gauche) pulse et brille. Les onglets rebondissent au toucher." },
  { id: 'fond', nv: true, t: 'Fond animé', dev: 'Tous', to: '/', d: "Des halos de lumière aux couleurs de la chaîne dérivent lentement derrière l'app, façon écran de jeu." },
  { id: 'pvideos', nv: true, t: 'Vidéos : la dernière en grand', dev: 'Tous', to: '/videos', d: 'La dernière vidéo en grande affiche en haut, les filtres avec la photo de chaque créateur.' },
  { id: 'pagenda', nv: true, t: 'Agenda en affiches', dev: 'Tous', to: '/programme', d: 'Les prochains rendez-vous en affiches qu\'on fait glisser, la photo du créateur sur chaque ligne.' },
  { id: 'pcompte', nv: true, t: 'Compte : profil en bannière', dev: 'Tous', to: '/compte', d: 'Bannière en couleurs, barre de niveau, tuiles de stats avec icônes.' },
  { id: 'pcaster', nv: true, t: 'Pages casters : grande photo', dev: 'Tous', to: '/caster/tkl', d: 'La photo du caster en grand derrière son nom, traitée aux couleurs de sa chaîne.' },
  { id: 'accueil', t: 'Accueil plus court', dev: 'Téléphone', to: '/', d: "Le live d'abord, une rangée « À jouer » (quiz, booster, clip), 3 rendez-vous, les vidéos. Cagnottes, soutiens, réseaux restent dans Soutenir et Le QG." },
  { id: 'entete', t: 'En-tête allégé', dev: 'Téléphone', to: '/', d: "Logo, cloche et avatar seulement. Le menu s'ouvre depuis l'avatar ; le live reste le gros bouton du bas." },
  { id: 'accueilpc', t: "Accueil ordinateur : le live d'abord", dev: 'Ordinateur', to: '/', d: 'La pastille « 2 lives » rejoint le bandeau d\'info (une seule barre), le live passe au-dessus des chaînes.' },
  { id: 'livepc', t: 'Live ordinateur : sous le lecteur', dev: 'Ordinateur', to: '/live', d: 'Le vide sous le lecteur accueille la cagnotte et le classement Aligulac.' },
  { id: 'agenda', t: 'Agenda : récurrents regroupés', dev: 'Tous', to: '/programme', d: 'Les rendez-vous de chaque semaine affichés une fois, puis seulement les événements des 2 prochaines semaines.' },
  { id: 'boutons', t: 'Vrais boutons secondaires', dev: 'Tous', to: '/compte', d: 'Les boutons secondaires passent en contour. « Se déconnecter » va en bas de Mon compte.' },
  { id: 'soutenir', t: 'Soutenir : Ko-fi en 2 × 2', dev: 'Téléphone', to: '/soutenir', d: 'Quatre tuiles Ko-fi avec la photo du caster, le Discord en une ligne.' },
  { id: 'qg', t: 'Le QG : réseaux en une ligne', dev: 'Téléphone', to: '/commu/qg', d: 'Le Discord une seule fois, les autres réseaux en rangée d\'icônes.' },
  { id: 'album', t: 'Album : progression et boosters sur une ligne', dev: 'Tous', to: '/commu', d: 'Une seule bande en haut, les règles dans un « i ». Les classeurs remontent.' },
] as const
export type UxId = (typeof UX)[number]['id']

// retenues le 16/12/2026 (première série) et le 17/12/2026 : confettis, bouton Live qui pulse, fond animé
const PROD: Partial<Record<UxId, boolean>> = Object.fromEntries(UX.map(u => [u.id, !('nv' in u) || ['fun', 'pvideos', 'pagenda', 'pcompte', 'pcaster', 'fete', 'dockfx', 'fond'].includes(u.id)]))
const KEY = 'cbtv-ux2'
const ALL_ON = () => Object.fromEntries(UX.map(u => [u.id, true])) as Partial<Record<UxId, boolean>>
const read = (): Partial<Record<UxId, boolean>> => {
  // démo : seule la proposition « Résultats » reste à trancher, le reste est figé comme en production
  // version d'essai des effets (artefact dédié) : les 3 effets proposés allumés
  if (import.meta.env.VITE_UXTEST === '1') return { ...PROD, fete: true, dockfx: true, fond: true }
  return PROD
}
// démo : on arrive connecté avec le profil d'exemple, sans le tuto
if (PROTO) try {
  if (!localStorage.getItem('cbtv-ux-init')) {
    localStorage.setItem('cbtv-ux-init', '1')
    if (!localStorage.getItem('cbtv-demo-user')) localStorage.setItem('cbtv-demo-user', JSON.stringify({ uid: 'demo', displayName: 'Max_Zergling', email: '', photoURL: null }))
    localStorage.setItem('cbtv-tuto-v1', '1')
  }
} catch { /* rien */ }
let cur = read()
const subs = new Set<() => void>()
const apply = () => { for (const u of UX) document.documentElement.classList.toggle('ux-' + u.id, !!cur[u.id]) }
apply()
export function setUx(id: UxId | 'all', v: boolean) {
  cur = id === 'all' ? Object.fromEntries(UX.map(u => [u.id, v])) : { ...cur, [id]: v }
  try { localStorage.setItem(KEY, JSON.stringify(cur)) } catch { /* rien */ }
  apply(); subs.forEach(f => f())
}
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export const uxOn = (id: UxId) => !!cur[id]
export const useUx = (id: UxId) => useSyncExternalStore(sub, () => !!cur[id])
export const useUxAll = () => useSyncExternalStore(sub, () => cur)

export function useMQ(q: string) {
  return useSyncExternalStore(f => { const m = matchMedia(q); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, () => matchMedia(q).matches)
}
