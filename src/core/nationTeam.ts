import { createAbilities } from './abilities';
import { generateFaceSeed } from './face';
import { facePartsFromSeed } from './faceParts';
import { buntTalent, leadTalent, POSITION_BIAS } from './newcomers';
import { powersOfRoster } from './opponents';
import { GROWTH_TYPE_TABLE, PERSONALITY_TABLE } from './constants';
import { powerTotal, ratingFromTotal, type SchoolPowers } from './schoolPower';
import { clamp, Rng } from './rng';
import { rollTraits } from './traits';
import type { SchoolEntry } from './schools';
import { ABILITY_KEYS, type AbilityKey, type Grade, type GrowthType, type Personality, type Player, type PlayerName, type Position } from './types';
import { nationUniform } from '../data/nationKits';
import { NATION, NATIONS, type Nation } from '../data/nations';
import { FAMILY_NAMES, GIVEN_NAMES_ABROAD } from '../data/nationNames';

/** 国の代表チーム。学校と同じ形にして、試合や画面の仕組みをそのまま使う */
export const nationId = (code: string): string => `nat_${code}`;
export const isNationId = (id: string): boolean => id.startsWith('nat_');
export const codeOf = (id: string): string => id.slice(4);
const names = new Set(NATIONS.map((n) => n.name));
/** 国の名前か（「高校」を付けない） */
export const isNationName = (name: string): boolean => names.has(name);
export const JAPAN_ID = nationId('JPN');

/** 代表の人数と、守備位置の内訳。U-18の国際大会の登録は20人 */
export const NATION_SQUAD = 20;
const POSITIONS: readonly Position[] = ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'C', 'C', '1B', '2B', '3B', 'SS', 'SS', '3B', 'LF', 'CF', 'RF', 'CF'];

/**
 * 自動で選んだ日本代表20人の、能力の平均（10のゲームの種で測った値）。ほかの国は、ここからの差で決める。
 * POSITION_BIAS は、守備位置ごとの差として別に足す
 */
const BASE_P: Partial<Record<AbilityKey, number>> = { power: 78.6, contact: 79.0, eye: 80.6, speed: 82.7, accel: 82.2, fielding: 82.9, guts: 75.5, arm: 86.9, control: 86.7, form: 86.8, judgment: 81.9, reaction: 82.3, breaking: 86.5, stamina: 89.3 };
const BASE_F: Partial<Record<AbilityKey, number>> = { power: 89.4, contact: 89.8, eye: 88.3, speed: 84.0, accel: 84.1, fielding: 85.0, guts: 76.6, arm: 84.1, control: 40.5, form: 40.2, judgment: 84.1, reaction: 83.8, breaking: 24.8, stamina: 64.5 };

const GROUP: Partial<Record<AbilityKey, keyof SchoolPowers>> = {
  power: 'batting', contact: 'batting', eye: 'batting', speed: 'running', accel: 'running', fielding: 'defense', arm: 'defense', reaction: 'defense', judgment: 'defense',
  form: 'pitching', control: 'pitching', breaking: 'pitching', stamina: 'pitching',
};

/**
 * 日本との点差（7回で何点か）→ 日本との能力の差。この差をつけた名簿どうしの試合を simulateGame で数百試合行い、
 * 平均の点差が過去の戦績と同じになる所を測った（できあがった強さは doc/national_team_specification.md の3章）
 */
const GAP_TABLE: readonly (readonly [edge: number, gap: number])[] = [
  [-22, -39], [-18, -35], [-15, -32], [-12, -28], [-9.2, -24], [-6.8, -18], [-4.6, -12], [-2.4, -8], [-1.2, -4], [0.6, 0], [1.3, 2], [2.5, 5], [3, 8],
];
export function gapOf(edge: number): number {
  const at = GAP_TABLE.findIndex(([e]) => e >= edge);
  if (at <= 0) return GAP_TABLE[at < 0 ? GAP_TABLE.length - 1 : 0][1];
  const [[e0, g0], [e1, g1]] = [GAP_TABLE[at - 1], GAP_TABLE[at]];
  return g0 + ((g1 - g0) * (edge - e0)) / (e1 - e0);
}

const words = (text: string): string[] => text.split(' ');
const initials = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'J', 'K', 'L', 'M', 'N', 'P', 'R', 'S', 'T', 'V'];

/** 国の選手の名前。同じ名字は2人まで */
function rollName(n: Nation, taken: Map<string, number>, rng: Rng): PlayerName {
  const style = n.names as Exclude<Nation['names'], 'JAPAN'>;
  const [families, givens] = [words(FAMILY_NAMES[style]), GIVEN_NAMES_ABROAD[style]];
  for (let i = 0; ; i++) {
    const [family, familyKana] = rng.pick(families).split(':');
    const used = taken.get(family) ?? 0;
    if (i < 200 && used >= (givens && families.length < 31 && rng.chance(0.3) ? 2 : 1)) continue;
    const [given, givenKana] = givens ? rng.pick(words(givens)).split(':') : [`${rng.pick(initials)}.`, ''];
    if (taken.has(`${family}/${given}`)) continue;
    taken.set(family, used + 1).set(`${family}/${given}`, 1);
    return { family, given, ...(givenKana ? { kana: `${familyKana} ${givenKana}` } : {}) };
  }
}

/** その国に合う肌の色の顔。顔の番号を、合うものが出るまで引き直す */
function rollFace(n: Nation, traits: Pick<Player, 'position' | 'personality'>, rng: Rng): string {
  for (let i = 0; ; i++) {
    const seed = generateFaceSeed(rng);
    if (i > 60 || n.skin.includes(facePartsFromSeed(seed, traits).skin)) return seed;
  }
}

const rosters = new Map<string, Player[]>();
/** その年の、外国の代表20人。ゲームの種・国・年から決まるので、保存しない */
export function nationRoster(worldSeed: string, code: string, year: number, gap = gapOf(NATION.get(code)!.edge)): Player[] {
  const key = `${worldSeed}/${code}/${year}/${gap}`;
  const known = rosters.get(key);
  if (known) return known;
  const n = NATION.get(code)!;
  const root = new Rng(`nation/${worldSeed}/${year}/${code}`);
  // 年によって、少しだけ当たり外れがある
  const luck = root.normal(0, 0.8);
  const taken = new Map<string, number>();
  const list = POSITIONS.map((position, i): Player => {
    const rng = root.fork(`man${i}`);
    const personality = rng.weighted((Object.keys(PERSONALITY_TABLE) as Personality[]).map((p) => [p, PERSONALITY_TABLE[p].weight] as const));
    const growthType = rng.weighted((Object.keys(GROWTH_TYPE_TABLE) as GrowthType[]).map((g) => [g, GROWTH_TYPE_TABLE[g].weight] as const));
    const base = position === 'P' ? BASE_P : BASE_F;
    const talent = rng.normal(0, 3);
    const abilities = createAbilities(0);
    for (const k of ABILITY_KEYS) {
      if (k === 'lead') continue;
      const own = GROUP[k] ? n.style[GROUP[k]!] ?? 0 : 0;
      // 度胸は、強さとあまり関係がない
      const level = (base[k] ?? 50) + (k === 'guts' ? gap * 0.2 : gap) + own + luck + talent;
      abilities[k] = Math.round(clamp(level + (position === 'P' ? 0 : POSITION_BIAS[position][k] ?? 0) + rng.normal(0, 5), 5, 97));
    }
    // 野手も、投手が尽きたときは投げる
    if (position !== 'P') for (const k of ['control', 'form', 'breaking'] as const) abilities[k] = Math.max(abilities[k], 22);
    abilities.bunt = buntTalent(abilities, rng.fork('bunt'));
    abilities.lead = leadTalent(abilities, position, rng.fork('lead'));
    const throws = rng.chance(position === 'P' ? 0.3 : ['LF', 'CF', 'RF', '1B'].includes(position) ? 0.22 : 0) ? 'L' as const : 'R' as const;
    const who = { position, personality };
    return {
      id: `${nationId(code)}_${year}_${i + 1}`, name: rollName(n, taken, root), faceSeed: rollFace(n, who, rng), grade: rng.weighted([[3, 78], [2, 20], [1, 2]] as const) as Grade,
      throws, bats: throws === 'L' ? 'L' : rng.weighted([['R', 68], ['L', 27], ['S', 5]] as const),
      ...who, growthType, abilities, condition: 0, fatigue: 0, injury: null, traits: rollTraits(position, rng.fork('trait')),
    };
  });
  rosters.set(key, list);
  if (rosters.size > 200) rosters.delete(rosters.keys().next().value!);
  return list;
}

/** 代表チームを、学校の一覧と同じ形にする */
export function nationEntry(code: string, roster: readonly Player[]): SchoolEntry {
  const n = NATION.get(code)!;
  const powers = powersOfRoster(roster, 'SUMMER');
  const total = powerTotal(powers);
  return {
    id: nationId(code), name: n.name, prefecture: ZONE_NAME[n.zone], district: '', isPublic: false, baseRating: ratingFromTotal(total), stability: 81, reputation: 100,
    uniform: nationUniform(code), note: n.note, powers, total, steadiness: 5, basis: 'RECORD', uniformKnown: false,
  };
}
export const ZONE_NAME: Record<Nation['zone'], string> = { ASIA: 'アジア', AMERICAS: 'アメリカ大陸', EUROPE: 'ヨーロッパ', OCEANIA: 'オセアニア', AFRICA: 'アフリカ' };
