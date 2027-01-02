import { formEffect, type FormHolder } from './pitchingForm';
import { ABILITY_KEYS, type Abilities } from './types';
import { clamp } from './rng';
import { speedBonus } from './traits';

export function createAbilities(value = 0): Abilities {
  const a = {} as Abilities;
  for (const k of ABILITY_KEYS) a[k] = value;
  return a;
}

/** 球の速さのもとになる能力（0〜100）。肩の強さとフォームから決まる */
export const velocityAbility = (arm: number, form: number): number => 0.55 * arm + 0.45 * form;

/**
 * 肩とフォームの能力だけから決まる球速（km/h）。投げ方（オーバー・サイドなど）の差は topSpeed で足す。
 * 肩の強さ（55%）× 投球フォーム（45%）の二次曲線モデル:
 * - 両方0 ➔ 100 km/h
 * - 両方50 ➔ 125 km/h（高校生標準）
 * - 両方100 ➔ 165 km/h（歴代最高峰）
 * 特性『怪物投手』は +5km/h。
 */
export function pitchVelocity(arm: number, form: number, traits: readonly string[] = []): number {
  const x = clamp(velocityAbility(arm, form) / 100, 0, 1.2);
  const base = 100 + 35 * x + 30 * (x * x);
  return clamp(base + speedBonus(traits), 90, 175);
}

type SpeedHolder = FormHolder & { abilities: Pick<Abilities, 'arm' | 'form'>; traits: readonly string[] };
/** その選手の最高球速（km/h）。投球フォームの型の差も入れる。画面にも試合にも、この値を使う */
export const topSpeed = (p: SpeedHolder): number => pitchVelocity(p.abilities.arm, p.abilities.form, p.traits) + formEffect(p).kmh;

/** 球の速さの、打ちにくさのもと。特性で速くなった分（1km/h が能力1.07ほど）と、投球フォームの型で遅くなった分も入れる */
export function velocityScore(p: SpeedHolder): number {
  const ability = clamp(velocityAbility(p.abilities.arm, p.abilities.form), 0, 100);
  const { kmh } = formEffect(p);
  return (kmh ? slowerAbility(ability, kmh) : ability) + speedBonus(p.traits) * 1.07;
}
/** 球速が kmh だけ違うときに、同じ速さになる能力。pitchVelocity の 35x + 30x² を逆にたどる */
function slowerAbility(ability: number, kmh: number): number {
  const x = ability / 100;
  const over = 35 * x + 30 * x * x + kmh;
  // 100km/h を下回る分は、直線でのばす
  return over < 0 ? (over / 35) * 100 : ((Math.sqrt(35 * 35 + 120 * over) - 35) / 60) * 100;
}

type RankFloor<R extends string> = readonly (readonly [R, number])[];
/** 画面には四捨五入した数字を出すので、評価もその数字で決める */
const rankIn = <R extends string>(floors: RankFloor<R>, value: number): R => (floors.find(([, min]) => Math.round(value) >= min) ?? floors[floors.length - 1])[0];

/** 能力1つごとの評価。S は世界レベル */
export type AbilityRank = 'S' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
const ABILITY_FLOOR: RankFloor<AbilityRank> = [['S', 90], ['A', 80], ['B', 65], ['C', 50], ['D', 40], ['E', 30], ['F', 20], ['G', 0]];
export const abilityRank = (value: number): AbilityRank => rankIn(ABILITY_FLOOR, value);

/**
 * 選手の総合力の評価。SSS＝世界トップ、SS＝世界レベル、S＝日本トップレベル、A＝全国レベル、B＝強豪レベル、
 * C・D＝通常レベル、E＝ちょっと劣る、F＝劣る、G＝素人レベル。
 * 総合力は全国の部員の平均が約44なので、C と D がその両側に来るように、C から下は5ずつ低く区切る
 */
export type OverallRank = 'SSS' | 'SS' | AbilityRank;
const OVERALL_FLOOR: RankFloor<OverallRank> = [['SSS', 95], ['SS', 90], ['S', 80], ['A', 70], ['B', 60], ['C', 45], ['D', 35], ['E', 25], ['F', 15], ['G', 0]];
export const overallRank = (value: number): OverallRank => rankIn(OVERALL_FLOOR, value);

export interface RunnerSprintProfile {
  /** 最高巡航速度 (m/s) */
  vMax: number;
  /** 加速時定数 τ (s) - 小さいほど初速の立ち上がりが速い */
  tau: number;
  /** 打撃後の走り出し反応遅延 (s) */
  tReact: number;
  /** ホーム→一塁の実効走破距離 (m) */
  effectiveFirstBaseDist: number;
}

/**
 * 走者の能力値（走力 speed・加速 accel・反応 reaction）と打席左右から
 * バイオメカニクス準拠のスプリント加速プロファイルを算出する。
 *
 * オール50（標準的な高校生選手）における一塁到達タイムの目安（打者は BATTER_START_SEC の分だけ遅れて出る）：
 * - 右打者：約 4.46 秒
 * - 左打者：約 4.24 秒（右より約 0.22 秒速い）
 */
export function buildRunnerSprintProfile(
  speed: number,
  accel: number,
  reaction: number,
  bats: 'R' | 'L' = 'R',
): RunnerSprintProfile {
  const s = clamp(speed, 0, 100) / 100;
  const a = clamp(accel, 0, 100) / 100;
  const r = clamp(reaction, 0, 100) / 100;
  const isLefty = bats === 'L';

  const vMax = 6.95 + 2.35 * s;
  const tau = 0.80 - 0.30 * a;
  const tReact = 0.37 - 0.14 * r + (isLefty ? -0.05 : 0.02);
  const effectiveFirstBaseDist = isLefty ? 26.35 : 27.55;

  return { vMax, tau, tReact, effectiveFirstBaseDist };
}

/** 打者走者が走り出すまでの、塁上の走者にはない遅れ (s)。振り終えて体を一塁へ向ける分 */
export const BATTER_START_SEC = 0.1;

/** 打った打者の走り。塁上の走者と違い、振り終えてから走り出す */
export function buildBatterSprintProfile(speed: number, accel: number, reaction: number, bats: 'R' | 'L' = 'R'): RunnerSprintProfile {
  const p = buildRunnerSprintProfile(speed, accel, reaction, bats);
  return { ...p, tReact: p.tReact + BATTER_START_SEC };
}

/**
 * 時刻 t (s) における走者の到達距離 (m) と現在速度 (m/s) を返す。
 */
export function evaluateSprintKinematics(
  tSec: number,
  profile: RunnerSprintProfile,
): { distance: number; velocity: number } {
  const u = Math.max(0, tSec - profile.tReact);
  if (u <= 0) {
    return { distance: 0, velocity: 0 };
  }
  const expTerm = Math.exp(-u / profile.tau);
  const distance = profile.vMax * (u - profile.tau * (1 - expTerm));
  const velocity = profile.vMax * (1 - expTerm);
  return { distance, velocity };
}

/**
 * 指定距離 distMeters (m) に到達する所要時間 (s) を二分法で精密算出する。
 */
export function solveSprintTimeForDistance(
  distMeters: number,
  profile: RunnerSprintProfile,
): number {
  if (distMeters <= 0) return profile.tReact;
  let lo = profile.tReact;
  let hi = profile.tReact + distMeters / Math.max(1.0, profile.vMax) + profile.tau * 3 + 2.0;
  for (let i = 0; i < 36; i++) {
    const mid = (lo + hi) * 0.5;
    const { distance } = evaluateSprintKinematics(mid, profile);
    if (distance < distMeters) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

/**
 * 打撃インパクトから一塁到達までのリアル所要時間（秒）を返す。
 */
export function calcFirstBaseArrivalSec(
  speed: number,
  accel: number,
  reaction: number,
  bats: 'R' | 'L' = 'R',
): number {
  const prof = buildBatterSprintProfile(speed, accel, reaction, bats);
  return solveSprintTimeForDistance(prof.effectiveFirstBaseDist, prof);
}

/**
 * 50m走タイム目安（秒）を返す。
 */
export function estimate50mTimeSec(speed: number, accel: number): number {
  const s = clamp(speed, 0, 100) / 100;
  const a = clamp(accel, 0, 100) / 100;
  const vMax = 6.95 + 2.35 * s;
  const tau = 0.80 - 0.30 * a;
  const react = 0.12;
  let lo = react;
  let hi = react + 50 / vMax + tau * 2 + 1.0;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) * 0.5;
    const u = mid - react;
    const d = vMax * (u - tau * (1 - Math.exp(-u / tau)));
    if (d < 50) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

export interface FielderRunAttributes {
  speed: number;
  accel: number;
  reaction: number;
}

/**
 * 守備野手の打球反応（reaction）・加速（accel）・走力（speed）に基づく移動物理プロファイル。
 * - isPrimaryFielder: 打球直接処理野手は打球音・軌道への初動が速く、オフ・ザ・ボール野手は打球確認分わずかに遅れる。
 * - speedMultiplier: 役割ごとの全力度係数（捕球 1.0、カットマン 0.98、カバー 0.95、バックアップ 0.88 等）。
 */
export function buildFielderMoveProfile(
  attrs: FielderRunAttributes,
  speedMultiplier = 1.0,
  isPrimaryFielder = false,
): RunnerSprintProfile {
  const s = clamp(attrs.speed, 0, 100) / 100;
  const a = clamp(attrs.accel, 0, 100) / 100;
  const r = clamp(attrs.reaction, 0, 100) / 100;

  const mult = clamp(speedMultiplier, 0.5, 1.15);
  const vMax = (6.85 + 2.35 * s) * mult;
  const tau = 0.80 - 0.30 * a;
  const tReact = Math.max(0.08, (isPrimaryFielder ? 0.36 : 0.43) - 0.21 * r);

  return {
    vMax,
    tau,
    tReact,
    effectiveFirstBaseDist: 27.431,
  };
}

/**
 * 時刻 tSec (s) における守備野手の移動距離 (m)・現在速度 (m/s)・到着/反応中フラグを評価する。
 * - minRequiredArriveSec が指定された捕球野手で、自然到達時刻がそれを超える場合のみ捕球同期のため時間圧縮し、
 *   俊足・高反応で早く到達できる場合は本来の能力通り先に落下点・捕球点へ回り込んで構える。
 */
export function evaluateFielderMovement(
  tSec: number,
  totalDistMeters: number,
  profile: RunnerSprintProfile,
  minRequiredArriveSec?: number,
): { dist: number; velocity: number; arrived: boolean; reacting: boolean } {
  if (totalDistMeters <= 0.06) {
    return { dist: totalDistMeters, velocity: 0, arrived: true, reacting: false };
  }

  let effectiveT = Math.max(0, tSec);
  let timeScale = 1.0;

  if (typeof minRequiredArriveSec === 'number' && minRequiredArriveSec > 0.08) {
    const naturalArriveSec = solveSprintTimeForDistance(totalDistMeters, profile);
    if (naturalArriveSec > minRequiredArriveSec) {
      // グラブリーチ分のわずかな到達差のみ同期し、外野手が超人的な倍速で滑るワープ現象を防止する
      timeScale = Math.min(1.12, naturalArriveSec / minRequiredArriveSec);
      effectiveT *= timeScale;
    }
  }

  if (effectiveT <= profile.tReact) {
    return { dist: 0, velocity: 0, arrived: false, reacting: true };
  }

  const kin = evaluateSprintKinematics(effectiveT, profile);
  if (kin.distance >= totalDistMeters) {
    return { dist: totalDistMeters, velocity: 0, arrived: true, reacting: false };
  }

  // 目標手前での自然な減速（ブレーキング）
  const rem = totalDistMeters - kin.distance;
  const brakeZone = Math.min(1.4, totalDistMeters * 0.28);
  const brakeFactor =
    brakeZone > 0.05 && rem < brakeZone ? 0.30 + 0.70 * (rem / brakeZone) : 1.0;

  return {
    dist: kin.distance,
    velocity: kin.velocity * timeScale * brakeFactor,
    arrived: false,
    reacting: false,
  };
}
