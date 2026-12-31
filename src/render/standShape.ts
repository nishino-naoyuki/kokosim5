import { planEdge, planFloorAt } from './planShape';
import { backWallNear, backWallPoint, computeStadiumBoundaryMetrics, fenceDistance, foulWallAt, type StadiumBoundaryMetrics, type StadiumSpec } from './stadium';
import { outFrontY } from './stadiumFence';
import { getStadiumLook } from './stadiumLook';
import type { OutTier, StadiumLook } from './stadiumLookKit';

/**
 * 客席の斜面の形。描画・観客席カメラ・打球の着弾が、同じ式を使う。
 * d＝壁・フェンスからの奥行き m、u＝側壁に沿う位置（0＝バックネット側、1＝ポール）
 */

/** 甲子園のバックスクリーン。half・widen＝本塁から見た半分の幅（奥へ広がる）、box＝背景の黒い箱の上端、deck＝その後ろの通路の高さ m */
export const KOSHIEN_SCREEN = { half: 10.4, widen: 0.171, box: 6.8, deck: 8.8 } as const;

/** 甲子園の中堅は席でなく、箱と通路。その上なら高さ、外なら null */
function koshienScreenFloor(spec: StadiumSpec, look: StadiumLook, x: number, z: number): number | null {
  const d = -z - spec.center;
  if (look.board.shape !== 'KOSHIEN' || d < 0 || Math.abs(x) > KOSHIEN_SCREEN.half + d * KOSHIEN_SCREEN.widen) return null;
  return d < 3.4 ? spec.fenceHeight + 0.3 : d < 9.4 ? KOSHIEN_SCREEN.box : KOSHIEN_SCREEN.deck;
}

export function outDepthOf(look: StadiumLook, left: boolean): number {
  const d = look.outDepth ?? { STAND: 19, BENCH: 12, BERM: 15, NONE: 3 }[look.outfield];
  return typeof d === 'number' ? d : d[left ? 0 : 1];
}

// ---------------------------------------------------------------------------
// 外周を実測した球場。壁の上の点から、グラウンドの中ほどを中心に外へ伸ばした線の上に席を並べる
// ---------------------------------------------------------------------------
export const RING_CENTER_Z = -55;
const RING_STEPS = 1440;

export type SeatZone = 'BACK' | 'LEFT' | 'RIGHT' | 'OUT';

interface Ring {
  /** 中心から見た方角ごとの、外周までの距離 */
  outer: Float32Array;
  /** 本塁から見た方角（度）ごとの、外周までの距離 */
  home: Float32Array;
  /** 中心から見た方角ごとの、壁の区画と位置 */
  wall: { zone: SeatZone; u: number; r: number }[];
}

const rings = new WeakMap<StadiumLook, Ring>();

/** 壁の上の点。u＝その区画の左の端から右の端（側壁は、本塁側からポール側） */
export function wallPoint(spec: StadiumSpec, bm: StadiumBoundaryMetrics, zone: SeatZone, u: number): { x: number; z: number } {
  if (zone === 'BACK') {
    if (bm.back) return backWallPoint(bm, u);
    const s = bm.sideWallStartS;
    const p = foulWallAt(bm, 1, s);
    const a = (u * 2 - 1) * Math.atan2(s + p, -s + p);
    return { x: bm.backstopRadius * Math.sin(a), z: bm.backstopRadius * Math.cos(a) };
  }
  if (zone === 'OUT') {
    const [lo, hi] = outEnds(bm, 0);
    const phi = lo + (hi - lo) * u;
    const r = fenceDistance(spec, Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi)));
    return { x: r * Math.sin(phi), z: -r * Math.cos(phi) };
  }
  const sign = zone === 'LEFT' ? -1 : 1;
  const [s0, s1] = sideSpan(bm, sign, 0);
  const s = s0 + (s1 - s0) * u;
  const p = foulWallAt(bm, sign, s);
  return { x: sign * (s + p) * Math.SQRT1_2, z: (-s + p) * Math.SQRT1_2 };
}

/** 中心から見た方角を、表の番号にする */
const ringIndex = (x: number, z: number) => ((Math.atan2(x, -(z - RING_CENTER_Z)) / (Math.PI * 2) + 1) % 1) * RING_STEPS;

function ringOf(spec: StadiumSpec, look: StadiumLook): Ring {
  const known = rings.get(look);
  if (known) return known;
  const pts = look.outline!.map(([deg, r]) => ({ x: r * Math.sin((deg * Math.PI) / 180), z: -r * Math.cos((deg * Math.PI) / 180) }));
  // 中心 (0, cz) から方角 a へ伸ばした線が、外周の折れ線とぶつかるまでの距離
  const cast = (a: number, cz: number) => {
    const [dx, dz] = [Math.sin(a), -Math.cos(a)];
    let best = 0;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      const [ex, ez] = [q.x - p.x, q.z - p.z];
      const det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-9) return;
      const [px, pz] = [p.x, p.z - cz];
      const t = (px * ez - pz * ex) / det;
      const k = (px * dz - pz * dx) / det;
      if (t > best && k >= -1e-6 && k <= 1 + 1e-6) best = t;
    });
    return best;
  };
  const outer = Float32Array.from({ length: RING_STEPS + 1 }, (_, i) => cast((i / RING_STEPS) * Math.PI * 2, RING_CENTER_Z));
  const home = Float32Array.from({ length: 361 }, (_, i) => cast((i * Math.PI) / 180, 0));
  const wall: Ring['wall'] = new Array(RING_STEPS);
  const bm = computeStadiumBoundaryMetrics(spec);
  for (const zone of ['BACK', 'LEFT', 'RIGHT', 'OUT'] as const) for (let i = 0; i <= 2400; i++) {
    const p = wallPoint(spec, bm, zone, i / 2400);
    wall[Math.round(ringIndex(p.x, p.z)) % RING_STEPS] = { zone, u: i / 2400, r: Math.hypot(p.x, p.z - RING_CENTER_Z) };
  }
  for (let k = 0; k < 2; k++) for (let i = 0; i < RING_STEPS; i++) wall[i] ??= wall[(i + RING_STEPS - 1) % RING_STEPS];
  const ring = { outer, home, wall };
  rings.set(look, ring);
  return ring;
}

/** 本塁から見た方角（度）の、外周までの距離 */
export function outlineRadius(spec: StadiumSpec, look: StadiumLook, deg: number): number {
  if (look.plan) return planEdge(spec, look, deg);
  const a = ((deg % 360) + 360) % 360;
  const [i, t] = [Math.floor(a), a % 1];
  const { home } = ringOf(spec, look);
  return home[i] * (1 - t) + home[Math.min(360, i + 1)] * t;
}

/** その区画の、壁から外周までに当てる奥行き（席の高さの式で使う目盛り） */
function ringDepth(look: StadiumLook, zone: SeatZone, u: number): number {
  if (zone !== 'OUT') return look.depth;
  const wrap = look.alps?.wrap ?? 0;
  if (u < wrap || u > 1 - wrap) return look.depth;
  const left = u < 0.5;
  const tiers = (look.outTiers ?? []).filter((t) => t.side !== (left ? 1 : -1));
  return Math.max(outDepthOf(look, left), ...tiers.map((t) => t.d + t.depth));
}

/** 外周を実測した球場の、席の位置 */
export function ringPoint(spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook, zone: SeatZone, u: number, d: number): { x: number; z: number } {
  const p = wallPoint(spec, bm, zone, u);
  const { outer } = ringOf(spec, look);
  const i = ringIndex(p.x, p.z);
  const k = Math.floor(i);
  const ro = outer[k] + (outer[k + 1] - outer[k]) * (i - k);
  const rw = Math.hypot(p.x, p.z - RING_CENTER_Z);
  const m = 1 + (((ro - rw) / rw) * d) / ringDepth(look, zone, u);
  return { x: p.x * m, z: RING_CENTER_Z + (p.z - RING_CENTER_Z) * m };
}

function ringFloorAt(spec: StadiumSpec, look: StadiumLook, x: number, z: number): number {
  const screen = koshienScreenFloor(spec, look, x, z);
  if (screen !== null) return screen;
  const { outer, wall } = ringOf(spec, look);
  const i = Math.round(ringIndex(x, z)) % RING_STEPS;
  const { zone, u, r } = wall[i];
  const t = Math.max(0, (Math.hypot(x, z - RING_CENTER_Z) - r) / (outer[i] - r));
  if (t > 1) return 0;
  const d = t * ringDepth(look, zone, u);
  const bm = computeStadiumBoundaryMetrics(spec);
  if (zone === 'BACK') return backStandY(bm, look, d);
  if (zone !== 'OUT') {
    const sign = zone === 'LEFT' ? -1 : 1;
    const upper = u >= WRAP_FROM ? tierFloor(spec, look, sign, 45, d) : null;
    return upper ?? sideStandY(spec, bm, look, sign, u, d);
  }
  const [lo, hi] = outEnds(bm, 0);
  const deg = ((lo + (hi - lo) * u) * 180) / Math.PI;
  const upper = tierFloor(spec, look, deg < 0 ? -1 : 1, Math.abs(deg), d);
  if (upper !== null) return upper;
  const wrap = look.alps?.wrap ?? 0;
  if (u >= wrap && u <= 1 - wrap && d > outDepthOf(look, deg < 0)) return 0;
  return outSurfaceY(spec, look, u, d);
}

/** 外野席の両端の方角（rad）。奥へ行くほど、ポールの外へ広がる */
export function outEnds(bm: StadiumBoundaryMetrics, d: number): [number, number] {
  const end = (sign: -1 | 1) => {
    const [, s] = sideSpan(bm, sign, d);
    const p = bm.poleGaps[sign < 0 ? 0 : 1] + d;
    return Math.atan2(sign * (s + p), s - p);
  };
  return [end(-1), end(1)];
}

/** 外野席の面の高さ。u＝左の端から右の端まで。アルプススタンドが回り込む両端は、その高さになる */
export function outSurfaceY(spec: StadiumSpec, look: StadiumLook, u: number, d: number): number {
  const wrap = look.alps?.wrap ?? 0;
  if (u >= wrap && u <= 1 - wrap) return outStandY(spec, look, d);
  return Math.max(outFrontY(spec), 1.45 + d * look.alps!.slope);
}

/** 外野席の外側の端まで（芝生席は裏の斜面を含む） */
export function outEdgeOf(look: StadiumLook, left: boolean): number {
  const tiers = (look.outTiers ?? []).filter((t) => t.side !== (left ? 1 : -1));
  return Math.max(outDepthOf(look, left) + (look.outfield === 'BERM' ? 7.5 : 1.5), ...tiers.map((t) => t.d + t.depth + 1.5));
}

/** ポールを回って内野側へ続く上の階が、側壁のどこから始まるか */
export const WRAP_FROM = 0.72;

/** 外野席の上の階の、奥行き d（壁から）での高さ。d がその階の手前なら、いちばん前の高さ */
export function outTierY(spec: StadiumSpec, look: StadiumLook, t: OutTier, d: number): number {
  return outTierBase(spec, look, t) + t.up + Math.max(0, Math.min(t.depth, d - t.d)) * t.slope;
}

/** 上の階のすぐ下にある面の高さ（段差の壁の下端） */
export function outTierBase(spec: StadiumSpec, look: StadiumLook, t: OutTier): number {
  const tiers = look.outTiers!;
  const below = tiers.slice(0, tiers.indexOf(t)).reverse().find((b) => b.d < t.d && (b.side ?? t.side) === t.side && b.from <= t.from && b.to >= t.to);
  return below ? outTierY(spec, look, below, t.d) : outStandY(spec, look, t.d);
}

/** その場所にある、いちばん上の階の高さ。上の階が無ければ null。deg＝中堅から測った角度の大きさ */
function tierFloor(spec: StadiumSpec, look: StadiumLook, sign: -1 | 1, deg: number, d: number): number | null {
  const t = [...(look.outTiers ?? [])].reverse().find((q) => (q.side ?? sign) === sign && deg >= q.from && (deg <= q.to || q.to >= 45) && d >= q.d && d <= q.d + q.depth);
  return t ? outTierY(spec, look, t, d) : null;
}

export function outStandY(spec: StadiumSpec, look: StadiumLook, d: number): number {
  if (look.outfield === 'NONE') return 0.02;
  const slope = look.outSlope ?? { STAND: 0.448, BENCH: 0.34, BERM: 0.17 }[look.outfield];
  return outFrontY(spec) + Math.max(0, d - 0.35) * slope;
}

function rakeY(look: StadiumLook, d: number): number {
  const [low, high, fold] = look.rake ?? [0.66, 0.66, 0];
  const base = d <= fold ? d * low : fold * low + (d - fold) * high;
  return base + (look.tier && d > look.tier.d ? look.tier.step : 0);
}

/** 側壁のすぐ後ろの、いちばん前の席の床の高さ m */
export const FRONT_FLOOR = 1.45;

/**
 * 本塁の後ろの席の、いちばん前の段がある奥行き m。
 * 段の高さは一・三塁側とそろえ、後ろの壁（1.35m より高い）に隠れる段だけを省く
 */
export function backFront(bm: StadiumBoundaryMetrics, slope: number): number {
  return Math.max(0, (bm.backstopWallHeight + 0.05 - FRONT_FLOOR) / slope);
}

export function backStandY(bm: StadiumBoundaryMetrics, look: StadiumLook, d: number): number {
  // なめらかにつながる壁の球場は、一・三塁側の席と同じ高さの段が、本塁の後ろまで続く
  if (bm.back) return Math.max(bm.backstopWallHeight + 0.05, FRONT_FLOOR + rakeY(look, d));
  return bm.backstopWallHeight + 0.05 + rakeY(look, d) * 1.05;
}

/** その方角の外野席の、いちばん上の高さ（看板の帯を載せる） */
export function standTop(spec: StadiumSpec, look: StadiumLook, sign: -1 | 1, deg: number): number {
  const t = [...(look.outTiers ?? [])].reverse().find((q) => (q.side ?? sign) === sign && deg >= q.from && (deg <= q.to || q.to >= 45));
  return t ? outTierY(spec, look, t, t.d + t.depth) : outStandY(spec, look, outDepthOf(look, sign < 0));
}

/** 内野席が外野ポールまで続くか */
export function reachesPole(bm: StadiumBoundaryMetrics, look: StadiumLook, sign: -1 | 1): boolean {
  return look.reach >= (sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS) - bm.sideWallStartS - 6;
}

/** 奥行き d の線が、バックネット裏・外野席とぶつかる位置 */
export function sideSpan(bm: StadiumBoundaryMetrics, sign: -1 | 1, d: number): [number, number] {
  const p = bm.foulWallOffset + d;
  const q = bm.poleGaps[sign < 0 ? 0 : 1] + d;
  const start = bm.foulLine || bm.back ? bm.sideWallStartS : Math.sqrt(Math.max(0, (bm.backstopRadius + d) ** 2 - p * p));
  const line = sign < 0 ? bm.leftLineLen : bm.rightLineLen;
  return [start, Math.sqrt(Math.max((start + 4) ** 2, (line + d) ** 2 - q * q))];
}

/** 内野席がポールまで続く球場で、外野席と同じ高さの席に変わる所（側壁に沿う位置） */
export const POLE_STAND_FROM = 0.72;

export function sideStandY(spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook, sign: -1 | 1, u: number, d: number): number {
  const length = (sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS) - bm.sideWallStartS;
  // 外周を実測した球場では、内野席と外野席の奥行きの目盛りをそろえる
  const out = outStandY(spec, look, look.outline ? (d * outDepthOf(look, sign < 0)) / look.depth : d);
  if (!reachesPole(bm, look, sign) && u > look.reach / length + 1e-6) {
    // 内野席の先は、側壁の高さから始まる低い芝生席（客席のない球場では地面）
    if (look.outfield === 'NONE') return out;
    const k = Math.max(0, Math.min(1, (u - 0.86) / 0.14));
    return (1.45 + d * 0.17) * (1 - k) + out * k;
  }
  if (bm.back) {
    // 外野席につながる所は別の建物。段は途中で曲げず、それぞれの高さで水平に続ける
    return u >= POLE_STAND_FROM && reachesPole(bm, look, sign) ? out : FRONT_FLOOR + rakeY(look, d);
  }
  const near = Math.max(0, 1 - u / 0.1);
  // 外野席の高さへ寄せる。アルプススタンドは、同じ傾きのままポールを越える
  const far = look.alps ? 0 : Math.max(0, Math.min(1, (u - 0.78) / 0.22));
  const alps = look.alps && bm.sideWallStartS + u * length >= look.alps.from - 1e-6;
  const mid = 1.45 + (alps ? d * look.alps!.slope : rakeY(look, d));
  return (mid * (1 - near) + backStandY(bm, look, d) * near) * (1 - far) + out * far;
}

/** 側壁の後ろの席の奥行き */
export function sideDepthOf(bm: StadiumBoundaryMetrics, look: StadiumLook, sign: -1 | 1, u: number): number {
  const length = (sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS) - bm.sideWallStartS;
  if (reachesPole(bm, look, sign)) return look.outline || look.alps || u < 0.72 ? look.depth : Math.min(look.depth, outDepthOf(look, sign < 0));
  return u < look.reach / length ? look.depth : outDepthOf(look, sign < 0);
}

/** 学校の球場の、一・三塁側の芝の土手。u＝側壁に沿う位置 */
export function schoolBank(bm: StadiumBoundaryMetrics, sign: -1 | 1, u: number): { d0: number; d1: number; back: number; y: (d: number) => number } {
  const s = bm.sideWallStartS + ((sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS) - bm.sideWallStartS) * u;
  const taper = Math.max(0, Math.min(1, (u - 0.78) / 0.22));
  // ダグアウトの後ろは、屋根の高さから始まる
  const dugout = Math.max(0, Math.min(1, (s - 9.2) / 1.4, (26.8 - s) / 1.4));
  const d0 = 0.25 + dugout * 2.55 + taper * 0.1;
  return { d0, d1: 10.5 - taper * 2.5, back: 4.5, y: (d) => 0.25 + dugout * 2.25 + Math.max(0, d - d0) * 0.34 };
}

function schoolFloorAt(spec: StadiumSpec, x: number, z: number): number {
  const bm = computeStadiumBoundaryMetrics(spec);
  const sign = x < 0 ? -1 : 1;
  const s = (Math.abs(x) - z) * Math.SQRT1_2;
  const d = Math.max(0, (Math.abs(x) + z) * Math.SQRT1_2 - foulWallAt(bm, sign, s));
  const [s0, s1] = sideSpan(bm, sign, d);
  const b = schoolBank(bm, sign, Math.max(0, Math.min(1, (s - s0) / (s1 - s0))));
  // 土手の裏は、下りの斜面を経て校庭まで
  return d <= b.d1 ? b.y(d) : Math.max(0, b.y(b.d1) * (1 - (d - b.d1) / b.back));
}

/**
 * 壁・フェンスを越えた球が落ちる面の高さ。スタンドの裏まで飛び越えたら地面（0）。
 * 学校の球場は、一・三塁側が芝の土手、ほかは地面。外観データがなければ null
 */
export function standFloorAt(spec: StadiumSpec, zone: 'OUT' | 'SIDE' | 'BACK', x: number, z: number): number | null {
  if (spec.isSchoolGround) return zone === 'SIDE' ? schoolFloorAt(spec, x, z) : 0;
  const look = getStadiumLook(spec);
  if (!look) return null;
  if (look.plan) return planFloorAt(spec, look, x, z);
  if (look.outline) return ringFloorAt(spec, look, x, z);
  const bm = computeStadiumBoundaryMetrics(spec);
  const r = Math.hypot(x, z);
  if (zone === 'OUT') {
    const phi = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, Math.atan2(x, -z)));
    const d = Math.max(0, r - fenceDistance(spec, phi));
    const upper = tierFloor(spec, look, x < 0 ? -1 : 1, Math.abs(phi) * (180 / Math.PI), d);
    if (upper !== null) return upper;
    const [lo, hi] = outEnds(bm, d);
    const u = (Math.atan2(x, -z) - lo) / (hi - lo);
    const alps = look.alps && (u < look.alps.wrap || u > 1 - look.alps.wrap);
    const depth = alps ? look.depth : outDepthOf(look, x < 0);
    if (d <= depth) return outSurfaceY(spec, look, u, d);
    // 芝生席の裏は、7m で地面まで下りる
    return look.outfield === 'BERM' ? Math.max(0, outStandY(spec, look, depth) * (1 - (d - depth) / 7)) : 0;
  }
  if (zone === 'BACK') {
    const d = Math.max(0, backWallNear(bm, x, z).d);
    return d <= look.depth ? backStandY(bm, look, d) : 0;
  }
  const sign = x < 0 ? -1 : 1;
  const s = (Math.abs(x) - z) * Math.SQRT1_2;
  const d = Math.max(0, (Math.abs(x) + z) * Math.SQRT1_2 - foulWallAt(bm, sign, s));
  const [s0, s1] = sideSpan(bm, sign, d);
  const u = Math.max(0, Math.min(1, (s - s0) / (s1 - s0)));
  const upper = u >= WRAP_FROM ? tierFloor(spec, look, sign, 45, d) : null;
  if (upper !== null) return upper;
  if (d > sideDepthOf(bm, look, sign, u)) return 0;
  return sideStandY(spec, bm, look, sign, u, d);
}
