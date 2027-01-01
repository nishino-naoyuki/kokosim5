import type { GameDate } from './calendar';
import type { SimTournament } from './tournamentSim';

/**
 * 監督の名声度の点数（doc/coach_specification.md の4章）。
 * 1つの大会では、到達したいちばん上の成績の点だけが入る。勝ち数の点は、予選も敗者復活戦も3位決定戦も1勝ずつ数える。
 */
export type FameLevel = 'PREF' | 'AREA' | 'KOSHIEN';
/** 残った校数（8強・4強・準優勝・優勝） */
export type FameReach = 8 | 4 | 2 | 1;
export const FAME_REACHES: readonly (readonly [FameReach, string])[] = [[8, '8強'], [4, '4強'], [2, '準優勝'], [1, '優勝']];
export const FAME_POINTS: Readonly<Record<FameLevel, Readonly<Record<FameReach, number>> & { win: number; label: string }>> = {
  PREF: { label: '県大会', win: 1, 8: 3, 4: 10, 2: 15, 1: 25 },
  AREA: { label: '地区・神宮', win: 1, 8: 5, 4: 15, 2: 20, 1: 30 },
  KOSHIEN: { label: '甲陽園（春・夏）', win: 2, 8: 30, 4: 50, 2: 70, 1: 120 },
};
/** 9月1日に、次の年へ持ちこす分（端数は切り捨て） */
export const carryOver = (points: number): number => Math.floor(points / 3);
/** 名声度の年度。秋の大会から翌年の夏の甲子園までで、終わる年の数字で呼ぶ */
export const fameYearOf = (d: GameDate): number => (d.month >= 9 ? d.year + 1 : d.year);

export type FameCup = 'SPRING' | 'SPRING_AREA' | 'SUMMER' | 'KOSHIEN' | 'AUTUMN' | 'AUTUMN_AREA' | 'JINGU' | 'SENBATSU';
export const fameLevelOf = (kind: FameCup): FameLevel =>
  kind === 'KOSHIEN' || kind === 'SENBATSU' ? 'KOSHIEN' : kind === 'SPRING' || kind === 'SUMMER' || kind === 'AUTUMN' ? 'PREF' : 'AREA';
/** 大会の年度（4月から）を、名声度の年度に直す */
export const fameYearOfCup = (kind: FameCup, schoolYear: number): number =>
  (kind === 'SPRING' || kind === 'SPRING_AREA' || kind === 'SUMMER' || kind === 'KOSHIEN' ? schoolYear : schoolYear + 1);

/** 監督が交代する4月1日より前に終わる大会か。選抜の決勝は3月31日 */
export const isBeforeChange = (kind: FameCup): boolean => kind === 'AUTUMN' || kind === 'AUTUMN_AREA' || kind === 'JINGU' || kind === 'SENBATSU';

/** 8強から上に残った学校と、いちばん上の成績。途中の大会なら、今の時点で決まっている分だけ */
export function reachesOf({ bracket }: Pick<SimTournament, 'bracket'>): Map<string, FameReach> {
  const out = new Map<string, FameReach>();
  if (bracket.league) return out;
  const { rounds, matches } = bracket;
  for (let r = Math.max(0, rounds - 3); r < rounds; r++) for (const m of matches[r]) for (const t of [m.a, m.b]) if (t) out.set(t.id, 2 ** (rounds - r) as FameReach);
  const top = matches[rounds - 1][0].winner;
  if (top) out.set(top.id, 1);
  return out;
}

/**
 * 1つの大会での、全校の点。main が本戦で、残りは予選や3位決定戦。
 * asPref は、県大会の本戦がない都道の本大会。地区大会の点に、県大会の成績の点も足す
 */
export function famePoints(kind: FameCup, stages: readonly { main: boolean; sim: Pick<SimTournament, 'bracket'> }[], asPref = false): Map<string, number> {
  const points = FAME_POINTS[fameLevelOf(kind)];
  const out = new Map<string, number>();
  const add = (id: string, n: number) => out.set(id, (out.get(id) ?? 0) + n);
  for (const { main, sim } of stages) {
    for (const m of sim.bracket.matches.flat()) if (m.a && m.b && m.winner) add(m.winner.id, points.win);
    if (main) for (const [id, reach] of reachesOf(sim)) add(id, points[reach] + (asPref ? FAME_POINTS.PREF[reach] : 0));
  }
  return out;
}
