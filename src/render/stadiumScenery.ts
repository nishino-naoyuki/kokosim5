import * as THREE from 'three';
import { canvasTexture, Mesher, type P3 } from './meshKit';
import { computeStadiumBoundaryMetrics, fenceDistance, foulWallAt, type StadiumBoundaryMetrics, type StadiumSpec } from './stadium';
import { outEdgeOf } from './standShape';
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
  if (s < bm.sideWallStartS) return r - bm.backstopRadius;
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

/** 水面の上か（木や建物を置かないため） */
export function inWater(spec: StadiumSpec, look: StadiumLook, deg: number, r: number): boolean {
  const a = ((deg + 540) % 360) - 180;
  return (look.scenery ?? []).some((s) => {
    if (s.k !== 'WATER' || a < s.from - 3 || a > s.to + 3) return false;
    const bm = computeStadiumBoundaryMetrics(spec);
    return r > radiusOutside(spec, bm, a, s.near) - 4 && r < (s.far ? radiusOutside(spec, bm, a, s.far) + 6 : 999);
  });
}

// ---------------------------------------------------------------------------
// スタンドの外壁
// ---------------------------------------------------------------------------
/** 外壁1区間の上端の両端 */
export interface WallSegment { a: P3; b: P3 }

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

export function buildFacade(walls: WallSegment[], kind: Facade, color: number, rnd: () => number): THREE.Mesh {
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
  const at = (deg: number, r: number, y = 0): P3 => [r * Math.sin(deg * RAD), y, -r * Math.cos(deg * RAD)];
  const tone = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k).getHex();

  const make: { [K in Scenery['k']]: (s: Extract<Scenery, { k: K }>) => void } = {
    WATER: ({ from, to, near, far }) => {
      const n = Math.max(6, Math.round((to - from) / 3));
      for (let i = 0; i < n; i++) {
        const [a, b] = [from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n];
        const inner = (d: number) => Math.max(R(d, near), R(d, standEdge(look, d) + 2));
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
    BIG_TREES: ({ from, to, dist, n, r }) => {
      for (let i = 0; i < n; i++) {
        const deg = from + ((to - from) * (i + 0.5)) / n + (rnd() - 0.5) * 2;
        const [x, , z] = at(deg, R(deg, dist) + (rnd() - 0.5) * r * 0.5);
        const trunk = r * 0.85;
        lit.beam([x, 0, z], [x + (rnd() - 0.5), trunk, z], Math.max(0.6, r * 0.24), 0x5a4937);
        // 枝分かれして、いくつもの葉のかたまりで大きな傘をつくる
        const lumps = r > 6 ? 17 : 7;
        for (let k = 0; k < lumps; k++) {
          const a = (k / lumps) * Math.PI * 2 * 2.4 + rnd();
          const out = r * (k === 0 ? 0 : 0.35 + 0.42 * rnd());
          const [bx, bz] = [x + Math.cos(a) * out, z + Math.sin(a) * out];
          const y = trunk + r * (0.62 - 0.42 * (out / r) + 0.25 * rnd());
          if (k % 3 === 0) lit.beam([x, trunk * 0.7, z], [bx, y - r * 0.2, bz], r * 0.07, 0x5a4937);
          leaves.push({ x: bx, y, z: bz, r: r * (0.34 + rnd() * 0.12), h: r * (0.28 + rnd() * 0.1), hue: 0.27 + rnd() * 0.05, light: 0.17 + rnd() * 0.1 });
        }
      }
    },
    PALMS: ({ from, to, dist, n }) => {
      for (let i = 0; i < n; i++) {
        const deg = from + ((to - from) * (i + 0.5)) / n + (rnd() - 0.5) * 2;
        const [x, , z] = at(deg, R(deg, Math.max(dist, standEdge(look, deg) + 3)));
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
        const r = R(deg, standEdge(look, deg) + 3 + near) + rnd() ** 1.4 * 40;
        if (inWater(spec, look, deg, r)) continue;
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
        const [x, , z] = at(deg, R(deg, standEdge(look, deg) + 16 + rnd() * 34));
        const [w, d, h] = [8 + rnd() * 5, 7 + rnd() * 3, 5 + rnd() * 2.5];
        const yaw = rnd() * 0.4 - deg * RAD;
        lit.box([x, 0, z], w, h, d, yaw, tone(0xe4dfd4, 0.82 + rnd() * 0.2));
        lit.box([x, h, z], w + 1, 2.2, d + 1, yaw, roofs[Math.floor(rnd() * roofs.length)], w * 0.35);
      }
    },
    NET: ({ from, to, h, color }) => {
      const n = Math.max(3, Math.round(((to - from) * RAD * 110) / 9));
      const strip = new Mesher();
      for (let i = 0; i <= n; i++) {
        const spot = (k: number, y: number) => {
          const deg = from + ((to - from) * k) / n;
          return at(deg, R(deg, Math.max(8, standEdge(look, deg) + 1)), y);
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
    DOME: ({ color, style, open }) => {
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
        if (style === 'RIBS') {
          // 中央の膜屋根と、まわりの金属屋根。骨は放射状
          c.fillStyle = k(color, 0.66);
          c.beginPath();
          c.arc(0, 0, R * 1.42, 0, Math.PI * 2);
          c.arc(0, 0, R * 0.62, 0, Math.PI * 2, true);
          c.fill();
          c.strokeStyle = k(color, 0.45);
          spokes(48, R * 0.07, R * 1.4, 7);
          for (const r of [0.07, 0.25, 0.44, 0.62, 0.8]) ring(R * r, r === 0.62 ? 22 : 6);
        }
        if (style === 'RINGS') {
          // 輪が何重にも下がる、鉄骨むき出しの天井
          for (let i = 11; i >= 0; i--) {
            c.fillStyle = k(color, 0.42 + (i % 2) * 0.42);
            c.beginPath();
            c.arc(0, 0, R * (0.13 + i * 0.08), 0, Math.PI * 2);
            c.fill();
          }
          c.strokeStyle = k(color, 0.32);
          spokes(36, R * 0.13, R * 1.4, 8);
          for (let i = 0; i < 12; i++) ring(R * (0.13 + i * 0.08), 14);
        }
        if (style === 'LATTICE') {
          // 三角形に組んだ鉄骨と、中央の明かり取り
          c.fillStyle = '#c9d6dc';
          c.beginPath();
          c.arc(0, 0, R * 0.34, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = k(color, 0.42);
          c.lineWidth = 9;
          const q = 118;
          for (let t = 0; t < 3; t++) {
            c.save();
            c.rotate((t * Math.PI) / 3);
            for (let i = -14; i <= 14; i++) {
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
        for (let i = 0; i < 40; i++) {
          const a = ((i + 0.5) * Math.PI * 2) / 40;
          c.save();
          c.rotate(a);
          c.fillRect(R * 0.72, -13, 12, 26);
          c.restore();
        }
      });
      const outer = 34;
      const cz = -((spec.center + outer) - (bm.backstopRadius + outer)) / 2;
      const rz = (spec.center + bm.backstopRadius) / 2 + outer;
      const geo = new THREE.SphereGeometry(1, 72, 24, 0, Math.PI * 2, 0, Math.PI / 2);
      const [pos, uv] = [geo.getAttribute('position'), geo.getAttribute('uv')];
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / 2, 0.5 + pos.getZ(i) / 2);
      const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: ceiling, side: THREE.BackSide, toneMapped: false }));
      dome.scale.set(rz * 1.06, 40, rz);
      dome.position.set(0, 21, cz);
      // 横が開いたドームは、低い壁と柱だけ
      const wallH = open ? 9 : 22;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, wallH, 72, 1, true), new THREE.MeshBasicMaterial({ color: tone(color, 0.5), side: THREE.BackSide }));
      ring.scale.set(rz * 1.06, 1, rz);
      ring.position.set(0, wallH / 2 - 0.5, cz);
      if (open) for (let i = 0; i < 24; i++) {
        const a = ((i + 0.5) * Math.PI) / 12;
        const at = (k: number, y: number): P3 => [Math.sin(a) * rz * 1.06 * k, y, cz + Math.cos(a) * rz * k];
        lit.beam(at(1.03, 0), at(0.99, 21.5), 1.5, 0xb9b6ac);
      }
      const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 72), new THREE.MeshBasicMaterial({ color: 0x5b5f63 }));
      floor.rotation.x = -Math.PI / 2;
      floor.scale.set(rz * 1.06, rz, 1);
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
    mesh.frustumCulled = false;
    g.add(mesh);
  }
}
