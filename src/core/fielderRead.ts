/**
 * 野手が打球をどう読み、どう手を出すか。
 *
 * 外野手は、打球の落ちるところを読み違えることがある。頭上の打球では一歩目が前へ出てしまい、
 * そのぶん追いかけるのが遅れる。読みのよさは判断力、次に反応で決まる。
 * 内野手の飛びつきや、強い打球の処理は、守備と反応で成功率が変わる。
 * ここで決めた遅れや一歩目は、3D再生でもそのまま使う（判定と見た目をずらさない）。
 */
import type { Rng } from './rng';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** 外野手の、1つの打球への追い方 */
export interface ChaseRead {
  /** 走り出すまでの迷い（ふつうの反応時間に足す）(s) */
  delaySec: number;
  /** 間違えて踏み出した距離 (m)。正なら本塁側（前）、負なら後ろ */
  falseM: number;
  /** まっすぐ走る距離に対する、回り道の割合 */
  route: number;
}

export interface ReadInput {
  judgment: number;
  reaction: number;
  /** 打球の落ちるところが、野手の定位置よりどれだけ深いか (m)。負なら前 */
  deeperM: number;
  launchAngleDeg: number;
  rng?: Rng;
}

/** 定位置より何m深く落ちる打球から、背走になるか */
const BACK_M = 3;

/** 読み違える確率。頭上の打球、とくに低いライナーほど間違えやすい */
export function misreadProb({ judgment, reaction, deeperM, launchAngleDeg }: Omit<ReadInput, 'rng'>): number {
  if (launchAngleDeg < 7.5) return 0;
  const j = readSkill(judgment, reaction);
  if (deeperM <= BACK_M) return clamp(0.24 - 0.24 * j, 0.01, 0.24);
  return clamp(0.4 - 0.36 * j + (launchAngleDeg < 20 ? 0.06 : 0), 0.03, 0.5);
}

function readSkill(judgment: number, reaction: number): number {
  // どんなに苦手な選手でも、ふだんの練習でひととおりは追える
  return 0.22 + (0.78 * clamp(0.75 * judgment + 0.25 * reaction, 0, 100)) / 100;
}

export function readBattedBall(input: ReadInput): ChaseRead {
  const { deeperM, launchAngleDeg, rng } = input;
  // 乱数がないときは、読み違えずに、ふつうに追う
  const slip = rng ? rng.next() : 1;
  const u = rng ? rng.next() : 0.5;
  if (launchAngleDeg < 7.5) return { delaySec: 0.04, falseM: 0, route: 1.01 };
  const j = readSkill(input.judgment, input.reaction);
  const back = deeperM > BACK_M;
  const misread = slip < misreadProb(input);
  if (back) {
    const turn = deeperM > 6 ? 0.08 : 0;
    const route = 1.03 + 0.1 * (1 - j);
    if (!misread) return { delaySec: 0.3 - 0.22 * j + 0.14 * u * (1 - j) + turn, falseM: 0, route };
    const falseM = 0.8 + 1.4 * u + 0.8 * (1 - j);
    return { delaySec: 0.22 + 0.16 * falseM + turn, falseM, route };
  }
  const route = 1.01 + 0.07 * (1 - j);
  if (!misread) return { delaySec: 0.14 - 0.1 * j + 0.12 * u * (1 - j), falseM: 0, route };
  // 前に落ちる打球で、一瞬下がってしまう
  const falseM = -(0.6 + 0.9 * u);
  return { delaySec: 0.3 + 0.2 * u, falseM, route };
}

/** 追い始めてから distM 先へ着くまでの、読みのぶんの遅れと、実際に走る距離 */
export const readRunDist = (read: ChaseRead, distM: number): number => distM * read.route + Math.abs(read.falseM) * 0.9;

// ---------------------------------------------------------------------------
// 手を出したとき
// ---------------------------------------------------------------------------

/** 追いつける余裕がこれより小さい打球は、飛びつかないと届かない (s) */
export const DIVE_SLACK_SEC = 0.12;
/** 内野手がゴロへ飛びつくと、走りながらより先へ届くぶん (m) */
export const DIVE_REACH_M = 0.75;

type HandsAttrs = { fielding: number; reaction: number };
const handSkill = (a: HandsAttrs): number => clamp(0.6 * a.fielding + 0.4 * a.reaction, 0, 100) / 100;

/** 飛びついて捕れる確率。守備50で5割台、20で3割台、80で7割台。強い打球ほど下がる */
export const diveCatchProb = (a: HandsAttrs, exitVelocityKmh: number): number =>
  clamp(0.22 + 0.72 * handSkill(a) - Math.max(0, exitVelocityKmh - 125) * 0.004, 0.08, 0.93);

/** 体の近くへ来た打球を捕れる確率。強い打球は、うまい選手でもはじくことがある */
export const hardHitCatchProb = (a: HandsAttrs, exitVelocityKmh: number): number =>
  1 - clamp((exitVelocityKmh - 132) * 0.0085 * (1.3 - handSkill(a)), 0, 0.35);

/** 飛びついて捕ったあと、起き上がって投げるまでに余分にかかる時間 (s) */
export const diveRecoverSec = (a: HandsAttrs): number => 0.64 - 0.26 * handSkill(a);

/** 捕りにくい体勢・球で、エラー（落球・ファンブル）が起きやすくなる倍率 */
export const CATCH_ERROR_RATE = { running: 2, dive: 3, shortHop: 1.5 };
/** 落ち着いて構える余裕がこれより小さく、グラブの届く先まで動いていれば、走りながらの捕球とみる */
export const RUNNING_SLACK_SEC = 0.3;
export const RUNNING_MIN_M = 1;
/** 弾んでからこの時間のうちに、この高さより下で捕ると、ショートバウンドになる */
export const SHORT_HOP_SEC = 0.08;
export const SHORT_HOP_MAX_Y = 0.6;
/** 弾んだ直後の、上向きの速さがこれより遅ければ、転がっている球とみる (m/s) */
const SHORT_HOP_MIN_VY = 1;

export interface CatchState { running: boolean; dive: boolean; shortHop: boolean }

/** 飛びついたときは「走りながら」を重ねない。ショートバウンドは、どちらとも重なる */
export const catchErrorRate = (c: CatchState): number =>
  (c.dive ? CATCH_ERROR_RATE.dive : c.running ? CATCH_ERROR_RATE.running : 1) * (c.shortHop ? CATCH_ERROR_RATE.shortHop : 1);

/** runM は、グラブの届く先まで走った距離。slackSec は、捕る所へ早く着いていた余裕 */
export const isRunningCatch = (runM: number, slackSec: number): boolean => runM > RUNNING_MIN_M && slackSec < RUNNING_SLACK_SEC;

/** その時刻の打球が、弾んだばかりの低い球（ショートバウンド）か。bounces は弾んだ時刻、vy は捕る時の上下の速さ */
export function isShortHop(bounces: readonly { t: number }[], t: number, y: number, vy: number): boolean {
  if (y > SHORT_HOP_MAX_Y || vy < SHORT_HOP_MIN_VY) return false;
  return bounces.some((b) => b.t <= t && t - b.t <= SHORT_HOP_SEC);
}

export type Hands = 'CATCH' | 'DEFLECT' | 'THROUGH';

/** 手を出した結果。捕れなければ、はじくか、抜ける */
export function tryHands(prob: number, dive: boolean, rng?: Rng): Hands {
  if (!rng) return prob >= 0.5 ? 'CATCH' : 'THROUGH';
  const roll = rng.next();
  if (roll < prob) return 'CATCH';
  return roll < prob + (1 - prob) * (dive ? 0.5 : 0.75) ? 'DEFLECT' : 'THROUGH';
}
