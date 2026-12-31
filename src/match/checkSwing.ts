/**
 * ハーフスイング。振り出したバットを、ボール球と気づいてから止める計算。
 * 振ったかどうかは、バットが止まった所の角度だけで決める。3D画面も、同じ値でバットを動かす。
 *
 * スイングの進みは、打撃フォームの位相（0〜1）で表す。球が本塁に着く時刻を 0 とした秒で考える。
 */
import { flightTime } from '../core/pitch';
import { clamp, type Rng } from '../core/rng';

/** ふつうのスイングの、腰の割れから球に当たるまでの位相 */
const SWING_FROM = 0.63;
const SWING_TO = 0.8368;
/** 投球が飛ぶ間のうち、腰の割れまでに使う割合と、バットの加速の強さ */
const LOAD = 0.3;
const ACCEL = 1.55;
/** 投手板から本塁までの、球が飛ぶ距離 (m) */
const FLIGHT_M = 17;

/** ふつうに振ったときの位相。progress は、投げてから本塁に着くまでの進み具合（1を超えてもよい） */
export function swingPhaseAt(progress: number): number {
  if (progress < LOAD) {
    const t = progress / LOAD;
    return 0.54 + t * (2 - t) * (SWING_FROM - 0.54);
  }
  return SWING_FROM + ((progress - LOAD) / (1 - LOAD)) ** ACCEL * (SWING_TO - SWING_FROM);
}

/** 上から見たバットの向き（度）。0 が本塁の前の辺と平行、正ならバットの先が手元より投手側へ出ている。どの打撃フォームでも同じ */
const BAT_ANGLE: readonly (readonly [phase: number, deg: number])[] = [
  [0.758, -111], [0.779, -88], [0.8, -65], [0.811, -53], [0.821, -40], [0.832, -26], [0.842, -9], [0.853, 11], [0.863, 33], [0.874, 53], [0.884, 71],
];
export function batAngleAt(phase: number): number {
  const i = clamp(BAT_ANGLE.findIndex(([p]) => p > phase), 1, BAT_ANGLE.length - 1) || 1;
  const [[p0, a0], [p1, a1]] = phase >= BAT_ANGLE[BAT_ANGLE.length - 1][0] ? BAT_ANGLE.slice(-2) : BAT_ANGLE.slice(i - 1, i + 1);
  return a0 + ((phase - p0) / (p1 - p0)) * (a1 - a0);
}

/** この角度を超えたら、振ったことになる */
export const SWUNG_DEG = 0;
/** 球審が自分で「振った」と言い切れる角度。後ろから見ているので、これより手前は見分けられず、ボールとする */
const PLAIN_DEG = 28;
/** 捕手が塁審に確かめたくなる角度。これより手前で止まれば、止めたことがだれにも分かる */
const ASK_DEG = -45;
/** バットがほとんど出ていない（ふつうの見送り）／振り切っている（ふつうの空振り） */
const TAKE_DEG = -85;
const FULL_DEG = 60;

export interface CheckSwing {
  /** バットが止まった所と、止め始めてからそこまでに進んだ量（どちらも位相） */
  stop: number;
  brake: number;
  /** 止まったときの、バットの向き（度） */
  angleDeg: number;
  /** 振ったことになるか */
  swung: boolean;
  /** 球審がボールとして、捕手が塁審に確かめるか */
  appeal: boolean;
  /** 確かめる塁審。右打席なら一塁、左打席なら三塁 */
  base: 1 | 3;
}

export interface CheckSwingInput {
  speedKmh: number;
  /** ゾーンに近いほど大きい（0〜1） */
  proximity: number;
  eye: number;
  power: number;
  side: 'R' | 'L';
  /** ボールと見切って止めにかかったか（EARLY）、当てにいく途中で気づいたか（LATE） */
  notice: 'EARLY' | 'LATE';
  rng: Rng;
}

/** 気づいて止め始める時刻の目安（秒）と、ばらつき */
const NOTICE_SEC = { EARLY: -0.054, LATE: 0.004 } as const;
const NOTICE_SPREAD = 0.018;

/** 止まった位置から、判定と、塁審に確かめるかを決める */
export function judgeCheckSwing(stop: number, brake: number, side: 'R' | 'L'): CheckSwing {
  const angleDeg = batAngleAt(stop);
  return { stop, brake, angleDeg, swung: angleDeg > SWUNG_DEG, appeal: angleDeg > ASK_DEG && angleDeg < PLAIN_DEG, base: side === 'L' ? 3 : 1 };
}

/** 振り出したバットを止める。ふつうの見送り・空振りと変わらないときは null */
export function stopSwing({ speedKmh, proximity, eye, power, side, notice, rng }: CheckSwingInput): CheckSwing | null {
  const flight = flightTime(FLIGHT_M, speedKmh);
  // 選球眼が悪いほど、また際どい球ほど、気づくのが遅れる
  const at = NOTICE_SEC[notice] + (50 - eye) * 0.0003 + (proximity - 0.5) * 0.008 + rng.normal(0, NOTICE_SPREAD);
  const progress = 1 + at / flight;
  if (progress <= LOAD) return null;
  // 止め始めたときのバットの勢いを、腕の力で受け止める。力があるほど、短く止まる
  const speed = (ACCEL * (SWING_TO - SWING_FROM) * ((progress - LOAD) / (1 - LOAD)) ** (ACCEL - 1)) / ((1 - LOAD) * flight);
  const brake = speed ** 2 / (2 * (18 + (power - 50) * 0.12));
  const out = judgeCheckSwing(swingPhaseAt(progress) + brake, brake, side);
  return out.angleDeg < TAKE_DEG || out.angleDeg > FULL_DEG ? null : out;
}

/** 塁審に確かめる知らせの見出し */
export const APPEAL_TITLE = 'ハーフスイング';
/** 塁審に確かめている間の文字。結果につながることは書かない */
export const appealText = (base: 1 | 3): string => `${base === 1 ? '一塁' : '三塁'}塁審に確かめています…`;
/** 塁審の判定に添える文字 */
export const appealCallText = ({ base, swung }: { base: 1 | 3; swung: boolean }): string => `${base === 1 ? '一塁' : '三塁'}塁審：${swung ? '振った' : '振っていない'}`;

/** 本塁を通る時刻からの秒 sec での、バットの位相。一定の強さで止め、止まった後は、しなったバットが少し戻って揺れる */
export function checkSwingPhaseAt(sec: number, { stop, brake }: Pick<CheckSwing, 'stop' | 'brake'>, flightSec: number): { phase: number; sinceBrake: number } {
  const from = ((stop - brake - SWING_FROM) / (SWING_TO - SWING_FROM)) ** (1 / ACCEL);
  const speed = (ACCEL * (SWING_TO - SWING_FROM) * from ** (ACCEL - 1)) / ((1 - LOAD) * flightSec);
  const t = sec + (1 - (LOAD + (1 - LOAD) * from)) * flightSec;
  if (t <= 0) return { phase: swingPhaseAt(1 + sec / flightSec), sinceBrake: t };
  const brakeSec = (2 * brake) / speed;
  const after = Math.max(0, t - brakeSec);
  return { phase: t < brakeSec ? stop - brake * (1 - t / brakeSec) ** 2 : stop - 0.011 * (1 - Math.exp(-after * 16) * Math.cos(after * 30)), sinceBrake: t };
}
