/**
 * 甲子園で優勝したあと、校歌の列から自校のアルプススタンドの前まで走る段取り（純粋計算）。
 * 一塁側の学校は一塁側、三塁側の学校は三塁側のアルプスへ走る。先頭の固まりと、少し遅れて追う数人に分かれ、
 * 外野の芝のファウルラインのそばで、スタンドを向いて横1列に並び直す。
 */
import { lineToField, planWalk, sampleWalk, type MoveSample, type Side } from './openingPlan';
import type { P2 } from './playDirector';
import { computeStadiumBoundaryMetrics, foulWallAt, type StadiumSpec } from './stadium';

/** 並ぶ所の真ん中の、本塁からラインに沿った距離。甲子園のアルプスは65mから */
const CENTER_M = 75;
const GAP_M = 0.95;
/** 並ぶ所の、ファウルラインから外への距離 */
const OFF_LINE_M = 1.6;
/** 遅れて追いかける人の割合と、いちばん遅い人の遅れ（秒） */
const LATE = { rate: 0.22, sec: 1.9 };

export interface AlpsRun {
  side: Side;
  /** スタンドのほうの向き */
  out: P2;
  /** 並んだ列の真ん中 */
  center: P2;
  wallM: number;
  men: { spot: P2; at: (sec: number) => MoveSample; arriveSec: number }[];
  /** 全員が着いた時刻 */
  allSec: number;
}

export function planAlpsRun(spec: StadiumSpec, side: Side, from: P2[], jitter: (i: number) => number = () => 0): AlpsRun {
  const bm = computeStadiumBoundaryMetrics(spec);
  const n = from.length;
  // アルプスに近い人から、奥へ並ぶ。走る道が入れかわらない
  const order = from.map((_, i) => i).sort((a, b) => side * (from[a].x - from[b].x));
  const out = { x: side * Math.SQRT1_2, z: Math.SQRT1_2 };
  const wallM = foulWallAt(bm, side, CENTER_M);
  const men: AlpsRun['men'] = [];
  order.forEach((i, rank) => {
    const s = CENTER_M + (rank - (n - 1) / 2) * GAP_M;
    const spot = lineToField(side, s, OFF_LINE_M);
    const path = [from[i], spot];
    const len = Math.hypot(spot.x - from[i].x, spot.z - from[i].z);
    const steps = Math.ceil(len / 0.25);
    const pts = Array.from({ length: steps + 1 }, (_, k) => ({ x: path[0].x + ((spot.x - path[0].x) * k) / steps, z: path[0].z + ((spot.z - path[0].z) * k) / steps }));
    // ほぼ同時に飛び出し、うれしくて駆けていく速さ。アルプスに遠いほうの何人かは、遅れて追う
    const lag = Math.max(0, 1 - rank / Math.max(1, n * LATE.rate));
    const start = 0.15 + 0.06 * jitter(i) + lag * LATE.sec;
    const walk = planWalk(pts, 6.1 + 0.45 * (rank / Math.max(1, n - 1)) + 0.06 * jitter(i), 3.6);
    men[i] = {
      spot, arriveSec: start + walk.durSec,
      at(sec) {
        const m = sampleWalk(walk, sec - start);
        if (sec < start) return { ...m, speedMps: 0 };
        return sec < start + walk.durSec ? m : { ...m, dirX: out.x, dirZ: out.z, speedMps: 0 };
      },
    };
  });
  return { side, out, center: lineToField(side, CENTER_M, OFF_LINE_M), wallM, men, allSec: Math.max(...men.map((m) => m.arriveSec)) };
}
