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

/** 相手校の部員は、毎月1日に1か月分ずつ伸びる。今年度に伸びた回数（4月8日からは0、5月1日に1、…、4月1日に12） */
export const monthsOf = (date: Day): number => (date.month === 4 ? (date.day >= 8 ? 0 : 12) : (date.month + 8) % 12);

export interface Season {
  schoolYear: number;
  term: Term;
  /** 今年度に伸びた回数（monthsOf）。省くと、その時期のもとになる回数（BASE_MONTHS） */
  months?: number;
}
export const seasonOf = (date: Day): Season & { months: number } => ({ schoolYear: schoolYearOf(date), term: termOf(date), months: monthsOf(date) });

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
type RosterSchool = Partial<Pick<SchoolEntry, 'isPublic' | 'basis'>> & Pick<SchoolEntry, 'id' | 'prefecture' | 'powers' | 'steadiness' | 'baseRating' | 'stability'>;

/** 1年間の伸び。成長タイプの倍率をかける */
const YEARLY_GROWTH = 6;
/** 時期だけで名簿を作るときの、伸びた回数。毎月の成長ができる前のセーブの大会と、大会の前の強さ比べ（シード）は、これで数える */
const BASE_MONTHS: Record<Term, number> = { SUMMER: 0, AUTUMN: 4.8 };
const FIELDER_KEYS: readonly AbilityKey[] = [...POWER_ABILITIES.batting, ...POWER_ABILITIES.running, ...POWER_ABILITIES.defense, 'guts', 'stamina', 'bunt'];
const CATCHER_KEYS: readonly AbilityKey[] = [...FIELDER_KEYS, 'lead'];
const PITCHER_KEYS: readonly AbilityKey[] = [...new Set([...FIELDER_KEYS, ...POWER_ABILITIES.pitching])];

/** 入部したときから今までに伸びた分を足す。伸びは積み重ねた量で数えて最後に1度だけ丸めるので、何か月進めても誤差はたまらない */
function grow(p: FreshmanCore, grade: Grade, months: number): void {
  const { byGrade } = GROWTH_TYPE_TABLE[p.growthType];
  let gain = (byGrade[grade] * months) / 12;
  for (let g = 1; g < grade; g++) gain += byGrade[g as Grade];
  for (const k of p.position === 'P' ? PITCHER_KEYS : p.position === 'C' ? CATCHER_KEYS : FIELDER_KEYS) p.abilities[k] = clamp(Math.round(p.abilities[k] + gain * YEARLY_GROWTH), 5, 97);
}

/**
 * ある学校の、ある時期の部員。毎年4月に10人が入り、9月に3年生が抜ける。
 * 名前・顔・能力は、入部した年にゲームごとの種と学校から決まり、そのあとは成長タイプに応じて毎月伸びる。
 * 同じ組み合わせからは必ず同じ選手になるので、保存しなくても、次の対戦や次の年にも同じ選手が出る。
 * 練習試合の相手も、他校同士の試合も、自校の最初の部員も、必ずこの名簿を使う。
 */
export function createOpponentRoster(worldSeed: string, school: RosterSchool, schoolYear: number, term: Term = 'SUMMER', idPrefix = `opp_${school.id}_`, months = BASE_MONTHS[term], oldTraits = false): Player[] {
  const roster = gradesIn(term).flatMap((grade) => {
    const entry = schoolYear - grade + 1;
    const list = generateFreshmen(school, entry, worldSeed, {
      monster: monsterAt(worldSeed, school.id, entry), givenThird: entry % 3, idPrefix: `${idPrefix}${entry}_`, oldTraits,
    });
    for (const p of list) {
      grow(p, grade, months);
      p.grade = grade;
    }
    return list;
  });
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

/** 相手校の部員の平均が、1か月に伸びる量。この分だけ目安を上げるので、同じ学校のランクは1年を通してほぼ変わらない */
const MONTHLY_GAIN: Record<Term, number> = { SUMMER: 0.54, AUTUMN: 0.44 };

/** 部員の能力の平均を、1〜20の戦力に直す。投手力は投手だけの平均。months は、比べる相手校が今年度に伸びた回数 */
export function powersOfRoster(roster: readonly Rated[], term: Term, months = BASE_MONTHS[term]): SchoolPowers {
  const grown = (months - BASE_MONTHS[term]) * MONTHLY_GAIN[term];
  const pitchers = roster.filter((p) => p.position === 'P');
  const power = (unit: keyof SchoolPowers, men: readonly Rated[]) => {
    if (!men.length) return 1;
    let sum = 0;
    for (const p of men) sum += meanOf(p, unit);
    return clamp(Math.round((sum / men.length - MEMBER_GAP[term][unit] - grown - levelOfPower(0)) / (levelOfPower(1) - levelOfPower(0))), 1, 20);
  };
  return { batting: power('batting', roster), defense: power('defense', roster), pitching: power('pitching', pitchers), running: power('running', roster) };
}

/** 名前と顔のない部員。並びと能力は createOpponentRoster と同じなので、何番目かで同じ選手と分かる */
export function opponentCores(worldSeed: string, school: RosterSchool, { schoolYear, term, months = BASE_MONTHS[term] }: Season): FreshmanCore[] {
  return gradesIn(term).flatMap((grade) => {
    const entry = schoolYear - grade + 1;
    const list = rollFreshmen(school, entry, worldSeed, { monster: monsterAt(worldSeed, school.id, entry) });
    for (const p of list) grow(p, grade, months);
    return list;
  });
}

/** 名前と顔を作らずに、相手校の今の戦力だけを求める。全国の学校を並べるときも速い */
export const opponentPowers = (worldSeed: string, school: RosterSchool, season: Season): SchoolPowers =>
  powersOfRoster(opponentCores(worldSeed, school, season), season.term, season.months);
