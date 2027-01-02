import { onIntakeChange } from '../core/newcomers';
import { isNationId } from '../core/nationTeam';
import { createOpponentRoster, opponentPowers, powersOfRoster, seasonOf, type Season } from '../core/opponents';
import { POWER_LABELS, powerRank, powerTotal, ratingFromTotal, type PowerRank, type SchoolPowers } from '../core/schoolPower';
import { DIFFICULTIES, type SchoolEntry } from '../core/schools';
import type { Player } from '../core/types';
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

/** 時期（ゲームの種・年度・3年生がいるか・伸びた回数）→ 学校ID → 強さ。使っていない時期から捨てる */
const cache = new Map<string, Map<string, Strength>>();
const SEASONS_KEPT = 6;
onIntakeChange(() => cache.clear());
const scopeOf = (worldSeed: string, s: Season): string => `${worldSeed}/${s.schoolYear}/${s.term}/${s.months ?? ''}`;
function shelf(worldSeed: string, season: Season): Map<string, Strength> {
  const scope = scopeOf(worldSeed, season);
  const known = cache.get(scope) ?? new Map<string, Strength>();
  cache.delete(scope);
  cache.set(scope, known);
  if (cache.size > SEASONS_KEPT) cache.delete(cache.keys().next().value!);
  return known;
}

/** 端末に残しておいた戦力を、その時期の強さとして覚える */
export function keepStrengths(worldSeed: string, season: Season, powers: ReadonlyMap<string, SchoolPowers>): void {
  const known = shelf(worldSeed, season);
  if (known.size >= powers.size) return;
  for (const [id, p] of powers) if (!known.has(id)) known.set(id, strength(p));
}

/** 相手校の、ある時期の強さ。監督就任の前でも、ゲームの種が決まっていれば分かる。men は、もう計算してある部員（opponentCores） */
export function seasonStrength(worldSeed: string, s: SchoolEntry, season: Season, men?: Parameters<typeof powersOfRoster>[0]): Strength {
  // 国の代表の力は、作るときに名簿から求めてある
  if (isNationId(s.id)) return strength(s.powers);
  // 自分で作った高校は、どれも同じIDなので覚えない
  if (s.id === 'custom') return strength(opponentPowers(worldSeed, s, season));
  const known = shelf(worldSeed, season);
  let v = known.get(s.id);
  if (!v) known.set(s.id, (v = strength(men ? powersOfRoster(men, season.term, season.months) : opponentPowers(worldSeed, s, season))));
  return v;
}

/** 部員の総合。3年生がいるかどうかで、平均のならし方を変える。相手校が伸びた分だけ目安も上がるので、育てないとランクは下がっていく */
function rosterStrength(roster: readonly Player[], today?: Season): Strength {
  const term = roster.some((p) => p.grade === 3) ? 'SUMMER' : 'AUTUMN';
  // 1年生だけで始めた年の夏は、比べる学年の数が違うので、もとの目安のまま
  return strength(powersOfRoster(roster, term, today?.term === term ? today.months : undefined));
}

/** 監督に就任するときの学校と部員。監督就任の画面で見せるものと、始めたゲームで同じになる */
export interface Start {
  school: SchoolEntry;
  roster: Player[];
  strength: Strength;
}

/**
 * 相手校と同じ名簿から始める。新規高校は、部員の戦力が割り振ったとおりになるまで、もとの値を動かして作り直す
 * （その年の当たり外れや、1年生だけで始める分を打ち消す）
 */
export function startOf(worldSeed: string, picked: SchoolEntry, year: number): Start {
  const rule = picked.difficulty && DIFFICULTIES[picked.difficulty];
  const powers = { ...picked.powers };
  for (let i = 0; ; i++) {
    const total = Math.round(powerTotal(powers));
    const school = i ? { ...picked, powers: { ...powers }, total, baseRating: ratingFromTotal(total) } : picked;
    const all = createOpponentRoster(worldSeed, school, year, 'SUMMER', `${school.id}-`);
    const roster = rule?.freshmenOnly ? all.filter((p) => p.grade === 1) : all;
    const now = rosterStrength(roster);
    const off = POWER_LABELS.filter(([k]) => now.powers[k] !== picked.powers[k]);
    if (!rule || !off.length || i >= 60) return { school, roster, strength: now };
    // 行き過ぎて戻るのを繰り返さないように、少しずつ小さく動かす
    for (const [k] of off) powers[k] = Math.round((powers[k] + (picked.powers[k] - now.powers[k]) * 0.97 ** i) * 100) / 100;
  }
}

/** 今日の強さ。自校だけは、育てている部員から求める */
export function strengthOf(w: Pick<GameState, 'worldSeed' | 'date' | 'school' | 'roster'>, s: SchoolEntry): Strength {
  if (s.id !== w.school.id) return seasonStrength(w.worldSeed, s, seasonOf(w.date));
  // 入学式の日の処理の前後でずれないように、実際の学年から時期を決める
  return rosterStrength(w.roster, seasonOf(w.date));
}
