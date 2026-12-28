import { toUtc, type GameDate } from '../core/calendar';
import { valuesOf, type GrowthPoint } from '../core/growthCurve';
import { createOpponentRoster, schoolYearOf } from '../core/opponents';
import type { Player } from '../core/types';
import type { GameState } from './state';

/** 入学した年の4月からの月数 */
export function schoolMonths(p: Pick<Player, 'grade'>, d: GameDate): number {
  const entry = schoolYearOf(d) - p.grade + 1;
  return Math.round(((d.year - entry) * 12 + d.month - 4 + (d.day - 1) / 31) * 10) / 10;
}

/** 今の能力を、成長の記録に残す（入部した日と、毎月1日） */
export function recordGrowth(s: GameState, d: GameDate = s.date): void {
  const log = (s.growthLog ??= {});
  for (const p of s.roster) {
    const x = schoolMonths(p, d);
    const list = (log[p.id] ??= []);
    if (!list.length || list[list.length - 1][0] < x) list.push([x, valuesOf(p).map((v) => Math.round(v * 10) / 10)]);
  }
}

const pasts = new Map<string, Map<string, GrowthPoint[]>>();
/** 就任した年の部員の、毎年4月の能力。最初の名簿と同じ種から作り直すので、記録のない就任前もわかる */
function pastOf(s: GameState): Map<string, GrowthPoint[]> {
  const key = `${s.worldSeed}/${s.school.id}/${s.startYear}`;
  let past = pasts.get(key);
  if (!past) {
    past = new Map();
    for (let back = 2; back >= 0; back--) {
      for (const p of createOpponentRoster(s.worldSeed, s.school, s.startYear - back, 'SUMMER', `${s.school.id}-`)) {
        const list = past.get(p.id) ?? [];
        // 入学式（4月8日）の時の能力
        list.push({ x: (p.grade - 1) * 12 + 0.2, v: valuesOf(p) });
        past.set(p.id, list);
      }
    }
    pasts.clear();
    pasts.set(key, past);
  }
  return past;
}

export interface GrowthHistory {
  points: GrowthPoint[];
  /** 監督が育て始めた所（points の番号）。それより前は就任前 */
  from: number;
}

/** その部員の、これまでの能力の動き。最後は今 */
export function growthHistory(s: GameState, p: Player): GrowthHistory {
  const now = { x: schoolMonths(p, s.date), v: valuesOf(p) };
  const log = (s.growthLog?.[p.id] ?? []).map(([x, v]): GrowthPoint => ({ x, v })).filter((q) => q.x < now.x);
  const first = log[0] ?? now;
  // 学校のデータを見直したあとのセーブでは、作り直した昔の能力が合わないことがある。今より高い値になるときは使わない
  const past = (pastOf(s).get(p.id) ?? []).filter((q) => q.x < first.x && q.v.every((v, i) => v <= (first.v[i] ?? Infinity) + 0.1));
  const points = [...past, ...log, now];
  // 就任した日の4月より前の点は、前の監督のとき
  const startX = schoolMonths(p, s.date) - (toUtc(s.date) - toUtc({ year: s.startYear, month: 4, day: 1 })) / 86_400_000 / (365 / 12);
  return { points, from: Math.max(0, points.findIndex((q) => q.x >= startX - 0.2)) };
}
