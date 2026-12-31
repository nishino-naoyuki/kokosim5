/**
 * 試合開始の挨拶の段取り（誰がいつどこを走るか）を決める純粋計算モジュール。Three.js には依存しない。
 *
 * ベンチの前の柵は判定に使う壁なので、選手は必ず柵の扉を通る。柵・支柱・ほかの選手を突き抜けない道順をここで作る。
 */
import { computeDefenseAlignmentPositions } from '../core/fieldingPhysics';
import { computeStadiumBoundaryMetrics, foulWallAt, MOUND_DISTANCE, type StadiumSpec } from './stadium';
import type { P2 } from './playDirector';

export type Side = -1 | 1;

const HALF = Math.SQRT1_2;
/** 防球ネットの支柱の間隔 */
export const NET_POST_STEP_M = 5.5;
export const DUGOUT_DEPTH_M = 2.8;
/** 扉の幅の半分 */
export const GATE_HALF_M = 1.2;

export interface Dugout {
  /** ライン沿いの位置（本塁からの距離）の、始まりと終わり */
  s0: number;
  s1: number;
  /** ファウルラインから柵までの距離。扉のまん中で測った値 */
  wall: number;
  /** ライン沿いの位置 s での、柵までの距離。柵がラインと平行でない球場がある */
  wallAt: (s: number) => number;
  /** 扉の中央の、ライン沿いの位置 */
  gateS: number;
}

/** ライン沿いの位置 s、ラインから外への距離 p → グラウンドの座標（side: 1 が一塁側、-1 が三塁側） */
export const lineToField = (side: Side, s: number, p: number): P2 => ({ x: side * (s + p) * HALF, z: (p - s) * HALF });
export const fieldToLine = (side: Side, { x, z }: P2): { s: number; p: number } => ({ s: (side * x - z) * HALF, p: (side * x + z) * HALF });

/** ベンチの場所。描画と、選手の道順で同じものを使う */
export function dugoutOf(spec: StadiumSpec, side: Side): Dugout | null {
  const bm = computeStadiumBoundaryMetrics(spec);
  const s0 = Math.max(bm.sideWallStartS + 1.5, 9.5);
  const s1 = Math.min((side < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS) - 4, 26.5);
  if (s1 - s0 < 10) return null;
  // 扉は、支柱と支柱の間で、いちばん中央に近い所
  const mid = (s0 + s1) / 2;
  const k = Math.round((mid - bm.sideWallStartS) / NET_POST_STEP_M - 0.5);
  const gateS = bm.sideWallStartS + (k + 0.5) * NET_POST_STEP_M;
  const wallAt = (s: number) => foulWallAt(bm, side, s);
  return { s0, s1, wall: wallAt(gateS), wallAt, gateS };
}

// ---------------------------------------------------------------------------
// 走る道と速さ
// ---------------------------------------------------------------------------

export interface MoveSample extends P2 {
  dirX: number;
  dirZ: number;
  speedMps: number;
}

interface Walk {
  t: number[];
  pts: P2[];
  v: number[];
  durSec: number;
}

/** 折れ線の角を丸めて、細かい点に分ける */
function roundedPath(knots: P2[], radius: number[]): P2[] {
  const out: P2[] = [knots[0]];
  const dist = (a: P2, b: P2) => Math.hypot(b.x - a.x, b.z - a.z);
  const mix = (a: P2, b: P2, w: number): P2 => ({ x: a.x + (b.x - a.x) * w, z: a.z + (b.z - a.z) * w });
  const lineTo = (b: P2) => {
    const a = out[out.length - 1];
    const n = Math.max(1, Math.ceil(dist(a, b) / 0.12));
    for (let i = 1; i <= n; i++) out.push(mix(a, b, i / n));
  };
  for (let i = 1; i < knots.length - 1; i++) {
    const [a, k, b] = [knots[i - 1], knots[i], knots[i + 1]];
    const cut = Math.min(radius[i - 1], dist(a, k) * 0.48, dist(k, b) * 0.48);
    if (cut < 0.02) {
      lineTo(k);
      continue;
    }
    const [from, to] = [mix(k, a, cut / dist(a, k)), mix(k, b, cut / dist(k, b))];
    lineTo(from);
    const n = Math.max(4, Math.ceil((cut * 2) / 0.1));
    for (let j = 1; j <= n; j++) out.push(mix(mix(from, k, j / n), mix(k, to, j / n), j / n));
  }
  lineTo(knots[knots.length - 1]);
  return out;
}

/** 止まった所から走り出し、曲がり角では速さを落とし、最後に止まる */
function planWalk(pts: P2[], vMax: number, accel: number): Walk {
  const n = pts.length;
  const seg = pts.slice(1).map((p, i) => Math.max(1e-4, Math.hypot(p.x - pts[i].x, p.z - pts[i].z)));
  const v = pts.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
    const turn = Math.abs(Math.atan2(
      (pts[i].x - pts[i - 1].x) * (pts[i + 1].z - pts[i].z) - (pts[i].z - pts[i - 1].z) * (pts[i + 1].x - pts[i].x),
      (pts[i].x - pts[i - 1].x) * (pts[i + 1].x - pts[i].x) + (pts[i].z - pts[i - 1].z) * (pts[i + 1].z - pts[i].z),
    ));
    const r = (seg[i - 1] + seg[i]) / 2 / Math.max(1e-6, turn);
    return Math.min(vMax, Math.sqrt(14 * r));
  });
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * accel * seg[i - 1]));
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * accel * seg[i]));
  const t = [0];
  for (let i = 1; i < n; i++) t.push(t[i - 1] + (2 * seg[i - 1]) / Math.max(0.05, v[i] + v[i - 1]));
  return { t, pts, v, durSec: t[n - 1] };
}

function sampleWalk(w: Walk, sec: number): MoveSample {
  const last = w.pts.length - 1;
  const t = Math.max(0, Math.min(w.durSec, sec));
  let [lo, hi] = [0, last];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (w.t[mid] <= t) lo = mid;
    else hi = mid;
  }
  const [a, b] = [w.pts[lo], w.pts[hi]];
  const dt = Math.max(1e-6, w.t[hi] - w.t[lo]);
  const u = t - w.t[lo];
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const speedMps = w.v[lo] + ((w.v[hi] - w.v[lo]) * u) / dt;
  const k = Math.min(1, (w.v[lo] * u + ((w.v[hi] - w.v[lo]) * u * u) / (2 * dt)) / len);
  return {
    x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k,
    dirX: (b.x - a.x) / len, dirZ: (b.z - a.z) / len, speedMps,
  };
}

// ---------------------------------------------------------------------------
// 挨拶の段取り
// ---------------------------------------------------------------------------

export interface OpeningActor {
  kind: 'PLAYER' | 'UMPIRE';
  /** 'B'＝一塁側のベンチ（後攻）、'A'＝三塁側のベンチ（先攻）。審判は null */
  team: 'A' | 'B' | null;
  /** 守備位置。審判は UMP_HOME / UMP_1B / UMP_2B / UMP_3B */
  role: string;
  /** 走り出す時刻 */
  startSec: number;
  sample: (sec: number) => MoveSample;
}

export interface OpeningPlan {
  actors: OpeningActor[];
  /** それぞれのベンチから、最初の1人が走り出す時刻 */
  dashSec: Record<'A' | 'B', number>;
  /** 全員が並び終わる時刻・礼を始める時刻・散り始める時刻・終わる時刻 */
  linedUpSec: number;
  bowSec: number;
  leaveSec: number;
  endSec: number;
}

/** 礼の長さ（下げる・止める・上げる） */
const BOW = { down: 0.45, hold: 0.75, up: 0.55 };
/** 散り始めてから、試合の画面へ切り替わるまで */
const LEAVE_SEC = 3.4;
const TEAM_GAP_SEC = 1.5;
const ACCEL = 5.6;

/** 礼の深さ 0〜1 */
export function bowAmount(plan: OpeningPlan, sec: number): number {
  const t = sec - plan.bowSec;
  const ease = (v: number) => {
    const c = Math.max(0, Math.min(1, v));
    return c * c * (3 - 2 * c);
  };
  return ease(t / BOW.down) * (1 - ease((t - BOW.down - BOW.hold) / BOW.up));
}

/** 並ぶ順（本塁に近いほうから）。守りにつく道が、ほかの選手とぶつからない順にしてある */
const LINE_ORDER = ['C', '1B', 'RF', '2B', 'P', 'CF', 'SS', 'LF', '3B'];
const MIRROR: Record<string, string> = { '1B': '3B', '3B': '1B', RF: 'LF', LF: 'RF', '2B': 'SS', SS: '2B' };
export const LINE_X_M = 1.9;

/** 列の i 番目（本塁に近いほうが 0）の立つ場所 */
export const lineSlot = (side: Side, i: number): P2 => ({ x: side * LINE_X_M, z: 0.35 - i });

export const UMPIRE_ROLES = ['UMP_HOME', 'UMP_1B', 'UMP_2B', 'UMP_3B'] as const;

export function planOpening(spec: StadiumSpec, defending: 'A' | 'B' = 'B'): OpeningPlan {
  type Leg = { start: number; walk: Walk };
  const legs: { team: 'A' | 'B'; side: Side; role: string; slot: number; spot: P2; back: P2[]; come: Leg }[] = [];
  const dashSec = { B: 0.55, A: 0.55 + TEAM_GAP_SEC };

  for (const team of ['B', 'A'] as const) {
    const side: Side = team === 'B' ? 1 : -1;
    const d = dugoutOf(spec, side);
    const order = side > 0 ? LINE_ORDER : LINE_ORDER.map((r) => MIRROR[r] ?? r);
    // 扉の両側に分かれて待ち、2列で扉を通る。本塁寄りの列が、本塁に近い場所へ並ぶ
    const room = (len: number) => Math.max(1, Math.floor((len - 0.36 - 0.55) / 0.9) + 1);
    const near = d ? Math.max(9 - room(d.s1 - d.gateS), Math.min(4, room(d.gateS - d.s0))) : 4;
    order.forEach((role, slot) => {
      const low = slot < near;
      const nth = low ? slot : slot - near;
      const to = lineSlot(side, slot);
      let knots: P2[];
      if (d) {
        const lane = d.gateS + (low ? -0.55 : 0.55);
        const at = (s: number, p: number) => lineToField(side, s, p);
        const wait = (s: number) => d.wallAt(s) + 0.95;
        const last = lane + (low ? -0.9 : 0.9) * nth;
        knots = [at(last, wait(last)), at(lane, wait(lane)), at(lane, d.wall - 1.7), to];
        if (nth === 0) knots.splice(1, 1);
      } else {
        // ベンチのない球場では、側壁の前から走る
        const w = computeStadiumBoundaryMetrics(spec).foulWallOffset;
        knots = [lineToField(side, 14 + slot * 0.9, w - 1), to];
      }
      const pts = roundedPath(knots, knots.length === 4 ? [0.55, 1.5] : [1.5]);
      const walk = planWalk(pts, 7.1 + ((slot * 5) % 4) * 0.12, ACCEL);
      legs.push({ team, side, role, slot, spot: knots[0], back: [...pts].reverse(), come: { start: dashSec[team] + nth * 0.3, walk } });
    });
  }

  // 審判は本塁の後ろから出て、捕手側に横1列で並ぶ
  const diag = 27.431 * HALF;
  const umpires = [
    { role: 'UMP_3B', x: -1.65, home: { x: -(diag + 3.9), z: -(diag + 2.4) }, wait: 2.6 },
    { role: 'UMP_HOME', x: -0.55, home: { x: -0.16, z: 1.95 }, wait: 0.5 },
    { role: 'UMP_2B', x: 0.55, home: { x: 4.4, z: -(diag * 2 + 3.8) }, wait: 1.8, via: { x: 1.3, z: 1.4 } },
    { role: 'UMP_1B', x: 1.65, home: { x: diag + 3.9, z: -(diag + 2.4) }, wait: 2.6 },
  ].map((u) => ({ ...u, line: { x: u.x, z: 2.75 }, start: 1.4, walk: planWalk(roundedPath([{ x: u.x, z: 9.5 }, { x: u.x, z: 2.75 }], []), 3.2, 3) }));

  const linedUpSec = Math.max(...legs.map((l) => l.come.start + l.come.walk.durSec), ...umpires.map((u) => u.start + u.walk.durSec));
  const bowSec = linedUpSec + 0.55;
  const leaveSec = bowSec + BOW.down + BOW.hold + BOW.up + 0.25;

  const actor = (kind: OpeningActor['kind'], team: OpeningActor['team'], role: string, face: P2, come: Leg, go: Leg, waitFace: P2): OpeningActor => ({
    kind, team, role, startSec: come.start,
    sample: (sec) => {
      const leaving = sec >= go.start;
      const leg = leaving ? go : come;
      const m = sampleWalk(leg.walk, sec - leg.start);
      const t = sec - leg.start;
      if (t > 0 && t < leg.walk.durSec) return m;
      // 止まっている間は、待つ向き・相手の向きを見る
      const f = leaving ? { x: m.dirX, z: m.dirZ } : t <= 0 ? waitFace : face;
      return { ...m, dirX: f.x, dirZ: f.z, speedMps: 0 };
    },
  });

  const spots = computeDefenseAlignmentPositions(spec) as Record<string, [number, number, number]>;
  const actors = legs.map((l) => {
    let go: Leg;
    if (l.team === defending) {
      const to: P2 = l.role === 'P' ? { x: 0.12, z: -MOUND_DISTANCE } : l.role === 'C' ? { x: 0.05, z: 1.22 } : { x: spots[l.role][0], z: spots[l.role][2] };
      go = { start: leaveSec + (8 - l.slot) * 0.12, walk: planWalk(roundedPath([lineSlot(l.side, l.slot), to], []), 6.9, ACCEL) };
    } else {
      // 来た道を、来たときと逆の順に戻る
      const own = legs.filter((x) => x.team === l.team);
      const last = Math.max(...own.map((x) => x.come.start + x.come.walk.durSec));
      go = { start: leaveSec + last - (l.come.start + l.come.walk.durSec), walk: planWalk(l.back, l.come.walk.v.reduce((a, b) => Math.max(a, b), 0), ACCEL) };
    }
    return actor('PLAYER', l.team, l.role, { x: -l.side, z: 0 }, l.come, go, { x: -l.side * HALF, z: -HALF });
  });
  for (const u of umpires) {
    actors.push(actor('UMPIRE', null, u.role, { x: 0, z: -1 }, { start: u.start, walk: u.walk },
      { start: leaveSec + u.wait, walk: planWalk(roundedPath(u.via ? [u.line, u.via, u.home] : [u.line, u.home], [0.8]), 5.2, 3.5) }, { x: 0, z: -1 }));
  }
  return { actors, dashSec, linedUpSec, bowSec, leaveSec, endSec: leaveSec + LEAVE_SEC };
}
