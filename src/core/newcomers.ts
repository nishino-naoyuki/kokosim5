import { createAbilities } from './abilities';
import { GROWTH_TYPE_TABLE, PERSONALITY_TABLE } from './constants';
import { generateFaceSeed } from './face';
import { overall } from './lineup';
import { OTHER_LEAD_MAX } from './potential';
import { FRESHMEN_PER_SCHOOL, applyMonster, type MonsterAssignment } from './monster';
import { generateUniqueName } from './names';
import { powerTotal, type SchoolPowers, steadinessFromStability } from './schoolPower';
import { type AbilityKey, type GrowthType, type Personality, type Player, type Position, type SchoolMaster } from './types';
import { clamp, Rng } from './rng';
import { rollTraits } from './traits';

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
  /** 1.3 までの特性だけを付ける（traits.ts の rollTraits） */
  oldTraits?: boolean;
}

/** 新入生を作るときに使う学校の値。4つの戦力がなければ、基準戦力を4つに等しく分ける */
export type FreshmenSchool = Pick<SchoolMaster, 'id' | 'prefecture' | 'baseRating' | 'stability'> & { isPublic?: boolean; basis?: 'RECORD' | 'ESTIMATE' | 'CUSTOM'; powers?: SchoolPowers; steadiness?: number };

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

/**
 * 安定度（1〜5）ごとの、その年の新入生の当たり外れ。学校の総合（4〜80）に足す幅で、どの値も同じ確率で出る。
 * 学校のもとの戦力は年がたっても動かさない（名門が衰えていかない）ので、強さの入れ替わりはこの幅で起きる
 */
type LuckRange = Record<1 | 2 | 3 | 4 | 5, readonly [worst: number, best: number]>;
export const YEAR_LUCK: LuckRange = { 5: [-2, 2], 4: [-4, 4], 3: [-6, 6], 2: [-9, 9], 1: [-12, 12] };
/** 2027-01-02 に数時間だけ使った幅。外れのほうが大きく、全国が弱くなった。そのころに始めたセーブの、もう入学した選手にだけ使う */
const FIRST_YEAR_LUCK: LuckRange = { 5: [-2, 1], 4: [-4, 2], 3: [-5, 3], 2: [-8, 4], 1: [-10, 5] };
/** その年の当たり外れ。worst から best までの整数 */
export function yearLuck(steadiness: number, rng: Rng, range: LuckRange = YEAR_LUCK): number {
  return rng.int(...range[clamp(Math.round(steadiness), 1, 5) as 1 | 2 | 3 | 4 | 5]);
}
/** 当たり外れとは別に、その年の打力・守備力・投手力・走力のかたより（能力値の標準偏差）。総合は変えない */
const yearTilt = (steadiness: number): number => (6.2 - 1.05 * clamp(steadiness, 1, 5)) * 0.7;
/** 総合の1点を4つの戦力に等しく分けたときの、能力値の大きさ */
const ABILITY_PER_TOTAL = 2.7 / 4;
/** 全国敏腕スカウトの分だけ、能力が上がる */
const NATIONAL_BONUS = 5.6;
/** 1人ずつの差も、安定度が高いほど小さい */
const personSpread = (steadiness: number): number => 1.45 - 0.15 * clamp(steadiness, 1, 5);

/** 基準戦力（0〜100）の学校の、新入生の平均の能力 */
export const freshmanMean = (baseRating: number): number => levelOfPower(clamp(baseRating, 0, 100) / 4.8) + FRESHMAN_GAP.batting;

// ---------------------------------------------------------------------------
// 有力な中学生の進路
// ---------------------------------------------------------------------------
/**
 * 中学で目立った選手は、推薦や特待の誘いで強豪へ進む。だから、強豪でない学校には、入学の時点で全国級の選手はまず来ない。
 * 誘う力（学校のもとの総合。私立は推薦の枠が広い分だけ足す）が ELITE_PULL 以上の学校からは、だれも引き抜かれない。
 * 実際の散らばり（U-18代表の20人は全員が私立の強豪、高校生のドラフト支配下指名の公立は約7%）は
 * doc/school_master_and_tournament_specification.md の 3.2.2 に書いた。
 */
const PRIVATE_PULL = 5;
const ELITE_PULL = 62;
/** 誘われる目安（入学した時の総合）。誘う力 PULL_FLOOR 以下の学校では LOCAL_BAR、そこから ELITE_PULL まで上がる */
const PULL_FLOOR = 46;
const LOCAL_BAR = 55;
const BAR_SLOPE = 0.7;
/** 誘いを断って地元の学校に残る割合 */
const STAY_HOME = 0.01;
/** 推薦の枠1つにつき、来たがる選手の中から選ぶ人数 */
const RECRUIT_CHOICES = 4;

const pullOf = (powers: SchoolPowers, isPublic = false): number => powerTotal(powers) + (isPublic ? 0 : PRIVATE_PULL);
/** 推薦で採る人数。守備位置の並びのまま選ぶ */
const recruitCount = (pull: number): number => clamp(Math.round((pull - 52) / 6), 0, 4);

/**
 * 新入生の質を決めるときに数える、チームの総合の上限。これより強い学校も、この強さの学校として新入生を決める。
 * 強いチームほど良い1年生が入るので、上限がないと満点（80）に張り付く。自校も相手校も同じ
 */
export const INTAKE_CAP = 76;
/** 上限を超える学校の戦力を、得意・不得意の形を変えずに、合計が上限になるまで下げる */
export function intakePowers(p: SchoolPowers): SchoolPowers {
  const rate = Math.min(1, INTAKE_CAP / powerTotal(p));
  return rate === 1 ? p : { batting: p.batting * rate, defense: p.defense * rate, pitching: p.pitching * rate, running: p.running * rate };
}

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

/**
 * 捕手のリード（配球のうまさ）。判断力と度胸のある捕手ほど高いが、1人ずつの差が大きい。
 * 捕手をしていない選手は、球種のサインを出したことがないので低い
 */
export function leadTalent(a: Player['abilities'], position: Position, rng: Rng, otherMax = OTHER_LEAD_MAX): number {
  const read = a.judgment * 0.5 + a.guts * 0.15;
  return Math.round(position === 'C' ? clamp(read + 11 + rng.normal(0, 9), 5, 90) : clamp(read * 0.4 + rng.normal(0, 4), 5, otherMax));
}

// ---------------------------------------------------------------------------
// 作りかたを変えたとき
// ---------------------------------------------------------------------------
/**
 * 相手校の選手も、よその大会の試合も保存せず、ゲームの種からいつでも作り直している。だから作りかたを変えると、
 * 前の版から続けているゲームで、もう終わった県大会の優勝校まで変わり、甲子園に準優勝校が出ているように見える（2027-01-02）。
 * そこで、もう在籍している選手は前の作りかたのまま変えず、新しい作りかたは、この年度に入る選手から使う。
 * 始めから今の作りかたのゲームは、ここに入れない（GameState.intakeSince）。
 * luckSince は、当たり外れの幅を今の YEAR_LUCK にする年度（GameState.luckSince）。それより前は FIRST_YEAR_LUCK
 */
interface IntakeYears { since: number; luckSince: number }
const intakeYears = new Map<string, IntakeYears>();
const ALWAYS: IntakeYears = { since: 0, luckSince: 0 };
const intakeListeners: (() => void)[] = [];
/** 同じゲームの種で、作りかたを変える年が変わったときに呼ぶ。計算の控えを捨てるのに使う */
export const onIntakeChange = (fn: () => void): void => { intakeListeners.push(fn); };
export function useIntakeSince(worldSeed: string | number, since = 0, luckSince = 0): void {
  const was = intakeYears.get(String(worldSeed)) ?? ALWAYS;
  if (was.since === since && was.luckSince === luckSince) return;
  intakeListeners.forEach((fn) => fn());
  if (since || luckSince) intakeYears.set(String(worldSeed), { since, luckSince });
  else intakeYears.delete(String(worldSeed));
}
/** 2027-01-02 より前の作りかたで入った年度か */
const isOldIntake = (worldSeed: string | number, year: number): boolean => year < (intakeYears.get(String(worldSeed)) ?? ALWAYS).since;
const luckRange = (worldSeed: string | number, year: number): LuckRange => (year < (intakeYears.get(String(worldSeed)) ?? ALWAYS).luckSince ? FIRST_YEAR_LUCK : YEAR_LUCK);
/** 前の作りかたの、その年の新入生全体のずれ（能力値の標準偏差）と、捕手でない選手のリードの上限 */
const oldYearSpread = (steadiness: number): number => 6.2 - 1.05 * clamp(steadiness, 1, 5);
const OLD_OTHER_LEAD_MAX = 40;

/** 名前と顔のほかの、試合や戦力に関わる部分 */
export type FreshmanCore = Pick<Player, 'position' | 'personality' | 'growthType' | 'abilities' | 'traits' | 'monster'>;

const rootOf = (school: Pick<SchoolMaster, 'id'>, year: number, worldSeed: string | number): Rng => new Rng(`${worldSeed}/freshmen/${year}/${school.id}`);

/**
 * `year` 年度に入る10人の能力。学校の4つの戦力をもとに、その年のずれ（学年全体・項目ごと）と1人ずつの差を足す。
 * teamTotal を渡したときは、その年のずれは使わず、合計が同じになるように1人ずつ割り振る。
 * 名前と顔を作らないので、全国の学校の戦力をまとめて計算するときにも使える。
 */
export function rollFreshmen(school: FreshmenSchool, year: number, worldSeed: string | number, opts: Pick<FreshmenOptions, 'scout' | 'monster' | 'teamTotal' | 'oldTraits'> = {}): FreshmanCore[] {
  const scout = opts.scout ?? 'NONE';
  const { monster } = opts;
  const rng = rootOf(school, year, worldSeed);
  const steadiness = school.steadiness ?? steadinessFromStability(school.stability);
  const each = school.baseRating / 4.8;
  const old = isOldIntake(worldSeed, year);
  const base = school.powers ?? { batting: each, defense: each, pitching: each, running: each };
  const powers = old ? base : intakePowers(base);

  // 当たり外れは別の乱数で引く。ここで1回引いておくのは、あとに続く1人ずつの抽選（守備位置・性格など）を前の版と変えないため
  const oldLuck = rng.normal(0, oldYearSpread(steadiness));
  const yearly = (old ? oldLuck : yearLuck(steadiness, rng.fork('year'), luckRange(worldSeed, year)) * ABILITY_PER_TOTAL) + (scout === 'NATIONAL' ? NATIONAL_BONUS : 0);
  const tilt = POWER_KEYS.map(() => rng.normal(0, yearTilt(steadiness)));
  const even = old ? 0 : tilt.reduce((a, b) => a + b, 0) / tilt.length;
  const mean = {} as Record<keyof SchoolPowers, number>;
  POWER_KEYS.forEach((k, i) => { mean[k] = levelOfPower(powers[k]) + FRESHMAN_GAP[k] + yearly + tilt[i] - even; });

  // 怪物の打者は投手にならないので、投手が1人もいなくならないようにする
  const positions = rollPositions(rng, monster?.kind === 'BATTER' ? 2 : 1);
  // チームの総合を割り振るときは、投手力の高い順に投手になる
  const shares = opts.teamTotal === undefined ? null : positions.map(() => splitTotal(Math.min(INTAKE_CAP, opts.teamTotal!), rng)).sort((a, b) => b.pitching - a.pitching);
  // 元プロ名スカウト：天才肌の特級新入生を確実に1名（怪物枠とは別の枠）
  const eliteSlots = Array.from({ length: FRESHMEN_PER_SCHOOL }, (_, i) => i).filter((i) => i !== monster?.slot);
  const eliteSlot = scout === 'ELITE' ? rng.pick(eliteSlots) : -1;
  const person = personSpread(steadiness);

  // 進路の抽選は別の乱数で引くので、誘われない選手の能力には影響しない
  const scouting = rng.fork('scouting');
  const pull = pullOf(powers, school.isPublic);
  // 自分で作った高校は、割り振った戦力のとおりに始めるので、進路の抽選をしない
  const open = Boolean(shares) || school.basis === 'CUSTOM';
  const bar = open || pull >= ELITE_PULL ? Infinity : LOCAL_BAR + Math.max(0, pull - PULL_FLOOR) * BAR_SLOPE;
  // 推薦の枠は、よい選手を選べる分だけ高い。学校の平均の戦力は変えないので、その分は同じ組（投手・野手）のほかの選手が低くなる
  const extra = positions.map(() => 0);
  const slots = open ? 0 : recruitCount(pull);
  for (const i of scouting.shuffle(positions.map((_, k) => k)).slice(0, slots)) {
    extra[i] = Math.max(...Array.from({ length: RECRUIT_CHOICES }, () => scouting.normal(0, 4.5 * person)));
  }
  for (const group of [true, false]) {
    const men = positions.flatMap((p, i) => ((p === 'P') === group ? [i] : []));
    const mean = men.reduce((sum, i) => sum + extra[i], 0) / men.length;
    if (men.length > 1) for (const i of men) extra[i] -= mean;
  }

  return positions.map((position, i) => {
    const personality = weightedPersonality(rng, scout);
    const growthType = weightedGrowthType(rng);
    const own = shares?.[i];
    const level = (k: keyof SchoolPowers) => (own ? levelOfPower(own[k]) + FRESHMAN_GAP[k] - SPRING_EDGE + (scout === 'NATIONAL' ? NATIONAL_BONUS : 0) : mean[k]);
    const talent = (own ? 0 : rng.normal(0, 4.5 * person)) + (personality === 'GENIUS' ? 8 : 0) + (i === eliteSlot ? 10 : 0) + extra[i];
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

    // 強豪に誘われる力のある選手は、そちらへ進む。空いた枠には、誘われないくらいの選手が入る
    if (i !== eliteSlot) {
      const over = overall({ position, abilities } as Player) - bar;
      if (over > 0 && !scouting.chance(STAY_HOME)) {
        const less = over + Math.abs(scouting.normal(0, 2));
        for (const k of Object.keys(abilities) as AbilityKey[]) if (k !== 'guts') abilities[k] = Math.max(5, Math.round(abilities[k] - less));
      }
    }

    abilities.bunt = buntTalent(abilities, rng.fork(`bunt${i}`));
    abilities.lead = leadTalent(abilities, position, rng.fork(`lead${i}`), old ? OLD_OTHER_LEAD_MAX : undefined);

    const core: FreshmanCore = { position, personality, growthType, abilities, traits: [] };
    if (i === eliteSlot) {
      core.personality = 'GENIUS';
      // 前の版の特級の新入生は、ここで特性を1つ引いていた。続く選手の能力を変えないよう、引く回数だけをそろえる
      rng.next();
    }
    if (monster?.slot === i) applyMonster(core, monster.kind, rng.fork('monster'));
    // 特性は、能力とは別の乱数で決める。だから、能力の高い選手にも低い選手にも同じように付く
    core.traits = [...core.traits, ...rollTraits(core.position, rng.fork(`trait${i}`), opts.oldTraits)];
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
