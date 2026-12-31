/**
 * インプレーの段取り（走者がいつどこを走るか・送球がどんな放物線を描くか）を決める純粋計算モジュール。
 *
 * 結果（誰がどの塁でセーフ／アウトか、送球がいつ塁へ届くか）は試合エンジンが決めたものを受け取り、
 * ここではその時刻と塁に必ず一致する動きだけを組み立てる。Three.js には依存しない。
 */
import {
  buildBatterSprintProfile,
  buildRunnerSprintProfile,
  evaluateSprintKinematics,
  solveSprintTimeForDistance,
  type RunnerSprintProfile,
} from '../core/abilities';

export const BASE_DIAG_M = 27.431 / Math.SQRT2;
const GRAVITY = 9.81;

export interface P2 {
  x: number;
  z: number;
}

/** 0=本塁, 1〜3=各塁, 4=本塁（生還） */
export const BASE_POINTS: readonly P2[] = [
  { x: 0, z: 0 },
  { x: BASE_DIAG_M + 0.12, z: -(BASE_DIAG_M + 0.12) },
  { x: 0.25, z: -(BASE_DIAG_M * 2 - 0.25) },
  { x: -(BASE_DIAG_M - 0.25), z: -(BASE_DIAG_M - 0.25) },
  { x: -0.15, z: -0.1 },
];

/** 送球を受けるときの、グラブの位置 */
export const THROW_SPOTS: Record<1 | 2 | 3 | 4, { x: number; y: number; z: number }> = {
  1: { x: BASE_DIAG_M - 0.25, y: 1.15, z: -(BASE_DIAG_M - 0.25) },
  2: { x: 0, y: 1.1, z: -(BASE_DIAG_M * 2 - 0.5) },
  3: { x: -(BASE_DIAG_M - 0.25), y: 1.15, z: -(BASE_DIAG_M - 0.25) },
  4: { x: -0.35, y: 0.95, z: -0.25 },
};

/** 投球前のリード位置 */
export const LEAD_POINTS: Record<1 | 2 | 3, P2> = {
  1: { x: BASE_DIAG_M - 2.1, z: -BASE_DIAG_M - 2.1 },
  2: { x: -2.3, z: -(BASE_DIAG_M * 2) + 2.0 },
  3: { x: -BASE_DIAG_M + 1.6, z: -BASE_DIAG_M + 2.4 },
};

/** 走者ごとのリード。足の速い走者ほど大きく取る（足50で LEAD_POINTS の位置） */
export function leadPoint(base: 1 | 2 | 3, speed = 50): P2 {
  const p = LEAD_POINTS[base];
  const bag = BASE_POINTS[base];
  const k = 1 + 0.28 * Math.max(-1, Math.min(1, (speed - 50) / 40));
  return { x: bag.x + (p.x - bag.x) * k, z: bag.z + (p.z - bag.z) * k };
}

/** 投球と同時にスタートを切る走者が走り出す時刻（インパクトを 0 とする） */
export const EARLY_START_SEC = -0.95;

/**
 * 投球に合わせて、次の塁へ踏み出しておく距離 (m)。三塁走者はゴロゴー・ギャンブルスタートの指示、
 * 一・二塁走者は送りバントのときと、ふだんの投球でも（第二リード。一塁は LEAD1、二塁は LEAD）
 */
export type ThirdJump = 'GROUND_GO' | 'GAMBLE';
export type RunnerJump = ThirdJump | 'BUNT' | 'LEAD' | 'LEAD1';
const JUMP_LEAD_M: Record<RunnerJump, number> = { GROUND_GO: 3.2, GAMBLE: 3.8, BUNT: 2.6, LEAD: 4, LEAD1: 2.2 };
/** 二塁走者の第二リード (m)。塁に付いて押さえる野手がいないので、一塁より大きく出られる */
const BUNT_LEAD_2B_M = 4;
/** 踏み出しを終える時刻と、そのときの速さ */
const JUMP_END_SEC = -0.06;

// ---------------------------------------------------------------------------
// 走路
// ---------------------------------------------------------------------------

export interface RunPath {
  points: P2[];
  /** 始点からの累積距離 */
  cum: number[];
  length: number;
}

/** 2点を結ぶまっすぐな道 */
export function linePath(a: P2, b: P2): RunPath {
  return buildPath([a, b]);
}

function buildPath(points: P2[]): RunPath {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  }
  return { points, cum, length: cum[cum.length - 1] };
}

/** 通過点を滑らかな曲線（向心 Catmull-Rom）でつなぐ */
function smoothThrough(knots: P2[], stepM = 0.35): RunPath {
  if (knots.length <= 2) return buildPath(knots);
  const at = (i: number): P2 => {
    if (i < 0) return { x: 2 * knots[0].x - knots[1].x, z: 2 * knots[0].z - knots[1].z };
    const n = knots.length;
    if (i >= n) return { x: 2 * knots[n - 1].x - knots[n - 2].x, z: 2 * knots[n - 1].z - knots[n - 2].z };
    return knots[i];
  };
  const out: P2[] = [{ ...knots[0] }];
  for (let i = 0; i < knots.length - 1; i++) {
    const p = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const t = [0];
    for (let k = 1; k < 4; k++) {
      t.push(t[k - 1] + Math.max(1e-3, Math.sqrt(Math.hypot(p[k].x - p[k - 1].x, p[k].z - p[k - 1].z))));
    }
    const segLen = Math.hypot(p[2].x - p[1].x, p[2].z - p[1].z);
    const n = Math.max(2, Math.ceil(segLen / stepM));
    const mix = (a: P2, b: P2, ta: number, tb: number, u: number): P2 => {
      const w = (u - ta) / (tb - ta);
      return { x: a.x + (b.x - a.x) * w, z: a.z + (b.z - a.z) * w };
    };
    for (let j = 1; j <= n; j++) {
      const u = t[1] + ((t[2] - t[1]) * j) / n;
      const a1 = mix(p[0], p[1], t[0], t[1], u);
      const a2 = mix(p[1], p[2], t[1], t[2], u);
      const a3 = mix(p[2], p[3], t[2], t[3], u);
      const b1 = mix(a1, a2, t[0], t[2], u);
      const b2 = mix(a2, a3, t[1], t[3], u);
      out.push(mix(b1, b2, t[1], t[2], u));
    }
  }
  return buildPath(out);
}

/** ダイヤモンドの外側へ膨らませた点（塁 a→b の区間を frac だけ進んだ所） */
function flare(a: P2, b: P2, frac: number, outM: number): P2 {
  const x = a.x + (b.x - a.x) * frac;
  const z = a.z + (b.z - a.z) * frac;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  // 反時計回りに走るので、進行方向の右側が外側
  return { x: x + (-dz / len) * outM, z: z + (dx / len) * outM };
}

/**
 * start から toBase までの走路。途中の塁は外へ膨らんで内側の角を踏む。
 * beyondM を付けると、最後の塁も回って次の塁方向へその距離だけ進む。
 */
export function buildBasePath(start: P2, fromBase: number, toBase: number, beyondM = 0): RunPath {
  const knots: P2[] = [{ ...start }];
  const lastBase = beyondM > 0 && toBase < 4 ? toBase + 1 : toBase;
  for (let b = fromBase + 1; b <= toBase; b++) {
    const prev = BASE_POINTS[b - 1];
    const cur = BASE_POINTS[b];
    const roundsHere = b < lastBase;
    if (b === 1 && fromBase === 0) {
      // 打席を出て、本塁〜一塁の線の外側（スリーフットレーン）へ入る
      knots.push({ x: 3.6, z: -2.7 });
      if (!roundsHere) knots.push({ x: 13.2, z: -12.7 });
    }
    if (roundsHere) knots.push(flare(prev, cur, 0.68, 1.9));
    knots.push({ ...cur });
    if (roundsHere) {
      const next = BASE_POINTS[b + 1];
      if (b === toBase) {
        knots.push(flare(cur, next, beyondM / 27.431, Math.min(1.1, beyondM * 0.18)));
      } else {
        knots.push(flare(cur, next, 0.24, 1.35));
      }
    }
  }
  return smoothThrough(knots);
}

export function samplePath(path: RunPath, distM: number): { x: number; z: number; dirX: number; dirZ: number } {
  const { points, cum, length } = path;
  const d = Math.max(0, Math.min(length, distM));
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi] ?? a;
  const seg = cum[hi] - cum[lo] || 1;
  const w = (d - cum[lo]) / seg;
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  // 線分の継ぎ目で向きが飛ばないよう、次の線分の向きへ寄せていく
  const c = points[Math.min(points.length - 1, hi + 1)];
  let dirX = (b.x - a.x) / len;
  let dirZ = (b.z - a.z) / len;
  const len2 = Math.hypot(c.x - b.x, c.z - b.z);
  if (len2 > 1e-4) {
    dirX += ((c.x - b.x) / len2 - dirX) * w;
    dirZ += ((c.z - b.z) / len2 - dirZ) * w;
    const n = Math.hypot(dirX, dirZ) || 1;
    dirX /= n;
    dirZ /= n;
  }
  return { x: a.x + (b.x - a.x) * w, z: a.z + (b.z - a.z) * w, dirX, dirZ };
}

// ---------------------------------------------------------------------------
// 走者の時間割
// ---------------------------------------------------------------------------

export type RunnerPosture =
  /** リードの構え */
  | 'LEAD'
  /** 横歩き（投手・打球を見ながら） */
  | 'SHUFFLE'
  | 'RUN'
  | 'SLIDE'
  /** 一塁への、頭からの滑り込み */
  | 'HEAD_SLIDE'
  /** 塁上・走り終わり */
  | 'STAND'
  /** タッチアップの構え */
  | 'TAG_UP'
  /** 打者がまだ打席でフォロースルー中 */
  | 'BATTING'
  /** 点が入って喜ぶ */
  | 'CHEER';

export interface RunnerSample {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  speedMps: number;
  posture: RunnerPosture;
  /** SLIDE の進み具合 0〜1 */
  slideP: number;
}

interface Segment {
  t0: number;
  t1: number;
  at: (t: number) => RunnerSample;
}

export type StopStyle = 'THROUGH' | 'STOP' | 'SLIDE';

/** 止まり方ごとの減速時間 (s) と、減速し終えたときに残る速さの割合 */
const BRAKE: Record<StopStyle, { sec: number; keep: number }> = {
  THROUGH: { sec: 0, keep: 1 },
  STOP: { sec: 0.85, keep: 0.08 },
  SLIDE: { sec: 0.62, keep: 0.22 },
};

interface SprintLeg {
  arriveSec: number;
  /** 経過秒 → 距離と速さ */
  kin: (t: number) => { dist: number; vel: number };
  brakeFrom: number;
}

/**
 * 距離 lengthM を走り切る速度曲線。arriveSec を渡すと、その時刻ちょうどに着く。
 * v0 は走り出しの時点ですでに出ている速さ。
 */
export function planSprint(
  lengthM: number,
  profile: RunnerSprintProfile,
  style: StopStyle,
  arriveSec?: number,
  v0 = 0,
): SprintLeg {
  // すでに走っている場合は、その速さに達している時点から始める
  const ratio = Math.min(0.95, Math.max(0, v0 / profile.vMax));
  const lead = v0 > 0 ? profile.tReact - profile.tau * Math.log(1 - ratio) : 0;
  const base = evaluateSprintKinematics(lead, profile);
  const D = (t: number) => evaluateSprintKinematics(t + lead, profile).distance - base.distance;
  const V = (t: number) => evaluateSprintKinematics(t + lead, profile).velocity;
  const { sec: brakeMax, keep } = BRAKE[style];
  const reach = (T: number) => {
    const tb = Math.max(0, T - Math.min(brakeMax, T * 0.45));
    return D(tb) + (V(tb) * (T - tb) * (1 + keep)) / 2;
  };
  let T = arriveSec ?? 0;
  if (arriveSec === undefined) {
    let lo = 0;
    let hi = 60;
    for (let i = 0; i < 44; i++) {
      const mid = (lo + hi) / 2;
      if (reach(mid) < lengthM) lo = mid;
      else hi = mid;
    }
    T = (lo + hi) / 2;
  }
  const k = lengthM / Math.max(1e-3, reach(T));
  const tb = Math.max(0, T - Math.min(brakeMax, T * 0.45));
  const vb = V(tb) * k;
  const db = D(tb) * k;
  return {
    arriveSec: T,
    brakeFrom: tb,
    kin: (t) => {
      if (t <= tb || style === 'THROUGH') return { dist: D(Math.max(0, t)) * k, vel: V(Math.max(0, t)) * k };
      const u = Math.min(1, (t - tb) / (T - tb));
      return {
        dist: db + vb * (T - tb) * (u - ((1 - keep) * u * u) / 2),
        vel: t >= T ? 0 : vb * (1 - (1 - keep) * u),
      };
    },
  };
}

/** 頭からの滑り込み：踏み切ってから手が塁に着くまで、手が着いてから止まるまでの秒と距離 */
const DIVE_SEC = 0.52;
const DIVE_SKID_SEC = 0.34;
const DIVE_SKID_M = 0.3;
/** 腹ばいで伸ばした手の先と、腰との距離 (m) */
export const DIVE_REACH_M = 1.06;

/** 1人の走者の、プレー開始から終わりまでの動き */
export class RunnerTimeline {
  private readonly segs: Segment[] = [];
  /** 目的の塁に触れた（またはアウトになった）時刻 */
  arriveSec = 0;
  /** 滑り込みを始める時刻（滑らないなら Infinity） */
  slideStartSec = Infinity;

  /** startSec: 最初の動きが始まる時刻（インパクトより前なら負） */
  constructor(private readonly startSec = 0) {}

  get endSec(): number {
    return this.segs.length ? this.segs[this.segs.length - 1].t1 : this.startSec;
  }

  sample(t: number): RunnerSample {
    const seg = this.segs.find((s) => t < s.t1) ?? this.segs[this.segs.length - 1];
    return seg.at(Math.max(seg.t0, Math.min(seg.t1, t)));
  }

  private push(durSec: number, at: (local: number) => RunnerSample): this {
    const t0 = this.endSec;
    this.segs.push({ t0, t1: t0 + Math.max(1e-3, durSec), at: (t) => at(t - t0) });
    return this;
  }

  hold(durSec: number, pos: P2, faceX: number, faceZ: number, posture: RunnerPosture): this {
    if (durSec <= 0.005) return this;
    const len = Math.hypot(faceX, faceZ) || 1;
    return this.push(durSec, () => ({
      x: pos.x, z: pos.z, dirX: faceX / len, dirZ: faceZ / len, speedMps: 0, posture, slideP: 0,
    }));
  }

  /** 走る。arriveAt は絶対時刻 */
  run(path: RunPath, profile: RunnerSprintProfile, style: StopStyle, arriveAt?: number, v0 = 0): this {
    const start = this.endSec;
    const leg = planSprint(
      path.length, profile, style, arriveAt === undefined ? undefined : Math.max(0.2, arriveAt - start), v0,
    );
    this.arriveSec = start + leg.arriveSec;
    if (style === 'SLIDE') this.slideStartSec = start + leg.brakeFrom;
    return this.push(leg.arriveSec, (t) => {
      const { dist, vel } = leg.kin(t);
      const p = samplePath(path, dist);
      const sliding = style === 'SLIDE' && t >= leg.brakeFrom;
      return {
        ...p,
        speedMps: vel,
        posture: sliding ? 'SLIDE' : vel < 0.3 ? 'STAND' : 'RUN',
        slideP: sliding ? (t - leg.brakeFrom) / Math.max(0.01, leg.arriveSec - leg.brakeFrom) : 0,
      };
    });
  }

  /**
   * 頭から滑り込む。path は、伸ばした手が塁に届く所まで。
   * 手が塁に着くのは arriveAt（判定に使った時刻）ちょうどで、そのあと少しだけ土の上を滑って止まる。止まった位置を返す
   */
  dive(path: RunPath, profile: RunnerSprintProfile, arriveAt: number): P2 {
    const start = this.endSec;
    const leg = planSprint(path.length, profile, 'THROUGH', Math.max(0.2, arriveAt - start));
    const from = leg.arriveSec - DIVE_SEC;
    this.arriveSec = start + leg.arriveSec;
    this.slideStartSec = start + from;
    this.push(leg.arriveSec, (t) => {
      const { dist, vel } = leg.kin(t);
      const diving = t >= from;
      return { ...samplePath(path, dist), speedMps: vel, posture: diving ? 'HEAD_SLIDE' : vel < 0.3 ? 'STAND' : 'RUN', slideP: diving ? (t - from) / DIVE_SEC : 0 };
    });
    const end = samplePath(path, path.length);
    const at = (d: number): P2 => ({ x: end.x + end.dirX * d, z: end.z + end.dirZ * d });
    this.push(DIVE_SKID_SEC, (t) => {
      const u = t / DIVE_SKID_SEC;
      return { ...end, ...at(DIVE_SKID_M * (2 * u - u * u)), speedMps: ((2 * DIVE_SKID_M) / DIVE_SKID_SEC) * (1 - u), posture: 'HEAD_SLIDE', slideP: 1 };
    });
    return at(DIVE_SKID_M);
  }

  /** 一定の速さで流す（前後は滑らかに加減速） */
  jog(path: RunPath, speedMps: number, posture: RunnerPosture = 'RUN'): this {
    if (path.length < 0.05) return this;
    const ramp = Math.min(0.45, path.length / speedMps / 2);
    const total = path.length / speedMps + ramp;
    return this.push(total, (t) => {
      let dist: number;
      let vel: number;
      if (t < ramp) {
        vel = (speedMps * t) / ramp;
        dist = (vel * t) / 2;
      } else if (t < total - ramp) {
        vel = speedMps;
        dist = speedMps * (t - ramp / 2);
      } else {
        vel = (speedMps * (total - t)) / ramp;
        dist = path.length - (vel * (total - t)) / 2;
      }
      const p = samplePath(path, dist);
      return { ...p, speedMps: vel, posture: vel < 0.25 ? 'STAND' : posture, slideP: 0 };
    });
  }

  /** 絶対時刻 slowAt まで全力で走り、そこから同じ走路の残りを流して走る（本塁打） */
  runThenTrot(path: RunPath, profile: RunnerSprintProfile, slowAt: number, trotMps: number): this {
    const full = Math.max(0.1, slowAt - this.endSec);
    const { distance: d0, velocity: v0 } = evaluateSprintKinematics(full, profile);
    const slowSec = 1.4;
    const d1 = d0 + ((v0 + trotMps) / 2) * slowSec;
    const total = full + slowSec + Math.max(0, path.length - d1) / trotMps;
    this.push(total, (t) => {
      let dist: number;
      let vel: number;
      if (t < full) {
        ({ distance: dist, velocity: vel } = evaluateSprintKinematics(t, profile));
      } else if (t < full + slowSec) {
        const s = t - full;
        vel = v0 + ((trotMps - v0) * s) / slowSec;
        dist = d0 + ((v0 + vel) / 2) * s;
      } else {
        vel = trotMps;
        dist = d1 + trotMps * (t - full - slowSec);
      }
      return { ...samplePath(path, dist), speedMps: vel, posture: vel < 0.3 ? 'STAND' : 'RUN', slideP: 0 };
    });
    this.arriveSec = this.endSec;
    return this;
  }

  /** 今の動きを tCut で打ち切り、そのときの位置と向きを返す */
  cutAt(tCut: number): RunnerSample {
    const cur = this.sample(tCut);
    const idx = this.segs.findIndex((s) => tCut < s.t1);
    if (idx >= 0) {
      this.segs.length = idx + 1;
      const s = this.segs[idx];
      this.segs[idx] = { ...s, t1: Math.max(s.t0 + 1e-3, tCut) };
    }
    return cur;
  }

  /** 今の動きを tCut で打ち切り、同じ向きのまま減速して止まる。止まった位置を返す */
  brakeAt(tCut: number, brakeSec: number): P2 {
    const cur = this.cutAt(tCut);
    const v = cur.speedMps;
    if (v < 0.4) return { x: cur.x, z: cur.z };
    this.push(brakeSec, (t) => {
      const u = Math.min(1, t / brakeSec);
      const d = v * brakeSec * (u - (u * u) / 2);
      const vel = v * (1 - u);
      return {
        ...cur, x: cur.x + cur.dirX * d, z: cur.z + cur.dirZ * d, speedMps: vel,
        posture: vel < 0.3 ? 'STAND' : 'RUN', slideP: 0,
      };
    });
    const d = (v * brakeSec) / 2;
    return { x: cur.x + cur.dirX * d, z: cur.z + cur.dirZ * d };
  }
}

export interface RunnerMoveInput {
  from: 0 | 1 | 2 | 3;
  to: 1 | 2 | 3 | 4;
  out: boolean;
  speed: number;
  accel: number;
  reaction: number;
  via?: 0 | 1 | 2 | 3;
  /** 投球と同時にスタートを切っている（フルカウント） */
  early?: boolean;
  /** 投球に合わせて踏み出している（三塁走者のゴロゴー・ギャンブルスタート、バントの第二リード） */
  jump?: RunnerJump;
  /** ゴロで塁の近くに残り、野手が一塁へ投げるのを見てから走り出す時刻（二塁走者） */
  goSec?: number;
  /** それまで待つ、塁からの距離 (m)。二塁へ投げられても戻れる所 */
  waitM?: number;
  steps?: Array<{ to: 1 | 2 | 3 | 4; goSec: number; arriveSec?: number; slide?: boolean }>;
}

/**
 * アウトにするのに、塁を踏めばよいプレー（フォース）か。違えば走者に触れなければならない（タッチ）。
 * 打者走者の一塁と、後ろの走者に押し出されて必ず次の塁へ行く走者だけがフォースになる。
 */
export function isForceAt(
  move: { from: number; to: number },
  before: { b1: boolean; b2: boolean },
  situation: { caughtInAir?: boolean; steal?: boolean; batterOut?: boolean } = {},
): boolean {
  if (move.to !== move.from + 1) return false;
  if (move.from === 0) return true;
  if (situation.caughtInAir || situation.steal || situation.batterOut) return false;
  return move.from === 1 || (before.b1 && (move.from === 2 || before.b2));
}

export interface PlayRunContext {
  outcome?: 'GROUNDOUT' | 'FLYOUT' | 'LINEOUT' | 'DOUBLE_PLAY' | '1B' | '2B' | '3B' | 'HR' | 'ERROR' | 'FIELDERS_CHOICE' | 'SAC_BUNT' | 'SAC_FLY';
  isFoul: boolean;
  bats: 'R' | 'L';
  /** 打者走者が一塁に着く時刻（守備判定で使った値） */
  firstBaseArrivalSec: number;
  /** 野手が打球に触れる時刻 */
  interceptSec: number;
  /** 打球が最初に地面・壁に当たる時刻 */
  firstImpactSec: number;
  hasInfieldThrow: boolean;
  /** 塁 → 送球がその塁に届く時刻 */
  ballAtBase: Partial<Record<1 | 2 | 3 | 4, number>>;
  outsBefore: number;
  /** 打球が空中を飛ぶ当たりか */
  isAirBall: boolean;
  /** 打者走者が、一塁へ頭から滑り込む */
  headFirst?: boolean;
  /** 打っていない投球を捕手が逸らしたプレー。走者はリードの位置で待ち、逸れたのを見て走る */
  isPitch?: boolean;
}

/** これより大きく遅れていれば、頭から行っても間に合わないので、駆け抜ける (s) */
const HOPELESS_SEC = 1.3;
/** 同点なら、際どいときだけ頭から行く (s) */
const CLOSE_SEC = 0.45;

/**
 * 打者走者が、一塁へ頭から滑り込むか。9回以降の二死で、負けている（同点なら際どい）ときの内野ゴロ。
 * アウトかセーフかは見ない。判定に使った時刻のまま滑り込むので、結果も変わらない
 */
export function headSlides(p: { inning: number; outsBefore: number; /** 攻撃側の得点 − 守備側の得点 */ lead: number; grounder: boolean; toFirst: boolean; firstBaseArrivalSec: number; throwEndSec?: number }): boolean {
  if (p.inning < 9 || p.outsBefore !== 2 || p.lead > 0 || !p.grounder || !p.toFirst || p.throwEndSec === undefined) return false;
  const late = p.firstBaseArrivalSec - p.throwEndSec;
  return late < (p.lead < 0 ? HOPELESS_SEC : CLOSE_SEC) && late > -CLOSE_SEC;
}

const toCenter = (p: P2) => ({ x: -p.x, z: -(BASE_DIAG_M + p.z) });

/** 送球との差が小さい塁では滑り込む */
function arrivalStyle(base: number, arriveSec: number, ctx: PlayRunContext): StopStyle {
  const ball = ctx.ballAtBase[base as 1 | 2 | 3 | 4];
  const close = ball !== undefined && ball < arriveSec + 1.3;
  if (close) return 'SLIDE';
  return base === 4 ? 'THROUGH' : 'STOP';
}

/** 打者走者 */
export function planBatterRunner(ctx: PlayRunContext, move: RunnerMoveInput): RunnerTimeline {
  const tl = new RunnerTimeline();
  const box: P2 = { x: ctx.bats === 'L' ? 0.92 : -0.92, z: 0.18 };
  const profile = buildBatterSprintProfile(move.speed, move.accel, move.reaction, ctx.bats);
  const go: RunnerSprintProfile = { ...profile, tReact: 0 };
  const first = BASE_POINTS[1];

  tl.hold(profile.tReact, box, 0, -1, 'BATTING');

  if (ctx.isFoul) {
    tl.run(buildBasePath(box, 0, 1), go, 'THROUGH');
    const cut = Math.max(profile.tReact + 0.45, Math.min(1.35, ctx.firstImpactSec * 0.75));
    const p = tl.brakeAt(cut, 0.9);
    tl.hold(0.5, p, 0.3, -1, 'STAND');
    tl.jog(buildPath([p, { x: box.x * 1.1, z: 0.5 }]), 1.9);
    tl.hold(30, { x: box.x * 1.1, z: 0.5 }, 0, -1, 'STAND');
    tl.arriveSec = cut;
    return tl;
  }

  if (ctx.outcome === 'HR') {
    // 打球が入るまでは全力、入ってからはゆっくり4つの塁を踏む
    const slowAt = Math.max(2.2, Math.min(ctx.firstImpactSec, ctx.firstBaseArrivalSec * 1.35));
    tl.runThenTrot(buildBasePath(box, 0, 4), { ...go, vMax: go.vMax * 0.86 }, slowAt, 4.9);
    const end = BASE_POINTS[4];
    tl.jog(buildPath([end, { x: end.x + 1.2, z: end.z + 2.6 }]), 2.6);
    tl.hold(30, { x: end.x + 1.2, z: end.z + 2.6 }, 0, -1, 'STAND');
    return tl;
  }

  const caughtInAir = ctx.outcome === 'FLYOUT' || ctx.outcome === 'LINEOUT' || ctx.outcome === 'SAC_FLY';
  if (caughtInAir) {
    tl.run(buildBasePath(box, 0, 1, 9), go, 'STOP');
    const p = tl.brakeAt(ctx.interceptSec + 0.2, 1.1);
    tl.hold(0.35, p, 0, 1, 'STAND');
    // 肩を落としてベンチへ引き揚げる
    tl.jog(buildPath([p, { x: p.x + 5, z: p.z + 5.5 }]), 2.0);
    tl.hold(30, { x: p.x + 5, z: p.z + 5.5 }, 0, 1, 'STAND');
    tl.arriveSec = ctx.interceptSec;
    return tl;
  }

  if (move.to >= 2) {
    const goal = move.to as 2 | 3;
    const arrive =
      goal === 2
        ? solveSprintTimeForDistance(57.8, profile) + 0.38
        : solveSprintTimeForDistance(89.2, profile) + 0.95;
    tl.run(buildBasePath(box, 0, goal), go, move.out ? 'SLIDE' : arrivalStyle(goal, arrive, ctx), arrive);
    const at = tl.arriveSec;
    const p = BASE_POINTS[goal];
    const f = toCenter(p);
    if (move.out) {
      // 二塁打を狙って、返球にタッチされた
      const end = tl.sample(at - 0.01);
      const off = { x: p.x + f.x * 0.02, z: p.z + f.z * 0.02 };
      tl.hold(0.7, p, end.dirX, end.dirZ, 'SLIDE');
      tl.jog(buildPath([p, off]), 2.0);
      tl.hold(30, off, 0, 1, 'STAND');
    } else {
      tl.hold(30, p, f.x, f.z, 'STAND');
    }
    tl.arriveSec = at;
    return tl;
  }

  if (ctx.hasInfieldThrow || move.out || ctx.outcome === 'ERROR') {
    if (ctx.headFirst && move.to === 1) {
      const whole = buildBasePath(box, 0, 1);
      const end = samplePath(whole, whole.length - DIVE_REACH_M);
      // 塁を踏んでいる一塁手をよけて、ベースのファウル側の端へ手を伸ばす
      const touch = { ...end, x: end.x + 0.27, z: end.z + 0.27 };
      const stop = tl.dive(buildPath([box, touch]), go, ctx.firstBaseArrivalSec);
      const at = tl.arriveSec;
      // アウトなら、しばらく起き上がれない
      tl.hold(move.out ? 3.2 : 0.9, stop, touch.dirX, touch.dirZ, 'HEAD_SLIDE');
      const f = toCenter(first);
      if (move.out) tl.hold(30, stop, touch.dirX, touch.dirZ, 'STAND');
      else {
        tl.hold(0.7, stop, touch.dirX, touch.dirZ, 'STAND');
        tl.jog(buildPath([stop, first]), 1.6);
        tl.hold(30, first, f.x, f.z, 'STAND');
      }
      tl.arriveSec = at;
      return tl;
    }
    // 一塁を駆け抜ける
    tl.run(buildBasePath(box, 0, 1), go, 'THROUGH', ctx.firstBaseArrivalSec);
    const at = tl.arriveSec;
    const last = tl.sample(at - 0.02);
    const stop = tl.brakeAt(at - 0.002, 1.55);
    if (move.out) {
      tl.jog(buildPath([stop, { x: stop.x + 2.4, z: stop.z + 2.2 }, { x: stop.x + 2.2, z: stop.z + 7 }]), 1.9);
      tl.hold(30, { x: stop.x + 2.2, z: stop.z + 7 }, -0.4, 1, 'STAND');
    } else {
      tl.hold(0.25, stop, last.dirX, last.dirZ, 'STAND');
      tl.jog(buildPath([stop, { x: stop.x + 0.9, z: stop.z + 1.6 }, first]), 2.3);
      const f = toCenter(first);
      tl.hold(30, first, f.x, f.z, 'STAND');
    }
    tl.arriveSec = at;
    return tl;
  }

  // 外野へ抜けた単打：一塁を回って様子を見て戻る
  const around = buildBasePath(box, 0, 1, 6.5);
  tl.run(around, go, 'STOP');
  const p = around.points[around.points.length - 1];
  tl.arriveSec = ctx.firstBaseArrivalSec;
  tl.hold(0.45, p, -0.3, -1, 'SHUFFLE');
  tl.jog(buildPath([p, first]), 2.6);
  const f = toCenter(first);
  tl.hold(30, first, f.x, f.z, 'STAND');
  return tl;
}

/** 塁上の走者 */
export function planBaseRunner(ctx: PlayRunContext, move: RunnerMoveInput): RunnerTimeline {
  const early = Boolean(move.early);
  const jump = early ? undefined : move.jump;
  const tl = new RunnerTimeline(early || jump ? -3 : 0);
  const from = move.from as 1 | 2 | 3;
  const stance = leadPoint(from, move.speed);
  const bag = BASE_POINTS[from];
  const nextBag = BASE_POINTS[from + 1];
  const goal = from === 3 ? { x: 0, z: 0 } : nextBag;
  const jumpM = jump === 'BUNT' && from === 2 ? BUNT_LEAD_2B_M : jump ? JUMP_LEAD_M[jump] : 0;
  const stepOut = jump ? jumpM / Math.hypot(goal.x - stance.x, goal.z - stance.z) : 0;
  const lead = { x: stance.x + (goal.x - stance.x) * stepOut, z: stance.z + (goal.z - stance.z) * stepOut };
  const profile = buildRunnerSprintProfile(move.speed, move.accel, move.reaction, 'R');
  const go: RunnerSprintProfile = { ...profile, tReact: 0 };
  const faceHome = { x: -lead.x, z: -lead.z };
  const dirLen = Math.hypot(nextBag.x - lead.x, nextBag.z - lead.z) || 1;
  const along = (m: number): P2 => ({
    x: lead.x + ((nextBag.x - lead.x) / dirLen) * m,
    z: lead.z + ((nextBag.z - lead.z) / dirLen) * m,
  });
  const moves = move.to !== from || move.out;
  const caughtInAir = ctx.outcome === 'FLYOUT' || ctx.outcome === 'LINEOUT' || ctx.outcome === 'SAC_FLY';
  const standOn = (base: number) => {
    const p = BASE_POINTS[base];
    const f = toCenter(p);
    tl.hold(30, p, f.x, f.z, 'STAND');
  };

  const finish = () => {
    const at = tl.arriveSec;
    if (move.to === 4 && !move.out) {
      const endStyleSlid = tl.slideStartSec < Infinity;
      if (endStyleSlid) {
        tl.hold(0.55, BASE_POINTS[4], 0.4, 1, 'SLIDE');
        tl.jog(buildPath([BASE_POINTS[4], { x: 1.6, z: 3.4 }]), 1.8);
        tl.hold(30, { x: 1.6, z: 3.4 }, -0.4, -1, 'STAND');
      } else {
        const stop = tl.brakeAt(at - 0.002, 1.2);
        tl.hold(30, stop, -0.4, -1, 'STAND');
      }
    } else if (move.out) {
      const p = BASE_POINTS[move.to];
      const c = toCenter(p);
      tl.hold(0.7, p, tl.sample(at).dirX, tl.sample(at).dirZ, 'SLIDE');
      tl.jog(buildPath([p, { x: p.x + c.x * 0.45, z: p.z + c.z * 0.45 }]), 2.0);
      tl.hold(30, { x: p.x + c.x * 0.45, z: p.z + c.z * 0.45 }, 0, 1, 'STAND');
    } else {
      if (tl.slideStartSec < Infinity) tl.hold(0.45, BASE_POINTS[move.to], tl.sample(at).dirX, tl.sample(at).dirZ, 'SLIDE');
      standOn(move.to);
    }
    tl.arriveSec = at;
    return tl;
  };

  if (early) tl.hold(EARLY_START_SEC + 3, lead, faceHome.x, faceHome.z, 'LEAD');
  if (jump) {
    const pace = 3.4;
    tl.hold(JUMP_END_SEC - jumpM / pace + 3, stance, faceHome.x, faceHome.z, 'LEAD');
    tl.jog(buildPath([stance, lead]), pace, 'SHUFFLE');
  }
  const goOn = buildBasePath(lead, from, Math.min(4, from + 2));
  if (early && (ctx.isFoul || (caughtInAir && ctx.outsBefore < 2))) {
    // 走り出していたが、ファウルや捕られた飛球なので塁へ戻る
    tl.run(goOn, go, 'STOP', undefined, 0.6);
    const stop = tl.brakeAt(ctx.isFoul ? 0.55 : Math.max(0.35, Math.min(1.0, ctx.interceptSec - 0.6)), 0.7);
    tl.hold(0.15, stop, faceHome.x, faceHome.z, 'STAND');
    tl.jog(buildPath([stop, bag]), ctx.isFoul ? 3.4 : 6.2);
    standOn(from);
    return tl;
  }

  if (caughtInAir && move.out && move.to === from) {
    // 飛び出していて、捕られたライナーを塁へ投げられ、戻れない
    if (!early) tl.hold(0.04, lead, faceHome.x, faceHome.z, 'LEAD');
    tl.run(goOn, go, 'STOP', undefined, 1.6);
    const stop = tl.brakeAt(Math.max(0.3, ctx.interceptSec + 0.18), 0.6);
    const ball = ctx.ballAtBase[from] ?? ctx.interceptSec + 1.2;
    const run = planSprint(Math.hypot(stop.x - bag.x, stop.z - bag.z), go, 'SLIDE').arriveSec;
    tl.run(linePath(stop, bag), go, 'SLIDE', Math.max(tl.endSec + run, ball + 0.14));
    return finish();
  }

  if (!moves && !ctx.isFoul && !caughtInAir && ctx.outsBefore >= 2 && ctx.outcome) {
    // 二死のゴロ：打つと同時に走り、3つ目のアウトを見て足を緩める
    if (!early) tl.hold(0.16, lead, faceHome.x, faceHome.z, 'LEAD');
    tl.run(goOn, go, 'STOP', undefined, 0.6);
    const p = tl.brakeAt(Math.max(tl.endSec > 0 ? 0.8 : 0, Math.min(tl.endSec - 0.2, (ctx.ballAtBase[1] ?? ctx.firstBaseArrivalSec) + 0.25)), 1.3);
    tl.hold(30, p, 0, 1, 'STAND');
    return tl;
  }

  if (ctx.isFoul || (!moves && !caughtInAir)) {
    // 二、三歩出て、塁へ戻る
    const out = along(ctx.isFoul ? 1.6 : 2.6);
    tl.hold(0.15, lead, faceHome.x, faceHome.z, 'LEAD');
    tl.jog(buildPath([lead, out]), 3.0, 'SHUFFLE');
    tl.hold(ctx.isFoul ? 0.5 : Math.max(0.3, ctx.interceptSec - tl.endSec), out, faceHome.x, faceHome.z, 'LEAD');
    tl.jog(buildPath([out, bag]), 3.0);
    standOn(from);
    return tl;
  }

  if (caughtInAir) {
    if (moves && move.to > from) {
      // タッチアップ：塁に戻って捕球を待ち、触れた瞬間に出る
      tl.hold(0.25, lead, faceHome.x, faceHome.z, 'LEAD');
      tl.jog(buildPath([lead, bag]), 3.4);
      const wait = ctx.interceptSec - tl.endSec;
      const dx = nextBag.x - bag.x;
      const dz = nextBag.z - bag.z;
      tl.hold(Math.max(0.05, wait), bag, dx, dz, 'TAG_UP');
      const tagProfile = buildRunnerSprintProfile(move.speed, move.accel, 65, 'R');
      const arrive = ctx.interceptSec + solveSprintTimeForDistance(27.431, tagProfile);
      const path = buildPath([bag, nextBag]);
      const style = arrivalStyle(move.to, arrive, ctx);
      tl.hold(Math.max(0, ctx.interceptSec + 0.12 - tl.endSec), bag, dx, dz, 'TAG_UP');
      tl.run(path, go, style, arrive);
      return finish();
    }
    // 途中まで出て、捕られたのを見て戻る（二死なら打つと同時に走っている）
    if (ctx.outsBefore >= 2) {
      if (!early) tl.hold(0.16, lead, faceHome.x, faceHome.z, 'LEAD');
      tl.run(goOn, go, 'STOP');
      const p = tl.brakeAt(ctx.interceptSec + 0.15, 1.2);
      tl.hold(30, p, 0, 1, 'STAND');
      return tl;
    }
    const half = along(from === 3 ? 1.5 : jump === 'BUNT' || jump === 'LEAD' ? 0.6 : jump === 'LEAD1' ? (ctx.outcome === 'LINEOUT' ? 0.4 : 4.3) : ctx.outcome === 'LINEOUT' ? 1.8 : from === 1 ? 6.5 : 3.5);
    tl.hold(0.22, lead, faceHome.x, faceHome.z, 'LEAD');
    tl.jog(buildPath([lead, half]), 3.6, 'SHUFFLE');
    if (tl.endSec < ctx.interceptSec) {
      tl.hold(ctx.interceptSec - tl.endSec + 0.1, half, faceHome.x, faceHome.z, 'LEAD');
    }
    tl.jog(buildPath([half, bag]), ctx.outcome === 'LINEOUT' ? 5.2 : 3.8);
    standOn(from);
    return tl;
  }

  if (ctx.outcome === 'HR') {
    // 次の塁の途中まで出て打球を見届け、入ると分かったら、打者に追いつかれない速さで還る
    const half = along(from === 3 ? 1.5 : from === 1 ? 6.5 : 3.5);
    tl.hold(0.25, lead, faceHome.x, faceHome.z, 'LEAD');
    tl.jog(buildPath([lead, half]), 3.4, 'SHUFFLE');
    const sureSec = Math.max(1, Math.min(3.2, ctx.firstImpactSec - 1.6));
    if (tl.endSec < sureSec) tl.hold(sureSec - tl.endSec, half, faceHome.x, faceHome.z, 'LEAD');
    tl.jog(buildBasePath(half, from, 4), 5.2);
    tl.arriveSec = tl.endSec;
    const end = BASE_POINTS[4];
    const wait = { x: end.x + 1.6 + (3 - from) * 0.8, z: end.z + 3.2 };
    tl.jog(buildPath([end, wait]), 2.4);
    tl.hold(30, wait, -0.4, -1, 'STAND');
    return tl;
  }

  // 進塁する（または先の塁でアウトになる）
  let v0 = 0;
  let origin: P2 = lead;
  if (early) {
    // 打つ前から走っているので、そのまま先の塁へ
    v0 = 0.6;
  } else if (jump === 'GAMBLE') {
    // 打つ瞬間に合わせて、踏み出した勢いのまま走る
    v0 = 4;
  } else if (move.goSec !== undefined) {
    // 塁の近くで打球の処理を見て、一塁へ投げるのに合わせて走る
    const w = (move.waitM ?? 3) / Math.hypot(nextBag.x - bag.x, nextBag.z - bag.z);
    const off = { x: bag.x + (nextBag.x - bag.x) * w, z: bag.z + (nextBag.z - bag.z) * w };
    tl.hold(0.15, lead, faceHome.x, faceHome.z, 'LEAD');
    tl.jog(buildPath([lead, off]), 3.4, 'SHUFFLE');
    if (tl.endSec < move.goSec) tl.hold(move.goSec - tl.endSec, off, faceHome.x, faceHome.z, 'LEAD');
    origin = off;
    v0 = 0.6;
  } else if (jump === 'LEAD' && !ctx.isAirBall && ctx.outsBefore < 2) {
    // 二塁走者は、打球の方向を見て、行けると決めてから走る
    tl.hold(0.25, lead, faceHome.x, faceHome.z, 'LEAD');
    v0 = 1.2;
  } else if (jump === 'LEAD1' && !ctx.isAirBall) {
    // 一塁走者は、ゴロなら押し出されるので、転がったと見てすぐに走る
    tl.hold(ctx.outsBefore >= 2 ? 0.12 : 0.2, lead, faceHome.x, faceHome.z, 'LEAD');
    v0 = 1.2;
  } else if (jump && !ctx.isAirBall) {
    // ゴロと分かったところで走る
    tl.hold(0.1, lead, faceHome.x, faceHome.z, 'LEAD');
    v0 = 2.4;
  } else if (ctx.isAirBall && ctx.outsBefore < 2 && ctx.firstImpactSec > 0.9) {
    // 落ちるのを確かめてから走る
    // 抜けたと分かる当たりは、落ちる前に判断して走り出す
    // 落球は、捕りそこねたのを見てから走る
    const single = ctx.outcome === '1B' || ctx.outcome === 'FIELDERS_CHOICE';
    // 一塁走者は、外野の頭を越えそうな当たりでも、捕られれば戻らなければならない。二塁の近くまで出て、落ちると分かってから走る
    const deepFrom1 = from === 1 && (ctx.outcome === '2B' || ctx.outcome === '3B');
    const goSec = ctx.outcome === 'ERROR'
      ? ctx.interceptSec + 0.15
      : Math.min(ctx.firstImpactSec - 0.15, single ? Math.max(0.5, ctx.firstImpactSec * 0.3) : deepFrom1 ? Math.max(1.0, ctx.firstImpactSec - 0.6) : Math.max(1.0, ctx.firstImpactSec * 0.55));
    // 行けると分かったら、小走りの途中でも、そこから走り出す
    const halfM = deepFrom1 ? 10 : from === 1 ? 5 : 3;
    const creepM = Math.max(0.3, Math.min(halfM, (goSec - 0.25) * 3.4));
    const half = along(creepM);
    tl.hold(0.25, lead, faceHome.x, faceHome.z, 'LEAD');
    tl.jog(buildPath([lead, half]), 3.4, 'SHUFFLE');
    if (tl.endSec < goSec) {
      tl.hold(goSec - tl.endSec, half, faceHome.x, faceHome.z, 'LEAD');
    }
    origin = half;
    v0 = 1.2;
  } else {
    // 二死なら打つと同時に走る。無死・一死の二塁走者は、打球が抜けるのを見てから
    tl.hold(ctx.outsBefore >= 2 ? 0.16 : from === 2 ? 0.4 : 0.26, lead, faceHome.x, faceHome.z, 'LEAD');
    v0 = 0.6;
  }
  const path = buildBasePath(origin, from, move.to);
  const natural = tl.endSec + planSprint(path.length, go, 'STOP', undefined, v0).arriveSec;
  const ball = ctx.ballAtBase[move.to];
  // アウトになる走者は、送球より先には塁に着かない
  const arrive = move.out && ball !== undefined ? Math.max(natural, ball + 0.14) : natural;
  const style: StopStyle = move.out ? 'SLIDE' : arrivalStyle(move.to, arrive, ctx);
  tl.run(path, go, style, move.out ? arrive : undefined, v0);
  return finish();
}

/** 走者1人の動き。こぼれ球の間の進塁（steps）があれば、もともとの動きの続きにつなぐ */
export function planRunner(ctx: PlayRunContext, move: RunnerMoveInput): RunnerTimeline {
  const base = (to: number) => {
    const m = { ...move, to: to as RunnerMoveInput['to'] };
    return move.from === 0 ? planBatterRunner(ctx, m) : planBaseRunner(ctx, m);
  };
  const steps = [...(move.steps ?? [])];
  let tl: RunnerTimeline;
  if (ctx.isPitch) {
    const at = move.from === 0 ? { x: ctx.bats === 'L' ? 0.92 : -0.92, z: 0.18 } : leadPoint(move.from, move.speed);
    tl = new RunnerTimeline().hold(60, at, move.from === 0 ? 0 : -at.x, move.from === 0 ? -1 : -at.z, move.from === 0 ? 'STAND' : 'LEAD');
    tl.arriveSec = 0;
  } else {
    if (steps.length === 0) return base(move.to);
    tl = base(move.via ?? move.to);
    // 塁に着く前に「もう1つ行ける」と分かったら、止まらずに塁を回る
    if (move.via !== move.from && steps[0].goSec < tl.arriveSec - 0.2) {
      const direct = base(steps[0].to);
      if (steps[0].arriveSec === undefined || Math.abs(direct.arriveSec - steps[0].arriveSec) < 0.05) {
        tl = direct;
        steps.shift();
      }
    }
  }
  const go: RunnerSprintProfile = { ...buildRunnerSprintProfile(move.speed, move.accel, move.reaction, 'R'), tReact: 0 };
  for (const st of steps) {
    const goal = BASE_POINTS[st.to];
    const t = Math.max(st.goSec, tl.arriveSec + 0.02);
    const cur = tl.sample(t);
    const len = Math.hypot(goal.x - cur.x, goal.z - cur.z) || 1;
    const along = (cur.dirX * (goal.x - cur.x) + cur.dirZ * (goal.z - cur.z)) / len;
    let from: P2 = cur;
    let v0 = 0;
    if (cur.speedMps > 0.4 && along < 0.75) {
      from = tl.brakeAt(t, 0.45);
    } else {
      tl.cutAt(t);
      v0 = cur.speedMps > 0.4 ? cur.speedMps * along : 0;
    }
    const style: StopStyle = st.slide ? 'SLIDE' : st.to === 4 ? 'THROUGH' : 'STOP';
    tl.run(st.to === 1 && move.from === 0 ? buildBasePath(from, 0, 1) : linePath(from, goal), go, style, st.arriveSec, v0);
    const at = tl.arriveSec;
    const end = tl.sample(at - 0.01);
    const c = toCenter(goal);
    if (st.to === 4 && !st.slide) {
      tl.hold(30, tl.brakeAt(at - 0.002, 1.2), -0.4, -1, 'STAND');
    } else {
      if (st.slide) tl.hold(0.45, goal, end.dirX, end.dirZ, 'SLIDE');
      if (st.to === 4) {
        tl.jog(buildPath([goal, { x: 1.6, z: 3.4 }]), 1.8);
        tl.hold(30, { x: 1.6, z: 3.4 }, -0.4, -1, 'STAND');
      } else {
        tl.hold(30, goal, c.x, c.z, 'STAND');
      }
    }
    tl.arriveSec = at;
  }
  return tl;
}

/** 盗塁する走者が、投球の前にじわじわ広げておくリード (m)。二塁は押さえる野手が付いていないので大きく取れる */
export const STEAL_WALK_LEAD_M = { 1: 0.7, 2: 2.5, 3: 0 } as const;

/**
 * 盗塁。startSec に走り出し、走者の能力どおりの速さで塁に着く（着いた時刻を試合エンジンの判定に使う）。
 * 当てられなかったスクイズの三塁走者だけは、捕手が球を持って待つので、tagSec にタッチされる。
 */
export function planStealRunner(move: RunnerMoveInput, when: { startSec: number; walkM?: number } | { tagSec: number }): RunnerTimeline {
  const from = move.from as 1 | 2 | 3;
  const stance = leadPoint(from, move.speed);
  const goal = BASE_POINTS[move.to];
  const profile: RunnerSprintProfile = { ...buildRunnerSprintProfile(move.speed, move.accel, move.reaction, 'R'), tReact: 0 };
  const tl = new RunnerTimeline(-3);
  let lead: P2 = stance;
  const pace = from === 2 ? 3 : 1.6;
  const walk = 'startSec' in when ? (when.walkM ?? STEAL_WALK_LEAD_M[from]) / Math.hypot(goal.x - stance.x, goal.z - stance.z) : 0;
  if (walk > 0) lead = { x: stance.x + (goal.x - stance.x) * walk, z: stance.z + (goal.z - stance.z) * walk };
  const path = linePath(lead, goal);
  const start = 'startSec' in when
    ? when.startSec
    : Math.min(-0.95, Math.max(-1.75, when.tagSec + 0.12 - planSprint(path.length, profile, 'SLIDE').arriveSec));
  const walkSec = walk > 0 ? new RunnerTimeline(0).jog(buildPath([stance, lead]), pace, 'SHUFFLE').endSec : 0;
  tl.hold(start + 3 - walkSec, stance, -stance.x, -stance.z, 'LEAD');
  if (walk > 0) tl.jog(buildPath([stance, lead]), pace, 'SHUFFLE');
  tl.run(path, profile, 'SLIDE', 'startSec' in when ? undefined : when.tagSec + 0.12, walk > 0 ? pace : 0);
  const at = tl.arriveSec;
  const end = tl.sample(at - 0.01);
  tl.hold(0.6, goal, end.dirX, end.dirZ, 'SLIDE');
  const c = toCenter(goal);
  if (move.out) {
    const off = { x: goal.x + c.x * 0.4, z: goal.z + c.z * 0.4 };
    tl.jog(linePath(goal, off), 2.0);
    tl.hold(30, off, 0, 1, 'STAND');
  } else {
    tl.hold(30, goal, c.x, c.z, 'STAND');
  }
  tl.arriveSec = at;
  return tl;
}

// ---------------------------------------------------------------------------
// 送球の放物線
// ---------------------------------------------------------------------------

export interface P3 {
  x: number;
  y: number;
  z: number;
}

/** 重力だけを受ける放物線。水平方向は等速で、T 秒後にちょうど goal に着く */
export function throwParabola(origin: P3, goal: P3, T: number, t: number): P3 {
  const u = Math.max(0, Math.min(1, t / T));
  const s = u * T;
  return {
    x: origin.x + (goal.x - origin.x) * u,
    y: origin.y + ((goal.y - origin.y) / T + (GRAVITY * T) / 2) * s - (GRAVITY * s * s) / 2,
    z: origin.z + (goal.z - origin.z) * u,
  };
}

export interface ThrowScatterLite {
  sideM: number;
  vertM: number;
  isOneHop: boolean;
  isWildError?: boolean;
}

/** 送球の横ズレを塁の位置に反映した、実際の捕球点 */
export function scatteredGoal(origin: P3, ideal: P3, sc?: ThrowScatterLite): P3 {
  const dx = ideal.x - origin.x;
  const dz = ideal.z - origin.z;
  const len = Math.max(0.1, Math.hypot(dx, dz));
  let side = sc?.sideM ?? 0;
  if (sc?.isWildError && Math.abs(side) < 1.7) side = side >= 0 ? 1.7 : -1.7;
  let y = Math.max(0.16, ideal.y + (sc?.vertM ?? 0));
  if (sc?.isOneHop) y = 0.45;
  else if (sc?.isWildError) y = Math.max(y, 2.3);
  return { x: ideal.x + (-dz / len) * side, y, z: ideal.z + (dx / len) * side };
}

/** 送球中のボール位置。ワンバウンドは手前で一度地面に落ちて跳ねる */
export function throwPosition(
  origin: P3,
  goal: P3,
  T: number,
  t: number,
  isOneHop: boolean,
): { pos: P3; bounced: boolean } {
  if (!isOneHop) return { pos: throwParabola(origin, goal, T, t), bounced: false };
  const dist = Math.hypot(goal.x - origin.x, goal.z - origin.z);
  // 捕る人の 3〜6m 手前で弾む
  const split = Math.max(0.7, 1 - Math.min(6, Math.max(3, dist * 0.12)) / Math.max(8, dist));
  const spot: P3 = {
    x: origin.x + (goal.x - origin.x) * split,
    y: 0.04,
    z: origin.z + (goal.z - origin.z) * split,
  };
  const t1 = T * split;
  if (t <= t1) return { pos: throwParabola(origin, spot, t1, t), bounced: false };
  return { pos: throwParabola(spot, goal, T - t1, t - t1), bounced: true };
}
