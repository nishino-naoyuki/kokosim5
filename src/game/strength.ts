import { termOf, opponentPowers, powersOfRoster, seasonOf, type Season } from '../core/opponents';
import { powerRank, powerTotal, type PowerRank, type SchoolPowers } from '../core/schoolPower';
import type { SchoolEntry } from '../core/schools';
import type { GameState } from './state';

/**
 * 学校の今の強さ。今いる部員の能力の平均なので、年度や、3年生の引退で変わる。
 * SchoolEntry の powers は「どんな選手が入りやすいか」のもとになる値で、画面に出す強さには使わない。
 */
export interface Strength {
  powers: SchoolPowers;
  total: number;
  rank: PowerRank;
}

const strength = (powers: SchoolPowers): Strength => {
  const total = powerTotal(powers);
  return { powers, total, rank: powerRank(total) };
};

/** 時期（ゲームの種・年度・3年生がいるか）→ 学校ID → 強さ */
const cache = new Map<string, Map<string, Strength>>();
const SEASONS_KEPT = 3;

/** 相手校の、ある時期の強さ。監督就任の前でも、ゲームの種が決まっていれば分かる */
export function seasonStrength(worldSeed: string, s: SchoolEntry, season: Season): Strength {
  // 自分で作った高校は、どれも同じIDなので覚えない
  if (s.id === 'custom') return strength(opponentPowers(worldSeed, s, season));
  const scope = `${worldSeed}/${season.schoolYear}/${season.term}`;
  let known = cache.get(scope);
  if (!known) {
    if (cache.size >= SEASONS_KEPT) cache.delete(cache.keys().next().value!);
    cache.set(scope, (known = new Map()));
  }
  let v = known.get(s.id);
  if (!v) known.set(s.id, (v = strength(opponentPowers(worldSeed, s, season))));
  return v;
}

/** 今日の強さ。自校だけは、育てている部員から求める */
export function strengthOf(w: Pick<GameState, 'worldSeed' | 'date' | 'school' | 'roster'>, s: SchoolEntry): Strength {
  if (s.id !== w.school.id) return seasonStrength(w.worldSeed, s, seasonOf(w.date));
  // 入学式の日の処理の前後でずれないように、実際の学年から時期を決める
  return strength(powersOfRoster(w.roster, w.roster.some((p) => p.grade === 3) ? 'SUMMER' : w.roster.length ? 'AUTUMN' : termOf(w.date)));
}
