import type { AnimatedFielder3D } from '../fielderRig';
import { roundedPath, type Walk } from '../openingPlan';
import type { P2 } from '../playDirector';
import { pose, STAND } from './actors';
import { ease, mix } from './stage';

/** 歩く道と、足を着く所。s は道の始まりからの長さ、y は床の高さ。左右の足を代わるがわる着く */
export interface Strides {
  path: P2[];
  /** path の各点までの長さ */
  len: number[];
  feet: { s: number; y: number }[];
}
/** 1歩の長さ（m）と、かかる秒。ふつうに歩く速さ（1.3m/秒） */
const STEP_M = 0.64;
export const STEP_SEC = 0.5;

export interface Stairs {
  /** 上り始めの、道の長さ */
  from: number;
  steps: number;
  treadM: number;
  riseM: number;
}

/** 平らな所は同じ歩幅で、階段は1段に1歩ずつ。最後は両足をそろえる */
export function planStrides(knots: P2[], radius: number[], stairs?: Stairs): Strides {
  const path = roundedPath(knots, radius);
  const len: Walk['t'] = [0];
  for (let i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
  const total = len[len.length - 1];
  const feet: Strides['feet'] = [];
  const flat = (a: number, b: number, y: number) => {
    const n = Math.max(1, Math.round((b - a) / STEP_M));
    for (let i = 0; i <= n; i++) feet.push({ s: mix(a, b, i / n), y });
  };
  if (!stairs) flat(0, total, 0);
  else {
    flat(0, stairs.from - 0.2, 0);
    // いちばん上の段は、上の床
    for (let i = 1; i < stairs.steps; i++) feet.push({ s: stairs.from + (i - 0.5) * stairs.treadM, y: i * stairs.riseM });
    flat(stairs.from + (stairs.steps - 1) * stairs.treadM + 0.3, total, stairs.steps * stairs.riseM);
  }
  feet.push({ ...feet[feet.length - 1] });
  return { path, len, feet };
}
/** 歩数（足を運ぶ回数） */
export const strideCount = (w: Strides): number => w.feet.length - 2;

function pointAt(w: Strides, s: number): P2 & { yaw: number } {
  let i = 1;
  while (i < w.len.length - 1 && w.len[i] < s) i++;
  const [a, b] = [w.path[i - 1], w.path[i]];
  const u = Math.max(0, Math.min(1, (s - w.len[i - 1]) / Math.max(1e-6, w.len[i] - w.len[i - 1])));
  return { x: mix(a.x, b.x, u), z: mix(a.z, b.z, u), yaw: Math.atan2(b.x - a.x, b.z - a.z) };
}

export interface StrideFoot { s: number; y: number; /** 浮いていれば true */ air: boolean; roll: number }
export interface StrideSample { x: number; y: number; z: number; yaw: number; s: number; feet: [StrideFoot, StrideFoot] }
/** k 歩目（小数は途中）の、体と両足の場所。着いている足は動かない */
export function strideAt(w: Strides, k: number): StrideSample {
  const c = Math.max(0, Math.min(strideCount(w), k));
  const i = Math.min(strideCount(w) - 1, Math.floor(c));
  const u = c - i;
  const [a, b, d] = [w.feet[i], w.feet[i + 1], w.feet[i + 2]];
  const s = mix((a.s + b.s) / 2, (b.s + d.s) / 2, u);
  const y = mix((a.y + b.y) / 2, (b.y + d.y) / 2, ease(u));
  const rise = d.y - a.y;
  // 階段では、先に足を上げてから前へ出す
  const swing: StrideFoot = {
    s: mix(a.s, d.s, rise > 0.01 ? ease((u - 0.12) / 0.88) : ease(u)),
    y: mix(a.y, d.y, ease(rise > 0.01 ? u / 0.55 : u)) + (rise > 0.01 ? 0.05 : 0.07) * Math.sin(Math.PI * u), air: u > 0 && u < 1, roll: 0.24 * Math.sin(Math.PI * 2 * u),
  };
  const stance: StrideFoot = { s: b.s, y: b.y, air: false, roll: 0 };
  return { ...pointAt(w, s), y, s, feet: i % 2 ? [stance, swing] : [swing, stance] };
}

/** k 歩目の姿にする。体を起こし、腕は自然に下ろして、足と逆に振る */
export function walkStrides(f: AnimatedFielder3D, w: Strides, k: number): StrideSample {
  const at = strideAt(w, k);
  const b = f.bones;
  const { hipDrop, thigh, shin, sole } = b.legLens!;
  const full = thigh + shin;
  pose(f, { ...STAND, spine: 0.03 + 0.05 * Math.max(0, Math.min(1, (at.feet[0].y + at.feet[1].y) / 2 - at.y + 0.1)), r: [0.02, 0, 0.1, -0.24], l: [0.02, 0, 0.1, -0.24] });
  f.group.position.set(at.x, at.y, at.z);
  f.group.rotation.y = at.yaw;
  const rel = at.feet.map((q) => ({ ahead: q.s - at.s, up: q.y - at.y, roll: q.roll }));
  // 両足が届く高さまで、腰を下げる
  const hip = Math.min(full - 0.008, ...rel.map((q) => q.up + Math.sqrt(Math.max(0.2, (full - 0.004) ** 2 - q.ahead ** 2))));
  b.pelvisBone.position.set(0, hipDrop + hip + sole, 0);
  rel.forEach((q, i) => {
    const drop = hip - q.up;
    const d = Math.min(full - 0.001, Math.hypot(q.ahead, drop));
    const inner = Math.acos((thigh ** 2 + d * d - shin ** 2) / (2 * thigh * d));
    const h = Math.atan2(-q.ahead, drop) - inner;
    const n = Math.PI - Math.acos((thigh ** 2 + shin ** 2 - d * d) / (2 * thigh * shin));
    const [hipBone, knee, ankle, side] = i ? [b.rHipBone, b.rKneeBone, b.rAnkleBone, 1] : [b.lHipBone, b.lKneeBone, b.lAnkleBone, -1];
    hipBone.rotation.set(h, 0, 0.04 * side);
    knee.rotation.set(n, 0, 0);
    ankle.rotation.set(-h - n + q.roll, 0, 0);
  });
  const swing = Math.max(-0.42, Math.min(0.42, 0.62 * (rel[0].ahead - rel[1].ahead)));
  b.lShoulderBone.rotation.x += swing;
  b.rShoulderBone.rotation.x -= swing;
  return at;
}
