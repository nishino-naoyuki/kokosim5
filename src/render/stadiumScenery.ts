import { stadiumLabel } from '../core/stadiumNames';
import * as THREE from 'three';
import { lightSpots } from './stadiumLights';
import { canvasTexture, Mesher, type P3 } from './meshKit';
import { backWallNear, computeStadiumBoundaryMetrics, fenceDistance, foulWallAt, type StadiumBoundaryMetrics, type StadiumSpec } from './stadium';
import { outEdgeOf, outlineRadius } from './standShape';
import type { Facade, Scenery, StadiumLook } from './stadiumLookKit';

const RAD = Math.PI / 180;
const HALF = Math.SQRT1_2;

/** 壁・フェンスから外側へ何 m 離れているか（内側は負） */
export function distanceOutsideWall(spec: StadiumSpec, bm: StadiumBoundaryMetrics, x: number, z: number): number {
  const r = Math.hypot(x, z);
  const phi = Math.atan2(x, -z);
  if (Math.abs(phi) <= Math.PI / 4) return r - fenceDistance(spec, phi);
  const s = (Math.abs(x) - z) * HALF;
  const p = (Math.abs(x) + z) * HALF;
  if (s < bm.sideWallStartS) return backWallNear(bm, x, z).d;
  return Math.max(p - foulWallAt(bm, x < 0 ? -1 : 1, s), r - (x < 0 ? bm.leftLineLen : bm.rightLineLen));
}

/** 方角 deg で、壁から out m 外側になる本塁からの距離 */
function radiusOutside(spec: StadiumSpec, bm: StadiumBoundaryMetrics, deg: number, out: number): number {
  const [sx, sz] = [Math.sin(deg * RAD), -Math.cos(deg * RAD)];
  let r = 12;
  while (r < 400 && distanceOutsideWall(spec, bm, r * sx, r * sz) < out) r += 1.5;
  return r;
}

/** その方角で、客席の外側の端までの奥行き */
function standEdge(look: StadiumLook, deg: number): number {
  const out = outEdgeOf(look, deg < 0);
  const a = Math.abs(((deg + 540) % 360) - 180);
  return a < 50 ? out : Math.max(out, look.depth + 1.5);
}

/** その方角で、客席の外側の端から out だけ離れた所までの、本塁からの距離 */
export function beyondStand(spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook, deg: number, out: number): number {
  return look.outline || look.plan ? outlineRadius(spec, look, deg) + 1 + out : radiusOutside(spec, bm, deg, standEdge(look, deg) + out);
}

/** 照明塔の根元。x・z＝中心、fore＝灯の面がグラウンド側へ張り出す長さ、half＝灯の面の幅の半分 m */
export interface Tower { x: number; z: number; deg: number; fore: number; half: number }

/** 神宮の照明塔が、グラウンド側へ張り出す長さ m（公表値） */
export const ARM_M = 10;
/** 塔と灯の面を、壁・フェンスから必ず離しておく長さ m */
const TOWER_CLEAR = 1.5;

/** 灯の面の左右の端と中央（真上から見た位置） */
export function towerPanel({ x, z, fore, half }: Tower): { x: number; z: number }[] {
  const yaw = Math.atan2(-x, -30 - z);
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  return [-half, 0, half].map((q) => ({ x: x + q * c + fore * s, z: z - q * s + fore * c }));
}

/**
 * 照明塔を立てる場所。描画も、中継カメラの席選びも、これを使う。
 *
 * - 航空写真で測った塔は、その位置に立てる。1区画ずつ実測した球場では、客席の中に立つ塔もある。
 * - 測っていない塔は、客席のすぐ外に立てる。客席の切れ目の方角でも、となりの客席より前へ出ない（出ると、客席のカメラをふさぐ）。
 * - どの塔も、柱と灯の面がフェアゾーンにもファウルゾーンにも入らない。
 */
export function towerSpots(spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook): Tower[] {
  const l = look.lights;
  if (!l) return [];
  const koshien = look.board.shape === 'KOSHIEN';
  const fore = l.style === 'ARM' ? ARM_M : 0;
  const half = (l.panel?.[0] ?? (l.tall ? 4.2 : l.round ? 8.4 : 9)) / 2;
  return lightSpots(l).map(([deg, dist]) => {
    const measured = look.plan && l.at?.some(([d, q]) => d === deg && q === dist);
    const out = koshien ? 2.5 : Math.abs(deg) < 50 ? 2 : 4;
    const beside = dist > 0 ? [0] : [-12, -8, -4, 0, 4, 8, 12];
    let r = measured ? dist : Math.max(dist, ...beside.map((k) => beyondStand(spec, bm, look, deg + k, out)));
    const a = (deg * Math.PI) / 180;
    const at = (): Tower => ({ x: r * Math.sin(a), z: -r * Math.cos(a), deg, fore, half });
    const clear = (t: Tower) => [t, ...towerPanel(t)].every((q) => distanceOutsideWall(spec, bm, q.x, q.z) >= TOWER_CLEAR);
    while (!clear(at()) && r < 300) r += 0.5;
    return at();
  });
}

/** 本塁・両翼・フェンスを結ぶ、フェアゾーンの縁 */
function fairEdge(spec: StadiumSpec): { x: number; z: number }[] {
  const pts = [{ x: 0, z: 0 }];
  for (let deg = -45; deg <= 45; deg += 3) {
    const r = fenceDistance(spec, deg * RAD);
    for (const k of deg === -45 || deg === 45 ? [0.2, 0.4, 0.6, 0.8, 1] : [1]) pts.push({ x: r * k * Math.sin(deg * RAD), z: -r * k * Math.cos(deg * RAD) });
  }
  return pts;
}

/** 目の位置とフェアゾーンのあいだに立って、映像をさえぎる照明塔 */
export function towersInWay(spec: StadiumSpec, towers: readonly Tower[], eye: { x: number; z: number }): Tower[] {
  const field = fairEdge(spec);
  const base = Math.atan2(-55 - eye.z, -eye.x);
  const turn = (q: { x: number; z: number }) => {
    const a = Math.atan2(q.z - eye.z, q.x - eye.x) - base;
    return Math.atan2(Math.sin(a), Math.cos(a));
  };
  const seen = field.map((q) => ({ a: turn(q), d: Math.hypot(q.x - eye.x, q.z - eye.z) }));
  const [lo, hi] = [Math.min(...seen.map((q) => q.a)), Math.max(...seen.map((q) => q.a))];
  return towers.filter((t) => {
    const d = Math.hypot(t.x - eye.x, t.z - eye.z);
    const a = turn(t);
    // 柱の太さと、足もとの余裕
    const wide = Math.asin(Math.min(1, 1.5 / Math.max(1.5, d)));
    if (a < lo - wide || a > hi + wide) return false;
    return d < Math.min(...seen.filter((q) => Math.abs(q.a - a) < Math.max(0.12, wide)).map((q) => q.d), 60);
  });
}

/** 建物を置く中心までの、本塁からの距離 */
const buildingRadius = (spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook, b: Extract<Scenery, { k: 'BUILDING' }>): number =>
  b.r ?? Math.max(radiusOutside(spec, bm, b.deg, b.dist), beyondStand(spec, bm, look, b.deg, 6)) + (b.d ?? 12) / 2;

type Pt = [number, number];
/** 折れ線からの距離 */
function fromLine(pts: Pt[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [[ax, ay], [bx, by]] = [pts[i - 1], pts[i]];
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}

/** 地面の板1枚の、中心の線から端までの幅と、両端で伸びる長さ m（いちばん外側に描く帯に合わせる） */
export function roadReach({ kind, w }: Extract<Scenery, { k: 'ROAD' }>): { half: number; end: number } {
  if (kind === 'RIVER') return { half: w / 2 + 9, end: 2 };
  if (kind === 'TRACK') return { half: w / 2, end: 10 };
  if (kind === 'FIELD' || kind === 'LOT') return { half: w / 2, end: 0 };
  return { half: w / 2 + (kind ? 0 : 3), end: 2 };
}

/** 本塁から見た [右翼側へ, 中堅側へ] の点が、道路・川・広場などの板の上か */
export function isOnRoad(road: Extract<Scenery, { k: 'ROAD' }>, x: number, y: number): boolean {
  const { half, end } = roadReach(road);
  return road.pts.slice(1).some(([bx, by], i) => {
    const [ax, ay] = road.pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    const [tx, ty] = [(bx - ax) / len, (by - ay) / len];
    const along = (x - ax) * tx + (y - ay) * ty;
    return along > -end && along < len + end && Math.abs((x - ax) * ty - (y - ay) * tx) < half;
  });
}

/** 水面の上か、決まった建物の中か（木や、街の建物を重ねて置かないため） */
export function isOccupied(spec: StadiumSpec, look: StadiumLook, deg: number, r: number): boolean {
  const a = ((deg + 540) % 360) - 180;
  return (look.scenery ?? []).some((s) => {
    if (s.k === 'VIADUCT' || s.k === 'ROAD') return fromLine(s.pts, r * Math.sin(deg * RAD), r * Math.cos(deg * RAD)) < s.w / 2 + 4;
    if (s.k === 'BUILDING') {
      const c = buildingRadius(spec, computeStadiumBoundaryMetrics(spec), look, s);
      const t = (deg - s.deg) * RAD;
      return Math.abs(r * Math.sin(t)) < s.w / 2 + 5 && Math.abs(r * Math.cos(t) - c) < (s.d ?? 12) / 2 + 5;
    }
    if (s.k !== 'WATER' || a < s.from - 3 || a > s.to + 3) return false;
    const bm = computeStadiumBoundaryMetrics(spec);
    return r > radiusOutside(spec, bm, a, s.near) - 4 && r < (s.far ? radiusOutside(spec, bm, a, s.far) + 6 : 999);
  });
}

// ---------------------------------------------------------------------------
// スタンドの外壁
// ---------------------------------------------------------------------------
/** 外壁1区間の上端の両端 */
export interface WallSegment { a: P3; b: P3; kind?: Facade; color?: number }

function facadeTexture(kind: Facade, color: number, rnd: () => number): THREE.CanvasTexture {
  const base = new THREE.Color(color);
  const css = (k: number) => base.clone().multiplyScalar(k).getStyle();
  // 横 12m × 縦は壁の下から上まで
  const tex = canvasTexture(512, 512, (c) => {
    c.fillStyle = css(1);
    c.fillRect(0, 0, 512, 512);
    if (kind === 'BRICK' || kind === 'IVY') {
      for (let y = 0; y < 512; y += 5) {
        for (let x = -14; x < 512; x += 14) {
          c.fillStyle = css(0.86 + rnd() * 0.3);
          c.fillRect(x + ((y / 5) % 2) * 7, y, 13, 4.2);
        }
      }
    }
    if (kind === 'PANEL') {
      // 柱と梁、その間の開口と窓、足もとの入口
      c.fillStyle = css(0.42);
      for (const x of [26, 196, 366]) c.fillRect(x, 190, 120, 96);
      for (const x of [26, 196]) c.fillRect(x, 346, 120, 60);
      c.fillStyle = '#26333d';
      for (const x of [34, 204, 374]) c.fillRect(x, 206, 104, 44);
      c.fillStyle = css(0.3);
      c.fillRect(366, 350, 120, 162);
      c.fillStyle = css(1.12);
      for (const y of [150, 300]) c.fillRect(0, y, 512, 16);
      for (const x of [0, 170, 340]) c.fillRect(x, 0, 14, 512);
    }
    if (kind === 'ARCH') {
      c.fillStyle = css(0.32);
      for (const x of [20, 191, 362]) {
        c.beginPath();
        c.moveTo(x, 512);
        c.lineTo(x, 250);
        c.arc(x + 65, 250, 65, Math.PI, 0);
        c.lineTo(x + 130, 512);
        c.fill();
      }
      c.fillStyle = css(1.16);
      c.fillRect(0, 130, 512, 12);
      c.fillStyle = css(0.5);
      for (const x of [50, 110, 221, 281, 392, 452]) c.fillRect(x, 40, 30, 60);
    }
    if (kind === 'ARCADE') {
      // 6m おきの大きなアーチ。中ほどに灰色の梁、奥の足もとに青い扉
      for (let i = 0; i < 1600; i++) {
        c.fillStyle = css(0.94 + rnd() * 0.1);
        c.fillRect(rnd() * 512, rnd() * 512, 20 + rnd() * 40, 2 + rnd() * 5);
      }
      c.fillStyle = css(1.1);
      c.fillRect(0, 0, 512, 14);
      c.fillStyle = css(0.78);
      c.fillRect(0, 14, 512, 5);
      for (const x of [42, 298]) {
        const arch = (o: number, paint: string) => {
          c.fillStyle = paint;
          c.beginPath();
          c.moveTo(x - o, 512);
          c.lineTo(x - o, 262);
          c.ellipse(x + 86, 262, 86 + o, 104 + o, 0, Math.PI, 0);
          c.lineTo(x + 172 + o, 512);
          c.fill();
        };
        arch(9, css(1.16));
        // 壁の厚みと、奥の通路
        arch(0, css(0.62));
        c.save();
        c.translate(14, 6);
        arch(0, '#40352f');
        c.restore();
        c.fillStyle = css(0.62);
        c.fillRect(x + 172, 262, 14, 250);
        c.fillStyle = css(1.16);
        c.fillRect(x + 172, 262, 9, 250);
        c.fillStyle = '#8f8b85';
        c.fillRect(x, 330, 172, 22);
        c.fillStyle = '#234f9e';
        c.fillRect(x + 12, 404, 70, 108);
        c.fillStyle = '#3d332f';
        c.fillRect(x + 92, 380, 70, 132);
        // 柱に付いた、入口の番号の青い札
        c.fillStyle = '#1f4f9d';
        c.fillRect(x + 190, 352, 34, 40);
        c.strokeStyle = '#f2f4f5';
        c.lineWidth = 3;
        c.beginPath();
        c.arc(x + 207, 372, 11, 0, Math.PI * 2);
        c.stroke();
      }
    }
    const bars = (color: string, xs: number[], w: number, y0 = 0, y1 = 512) => {
      c.fillStyle = color;
      for (const x of xs) c.fillRect(x, y0, w, y1 - y0);
    };
    const rows = (list: [number, number, string][]) => {
      for (const [y0, y1, color2] of list) {
        c.fillStyle = color2;
        c.fillRect(0, y0, 512, y1 - y0);
      }
    };
    if (kind === 'DECKS') {
      rows([[70, 176, '#2b3440'], [120, 134, css(0.7)], [176, 190, '#e6eaec'], [190, 238, '#2b3440'], [318, 372, '#2b3440'], [440, 456, '#e0e2e0'], [456, 512, '#39434c']]);
      bars('#6f7f8e', [180, 350], 8, 70, 238);
      bars('#e3e6e6', [0], 46);
    }
    if (kind === 'ROUND') {
      rows([[0, 512, '#dfe2e1'], [0, 26, '#a9aeb0']]);
      for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) {
        c.fillStyle = (i + k) % 5 === 1 ? '#eef0ef' : `rgb(${118 + rnd() * 30},${140 + rnd() * 26},${156 + rnd() * 22})`;
        c.fillRect(46 + i * 156, 40 + k * 64, 148, 52);
      }
      rows([[298, 424, css(1)], [424, 512, '#3a3134']]);
      for (const x of [142, 398]) {
        c.fillStyle = '#d6b45c';
        c.beginPath();
        c.arc(x, 361, 54, 0, 7);
        c.fill();
        c.fillStyle = '#2a2024';
        c.beginPath();
        c.arc(x, 361, 48, 0, 7);
        c.fill();
      }
      bars('#eceeec', [0, 256], 26);
    }
    if (kind === 'GRID') {
      for (let y = 0; y < 512; y += 5) for (let x = -14; x < 512; x += 14) {
        c.fillStyle = css(0.86 + rnd() * 0.3);
        c.fillRect(x + ((y / 5) % 2) * 7, y, 13, 4.2);
      }
      for (let k = 0; k < 3; k++) for (const x of [190, 360]) {
        c.fillStyle = '#7fa3a8';
        c.fillRect(x, 60 + k * 126, 140, 84);
        c.fillStyle = '#cdd2d0';
        for (const q of [34, 68, 102]) c.fillRect(x + q, 60 + k * 126, 4, 84);
        c.fillRect(x, 100 + k * 126, 140, 4);
      }
      rows([[0, 30, '#a7a59e'], [150, 174, '#a7a59e'], [276, 300, '#a7a59e'], [402, 424, '#a7a59e'], [430, 512, '#4a4440']]);
      bars('#b3b1aa', [0, 170, 341], 20);
    }
    if (kind === 'SIDING') {
      for (let x = 0; x < 512; x += 8) {
        c.fillStyle = css(x % 16 ? 0.94 : 1.03);
        c.fillRect(x, 0, 8, 512);
      }
      rows([[0, 14, css(0.8)], [366, 512, '#8b9894'], [366, 380, '#6b7774']]);
      c.fillStyle = '#4c5b60';
      for (const x of [20, 140, 300, 420]) c.fillRect(x, 396, 84, 116);
      c.fillStyle = '#c3cfd0';
      for (const x of [60, 180, 340, 460]) c.fillRect(x, 396, 4, 116);
    }
    if (kind === 'ROMAN' || kind === 'BAYS') {
      // れんがの目地と、石の腰壁・帯・軒
      for (let y = 0; y < 512; y += 7) for (let x = -16; x < 512; x += 16) {
        c.fillStyle = css(0.93 + rnd() * 0.14);
        c.fillRect(x + ((y / 7) % 2) * 8, y, 15, 6);
      }
      const stone = '#d3c8b1';
      const glass = (x: number, y: number, w: number, h: number, cols: number, lines: number) => {
        c.fillStyle = '#2f3a40';
        c.fillRect(x, y, w, h);
        for (let i = 0; i < cols; i++) for (let j = 0; j < lines; j++) {
          c.fillStyle = `rgb(${66 + rnd() * 34},${84 + rnd() * 34},${92 + rnd() * 34})`;
          c.fillRect(x + (w * i) / cols + 3, y + (h * j) / lines + 3, w / cols - 6, h / lines - 6);
        }
      };
      if (kind === 'ROMAN') {
        const arch = (o: number, paint: string) => {
          c.fillStyle = paint;
          c.beginPath();
          c.moveTo(106 - o, 512);
          c.lineTo(106 - o, 300);
          c.ellipse(256, 300, 150 + o, 118 + o * 0.8, 0, Math.PI, 0);
          c.lineTo(406 + o, 512);
          c.fill();
        };
        arch(26, css(0.78));
        arch(18, stone);
        arch(0, '#2a2f31');
        c.save();
        c.clip();
        glass(106, 176, 300, 176, 6, 4);
        c.fillStyle = css(0.7);
        c.fillRect(106, 352, 300, 18);
        c.fillStyle = '#1c2022';
        c.fillRect(106, 370, 300, 142);
        c.fillStyle = '#4a5254';
        for (let i = 0; i < 6; i++) c.fillRect(112 + i * 50, 388, 5, 124);
        c.restore();
        glass(120, 62, 80, 74, 2, 2); glass(216, 62, 80, 74, 2, 2); glass(312, 62, 80, 74, 2, 2);
        c.fillStyle = stone;
        for (const [x, w] of [[0, 80], [432, 80]]) c.fillRect(x, 440, w, 72);
      } else {
        for (const x of [66, 322]) {
          glass(x, 66, 124, 104, 3, 3); glass(x, 196, 124, 104, 3, 3);
          c.fillStyle = '#25292b';
          c.fillRect(x - 6, 336, 136, 176);
          c.fillStyle = '#59646a';
          for (let i = 0; i < 4; i++) c.fillRect(x + 4 + i * 36, 360, 5, 152);
          c.fillStyle = stone;
          for (const y of [174, 304]) c.fillRect(x - 8, y, 140, 9);
          c.fillRect(x - 12, 322, 148, 16);
        }
        c.fillStyle = css(1.12);
        for (const x of [0, 226, 256, 482]) c.fillRect(x, 30, 30, 482);
        c.fillStyle = stone;
        for (const [x, w] of [[0, 58], [198, 116], [454, 58]]) c.fillRect(x, 440, w, 72);
      }
      c.fillStyle = stone;
      c.fillRect(0, 26, 512, 12);
      c.fillStyle = css(0.7);
      c.fillRect(0, 38, 512, 5);
      c.fillStyle = css(1.1);
      c.fillRect(0, 0, 512, 26);
    }
    if (kind === 'FRAME') {
      c.fillStyle = '#4a4e52';
      c.fillRect(0, 0, 512, 512);
      for (const y of [0, 116, 240, 366]) {
        c.fillStyle = '#e9ebea';
        c.fillRect(0, y, 512, 24);
        c.fillStyle = '#9aa0a3';
        c.fillRect(0, y + 24, 512, 5);
        c.fillStyle = 'rgba(233,235,234,0.55)';
        for (let x = 0; x < 512; x += 16) c.fillRect(x, y - 22, 2, 22);
        c.fillRect(0, y - 24, 512, 3);
      }
      c.fillStyle = css(1);
      c.fillRect(0, 420, 512, 92);
      c.fillStyle = '#5b666c';
      for (const x of [60, 190, 316, 446]) c.fillRect(x, 440, 46, 72);
      c.strokeStyle = '#f2f3f2';
      c.lineWidth = 20;
      for (const x of [0, 256, 512]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 512); c.stroke(); }
      c.lineWidth = 9;
      for (const x of [0, 256]) { c.beginPath(); c.moveTo(x, 392); c.lineTo(x + 128, 130); c.lineTo(x + 256, 392); c.stroke(); }
    }
    if (kind === 'SHED') {
      c.fillStyle = '#7f8e8c';
      c.fillRect(0, 0, 512, 512);
      for (let x = 0; x < 512; x += 16) {
        c.fillStyle = x % 32 ? '#879694' : '#76858a';
        c.fillRect(x, 0, 13, 300);
      }
      c.fillStyle = '#3f6660';
      for (const x of [0, 256]) c.fillRect(x, 0, 22, 512);
      c.fillRect(0, 0, 512, 16);
      c.fillRect(0, 150, 512, 12);
      c.fillStyle = '#4d5d63';
      for (const x of [48, 304]) { c.fillRect(x, 190, 182, 78); c.fillStyle = '#7d9096'; for (let i = 0; i < 6; i++) c.fillRect(x + 4 + i * 30, 194, 25, 70); c.fillStyle = '#4d5d63'; }
      for (let y = 306; y < 512; y += 7) for (let x = -16; x < 512; x += 16) {
        c.fillStyle = css(0.92 + rnd() * 0.15);
        c.fillRect(x + (Math.floor(y / 7) % 2) * 8, y, 15, 6);
      }
      c.fillStyle = '#cfc6b2';
      c.fillRect(0, 300, 512, 10);
      c.fillStyle = '#34393b';
      for (const x of [58, 186, 314, 442]) c.fillRect(x - 30, 388, 74, 124);
    }
    if (kind === 'CLOISTER') {
      // 上から、白い帯、斜めに張り出す面、白い縁のアーチ、奥の暗い回廊
      rows([[0, 120, '#d9dbdc'], [120, 132, css(0.7)]]);
      bars(css(1.12), [60, 230, 400], 30, 132, 512);
      c.fillStyle = '#e4e2de';
      c.fillRect(0, 262, 512, 12);
      for (const x of [75, 245, 415]) for (const o of [-512, 0, 512]) {
        const mid = x + 85 + o;
        c.fillStyle = '#e4e2de';
        c.beginPath();
        c.arc(mid, 352, 64, Math.PI, 0);
        c.fill();
        c.fillStyle = '#3a2f2f';
        c.beginPath();
        c.arc(mid, 352, 54, Math.PI, 0);
        c.lineTo(mid + 54, 512);
        c.lineTo(mid - 54, 512);
        c.fill();
        c.fillStyle = css(0.8);
        c.fillRect(mid - 54, 400, 108, 12);
      }
    }
    if (kind === 'COLUMNS') {
      rows([[0, 150, css(1)], [150, 160, css(0.7)], [160, 400, '#9aa0a3'], [400, 420, css(0.95)], [420, 512, '#5f676c']]);
      for (const x of [0, 171, 342]) {
        c.fillStyle = css(1.02);
        c.beginPath();
        c.moveTo(x, 150); c.lineTo(x + 86, 150); c.lineTo(x + 62, 512); c.lineTo(x + 24, 512);
        c.fill();
        c.fillStyle = css(0.82);
        c.beginPath();
        c.moveTo(x + 76, 150); c.lineTo(x + 86, 150); c.lineTo(x + 62, 512); c.lineTo(x + 54, 512);
        c.fill();
      }
    }
    if (kind === 'BLOCK') {
      rows([[96, 101, css(0.78)], [204, 209, css(0.78)], [312, 317, css(0.78)], [318, 366, '#4b5a63'], [420, 432, css(1.06)], [432, 512, '#7d868a']]);
      bars(css(1), [64, 200, 330, 456], 14, 318, 366);
      bars(css(1.08), [0, 256], 16);
      bars(css(0.76), [16, 272], 5);
    }
    if (kind === 'RIBS') {
      rows([[34, 200, '#8d949a'], [96, 112, css(1)], [200, 222, css(1.04)], [222, 330, '#7b838a'], [330, 352, css(1.04)], [352, 512, '#5e666d'], [0, 34, css(1)]]);
      bars(css(1.03), [0, 128, 256, 384], 34);
      bars(css(0.86), [34, 162, 290, 418], 7);
    }
    if (kind === 'GLASS') {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        c.fillStyle = `rgb(${120 + rnd() * 40},${165 + rnd() * 30},${190 + rnd() * 25})`;
        c.fillRect(x * 64 + 3, y * 64 + 3, 58, 58);
      }
    }
    if (kind === 'IVY') {
      // 開口部を残して、足もとから上へ不揃いに這い上がるツタ
      c.fillStyle = '#2b2522';
      for (const x of [60, 316]) {
        c.beginPath();
        c.moveTo(x, 512);
        c.lineTo(x, 420);
        c.arc(x + 44, 420, 44, Math.PI, 0);
        c.lineTo(x + 88, 512);
        c.fill();
      }
      const reach = Array.from({ length: 17 }, () => 50 + rnd() * 120);
      reach[16] = reach[0];
      for (let i = 0; i < 9000; i++) {
        const x = rnd() * 512;
        const [k, t] = [Math.floor(x / 32), (x % 32) / 32];
        const f = t * t * (3 - 2 * t);
        const top = reach[k] * (1 - f) + reach[k + 1] * f;
        const y = top + (512 - top) * rnd() ** 0.9 + (rnd() - 0.5) * 60;
        const door = [60, 316].some((d) => x > d - 4 && x < d + 92 && y > 384);
        if (door && rnd() < 0.93) continue;
        const light = 0.55 + rnd() * 0.75;
        c.fillStyle = `rgb(${46 * light},${92 * light},${38 * light})`;
        c.beginPath();
        c.ellipse(x, y, 3 + rnd() * 5, 2.4 + rnd() * 3.6, rnd() * 3, 0, Math.PI * 2);
        c.fill();
      }
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function buildFacade(walls: WallSegment[], kind: Facade, color: number, rnd: () => number): THREE.Object3D {
  // 区画ごとに決めた外壁があれば、同じものどうしでまとめる
  const own = walls.filter((w) => w.kind);
  if (own.length) {
    const g = new THREE.Group();
    const plain = walls.filter((w) => !w.kind);
    if (plain.length) g.add(buildFacade(plain, kind, color, rnd));
    for (const key of new Set(own.map((w) => `${w.kind}/${w.color ?? color}`))) {
      const same = own.filter((w) => `${w.kind}/${w.color ?? color}` === key);
      g.add(buildFacade(same.map(({ a, b }) => ({ a, b })), same[0].kind!, same[0].color ?? color, rnd));
    }
    return g;
  }
  const m = new Mesher();
  let run = 0;
  for (const { a, b } of walls) {
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]) / 12;
    m.quad([a[0], 0, a[2]], [b[0], 0, b[2]], b, a, 0xffffff, [run, 0, run + len, 1]);
    run += len;
  }
  return m.build(facadeTexture(kind, color, rnd));
}

// ---------------------------------------------------------------------------
// ネット裏の壁
// ---------------------------------------------------------------------------
/** 捕手の後ろの壁の絵。色のついた壁に窓や格子が並び、足もとに緩衝材の帯がつく */
export function backstopTexture(look: StadiumLook, fenceColor: number, arcMeters: number): THREE.CanvasTexture {
  const b = look.backstop;
  const [W, H] = [4096, 256];
  const px = W / arcMeters;
  const py = H / b.h;
  const css = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k).getStyle();
  const color = b.color ?? fenceColor;
  const frame = css(b.frame ?? 0x6f777b, 1);
  return canvasTexture(W, H, (c) => {
    /** 1.8m ごとの継ぎ目と、ふくらみの陰影がある緩衝材 */
    const pads = (hex: number, y: number, h: number) => {
      const step = 1.8 * px;
      for (let x = 0; x < W; x += step) {
        const g = c.createLinearGradient(x, 0, x + step, 0);
        g.addColorStop(0, css(hex, 0.6));
        g.addColorStop(0.05, css(hex, 1.08));
        g.addColorStop(0.9, css(hex, 0.97));
        g.addColorStop(1, css(hex, 0.64));
        c.fillStyle = g;
        c.fillRect(x, y, step + 1, h);
      }
      c.fillStyle = css(hex, 1.35);
      c.fillRect(0, y, W, 4);
      c.fillStyle = css(hex, 0.55);
      c.fillRect(0, y + h - 8, W, 8);
    };
    if (b.pad && !b.low) pads(color, 0, H);
    else {
      c.fillStyle = css(color, 1);
      c.fillRect(0, 0, W, H);
      // 型枠の目地と、雨だれのむら
      for (let i = 0; i < 260; i++) {
        c.fillStyle = `rgba(20,22,20,${0.02 + ((i * 37) % 10) / 170})`;
        c.fillRect((i * 977) % W, 0, 5 + ((i * 13) % 26), H * (0.3 + ((i * 29) % 70) / 100));
      }
      c.fillStyle = css(color, 0.72);
      for (let x = 0; x < W; x += 1.8 * px) c.fillRect(x, 0, 2, H);
      c.fillStyle = css(color, 1.3);
      c.fillRect(0, 0, W, 7);
    }
    const lowH = b.low?.h ?? 0;
    if (b.low) pads(b.low.color, H - lowH * py, lowH * py);

    const box = (center: number, width: number, bottom: number, height: number) =>
      [W / 2 + (center - width / 2) * px, H - (bottom + height) * py, width * px, height * py] as const;
    const pane = (center: number, width: number, bottom: number, height: number, frames: number, edge = 6) => {
      const [x, y, w, h] = box(center, width, bottom, height);
      c.fillStyle = frame;
      c.fillRect(x - edge, y - edge, w + edge * 2, h + edge * 2);
      const g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, '#12181b');
      g.addColorStop(0.65, '#232d31');
      g.addColorStop(1, '#30393b');
      c.fillStyle = g;
      c.fillRect(x, y, w, h);
      // 中で記録をつけている人と机。暗くてはっきりとは見えない
      const u = Math.min(px, py) * 0.24;
      for (let i = 0; i < frames; i++) {
        if ((i * 7 + Math.round(center * 3)) % 3 === 1) continue;
        const cx = x + (w * (i + 0.5)) / frames;
        c.fillStyle = i % 2 ? '#565f62' : '#6b7271';
        c.beginPath();
        c.ellipse(cx, y + h, u * 1.05, u * 1.3, 0, Math.PI, 0);
        c.fill();
        c.fillStyle = '#5c4b3e';
        c.beginPath();
        c.arc(cx, y + h - u * 1.65, u * 0.5, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = frame;
      for (let i = 1; i < frames; i++) c.fillRect(x + (w * i) / frames - 3, y, 6, h);
      c.fillStyle = 'rgba(200,220,226,0.08)';
      c.beginPath();
      c.moveTo(x + w * 0.1, y);
      c.lineTo(x + w * 0.3, y);
      c.lineTo(x + w * 0.2, y + h);
      c.lineTo(x, y + h);
      c.fill();
    };
    const sill = Math.max(Math.min(1.0, b.h * 0.36), lowH + 0.12);
    const tall = Math.min(1.05, b.h - sill - 0.35);
    // 壁いっぱいの大きな窓は、足もとの帯のすぐ上から天井ぎわまで
    const [full0, fullH] = [Math.max(lowH, 0.5) + 0.06, b.h - Math.max(lowH, 0.5) - 0.38];
    const reach = Math.min(arcMeters / 2 - 1.5, 15);
    const bays = Math.max(3, Math.round((reach * 2) / 5) | 1);
    const bay = (reach * 2) / bays;
    if (b.windows === 'BAND') pane(0, 13.5, sill, tall, 8);
    if (b.windows === 'LONG') {
      const span = arcMeters - 1.2;
      const [y0, h0] = [lowH + 0.1, b.h - lowH - 0.32];
      const [x, y, w, h] = box(0, span, y0, h0);
      const cells = Math.round(span / 2.1);
      c.fillStyle = frame;
      c.fillRect(x - 8, y - 6, w + 16, h + 12);
      c.fillStyle = '#141b20';
      c.fillRect(x, y, w, h);
      for (let i = 0; i < cells; i++) {
        const [cx, cw] = [x + (w * i) / cells, w / cells];
        // 奥の壁と、天井の明かり
        const g = c.createLinearGradient(0, y, 0, y + h);
        g.addColorStop(0, i % 4 === 2 ? '#2b363c' : '#1b2429');
        g.addColorStop(0.5, '#263036');
        g.addColorStop(1, '#12181b');
        c.fillStyle = g;
        c.fillRect(cx, y, cw, h);
        if (i % 3 === 1) {
          c.fillStyle = 'rgba(236,240,220,0.75)';
          c.fillRect(cx + cw * 0.25, y + h * 0.1, cw * 0.5, h * 0.035);
        }
        // 机に向かう記録員と、記録用の画面
        for (const [k, at] of [[i * 5 + 1, 0.3], [i * 7 + 3, 0.72]] as const) {
          if (k % 4 === 0) continue;
          const [u, mx] = [0.2, cx + cw * at];
          c.fillStyle = ['#aeb6ba', '#5e6b78', '#d3d6d4', '#43556f'][k % 4];
          c.beginPath();
          c.ellipse(mx, y + h * 0.86, u * 1.05 * px, u * 1.9 * py, 0, Math.PI, 0);
          c.fill();
          c.fillStyle = '#b98f74';
          c.beginPath();
          c.ellipse(mx, y + h * 0.86 - u * 2.35 * py, u * 0.52 * px, u * 0.66 * py, 0, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = '#211d1b';
          c.beginPath();
          c.ellipse(mx, y + h * 0.86 - u * 2.6 * py, u * 0.55 * px, u * 0.46 * py, 0, Math.PI, 0);
          c.fill();
        }
        c.fillStyle = '#59636a';
        c.fillRect(cx, y + h * 0.86, cw, h * 0.14);
        c.fillStyle = '#0e1214';
        c.fillRect(cx + cw * 0.46, y + h * 0.66, 0.36 * px, h * 0.2);
        c.fillStyle = 'rgba(190,215,226,0.1)';
        c.beginPath();
        c.moveTo(cx + cw * 0.5, y);
        c.lineTo(cx + cw * 0.8, y);
        c.lineTo(cx + cw * 0.45, y + h);
        c.lineTo(cx + cw * 0.15, y + h);
        c.fill();
        if (i) {
          c.fillStyle = frame;
          c.fillRect(cx - 0.03 * px, y, 0.06 * px, h);
        }
      }
      // 窓の下に掛かる、赤・白・緑の札（文字は決まり文句）
      const tags = [['#c22f2c', '#ffffff', '全力プレー'], ['#eceeec', '#1d4a94', stadiumLabel('明治神宮野球場')], ['#2f7d4a', '#ffffff', '感謝と尊敬']];
      for (const s of [-1, 1]) tags.forEach(([paper, ink, word], i) => {
        const [tx, ty, tw, th] = box(s * (span * 0.27 + i * 2.7), 2.3, y0 - 0.02, 0.4);
        c.fillStyle = paper;
        c.fillRect(tx, ty, tw, th);
        c.fillStyle = ink;
        c.save();
        c.translate(tx + tw / 2, ty + th * 0.54);
        // 円筒の内側に貼るので、左右を裏返して描く
        c.scale(-px / py, 1);
        c.font = `bold ${Math.round(th * 0.66)}px "Yu Gothic", "Hiragino Sans", sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(word, 0, 0, (tw * 0.9 * py) / px);
        c.restore();
      });
    }
    if (b.windows === 'SPEAKER') {
      // 継ぎ目のない緑の壁に、枠のついた無地の板（大会の名前は書かない）
      const [x, y, w, h] = box(1.5, 5.6, 0.1, 1);
      c.fillStyle = css(color, 1.05);
      c.fillRect(x, y, w, h);
      c.strokeStyle = css(color, 1.75);
      c.lineWidth = 4;
      c.strokeRect(x + 2, y + 2, w - 4, h - 4);
      for (const at of [-2.5, 5.5]) {
        const [sx, sy, sw, sh] = box(at, 1.15, 0.12, 0.96);
        c.fillStyle = '#7f9aa0';
        c.fillRect(sx - 5, sy - 6, sw + 10, sh + 12);
        c.fillStyle = '#12181a';
        c.fillRect(sx, sy, sw, sh);
        // 奥の丸いスピーカーと、前の横桟
        for (const [r, paint] of [[0.4, '#39454a'], [0.31, '#1a2124'], [0.13, '#56646a']] as const) {
          c.fillStyle = paint;
          c.beginPath();
          c.ellipse(sx + sw / 2, sy + sh / 2, r * px, r * py, 0, 0, 7);
          c.fill();
        }
        c.fillStyle = 'rgba(134,154,160,0.75)';
        for (let k = 1; k < 9; k++) c.fillRect(sx, sy + (sh * k) / 9 - 2, sw, 4);
      }
    }
    if (b.windows === 'SLIT') for (const x of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]) pane(x, 1.7, sill + tall * 0.35, tall * 0.42, 1);
    for (let i = 0; i < bays; i++) {
      const at = -reach + bay * (i + 0.5);
      if (b.windows === 'WIDE') pane(at, bay - 0.4, full0, fullH, 2, 4);
      if (b.windows === 'SASH') pane(at, bay - 1, sill, tall, 4, 5);
      if (b.windows === 'LOUVER') {
        const [x, y, w, h] = box(at, bay - 0.35, full0, fullH);
        c.fillStyle = '#171a19';
        c.fillRect(x, y, w, h);
        c.fillStyle = css(color, 0.5);
        for (let k = 0; k < 13; k++) c.fillRect(x, y + (h * (k + 0.5)) / 13, w, h / 34);
      }
    }
    if (b.windows === 'ROOMS') {
      pane(0, 5.4, sill, tall, 3);
      for (const x of [-6.6, 6.6]) pane(x, 3.6, sill, tall, 2);
      // 両脇は用具室と通路の扉
      for (const x of [-11.2, 11.2]) {
        const [dx, dy, w, h] = box(x, 1.5, 0, Math.min(2.05, b.h - 0.3));
        c.fillStyle = css(color, 0.7);
        c.fillRect(dx, dy, w, h);
        c.fillStyle = css(color, 0.42);
        c.fillRect(dx + w / 2 - 2, dy, 4, h);
      }
    }
  });
}

// ---------------------------------------------------------------------------
// 球場の外の、その土地ならではのもの
// ---------------------------------------------------------------------------
export function addScenery(g: THREE.Group, spec: StadiumSpec, look: StadiumLook, rnd: () => number) {
  const list = look.scenery;
  if (!list?.length) return;
  const bm = computeStadiumBoundaryMetrics(spec);
  const lit = new Mesher();
  const flat = new Mesher();
  const leaves: { x: number; y: number; z: number; r: number; h: number; hue: number; light: number }[] = [];
  const R = (deg: number, out: number) => radiusOutside(spec, bm, deg, out);
  const B = (deg: number, out: number) => beyondStand(spec, bm, look, deg, out);
  const at = (deg: number, r: number, y = 0): P3 => [r * Math.sin(deg * RAD), y, -r * Math.cos(deg * RAD)];
  const tone = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k).getHex();

  const make: { [K in Scenery['k']]: (s: Extract<Scenery, { k: K }>) => void } = {
    WATER: ({ from, to, near, far }) => {
      const n = Math.max(6, Math.round((to - from) / 3));
      for (let i = 0; i < n; i++) {
        const [a, b] = [from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n];
        const inner = (d: number) => Math.max(R(d, near), B(d, 2));
        const outer = (d: number) => (far ? Math.max(inner(d) + 8, R(d, far)) : 425);
        for (let k = 0; k < 4; k++) {
          const q = (d: number, t: number) => at(d, inner(d) + (outer(d) - inner(d)) * t * t, 0.03);
          flat.quad(q(a, k / 4), q(b, k / 4), q(b, (k + 1) / 4), q(a, (k + 1) / 4), tone(0x5f93b3, 0.82 + k * 0.09 + rnd() * 0.05));
        }
        // 岸の石垣
        lit.quad(at(a, inner(a), 0), at(b, inner(b), 0), at(b, inner(b) - 1.2, 0.7), at(a, inner(a) - 1.2, 0.7), 0x8f8d85);
      }
    },
    RAIL: ({ deg, dist, color, deck = 7 }) => {
      const r = R(deg, dist);
      const [cx, , cz] = at(deg, r);
      const [tx, tz] = [Math.cos(deg * RAD), Math.sin(deg * RAD)];
      const p = (s: number, y: number, off = 0): P3 => [cx + tx * s + Math.sin(deg * RAD) * off, y, cz + tz * s - Math.cos(deg * RAD) * off];
      const yaw = -deg * RAD;
      for (let s = -200; s < 200; s += 20) {
        lit.box(p(s + 10, deck - 0.9), 20.2, 1.5, 8.5, yaw, 0xb3b1aa);
        if (deck > 3) lit.box(p(s, 0), 1.6, deck - 0.9, 5, yaw, 0x9c9a93);
        // 架線の柱
        lit.beam(p(s + 5, deck + 0.6, 4), p(s + 5, deck + 7, 4), 0.25, 0x7b8186);
      }
      for (let i = 0; i < 6; i++) {
        const s = -62 + i * 21;
        lit.box(p(s, deck + 1.2), 20.3, 3.2, 3, yaw, color);
        for (const off of [-1.54, 1.54]) {
          const w = (x: number, y: number) => p(s + x, deck + y, off);
          flat.quad(w(-9, 2.7), w(9, 2.7), w(9, 3.6), w(-9, 3.6), 0x24303a);
        }
      }
    },
    CASTLE: ({ deg, dist }) => {
      const [x, , z] = at(deg, R(deg, dist));
      const yaw = -deg * RAD + 0.3;
      lit.box([x, -0.2, z], 24, 9, 21, yaw, 0x8c877b, 19);
      let y = 8.8;
      for (const [w, d, h] of [[15, 12, 5], [11.5, 9.2, 4.4], [8, 6.4, 4]]) {
        lit.box([x, y, z], w, h, d, yaw, 0xf0efe9);
        lit.box([x, y + h, z], w + 3, 1.9, d + 3, yaw, 0x474c51, w * 0.72);
        y += h + 1.3;
      }
    },
    WHEEL: ({ deg, dist }) => {
      const [x, , z] = at(deg, R(deg, dist));
      const [c, s] = [Math.cos(-deg * RAD), Math.sin(-deg * RAD)];
      const hub = 21;
      const p = (r: number, k: number, off = 0): P3 => {
        const a = (k / 24) * Math.PI * 2;
        const lx = Math.cos(a) * r;
        return [x + lx * c + off * s, hub + Math.sin(a) * r, z - lx * s + off * c];
      };
      const cabins = [0xd9534f, 0xf0ad4e, 0x5bc0de, 0x5cb85c, 0xe7e7e7, 0x9b6fc4];
      for (let k = 0; k < 24; k++) {
        for (const off of [-1, 1]) {
          lit.beam(p(17, k, off), p(17, k + 1, off), 0.32, 0xeef0f1);
          if (k % 2 === 0) lit.beam(p(0.5, k, off), p(17, k, off), 0.16, 0xdfe3e6);
        }
        const q = p(18, k);
        if (k % 2 === 0) lit.box([q[0], q[1] - 2.2, q[2]], 1.9, 2.1, 1.9, -deg * RAD, cabins[(k / 2) % cabins.length]);
      }
      for (const off of [-1.8, 1.8]) for (const lx of [-9, 9]) {
        lit.beam([x + lx * c + off * s, 0, z - lx * s + off * c], [x + off * s, hub, z + off * c], 0.6, 0xeef0f1);
      }
    },
    BIG_TREES: ({ from, to, dist, n, r, tall = 1 }) => {
      for (let i = 0; i < n; i++) {
        // from と to が同じなら、測った位置にそのまま立てる
        const loose = from === to ? 0 : 1;
        const deg = from + ((to - from) * (i + 0.5)) / n + (rnd() - 0.5) * 2 * loose;
        const [x, , z] = at(deg, R(deg, dist) + (rnd() - 0.5) * r * 0.5 * loose);
        const trunk = r * 0.85 * tall;
        lit.beam([x, 0, z], [x + (rnd() - 0.5), trunk, z], Math.max(0.6, r * 0.24), 0x5a4937);
        // 枝分かれして、いくつもの葉のかたまりで大きな傘をつくる
        const lumps = r > 6 ? 17 : 7;
        for (let k = 0; k < lumps; k++) {
          const a = (k / lumps) * Math.PI * 2 * 2.4 + rnd();
          const out = r * (k === 0 ? 0 : 0.35 + 0.42 * rnd());
          const [bx, bz] = [x + Math.cos(a) * out, z + Math.sin(a) * out];
          const y = trunk + r * tall * (0.62 - 0.42 * (out / r) + 0.25 * rnd());
          if (k % 3 === 0) lit.beam([x, trunk * 0.7, z], [bx, y - r * 0.2, bz], r * 0.07, 0x5a4937);
          leaves.push({ x: bx, y, z: bz, r: r * (0.34 + rnd() * 0.12), h: r * tall * (0.28 + rnd() * 0.1), hue: 0.27 + rnd() * 0.05, light: 0.17 + rnd() * 0.1 });
        }
      }
    },
    PALMS: ({ from, to, dist, n }) => {
      for (let i = 0; i < n; i++) {
        const deg = from + ((to - from) * (i + 0.5)) / n + (rnd() - 0.5) * 2;
        const [x, , z] = at(deg, Math.max(R(deg, dist), B(deg, 3)));
        const h = 9 + rnd() * 3.5;
        const lean = (rnd() - 0.5) * 1.2;
        lit.beam([x, 0, z], [x + lean, h, z], 0.42, 0x8a7a63);
        for (let k = 0; k < 11; k++) {
          const a = (k / 11) * Math.PI * 2 + rnd() * 0.3;
          const [dx, dz] = [Math.cos(a), Math.sin(a)];
          const green = tone(0x4f7f3a, 0.8 + rnd() * 0.45);
          const f = (t: number, side: number): P3 => [x + lean + dx * t * 3.1 - dz * side, h + 0.9 * Math.sin(t * 2.2) - t * t * 1.5, z + dz * t * 3.1 + dx * side];
          lit.quad(f(0, -0.1), f(0, 0.1), f(0.55, 0.36), f(0.55, -0.36), green);
          lit.quad(f(0.55, -0.36), f(0.55, 0.36), f(1.1, 0.06), f(1.1, -0.06), green);
        }
      }
    },
    WOODS: ({ from, to, near = 6 }) => {
      const n = Math.round(((to - from) / 200) * 260);
      for (let i = 0; i < n; i++) {
        const deg = from + (to - from) * rnd();
        const r = B(deg, 3 + near) + rnd() ** 1.4 * 40;
        if (isOccupied(spec, look, deg, r)) continue;
        const [x, , z] = at(deg, r);
        const w = 2.8 + rnd() * 2.8;
        const h = 3.6 + rnd() * 3.6;
        const trunk = 3 + rnd() * 3.4;
        lit.beam([x, 0, z], [x, trunk + 1, z], 0.5, 0x57483a);
        leaves.push({ x, y: trunk + h * 0.8, z, r: w, h, hue: 0.27 + rnd() * 0.06, light: 0.17 + rnd() * 0.1 });
      }
    },
    HOUSES: ({ from, to }) => {
      const roofs = [0x5a6068, 0x7a4f42, 0x46505c, 0x8a8f94, 0x4d5d52];
      for (let i = 0; i < 70; i++) {
        const deg = from + ((to - from) * (i + rnd())) / 70;
        const [x, , z] = at(deg, B(deg, 16 + rnd() * 34));
        const [w, d, h] = [8 + rnd() * 5, 7 + rnd() * 3, 5 + rnd() * 2.5];
        const yaw = rnd() * 0.4 - deg * RAD;
        lit.box([x, 0, z], w, h, d, yaw, tone(0xe4dfd4, 0.82 + rnd() * 0.2));
        lit.box([x, h, z], w + 1, 2.2, d + 1, yaw, roofs[Math.floor(rnd() * roofs.length)], w * 0.35);
      }
    },
    HILL: ({ deg, dist, r, h, color, trees }) => {
      const near = Math.max(R(deg, dist), B(deg, 6));
      const [cx, , cz] = at(deg, near + r);
      const [rings, n] = [9, 36];
      const y = (t: number, k: number) => h * (0.5 + 0.5 * Math.cos(Math.PI * t)) * (1 + 0.07 * Math.sin(k * 1.4) * t) - 0.05;
      const p = (j: number, k: number): P3 => {
        const [t, a] = [j / rings, (k / n) * Math.PI * 2];
        return [cx + Math.cos(a) * r * t, y(t, k % n), cz + Math.sin(a) * r * t];
      };
      for (let j = 0; j < rings; j++) for (let k = 0; k < n; k++) {
        lit.quad(p(j + 1, k + 1), p(j + 1, k), p(j, k), p(j, k + 1), tone(color, 0.93 + rnd() * 0.12));
      }
      if (!trees) return;
      const count = Math.round(Math.min(420, (r * r) / 14));
      for (let i = 0; i < count; i++) {
        const [t, a] = [Math.sqrt(rnd()) * 0.96, rnd() * Math.PI * 2];
        const w = 3.4 + rnd() * 3.2;
        leaves.push({ x: cx + Math.cos(a) * r * t, y: y(t, 0) + w * 0.5, z: cz + Math.sin(a) * r * t, r: w, h: w * 0.95, hue: 0.26 + rnd() * 0.07, light: 0.17 + rnd() * 0.1 });
      }
    },
    VOLCANO: ({ deg, dist, r, h }) => {
      const [cx, , cz] = at(deg, Math.max(R(deg, dist), B(deg, 6)) + r);
      // u＝球場から見て右、v＝奥
      const [c, s] = [Math.cos(deg * RAD), Math.sin(deg * RAD)];
      const spot = (u: number, v: number, y: number): P3 => [cx + u * c + v * s, y, cz + u * s - v * c];
      const bump = (u: number, v: number, u0: number, w: number) => Math.exp(-((u - u0) ** 2 + v * v) / (w * w));
      // 頂上は左右に長く、2つの峰の間が火口でくぼむ
      const height = (u: number, v: number) => {
        const [x, z] = [u / r, v / r];
        const t = Math.min(1, Math.hypot(Math.max(0, Math.abs(x) - 0.15) / 0.85, z));
        const a = Math.atan2(z, x);
        const gully = Math.sin(a * 11) * 0.6 + Math.sin(a * 23 + 1.3) * 0.4;
        const body = 0.86 * (1 - t) ** 1.55 * (1 + 0.16 * gully * Math.min(1, t * 5) * (1 - t));
        return h * (body + 0.14 * bump(x, z, -0.12, 0.08) + 0.09 * bump(x, z, 0.14, 0.07)) - 0.05;
      };
      const [rings, n] = [18, 72];
      const p = (j: number, k: number): P3 => {
        const [q, a] = [r * (j / rings) ** 1.25, ((k % n) / n) * Math.PI * 2];
        return spot(q * Math.cos(a), q * Math.sin(a), height(q * Math.cos(a), q * Math.sin(a)));
      };
      const [rock, bush] = [new THREE.Color(0x766a64), new THREE.Color(0x556b56)];
      for (let j = 0; j < rings; j++) for (let k = 0; k < n; k++) {
        const quad: [P3, P3, P3, P3] = [p(j + 1, k), p(j + 1, k + 1), p(j, k + 1), p(j, k)];
        const y = (quad[0][1] + quad[2][1]) / 2 / h + (rnd() - 0.5) * 0.08;
        const hue = bush.clone().lerp(rock, Math.min(1, Math.max(0, (y - 0.32) / 0.26)));
        lit.quad(...quad, tone(hue.getHex(), 0.92 + rnd() * 0.14));
      }
      // 噴煙。火口から太く立ちのぼり、上のほうは風で右へ流れる
      const puffs: { u: number; v: number; y: number; r: number; k: number }[] = [];
      for (let i = 0; i < 64; i++) {
        const t = i / 63;
        const wide = h * (0.07 + 0.36 * t ** 0.8);
        puffs.push({ u: r * 0.03 + h * 0.4 * t * t + (rnd() - 0.5) * wide * 1.5, v: (rnd() - 0.5) * wide, y: h * (0.88 + 1.05 * t) + (rnd() - 0.5) * wide * 0.5, r: wide * (0.6 + rnd() * 0.35), k: 0.8 + 0.16 * t + rnd() * 0.06 });
      }
      for (let i = 0; i < 44; i++) {
        const t = i / 43;
        puffs.push({ u: r * 0.03 + h * (0.55 + 1.7 * t) + (rnd() - 0.5) * h * 0.2, v: (rnd() - 0.5) * h * 0.3, y: h * (1.72 - 0.1 * t) + (rnd() - 0.5) * h * 0.3 * (1 - 0.6 * t), r: h * (0.24 - 0.17 * t) * (0.6 + rnd() * 0.6), k: 0.94 + rnd() * 0.06 });
      }
      const smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ emissive: 0x3c4046 }), puffs.length);
      const [mat, grey] = [new THREE.Matrix4(), new THREE.Color()];
      puffs.forEach((q, i) => {
        const [x, y, z] = spot(q.u, q.v, q.y);
        smoke.setMatrixAt(i, mat.makeScale(q.r, q.r * 0.86, q.r).setPosition(x, y, z));
        smoke.setColorAt(i, grey.setScalar(q.k * 0.86));
      });
      smoke.name = 'VOLCANO_SMOKE';
      smoke.frustumCulled = false;
      g.add(smoke);
    },
    BUILDING: (b) => {
      const { deg, w, h, d = 12, color, top = 'FLAT', plain } = b;
      const [cx, , cz] = at(deg, buildingRadius(spec, bm, look, b));
      const face = deg + (b.turn ?? 0);
      const [c, s] = [Math.cos(face * RAD), Math.sin(face * RAD)];
      // x＝間口、z＝本塁側が＋
      const p = (x: number, y: number, z: number): P3 => [cx + x * c - z * s, y, cz + x * s + z * c];
      const yaw = -face * RAD;
      lit.box([cx, 0, cz], w, h, d, yaw, color);
      if (top === 'HIP') {
        // 四方へ流れる、低い屋根
        const [a, e] = [[p(-w / 2, h, d / 2), p(w / 2, h, d / 2), p(w / 2, h, -d / 2), p(-w / 2, h, -d / 2)], p(0, h + Math.min(w, d) * 0.09, 0)];
        for (let i = 0; i < 4; i++) lit.quad(a[i], a[(i + 1) % 4], e, e, tone(color, 0.86 + (i % 2) * 0.1));
      }
      if (top === 'FLAT') lit.box([cx, h, cz], w + 0.5, 0.7, d + 0.5, yaw, tone(color, 0.8));
      if (top === 'GABLE') lit.box([cx, h, cz], w + 1.4, h * 0.35, d + 1.4, yaw, 0x6b7278, w * 0.8);
      if (top === 'ARCH') {
        const n = 12;
        const q = (i: number, z: number) => p(-w / 2 + (w * i) / n, h + w * 0.16 * Math.sin((Math.PI * i) / n), z);
        for (let i = 0; i < n; i++) {
          lit.quad(q(i, d / 2 + 1), q(i + 1, d / 2 + 1), q(i + 1, -d / 2), q(i, -d / 2), 0xe3e7e9);
          lit.quad(p(-w / 2 + (w * i) / n, h, d / 2), p(-w / 2 + (w * (i + 1)) / n, h, d / 2), q(i + 1, d / 2), q(i, d / 2), tone(color, 0.9));
        }
      }
      if (plain) return;
      const floors = Math.max(1, Math.floor(h / 3.5));
      const bays = Math.max(2, Math.round(w / 4));
      for (let f = 0; f < floors; f++) for (let i = 0; i < bays; i++) {
        const [x0, x1] = [-w / 2 + (w * (i + 0.14)) / bays, -w / 2 + (w * (i + 0.86)) / bays];
        const [y0, y1] = [(h * (f + 0.3)) / floors, (h * (f + 0.78)) / floors];
        flat.quad(p(x0, y0, d / 2 + 0.06), p(x1, y0, d / 2 + 0.06), p(x1, y1, d / 2 + 0.06), p(x0, y1, d / 2 + 0.06), 0x5b6b76);
      }
    },
    VIADUCT: ({ pts, w, deck, rail, stripes }) => {
      const road = rail ? 0x8d8a84 : 0x5c6064;
      for (let i = 1; i < pts.length; i++) {
        const [[ax, ay], [bx, by]] = [pts[i - 1], pts[i]];
        const len = Math.hypot(bx - ax, by - ay);
        const [tx, ty] = [(bx - ax) / len, (by - ay) / len];
        const p = (s: number, off: number, y: number): P3 => [ax + tx * s + ty * off, y, -(ay + ty * s - tx * off)];
        const yaw = Math.atan2(ty, tx);
        // 上下線が分かれた高架は、床を2枚に分ける
        const decks = w > 24 ? [[-w / 2, -1.5], [1.5, w / 2]] : [[-w / 2, w / 2]];
        for (const [a, b] of decks) {
          const mid = (a + b) / 2;
          lit.box(p(len / 2, mid, deck - 1.8), len + 1, 1.8, b - a, yaw, 0xaaa9a3);
          lit.quad(p(0, a, deck + 0.03), p(len, a, deck + 0.03), p(len, b, deck + 0.03), p(0, b, deck + 0.03), road);
          for (const e of [a, b]) lit.box(p(len / 2, e, deck), len + 1, rail ? 1.2 : 2.6, 0.3, yaw, rail ? 0xb8b6af : 0xc6cbcb);
          // 防音壁の外側に入った、色の帯
          stripes?.forEach((color, i) => {
            for (const e of [a, b]) lit.box(p(len / 2, e, deck + 1.5 - i * 1.9), len + 1, i ? 0.8 : 0.4, 0.42, yaw, color);
          });
          if (!rail) for (const k of [1 / 3, 2 / 3]) for (let s = 4; s < len; s += 14) {
            const o = a + (b - a) * k;
            flat.quad(p(s, o - 0.12, deck + 0.06), p(s + 6, o - 0.12, deck + 0.06), p(s + 6, o + 0.12, deck + 0.06), p(s, o + 0.12, deck + 0.06), 0xe4e6e4);
          }
          for (let s = 12; s < len; s += 28) {
            lit.box(p(s, mid, 0), 2.2, deck - 1.8, 2.6, yaw, 0x9c9b95);
            lit.box(p(s, mid, deck - 3.4), 2.4, 1.7, (b - a) * 0.86, yaw, 0x9c9b95);
          }
        }
        // 走っている車。電車は1編成
        const cars = rail ? 0 : Math.round(len / 26);
        for (let k = 0; k < cars; k++) {
          const [a, b] = decks[k % decks.length];
          const o = a + (b - a) * [1 / 6, 1 / 2, 5 / 6][Math.floor(rnd() * 3)];
          const truck = rnd() < 0.25;
          lit.box(p(rnd() * len, o, deck + 0.2), truck ? 8.5 : 4.4, truck ? 3 : 1.4, truck ? 2.4 : 1.8, yaw, [0xf2f3f2, 0x3a3f45, 0xb9bec2, 0x8f2b2b, 0x2f4f86, 0xf2f3f2][Math.floor(rnd() * 6)]);
        }
        if (rail && i === 2) for (let k = 0; k < 6; k++) lit.box(p(8 + k * 17, -2, deck + 0.5), 16.4, 3.2, 2.8, yaw, 0xd8dadb);
      }
    },
    ROAD: (road) => {
      const { pts, w, trees, kind, color: paint } = road;
      const { half, end } = roadReach(road);
      for (let i = 1; i < pts.length; i++) {
        const [[ax, ay], [bx, by]] = [pts[i - 1], pts[i]];
        const len = Math.hypot(bx - ax, by - ay);
        const [tx, ty] = [(bx - ax) / len, (by - ay) / len];
        const p = (s: number, off: number, y: number): P3 => [ax + tx * s + ty * off, y, -(ay + ty * s - tx * off)];
        const strip = (a: number, b: number, y: number, color: number, s0 = -end, s1 = len + end) => flat.quad(p(s0, a, y), p(s1, a, y), p(s1, b, y), p(s0, b, y), color);
        if (kind === 'RIVER') {
          strip(-half, half, 0.02, 0x7d9060);
          strip(-w / 2, w / 2, 0.05, 0x56737c);
          continue;
        }
        if (kind === 'PLAZA' || kind === 'SAND') {
          strip(-w / 2, w / 2, 0.03, paint ?? (kind === 'SAND' ? 0xc9b892 : 0xb99a88));
          continue;
        }
        if (kind === 'FIELD') {
          strip(-half, half, 0.04, paint ?? 0x7f9a5a);
          continue;
        }
        if (kind === 'LOT') {
          // 白線の枠と、とめてある車
          strip(-half, half, 0.03, 0x7b7f82);
          for (let o = -w / 2 + 4; o < w / 2 - 2; o += (Math.round((o + w / 2) / 5.5) % 3 === 1 ? 5.5 : 8.5)) for (let s = 3; s < len - 2; s += 2.9) {
            strip(o - 2.4, o + 2.4, 0.05, 0xd5d8d8, s - 1.42, s - 1.3);
            if (rnd() > 0.5) continue;
            const [body, h] = [[0xe9ebeb, 0xd2d5d7, 0x2d3135, 0x8c9297, 0x5a6c86, 0x8f3d38][Math.floor(rnd() * 6)], 1.1];
            strip(o - 2.1, o + 2.1, h, body, s - 0.85, s + 0.85);
            strip(o - 1.2, o + 1.3, h + 0.35, tone(body, 0.8), s - 0.75, s + 0.75);
            flat.quad(p(s - 0.85, o - 2.1, 0.2), p(s - 0.85, o + 2.1, 0.2), p(s - 0.85, o + 2.1, h), p(s - 0.85, o - 2.1, h), tone(body, 0.6));
            flat.quad(p(s - 0.85, o + 2.1, 0.2), p(s + 0.85, o + 2.1, 0.2), p(s + 0.85, o + 2.1, h), p(s - 0.85, o + 2.1, h), tone(body, 0.7));
          }
          continue;
        }
        if (kind === 'TRACK') {
          strip(-half, half, 0.03, road.color ?? 0x4f6f94);
          strip(-w * 0.3, w * 0.3, 0.06, 0x6f9150, 12, len - 12);
          continue;
        }
        if (kind === 'YARD') {
          // 敷石の上に、何本もの線路と、止まっている列車
          strip(-w / 2, w / 2, 0.03, 0x8f8175);
          for (let o = -w / 2 + 3; o < w / 2 - 2; o += 5) {
            for (const rail of [-0.55, 0.55]) strip(o + rail - 0.1, o + rail + 0.1, 0.07, 0x5b534c);
            if (rnd() < 0.45) for (let q = 0, s0 = rnd() * len * 0.5; q < 3 + rnd() * 5 && s0 + q * 20 < len; q++) {
              lit.box(p(s0 + q * 20, o, 0.4), 18.8, 3.2, 2.7, Math.atan2(ty, tx), [0xc9ced2, 0x8a4038, 0x3f5f8c, 0xd8d2c0][Math.floor(o + 99) % 4]);
            }
          }
          continue;
        }
        strip(-half, half, 0.02, 0xb3b0a8);
        strip(-w / 2, w / 2, 0.05, 0x6a6e71);
        for (let s = 3; s < len; s += 10) for (const o of trees ? [-w / 4 - 1, w / 4 + 1] : [0]) strip(o - 0.1, o + 0.1, 0.08, 0xe6e7e4, s, s + 5);
        if (!trees) continue;
        // 中央の緑地に並ぶ木
        strip(-3, 3, 0.09, 0x6f8a55);
        for (let s = 5; s < len; s += 9) {
          const [x, , z] = p(s, (rnd() - 0.5) * 3, 0);
          const r = 2.6 + rnd() * 1.8;
          lit.beam([x, 0, z], [x, 5, z], 0.45, 0x5a4937);
          leaves.push({ x, y: 5.2 + r * 0.6, z, r, h: r * 0.9, hue: 0.28 + rnd() * 0.05, light: 0.17 + rnd() * 0.08 });
        }
      }
    },
    TOWN: ({ r: reach, yaw, tall = 0.05, near = 0, skip = [] }) => {
      // 通りにそって並ぶ家と、ところどころの集合住宅
      const spots: { x: number; z: number; w: number; d: number; h: number; wall: number; roof: number; flat: boolean }[] = [];
      const [c, s] = [Math.cos(yaw * RAD), Math.sin(yaw * RAD)];
      const [px, pz] = [13, 15];
      const roofs = [0x6b7076, 0x5b6169, 0x7d6a5e, 0x8a5b47, 0x55667c, 0x93979a, 0x77706a, 0xa0674c];
      const n = Math.ceil(reach / px);
      for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
        // 3軒ごとに細い通り
        const u = i * px + Math.round(i / 3) * 5 + (rnd() - 0.5) * 2;
        const v = j * pz + Math.round(j / 2) * 5 + (rnd() - 0.5) * 2;
        const [x, z] = [u * c + v * s, -u * s + v * c];
        const dist = Math.hypot(x, z);
        const deg = Math.atan2(x, -z) / RAD;
        if (dist > reach || dist < Math.max(near, B(deg, 22)) || skip.some(([a, b]) => [deg, deg + 360].some((q) => q > a && q < b)) || isOccupied(spec, look, deg, dist)) continue;
        if (rnd() < 0.07) continue;
        const block = rnd() < tall;
        spots.push({
          x, z, w: block ? 12 : 8.5 + rnd() * 2.5, d: block ? 13.5 : 9 + rnd() * 3.5, h: block ? 13 + rnd() * 10 : 5 + rnd() * 2.4,
          wall: tone(0xe6e1d6, 0.8 + rnd() * 0.22), roof: block ? 0xb4b4ae : roofs[Math.floor(rnd() * roofs.length)], flat: block || rnd() < 0.18,
        });
      }
      const wallGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
      const roofGeo = new THREE.CylinderGeometry(0.5, 1, 1, 4, 1).rotateY(Math.PI / 4).scale(Math.SQRT1_2, 1, Math.SQRT1_2).translate(0, 0.5, 0);
      const walls = new THREE.InstancedMesh(wallGeo, new THREE.MeshLambertMaterial(), spots.length);
      const tops = new THREE.InstancedMesh(roofGeo, new THREE.MeshLambertMaterial(), spots.length);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw * RAD);
      const mat = new THREE.Matrix4();
      const col = new THREE.Color();
      spots.forEach((o, i) => {
        walls.setMatrixAt(i, mat.compose(new THREE.Vector3(o.x, -0.1, o.z), q, new THREE.Vector3(o.w, o.h, o.d)));
        walls.setColorAt(i, col.set(o.wall));
        tops.setMatrixAt(i, mat.compose(new THREE.Vector3(o.x, o.h - 0.1, o.z), q, new THREE.Vector3(o.w + 0.9, o.flat ? 0.5 : 2.3, o.d + 0.9)));
        tops.setColorAt(i, col.set(o.roof));
      });
      for (const mesh of [walls, tops]) {
        mesh.frustumCulled = false;
        g.add(mesh);
      }
    },
    PYLON: ({ deg, dist, h }) => {
      const [x, , z] = at(deg, R(deg, dist));
      const leg = (i: number, t: number): P3 => {
        const b = h * 0.1 * (1 - t) + 0.5;
        return [x + (i === 0 || i === 3 ? -b : b), h * t, z + (i < 2 ? -b : b)];
      };
      for (let i = 0; i < 4; i++) {
        lit.beam(leg(i, 0), leg(i, 1), 0.3, 0xc4c9cc);
        for (let k = 0; k < 6; k++) lit.beam(leg(i, k / 6), leg((i + 1) % 4, (k + 1) / 6), 0.14, 0xc4c9cc);
      }
      const [c, s] = [Math.cos(deg * RAD), Math.sin(deg * RAD)];
      for (const t of [0.72, 0.84, 0.96]) lit.beam([x - c * h * 0.14, h * t, z - s * h * 0.14], [x + c * h * 0.14, h * t, z + s * h * 0.14], 0.3, 0xc4c9cc);
    },
    BIG_ARCH: ({ a, b, mid, h, r, color }) => {
      const n = 28;
      const pt = (i: number): P3 => {
        const t = i / n;
        const [u, v, w] = [(1 - t) * (1 - 2 * t), 4 * t * (1 - t), t * (2 * t - 1)];
        return [a[0] * u + mid[0] * v + b[0] * w, h * v, -(a[1] * u + mid[1] * v + b[1] * w)];
      };
      for (let i = 0; i < n; i++) lit.beam(pt(i), pt(i + 1), r, color);
    },
    NET: ({ from, to, h, color }) => {
      const n = Math.max(3, Math.round(((to - from) * RAD * 110) / 9));
      const strip = new Mesher();
      for (let i = 0; i <= n; i++) {
        const spot = (k: number, y: number) => {
          const deg = from + ((to - from) * k) / n;
          return at(deg, Math.max(R(deg, 8), B(deg, 1)), y);
        };
        lit.beam(spot(i, 0), spot(i, h), 0.42, color);
        if (i === n) continue;
        lit.beam(spot(i, h), spot(i + 1, h), 0.12, color);
        const [a, b] = [spot(i, 0), spot(i + 1, 0)];
        const len = Math.hypot(a[0] - b[0], a[2] - b[2]);
        strip.quad(a, b, spot(i + 1, h), spot(i, h), 0xffffff, [0, 0, len / 2.4, h / 2.4]);
      }
      const tex = canvasTexture(64, 64, (c) => {
        c.strokeStyle = new THREE.Color(color).lerp(new THREE.Color(0x20262a), 0.55).getStyle();
        c.lineWidth = 1.6;
        for (let k = 0; k <= 4; k++) {
          c.beginPath();
          c.moveTo(k * 16, 0);
          c.lineTo(k * 16, 64);
          c.moveTo(0, k * 16);
          c.lineTo(64, k * 16);
          c.stroke();
        }
      });
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      const mesh = strip.build(tex, true);
      Object.assign(mesh.material, { transparent: true, depthWrite: false, opacity: 0.6 });
      mesh.raycast = () => {};
      g.add(mesh);
    },
    GABLE: ({ w, eave, ridge, front, back }) => {
      // 外から見たときは、手前の面を描かない（内側からだけ見える）
      const inner = new Mesher();
      const n = 14;
      const zs = Array.from({ length: n + 1 }, (_, i) => front + ((back - front) * i) / n);
      const y = (x: number) => eave + (ridge - eave) * (1 - Math.abs(x) / w);
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
        const [xa, xb] = [(s * w * k) / 6, (s * w * (k + 1)) / 6];
        const face: P3[] = [[xa, y(xa), zs[i]], [xb, y(xb), zs[i]], [xb, y(xb), zs[i + 1]], [xa, y(xa), zs[i + 1]]];
        if (s > 0) face.reverse();
        inner.quad(face[0], face[1], face[2], face[3], tone(0x33373b, 0.85 + ((i + k) % 2) * 0.2));
      }
      const walls: [P3, P3][] = [[[w, 0, front], [w, 0, back]], [[w, 0, back], [-w, 0, back]], [[-w, 0, back], [-w, 0, front]]];
      for (const [a, b] of walls) inner.quad(b, a, [a[0], eave, a[2]], [b[0], eave, b[2]], 0x2c3034);
      inner.quad([-w, eave, back], [w, eave, back], [0, ridge, back], [0, ridge, back], 0x2c3034);
      const mesh = inner.build();
      (mesh.material as THREE.Material).dispose();
      mesh.material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
      g.add(mesh);
      // 屋根を支える鉄骨の組み物と、棟の両側に並ぶ照明
      for (let i = 1; i < n; i++) for (const s of [-1, 1]) {
        const at = (k: number, dy: number, dz = 0): P3 => [s * w * k, y(w * k) + dy, zs[i] + dz];
        lit.beam(at(0, -0.6), at(1, -0.6), 0.5, 0x4a4f54);
        lit.beam(at(0, -5), at(0.96, -3), 0.4, 0x4a4f54);
        for (let k = 1; k < 8; k++) lit.beam([s * w * k / 8, y((w * k) / 8) - 0.8, zs[i]], [s * w * k / 8, y((w * k) / 8) - 0.8, zs[i + 1]], 0.3, 0x4a4f54);
        for (let k = 0; k < 8; k++) lit.beam(at(k / 8, k % 2 ? -0.6 : -4.8), at((k + 1) / 8, k % 2 ? -4.8 : -0.6), 0.22, 0x4a4f54);
        if (i % 3 === 1) for (let k = 2; k < 14; k++) lit.box(at(0.2 + k * 0.045, -5.6), 1.6, 0.5, 0.9, 0, 0xf6f8f4);
      }
      // 中堅の後ろの、床から棟までのガラス
      const cells = 22;
      for (let i = 0; i < cells; i++) {
        const [a, b] = [-w + (2 * w * i) / cells, -w + (2 * w * (i + 1)) / cells];
        for (let k = 0; k < 8; k++) {
          const at = (x: number, q: number): P3 => [x, (y(x) * q) / 8, front];
          flat.quad(at(a, k), at(b, k), at(b, k + 1), at(a, k + 1), tone(0xd3e3ec, 0.94 + rnd() * 0.08));
          lit.beam([a, (y(a) * k) / 8, front + 0.3], [b, (y(b) * k) / 8, front + 0.3], 0.22, 0x3a4046);
        }
        lit.beam([a, 0, front + 0.3], [a, y(a), front + 0.3], i % 4 === 0 ? 0.9 : 0.35, 0x2c3034);
      }
    },
    DOME: ({ color, style, open, fit }) => {
      // 客席の外を囲む壁と、その上の丸い屋根。外から見たときは手前側を描かない。天井の絵は真上から見た形で描く
      const ceiling = canvasTexture(2048, 2048, (c) => {
        const R = 1024;
        const k = (hex: number, m: number) => new THREE.Color(hex).multiplyScalar(m).getStyle();
        c.fillStyle = k(color, 1);
        c.fillRect(0, 0, 2048, 2048);
        c.translate(R, R);
        const spokes = (n: number, r0: number, r1: number, w: number) => {
          c.lineWidth = w;
          for (let i = 0; i < n; i++) {
            const a = (i * Math.PI * 2) / n;
            c.beginPath();
            c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
            c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
            c.stroke();
          }
        };
        const ring = (r: number, w: number) => {
          c.lineWidth = w;
          c.beginPath();
          c.arc(0, 0, r, 0, Math.PI * 2);
          c.stroke();
        };
        if (style === 'MEMBRANE') {
          // 空気で膨らんだ白い膜を、斜めの索が升目に押さえる
          c.rotate(Math.PI / 4);
          const q = 2048 / 15;
          for (let i = -11; i < 11; i++) for (let j = -11; j < 11; j++) {
            const g = c.createRadialGradient((i + 0.5) * q, (j + 0.5) * q, 0, (i + 0.5) * q, (j + 0.5) * q, q * 0.72);
            g.addColorStop(0, k(color, 1.06));
            g.addColorStop(1, k(color, 0.74));
            c.fillStyle = g;
            c.fillRect(i * q, j * q, q + 1, q + 1);
          }
          c.strokeStyle = k(color, 0.5);
          c.lineWidth = 5;
          for (let i = -11; i <= 11; i++) {
            c.beginPath();
            c.moveTo(i * q, -1500);
            c.lineTo(i * q, 1500);
            c.moveTo(-1500, i * q);
            c.lineTo(1500, i * q);
            c.stroke();
          }
          c.rotate(-Math.PI / 4);
        }
        if (style === 'CABLE') {
          // 白い膜を、中央から放射状に張った索が引っ張る。索のあいだは谷になって影が落ちる
          const n = 24;
          for (let i = 0; i < n * 4; i++) {
            const a = (i / (n * 4)) * Math.PI * 2;
            c.fillStyle = k(color, [0.8, 1.02, 1.04, 0.9][i % 4]);
            c.beginPath();
            c.moveTo(0, 0);
            c.arc(0, 0, R * 1.42, a, a + (Math.PI * 2) / (n * 4) + 0.004);
            c.fill();
          }
          c.strokeStyle = k(color, 0.42);
          spokes(n, R * 0.04, R * 1.4, 8);
          c.strokeStyle = k(color, 0.7);
          for (const r of [0.2, 0.42, 0.62, 0.82]) ring(R * r, 5);
          c.strokeStyle = '#4c5257';
          ring(R * 0.05, 22);
        }
        if (style === 'RIBS') {
          // 中央の膜屋根と、まわりの金属屋根。骨は放射状
          c.fillStyle = '#777b7d';
          c.beginPath();
          c.arc(0, 0, R * 1.42, 0, Math.PI * 2);
          c.arc(0, 0, R * 0.62, 0, Math.PI * 2, true);
          c.fill();
          c.strokeStyle = '#55595b';
          spokes(48, R * 0.07, R * 1.4, 7);
          for (const r of [0.07, 0.25, 0.44, 0.62, 0.8]) ring(R * r, r === 0.62 ? 22 : 6);
        }
        if (style === 'RINGS') {
          // 輪が何重にも下がる、鉄骨むき出しの天井
          c.strokeStyle = k(color, 0.5);
          spokes(72, R * 0.6, R * 1.4, 6);
          for (let i = 0; i < 8; i++) ring(R * (0.64 + i * 0.055), 7);
          // 白く光る太い輪と、その内側に吊られた、すり鉢形の天井
          c.strokeStyle = '#f3f5f2';
          ring(R * 0.53, R * 0.15);
          c.strokeStyle = '#c3cac9';
          ring(R * 0.61, 16);
          ring(R * 0.45, 14);
          for (let i = 6; i >= 0; i--) {
            c.fillStyle = k(0x9aa49f, 0.62 + (6 - i) * 0.05);
            c.beginPath();
            c.arc(0, 0, R * (0.07 + i * 0.056), 0, Math.PI * 2);
            c.fill();
          }
          c.strokeStyle = k(color, 0.5);
          spokes(48, R * 0.07, R * 0.44, 4);
          for (let i = 0; i < 7; i++) ring(R * (0.07 + i * 0.056), 4);
          c.fillStyle = '#eef1ec';
          c.beginPath();
          c.arc(0, 0, R * 0.05, 0, 7);
          c.fill();
        }
        if (style === 'LATTICE') {
          // 三角形に組んだ鉄骨と、中央の明かり取り
          c.fillStyle = k(color, 1.22);
          c.beginPath();
          c.arc(0, 0, R * 0.5, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = k(color, 1.75);
          c.lineWidth = 6;
          const q = 82;
          for (let t = 0; t < 3; t++) {
            c.save();
            c.rotate((t * Math.PI) / 3);
            for (let i = -20; i <= 20; i++) {
              c.beginPath();
              c.moveTo(-1500, i * q);
              c.lineTo(1500, i * q);
              c.stroke();
            }
            c.restore();
          }
        }
        // 天井の照明の列
        c.fillStyle = '#ffffff';
        const lamp = (deg: number, r: number, w: number, d = 11) => {
          c.save();
          c.rotate((deg * Math.PI) / 180);
          c.fillRect(R * r, -w / 2, d, w);
          c.restore();
        };
        // 東京＝すそに沿ってぐるり、名古屋＝左右の弧に2列、大阪＝白い輪と外の輪に続く光、所沢＝膜屋根のふちに固まりで
        if (style === 'MEMBRANE') for (let a = 0; a < 360; a += 3) lamp(a, 0.9, 26, 9);
        if (style === 'LATTICE') for (let a = 0; a < 360; a += 1.7) if (Math.abs(((a + 45) % 90) - 45) > 12) for (const r of [0.78, 0.81]) lamp(a, r, 15, 9);
        if (style === 'RINGS') for (let a = 0; a < 360; a += 2) lamp(a, 0.8, a % 30 < 24 ? 26 : 0, 13);
        if (style === 'RIBS') for (let a = 0; a < 360; a += 2.6) if (a % 36 < 24) lamp(a, 0.665, 22, 15);
      });
      // 外野に上の階がある球場は、屋根もそのぶん外へ広げ、高く上げる
      const outer = Math.max(34, outEdgeOf(look, true) + 5);
      const lift = fit ? fit.y - 21 : look.outTiers ? 5 : 0;
      const cz = fit ? fit.z : -((spec.center + outer) - (bm.backstopRadius + outer)) / 2;
      const rz = fit ? fit.r : (spec.center + bm.backstopRadius) / 2 + outer;
      const rx = fit ? fit.r : rz * 1.06;
      const geo = new THREE.SphereGeometry(1, 72, 24, 0, Math.PI * 2, 0, Math.PI / 2);
      const [pos, uv] = [geo.getAttribute('position'), geo.getAttribute('uv')];
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / 2, 0.5 + pos.getZ(i) / 2);
      const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: ceiling, side: THREE.BackSide, toneMapped: false }));
      dome.scale.set(rx, fit?.h ?? 40, rz);
      dome.position.set(0, 21 + lift, cz);
      // 横が開いたドームは、低い壁と柱だけ
      const wallH = open ? 9 : 22 + lift;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, wallH, 72, 1, true), new THREE.MeshBasicMaterial({ color: tone(color, 0.5), side: THREE.BackSide }));
      ring.scale.set(rx, 1, rz);
      ring.position.set(0, wallH / 2 - 0.5, cz);
      if (open) for (let i = 0; i < 24; i++) {
        const a = ((i + 0.5) * Math.PI) / 12;
        const at = (k: number, y: number): P3 => [Math.sin(a) * rx * k, y, cz + Math.cos(a) * rz * k];
        lit.beam(at(1.03, 0), at(0.99, 21.5), 1.5, 0xb9b6ac);
      }
      const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 72), new THREE.MeshBasicMaterial({ color: 0x5b5f63 }));
      floor.rotation.x = -Math.PI / 2;
      floor.scale.set(rx, rz, 1);
      floor.position.set(0, -0.02, cz);
      g.add(dome, ring, floor);
    },
  };
  for (const s of list) (make[s.k] as (x: Scenery) => void)(s);

  g.add(lit.build(), flat.build(undefined, true));
  if (leaves.length > 0) {
    const crown = new THREE.IcosahedronGeometry(1, 1);
    const v = crown.getAttribute('position');
    for (let i = 0; i < v.count; i++) {
      const k = 0.86 + 0.24 * Math.abs(Math.sin(v.getX(i) * 9 + v.getY(i) * 13 + v.getZ(i) * 7));
      v.setXYZ(i, v.getX(i) * k, v.getY(i) * k, v.getZ(i) * k);
    }
    crown.computeVertexNormals();
    const mesh = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial(), leaves.length);
    const mat = new THREE.Matrix4();
    const c = new THREE.Color();
    leaves.forEach((l, i) => {
      mesh.setMatrixAt(i, mat.makeScale(l.r, l.h, l.r).setPosition(l.x, l.y, l.z));
      mesh.setColorAt(i, c.setHSL(l.hue, 0.34 + (i % 5) * 0.03, l.light));
    });
    mesh.name = 'TREE_CROWNS';
    mesh.frustumCulled = false;
    g.add(mesh);
  }
}
