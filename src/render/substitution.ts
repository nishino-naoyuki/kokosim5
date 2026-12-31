/** 選手交代の場面の段取り。だれが、いつ、どこを歩くかだけを決める（描くのは match3d.ts） */
export type SubKind = 'PITCHER' | 'PINCH_HIT' | 'PINCH_RUN' | 'FIELD' | 'SWAP';
/** DUGOUT ベンチから出る / MEET 入れ替わる所 / FACE 新しい投手の顔 */
export type SubShotId = 'DUGOUT' | 'MEET' | 'FACE';

export interface GroundPoint { x: number; z: number }
export interface SubMan {
  path: GroundPoint[];
  /** 歩き（走り）始める時刻 */
  go: number;
  mps: number;
}
export interface SubShot { id: SubShotId; sec: number; in?: SubMan; out?: SubMan; /** 手渡し・手を合わせる・素振りの時刻 */ actSec?: number; /** 入れ替えの、もう一方の守備位置を映す */ atOther?: boolean }

const lengthOf = (p: GroundPoint[]): number => p.slice(1).reduce((sum, b, i) => sum + Math.hypot(b.x - p[i].x, b.z - p[i].z), 0) || 1e-3;
const RAMP_SEC = 0.35;

/** 1コマで進める時間の上限（実際の秒） */
const MAX_STEP_SEC = 0.2;
/** 場面の時計。画面が隠れたり描画が詰まったりした間は進めず、続きから見せる（歩く途中を飛ばさない） */
export function sceneClock(rate: number): (nowMs: number) => { t: number; dt: number } {
  let prev: number | null = null;
  let t = 0;
  return (nowMs) => {
    const dt = prev === null ? 0 : Math.max(0, Math.min(MAX_STEP_SEC, (nowMs - prev) / 1000)) * rate;
    prev = nowMs;
    t += dt;
    return { t, dt: Math.min(0.1, Math.max(1e-3, dt)) };
  };
}

/** path を歩き終えるまでの秒 */
export const travelSec = (path: GroundPoint[], mps: number): number => lengthOf(path) / mps + RAMP_SEC;

/** 走り出しと止まり際を滑らかにした、道に沿う移動。s は歩き始めてからの秒 */
export function travel(path: GroundPoint[], mps: number, s: number): GroundPoint & { v: number; dx: number; dz: number } {
  const d = lengthOf(path);
  const T = travelSec(path, mps);
  const ramp = Math.min(RAMP_SEC, T / 2);
  const top = d / (T - ramp);
  const u = Math.max(0, Math.min(T, s));
  const v = u < ramp ? (top * u) / ramp : u > T - ramp ? (top * (T - u)) / ramp : top;
  const go = u < ramp ? (v * u) / 2 : u > T - ramp ? d - (v * (T - u)) / 2 : top * (u - ramp / 2);
  let i = 0;
  let left = go;
  let len = lengthOf(path.slice(0, 2));
  while (i < path.length - 2 && left > len) {
    left -= len;
    i++;
    len = lengthOf(path.slice(i, i + 2));
  }
  const [a, b] = [path[i], path[i + 1]];
  return { x: a.x + ((b.x - a.x) * left) / len, z: a.z + ((b.z - a.z) * left) / len, v, dx: b.x - a.x, dz: b.z - a.z };
}

const IN_MPS: Record<SubKind, number> = { PITCHER: 4.6, PINCH_HIT: 2.4, PINCH_RUN: 5.6, FIELD: 5.8, SWAP: 5.2 };
const OUT_MPS: Record<SubKind, number> = { PITCHER: 2.6, PINCH_HIT: 2.2, PINCH_RUN: 4, FIELD: 4.4, SWAP: 5.2 };

export interface SubPlaces {
  /** ベンチの中と、出口 */
  inside: GroundPoint;
  door: GroundPoint;
  /** 入れ替わる所（マウンド・打席の手前・塁・守備位置） */
  spot: GroundPoint;
  /** 守備位置の入れ替えで、相手の選手がいた所 */
  other?: GroundPoint;
}

/** 場面の組み立て。続けて何人も代わるとき（brief）は、ベンチから出るところを省く */
export function planSubstitution(kind: SubKind, at: SubPlaces, brief = false): SubShot[] {
  const { inside, door, spot } = at;
  const d = Math.hypot(door.x - spot.x, door.z - spot.z) || 1;
  const dir = { x: (door.x - spot.x) / d, z: (door.z - spot.z) / d };
  /** 入れ替わる所から、ベンチのほうへ m、横へ s 離れた所 */
  const off = (m: number, s = 0): GroundPoint => ({ x: spot.x + dir.x * m - dir.z * s, z: spot.z + dir.z * m + dir.x * s });
  const [inMps, outMps] = [IN_MPS[kind], OUT_MPS[kind]];
  if (kind === 'SWAP') {
    // 1人ずつ、新しい守備位置に着くところを見せる
    const other = at.other ?? off(8);
    const far = Math.hypot(other.x - spot.x, other.z - spot.z) || 1;
    const k = Math.min(1, 5.5 / far);
    const near = (a: GroundPoint, b: GroundPoint): GroundPoint => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k });
    const run = (path: GroundPoint[]): SubMan => ({ path, go: 0, mps: inMps });
    return [
      { id: 'MEET', sec: 2.4, in: run([near(spot, other), spot]) },
      { id: 'MEET', sec: 2.4, out: run([near(other, spot), other]), atOther: true },
    ];
  }
  const shots: SubShot[] = [];
  if (!brief) {
    shots.push({
      id: 'DUGOUT', sec: 2,
      in: { path: [inside, door, off(Math.max(1, d - 14))], go: 0.15, mps: inMps },
      // 代打は、下がる打者とすれ違う
      out: kind === 'PINCH_HIT' ? { path: [off(d - 6.5, 1), off(d - 0.3, 0.9)], go: 0, mps: outMps } : undefined,
    });
  }
  if (kind === 'PITCHER') {
    const from = [off(7), off(1.15)];
    const met = 0.1 + travelSec(from, inMps);
    shots.push({ id: 'MEET', sec: met + 2, actSec: met + 0.45, in: { path: from, go: 0.1, mps: inMps }, out: { path: [spot, off(0.3, 1.5), off(8, 1.5)], go: met + 0.95, mps: outMps } });
    shots.push({ id: 'FACE', sec: 2 });
  } else if (kind === 'PINCH_HIT') {
    shots.push({ id: 'MEET', sec: 2.7, actSec: 0.5 });
  } else if (kind === 'PINCH_RUN') {
    const from = [off(7.5), off(0.9)];
    const met = 0.1 + travelSec(from, inMps);
    shots.push({ id: 'MEET', sec: met + 1.9, actSec: met + 0.45, in: { path: from, go: 0.1, mps: inMps }, out: { path: [spot, off(0.3, 1.3), off(9, 1.3)], go: met + 0.9, mps: outMps } });
  } else {
    const from = [off(9), spot];
    shots.push({ id: 'MEET', sec: 0.1 + travelSec(from, inMps) + 1.1, in: { path: from, go: 0.1, mps: inMps }, out: { path: [off(0.6, 0.9), off(10, 0.9)], go: 0.35, mps: outMps } });
  }
  return shots;
}

/** 速さの設定に合わせた、場面の早回し。2倍までは実際の時間で見せる（札の名前を読めるように） */
export const subRate = (playbackSpeed: number): number => Math.min(3, Math.max(1, playbackSpeed / 2));
