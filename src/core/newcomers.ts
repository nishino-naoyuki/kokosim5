import { createAbilities } from './abilities';
import { GROWTH_TYPE_TABLE, PERSONALITY_TABLE } from './constants';
import { generateFaceSeed } from './face';
import { FRESHMEN_PER_SCHOOL, applyMonster, type MonsterAssignment } from './monster';
import { generateUniqueName } from './names';
import { type SchoolPowers, steadinessFromStability } from './schoolPower';
import { type AbilityKey, type GrowthType, type Personality, type Player, type Position, type SchoolMaster } from './types';
import { clamp, Rng } from './rng';

/** プレイヤー校のスカウト契約（設計書 3.3） */
export type ScoutTier = 'NONE' | 'REGIONAL' | 'NATIONAL' | 'ELITE';

export const SCOUT_TABLE: Record<ScoutTier, { label: string; annualCost: number }> = {
  NONE: { label: '一般スカウト（自前）', annualCost: 0 },
  REGIONAL: { label: '地域ベテランスカウト', annualCost: 500_000 },
  NATIONAL: { label: '全国敏腕スカウト', annualCost: 1_500_000 },
  ELITE: { label: '元プロ名スカウト', annualCost: 3_000_000 },
};

export interface FreshmenOptions {
  scout?: ScoutTier;
  /** この学校・この年に怪物が割り当てられている場合 */
  monster?: Pick<MonsterAssignment, 'kind' | 'slot'> | null;
  /** 今のチームの総合（4つの戦力の合計、4〜80）。渡すと、学校の値ではなく、これを1人ずつ割り振って能力を決める（自校の2年目から） */
  teamTotal?: number;
  /** 校内の既存部員の氏名（同姓同名回避用 "姓名"） */
  existingNames?: ReadonlySet<string>;
  /** 下の名前の一覧を3つに分けた、どれを使うか。3学年で分け合うと、学年をまたいだ同姓同名が起きない */
  givenThird?: number;
  /** 選手IDの前につける文字。何番目かの番号が続く */
  idPrefix?: string;
}

/** 新入生を作るときに使う学校の値。4つの戦力がなければ、基準戦力を4つに等しく分ける */
export type FreshmenSchool = Pick<SchoolMaster, 'id' | 'prefecture' | 'baseRating' | 'stability'> & { powers?: SchoolPowers; steadiness?: number };

// ---------------------------------------------------------------------------
// 学校の戦力と、入ってくる選手の能力
// ---------------------------------------------------------------------------
/** 学校の戦力の項目 → まとめて決める能力 */
export const POWER_ABILITIES: Record<keyof SchoolPowers, readonly AbilityKey[]> = {
  batting: ['power', 'contact', 'eye'],
  running: ['speed', 'accel'],
  defense: ['fielding', 'arm', 'reaction', 'judgment'],
  pitching: ['arm', 'form', 'control', 'breaking'],
};
const POWER_KEYS = Object.keys(POWER_ABILITIES) as (keyof SchoolPowers)[];

/** 1〜20の戦力を、レギュラーの能力値へ */
export const levelOfPower = (power: number): number => 26 + power * 2.7;

/** レギュラーの能力と比べた、入ったばかりの1年生の平均。上級生になるまでの伸びと、レギュラーに選ばれる選手の分だけ低い */
const FRESHMAN_GAP: Record<keyof SchoolPowers, number> = { batting: -12.4, running: -14, defense: -15.2, pitching: -16.4 };

/** 4月に測る上級生の平均は、冬の間に伸びた分だけ、ほかの時期より高い。その分まで1年生に渡すと、何もしなくても毎年強くなるので引く */
const SPRING_EDGE = 4;

/** 安定度（1〜5）ごとの、その年の新入生全体のずれ。1の学校は年によって大きく変わり、5の学校はほぼ戦力どおり */
export const yearSpread = (steadiness: number): number => 6.2 - 1.05 * clamp(steadiness, 1, 5);
/** 全国敏腕スカウトの分だけ、能力が上がる */
const NATIONAL_BONUS = 5.6;
/** 1人ずつの差も、安定度が高いほど小さい */
const personSpread = (steadiness: number): number => 1.45 - 0.15 * clamp(steadiness, 1, 5);

/** 基準戦力（0〜100）の学校の、新入生の平均の能力 */
export const freshmanMean = (baseRating: number): number => levelOfPower(clamp(baseRating, 0, 100) / 4.8) + FRESHMAN_GAP.batting;
/** 安定度（0〜100）の学校の、新入生のばらつき */
export const freshmanSigma = (stability: number): number => yearSpread(steadinessFromStability(stability));

/** チームの総合を、打力・守備力・投手力・走力に割り振る。どれも1から始めて、残りを1ずつ、ランダムに足す（上限は20） */
export function splitTotal(total: number, rng: Rng): SchoolPowers {
  const p: SchoolPowers = { batting: 1, defense: 1, pitching: 1, running: 1 };
  for (let left = clamp(Math.round(total), 4, 80) - 4; left > 0; left--) p[rng.pick(POWER_KEYS.filter((k) => p[k] < 20))]++;
  return p;
}

/** 10人の守備位置。投手は1〜4人で、必ず1人はいる。捕手は1人、残りを内野と外野に分ける */
function rollPositions(rng: Rng, minPitchers: number): Position[] {
  const pitchers = Math.max(minPitchers, rng.weighted([[1, 10], [2, 35], [3, 40], [4, 15]] as const));
  const infield = Math.ceil((FRESHMEN_PER_SCHOOL - 1 - pitchers) / 2);
  const outfield = FRESHMEN_PER_SCHOOL - 1 - pitchers - infield;
  const third = rng.pick(['LF', 'CF', 'RF'] as const);
  return [
    ...Array<Position>(pitchers).fill('P'), 'C',
    ...rng.shuffle<Position>(['1B', '2B', '3B', 'SS']).slice(0, infield),
    ...[...rng.shuffle<Position>(['LF', 'CF', 'RF']), third].slice(0, outfield),
  ];
}

export const POSITION_BIAS: Record<Position, Partial<Record<AbilityKey, number>>> = {
  // 150km/h を投げる投手が、全国で毎年10〜20人になる高さ
  P: { arm: 2, form: 2, control: 2, breaking: 2, stamina: 2, power: -5, contact: -5, eye: -3 },
  C: { arm: 6, fielding: 6, judgment: 6 },
  '1B': { power: 6, contact: 3 },
  '2B': { fielding: 5, reaction: 5, judgment: 3 },
  '3B': { arm: 5, fielding: 4, power: 3 },
  SS: { fielding: 6, reaction: 6, arm: 5 },
  LF: { power: 3, speed: 3 },
  CF: { speed: 6, accel: 6, arm: 3 },
  RF: { arm: 6, power: 3 },
  DH: {},
};

const ELITE_TRAITS: Partial<Record<Position, readonly string[]>> = {
  P: ['奪三振'],
  C: ['キャッチャー◎'],
  '1B': ['パワーヒッター'],
};

function weightedPersonality(rng: Rng, scout: ScoutTier): Personality {
  const items = (Object.keys(PERSONALITY_TABLE) as Personality[]).map((p) => {
    let w = PERSONALITY_TABLE[p].weight;
    if (scout === 'REGIONAL' && p === 'DILIGENT') w *= 1.5; // 努力家の獲得率UP
    return [p, w] as const;
  });
  return rng.weighted(items);
}

function weightedGrowthType(rng: Rng): GrowthType {
  return rng.weighted(
    (Object.keys(GROWTH_TYPE_TABLE) as GrowthType[]).map((g) => [g, GROWTH_TYPE_TABLE[g].weight] as const),
  );
}

/** バントのうまさ。ミートと足のある選手ほどうまく、長打の選手はふだんやらない。1人ずつの差が大きい */
export function buntTalent(a: Player['abilities'], rng: Rng): number {
  return Math.round(clamp(22 + a.contact * 0.42 + (a.speed - a.power) * 0.2 + rng.normal(0, 10), 5, 90));
}

/** 名前と顔のほかの、試合や戦力に関わる部分 */
export type FreshmanCore = Pick<Player, 'position' | 'personality' | 'growthType' | 'abilities' | 'traits' | 'monster'>;

const rootOf = (school: Pick<SchoolMaster, 'id'>, year: number, worldSeed: string | number): Rng => new Rng(`${worldSeed}/freshmen/${year}/${school.id}`);

/**
 * `year` 年度に入る10人の能力。学校の4つの戦力をもとに、その年のずれ（学年全体・項目ごと）と1人ずつの差を足す。
 * teamTotal を渡したときは、その年のずれは使わず、合計が同じになるように1人ずつ割り振る。
 * 名前と顔を作らないので、全国の学校の戦力をまとめて計算するときにも使える。
 */
export function rollFreshmen(school: FreshmenSchool, year: number, worldSeed: string | number, opts: Pick<FreshmenOptions, 'scout' | 'monster' | 'teamTotal'> = {}): FreshmanCore[] {
  const scout = opts.scout ?? 'NONE';
  const { monster } = opts;
  const rng = rootOf(school, year, worldSeed);
  const steadiness = school.steadiness ?? steadinessFromStability(school.stability);
  const each = school.baseRating / 4.8;
  const powers = school.powers ?? { batting: each, defense: each, pitching: each, running: each };

  const spread = yearSpread(steadiness);
  const yearly = rng.normal(0, spread) + (scout === 'NATIONAL' ? NATIONAL_BONUS : 0);
  const mean = {} as Record<keyof SchoolPowers, number>;
  for (const k of POWER_KEYS) mean[k] = levelOfPower(powers[k]) + FRESHMAN_GAP[k] + yearly + rng.normal(0, spread * 0.7);

  // 怪物の打者は投手にならないので、投手が1人もいなくならないようにする
  const positions = rollPositions(rng, monster?.kind === 'BATTER' ? 2 : 1);
  // チームの総合を割り振るときは、投手力の高い順に投手になる
  const shares = opts.teamTotal === undefined ? null : positions.map(() => splitTotal(opts.teamTotal!, rng)).sort((a, b) => b.pitching - a.pitching);
  // 元プロ名スカウト：天才肌の特級新入生を確実に1名（怪物枠とは別の枠）
  const eliteSlots = Array.from({ length: FRESHMEN_PER_SCHOOL }, (_, i) => i).filter((i) => i !== monster?.slot);
  const eliteSlot = scout === 'ELITE' ? rng.pick(eliteSlots) : -1;
  const person = personSpread(steadiness);

  return positions.map((position, i) => {
    const personality = weightedPersonality(rng, scout);
    const growthType = weightedGrowthType(rng);
    const own = shares?.[i];
    const level = (k: keyof SchoolPowers) => (own ? levelOfPower(own[k]) + FRESHMAN_GAP[k] - SPRING_EDGE + (scout === 'NATIONAL' ? NATIONAL_BONUS : 0) : mean[k]);
    const talent = (own ? 0 : rng.normal(0, 4.5 * person)) + (personality === 'GENIUS' ? 8 : 0) + (i === eliteSlot ? 10 : 0);
    const abilities = createAbilities(0);
    const set = (keys: readonly AbilityKey[], level: number) => {
      for (const k of keys) abilities[k] = Math.round(clamp(level + talent + rng.normal(0, 5.5 * person) + (POSITION_BIAS[position][k] ?? 0), 5, 90));
    };
    set(POWER_ABILITIES.batting, level('batting'));
    set(['speed'], level('running'));
    abilities.accel = Math.round(clamp(abilities.speed + rng.normal(0, 5), 5, 95)); // 隠し値の加速は、走力と近い
    set(POWER_ABILITIES.defense, level('defense'));
    set(['guts'], 38 + steadiness * 4);
    if (position === 'P') {
      set(POWER_ABILITIES.pitching, level('pitching'));
      set(['stamina'], level('pitching') + 4);
    } else {
      // 野手は、いざというときに投げられる程度
      set(['form', 'control'], Math.max(32, own ? level('pitching') : 0));
      set(['breaking'], Math.max(16, own ? level('pitching') : 0));
      set(['stamina'], 42);
    }

    abilities.bunt = buntTalent(abilities, rng.fork(`bunt${i}`));

    const core: FreshmanCore = { position, personality, growthType, abilities, traits: [] };
    if (i === eliteSlot) {
      core.personality = 'GENIUS';
      core.traits = [rng.pick(ELITE_TRAITS[position] ?? ['アベレージヒッター'])];
    }
    if (monster?.slot === i) applyMonster(core, monster.kind, rng.fork('monster'));
    return core;
  });
}

/** 投げる手ごとの、打席の割合。左投げはほとんどが左打ち。右投げにも左打ちが多く、全体では左右がほぼ半分ずつになる */
const BATS_BY_THROWS = {
  R: [['R', 57], ['L', 40], ['S', 3]],
  L: [['R', 5], ['L', 93], ['S', 2]],
} as const;

/**
 * 学校 `school` の `year` 年度の新入生10名を決定論的に生成する。自校も相手校も、必ずこれで作る。
 * 同じ (worldSeed, school, year) からは常に同じ結果になる。
 */
export function generateFreshmen(school: FreshmenSchool, year: number, worldSeed: string | number, opts: FreshmenOptions = {}): Player[] {
  const root = rootOf(school, year, worldSeed);
  const taken = new Set<string>(opts.existingNames ?? []);
  return rollFreshmen(school, year, worldSeed, opts).map((core, i) => {
    const rng = root.fork(`person${i}`);
    const lefty = core.position === 'P' ? 0.3 : ['C', '2B', '3B', 'SS'].includes(core.position) ? 0 : 0.22;
    const throws = rng.chance(lefty) ? 'L' as const : 'R' as const;
    return {
      id: `${opts.idPrefix ?? `${school.id}-${year}-`}${i + 1}`,
      name: generateUniqueName(school.prefecture, taken, rng, opts.givenThird),
      faceSeed: generateFaceSeed(rng),
      grade: 1,
      throws,
      bats: rng.weighted(BATS_BY_THROWS[throws]),
      condition: 0,
      fatigue: 0,
      injury: null,
      ...core,
    };
  });
}
