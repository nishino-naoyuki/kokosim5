import { GROWTH_TYPE_TABLE } from './constants';
import { rollAnnualMonster, type MonsterAssignment } from './monster';
import { generateFreshmen, levelOfPower, POWER_ABILITIES, rollFreshmen, type FreshmanCore } from './newcomers';
import { clamp } from './rng';
import { allSchools, type SchoolEntry } from './schools';
import type { SchoolPowers } from './schoolPower';
import type { AbilityKey, Grade, Player } from './types';

export { levelOfPower };

type Day = { year: number; month: number; day: number };

/** 4月8日の入学式から翌年の同じ日の前までを、1つの年度とする */
export function schoolYearOf(date: Day): number {
  return date.month > 4 || (date.month === 4 && date.day >= 8) ? date.year : date.year - 1;
}

/** SUMMER＝入学式から8月まで（3学年30人）、AUTUMN＝9月1日に3年生が抜けてから翌年の入学式まで（2学年20人） */
export type Term = 'SUMMER' | 'AUTUMN';
export const termOf = (date: Day): Term => (date.month >= 9 || date.month < 4 || (date.month === 4 && date.day < 8) ? 'AUTUMN' : 'SUMMER');

export interface Season {
  schoolYear: number;
  term: Term;
}
export const seasonOf = (date: Day): Season => ({ schoolYear: schoolYearOf(date), term: termOf(date) });

const gradesIn = (term: Term): readonly Grade[] => (term === 'SUMMER' ? [3, 2, 1] : [2, 1]);

// ---------------------------------------------------------------------------
// 怪物
// ---------------------------------------------------------------------------
const monsters = new Map<string, MonsterAssignment | null>();
/** その年度に入った怪物。全国の高校から選ぶ（自分で作った高校も入る） */
export function monsterOf(worldSeed: string, entryYear: number): MonsterAssignment | null {
  const key = `${worldSeed}/${entryYear}`;
  let m = monsters.get(key);
  if (m === undefined) monsters.set(key, (m = rollAnnualMonster([...allSchools(), { id: 'custom' }], entryYear, worldSeed)));
  return m;
}
/** その学校に入った怪物 */
export const monsterAt = (worldSeed: string, schoolId: string, entryYear: number): MonsterAssignment | null => {
  const m = monsterOf(worldSeed, entryYear);
  return m?.schoolId === schoolId ? m : null;
};

/** 今どこかの高校にいる怪物（学校ID → 種類と学年） */
export function activeMonsters(worldSeed: string, { schoolYear, term }: Season): Map<string, { kind: MonsterAssignment['kind']; grade: Grade }> {
  return new Map(gradesIn(term).flatMap((grade) => {
    const m = monsterOf(worldSeed, schoolYear - grade + 1);
    return m ? [[m.schoolId, { kind: m.kind, grade }] as const] : [];
  }));
}

// ---------------------------------------------------------------------------
// 名簿
// ---------------------------------------------------------------------------
type RosterSchool = Pick<SchoolEntry, 'id' | 'prefecture' | 'powers' | 'steadiness' | 'baseRating' | 'stability'>;

/** 1年間の伸び。成長タイプの倍率をかける */
const YEARLY_GROWTH = 6;
/** 入学から夏の終わりまでに、その1年の伸びの何割がつくか */
const BY_AUTUMN = 0.4;
const FIELDER_KEYS: readonly AbilityKey[] = [...POWER_ABILITIES.batting, ...POWER_ABILITIES.running, ...POWER_ABILITIES.defense, 'guts', 'stamina', 'bunt'];
const PITCHER_KEYS: readonly AbilityKey[] = [...new Set([...FIELDER_KEYS, ...POWER_ABILITIES.pitching])];

/** 入部したときから、今の学年までに伸びた分を足す */
function grow(p: FreshmanCore, grade: Grade, term: Term): void {
  const { byGrade } = GROWTH_TYPE_TABLE[p.growthType];
  let gain = term === 'AUTUMN' ? byGrade[grade] * BY_AUTUMN : 0;
  for (let g = 1; g < grade; g++) gain += byGrade[g as Grade];
  for (const k of p.position === 'P' ? PITCHER_KEYS : FIELDER_KEYS) p.abilities[k] = clamp(Math.round(p.abilities[k] + gain * YEARLY_GROWTH), 5, 97);
}

/**
 * ある学校の、ある時期の部員。毎年4月に10人が入り、9月に3年生が抜ける。
 * 名前・顔・能力は、入部した年にゲームごとの種と学校から決まり、そのあとは成長タイプに応じて伸びる。
 * 同じ組み合わせからは必ず同じ選手になるので、保存しなくても、次の対戦や次の年にも同じ選手が出る。
 * 練習試合の相手も、他校同士の試合も、自校の最初の部員も、必ずこの名簿を使う。
 */
export function createOpponentRoster(worldSeed: string, school: RosterSchool, schoolYear: number, term: Term = 'SUMMER', idPrefix = `opp_${school.id}_`): Player[] {
  const roster = gradesIn(term).flatMap((grade) => {
    const entry = schoolYear - grade + 1;
    const list = generateFreshmen(school, entry, worldSeed, {
      monster: monsterAt(worldSeed, school.id, entry), givenThird: entry % 3, idPrefix: `${idPrefix}${entry}_`,
    });
    for (const p of list) {
      grow(p, grade, term);
      p.grade = grade;
    }
    return list;
  });
  const pitching = (p: Player) => meanOf(p, 'pitching');
  const ace = roster.filter((p) => p.position === 'P').sort((a, b) => pitching(b) - pitching(a))[0];
  if (!ace.monster) {
    if (pitching(ace) >= levelOfPower(18) + 4) ace.traits.push('マウンドの威圧感');
    if (ace.abilities.breaking >= 68) ace.traits.push('キレ味鋭いスライダー');
  }
  for (const p of roster) if (p.position !== 'P' && !p.monster && p.abilities.power >= 78) p.traits.push('パワーヒッター');
  return roster;
}

// ---------------------------------------------------------------------------
// 今の戦力（部員の平均）
// ---------------------------------------------------------------------------
type Rated = Pick<Player, 'position' | 'abilities'>;
const meanOf = (p: Rated, unit: keyof SchoolPowers): number => {
  const keys = POWER_ABILITIES[unit];
  let sum = 0;
  for (const k of keys) sum += p.abilities[k];
  return sum / keys.length;
};

/** 戦力どおりの選手がそろった学校の、部員の平均とレギュラーの目安（levelOfPower）の差。学年の数で変わる */
const MEMBER_GAP: Record<Term, Record<keyof SchoolPowers, number>> = {
  SUMMER: { batting: -7.8, defense: -8.4, pitching: -9.3, running: -8 },
  AUTUMN: { batting: -8.2, defense: -8.8, pitching: -9.5, running: -8.3 },
};

/** 部員の能力の平均を、1〜20の戦力に直す。投手力は投手だけの平均 */
export function powersOfRoster(roster: readonly Rated[], term: Term): SchoolPowers {
  const pitchers = roster.filter((p) => p.position === 'P');
  const power = (unit: keyof SchoolPowers, men: readonly Rated[]) => {
    if (!men.length) return 1;
    let sum = 0;
    for (const p of men) sum += meanOf(p, unit);
    return clamp(Math.round((sum / men.length - MEMBER_GAP[term][unit] - levelOfPower(0)) / (levelOfPower(1) - levelOfPower(0))), 1, 20);
  };
  return { batting: power('batting', roster), defense: power('defense', roster), pitching: power('pitching', pitchers), running: power('running', roster) };
}

/** 名前と顔を作らずに、相手校の今の戦力だけを求める。全国の学校を並べるときも速い */
export function opponentPowers(worldSeed: string, school: RosterSchool, { schoolYear, term }: Season): SchoolPowers {
  const men = gradesIn(term).flatMap((grade) => {
    const entry = schoolYear - grade + 1;
    const list = rollFreshmen(school, entry, worldSeed, { monster: monsterAt(worldSeed, school.id, entry) });
    for (const p of list) grow(p, grade, term);
    return list;
  });
  return powersOfRoster(men, term);
}
