// Données d'exemple du jeu et de la commu (mode démo uniquement).
import type { Prono, Bingo, TierList, Clip, Result, Supporter, Board, Points } from './game'
import type { AlbumData, MyAlbum } from './fun'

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

// Album (démo) : quelques joueurs et équipes, rangs fictifs
const DP: [string, string, string, string][] = [['Clem', 'T', 'fr', 'Liquid'], ['Serral', 'Z', 'fi', 'BASILISK'], ['MaxPax', 'P', 'dk', 'Liquid'], ['Maru', 'T', 'kr', 'ONSYDE'], ['herO', 'P', 'kr', 'Liquid'], ['Reynor', 'Z', 'it', 'Liquid'], ['Classic', 'P', 'kr', 'ONSYDE'], ['Solar', 'Z', 'kr', 'ONSYDE'], ['Dark', 'Z', 'kr', 'ONSYDE'], ['Cure', 'T', 'kr', 'ONSYDE'], ['Oliveira', 'T', 'cn', 'TIME'], ['ShoWTimE', 'P', 'de', 'BASILISK'], ['Lambo', 'Z', 'de', 'BASILISK'], ['Elazer', 'Z', 'pl', 'TIME'], ['Spirit', 'T', 'pl', 'TIME'], ['Gerald', 'P', 'ee', ''], ['Harstem', 'P', 'nl', ''], ['Astrea', 'P', 'us', ''], ['SKillous', 'P', 'ru', ''], ['Bunny', 'T', 'kr', ''], ['ByuN', 'T', 'kr', ''], ['Zoun', 'P', 'kr', ''], ['GuMiho', 'T', 'kr', ''], ['Rogue', 'Z', 'kr', ''], ['Cham', 'Z', 'mx', ''], ['MaNa', 'P', 'pl', ''], ['Trigger', 'P', 'ca', ''], ['Neeb', 'P', 'us', ''], ['Scarlett', 'Z', 'ca', ''], ['Jieshi', 'P', 'cn', 'TIME'], ['MacSed', 'P', 'cn', 'TIME'], ['Krystianer', 'P', 'pl', ''], ['uThermal', 'T', 'nl', ''], ['Ziggy', 'T', 'kr', ''], ['NightMare', 'P', 'kr', ''], ['Percival', 'P', 'kr', ''], ['ViBE', 'Z', 'us', ''], ['Nice', 'P', 'tw', ''], ['Coffee', 'T', 'cn', ''], ['Future', 'T', 'za', '']]
const TEAMS = ['Liquid', 'ONSYDE', 'BASILISK', 'TIME']
export const DEMO_ALBUM: AlbumData & { id: string } = {
  id: 'album', at: Date.now(),
  players: DP.map(([t, r, cc, tm], i) => [1000 + i, t, r, cc, tm ? TEAMS.indexOf(tm) + 1 : 0, i < 12 ? i + 1 : i * 9 - 60, 1.9 - i * 0.02]),
  teams: TEAMS.map((n, i) => [i + 1, n === 'Liquid' ? 'Team Liquid' : n, i + 1 + (i > 1 ? 9 : 0), DP.filter(p => p[3] === n).length, DP.find(p => p[3] === n)![0]]),
}
export const DEMO_MYALBUM: MyAlbum & { id: string } = {
  id: 'demo', sq: ['p1001', 'p1033', 'h-stephano', 'p1018', 't2', 'p1004', 'p1009', 'm-funka', 'p1021', 'p1015', 'p1040', 'p1002', 'p1011', 'sc-raynor', 'p1027'], op: 0, n: 41, nb: 12, ntr: 1, ach: { packs: 1, leg: 1, trades: 1 }, t: { p1039: Date.now() - 6e4, 'm-koka': Date.now() - 864e5 }, packs: [(() => { const t = Date.now(), p = new Date(t).toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }); const s = Math.floor((t + Date.parse(p.replace(' ', 'T') + 'Z') - Math.floor(t / 1000) * 1000) / 432e5); return s - (s % 2) })()],
  c: { 'm-koka': 1, 't1': 1, p1000: 1, p1003: 2, p1006: 1, p1012: 1, p1015: 3, p1016: 1, p1020: 1, p1024: 2, p1027: 1, p1030: 1, p1033: 4, p1036: 1, p1039: 2 },
  last: [{ id: 'p1000', at: Date.now() - 6e4 }, { id: 'p1033', at: Date.now() - 6e4, dup: true }, { id: 't1', at: Date.now() - 6e4 }, { id: 'h-stephano', at: Date.now() - 6e4 }, { id: 'p1003', at: Date.now() - 6e4, dup: true }, ...['p1006', 'p1012', 'p1015', 'p1016', 'p1020', 'p1024', 'p1027', 'p1030', 'p1036', 'p1039'].map(id => ({ id, at: Date.now() - 7e6 }))],
}
