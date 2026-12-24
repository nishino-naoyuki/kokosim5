import { DEFAULT_TRACK_M, GROUND_PROFILES, type GroundProfile } from './groundProfile';
import { computeStadiumBoundaryMetrics, fenceDistance, foulWallAt, type StadiumBoundaryMetrics, type StadiumSpec } from './stadium';
import { getStadiumLook } from './stadiumLook';

/**
 * グラウンドのどこが土かを決める、ただ1つの式。描画・打球のはね方・土煙が同じものを使う。
 * どの関数も、境目までの距離 m を返す（内側が負）。
 */
const HALF = Math.SQRT1_2;
const BASE = 27.431;
const MOUND_Z = -18.44;
/** 土の内野の球場で、ファウルグラウンドの土が続く、ライン沿いの長さ m */
export const FOUL_DIRT_REACH_M = 34;

export const groundProfileOf = (spec: StadiumSpec): GroundProfile | undefined => GROUND_PROFILES[spec.name];

const circle = (x: number, z: number, cx: number, cz: number, r: number) => Math.hypot(x - cx, z - cz) - r;

/** 角を丸めた max */
function roundMax(a: number, b: number, r: number): number {
  const [u, v] = [Math.max(a + r, 0), Math.max(b + r, 0)];
  return Math.min(Math.max(a + r, b + r), 0) + Math.hypot(u, v) - r;
}

/** 内野とファウルゾーンの土（壁ぎわの帯は含まない） */
export function infieldDirtDistance(spec: StadiumSpec, x: number, z: number): number {
  const shape = groundProfileOf(spec)?.infield;
  // 一塁線・三塁線からの距離（ファウル側が正）
  const [pr, pl] = [(x + z) * HALF, (-x + z) * HALF];
  const p = Math.max(pr, pl);
  const s = (Math.abs(x) - z) * HALF;
  const mound = circle(x, z, 0, MOUND_Z, 3.05);
  if (shape?.k === 'EGG') {
    const lines = roundMax(pr - shape.side, pl - shape.side, shape.apex);
    return roundMax(circle(x, z, 0, shape.centerZ, shape.radius), lines, shape.mix);
  }
  const diag = BASE * HALF;
  const bases = (r: number) => Math.min(circle(Math.abs(x), z, diag, -diag, r), circle(x, z, 0, -2 * diag, r));
  if (shape?.k === 'SKIN') {
    const arc = Math.max(circle(x, z, 0, MOUND_Z, shape.radius), p - shape.apron);
    // 塁線の内側の四角い芝。塁のまわりは丸く土が食い込む
    const half = BASE / 2 - shape.path;
    const grass = Math.max(Math.abs(-pr - BASE / 2), Math.abs(-pl - BASE / 2)) - half;
    return Math.min(Math.max(arc, -grass), bases(3.96), circle(x, z, 0, 0.2, shape.home), mound);
  }
  if (shape?.k === 'CUTOUT') {
    // 塁のまわりは、塁線の外に少しだけ出る
    return Math.min(Math.max(bases(shape.base), p - 1.2), circle(x, z, 0, 0.2, shape.home), mound);
  }
  const home = circle(x, z, 0, 0.2, 4.3);
  if ((spec.infieldSurface ?? 'DIRT') === 'DIRT') {
    const oval = (Math.hypot(x / 24.8, (z + 18.5) / 23) - 1) * 23;
    const foul = getStadiumLook(spec) ? Math.max(-(Math.abs(x) + z) * HALF, s - FOUL_DIRT_REACH_M) : Infinity;
    return Math.min(oval, home, foul);
  }
  // 塁間の走路
  const alongLine = Math.max(Math.abs(p) - 0.78, s - BASE, -s);
  const alongBack = Math.max(Math.abs(Math.min(pr, pl) + BASE) - 0.78, p, -p - BASE);
  return Math.min(home, bases(3.15), mound, alongLine, alongBack);
}

/** 壁ぎわの土の帯。ない球場では Infinity */
function trackDistance(spec: StadiumSpec, x: number, z: number, bm: StadiumBoundaryMetrics): number {
  const t = groundProfileOf(spec)?.track ?? { out: DEFAULT_TRACK_M, side: 0, back: 0, turf: false };
  if (t.turf) return Infinity;
  const r = Math.hypot(x, z);
  const phi = Math.atan2(x, -z);
  let d = Infinity;
  if (t.out > 0 && phi >= bm.outfieldMinPhi && phi <= bm.outfieldMaxPhi) {
    d = fenceDistance(spec, Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi))) - t.out - r;
  }
  const s = (Math.abs(x) - z) * HALF;
  if (s >= bm.sideWallStartS) {
    if (t.side > 0) d = Math.min(d, foulWallAt(bm, x < 0 ? -1 : 1, s) - t.side - (Math.abs(x) + z) * HALF);
  } else if (t.back > 0) {
    d = Math.min(d, bm.backstopRadius - t.back - r);
  }
  return d;
}

function penDistance(spec: StadiumSpec, x: number, z: number): number {
  const pen = groundProfileOf(spec)?.pens;
  if (!pen) return Infinity;
  const [s, p] = [(Math.abs(x) - z) * HALF, (Math.abs(x) + z) * HALF];
  return Math.max(pen[0] - s, s - pen[1], pen[2] - p, p - pen[3]);
}

/** 土の上か。学校とレア球場は、壁ぎわの帯を芝として扱う従来の決まりのまま */
export function isOnDirt(spec: StadiumSpec, x: number, z: number): boolean {
  if (!getStadiumLook(spec)) {
    if ((spec.infieldSurface ?? 'DIRT') === 'DIRT') return infieldDirtDistance(spec, x, z) <= 0;
    return Math.hypot(x, z - 0.2) <= 4.3 || Math.hypot(x, z - MOUND_Z) <= 3.0;
  }
  if (infieldDirtDistance(spec, x, z) <= 0 || penDistance(spec, x, z) <= 0) return true;
  // 帯があるのは、壁ぎわだけ
  return trackDistance(spec, x, z, computeStadiumBoundaryMetrics(spec)) <= 0;
}

/** 内野の土と投球練習場（描画用に1枚にまとめたもの） */
export const paintedDirtDistance = (spec: StadiumSpec, x: number, z: number) =>
  Math.min(infieldDirtDistance(spec, x, z), penDistance(spec, x, z));
