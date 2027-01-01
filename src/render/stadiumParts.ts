import { stadiumLabel } from '../core/stadiumNames';
import { graphics } from './graphicsQuality';
import { CPU_CANVAS } from './cpuCanvas';
import * as THREE from 'three';
import { paintBoardFace } from './stadiumBoardFace';
import { addJinguParts, buildJinguBoard } from './stadiumJingu';
import { CAMERA_BAY_END, addKoshienParts, buildKoshienBoard, buildKoshienFacade, type GateMark } from './stadiumKoshien';
import { isParkKind, parkOf } from './mlb';
import { buildPark } from './mlb/parts';
import { addRareParts } from './stadiumRareParts';
import { backWallLength, backWallPoint, computeStadiumBoundaryMetrics, fenceDistance, fenceHeightAt, foulWallAt, type StadiumBoundaryMetrics, type StadiumSpec } from './stadium';
import { spectatorEyePosition, SPECTATOR_SEATS } from './cameraViews';
import { canvasTexture, Mesher, seeded, type P3 } from './meshKit';
import { behind, lenAtDeg, planLoop, planStandY, spanAt, spotAt, surveyAt } from './planShape';
import { KOSHIEN_SCREEN, POLE_STAND_FROM, RING_CENTER_Z, backFront, backStandY, outDepthOf, outEdgeOf, outEnds, outStandY, outSurfaceY, outTierBase, outTierY, reachesPole, ringPoint, sideSpan, sideStandY, standTop, WRAP_FROM } from './standShape';
import { addScenery, ARM_M, buildFacade, distanceOutsideWall, isOccupied, beyondStand, towerSpots, type WallSegment } from './stadiumScenery';
import type { Backdrop, BoardShape, Facade, OutTier, PlanStand, StadiumLook } from './stadiumLookKit';

/** 球場のスコアボードに出す、試合の実際の経過 */
export interface ScoreboardData {
  nameA: string;
  nameB: string;
  /** 回ごとの得点。null は空欄 */
  lineA: (string | null)[];
  lineB: (string | null)[];
  totalA: number;
  totalB: number;
  /** 安打と失策の合計 */
  hitsA: number;
  hitsB: number;
  errorsA: number;
  errorsB: number;
  balls: number;
  strikes: number;
  outs: number;
  /** 打順表（甲子園の得点板に出す） */
  lineupA?: BoardLineup;
  lineupB?: BoardLineup;
  batting?: 'A' | 'B';
  /** 大会名と、回戦・試合の名（甲子園の得点板に出す） */
  title?: string;
  sub?: string;
}

export interface BoardLineup {
  batters: { pos: string; name: string }[];
  /** いま打っている（次に打つ）打者の、打順の位置 */
  current: number;
}

const HALF = Math.SQRT1_2;
const DARK = 0x173326;

/** 上半分＝並んだ座席の背、下半分＝コンクリート。色は面ごとに掛ける */
function seatTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(128, 128, (c) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = '#6f6f6f';
    c.fillRect(0, 0, 128, 60);
    for (let i = 0; i < 4; i++) {
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.roundRect(i * 32 + 3, 4, 26, 46, 7);
      c.fill();
      c.fillStyle = 'rgba(0,0,0,0.16)';
      c.fillRect(i * 32 + 3, 38, 26, 12);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// ---------------------------------------------------------------------------
// スタンドの形（u＝沿う方向 0〜1、d＝壁からの奥行き m）
// ---------------------------------------------------------------------------
interface Bowl {
  at: (u: number, d: number) => { x: number; z: number };
  y: (u: number, d: number) => number;
  /** おおよその長さ m */
  length: number;
}

function backBowl(spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook): Bowl {
  const half = (d: number) => {
    const r = bm.backstopRadius + d;
    const p = bm.foulWallOffset + d;
    const s = Math.sqrt(Math.max(0, r * r - p * p));
    return Math.atan2(s + p, -s + p);
  };
  return {
    at: (u, d) => {
      if (look.outline) return ringPoint(spec, bm, look, 'BACK', u, d);
      if (bm.back) return backWallPoint(bm, u, d);
      const a = (u * 2 - 1) * half(d);
      const r = bm.backstopRadius + d;
      return { x: r * Math.sin(a), z: r * Math.cos(a) };
    },
    y: (_u, d) => backStandY(bm, look, d),
    length: bm.back ? backWallLength(bm) + 8 * 2 * bm.backstopHalfArc : 2 * half(8) * (bm.backstopRadius + 8),
  };
}

type SideBowl = Bowl & { uAt: (s: number) => number; sign: -1 | 1 };

function sideBowl(spec: StadiumSpec, bm: StadiumBoundaryMetrics, sign: -1 | 1, look: StadiumLook): SideBowl {
  const s0 = bm.sideWallStartS;
  const s1 = sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS;
  return {
    sign,
    at: (u, d) => {
      if (look.outline) return ringPoint(spec, bm, look, sign < 0 ? 'LEFT' : 'RIGHT', u, d);
      const [start, end] = sideSpan(bm, sign, d);
      const s = start + (end - start) * u;
      const p = foulWallAt(bm, sign, s) + d;
      return { x: sign * (s + p) * HALF, z: (-s + p) * HALF };
    },
    y: (u, d) => sideStandY(spec, bm, look, sign, u, d),
    length: s1 - s0,
    uAt: (s) => (s - s0) / (s1 - s0),
  };
}

function outBowl(spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook): Bowl & { uAtDeg: (deg: number) => number; phi: (u: number, d: number) => number } {
  const join = (sign: -1 | 1, d: number) => outEnds(bm, d)[sign < 0 ? 0 : 1];
  return {
    at: (u, d) => {
      if (look.outline) return ringPoint(spec, bm, look, 'OUT', u, d);
      const [a, b] = [join(-1, d), join(1, d)];
      const phi = a + (b - a) * u;
      const r = fenceDistance(spec, Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi))) + d;
      return { x: r * Math.sin(phi), z: -r * Math.cos(phi) };
    },
    y: (u, d) => outSurfaceY(spec, look, u, d),
    length: spec.center * 1.65,
    phi: (u, d) => join(-1, d) + (join(1, d) - join(-1, d)) * u,
    uAtDeg: (deg) => ((deg * Math.PI) / 180 - join(-1, 1)) / (join(1, 1) - join(-1, 1)),
  };
}

type OutBowl = ReturnType<typeof outBowl>;

/** 外野席の上の階。out（外野席）と side（側壁の後ろ）のうち、その階がある範囲だけを、階の手前を 0 とする面にする */
function tierBowls(spec: StadiumSpec, look: StadiumLook, t: OutTier, out: OutBowl, sides: SideBowl[]): Bowl[] {
  const y = (_u: number, d: number) => outTierY(spec, look, t, t.d + d);
  const r = spec.center + t.d;
  const wrap = t.to >= 45;
  const arc = (a: number | null, b: number | null): Bowl => ({
    at: (u, d) => {
      const lo = a ?? out.phi(0, t.d + d);
      const phi = lo + ((b ?? out.phi(1, t.d + d)) - lo) * u;
      if (look.outline) {
        const [u0, u1] = [a === null ? 0 : out.uAtDeg((a * 180) / Math.PI), b === null ? 1 : out.uAtDeg((b * 180) / Math.PI)];
        return out.at(u0 + (u1 - u0) * u, t.d + d);
      }
      const q = fenceDistance(spec, Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi))) + t.d + d;
      return { x: q * Math.sin(phi), z: -q * Math.cos(phi) };
    },
    y,
    length: r * ((b ?? Math.PI / 4) - (a ?? -Math.PI / 4)),
  });
  const [from, to] = [(t.from * Math.PI) / 180, wrap ? null : (t.to * Math.PI) / 180];
  const list: Bowl[] = [];
  if (t.from === 0 && !t.side) list.push(arc(to === null ? null : -to, to));
  else {
    if (t.side !== 1) list.push(arc(to === null ? null : -to, -from));
    if (t.side !== -1) list.push(arc(from, to));
  }
  if (wrap) for (const s of sides) {
    if (t.side && t.side !== s.sign) continue;
    list.push({ at: (u, d) => s.at(WRAP_FROM + (1 - WRAP_FROM) * u, t.d + d), y, length: s.length * (1 - WRAP_FROM) });
  }
  return list;
}

interface Fan { x: number; y: number; z: number
  /** ふだんは空いていて、混んだときに埋まる席 */
  extra?: boolean;
}

interface StandOptions {
  u0: number;
  u1: number;
  depth: number;
  /** いちばん前の段の奥行き。区画の中では動かさない */
  front: number;
  color: (u: number, k: number, rows: number) => number;
  /** 打者の背景になる暗い区画 */
  dark?: (u: number) => boolean;
  endWall?: number;
  wall: number;
  /** 曲がりのきつい区画は細かく分ける */
  fine?: boolean | number;
  stripe?: number;
  /** 座席でなく長いす */
  bench?: boolean;
  /**
   * 前の段を省く奥行き m（ダグアウトの屋根の上、高い壁の後ろ）。段の並びは動かさず、この奥行きより手前の段だけを作らない。
   * 並びごと後ろへずらすと、後ろの段まで斜めにゆがむ
   */
  cut?: (u: number) => number;
  /** 前の段を省いた所をふさぐ、壁の上から続く床の高さ */
  deck?: (u: number) => number | undefined;
  /** その場所の奥行き m。depth より浅い所は、後ろの段を作らない */
  deep?: (u: number) => number;
  /** 最前列の下をふさぐ高さ m */
  drop?: number;
  /** 外壁の面をここへ集める */
  outside: WallSegment[];
  /** 観客席カメラの位置。すぐ近くには出入口を作らない */
  eyes: { x: number; z: number }[];
  /** 柱で支えられて、下が開いている（床の厚みだけ描く） */
  open?: boolean;
  skirt?: number;
  pillar?: number;
  /** 席のない区画（dark）の色 */
  darkColor?: number;
  /** 通路の階段の色 */
  aisle?: number;
  /** 席の足もとの床の色 */
  tread?: number;
  /** 出入口を上下2段に、互い違いに並べる。false を返す所には作らない */
  twoGates?: (u: number) => boolean;
  /** 出入口の上の札を、ここへ集める */
  marks?: GateMark[];
  /** この区画だけの外壁 */
  facade?: { kind?: Facade; color?: number };
  /** 席を詰めて並べる：1区画を実物の約13mにし、通路は細く、出入口の幅で抜くのは出入口の段だけにする */
  packed?: boolean;
}

/** 出入口の幅と、くぐれる高さ m */
const GATE_W = 2.3;
const GATE_H = 2.15;

const lerpP = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** スタンドの中段に掘り込んだ、場内通路への出入口。from 段の高さの床が奥の開口部まで続く */
function addGate(m: Mesher, point: (u: number, k: number, yk: number) => P3, ua: number, ub: number, from: number, to: number, marks?: GateMark[]) {
  const up = (p: P3, y: number): P3 => [p[0], p[1] + y, p[2]];
  const rail = marks ? 0x7d918a : 0xd9dcda;
  for (let k = from; k < to; k++) {
    m.quad(point(ua, k, from), point(ub, k, from), point(ub, k + 1, from), point(ua, k + 1, from), 0xb4b1a8);
    for (const u of [ua, ub]) {
      // 両脇の壁は、横の席より少し高く立ち上げる
      const [a, b] = [up(point(u, k, k), 0.3), up(point(u, k + 1, k + 1), 0.3)];
      m.quad(point(u, k, from), point(u, k + 1, from), b, a, 0x9f9c93);
      m.beam(up(a, 0.6), up(b, 0.6), 0.05, rail);
      m.beam(a, up(a, 0.6), 0.05, rail);
    }
  }
  // 奥の面。暗い開口部と、その上の壁
  const [a, b] = [point(ua, to, from), point(ub, to, from)];
  const rise = point(ua, to, to)[1] - a[1] + 0.3;
  const at = (t: number, y: number, fwd = 0): P3 => up(lerpP(fwd ? point(ua, to - fwd, from) : a, fwd ? point(ub, to - fwd, from) : b, t), y);
  m.quad(at(0.08, 0), at(0.92, 0), at(0.92, GATE_H), at(0.08, GATE_H), 0x15191c);
  for (const [t0, t1] of [[0, 0.08], [0.92, 1]]) m.quad(at(t0, 0), at(t1, 0), at(t1, GATE_H), at(t0, GATE_H), 0xc9c6bd);
  m.quad(at(0, GATE_H), at(1, GATE_H), at(1, rise), at(0, rise), 0xc9c6bd);
  // 奥の通路の明かりと、出口の案内板
  m.quad(at(0.3, GATE_H - 0.34, 0.03), at(0.7, GATE_H - 0.34, 0.03), at(0.7, GATE_H - 0.24, 0.03), at(0.3, GATE_H - 0.24, 0.03), 0xf4f1d8);
  m.quad(at(0.3, GATE_H + 0.03, 0.05), at(0.7, GATE_H + 0.03, 0.05), at(0.7, Math.min(rise, GATE_H + 0.42), 0.05), at(0.3, Math.min(rise, GATE_H + 0.42), 0.05), 0x1f7a4d);
  m.beam(at(0, rise + 0.6), at(1, rise + 0.6), 0.05, rail);
  for (const t of [0, 0.5, 1]) m.beam(at(t, rise), at(t, rise + 0.6), 0.05, rail);
  if (!marks) return;
  // 奥の通路の明かりが、入口の内側の壁に映る
  m.quad(at(0.12, 0.05, 0.02), at(0.88, 0.05, 0.02), at(0.88, GATE_H * 0.62, 0.02), at(0.12, GATE_H * 0.62, 0.02), 0x8a5f33);
  // グラウンドから見た左右をそろえる
  const [l, r] = [at(0.12, rise + 0.1, 0.06), at(0.88, rise + 0.1, 0.06)];
  const flip = (r[0] - l[0]) * -(l[2] + 26) + (r[2] - l[2]) * l[0] < 0;
  marks.push({ l: flip ? r : l, r: flip ? l : r, out: l[2] < -80 });
}

/**
 * 斜面だけのスタンド（外観データのない球場）に載せる、箱形の出入口。
 * line(u, t) はスタンドの面（t＝0 が最前列、1 が最上段）
 */
export function buildSlopeGates(length: number, line: (u: number, t: number) => P3, eyes: { x: number; z: number }[]): THREE.Mesh {
  const m = new Mesher();
  const n = Math.max(1, Math.round(length / 17));
  for (let i = 0; i < n; i++) {
    // 観客席カメラに近いときは、横へずらす
    const clear = (v: number) => [0.02, 0.42].every((t) => {
      const q = line(v, t);
      return eyes.every((e) => Math.hypot(e.x - q[0], e.z - q[2]) >= 7);
    });
    const u = [0.5, 0.2, 0.8].map((k) => (i + k) / n).find(clear);
    if (u === undefined) continue;
    const [front, p, back] = [line(u, 0.02), line(u, 0.42), line(u, 0.98)];
    const run = Math.hypot(back[0] - p[0], back[2] - p[2]);
    const [ox, oz] = [(back[0] - p[0]) / run, (back[2] - p[2]) / run];
    const slope = Math.max(0.2, (back[1] - p[1]) / run);
    const yaw = Math.atan2(-ox, -oz);
    // 横＝side、奥＝deep、上＝y の点
    const at = (side: number, deep: number, y: number): P3 => [p[0] + oz * side + ox * deep, p[1] + y, p[2] - ox * side + oz * deep];
    const [H, D] = [2.7, Math.min(run, 2.7 / slope)];
    const w = GATE_W / 2 + 0.25;
    m.box(at(0, D / 2, -0.6), w * 2, H + 0.6, D, yaw, 0xc9c6bd);
    m.quad(at(-GATE_W / 2, -0.03, 0.05), at(GATE_W / 2, -0.03, 0.05), at(GATE_W / 2, -0.03, GATE_H), at(-GATE_W / 2, -0.03, GATE_H), 0x15191c);
    m.quad(at(-0.55, -0.06, GATE_H - 0.3), at(0.55, -0.06, GATE_H - 0.3), at(0.55, -0.06, GATE_H - 0.2), at(-0.55, -0.06, GATE_H - 0.2), 0xf4f1d8);
    m.quad(at(-0.6, -0.06, GATE_H + 0.08), at(0.6, -0.06, GATE_H + 0.08), at(0.6, -0.06, GATE_H + 0.45), at(-0.6, -0.06, GATE_H + 0.45), 0x1f7a4d);
    // 踊り場と手すり、最前列へ下りる階段
    m.box(at(0, -0.7, -0.55), w * 2, 0.6, 1.4, yaw, 0xb4b1a8);
    for (const s of [-w, w]) {
      m.beam(at(s, -1.4, 0.95), at(s, 0, 0.95), 0.06, 0xd9dcda);
      m.beam(at(s, -1.4, 0), at(s, -1.4, 0.95), 0.06, 0xd9dcda);
    }
    const steps = 16;
    for (let k = 0; k < steps; k++) {
      const q = line(u, 0.02 + (0.4 * (k + 0.5)) / steps);
      const d = Math.hypot(front[0] - p[0], front[2] - p[2]) / steps;
      m.box([q[0], q[1] - 0.3, q[2]], 1.3, 0.42, d, yaw, k % 2 ? 0xd0cdc4 : 0xbdbab1);
    }
  }
  return m.build();
}

/** 段と通路のある客席。座れる場所を fans に積む */
function addStand(m: Mesher, bowl: Bowl, o: StandOptions, crowd: number, rnd: () => number, fans: Fan[]) {
  const DARK_HERE = o.darkColor ?? DARK;
  const len = bowl.length * (o.u1 - o.u0);
  const blocks = Math.max(1, Math.round(len / (o.twoGates ? 7 : o.packed ? 13 : 9)));
  const rows = Math.max(6, Math.round(o.depth / 0.86));
  const U = (t: number) => o.u0 + (o.u1 - o.u0) * t;
  // 通路2本に1か所、観客の出入口につなげる。カメラの前などで作れないときは隣の通路へずらす
  const gates = new Set<number>();
  const canGate = (b: number) => {
    const mid = U((b + 1) / blocks - GATE_W / 2 / len);
    return !o.dark?.(mid) && (o.twoGates?.(mid) ?? true) && !o.eyes.some((e) => [0.2, 0.5, 0.8].some((k) => {
      const q = bowl.at(mid, o.depth * k);
      return Math.hypot(q.x - e.x, q.z - e.z) < 7;
    }));
  };
  if (o.twoGates) for (let b = 0; b < blocks - 1; b++) if (b % 3 !== 2 && canGate(b)) gates.add(b);
  for (let b = 0; b < blocks && !o.twoGates; b += 2) {
    const b2 = [b + 1, b].find((k) => k < Math.max(1, blocks - 1) && !gates.has(k - 1) && canGate(k));
    if (b2 !== undefined) gates.add(b2);
  }
  const cuts: { u0: number; u1: number; aisle: boolean; gate?: boolean; beside?: boolean }[] = [];
  for (let b = 0; b < blocks; b++) {
    const [a, z] = [b / blocks, (b + 1) / blocks];
    const gate = gates.has(b);
    const aisle = (gate ? GATE_W : o.packed ? 0.95 : 1.1) / len;
    const n = o.fine === true ? 2 : o.fine || 1;
    for (let i = 0; i < n; i++) cuts.push({ u0: a + ((z - aisle - a) * i) / n, u1: a + ((z - aisle - a) * (i + 1)) / n, aisle: false });
    if (gate && o.packed) {
      const walk = 0.95 / len;
      cuts.push({ u0: z - aisle, u1: z - walk, aisle: false, gate, beside: true }, { u0: z - walk, u1: z, aisle: true, gate });
    } else cuts.push({ u0: z - aisle, u1: z, aisle: true, gate });
  }
  const pitch = (o.depth - o.front) / rows;
  const point = (u: number, k: number, yk: number): P3 => {
    const g = bowl.at(u, o.front + pitch * k);
    return [g.x, bowl.y(u, o.front + pitch * Math.max(0, yk)), g.z];
  };
  /** その場所で作る段 [最初, 最後の次] */
  const span = (u: number): [number, number] => {
    const k0 = Math.max(0, Math.ceil(((o.cut?.(u) ?? 0) - o.front) / pitch - 0.3));
    const k1 = o.deep ? Math.min(rows, Math.max(k0 + 2, Math.round((o.deep(u) - o.front) / pitch))) : rows;
    return [Math.min(k0, k1 - 2), k1];
  };
  if (o.cut) {
    // 省く段が変わる所で、区画を切り分ける
    const n = Math.ceil(len / 0.25);
    const at = (i: number) => o.cut!(U((i + 0.5) / n));
    for (let i = 1; i < n; i++) if (Math.abs(at(i) - at(i - 1)) > 0.3) {
      const t = i / n;
      const j = cuts.findIndex((c) => t > c.u0 + 0.3 / len && t < c.u1 - 0.3 / len);
      if (j >= 0) cuts.splice(j, 1, { ...cuts[j], u1: t, gate: false, beside: undefined }, { ...cuts[j], u0: t, gate: false, beside: undefined });
    }
  }
  /** 出入口を掘り込む段。頭の高さまで上がるのに要る段数を数え、長くなりすぎるなら作らない */
  const gateRows = (u: number, b: number): [number, number] | null => {
    const from = Math.floor(rows * (o.twoGates ? (b % 3 ? 0.24 : 0.56) : rows > 20 ? 0.5 : 0.34));
    const [k0, k1] = span(u);
    if (from < k0) return null;
    for (let k = from + 1; k <= Math.min(from + (o.marks ? 11 : 8), k1 - 2); k++) {
      if (point(u, k, k)[1] - point(u, from, from)[1] >= GATE_H + 0.3) return [from, k];
    }
    return null;
  };
  /** 段の横の面。隣の区画に段がない所をふさぐ */
  const cheek = (u: number, from: number, to: number, foot: (y: number) => number, up = 0) => {
    for (let k = from; k < to; k++) {
      const [a, b] = [point(u, k, k), point(u, k + 1, k)];
      m.quad([a[0], foot(a[1]), a[2]], [b[0], foot(b[1]), b[2]], [b[0], b[1] + up, b[2]], [a[0], a[1] + up, a[2]], o.endWall ?? o.wall);
    }
  };
  const footOf = (y: number) => (o.open ? y - 0.9 : 0);
  for (const [i, cut] of cuts.entries()) {
    const [ua, ub] = [U(cut.u0), U(cut.u1)];
    const [k0, k1] = span((ua + ub) / 2);
    if (i > 0) {
      const [p0, p1] = span(U((cuts[i - 1].u0 + cuts[i - 1].u1) / 2));
      cheek(ua, Math.min(p0, k0), Math.max(p0, k0), (y) => y - 1.2);
      cheek(ua, Math.min(p1, k1), Math.max(p1, k1), footOf);
    }
    const hole = cut.gate ? gateRows((ua + ub) / 2, Math.ceil(cut.u1 * blocks - 1e-6) - 1) : null;
    if (hole && !cut.beside) addGate(m, point, cut.gate && o.packed ? U(cut.u1 - GATE_W / len) : ua, ub, hole[0], hole[1], o.marks);
    const isDark = o.dark?.((ua + ub) / 2) ?? false;
    const seats = Math.max(1, Math.round(((ub - ua) * bowl.length) / 0.58));
    // 壁の上端と最前列のあいだをふさぐ立ち上がり
    const [fa, fb] = [point(ua, k0, k0), point(ub, k0, k0)];
    const drop = k0 > 0 ? 1 : o.drop ?? 0.5;
    m.quad([fa[0], fa[1] - drop, fa[2]], [fb[0], fb[1] - drop, fb[2]], fb, fa, isDark ? DARK_HERE : 0xb9b6ad);
    const deck = k0 > 0 ? o.deck?.((ua + ub) / 2) : undefined;
    if (deck !== undefined) {
      const [wa, wb] = [bowl.at(ua, 0.05), bowl.at(ub, 0.05)];
      m.quad([wa.x, deck, wa.z], [wb.x, deck, wb.z], [fb[0], deck, fb[2]], [fa[0], deck, fa[2]], 0xaeaca4);
    }
    for (let k = k0; k < k1; k++) {
      if (hole && k >= hole[0] && k < hole[1]) continue;
      const concourse = !o.packed && rows > 20 && k === Math.floor(rows * 0.5);
      const tread = isDark ? DARK_HERE : cut.aisle ? o.aisle ?? 0xbebbb2 : concourse ? o.aisle ?? 0xbfbcb3 : o.tread ?? 0x8d8c88;
      // 踏み面
      const [a, b] = [point(ua, k, k), point(ub, k, k)];
      const [c, d] = [point(ub, k + 1, k), point(ua, k + 1, k)];
      m.quad(a, b, c, d, tread);
      if (k === k1 - 1) continue;
      // 背もたれ兼、次の段の立ち上がり
      const [e, f] = [point(ub, k + 1, k + 1), point(ua, k + 1, k + 1)];
      // 上の階との間は、通路の開いた壁になる
      const floorGap = e[1] - c[1] > 1.3;
      if (floorGap) {
        const [g, h] = [lerpP(d, f, 0.62), lerpP(c, e, 0.62)];
        m.quad(d, c, h, g, isDark ? DARK_HERE : 0x4a4d4f);
        m.quad(g, h, e, f, isDark ? DARK_HERE : 0xc9c6bd);
        continue;
      }
      const plain = isDark || cut.aisle || concourse;
      const seatColor = plain ? tread : o.color((ua + ub) / 2, k, rows);
      m.quad(d, c, e, f, seatColor, plain || o.bench ? undefined : [0, 0.52, seats / 4, 1]);
      if (plain) continue;
      // 座面。上や後ろから見たときも、席の色が見える
      const lift = (q: P3): P3 => [q[0], q[1] + 0.05, q[2]];
      const deep = o.bench ? 0.45 : 0.6;
      m.quad(lift(lerpP(d, a, deep)), lift(lerpP(c, b, deep)), lift(c), lift(d), seatColor, o.bench ? undefined : [0, 0.72, seats / 4, 0.9]);
      for (let i = 0; i < seats; i++) {
        const usual = rnd() <= crowd;
        if (crowd <= 0) continue;
        const t = (i + 0.5) / seats;
        const q = lerpP(lerpP(d, c, t), lerpP(a, b, t), 0.42);
        fans.push({ x: q[0], y: q[1] + 0.12, z: q[2], extra: !usual });
      }
    }
    // 外壁と最上段の手すり
    const [ta, tb] = [point(ua, k1, k1 - 1), point(ub, k1, k1 - 1)];
    const wallTop = 1.1;
    if (o.open) {
      // 床の裏と、背中の壁
      const under = (q: P3): P3 => [q[0], q[1] - 0.9, q[2]];
      m.quad(under(fa), under(ta), under(tb), under(fb), o.stripe !== undefined && i % 2 ? o.stripe : o.stripe !== undefined ? o.wall : 0x8e8d87);
      m.quad(under(ta), under(tb), [tb[0], tb[1] + 1.1, tb[2]], [ta[0], ta[1] + 1.1, ta[2]], o.wall);
      if (o.skirt) {
        o.outside.push({ a: [ta[0], o.skirt, ta[2]], b: [tb[0], o.skirt, tb[2]], ...o.facade });
        if (cut.aisle) m.beam([ta[0], o.skirt, ta[2]], under(ta), 1.1, o.pillar ?? 0xb4b2aa);
      } else if (cut.aisle) for (const q of [lerpP(fa, ta, 0.25), lerpP(fa, ta, 0.9)]) m.beam([q[0], 0, q[2]], under(q), 0.7, o.pillar ?? 0xa9a79f);
    } else o.outside.push({ a: [ta[0], ta[1] + wallTop, ta[2]], b: [tb[0], tb[1] + wallTop, tb[2]], ...o.facade });
  }
  // 端の側壁
  for (const c of [cuts[0], cuts[cuts.length - 1]]) {
    const [k0, k1] = span(U((c.u0 + c.u1) / 2));
    cheek(c === cuts[0] ? o.u0 : o.u1, k0, k1, footOf, o.open ? 0.6 : 0);
  }
}

/** 芝生席（土手）。depth が小さいときは、フェンスのすぐ外の地面 */
function addBerm(m: Mesher, bowl: Bowl, u0: number, u1: number, depth: number, color: number, crowd: number, rnd: () => number, fans: Fan[], dark?: (u: number) => boolean, darkColor = DARK) {
  const n = Math.max(2, Math.round((bowl.length * (u1 - u0)) / 5));
  const ds = [0.3, depth / 3, (depth * 2) / 3, depth];
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const [ua, ub] = [u0 + ((u1 - u0) * i) / n, u0 + ((u1 - u0) * (i + 1)) / n];
    const isDark = dark?.((ua + ub) / 2) ?? false;
    const pt = (u: number, d: number): P3 => {
      const g = bowl.at(u, d);
      return [g.x, bowl.y(u, d), g.z];
    };
    for (let k = 0; k < 3; k++) {
      const shade = c.set(isDark ? darkColor : color).multiplyScalar(0.94 + rnd() * 0.12).getHex();
      m.quad(pt(ua, ds[k]), pt(ub, ds[k]), pt(ub, ds[k + 1]), pt(ua, ds[k + 1]), shade);
    }
    const ground = (u: number): P3 => {
      const g = bowl.at(u, depth + 7);
      return [g.x, 0, g.z];
    };
    m.quad(pt(ua, depth), pt(ub, depth), ground(ub), ground(ua), color);
    if (isDark || depth < 4) continue;
    const people = Math.round(bowl.length * ((u1 - u0) / n) * crowd * 0.55 * Math.min(1.3, depth / 15));
    for (let q = 0; q < people; q++) {
      const g = pt(ua + (ub - ua) * rnd(), 0.8 + rnd() * (depth - 2));
      fans.push({ x: g[0], y: g[1] - 0.12, z: g[2] });
    }
    // 満員のときに増える分。木や建物の置き方が変わらないよう、別の乱数で置く
    const full = crowd > 0 ? Math.round(bowl.length * ((u1 - u0) / n) * 0.5 * Math.min(1.3, depth / 15)) : 0;
    const more = seeded(`berm/${i}/${bowl.length.toFixed(1)}`);
    for (let q = people; q < full; q++) {
      const g = pt(ua + (ub - ua) * more(), 0.8 + more() * (depth - 2));
      fans.push({ x: g[0], y: g[1] - 0.12, z: g[2], extra: true });
    }
  }
}

// ---------------------------------------------------------------------------
// 観客
// ---------------------------------------------------------------------------
const SHIRTS = [0xf4f5f3, 0xf4f5f3, 0xffffff, 0xe6ebf0, 0xf4f5f3, 0xd8e4ef, 0x31425f, 0x23272d, 0x5f87b8, 0xb84a45, 0xe3c566, 0x6d9a78, 0x8b8f95, 0xe7b9b4];
const HATS = [0x2a211c, 0x2a211c, 0x35291f, 0x1d1b1a, 0xf1efe8, 0xf1efe8, 0x24365e, 0xd9cba6, 0x8c2f2b];

// 1人1枚の板（いつもカメラを向く）に描く。体は必ずグラウンドを向いているものとして、
// 見ている角度に応じて正面・横顔・後ろ姿を描き分ける。vTurn＝体の正面の向き（x: 画面の右、y: 手前）
const CROWD_VERTEX = /* glsl */ `
  attribute vec3 aShirt; attribute vec3 aHat; attribute float aSeed;
  uniform float uTime;
  varying vec2 vP; varying vec2 vTurn; varying vec3 vShirt; varying vec3 vHat;
  void main() {
    vec3 base = instanceMatrix[3].xyz;
    vec4 mv = viewMatrix * modelMatrix * vec4(base, 1.0);
    vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    float s = 0.94 + 0.12 * fract(aSeed * 7.3);
    float bob = 0.02 * sin(uTime * (1.2 + fract(aSeed * 3.7)) + aSeed * 40.0);
    mv.xyz += vec3(position.x * 0.56 * s, 0.0, 0.0) + up * (position.y * 0.98 * s + bob);
    vec2 gaze = vec2(0.0, -26.0) - base.xz;
    float turn = 0.5 * (fract(aSeed * 13.7) - 0.5);
    gaze = normalize(mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * gaze);
    vec2 toCam = normalize(cameraPosition.xz - base.xz);
    vTurn = vec2(dot(gaze, vec2(toCam.y, -toCam.x)), dot(gaze, toCam));
    vP = position.xy; vShirt = aShirt; vHat = aHat;
    gl_Position = projectionMatrix * mv;
  }`;
const CROWD_FRAGMENT = /* glsl */ `
  varying vec2 vP; varying vec2 vTurn; varying vec3 vShirt; varying vec3 vHat;
  void main() {
    vec2 h = vec2(vP.x * 0.56, (vP.y - 0.80) * 0.98);
    float head = length(h) - 0.115;
    float shoulder = mix(0.40, 0.30, smoothstep(0.45, 0.68, vP.y));
    // 横から見ると体は薄く、ひざが前へ出る
    float bx = vP.x / mix(0.62, 1.0, abs(vTurn.y));
    float body = max(abs(bx) - shoulder, vP.y - 0.67 + 0.5 * max(0.0, abs(bx) - 0.14));
    float lap = max(abs(vP.x - 0.22 * vTurn.x) - 0.24 * abs(vTurn.x), abs(vP.y - 0.13) - 0.11);
    bool onLap = lap < body;
    body = min(body, lap);
    float d = min(head, body * 0.56);
    float aa = max(fwidth(d), 0.0005);
    float a = 1.0 - smoothstep(-aa, aa, d);
    if (a < 0.02) discard;
    vec3 skin = vec3(0.70, 0.43, 0.29);
    vec3 col;
    if (head < body * 0.56) {
      // 頭を球とみなし、体の向きに回した位置で顔と髪を分ける
      float depth = sqrt(max(0.0, 0.0132 - dot(h, h)));
      float front = h.x * vTurn.x + depth * vTurn.y;
      float side = abs(h.x * vTurn.y - depth * vTurn.x);
      bool hair = h.y > (front > 0.0 ? 0.03 - 1.5 * max(0.0, side - 0.06) : -0.085);
      col = hair ? vHat : skin;
      if (!hair && front > 0.0) {
        if (length(vec2(side - 0.040, (h.y + 0.008) * 0.75)) < 0.0095) col = vec3(0.05);
        if (side < 0.022 && abs(h.y + 0.062) < 0.005) col = vec3(0.35, 0.13, 0.10);
      }
    } else {
      float side = abs(bx);
      col = vShirt * (0.72 + 0.32 * vP.y);
      bool facing = vTurn.y > 0.0;
      // 首元、腕の境目、ひざに置いた手
      if (vP.y > 0.62 && side < (facing ? 0.10 : 0.06) - (0.67 - vP.y)) col = skin * 0.85;
      if (abs(side - 0.245) < 0.010 && vP.y < 0.52) col *= 0.6;
      if (facing && side > 0.245 && vP.y < 0.30) col = skin;
      if (onLap || (facing && vP.y < 0.14)) col = vec3(0.045, 0.05, 0.07);
    }
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** 席の埋まる早さ（0＝最初に埋まる、1＝最後）。ネット裏と内野の前のほうから埋まり、外野と上の段は後になる */
function fillsAt(f: Fan, r: number): number {
  const dist = Math.hypot(f.x, f.z);
  const popular = 2.4 - 1.7 * Math.min(1, dist / 115) - 0.5 * Math.min(1, f.y / 22);
  return 1 - (1 - r) ** (1 / Math.max(0.45, popular));
}

/**
 * 客の入りを変える。level は全席のうち埋まる割合（0〜1）。省くと、その球場のふだんの入り。
 * 席は組み立て済みで、描く人数だけを変えるので一瞬で終わる
 */
export function setAttendance(around: THREE.Object3D, level?: number): { shown: number; seats: number } {
  const crowds: THREE.InstancedMesh[] = [];
  around.traverse((o) => {
    if (o.userData.fillsAt) crowds.push(o as THREE.InstancedMesh);
  });
  const all = crowds.flatMap((c) => [...(c.userData.fillsAt as Float32Array)]).sort((a, b) => a - b);
  const want = Math.round(all.length * Math.max(0, Math.min(1, level ?? around.userData.usualCrowd ?? 1)));
  const edge = want >= all.length ? Infinity : all[want];
  let shown = 0;
  for (const c of crowds) {
    const at = c.userData.fillsAt as Float32Array;
    let n = 0;
    while (n < at.length && at[n] < edge) n++;
    // 画質を下げているときは、描く人数だけを減らす（入りの数は変えない）
    c.count = Math.ceil(n * graphics().crowd);
    c.visible = n > 0;
    shown += n;
  }
  return { shown, seats: all.length };
}

export function buildCrowd(fans: Fan[], eyes: { x: number; y: number; z: number }[], rnd: () => number): THREE.InstancedMesh {
  // 観客席カメラの目の前だけは空けておく
  const seated = fans.filter((f) => !eyes.some((e) => Math.hypot(f.x - e.x, f.z - e.z) < 2.4));
  // 服と帽子の色。ふだんいる人の分は rnd から先に決め、満員のときだけ来る人の分は別の乱数で決める（球場のほかの部品の乱数をずらさない）
  const own = seeded(`crowd/${seated.length}`);
  const looks = new Map(seated.filter((f) => !f.extra).map((f) => [f, [rnd(), rnd(), rnd(), rnd()]]));
  // 早く埋まる席から順に並べる。先頭から何人描くかで、客の入りを変えられる
  const list = seated.map((f) => ({ f, at: fillsAt(f, own()) })).sort((a, b) => a.at - b.at);
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0);
  const n = list.length;
  const shirt = new Float32Array(n * 3);
  const hat = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  const c = new THREE.Color();
  const uniforms = { uTime: { value: 0 } };
  const mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ vertexShader: CROWD_VERTEX, fragmentShader: CROWD_FRAGMENT, uniforms, alphaToCoverage: true, side: THREE.DoubleSide }), n);
  const mat = new THREE.Matrix4();
  list.forEach(({ f }, i) => {
    const [r0, r1, r2, r3] = looks.get(f) ?? [own(), own(), own(), own()];
    mesh.setMatrixAt(i, mat.makeTranslation(f.x, f.y, f.z));
    c.set(SHIRTS[Math.floor(r0 * SHIRTS.length)]).multiplyScalar(0.8 + r1 * 0.18).toArray(shirt, i * 3);
    c.set(HATS[Math.floor(r2 * HATS.length)]).toArray(hat, i * 3);
    seed[i] = r3;
  });
  mesh.userData.fillsAt = Float32Array.from(list, (x) => x.at);
  geo.setAttribute('aShirt', new THREE.InstancedBufferAttribute(shirt, 3));
  geo.setAttribute('aHat', new THREE.InstancedBufferAttribute(hat, 3));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
  mesh.raycast = () => {};
  mesh.onBeforeRender = () => {
    uniforms.uTime.value = (performance.now() / 1000) % 1000;
  };
  return mesh;
}

// ---------------------------------------------------------------------------
// 屋根
// ---------------------------------------------------------------------------
/** 屋根の先に並ぶ照明（屋根の a から b までの分） */
function addEaveLamps(m: Mesher, a: P3, b: P3) {
  const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
  const len = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dz, dx);
  const n = Math.max(1, Math.round(len / 1.3));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const at: P3 = [a[0] + dx * t, a[1] + (b[1] - a[1]) * t - 0.85, a[2] + dz * t];
    m.box(at, 0.95, 0.75, 0.6, yaw, 0xf6f8f4);
  }
}

function addRoof(m: Mesher, look: StadiumLook, back: Bowl, sides: SideBowl[]) {
  const r = look.roof;
  if (!r) return;
  const dOut = look.depth + 1.5;
  const inner = look.depth * (r.inner ?? (r.kind === 'FLAT' ? 0.42 : 0.3));
  const base = Math.max(back.y(0.5, look.depth), sides[0].y(0.3, look.depth)) + 4.2;
  const crown = r.kind === 'ARC' ? 3.2 : 0;
  // 左の端 → バックネット裏 → 右の端 を1本の帯として扱う
  const total = back.length + r.reach * 2;
  const at = (t: number, d: number) => {
    const s = t * total;
    if (s < r.reach) return sides[0].at(Math.max(0, (r.reach - s) / sides[0].length), d);
    if (s > r.reach + back.length) return sides[1].at((s - r.reach - back.length) / sides[1].length, d);
    return back.at((s - r.reach) / back.length, d);
  };
  const n = Math.max(24, Math.round(total / 3.4));
  /** 屋根の先の位置。ネット裏だけ前へ出る球場がある */
  const inAt = (t: number) => {
    if (r.innerBack === undefined) return inner;
    const over = Math.max(0, r.reach - t * total, t * total - r.reach - back.length);
    const k = Math.min(1, over / 26);
    return look.depth * r.innerBack * (1 - k) + inner * k;
  };
  const edge = (t: number) => Math.sin(Math.PI * t);
  const y = (t: number, d: number, i: number) => {
    const dIn = inAt(t);
    const k = (d - dIn) / (dOut - dIn);
    const wave = r.kind === 'WAVE' ? (i % 2 === 0 ? 1.5 : 0) : 0;
    const arch = crown * edge(t) + (r.kind === 'ARC' ? 1.6 * Math.sin(Math.PI * Math.min(1, k * 1.15)) : 0);
    return base + arch + wave + (1 - k) * (r.kind === 'TRUSS' ? 2.6 : 1.1);
  };
  const thick = r.kind === 'WAVE' ? 0.15 : 0.55;
  const p = (i: number, d: number, dy = 0): P3 => {
    const t = i / n;
    const g = at(t, d);
    return [g.x, y(t, d, i) + dy, g.z];
  };
  const frame = r.frame ?? new THREE.Color(r.color).multiplyScalar(0.55).getHex();
  const across = (t: number) => [0, 0.33, 0.66, 1].map((k) => inAt(t) + (dOut - inAt(t)) * k);
  for (let i = 0; i < n; i++) {
    const [ds, es] = [across(i / n), across((i + 1) / n)];
    const [dIn, eIn] = [ds[0], es[0]];
    for (let k = 0; k < 3; k++) {
      m.quad(p(i, ds[k], thick), p(i + 1, es[k], thick), p(i + 1, es[k + 1], thick), p(i, ds[k + 1], thick), r.color);
      m.quad(p(i, ds[k]), p(i, ds[k + 1]), p(i + 1, es[k + 1]), p(i + 1, es[k]), frame);
      if (r.solar && k > 0 && i % 7 !== 0) {
        // 屋根の上に細い列で並ぶ太陽光パネル
        for (let q = 0; q < 3; q++) {
          const q0 = ds[k] + ((ds[k + 1] - ds[k]) * (q + 0.2)) / 3;
          const q1 = q0 + (ds[k + 1] - ds[k]) * 0.17;
          const [e0, e1] = [q0 + es[k] - ds[k], q1 + es[k] - ds[k]];
          m.quad(p(i, q0, thick + 0.15), p(i + 1, e0, thick + 0.15), p(i + 1, e1, thick + 0.35), p(i, q1, thick + 0.35), 0x4a525b);
        }
      }
    }
    m.quad(p(i, dIn), p(i + 1, eIn), p(i + 1, eIn, thick), p(i, dIn, thick), r.color);
    m.quad(p(i, dOut), p(i + 1, dOut), p(i + 1, dOut, thick), p(i, dOut, thick), r.color);
    if (look.lights?.eaves) addEaveLamps(m, p(i, dIn, thick), p(i + 1, eIn, thick));
    if (r.posts && i % 4 === 2) {
      const d = dIn + (dOut - dIn) * 0.3;
      const top = p(i, d);
      m.beam([top[0], 1, top[2]], top, 0.42, frame);
      m.beam([top[0], top[1] - 4, top[2]], p(i, dIn, -0.1), 0.26, frame);
    }
    if (i % 2 === 0) {
      // 後ろの柱と、屋根を支える梁
      const top = p(i, dOut);
      m.beam([top[0], 0, top[2]], top, 0.5, frame);
      m.beam(p(i, dOut, -1.2), p(i, dIn, -0.15), 0.28, frame);
      if (r.kind === 'TRUSS') {
        m.beam(p(i, dOut, 3.2), p(i, dIn, thick + 0.1), 0.24, frame);
        m.beam(p(i, dOut, 3.2), p(i, dOut), 0.24, frame);
        m.beam(p(i, (dIn + dOut) / 2, 1.7), p(i, dOut), 0.18, frame);
      }
    }
  }
  for (const i of [0, n]) m.quad(p(i, inAt(i / n)), p(i, dOut), p(i, dOut, thick), p(i, inAt(i / n), thick), r.color);
}

/** 外野席の上段をおおう、弧の形の屋根。バックスクリーンのところは切れる */
function addOutRoof(m: Mesher, out: Bowl, look: StadiumLook, color: number, dark: (u: number) => boolean) {
  const n = Math.max(24, Math.round(out.length / 4));
  const frame = new THREE.Color(color).multiplyScalar(0.55).getHex();
  for (let i = 0; i < n; i++) {
    const [ua, ub] = [i / n, (i + 1) / n];
    if (dark(ua) || dark(ub)) continue;
    const depth = outDepthOf(look, ua + ub < 1);
    const p = (u: number, d: number, dy: number): P3 => {
      const g = out.at(u, d);
      return [g.x, out.y(u, depth) + 4 + (1 - d / depth) * 1.4 + dy, g.z];
    };
    const [d0, d1] = [depth * 0.5, depth + 1.5];
    m.quad(p(ua, d0, 0.4), p(ub, d0, 0.4), p(ub, d1, 0.4), p(ua, d1, 0.4), color);
    m.quad(p(ua, d0, 0), p(ua, d1, 0), p(ub, d1, 0), p(ub, d0, 0), frame);
    m.quad(p(ua, d0, 0), p(ub, d0, 0), p(ub, d0, 0.4), p(ua, d0, 0.4), color);
    m.quad(p(ua, d1, 0), p(ub, d1, 0), p(ub, d1, 0.4), p(ua, d1, 0.4), color);
    if (look.lights?.eaves) addEaveLamps(m, p(ua, d0, 0.4), p(ub, d0, 0.4));
    if (i % 2 === 0) {
      const top = p(ua, d1, 0);
      m.beam([top[0], 0, top[2]], top, 0.45, frame);
    }
  }
}

/** 外野席の上の階の、段差の壁（下の階の天井ぎわの通路）と、骨組みの屋根 */
function addTierFront(m: Mesher, spec: StadiumSpec, look: StadiumLook, t: OutTier, b: Bowl) {
  const base = outTierBase(spec, look, t);
  const front = b.y(0, 0);
  const n = Math.max(4, Math.round(b.length / 4));
  const color = t.fascia ?? 0xc9c6bd;
  const p = (u: number, d: number, y: number): P3 => {
    const q = b.at(u, d);
    return [q.x, y, q.z];
  };
  for (let i = 0; i < n; i++) {
    const [ua, ub] = [i / n, (i + 1) / n];
    // 上は手すり壁、下は暗い通路と柱
    const mid = Math.max(base, front - 1.1);
    m.quad(p(ua, 0, base - 0.4), p(ub, 0, base - 0.4), p(ub, 0, mid), p(ua, 0, mid), 0x23282c);
    m.quad(p(ua, -0.15, mid), p(ub, -0.15, mid), p(ub, -0.15, front + 0.55), p(ua, -0.15, front + 0.55), color);
    if (mid - base > 1.2) m.beam(p(ua, -0.1, base - 0.4), p(ua, -0.1, mid), 0.5, 0xb9b6ad);
    if (t.canopy !== undefined) {
      const top = b.y(0, t.depth);
      const [d0, d1] = [t.depth * 0.55, t.depth + 1.5];
      m.quad(p(ua, d0, top + 4.6), p(ub, d0, top + 4.6), p(ub, d1, top + 3.4), p(ua, d1, top + 3.4), 0xd9dcdc);
      m.quad(p(ua, d0, top + 4.3), p(ua, d1, top + 3.1), p(ub, d1, top + 3.1), p(ub, d0, top + 4.3), t.canopy);
      m.beam(p(ua, d0, top + 4.4), p(ub, d0, top + 4.4), 0.6, t.canopy);
      m.beam(p(ua, d1, 0), p(ua, d1, top + 3.3), 0.4, t.canopy);
      m.beam(p(ua, d1, top), p(ua, d0, top + 4.3), 0.3, t.canopy);
    }
  }
}

/** 席の並びの足もと。席の影が落ちるので、席の色に寄せた暗い灰色 */
const shadeOf = (c: number) => new THREE.Color(c).lerp(new THREE.Color(0x55575a), 0.55).getHex();

/** 上の段の下に見える、ガラス張りの個室席や通路の階。床の帯・手すり・ガラス・中の明かりを、階ごとに並べる */
function addSuites(m: Mesher, loop: ReturnType<typeof planLoop>, plan: NonNullable<StadiumLook['plan']>, st: PlanStand, [l0, l1]: number[]) {
  const n = Math.max(2, Math.round((l1 - l0) / 3.6));
  const slab = st.fascia ?? 0xc9c6bd;
  const row = (i: number) => {
    const w = spotAt(loop, l0 + ((l1 - l0) * i) / n);
    const near = spanAt(st.d0, i / n, w);
    const lip = planStandY(st, w, i / n, near) - 1.1;
    // すぐ下の段の、この場所での奥の端と高さ
    let [under, back] = [0, 0];
    for (const o of plan.stands) {
      if (o === st || o.turf) continue;
      const [a, b] = [lenAtDeg(loop, o.from), lenAtDeg(loop, o.to)];
      const at = l0 + ((l1 - l0) * i) / n;
      const l = [at - loop.total, at, at + loop.total].find((v) => v >= a && v <= b);
      if (l === undefined) continue;
      const t = (l - a) / Math.max(1e-6, b - a);
      const [o0, o1] = [spanAt(o.d0, t, w), spanAt(o.d1, t, w)];
      const y = planStandY(o, w, t, Math.min(o1, Math.max(o0, near + 1)));
      if (o0 < near + 1 && y < lip && y > under) [under, back] = [y, Math.min(o1, near + 9)];
    }
    return { w, near, lip, under, back };
  };
  const rows = Array.from({ length: n + 1 }, (_, i) => row(i));
  const put = (i: number, d: number, y: number): P3 => {
    const q = behind(rows[i].w, d);
    return [q.x, y, q.z];
  };
  for (let i = 0; i < n; i++) {
    const [a, b] = [rows[i], rows[i + 1]];
    const gap = Math.min(a.lip - a.under, b.lip - b.under);
    if (gap < 2.6) continue;
    const floors = Math.max(1, Math.round(gap / 3.9));
    for (let f = 0; f < floors; f++) {
      const y = (r: typeof a, k: number) => r.under + ((r.lip - r.under) * k) / floors;
      // 下の階ほど少し奥へ下がる。いちばん下は席の後ろの通路
      const d = (r: typeof a) => Math.max(r.near + 1.2 + (floors - 1 - f) * 0.25, f === 0 ? Math.min(r.back, r.near + 5) : 0);
      const [y0, y1] = [y(a, f), y(a, f + 1)];
      const [z0, z1] = [y(b, f), y(b, f + 1)];
      const [da, db] = [d(a), d(b)];
      const open = f === 0 && floors > 1;
      const glass = open ? 0x2b3034 : [0x55646c, 0x4a5960, 0x5f6e74, 0x505c62][(i * 7 + f * 3) % 4];
      // 個室：奥の面、上の明るい天井ぎわ、しきり
      m.quad(put(i, da + 1.4, y0), put(i + 1, db + 1.4, z0), put(i + 1, db + 1.4, z1), put(i, da + 1.4, y1), glass);
      if (!open) {
        m.quad(put(i, da + 1.35, y1 - 1.15), put(i + 1, db + 1.35, z1 - 1.15), put(i + 1, db + 1.35, z1 - 0.7), put(i, da + 1.35, y1 - 0.7), (i + f) % 3 ? 0xd9c9a2 : 0x8d8a7c);
        m.quad(put(i, da, y0 + 0.95), put(i, da + 1.4, y0 + 0.95), put(i, da + 1.4, y1), put(i, da, y1), 0x7d8182);
        m.quad(put(i, da + 1.4, y0 + 0.95), put(i, da, y0 + 0.95), put(i, da, y1), put(i, da + 1.4, y1), 0x7d8182);
        m.quad(put(i, da, y0 - 0.12), put(i + 1, db, z0 - 0.12), put(i + 1, db, z0 + 0.95), put(i, da, y0 + 0.95), slab);
        m.quad(put(i, da, y0 + 0.95), put(i + 1, db, z0 + 0.95), put(i + 1, db + 1.4, z0 + 0.95), put(i, da + 1.4, y0 + 0.95), 0x8f9292);
      } else if (i % 2 === 0) m.beam(put(i, da, y0 - 0.4), put(i, da, y1), 0.5, 0x9a9890);
      m.quad(put(i, da, y1 - 0.02), put(i, da + 1.4, y1 - 0.02), put(i + 1, db + 1.4, z1 - 0.02), put(i + 1, db, z1 - 0.02), 0x6c6f70);
      m.quad(put(i, Math.min(a.back, da) - 0.4, y0 + 0.02), put(i + 1, Math.min(b.back, db) - 0.4, z0 + 0.02), put(i + 1, db + 1.4, z0 + 0.02), put(i, da + 1.4, y0 + 0.02), 0x8c8a83);
    }
  }
}

/** 1区画ずつ実測した客席・屋根・看板の帯 */
function addPlan(zones: { m: Mesher; fans: Fan[] }[], extra: Mesher, spec: StadiumSpec, look: StadiumLook, base: { wall: number; outside: WallSegment[]; eyes: { x: number; z: number }[] }, rnd: () => number) {
  const plan = look.plan!;
  const loop = planLoop(spec, look);
  const zoneOf = (deg: number) => {
    const a = ((deg + 540) % 360) - 180;
    return zones[Math.abs(a) > 150 ? 0 : a < -46 ? 1 : a > 46 ? 2 : 3];
  };
  const reach = (st: { from: number; to: number }) => [lenAtDeg(loop, st.from), lenAtDeg(loop, st.to)];
  const inside = (st: { from: number; to: number }, deg: number) => [-360, 0, 360].some((k) => deg + k >= st.from && deg + k <= st.to);
  for (const st of plan.stands) {
    if (st.bare) continue;
    const [l0, l1] = reach(st);
    const { m, fans } = zoneOf((st.from + st.to) / 2);
    const at = (t: number, d: number) => behind(spot(t), d);
    const spot = (t: number) => spotAt(loop, l0 + (l1 - l0) * t);
    const near = (t: number) => spanAt(st.d0, t, spot(t));
    const far = (t: number) => spanAt(st.d1, t, spot(t));
    const [a0, b0] = [near(0), near(1)];
    const depth = Math.max(...(st.survey ? st.survey.map((_, i) => i / (st.survey!.length - 1)) : [0, 0.25, 0.5, 0.75, 1]).map((t) => far(t) - near(t)));
    // 奥行きの目盛りは区画の中でそろえ、端で浅くなる分は縮める
    // 段を水平に保つ客席では、縮めずに後ろの段を減らす
    const level = loop.level.get(st);
    const real = (t: number, d: number) => near(t) + (level !== undefined ? d : (d / depth) * (far(t) - near(t)));
    const mid = at(0.5, (a0 + b0) / 2);
    const bowl: Bowl = {
      at: (t, d) => at(t, real(t, d)),
      y: (t, d) => planStandY(st, spot(t), t, real(t, d), level),
      // 奥の列まで入れた、まん中の列の長さ
      length: (l1 - l0) * Math.min(1.7, 1 + (depth / 2 + (a0 + b0) / 2) / Math.max(30, Math.hypot(mid.x, mid.z - RING_CENTER_Z))),
    };
    const hidden = plan.stands.some((o) => o !== st && inside(o, (st.from + st.to) / 2) && spanAt(o.d1, 0.5, spot(0.5)) > far(0.5) + 1);
    const low = st.survey ? st.y0 === undefined : a0 < 1;
    if (st.turf) {
      addBerm(m, bowl, 0, 1, depth, st.turf, look.crowd * 0.4 * (st.crowd ?? 1), rnd, fans);
      continue;
    }
    addStand(m, bowl, {
      ...base, outside: hidden && !st.skirt ? [] : base.outside, open: st.open, skirt: st.skirt, pillar: st.pillar, aisle: 0xa19e97, packed: isParkKind(spec), tread: isParkKind(spec) ? shadeOf(st.colors[0]) : undefined, facade: st.facade && { kind: st.facade, color: st.wall }, u0: 0, u1: 1, depth, fine: st.steps ?? true, stripe: st.stripe, bench: st.bench, endWall: st.endWall,
      wall: st.open ? st.fascia ?? base.wall : base.wall,
      front: low ? 0.25 : 0,
      cut: low ? (t) => {
        const { s, top } = spot(t);
        const [s0, s1] = plan.dugoutGap ?? [9.2, 26.8];
        if (s > s0 && s < s1) return 3;
        return level !== undefined && top > level ? (top - level) / (typeof st.slope === 'number' ? st.slope : st.slope[0]) : 0;
      } : undefined,
      deck: (t) => spot(t).top || undefined,
      deep: level !== undefined ? (t) => far(t) - near(t) : undefined,
      drop: level !== undefined ? 1.2 : undefined,
      color: (_u, k, rows) => st.colors[Math.min(st.colors.length - 1, Math.floor((k / rows) * st.colors.length))],
      dark: st.dark ? () => true : undefined,
    }, look.crowd * (st.crowd ?? 1), rnd, fans);
    if (low || st.dark) continue;
    // 前面の手すり壁と、下の通路の暗がり・柱
    const n = Math.max(3, Math.round(bowl.length / 4));
    const y0 = bowl.y(0, 0);
    const unders = plan.stands.filter((o) => o !== st && inside(o, (st.from + st.to) / 2) && spanAt(o.d1, 0.5, spot(0.5)) <= near(0.5) + 6);
    const below = Math.max(0, ...unders.map((o) => planStandY(o, spot(0.5), 0.5, Math.min(near(0.5), spanAt(o.d1, 0.5, spot(0.5))))));
    // 下の客席が足もとまで来ている所では、通路の床を手前へ張り出さない
    const floorFrom = Math.min(3.4, Math.max(-4, ...unders.map((o) => spanAt(o.d1, 0.5, spot(0.5)) - near(0.5))));
    const floorColor = new THREE.Color(st.fascia ?? 0xffffff).getHSL({ h: 0, s: 0, l: 0 }).l < 0.12 ? 0x565b5e : 0xa5a29a;
    const p = (t: number, d: number, y: number): P3 => {
      const q = bowl.at(t, d);
      return [q.x, y, q.z];
    };
    for (let i = 0; i < n; i++) {
      const [ta, tb] = [i / n, (i + 1) / n];
      const lip = y0 - 1.1;
      m.quad(p(ta, -0.2, lip), p(tb, -0.2, lip), p(tb, -0.2, y0 + 0.7), p(ta, -0.2, y0 + 0.7), st.fascia ?? 0xc9c6bd);
      m.quad(p(ta, -0.2, lip), p(tb, -0.2, lip), p(tb, 3.5, lip), p(ta, 3.5, lip), 0x6c6f70);
      if ((st.open && !st.skirt) || lip - below < 0.8) continue;
      if (st.survey && lip - below > 2.6) continue;
      m.quad(p(ta, 3.5, below), p(tb, 3.5, below), p(tb, 3.5, lip), p(ta, 3.5, lip), 0x2c3135);
      m.beam(p(ta, 0.4, below - 0.5), p(ta, 0.4, lip), 0.55, floorColor === 0x565b5e ? 0x3c4146 : 0xb9b6ad);
      m.quad(p(ta, floorFrom, below), p(tb, floorFrom, below), p(tb, 3.5, below), p(ta, 3.5, below), floorColor);
    }
  }
  for (const st of plan.stands) if (st.survey && st.y0 !== undefined && !(st.open && !st.skirt)) addSuites(zoneOf((st.from + st.to) / 2).m, loop, plan, st, reach(st));
  for (const r of plan.roofs ?? []) {
    const [l0, l1] = reach(r);
    const n = Math.max(6, Math.round((l1 - l0) / 2.6));
    const frame = r.frame ?? new THREE.Color(r.color).multiplyScalar(0.55).getHex();
    const p = (i: number, k: number, dy = 0): P3 => {
      const t = i / n;
      const w = spotAt(loop, l0 + (l1 - l0) * t);
      const q = behind(w, spanAt(r.d0, t, w) + (spanAt(r.d1, t, w) - spanAt(r.d0, t, w)) * k);
      const [y0, y1] = r.survey ? [surveyAt(r.survey, 3, w), surveyAt(r.survey, 4, w)] : [r.y0, r.y1];
      return [q.x, y0 + (y1 - y0) * k + (r.crown ?? 0) * Math.sin(Math.PI * t) + dy, q.z];
    };
    for (let i = 0; i < n; i++) {
      extra.quad(p(i, 0, 0.5), p(i + 1, 0, 0.5), p(i + 1, 1, 0.5), p(i, 1, 0.5), r.color);
      extra.quad(p(i, 0), p(i, 1), p(i + 1, 1), p(i + 1, 0), frame);
      for (const k of [0, 1]) extra.quad(p(i, k), p(i + 1, k), p(i + 1, k, 0.5), p(i, k, 0.5), r.color);
      if (r.solar && i % 5 !== 0) for (const [k0, k1] of [[0.12, 0.46], [0.54, 0.88]]) extra.quad(p(i, k0, 0.62), p(i + 1, k0, 0.62), p(i + 1, k1, 0.72), p(i, k1, 0.72), 0x3f4852);
      if (r.lamps) addEaveLamps(extra, p(i, 0, 0.5), p(i + 1, 0, 0.5));
      if (i % 3 === 1) {
        const top = p(i, 0.96);
        extra.beam([top[0], r.post ?? 0, top[2]], top, r.ribs ?? 0.6, r.ribs ? 0xb4b2aa : frame);
        extra.beam(p(i, 0.96, -2.6), p(i, 0.05, -0.1), 0.36, frame);
      }
    }
    for (const i of [0, n]) extra.quad(p(i, 0), p(i, 1), p(i, 1, 0.5), p(i, 0, 0.5), r.color);
  }
  for (const w of plan.walls ?? []) {
    const [l0, l1] = reach(w);
    const n = Math.max(4, Math.round((l1 - l0) / 4));
    const p = (t: number, y: number, back = 0): P3 => {
      const s = spotAt(loop, l0 + (l1 - l0) * t);
      const q = behind(s, spanAt(w.d, t, s) + back);
      return [q.x, y, q.z];
    };
    for (let i = 0; i < n; i++) {
      const [ta, tb] = [i / n, (i + 1) / n];
      const shade = i % 3 === 0 ? 0.93 : 1;
      extra.quad(p(ta, w.y0 ?? 0), p(tb, w.y0 ?? 0), p(tb, w.y1), p(ta, w.y1), new THREE.Color(w.color).multiplyScalar(shade).getHex());
      if (w.facade) base.outside.push({ a: p(ta, w.y1, 0.3), b: p(tb, w.y1, 0.3), kind: w.facade });
    }
  }
  const petals = plan.petals;
  if (petals) {
    const [l0, l1] = reach(petals);
    const shade = (k: number) => new THREE.Color(petals.color).multiplyScalar(k).getHex();
    // u＝並びの中の位置 0〜1、k＝下から上へ 0〜1、w＝1枚の中の位置 0〜1
    const p = (u: number, k: number, w: number): P3 => {
      const s = spotAt(loop, l0 + (l1 - l0) * u);
      const [near, far] = [spanAt(petals.d0, u, s), spanAt(petals.d1, u, s)];
      // 板は中ほどがふくらみ、上へ行くほど立つ。高さは真後ろからポールへ向かって少しずつ低くなる
      const q = behind(s, near + (far - near) * Math.sin((k * Math.PI) / 2) + 1.3 * Math.sin(Math.PI * w) * k);
      const side = Math.abs(u - 0.5) * 2;
      const lift = (petals.y1 - petals.y0) * (1 - 0.2 * side * side) - 1.8 * (u < 0.5 ? 1 - w : w) ** 2;
      return [q.x, petals.y0 + lift * k, q.z];
    };
    for (let i = 0; i < petals.n; i++) for (let a = 0; a < 6; a++) for (let b = 0; b < 5; b++) {
      const at = (x: number, k: number) => {
        const gap = 0.02 + 0.05 * k;
        const w = x / 6;
        return p((i + gap + (1 - gap * 2) * w) / petals.n, k, w);
      };
      extra.quad(at(a, b / 5), at(a + 1, b / 5), at(a + 1, (b + 1) / 5), at(a, (b + 1) / 5), shade(a % 2 ? 1 : 0.95));
    }
    if (petals.towers) for (const deg of [-1, 1]) {
      const s = spotAt(loop, lenAtDeg(loop, 180 + deg * 4.2));
      const q = behind(s, spanAt(petals.d1, 0.5, s) + 2);
      extra.beam([q.x, 0, q.z], [q.x, petals.towers * 0.84, q.z], 3.8, shade(1.04));
      for (let i = 0; i < 4; i++) extra.beam([q.x, petals.towers * (0.84 + 0.04 * i), q.z], [q.x, petals.towers * (0.88 + 0.04 * i), q.z], 3.8 * (0.88 - 0.22 * i), shade(1.04));
    }
  }
  for (const o of plan.bands ?? []) {
    const [l0, l1] = reach(o);
    const n = Math.max(2, Math.round((l1 - l0) / (o.led ? 5 : 8)));
    const p = (t: number, y: number, back = 0): P3 => {
      const w = spotAt(loop, l0 + (l1 - l0) * t);
      const q = behind(w, spanAt(o.d, t, w) + back);
      return [q.x, y, q.z];
    };
    for (let i = 0; i < n; i++) {
      const [ta, tb] = [i / n, (i + (o.led ? 1 : 0.985)) / n];
      extra.quad(p(ta, o.y), p(tb, o.y), p(tb, o.y + o.h), p(ta, o.y + o.h), o.colors[i % o.colors.length]);
      extra.quad(p(ta, o.y, 0.3), p(tb, o.y, 0.3), p(tb, o.y + o.h, 0.3), p(ta, o.y + o.h, 0.3), 0x4a4f54);
    }
  }
}

/** 外野席のいちばん上に並ぶ看板・画面の帯。文字は入れない */
function addOutBand(m: Mesher, spec: StadiumSpec, look: StadiumLook, out: OutBowl) {
  const o = look.outBand;
  if (!o) return;
  const colors = [0xd8dcdd, 0x3f6fa8, 0xe6e2d4, 0xb5534b, 0xcfd6da, 0x4f8a63, 0xe0c878];
  const half = Math.atan((look.board.width / 2 + 1.5) / spec.center) * (180 / Math.PI);
  const step = o.led ? 1.5 : 4;
  for (let deg = -o.to, i = 0; deg < o.to; deg += step, i++) {
    const mid = deg + step / 2;
    if (Math.abs(mid - (look.board.deg ?? 0)) < half + step / 2) continue;
    const left = mid < 0;
    const d = outEdgeOf(look, left) - 0.6;
    const y = standTop(spec, look, left ? -1 : 1, Math.abs(mid)) + o.up;
    const p = (a: number, h: number, back = 0): P3 => {
      const phi = (a * Math.PI) / 180;
      if (look.outline) {
        const q = out.at(out.uAtDeg(a), d + 1.4 + back);
        return [q.x, y + h, q.z];
      }
      const r = fenceDistance(spec, Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi))) + d + back;
      return [r * Math.sin(phi), y + h, -r * Math.cos(phi)];
    };
    const [a, b] = [deg, deg + step - (o.led ? 0 : 0.25)];
    m.quad(p(a, 0), p(b, 0), p(b, o.h), p(a, o.h), o.led ? [0x16305e, 0x1b3b72][i % 2] : colors[i % colors.length]);
    m.quad(p(a, 0, 0.3), p(b, 0, 0.3), p(b, o.h, 0.3), p(a, o.h, 0.3), 0x4a4f54);
    m.beam(p(a, -o.up - 1, 0.5), p(a, o.h, 0.5), 0.25, 0x5a6066);
  }
}

// ---------------------------------------------------------------------------
// 照明塔
// ---------------------------------------------------------------------------
/** 照明塔に縦書きで掲げる文字 */
function towerSign(text: string): THREE.MeshBasicMaterial {
  const n = [...text].length;
  return new THREE.MeshBasicMaterial({
    transparent: true, alphaTest: 0.4, side: THREE.DoubleSide,
    map: canvasTexture(128, 128 * n, (c) => {
      c.clearRect(0, 0, 128, 128 * n);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = 'bold 112px sans-serif';
      c.fillStyle = '#e8ebec';
      [...text].forEach((ch, i) => c.fillText(ch, 64, 128 * i + 66));
    }),
  });
}

function addLights(g: THREE.Group, m: Mesher, spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook) {
  const l = look.lights;
  if (!l) return;
  const spots = towerSpots(spec, bm, look);

  const H = l.h ?? 33;
  const fore = l.style === 'ARM' ? ARM_M : 0;
  const lamps = new THREE.MeshBasicMaterial({
    map: canvasTexture(256, 128, (c) => {
      c.fillStyle = '#20252b';
      c.fillRect(0, 0, 256, 128);
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 8; x++) {
          const lamp = c.createRadialGradient(x * 32 + 16, y * 32 + 16, 2, x * 32 + 16, y * 32 + 16, 13);
          lamp.addColorStop(0, '#fbfcfd');
          lamp.addColorStop(0.75, '#c9d3da');
          lamp.addColorStop(1, '#5d676f');
          c.fillStyle = lamp;
          c.beginPath();
          c.arc(x * 32 + 16, y * 32 + 16, 13, 0, Math.PI * 2);
          c.fill();
        }
      }
    }),
    side: THREE.DoubleSide,
  });
  // 縦長は、灯の並びを90度回して使う
  const [pw, ph] = l.panel ?? (l.tall ? [4.2, 13] : [9, 4.6]);
  const panel = l.hex ? new THREE.CircleGeometry(pw / 2, 6) : l.round ? new THREE.CircleGeometry(4.2, 28) : l.tall ? new THREE.PlaneGeometry(ph, pw).rotateZ(Math.PI / 2) : new THREE.PlaneGeometry(pw, ph);
  const py = l.panel ? H + ph / 2 : H + 2.1 - (ph - 4.6) / 2;
  const sign = l.sign && towerSign(stadiumLabel(l.sign.text));
  for (const { x, z, deg } of spots) {
    const yaw = Math.atan2(-x, -30 - z);
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const at = (lx: number, y: number, lz = 0): P3 => [x + lx * c + lz * s, y, z - lx * s + lz * c];
    if (l.style === 'POLE') {
      m.beam(at(0, H * (l.foot === undefined ? 0 : 0.42)), at(0, H), 0.95, l.color);
      if (l.foot !== undefined) m.beam(at(0, 0), at(0, H * 0.42), 1.1, l.foot);
    } else if (l.style === 'WAIST') {
      // 足もとから中ほどへくびれ、灯の下でまた開く
      const half = [3.1, 2.1, 1.25, 0.85, 1.2, 2.2, 3.5];
      for (const q of [-1, 1]) for (let i = 0; i < 6; i++) m.beam(at(q * half[i], (H * i) / 6), at(q * half[i + 1], (H * (i + 1)) / 6 + (i === 5 ? 1.5 : 0)), 1.25, l.color);
      for (const [y, w] of [[H * 0.5, 0.9], [H * 0.86, 2.4]]) m.beam(at(-w, y), at(w, y), 0.5, l.color);
    } else if (l.style === 'ARM') {
      // 太い柱は 3/4 の高さから、灯の下までなめらかに曲がる
      const bend = (t: number): [number, number] => [ARM_M * (1 - Math.cos((t * Math.PI) / 2)), H * 0.76 + H * 0.24 * Math.sin((t * Math.PI) / 2)];
      for (const q of [-3, 3]) {
        m.beam(at(q, 0), at(q, H * 0.4), 1.5, l.color);
        m.beam(at(q, H * 0.4), at(q, H * 0.76), 1.25, l.color);
        for (let i = 0; i < 5; i++) {
          const [[a, y0], [b, y1]] = [bend(i / 5), bend((i + 1) / 5)];
          m.beam(at(q, y0, a), at(q, y1, b), 1.05, l.color);
        }
        m.beam(at(q, H, ARM_M - 1.2), at(q, H + 6, ARM_M - 1.2), 0.4, l.color);
      }
      for (const t of [0.25, 0.6, 0.95]) {
        const [a, y] = bend(t);
        m.beam(at(-3, y, a), at(3, y, a), 0.4, l.color);
      }
      m.beam(at(-3, bend(0.25)[1], bend(0.25)[0]), at(3, bend(0.95)[1], bend(0.95)[0]), 0.25, l.color);
      m.beam(at(3, bend(0.25)[1], bend(0.25)[0]), at(-3, bend(0.95)[1], bend(0.95)[0]), 0.25, l.color);
      for (const y of [0.1, 2, 4, 5.9]) m.beam(at(-pw / 2, H + y, ARM_M - 1.2), at(pw / 2, H + y, ARM_M - 1.2), 0.25, l.color);
      for (let i = 0; i <= 6; i++) m.beam(at(pw * (i / 6 - 0.5), H, ARM_M - 1.2), at(pw * (i / 6 - 0.5), H + 6, ARM_M - 0.4), 0.16, l.color);
    } else if (l.style === 'TWIN') {
      const w = l.gap ?? 1.8;
      for (const q of [-w, w]) m.beam(at(q, 0), at(q, H), l.gap ? 0.85 : 0.6, l.color);
      for (const y of [9, 18, 27]) m.beam(at(-w, y), at(w, y), 0.35, l.color);
    } else {
      const width = (y: number) => (l.style === 'FAN' ? 0.8 + 5.4 * Math.max(0, y / H - 0.35) : (2.1 - 1.0 * (y / H)) * (l.panel ? 1.35 : 1));
      const steps = 8;
      for (let i = 0; i < steps; i++) {
        const [y0, y1] = [(H * i) / steps, (H * (i + 1)) / steps];
        const [w0, w1] = [width(y0), width(y1)];
        for (const lz of [-0.9, 0.9]) {
          m.beam(at(-w0, y0, lz), at(-w1, y1, lz), 0.26, l.color);
          m.beam(at(w0, y0, lz), at(w1, y1, lz), 0.26, l.color);
          m.beam(at(-w0, y0, lz), at(w1, y1, lz), 0.14, l.color);
          m.beam(at(w0, y0, lz), at(-w1, y1, lz), 0.14, l.color);
        }
      }
    }
    if (l.hex || l.style === 'WAIST') for (const y of [-0.6, 0, 0.6]) m.box(at(0, py + (y * pw) / 2 - 0.15, -0.35), pw * (1 - Math.abs(y) * 0.55), 0.3, 0.6, yaw, l.color);
    else if (l.round) m.beam(at(0, H + 2.1, -0.6), at(0, H + 2.1, 0), 7.4, l.color);
    else m.box(at(0, py - ph / 2 - 0.2, fore - 0.35), pw + 0.4, ph + 0.4, 0.5, yaw, l.style === 'ARM' ? 0xdfe3e5 : 0x2b3036);
    const head = new THREE.Mesh(panel, lamps);
    head.position.set(...at(0, py, fore + 0.05));
    head.rotation.y = yaw;
    g.add(head);
    if (sign && l.sign!.at.includes(deg)) {
      // 外から読む向き。骨組みのすき間から見えるので、内側からは裏返しに見える
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 19.2), sign);
      plate.position.set(...at(0, H * 0.6, -1.3));
      plate.rotation.y = yaw + Math.PI;
      g.add(plate);
    }
  }
}

// ---------------------------------------------------------------------------
// スコアボード
// ---------------------------------------------------------------------------
export type ScoreboardPainter = (data: ScoreboardData | null) => void;
/** 得点板の盤面に付ける名前。大写しのカメラがこれを探す */
export const SCOREBOARD_FACE = 'SCOREBOARD_FACE';
/** 木の葉と幹の InstancedMesh の名前 */
export const TREE_CROWNS = 'TREE_CROWNS';
/** 大写しでも文字がにじまないよう、幅1024の割り付けをこの倍率で描く */
export const BOARD_SCALE = 2;

/** 時計の文字盤。square は角形（神宮） */
function paintClock(c: CanvasRenderingContext2D, x: number, y: number, r: number, dark = false, square = false) {
  c.fillStyle = dark ? (square ? '#1d4f78' : '#101315') : '#f3f4f1';
  c.beginPath();
  if (square) c.rect(x - r, y - r, r * 2, r * 2);
  else c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = dark ? '#f3f4f1' : '#1b1f22';
  c.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    c.lineWidth = r * (dark ? 0.1 : 0.06);
    c.beginPath();
    c.moveTo(x + Math.sin(a) * r * 0.76, y - Math.cos(a) * r * 0.76);
    c.lineTo(x + Math.sin(a) * r * 0.93, y - Math.cos(a) * r * 0.93);
    c.stroke();
  }
  for (const [a, len, lw] of [[(1.2 / 12) * Math.PI * 2, 0.5, 0.11], [(12 / 60) * Math.PI * 2, 0.7, 0.07]]) {
    c.lineWidth = r * lw;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.sin(a) * r * len, y - Math.cos(a) * r * len);
    c.stroke();
  }
}

/** 球場名・得点・カウントを並べる標準の得点板。幅1024・高さ H の割り付けで描く */
export function paintStandardBoard(
  c: CanvasRenderingContext2D,
  H: number,
  style: { title: string; background: string; ink: string; /** 右下に置くもの。時計か、短い文字 */ corner?: string },
  d: ScoreboardData | null,
) {
  const ink = style.ink;
  c.fillStyle = style.background;
  c.fillRect(0, 0, 1024, H);
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  const title = H * 0.17;
  c.fillStyle = ink;
  c.font = `bold ${Math.round(title * 0.62)}px sans-serif`;
  c.fillText(style.title, 512, title * 0.56, 900);
  const row = (H - title - 10) / 4;
  const y = (i: number) => title + row * i + row / 2;
  const innings = Math.max(9, d?.lineA.length ?? 0, d?.lineB.length ?? 0);
  // 10回以降は最後の9回分を出す
  const from = innings - 9;
  const cell = 54;
  const x = (i: number) => 280 + i * cell;
  /** 計・安打・失策の欄 */
  const sum = (i: number) => 280 + (9.4 + i * 1.12) * cell;
  // 明るい色の板でも白い数字が読めるよう、得点欄を濃くする
  c.fillStyle = ink === '#1c2328' ? 'rgba(0,0,0,0.72)' : 'rgba(0,0,0,0.42)';
  c.fillRect(22, title + row, 980, row * 2);
  c.strokeStyle = 'rgba(255,255,255,0.24)';
  c.lineWidth = 2;
  for (let i = 0; i <= 10; i++) {
    c.beginPath();
    c.moveTo(x(i) - cell / 2, title + 4);
    c.lineTo(x(i) - cell / 2, title + row * 3);
    c.stroke();
  }
  c.beginPath();
  c.moveTo(22, title + row * 2);
  c.lineTo(1002, title + row * 2);
  c.stroke();
  c.font = `bold ${Math.round(Math.min(row * 0.72, 50))}px sans-serif`;
  c.fillStyle = ink;
  for (let i = 0; i < 9; i++) c.fillText(String(from + i + 1), x(i), y(0));
  ['計', 'H', 'E'].forEach((s, i) => c.fillText(s, sum(i), y(0)));
  c.fillStyle = '#ffffff';
  ([[d?.nameA, d?.lineA, d?.totalA, d?.hitsA, d?.errorsA], [d?.nameB, d?.lineB, d?.totalB, d?.hitsB, d?.errorsB]] as const).forEach(([name, line, ...sums], r) => {
    if (name === undefined) return;
    c.fillStyle = '#ffffff';
    c.fillText(name, 140, y(r + 1), 220);
    for (let i = 0; i < 9; i++) c.fillText(line?.[from + i] ?? '', x(i), y(r + 1));
    c.fillStyle = '#ffd84d';
    sums.forEach((v, i) => c.fillText(String(v), sum(i), y(r + 1), cell));
  });
  const lamps: [string, number, number, string][] = [['B', d?.balls ?? 0, 3, '#4be07c'], ['S', d?.strikes ?? 0, 2, '#ffd23f'], ['O', d?.outs ?? 0, 2, '#ff5a4a']];
  let lx = 150;
  for (const [label, on, max, lit] of lamps) {
    c.fillStyle = ink;
    c.fillText(label, lx, y(3));
    for (let i = 0; i < max; i++) {
      c.fillStyle = i < on ? lit : 'rgba(0,0,0,0.5)';
      c.beginPath();
      c.arc(lx + 52 + i * 46, y(3), Math.min(17, row * 0.32), 0, Math.PI * 2);
      c.fill();
    }
    lx += 90 + max * 46;
  }
  if (style.corner === 'CLOCK') paintClock(c, 930, y(3), Math.min(row * 0.46, 34));
  else if (style.corner) {
    c.fillStyle = ink;
    c.font = `bold ${Math.round(Math.min(row * 0.42, 26))}px sans-serif`;
    c.textAlign = 'right';
    c.fillText(style.corner, 996, y(3), 330);
  }
}


/**
 * 横浜スタジアムの得点板。白い枠の奥行きのある箱に、大きな黒い画面（w × h、下端 y0）。
 * 上は水色の帯、下の段は左に時計。実物の広告は描かず、色だけを置く。
 */
function buildYokohamaBoard(g: THREE.Group, m: Mesher, z: number, front: number, w: number, h: number, y0: number, foot: { w: number; color: number }) {
  const [WHITE, SKY, STEEL] = [0xe3e8ea, 0x4ba6d6, 0xb9c1c6];
  const [deep, edge, under, over] = [4, 0.7, 3.1, 2.7];
  const [bottom, top] = [y0 - under, y0 + h + 0.6 + over];
  const full = w + edge * 2;
  const mid = front - deep / 2;
  // 箱：側面と背面は白い板。画面の面より少し引っこめて、枠を前に出す
  m.box([0, bottom, mid - 0.05], full, top - bottom, deep, 0, WHITE);
  for (const s of [-1, 1]) {
    // 側面の下のほうに、換気口の横の筋と、点検用の扉
    for (let i = 0; i < 7; i++) m.box([s * (full / 2 + 0.03), bottom + 0.7 + i * 0.42, mid - 0.4], 0.08, 0.2, 2, 0, STEEL);
    for (const y of [0.34, 0.6, 0.84]) m.box([s * (full / 2 + 0.03), bottom + (top - bottom) * y, mid], 0.06, 0.08, deep, 0, STEEL);
    m.box([s * (w / 2 + edge / 2), bottom, front], edge, top - bottom, 0.3, 0, WHITE);
  }
  // 上の帯：白い縁の中に水色
  m.box([0, top - over, front], full, over, 0.34, 0, WHITE);
  m.box([0, top - over + 0.3, front + 0.06], full - 0.6, over - 0.6, 0.34, 0, SKY);
  m.box([0, y0 - 0.12, front], full, 0.36, 0.34, 0, WHITE);
  m.box([0, bottom, front], full, 0.3, 0.34, 0, WHITE);
  // 上に並ぶ照明と、高さのちがう細い棒
  for (const x of [-0.4, -0.2, 0, 0.2, 0.4]) m.box([x * w, top, front - 0.2], 0.55, 0.45, 0.7, 0, 0x2a3036);
  ([[-0.46, 4.4], [-0.24, 4.3], [0, 6.4], [0.2, 4], [0.4, 3.8]] as const).forEach(([x, tall]) => m.beam([x * w, top, mid], [x * w, top + tall, mid], 0.13, 0xd9dcde));
  // 足もと：引っこんだ灰色の建物、青い壁、白い丸柱2本
  m.box([0, 0, z - 1.6], w * 0.98, bottom, 2.4, 0, 0x9da6ad);
  m.box([0, 0, z], foot.w, bottom, 1, 0, foot.color);
  for (const s of [-1, 1]) m.beam([s * (foot.w / 2 + 0.7), 0, front - 0.2], [s * (foot.w / 2 + 0.7), bottom, front - 0.2], 1.3, 0xe9edee);

  // 下の段：時計と、色だけの表示
  const [pw, ph] = [w, under - 0.42];
  const H = Math.round((1024 * ph) / pw);
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshBasicMaterial({ map: canvasTexture(1024, H, (c) => {
    c.fillStyle = '#12161b';
    c.fillRect(0, 0, 1024, H);
    const tile = (x: number, wide: number, paint: string) => {
      c.fillStyle = paint;
      c.fillRect(x, 4, wide, H - 8);
    };
    tile(4, 122, '#1d4487');
    tile(134, 176, '#1b2027');
    tile(318, 374, '#b23a3c');
    tile(700, 176, '#1b2027');
    tile(884, 136, '#4b9ac8');
    paintClock(c, 65, H / 2, H * 0.42, true);
  }) }));
  strip.position.set(0, bottom + 0.3 + ph / 2, front + 0.02);
  g.add(strip);
}

function buildBoard(parent: THREE.Group, spec: StadiumSpec, look: StadiumLook): ScoreboardPainter {
  if (look.board.shape === 'KOSHIEN') return buildKoshienBoard(parent, spec, look, SCOREBOARD_FACE);
  if (look.board.shape === 'JINGU') return buildJinguBoard(parent, spec, look, BOARD_SCALE, SCOREBOARD_FACE, (c, r) => paintClock(c, r, r, r, true, true));
  const { shape, color, width: w } = look.board;
  // 本塁から見た方角に合わせて、板ごと回す
  const phi = ((look.board.deg ?? 0) * Math.PI) / 180;
  const g = new THREE.Group();
  g.rotation.y = -phi;
  parent.add(g);
  const m = new Mesher();
  const screen = look.screen;
  const h = look.board.h ?? (screen ? Math.max(5.2, Math.min(7.8, w * 0.35)) : shape === 'TOWER' ? 12 : w > 30 ? 8.6 : 7.8);
  const z = -(fenceDistance(spec, phi) + (look.board.back ?? 3.2));
  // 客のいる外野席の後ろに立つ板は、その高さの上に載せる
  const seatTop = look.board.back ? outStandY(spec, look, look.board.back) - spec.fenceHeight : 0;
  const y0 = look.board.y ?? (screen ? spec.fenceHeight + (look.board.low ?? 1) + seatTop : spec.fenceHeight + (look.board.up ?? 0) + (shape === 'TOWER' ? 6.5 : 5.2 + seatTop * 0.5));
  const front = z + 0.62;
  // 打者から見て球が見やすい暗い壁と、その上の得点板
  const screenW: Record<BoardShape, number> = {
    SLAB: w, WIDE: w * 0.8, TRAPEZOID: w * 0.62, TOP_HEAVY: w * 0.6, STEPPED: w * 0.9, TOWER: w * 1.05, CLOCK_TOWER: w, DOMED: w, KOSHIEN: 0, JINGU: 0, YOKOHAMA: 0,
  };
  const lifted = Boolean(look.board.up);
  if (shape === 'YOKOHAMA') buildYokohamaBoard(g, m, z, front, w, h, y0, look.board.foot!);
  else if (screen) {
    // 打者の正面の壁は、得点板とは別の建物。鉄板の継ぎ目と、裏から支える柱
    const a = (screen.deg * Math.PI) / 180;
    const sz = -(fenceDistance(spec, a) + (look.board.back ?? 3.2));
    const sm = new Mesher();
    sm.box([0, 0, sz], screen.w, screen.h, 0.7, 0, screen.color);
    const seam = new THREE.Color(screen.color).multiplyScalar(0.72).getHex();
    const n = Math.max(3, Math.round(screen.w / 2.4));
    for (let i = 1; i < n; i++) sm.box([-screen.w / 2 + (screen.w * i) / n, 0, sz + 0.36], 0.09, screen.h, 0.06, 0, seam);
    for (let i = 0; i <= 3; i++) {
      const x = screen.w * (i / 3 - 0.5) * 0.92;
      sm.beam([x, screen.h * 0.85, sz - 0.4], [x, 0, sz - 3], 0.3, 0x7d8387);
    }
    const holder = new THREE.Group();
    holder.rotation.y = -a;
    holder.add(sm.build());
    parent.add(holder);
    for (const x of [-w * 0.36, 0, w * 0.36]) m.box([x, 0, z - 0.2], 0.8, y0, 0.8, 0, 0x8d9398);
  } else if (look.board.legs) {
    for (let i = 0; i < 5; i++) {
      const x = w * 0.9 * (i / 4 - 0.5);
      m.box([x, 0, z], 0.42, y0, 0.42, 0, 0x8d9398);
      m.beam([x, y0, z - 0.3], [x, 0, z - 2.6], 0.24, 0x7d8387);
    }
  } else if (look.board.foot) {
    m.box([0, 0, z], look.board.foot.w, y0, 1.2, 0, look.board.foot.color);
    if (look.board.face) {
      // 鉄板の継ぎ目
      const seam = new THREE.Color(look.board.foot.color).multiplyScalar(0.8).getHex();
      const n = Math.max(3, Math.round(look.board.foot.w / 2.4));
      for (let i = 1; i < n; i++) m.box([look.board.foot.w * (i / n - 0.5), 0, z + 0.6], 0.08, y0, 0.05, 0, seam);
    }
    for (const x of [-0.42, 0.42]) m.box([x * w, 0, z - 1.4], 1.6, y0 + 1, 1.6, 0, 0x4a4f54);
  } else if (screenW[shape] > 0) m.box([0, 0, z], lifted ? 26 : screenW[shape], (lifted ? spec.fenceHeight + 5 : y0) + 0.4, 1.2, 0, DARK);
  if (shape === 'TRAPEZOID') {
    m.box([0, y0, z], w * 0.8, h + 0.6, 1.2, 0, color, w + 1);
  } else if (shape !== 'YOKOHAMA' && !look.board.twin) {
    m.box([0, y0, z], w + 0.8, h + 0.6, 1.2, 0, color);
  }
  const tower = look.board.face?.clock === 'TOP';
  if (look.board.face && !look.board.twin) {
    // 盤面のまわりの縁。盤面より少し手前に出る
    const rim = look.board.rim ?? new THREE.Color(color).multiplyScalar(0.62).getHex();
    const rw = shape === 'TRAPEZOID' ? 0 : w;
    if (rw) {
      for (const yy of [y0 + 0.02, y0 + h + 0.32]) m.box([0, yy, z + 0.66], rw + 0.8, 0.27, 0.2, 0, rim);
      for (const sx of [-1, 1]) m.box([sx * (rw / 2 + 0.2), y0 + 0.02, z + 0.66], 0.38, h + 0.57, 0.2, 0, rim);
    }
    // 裏の点検台と、支える骨組み
    m.box([0, y0 + 0.1, z - 1.3], w * 0.9, 0.12, 1.3, 0, 0x7d8387);
    m.beam([-w * 0.45, y0 + 1.2, z - 1.9], [w * 0.45, y0 + 1.2, z - 1.9], 0.07, 0x9aa1a6);
    for (let i = 0; i <= 4; i++) {
      const x = w * 0.9 * (i / 4 - 0.5);
      m.beam([x, y0 + 0.1, z - 1.9], [x, y0 + 1.2, z - 1.9], 0.07, 0x9aa1a6);
      m.beam([x, y0 + h * 0.9, z - 0.6], [x, y0 + 0.2, z - 1.8], 0.12, 0x7d8387);
    }
    // 板の上に突き出た時計の塔
    if (tower && shape === 'SLAB') m.box([0, y0 + h + 0.59, z], 3.4, 3, 1.2, 0, color);
  }
  if (shape === 'STEPPED') {
    m.box([0, y0 + h + 0.6, z], w * 0.55, 1.5, 1.1, 0, color);
    m.box([0, y0 + h + 2.1, z], w * 0.25, 1.1, 1.0, 0, color);
  }
  if (shape === 'CLOCK_TOWER') {
    m.box([0, y0 + h + 0.6, z], w * 0.42, 1.3, 1.2, 0, color);
    m.box([0, y0 + h + 1.9, z], 4.6, 4.2, 1.2, 0, color);
  }
  if (shape === 'DOMED') {
    const n = 14;
    for (let i = 0; i < n; i++) {
      const at = (k: number): P3 => [-(w + 0.8) / 2 + ((w + 0.8) * k) / n, y0 + h + 0.6 + 2.6 * Math.sin((Math.PI * k) / n), z + 0.6];
      const [p, q] = [at(i), at(i + 1)];
      m.quad([p[0], y0 + h + 0.6, p[2]], [q[0], y0 + h + 0.6, q[2]], q, p, color);
    }
  }
  const signs = look.board.signs;
  const tile = (colors: number[], x0: number, x1: number, yy: number, hh: number) => colors.forEach((paint2, i) => {
    const s = (x1 - x0) / colors.length;
    m.box([x0 + s * (i + 0.5), yy, z], s - 0.16, hh, 1.3, 0, paint2);
  });
  if (signs?.top) tile(signs.top, -w / 2 - 0.4, w / 2 + 0.4, y0 + h + 0.7, 2.5);
  if (signs?.under) tile(signs.under, -w * 0.36, w * 0.36, y0 - 3.3, 3.1);
  if (signs?.side) for (const s of [-1, 1]) signs.side.forEach((paint2, i, all) => {
    const hh = (h + 1.6) / all.length;
    m.box([s * (w / 2 + 2.3), y0 - 0.5 + hh * i, z], 3.5, hh - 0.15, 1.3, 0, paint2);
  });
  const top = y0 + h + (shape === 'CLOCK_TOWER' ? 1.9 : 0.6) + (signs?.top ? 2.6 : 0);
  const poles = look.board.twin || lifted || shape === 'YOKOHAMA' ? [] : [-0.34, 0, 0.34];
  if (tower) poles[1] = 0.17;
  if (tower) poles.push(-0.17);
  for (const x of poles) m.beam([x * w, top, z], [x * w, top + 6.5, z], 0.12, 0xd9dcde);
  g.add(m.build());

  const clockFace = (geo: THREE.BufferGeometry, y: number, zz: number, dark: boolean, square: boolean) => {
    const face = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: canvasTexture(128, 128, (c) => paintClock(c, 64, 64, square ? 64 : 63, dark, square)) }));
    face.position.set(0, y, zz);
    g.add(face);
  };
  if (shape === 'CLOCK_TOWER') clockFace(new THREE.CircleGeometry(1.75, 32), y0 + h + 4, front + 0.04, false, false);
  if (tower && shape === 'SLAB') clockFace(new THREE.CircleGeometry(1.25, 32), y0 + h + 2.15, front + 0.03, true, false);
  if (tower && shape === 'STEPPED') clockFace(new THREE.CircleGeometry(1.15, 32), y0 + h + 1.95, z + 0.6, true, false);

  const canvas = document.createElement('canvas');
  const W = 1024 * BOARD_SCALE;
  canvas.width = W;
  canvas.height = Math.round((W * h) / w);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const c = canvas.getContext('2d', CPU_CANVAS)!;
  const H = canvas.height;
  c.scale(BOARD_SCALE, BOARD_SCALE);
  const css = `#${color.toString(16).padStart(6, '0')}`;
  const ink = new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 }).l > 0.5 ? '#1c2328' : '#f2f4ef';
  const corner = shape === 'CLOCK_TOWER' || shape === 'YOKOHAMA' ? undefined : 'CLOCK';
  const paint: ScoreboardPainter = (d) => {
    if (look.board.face) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      paintBoardFace(c, W, H, { face: look.board.face, title: stadiumLabel(spec.name), frame: css, ink, clock: (x, y, r) => paintClock(c, x, y, r, ink !== '#1c2328') }, d);
      tex.needsUpdate = true;
      return;
    }
    const high = H / BOARD_SCALE;
    const tint = look.board.lineups;
    if (tint === undefined) paintStandardBoard(c, high, { title: stadiumLabel(spec.name), background: css, ink, corner }, d);
    else {
      // まん中に得点、左右に先攻・後攻の打順
      const mid = Math.min(640, high * 3);
      const side = (1024 - mid) / 2;
      const hex = (k: number) => new THREE.Color(tint).multiplyScalar(k).getStyle();
      c.fillStyle = hex(1);
      c.fillRect(0, 0, 1024, high);
      c.save();
      c.translate(side, 0);
      c.scale(mid / 1024, mid / 1024);
      paintStandardBoard(c, (high * 1024) / mid, { title: stadiumLabel(spec.name), background: css, ink, corner }, d);
      c.restore();
      const cols = side > high * 1.5 ? 3 : 1;
      const rowsPer = 9 / cols;
      ([[d?.nameA, d?.lineupA, 'A', 0], [d?.nameB, d?.lineupB, 'B', 1024 - side]] as const).forEach(([name, lineup, which, x0]) => {
        const head = high * (cols === 1 ? 0.1 : 0.22);
        const row = (high - head) / rowsPer;
        c.textBaseline = 'middle';
        c.textAlign = 'center';
        c.fillStyle = hex(1.7);
        c.fillRect(x0 + 4, 2, side - 8, head - 3);
        c.fillStyle = '#ffffff';
        c.font = `bold ${Math.round(head * 0.78)}px sans-serif`;
        if (name) c.fillText(name, x0 + side / 2, head * 0.52, side - 16);
        const cw = (side - 8) / cols;
        for (let i = 0; i < 9; i++) {
          const [cx, cy] = [x0 + 4 + Math.floor(i / rowsPer) * cw, head + row * ((i % rowsPer) + 0.5)];
          const now = d?.batting === which && lineup?.current === i;
          c.fillStyle = now ? '#c9302c' : hex(i % 2 ? 0.62 : 0.78);
          c.fillRect(cx + 1, cy - row / 2 + 1, cw - 2, row - 2);
          const size = Math.round(Math.min(row * 0.74, cw * 0.2));
          c.font = `bold ${size}px sans-serif`;
          c.fillStyle = '#ffe27a';
          c.fillText(String(i + 1), cx + size * 0.7, cy);
          const b = lineup?.batters[i];
          if (!b) continue;
          c.fillStyle = '#ffffff';
          c.fillText(b.pos, cx + size * 1.8, cy);
          c.fillText(b.name, cx + size * 2.5 + (cw - size * 2.7) / 2, cy, cw - size * 2.8);
        }
      });
    }
    tex.needsUpdate = true;
  };
  paint(null);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w * (shape === 'TRAPEZOID' ? 0.84 : 1), h), new THREE.MeshBasicMaterial({ map: tex }));
  face.name = SCOREBOARD_FACE;
  if (look.board.twin) {
    // 左右の内野席の先に、1枚ずつ掲げる
    for (const sign of [-1, 1]) {
      const { deg, dist, y } = look.board.twin;
      const a = (sign * deg * Math.PI) / 180;
      const holder = new THREE.Group();
      const frame = new Mesher();
      frame.box([0, -0.4, -0.7], w + 1, h + 0.8, 1.2, 0, color);
      const copy = face.clone();
      copy.position.set(0, h / 2, 0);
      holder.add(frame.build(), copy);
      holder.position.set(dist * Math.sin(a), y, -dist * Math.cos(a));
      // 本塁のあたりへ向ける
      holder.rotation.y = Math.atan2(-holder.position.x, -6 - holder.position.z);
      parent.add(holder);
    }
    return paint;
  }
  face.position.set(0, y0 + 0.3 + h / 2, front + 0.03);
  g.add(face);
  return paint;
}

/** フェンスの距離表示（球場データの実寸） */
export function addDistanceMarks(g: THREE.Group, spec: StadiumSpec) {
  // 大リーグの球場は、塀に書いてあるとおりのフィート。福岡は m
  const marks: [number, string][] = parkOf(spec)?.marks ?? ([
    [-42.5, spec.leftFoulLine ?? spec.foulLine],
    [0, spec.center],
    [42.5, spec.rightFoulLine ?? spec.foulLine],
  ] as const).map(([deg, meters]) => [deg, String(Math.round(meters))]);
  for (const [deg, text] of marks) {
    const phi = (deg * Math.PI) / 180;
    const top = Math.min(spec.fenceSolid ?? Infinity, fenceHeightAt(spec, phi));
    const mlb = isParkKind(spec);
    const h = mlb ? Math.min(1.9, top * 0.66) : Math.min(1.5, top * 0.55);
    const eps = mlb ? (h * 0.95) / fenceDistance(spec, phi) : 0.004;
    const at = (a: number) => {
      const r = fenceDistance(spec, a) - 0.09;
      return new THREE.Vector3(r * Math.sin(a), 0, -r * Math.cos(a));
    };
    const t = at(phi + eps).sub(at(phi - eps));
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(h * 2.4, h),
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        map: canvasTexture(256, 106, (c) => {
          c.font = 'bold 104px sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillStyle = '#f5f6f2';
          c.fillText(text, 128, 58, 250);
        }),
      }),
    );
    const spot = at(phi);
    if (mlb) {
      // 塀の折れ目では、板の両端が塀へもぐらないところまで手前へ出す
      const n = new THREE.Vector3(-spot.x, 0, -spot.z).normalize();
      const reach = Math.max(...[-1, -0.5, 0.5, 1].map((k) => at(phi + eps * k).sub(spot).dot(n)));
      spot.addScaledVector(n, Math.max(0, reach) + 0.02);
    }
    mesh.position.copy(spot).setY(top * 0.5);
    mesh.rotation.y = Math.atan2(-t.z, t.x);
    g.add(mesh);
  }
}

// ---------------------------------------------------------------------------
// 周りの景色
// ---------------------------------------------------------------------------
/** 遠くの稜線。r＝距離、h＝高さの幅 */
/** span＝見える方角 [from, to]（度）。端へ向かって低くなる */
export function buildRidge(r: number, h0: number, h1: number, near: number, far: number, phase: number, span?: [number, number]): THREE.Mesh {
  const m = new Mesher();
  const n = 288;
  const height = (i: number) => {
    const a = (i / n) * Math.PI * 2 + phase;
    const v = 0.5 + 0.24 * Math.sin(a * 3) + 0.15 * Math.sin(a * 7 + 1.7) + 0.08 * Math.sin(a * 17 + 0.4) + 0.03 * Math.sin(a * 41);
    const h = h0 + (h1 - h0) * Math.max(0, v);
    if (!span) return h;
    const deg = (((i / n) * 360 - span[0]) % 360 + 360) % 360;
    const w = (span[1] - span[0] + 360) % 360 || 360;
    return deg > w ? -1 : h * Math.min(1, deg / 30, (w - deg) / 30);
  };
  for (let i = 0; i < n; i++) {
    const pt = (k: number, y: number): P3 => {
      const a = (k / n) * Math.PI * 2;
      return [r * Math.sin(a), y, -r * Math.cos(a)];
    };
    const [ha, hb] = [height(i), height(i + 1)];
    m.quad(pt(i, -1), pt(i + 1, -1), pt(i + 1, hb * 0.55), pt(i, ha * 0.55), near);
    m.quad(pt(i, ha * 0.55), pt(i + 1, hb * 0.55), pt(i + 1, hb), pt(i, ha), far);
  }
  const mesh = m.build();
  (mesh.material as THREE.Material).dispose();
  mesh.material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  return mesh;
}

function addBackdrop(g: THREE.Group, spec: StadiumSpec, look: StadiumLook, rnd: () => number) {
  const has = (b: Backdrop) => look.backdrop.includes(b);
  const clear = Math.max(outEdgeOf(look, true), outEdgeOf(look, false)) + 6;

  const ground = new THREE.Mesh(new THREE.CircleGeometry(460, 48), new THREE.MeshBasicMaterial({ color: surroundingGroundColor(look) }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.03;
  g.add(ground);

  const range = look.ridge;
  if (range) g.add(buildRidge(445, range.h[0], range.h[1], 0x7d97a4, 0x8fa8b8, 0.6, [range.from, range.to]));
  else if (has('MOUNTAINS')) g.add(buildRidge(430, 34, 92, 0x7f9bb0, 0x8fa9bd, 0.6));
  if (has('HILLS')) g.add(buildRidge(300, 20, 52, 0x4b6f45, 0x5c8053, 2.1));

  if (has('FUJI')) {
    const m = new Mesher();
    const rings: [number, number, number][] = [[150, -1, 0x7f97ad], [70, 48, 0x8aa1b6], [34, 86, 0xeef3f7], [11, 112, 0xffffff]];
    const at = (r: number, y: number, k: number): P3 => {
      const a = (k / 28) * Math.PI * 2;
      const wob = 1 + 0.05 * Math.sin(k * 2.4 + y);
      return [130 + r * wob * Math.sin(a), y, -390 + r * wob * 0.35 * Math.cos(a)];
    };
    for (let j = 0; j < 3; j++) for (let k = 0; k < 28; k++) {
      m.quad(at(rings[j][0], rings[j][1], k), at(rings[j][0], rings[j][1], k + 1), at(rings[j + 1][0], rings[j + 1][1], k + 1), at(rings[j + 1][0], rings[j + 1][1], k), rings[j][2]);
    }
    g.add(m.build());
  }

  if (has('CITY')) {
    const n = 90;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const windows = canvasTexture(128, 128, (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 128, 128);
      c.fillStyle = '#a3aeb8';
      for (let y = 0; y < 8; y++) for (let x = 0; x < 6; x++) c.fillRect(x * 21 + 5, y * 16 + 4, 12, 8);
    });
    const city = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ map: windows }), n);
    const q = new THREE.Quaternion();
    const mat = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.05;
      const r = spec.center + clear + 45 + rnd() * 110;
      const tall = rnd() < 0.1;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
      mat.compose(new THREE.Vector3(r * Math.sin(a), -0.4, -r * Math.cos(a)), q, new THREE.Vector3(14 + rnd() * 16, tall ? 30 + rnd() * 20 : 8 + rnd() * 15, 12 + rnd() * 12));
      // 海や川の上には建てない
      if (isOccupied(spec, look, (a * 180) / Math.PI, r)) mat.makeScale(0, 0, 0);
      city.setMatrixAt(i, mat);
      city.setColorAt(i, c.setHSL(0.08 + rnd() * 0.06, 0.05 + rnd() * 0.1, 0.62 + rnd() * 0.24));
    }
    city.frustumCulled = false;
    g.add(city);
  }

  if (has('TREES')) {
    const n = 190;
    const bm = computeStadiumBoundaryMetrics(spec);
    const crown = new THREE.IcosahedronGeometry(1, 1);
    const v = crown.getAttribute('position');
    for (let i = 0; i < v.count; i++) {
      const k = 0.86 + 0.24 * Math.abs(Math.sin(v.getX(i) * 9 + v.getY(i) * 13 + v.getZ(i) * 7));
      v.setXYZ(i, v.getX(i) * k, v.getY(i) * k, v.getZ(i) * k);
    }
    crown.computeVertexNormals();
    const trees = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial(), n);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0x5b4a3a }), n);
    const mat = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      // 外野の外側を厚く、残りを内野の後ろに散らす
      const outside = i < n * 0.72;
      const a = outside ? (rnd() * 2 - 1) * 0.86 : 0.86 + rnd() * (Math.PI * 2 - 1.72);
      const need = Math.max(clear, look.depth + 9);
      let edge = 40;
      while (distanceOutsideWall(spec, bm, edge * Math.sin(a), -edge * Math.cos(a)) < need) edge += 2;
      // 区画の切れ目に木が入り込んで、隣の席の視界をふさがないように、少し横の客席の奥行きも見る
      const past = look.outline || look.plan ? Math.max(...[-7, 0, 7].map((s) => beyondStand(spec, bm, look, (a * 180) / Math.PI + s, 7))) : edge;
      const r = past + rnd() * 26;
      const w = 2.6 + rnd() * 2.6;
      const h = 3 + rnd() * 3.2;
      const trunk = 2.5 + rnd() * 3;
      const [x, z] = [r * Math.sin(a), -r * Math.cos(a)];
      if (isOccupied(spec, look, (a * 180) / Math.PI, r)) {
        mat.makeScale(0, 0, 0);
        trees.setMatrixAt(i, mat);
        trunks.setMatrixAt(i, mat);
        continue;
      }
      trees.setMatrixAt(i, mat.makeScale(w, h, w).setPosition(x, trunk + h * 0.8, z));
      trunks.setMatrixAt(i, mat.makeScale(1, trunk + 1, 1).setPosition(x, -0.3, z));
      trees.setColorAt(i, c.setHSL(0.27 + rnd() * 0.06, 0.32 + rnd() * 0.16, 0.2 + rnd() * 0.1));
    }
    trees.frustumCulled = false;
    trunks.frustumCulled = false;
    trees.name = trunks.name = TREE_CROWNS;
    trees.userData.trunked = true;
    g.add(trees, trunks);
  }

  if (has('GLASS_HALL')) {
    // 外野の後ろに立つ切妻のガラス壁
    const m = new Mesher();
    const z = -(spec.center + 34);
    const [W, side, peak] = [92, 26, 52];
    const top = (x: number) => side + (peak - side) * (1 - Math.abs(x) / W);
    for (let i = 0; i < 16; i++) {
      const [a, b] = [-W + (2 * W * i) / 16, -W + (2 * W * (i + 1)) / 16];
      for (let k = 0; k < 6; k++) {
        const tone = new THREE.Color(0x9cc4dc).multiplyScalar(0.86 + rnd() * 0.2).getHex();
        m.quad([a, (top(a) * k) / 6, z], [b, (top(b) * k) / 6, z], [b, (top(b) * (k + 1)) / 6, z], [a, (top(a) * (k + 1)) / 6, z], tone);
      }
      m.beam([a, 0, z + 0.4], [a, top(a), z + 0.4], 0.7, 0x25292e);
      m.beam([a, top(a), z + 0.4], [b, top(b), z + 0.4], 2.4, 0x25292e);
    }
    for (let k = 1; k < 6; k++) m.beam([-W, (side * k) / 6, z + 0.4], [W, (side * k) / 6, z + 0.4], 0.4, 0x25292e);
    for (const s of [-1, 1]) m.box([s * (W + 3), 0, z], 8, side + 2, 10, 0, 0x2a2e33);
    g.add(m.build());
  }
}

/** 青空と薄い雲。最初に1度だけ画像にしておき、ほかの物に隠れない部分だけ描く */
export function buildSky(): THREE.Mesh {
  const [W, H] = [1024, 256];
  // 格子点の値は何度も使うので、1度計算したら覚えておく（-1 はまだ計算していない所）
  const GRID = 512;
  const grid = new Float64Array(GRID * GRID).fill(-1);
  const hash = (x: number, y: number) => {
    const at = y * GRID + x;
    if (grid[at] >= 0) return grid[at];
    const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return (grid[at] = v - Math.floor(v));
  };
  const noise = (x: number, y: number) => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - ix, y - iy];
    const [ux, uy] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)];
    const a = hash(ix, iy) * (1 - ux) + hash(ix + 1, iy) * ux;
    const b = hash(ix, iy + 1) * (1 - ux) + hash(ix + 1, iy + 1) * ux;
    return a * (1 - uy) + b * uy;
  };
  const step = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);
  const data = new Uint8Array(W * H * 4);
  const c = new THREE.Color();
  const zenith = new THREE.Color(0.035, 0.13, 0.38);
  const horizon = new THREE.Color(0.27, 0.47, 0.66);
  const white = new THREE.Color(0.72, 0.77, 0.82);
  for (let j = 0; j < H; j++) {
    const el = (j / (H - 1)) * (Math.PI / 2);
    const [y, r] = [Math.sin(el), Math.cos(el)];
    for (let i = 0; i < W; i++) {
      const a = (i / W) * Math.PI * 2;
      const k = 1.5 / (y + 0.16);
      const [qx, qz] = [r * Math.cos(a) * k + 40, r * Math.sin(a) * k + 40];
      const f = noise(qx, qz) * 0.5 + noise(qx * 2.1 + 3.7, qz * 2.1 + 3.7) * 0.27 + noise(qx * 4.3 + 9.1, qz * 4.3 + 9.1) * 0.15 + noise(qx * 8.7, qz * 8.7) * 0.08;
      c.lerpColors(horizon, zenith, step(0, 0.8, y) ** 0.55).lerp(white, step(0.5, 0.78, f) * step(0.03, 0.25, y) * 0.7).convertLinearToSRGB();
      data.set([c.r * 255, c.g * 255, c.b * 255, 255], (j * W + i) * 4);
    }
  }
  const tex = new THREE.DataTexture(data, W, H);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  // 上半球だけに貼り、地平線より下は地平線の色のまま伸ばす
  const geo = new THREE.SphereGeometry(540, 48, 32);
  const [pos, uv] = [geo.getAttribute('position'), geo.getAttribute('uv')];
  for (let i = 0; i < pos.count; i++) uv.setY(i, Math.max(0, Math.asin(Math.max(-1, Math.min(1, pos.getY(i) / 540))) / (Math.PI / 2)));
  const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false }));
  sky.renderOrder = 10;
  sky.frustumCulled = false;
  sky.raycast = () => {};
  return sky;
}

/** 球場の外の地面の色。書いてなければ、街なかは落ち着いた灰色、そのほかは草の色（光を受けない塗りなので、明るい色はまぶしく見える） */
export function surroundingGroundColor(look: StadiumLook): number {
  if (look.ground !== undefined) return look.ground;
  const paved = look.backdrop.includes('CITY') || look.plan || look.scenery?.some((s) => s.k === 'TOWN');
  return paved ? 0x858b80 : 0x6f8a55;
}

/** 得点板の前にかかった木を、板のすぐ後ろへ下げる（本数は減らさない） */
function keepTreesBehindBoard(g: THREE.Group) {
  const face = g.getObjectByName(SCOREBOARD_FACE) as THREE.Mesh<THREE.PlaneGeometry> | undefined;
  if (!face) return;
  g.updateMatrixWorld(true);
  const toFace = face.matrixWorld.clone().invert();
  const { width, height } = face.geometry.parameters;
  const [mat, at, size, turn] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion()];
  const moved = new Map<number, THREE.Vector3>();
  g.traverse((o) => {
    if (o.name !== TREE_CROWNS || !(o instanceof THREE.InstancedMesh)) return;
    const trunks = o.geometry.type === 'CylinderGeometry';
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, mat);
      mat.decompose(at, turn, size);
      if (trunks) {
        const to = moved.get(i);
        if (to) o.setMatrixAt(i, mat.setPosition(to.x, at.y, to.z));
        continue;
      }
      if (size.x === 0) continue;
      const r = size.x * 1.1;
      const p = at.clone().applyMatrix4(toFace);
      // 板より下で止まる木と、板から離れた手前の木は動かさない
      if (Math.abs(p.x) > width / 2 + r || p.y + size.y * 1.1 < -height / 2 || p.z < -r - 1.5 || p.z > r + 12) continue;
      p.z = -r - 1.6;
      p.applyMatrix4(face.matrixWorld).setY(at.y);
      o.setMatrixAt(i, mat.setPosition(p));
      if (o.userData.trunked) moved.set(i, p);
    }
  });
}

/**
 * 壁・フェンスより外側（客席、観客、屋根、照明、スコアボード、景色）を組み立てる。
 * 打球と選手が触れるものは含まない。
 */
/** 甲子園のネット裏の席。前のほうは黒い席で、夏の大会では本塁の真後ろに水色の覆いが並ぶ。u＝三塁側 0 〜 一塁側 1、t＝前 0 〜 奥 1 */
function koshienBackSeat(u: number, t: number): number | undefined {
  const side = Math.abs(u - 0.5);
  if (t < 0.17 && side < 0.2) return 0x6fb4d8;
  if (t < 0.44 && side < 0.42) return 0x2a2f30;
  return undefined;
}

export function buildStadiumSurroundings(spec: StadiumSpec, look: StadiumLook): THREE.Group {
  const g = new THREE.Group();
  const bm = computeStadiumBoundaryMetrics(spec);
  const rnd = seeded(spec.name);
  // 客席は区画ごとに別のメッシュにして、画面に入らない区画を描かずに済ませる
  const m = new Mesher();
  const zones = Array.from({ length: 4 }, () => ({ m: new Mesher(), fans: [] as Fan[] }));
  const [zBack, zLeft, zRight, zOut] = zones;
  const wall = look.wall ?? 0xa7a59d;
  const back = backBowl(spec, bm, look);
  const sides = ([-1, 1] as const).map((s) => sideBowl(spec, bm, s, look));
  const out = outBowl(spec, bm, look);
  const pick = (k: number, rows: number) => look.seats[Math.min(look.seats.length - 1, Math.floor((k / rows) * look.seats.length))];
  const outer = look.outerSeats ?? look.seats[look.seats.length - 1];
  const berm = look.berm ?? 0x5f9148;
  const outside: WallSegment[] = [];
  // 甲子園の茶色は外壁だけ。客席の切れ目に見える壁はコンクリート
  const eyes = SPECTATOR_SEATS.map(({ id }) => spectatorEyePosition(spec, id));
  // 甲子園の通路は、くすんだ緑がかった灰色
  const koshien = look.board.shape === 'KOSHIEN';
  const marks: GateMark[] = [];
  const base = { wall: look.alps ? 0x35564b : wall, outside, eyes, ...(koshien ? { aisle: 0x7f8f89, tread: 0x5f6f69, marks } : {}) };

  if (look.plan) addPlan(zones, m, spec, look, base, rnd);
  else {
  addStand(zBack.m, back, { ...base, u0: 0, u1: 1, depth: look.depth, front: 0.25, cut: bm.back ? () => backFront(bm, look.rake?.[0] ?? 0.66) : undefined, deck: () => bm.backstopWallHeight + 0.05, color: (u, k, r) => (koshien ? koshienBackSeat(u, k / r) : undefined) ?? pick(k, r), fine: true, twoGates: koshien ? (u) => Math.abs(u - 0.5) > 0.2 : undefined }, look.crowd, rnd, zBack.fans);
  sides.forEach((side, i) => {
    const { m: zm, fans } = i === 0 ? zLeft : zRight;
    const outDepth = outDepthOf(look, side.sign < 0);
    // ダグアウトの屋根の上には席を作らない
    const cut = (u: number) => {
      const s = bm.sideWallStartS + u * side.length;
      // 甲子園は、ベンチの先に続くカメラ席の分も空ける
      return s > 9.2 && s < (koshien ? CAMERA_BAY_END : 26.8) ? 3 : 0;
    };
    const blocks = side.sign < 0 ? look.sideSeats?.left : look.sideSeats?.right ?? look.sideSeats?.left;
    const infield = (u1: number) => addStand(zm, side, {
      ...base, u0: 0, u1, depth: look.depth, front: 0.25, cut, twoGates: koshien ? () => true : undefined,
      color: (u, k, r) => (blocks ? blocks[Math.min(blocks.length - 1, Math.floor((u / u1) * blocks.length))] : pick(k, r)),
    }, look.crowd, rnd, fans);
    if (look.alps) {
      // 内野席・アルプススタンド・外野席は、それぞれ切れ目のある別の建物
      const from = side.uAt(look.alps.from);
      const alps = look.alps.color;
      infield(from - 2.4 / side.length);
      addStand(zm, side, { ...base, u0: from, u1: 1, depth: look.depth, front: 0.35, color: () => alps }, look.crowd, rnd, fans);
      // ポールを越えて、外野席との切れ目まで
      const w = look.alps.wrap - 0.004;
      const [u0, u1] = side.sign < 0 ? [0, w] : [1 - w, 1];
      addStand(zm, out, { ...base, u0, u1, depth: look.depth, front: 0.35, color: () => alps, fine: true }, look.crowd, rnd, fans);
    } else if (reachesPole(bm, look, side.sign)) {
      infield(POLE_STAND_FROM - 5e-4);
      // 内野席から外野席へ、奥行きをそろえながらつなぐ
      const depth = look.outline ? look.depth : Math.min(look.depth, outDepth);
      if (look.outfield === 'BERM' || look.outfield === 'NONE') addBerm(zm, side, POLE_STAND_FROM, 1, depth, berm, look.crowd * 0.5, rnd, fans);
      else addStand(zm, side, { ...base, u0: POLE_STAND_FROM, u1: 1, depth, front: 0.35, color: () => outer, bench: look.outfield === 'BENCH' }, look.crowd * 0.92, rnd, fans);
    } else {
      const uEnd = side.uAt(bm.sideWallStartS + look.reach);
      infield(uEnd);
      addBerm(zm, side, uEnd + 1e-4, 1, outDepth, berm, look.crowd * 0.5, rnd, fans);
    }
  });
  const mid = out.uAtDeg(look.board.deg ?? 0);
  const wallMid = look.screen && out.uAtDeg(look.screen.deg);
  // 得点板を高く掲げる球場では、暗い区画は打者の正面だけ
  const darkHalf = look.board.up ? Math.min(14, look.board.width / 2) : look.board.width / 2 + 1.5;
  const dark = (u: number) => Math.abs(u - mid) * out.length < darkHalf
    || (wallMid !== undefined && Math.abs(u - wallMid) * out.length < look.screen!.w / 2 + 1);
  const cut = look.alps ? look.alps.wrap + 0.004 : 0;
  // 甲子園のバックスクリーンの所は、席ではなく別の建物
  const gap = koshien ? out.uAtDeg((Math.atan(KOSHIEN_SCREEN.half / spec.center) * 180) / Math.PI) - 0.5 : 0;
  for (const [u0, u1, depth] of [[cut, 0.5 - gap, outDepthOf(look, true)], [0.5 + gap, 1 - cut, outDepthOf(look, false)]]) {
    if (look.outfield === 'STAND' || look.outfield === 'BENCH') {
      addStand(zOut.m, out, { ...base, u0, u1, depth, front: 0.35, color: () => outer, dark: koshien ? undefined : dark, bench: look.outfield === 'BENCH' }, look.crowd * 0.85, rnd, zOut.fans);
    } else {
      addBerm(zOut.m, out, u0, u1, depth, berm, look.crowd * 0.4, rnd, zOut.fans, look.outfield === 'BERM' ? dark : undefined, look.screen && berm);
      const up = look.outUpper;
      if (up) addStand(zOut.m, out, { ...base, u0, u1, depth, front: up.d, color: () => up.color, dark, bench: up.kind === 'BENCH' }, look.crowd * 0.6, rnd, zOut.fans);
    }
  }
  for (const t of look.outTiers ?? []) for (const b of tierBowls(spec, look, t, out, sides)) {
    const fits = { ...base, u0: 0, u1: 1, depth: t.depth, front: 0, color: () => t.color };
    addStand(zOut.m, b, fits, look.crowd * 0.75, rnd, zOut.fans);
    addTierFront(zOut.m, spec, look, t, b);
  }
  addOutBand(m, spec, look, out);
  addRoof(m, look, back, sides);
  if (look.outRoof) addOutRoof(m, out, look, look.outRoof.color, dark);
  }
  if (!koshien) addLights(g, m, spec, bm, look);
  const park = parkOf(spec);
  const paint = park ? buildPark(g, park, BOARD_SCALE, SCOREBOARD_FACE) : buildBoard(g, spec, look);
  g.add(koshien ? buildKoshienFacade(outside, rnd) : buildFacade(outside, look.facade ?? 'PANEL', wall, rnd));
  g.add(m.build());
  const seats = seatTexture();
  for (const z of zones) {
    g.add(z.m.build(seats));
    if (z.fans.length > 0) g.add(buildCrowd(z.fans, eyes, rnd));
  }
  addDistanceMarks(g, spec);
  addBackdrop(g, spec, look, rnd);
  addScenery(g, spec, look, rnd);
  if (look.board.shape === 'JINGU' && look.plan) addJinguParts(g, spec, look);
  if (koshien) addKoshienParts(g, spec, look, marks);
  if (spec.kind === 'RARE') addRareParts(g, spec, look);
  keepTreesBehindBoard(g);
  g.userData.paintScoreboard = paint;
  const people = zones.flatMap((z) => z.fans);
  g.userData.usualCrowd = people.filter((f) => !f.extra).length / Math.max(1, people.length);
  setAttendance(g);
  return g;
}
