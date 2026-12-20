// Données d'exemple, utilisées tant que Firebase n'est pas branché (ou avec ?demo dans l'URL).
import type { Video, ScheduleItem, LiveState, Cagnotte, Poll } from './data'

const h = (n: number) => Date.now() + n * 3600e3
export const DEMO_LIVE: LiveState = {
  updatedAt: Date.now(),
  channels: {
    cbtv: { live: true, title: 'Finale RSL : Clem vs Serral, cast TKL & Koka', game: 'StarCraft II', viewers: 2412, thumb: '/img/v-rsl.jpg', startedAt: h(-1.2), tw: true, yt: 'demo' },
    funka: { live: true, title: 'Marathon Warcraft 3 · Forsaken Kingdom', game: 'Warcraft III', viewers: 610, thumb: '/img/v-chlem.jpg', startedAt: h(-2) },
  },
}
export const DEMO_VIDEOS: Video[] = [
  { id: 'demo1', title: 'Ils font jamais un mauvais match ? L\'épique finale de la RSL Finals', source: 'cbtv', published: h(-20), thumb: '/img/v-rsl.jpg', views: 18400 },
  { id: 'demo2', title: 'Les PotesCasters · épisode 48 · tier list des équipes', source: 'potes', published: h(-50), thumb: '/img/potes1.jpg', views: 9100 },
  { id: 'demo3', title: 'Le Grand Chlem 2/5 : Clem vs Serral, demi-finale RSL Finals', source: 'cbtv', published: h(-80), thumb: '/img/v-chlem.jpg', views: 12000 },
  { id: 'demo4', title: 'Les PotesCasters · épisode 47 · on refait la saison', source: 'potes', published: h(-220), thumb: '/img/potes2.jpg', views: 8800 },
  { id: 'demo5', title: 'FunKa ne perdra jamais sur Warcraft 3… (ou pas)', source: 'funka', published: h(-60), thumb: '/img/v-chlem.jpg', views: 5200 },
  { id: 'demo6', title: 'TKL réagit aux pires builds de la saison', source: 'tkl', published: h(-120), thumb: '/img/v-rsl.jpg', views: 4300 },
]
export const DEMO_SCHEDULE: ScheduleItem[] = [
  { id: 'p1', title: 'Cast · WardiTV Mondays, phase finale', when: h(-5), casters: ['tkl', 'koka'], channel: 'cbtv', kind: 'cast', link: '', duration: 180 },
  { id: 'p2', title: 'Les PotesCasters · épisode 48', when: h(-28), casters: ['tkl', 'funka', 'koka'], channel: 'cbtv', kind: 'potes', link: '' },
  { id: 'p3', title: 'FunKa · soirée Warcraft 3', when: h(-75), casters: ['funka'], channel: 'funka', kind: 'show', link: '' },
  { id: 'm1', title: 'Stellar Fest · Offline Qualifier', when: h(26), dates: [h(26), h(50), h(74)], casters: ['tkl', 'koka'], channel: 'cbtv', kind: 'cast', link: '', img: '/img/v-chlem.jpg' },
  { id: 's1', title: 'Finale RSL : Clem vs Serral', when: h(3), casters: ['tkl', 'koka'], channel: 'cbtv', kind: 'cast', link: '', img: '/img/v-rsl.jpg' },
  { id: 's2', title: 'Les Potes Casters · épisode 49', when: h(50), casters: ['tkl', 'funka', 'koka'], channel: 'cbtv', kind: 'potes', link: '' },
  { id: 's3', title: 'HomeStory Cup 30 · jour 1', when: h(70), casters: ['tkl', 'funka'], channel: 'cbtv', kind: 'cast', link: 'https://liquipedia.net/starcraft2/HomeStory_Cup' },
  { id: 's4', title: 'Koka en ladder', when: h(26), casters: ['koka'], channel: 'koka', kind: 'show', link: '', repeat: 'weekly', duration: 180 },
  { id: 's6', title: 'FunKa · soirée Warcraft 3', when: h(32), casters: ['funka'], channel: 'funka', kind: 'show', link: '' },
  { id: 's5', title: 'TKL · revue de la semaine', when: h(8), casters: ['tkl'], channel: 'tkl', kind: 'show', link: '', repeat: 'weekly', duration: 120 },
]
export const DEMO_CAGNOTTE: Cagnotte = { active: true, title: 'Direction la HomeStory Cup 30', text: 'Aidez le trio à caster sur place : voyage, logement et matériel.', goal: 2000, raised: 1492, donors: 86, url: '', deadline: '', creator: 'cbtv', paliers: [{ at: 300, label: 'TKL caste avec un chapeau de Zerg' }, { at: 750, label: 'FunKa raconte ses débuts sur WC3' }, { at: 1000, label: 'Koka affronte un viewer en BO3' }, { at: 1500, label: 'Showmatch des trois casters' }, { at: 2000, label: '24 h de cast non-stop' }] }
export const DEMO_POLLS: Poll[] = [
  { id: 'p1', question: 'Qui gagne la HomeStory Cup 30 ?', options: ['Clem', 'Serral', 'Maru', 'Un outsider'], open: true, createdAt: h(-5) },
]

export const DEMO_KOFI = [
  { id: 'tkl', url: 'https://ko-fi.com/demo-tkl', creator: 'tkl', title: 'Nouveau micro et caméra pour les casts', text: 'Un setup tout neuf pour les lives de TKL.', goal: 600, raised: 372, pct: 62, supporters: 214, active: true, syncedAt: 0, since: Date.now() - 26 * 36e5 },
  { id: 'c_out', url: 'https://ko-fi.com/c/demo-out', kind: 'commission', creator: 'cbtv', title: 'Outsiders S1 - Top 4', img: '/img/v-chlem.jpg', sold: 11, total: 16, left: 5, active: true, syncedAt: 0 },
  { id: 'koka', url: 'https://ko-fi.com/demo-koka', creator: 'koka', title: 'Les Potes Casters en LAN', text: 'Réunir le trio pour un épisode spécial en public.', goal: 900, raised: 180, pct: 20, supporters: 97, active: true, syncedAt: 0 },
]
