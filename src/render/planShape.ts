import type { StadiumBoundaryMetrics, StadiumSpec } from './stadium';
import { computeStadiumBoundaryMetrics, draftBoundaryMetrics, fenceHeightAt } from './stadium';
import { outFrontY } from './stadiumFence';
import { backStandY, FRONT_FLOOR, RING_CENTER_Z, sideStandY, wallPoint, type SeatZone } from './standShape';
import type { PlanSpan, PlanStand, StadiumLook, StadiumPlan } from './stadiumLookKit';

/**
 * 客席の1つ1つを実測で置く球場（プロ野球の本拠地など）の形。
 *
 * 壁・フェンスを一周する線の上の「方角」と、そこから外への「奥行き m」で、段・上の階・屋根の場所を決める。
 * 描画も、打球の落ちる高さの判定も、ここの同じ式を使う。
 */
export interface WallSpot {
  x: number;
  z: number;
  /** 外へ向かう向き */
  ox: number;
  oz: number;
  /** 最前列の高さ */
  y: number;
  /** 壁の角をならした線までの差。奥の列ほど、角の取れた線に沿って並ぶ */
  round: number;
  /** ファウルラインに沿った位置（側壁だけ。ほかは -99） */
  s: number;
  /** 席の床が越えるべき壁の高さ。本塁の後ろだけ（ほかは 0） */
  top: number;
  /** 図面を読み取ったときの壁から、測り直した壁までの差 m（外へ広がったら正） */
  shift: number;
}

const STEPS = 1800;

interface Loop {
  /** 本塁の真後ろから時計回りに一周した、壁の上の点 */
  spots: WallSpot[];
  /** そこまでの長さ m */
  len: Float64Array;
  total: number;
  /** 段を水平に保つ客席の、いちばん前の床の高さ。壁の高さが途中で変わっても、段は曲げない */
  level: Map<PlanStand, number>;
}

const loops = new WeakMap<StadiumPlan, Loop>();

function frontY(spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook, zone: SeatZone, u: number, phi: number): number {
  // 高さが場所で変わる壁では、最前列もその場所の壁の高さから始める
  const outY = spec.fenceTops ? fenceHeightAt(spec, Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi))) + 0.15 : outFrontY(spec);
  if (zone === 'BACK') return bm.back ? FRONT_FLOOR + 0.2 : backStandY(bm, look, 0.3);
  if (zone === 'OUT') return outY;
  const side = bm.back ? FRONT_FLOOR + 0.2 : sideStandY(spec, bm, look, zone === 'LEFT' ? -1 : 1, Math.min(u, 0.7), 0.3);
  const k = Math.max(0, (u - 0.78) / 0.22);
  return side * (1 - k) + outY * k;
}

/** 中心から見た方角の順に並べた、壁の上の点 */
function wallRing(spec: StadiumSpec, bm: StadiumBoundaryMetrics): { a: number; x: number; z: number; zone: SeatZone; u: number }[] {
  const raw: ReturnType<typeof wallRing> = [];
  for (const zone of ['BACK', 'LEFT', 'RIGHT', 'OUT'] as const) for (let i = 0; i <= 1200; i++) {
    const p = wallPoint(spec, bm, zone, i / 1200);
    raw.push({ a: Math.atan2(p.x, -(p.z - RING_CENTER_Z)), ...p, zone, u: i / 1200 });
  }
  return raw.sort((p, q) => p.a - q.a);
}

export function planLoop(spec: StadiumSpec, look: StadiumLook): Loop {
  const known = loops.get(look.plan!);
  if (known) return known;
  const bm = computeStadiumBoundaryMetrics(spec);
  const raw = wallRing(spec, bm);
  const draft = bm.back && !look.plan!.onWall ? wallRing(spec, draftBoundaryMetrics(spec)) : null;
  let j = 0;
  const spots: WallSpot[] = [];
  const len = new Float64Array(STEPS + 1);
  let k = 0;
  for (let i = 0; i <= STEPS; i++) {
    const a = -Math.PI + (i / STEPS) * Math.PI * 2;
    while (k < raw.length - 1 && raw[k].a < a) k++;
    const p = raw[k];
    const r = Math.hypot(p.x, p.z - RING_CENTER_Z);
    const [ox, oz] = [Math.sin(a), -Math.cos(a)];
    while (draft && j < draft.length - 1 && draft[j].a < a) j++;
    const spot = {
      top: bm.back && p.zone === 'BACK' ? bm.backstopWallHeight + 0.05 : 0,
      shift: draft && p.zone !== 'OUT' ? r - Math.hypot(draft[j].x, draft[j].z - RING_CENTER_Z) : 0,
      x: ox * r, z: RING_CENTER_Z + oz * r, ox, oz, round: 0, y: frontY(spec, bm, look, p.zone, p.u, Math.atan2(p.x, -p.z)),
      s: p.zone === 'LEFT' || p.zone === 'RIGHT' ? (Math.abs(p.x) - p.z) * Math.SQRT1_2 : -99,
    };
    spots.push(spot);
    len[i] = i === 0 ? 0 : len[i - 1] + Math.hypot(spot.x - spots[i - 1].x, spot.z - spots[i - 1].z);
  }
  const radius = spots.map((q) => Math.hypot(q.x, q.z - RING_CENTER_Z));
  const w = Math.round((STEPS * 14) / 360);
  const shifts = spots.map((q) => q.shift);
  for (let i = 0; i <= STEPS; i++) {
    let [sum, all, moved] = [0, 0, 0];
    for (let j = -w; j <= w; j++) {
      const g = 1 + Math.cos((Math.PI * j) / (w + 1));
      sum += g * radius[(i + j + STEPS) % STEPS];
      moved += g * shifts[(i + j + STEPS) % STEPS];
      all += g;
    }
    spots[i].round = sum / all - radius[i];
    // 図面の壁の角が、客席の外側の端に段差で出ないようにならす
    if (spots[i].s > -90 || spots[i].top > 0) spots[i].shift = moved / all;
  }
  const loop: Loop = { spots, len, total: len[STEPS], level: new Map() };
  loops.set(look.plan!, loop);
  if (bm.back) for (const st of look.plan!.stands) {
    if (st.survey || st.turf || st.y0 !== undefined) continue;
    const [a, b] = [lenAtDeg(loop, st.from), lenAtDeg(loop, st.to)];
    const ys = Array.from({ length: 41 }, (_, i) => spotAt(loop, a + ((b - a) * i) / 40));
    const outfield = ys.every((q) => q.s < -90 && q.top === 0);
    loop.level.set(st, outfield ? Math.max(...ys.map((q) => q.y)) : ys[20].y);
  }
  return loop;
}

/** 並びの中から v の位置を、小数つきの番号で返す */
function find(list: Float64Array, v: number): number {
  let [lo, hi] = [0, list.length - 1];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (list[mid] <= v) lo = mid;
    else hi = mid;
  }
  return lo + Math.max(0, Math.min(1, (v - list[lo]) / Math.max(1e-9, list[hi] - list[lo])));
}

/** 方角（グラウンドの中心から見た角度。真後ろをまたぐときは 180 を超えてよい）から、壁に沿った長さへ */
export function lenAtDeg(loop: Loop, deg: number): number {
  const turn = Math.floor((deg + 180) / 360);
  const i = ((deg - turn * 360 + 180) / 360) * STEPS;
  const k = Math.min(STEPS - 1, Math.floor(i));
  return turn * loop.total + loop.len[k] + (loop.len[k + 1] - loop.len[k]) * (i - k);
}

export function spotAt(loop: Loop, length: number): WallSpot {
  const l = ((length % loop.total) + loop.total) % loop.total;
  const i = find(loop.len, l);
  const k = Math.min(STEPS - 1, Math.floor(i));
  const [p, q, t] = [loop.spots[k], loop.spots[k + 1], i - k];
  const mix = (a: number, b: number) => a + (b - a) * t;
  return { x: mix(p.x, q.x), z: mix(p.z, q.z), ox: mix(p.ox, q.ox), oz: mix(p.oz, q.oz), round: mix(p.round, q.round), y: mix(p.y, q.y), s: t < 0.5 ? p.s : q.s, top: t < 0.5 ? p.top : q.top, shift: mix(p.shift, q.shift) };
}

/** 角がなくなるまでの奥行き m */
const ROUND_BY = 16;
/** 壁の点から、奥行き d の所 */
export function behind(q: WallSpot, d: number): { x: number; z: number } {
  const r = d + q.round * Math.max(0, Math.min(1, d / ROUND_BY));
  return { x: q.x + q.ox * r, z: q.z + q.oz * r };
}

/** 測量の表の col 列を、その場所の方角で読む */
export function surveyAt(rows: number[][], col: number, q: { ox: number; oz: number }): number {
  const last = rows.length - 1;
  let deg = (Math.atan2(q.ox, -q.oz) * 180) / Math.PI;
  const mid = (rows[0][0] + rows[last][0]) / 2;
  while (deg < mid - 180) deg += 360;
  while (deg > mid + 180) deg -= 360;
  if (deg <= rows[0][0]) return rows[0][col];
  for (let i = 1; i <= last; i++) if (deg <= rows[i][0]) return rows[i - 1][col] + ((rows[i][col] - rows[i - 1][col]) * (deg - rows[i - 1][0])) / Math.max(1e-6, rows[i][0] - rows[i - 1][0]);
  return rows[last][col];
}

/** 端から端へ変わる奥行き。円周までの指定は、その方角で円に届く所まで */
export function spanAt(v: PlanSpan, t: number, q: WallSpot): number {
  // 客席の外側の端は、図面で測った場所のまま。壁が測り直しで動いた分だけ、奥行きが変わる
  const kept = (d: number) => d - Math.min(q.shift * Math.min(1, Math.max(0, d / 8)), d * 0.45);
  if (typeof v === 'number') return kept(v);
  if (Array.isArray(v)) return kept(v[0] + (v[1] - v[0]) * t);
  if ('rows' in v) return kept(surveyAt(v.rows, v.col, q) + (v.add ?? 0));
  const c = RING_CENTER_Z - (v.z ?? RING_CENTER_Z);
  const reach = -c * q.oz + Math.sqrt(Math.max(0, v.r * v.r - c * c * (1 - q.oz * q.oz)));
  return Math.max(0, reach - Math.hypot(q.x, q.z - RING_CENTER_Z) - q.round);
}

/** 段の面の高さ。t＝その客席の端から端まで、d＝壁からの奥行き */
export function planStandY(st: PlanStand, spot: WallSpot, t: number, d: number, level?: number): number {
  const run = Math.max(0, d - spanAt(st.d0, t, spot));
  if (st.survey) {
    const deep = Math.max(0.1, spanAt(st.d1, t, spot) - spanAt(st.d0, t, spot));
    const last = st.survey[0].length - 1;
    const k = 3 + Math.min(1, run / deep) * (last - 3);
    const i = Math.min(last - 1, Math.floor(k));
    const y = surveyAt(st.survey, i, spot);
    return y + (surveyAt(st.survey, i + 1, spot) - y) * (k - i);
  }
  const base = st.y0 ?? level ?? spot.y;
  if (typeof st.slope === 'number') return base + run * st.slope;
  const [near, far, bend] = st.slope;
  return base + Math.min(run, bend) * near + Math.max(0, run - bend) * far;
}

/** その長さの位置が、客席 st の端から端までのどこか。外れていれば null */
function within(loop: Loop, st: { from: number; to: number }, length: number): number | null {
  const [a, b] = [lenAtDeg(loop, st.from), lenAtDeg(loop, st.to)];
  for (const l of [length - loop.total, length, length + loop.total]) if (l >= a && l <= b) return (l - a) / Math.max(1e-6, b - a);
  return null;
}

/** 壁を越えた球が落ちる面の高さ。上の階が張り出していれば上の階、客席の外は地面 */
export function planFloorAt(spec: StadiumSpec, look: StadiumLook, x: number, z: number): number {
  const loop = planLoop(spec, look);
  const a = Math.atan2(x, -(z - RING_CENTER_Z));
  const i = Math.max(0, Math.min(STEPS, Math.round(((a + Math.PI) / (Math.PI * 2)) * STEPS)));
  const spot = loop.spots[i];
  const r = Math.max(0, (x - spot.x) * spot.ox + (z - spot.z) * spot.oz);
  const d = r < ROUND_BY + spot.round ? r / (1 + spot.round / ROUND_BY) : r - spot.round;
  let top = 0;
  let inner = 0;
  let edge = 0;
  for (const st of look.plan!.stands) {
    const t = within(loop, st, loop.len[i]);
    if (t === null) continue;
    const [d0, d1] = [spanAt(st.d0, t, spot), spanAt(st.d1, t, spot)];
    const level = loop.level.get(st);
    if (d >= d0 - 0.4 && d <= d1) top = Math.max(top, planStandY(st, spot, t, d, level), level === undefined ? 0 : spot.top);
    else if (d > d1) inner = Math.max(inner, planStandY(st, spot, t, d1, level));
    edge = Math.max(edge, d1);
  }
  // 段と段のあいだの通路
  return top || (d < edge ? inner : 0);
}

/** 本塁から見た方角ごとの、客席と屋根の外側の端までの距離 */
const edges = new WeakMap<StadiumPlan, Float32Array>();
export function planEdge(spec: StadiumSpec, look: StadiumLook, deg: number): number {
  let table = edges.get(look.plan!);
  if (!table) {
    table = new Float32Array(360);
    const loop = planLoop(spec, look);
    for (let i = 0; i < STEPS; i++) {
      const spot = loop.spots[i];
      let d = 0;
      for (const st of [...look.plan!.stands, ...(look.plan!.roofs ?? [])]) {
        const t = within(loop, st, loop.len[i]);
        if (t !== null) d = Math.max(d, spanAt(st.d1, t, spot));
      }
      const { x, z } = behind(spot, d);
      const k = Math.round((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360;
      table[k] = Math.max(table[k], Math.hypot(x, z));
    }
    for (let k = 0; k < 720; k++) if (table[k % 360] === 0) table[k % 360] = table[(k + 359) % 360];
    edges.set(look.plan!, table);
  }
  return table[((Math.round(deg) % 360) + 360) % 360];
}
