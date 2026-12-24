import { computeStadiumBoundaryMetrics, fenceDistance, foulWallAt, type StadiumBoundaryMetrics, type StadiumSpec } from './stadium';
import { getStadiumLook } from './stadiumLook';
import type { StadiumLook } from './stadiumLookKit';

/**
 * 客席の斜面の形。描画・観客席カメラ・打球の着弾が、同じ式を使う。
 * d＝壁・フェンスからの奥行き m、u＝側壁に沿う位置（0＝バックネット側、1＝ポール）
 */

export function outDepthOf(look: StadiumLook, left: boolean): number {
  const d = look.outDepth ?? { STAND: 19, BENCH: 12, BERM: 15, NONE: 3 }[look.outfield];
  return typeof d === 'number' ? d : d[left ? 0 : 1];
}

/** 外野席の外側の端まで（芝生席は裏の斜面を含む） */
export function outEdgeOf(look: StadiumLook, left: boolean): number {
  return outDepthOf(look, left) + (look.outfield === 'BERM' ? 7.5 : 1.5);
}

export function outStandY(spec: StadiumSpec, look: StadiumLook, d: number): number {
  if (look.outfield === 'NONE') return 0.02;
  const slope = { STAND: 0.448, BENCH: 0.34, BERM: 0.17 }[look.outfield];
  return spec.fenceHeight + 0.15 + Math.max(0, d - 0.35) * slope;
}

function rakeY(look: StadiumLook, d: number): number {
  const [low, high, fold] = look.rake ?? [0.66, 0.66, 0];
  const base = d <= fold ? d * low : fold * low + (d - fold) * high;
  return base + (look.tier && d > look.tier.d ? look.tier.step : 0);
}

export function backStandY(bm: StadiumBoundaryMetrics, look: StadiumLook, d: number): number {
  return bm.backstopWallHeight + 0.05 + rakeY(look, d) * 1.05;
}

/** 内野席が外野ポールまで続くか */
export function reachesPole(bm: StadiumBoundaryMetrics, look: StadiumLook, sign: -1 | 1): boolean {
  return look.reach >= (sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS) - bm.sideWallStartS - 6;
}

/** 奥行き d の線が、バックネット裏・外野席とぶつかる位置 */
export function sideSpan(bm: StadiumBoundaryMetrics, sign: -1 | 1, d: number): [number, number] {
  const p = bm.foulWallOffset + d;
  const q = bm.foulPoleGap + d;
  const start = Math.sqrt(Math.max(0, (bm.backstopRadius + d) ** 2 - p * p));
  const line = sign < 0 ? bm.leftLineLen : bm.rightLineLen;
  return [start, Math.sqrt(Math.max((start + 4) ** 2, (line + d) ** 2 - q * q))];
}

export function sideStandY(spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook, sign: -1 | 1, u: number, d: number): number {
  const length = (sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS) - bm.sideWallStartS;
  const out = outStandY(spec, look, d);
  if (!reachesPole(bm, look, sign) && u > look.reach / length + 1e-6) {
    // 内野席の先は、側壁の高さから始まる低い芝生席（客席のない球場では地面）
    if (look.outfield === 'NONE') return out;
    const k = Math.max(0, Math.min(1, (u - 0.86) / 0.14));
    return (1.45 + d * 0.17) * (1 - k) + out * k;
  }
  const near = Math.max(0, 1 - u / 0.1);
  // 外野席の高さへ寄せ始める位置
  const from = look.alps ? 0.93 : 0.78;
  const far = Math.max(0, Math.min(1, (u - from) / (1 - from)));
  const alps = look.alps && bm.sideWallStartS + u * length >= look.alps.from - 1e-6;
  const mid = 1.45 + (alps ? d * look.alps!.slope : rakeY(look, d));
  return (mid * (1 - near) + backStandY(bm, look, d) * near) * (1 - far) + out * far;
}

/** 側壁の後ろの席の奥行き */
export function sideDepthOf(bm: StadiumBoundaryMetrics, look: StadiumLook, sign: -1 | 1, u: number): number {
  const length = (sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS) - bm.sideWallStartS;
  if (reachesPole(bm, look, sign)) return u < (look.alps ? 0.93 : 0.72) ? look.depth : Math.min(look.depth, outDepthOf(look, sign < 0));
  return u < look.reach / length ? look.depth : outDepthOf(look, sign < 0);
}

/**
 * 壁・フェンスを越えた球が落ちる面の高さ。スタンドの裏まで飛び越えたら地面（0）。
 * 従来の作りの球場（学校・レア）は null
 */
export function standFloorAt(spec: StadiumSpec, zone: 'OUT' | 'SIDE' | 'BACK', x: number, z: number): number | null {
  const look = getStadiumLook(spec);
  if (!look) return null;
  const bm = computeStadiumBoundaryMetrics(spec);
  const r = Math.hypot(x, z);
  if (zone === 'OUT') {
    const phi = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, Math.atan2(x, -z)));
    const d = Math.max(0, r - fenceDistance(spec, phi));
    const depth = outDepthOf(look, x < 0);
    if (d <= depth) return outStandY(spec, look, d);
    // 芝生席の裏は、7m で地面まで下りる
    return look.outfield === 'BERM' ? Math.max(0, outStandY(spec, look, depth) * (1 - (d - depth) / 7)) : 0;
  }
  if (zone === 'BACK') {
    const d = Math.max(0, r - bm.backstopRadius);
    return d <= look.depth ? backStandY(bm, look, d) : 0;
  }
  const sign = x < 0 ? -1 : 1;
  const s = (Math.abs(x) - z) * Math.SQRT1_2;
  const d = Math.max(0, (Math.abs(x) + z) * Math.SQRT1_2 - foulWallAt(bm, sign, s));
  const [s0, s1] = sideSpan(bm, sign, d);
  const u = Math.max(0, Math.min(1, (s - s0) / (s1 - s0)));
  return d <= sideDepthOf(bm, look, sign, u) ? sideStandY(spec, bm, look, sign, u, d) : 0;
}
