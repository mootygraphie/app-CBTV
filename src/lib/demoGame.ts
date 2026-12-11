// Données d'exemple du jeu et de la commu (mode démo uniquement).
import type { Prono, Bingo, TierList, Clip, Result, Supporter, Board, Points } from './game'

const h = (n: number) => Date.now() + n * 3600e3
const ym = new Date().toISOString().slice(0, 7)
export const PRONOS: Prono[] = [
  { id: 'pr1', title: 'Qui gagne la partie 4 ? Clem vs Serral', options: ['Clem', 'Serral'], status: 'open', mult: 1, closesAt: h(0.05), channel: 'cbtv', createdAt: h(-0.1), bo: 1, aligulac: { a: 61, b: 39, bo: 1 } },
  { id: 'pr2', title: 'Le Grand Chlem : Clem remporte ses 5 tournois ?', options: ['Oui', 'Non'], status: 'open', mult: 3, createdAt: h(-200) },
  { id: 'pr3', title: 'Finale HSC : qui soulève le trophée ?', options: ['Maru', 'Reynor', 'herO'], status: 'resolved', winner: 1, mult: 1, createdAt: h(-300) },
]
export const BINGOS: Bingo[] = [{
  id: 'bg1', title: 'Bingo du cast · Finale RSL', status: 'open', createdAt: h(-1), validated: [0, 3, 5, 8, 12],
  cases: ['« C\'est fini… ah non »', 'TKL crie', 'Cannon rush', 'GG avant 5 min', 'Koka voit le truc avant tout le monde', 'Base trade', 'Pause technique', 'Le chat spamme GRAND CHLEM', 'Nydus', 'Proxy 2 rax', 'FunKa parle de Warcraft 3', '« Incroyable »', 'Partie > 30 min', 'Mothership', 'Retournement de situation', 'Mass raven', 'Le caster se trompe de joueur', 'Drop mines', 'Un sub offert', 'Bug de l\'observeur'],
}]
export const TIERLISTS: TierList[] = [{
  id: 'tl1', title: 'Les joueurs de la saison', open: true, createdAt: h(-48),
  players: ['Clem', 'Serral', 'Maru', 'Reynor', 'herO', 'MaxPax', 'Dark', 'Classic'],
  ref: { Clem: 'S', Serral: 'S', Maru: 'A', Reynor: 'A', herO: 'B', MaxPax: 'A', Dark: 'B', Classic: 'C' },
}]
export const CLIPS: Clip[] = [
  { id: 'c1', title: 'Le cri de TKL sur la fin de série', url: '', by: 'Lucie_Toss', status: 'ok', createdAt: h(-30) },
  { id: 'c2', title: 'La sainte parole de Kaoru', url: '', by: 'Overlord92', status: 'ok', createdAt: h(-50) },
  { id: 'c3', title: 'FunKa contre la mission 7', url: '', by: 'GGwpLaurent', status: 'ok', createdAt: h(-70) },
]
export const RESULTS: Result[] = [
  { id: 'r1', when: h(-20), event: 'Wardi Not Summer Championship', round: 'Finale', p1: 'Clem', r1: 'T', p2: 'herO', r2: 'P', s1: 4, s2: 0, vod: '' },
  { id: 'r2', when: h(-70), event: 'RSL Finals', round: 'Demi-finale', p1: 'Serral', r1: 'Z', p2: 'Maru', r2: 'T', s1: 3, s2: 2, vod: '' },
  { id: 'r3', when: h(-75), event: 'RSL Finals', round: 'Grande finale', p1: 'Clem', r1: 'T', p2: 'Serral', r2: 'Z', s1: 4, s2: 3, vod: '' },
]
export const SUPPORTERS: Supporter[] = [
  { id: 's1', name: 'GGwpLaurent', kind: 'don', amount: '5 €', msg: 'Merci pour les casts du week-end !', at: h(-3) },
  { id: 's2', name: 'Lucie_Toss', kind: 'cagnotte', amount: '20 €', msg: 'Allez le trio, ramenez-nous du Serral', at: h(-9) },
  { id: 's3', name: 'SupplyBlocké', kind: 'sub', amount: 'Sub offert', msg: '', at: h(-26) },
]
const P = (uid: string, name: string, total: number, m: number, stats: Points['stats'], badges: string[] = []): Points => ({ uid, name, photo: '', total, months: { [ym]: m }, stats, badges })
export const BOARD: Board = {
  ym, updatedAt: Date.now(),
  all: [
    P('u1', 'Lucie_Toss', 4210, 640, { pronoN: 60, pronoOk: 38, days: 120, bingoLines: 14 }, ['og', 'soutien']),
    P('u2', 'Overlord92', 3380, 820, { pronoN: 52, pronoOk: 30, days: 90, bingoLines: 9 }, ['sub']),
    P('u3', 'GGwpLaurent', 2950, 410, { pronoN: 40, pronoOk: 25, days: 88 }, ['soutien']),
    P('demo', 'Max_Zergling', 2450, 520, { pronoN: 22, pronoOk: 9, days: 42, bingoLines: 3, polls: 12, tiers: 2 }, ['sub']),
    P('u5', 'ZergRushFR', 1830, 300, { pronoN: 30, pronoOk: 12, days: 50 }),
  ],
  month: [],
}
BOARD.month = [...BOARD.all].sort((a, b) => (b.months[ym] || 0) - (a.months[ym] || 0))
