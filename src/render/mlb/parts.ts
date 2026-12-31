import * as THREE from 'three';
import { polarRadius } from '../backWall';
import { CPU_CANVAS } from '../cpuCanvas';
import { canvasTexture, Mesher, seeded, type P3 } from '../meshKit';
import { behind, lenAtDeg, planLoop, spanAt, spotAt } from '../planShape';
import { computeStadiumBoundaryMetrics, fenceDistance, fenceHeightAt, fencePhis, foulWallAt, type StadiumBoundaryMetrics, type StadiumSpec } from '../stadium';
import type { PlanSpan, StadiumLook } from '../stadiumLookKit';
import type { ScoreboardPainter } from '../stadiumParts';
import { paintHand, paintLed, paintWallBoard } from './board';
import type { MlbPark } from './kit';

const RAD = Math.PI / 180;
/** 面の仕上げ。PLAIN 以外は、実寸の模様（白地）に色を掛ける */
export type Skin = 'PLAIN' | 'GRID' | 'GLASS' | 'BRICK' | 'MASONRY' | 'IVY' | 'STONE' | 'TRUSS' | 'ARCHES';
/** 模様1枚の大きさ m [横, 縦] */
const TILE: Record<Exclude<Skin, 'PLAIN'>, [number, number]> = { GRID: [12, 14], GLASS: [12, 14], BRICK: [3, 3], MASONRY: [16, 18], IVY: [5, 5], STONE: [9, 6], TRUSS: [6, 6], ARCHES: [6.6, 21] };

function skinTexture(kind: Exclude<Skin, 'PLAIN'>): THREE.CanvasTexture {
  const rnd = seeded(`mlb${kind}`);
  const tex = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 256, 256);
    const box = (x: number, y: number, w: number, h: number, paint: string) => { c.fillStyle = paint; c.fillRect(x, y, w, h); };
    if (kind === 'GRID') {
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) box(i * 64 + 12, j * 64 + 14, 40, 34, ['#66737e', '#75838e', '#5b6872'][Math.floor(rnd() * 3)]);
    } else if (kind === 'GLASS') {
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) box(i * 32, j * 32, 32, 32, `hsl(205, 14%, ${68 + rnd() * 20}%)`);
      for (let i = 0; i < 8; i++) { box(i * 32, 0, 2, 256, '#8b979f'); box(0, i * 32, 256, i % 2 ? 2 : 6, '#8b979f'); }
    } else if (kind === 'BRICK') {
      box(0, 0, 256, 256, '#cfc6bd');
      for (let j = 0; j < 32; j++) for (let i = -1; i < 9; i++) box(i * 32 + (j % 2) * 16 + 1, j * 8 + 1, 30, 6.5, `hsl(14, 12%, ${80 + rnd() * 18}%)`);
    } else if (kind === 'MASONRY') {
      // れんが倉庫：縦長の窓が規則正しく並ぶ
      for (let j = 0; j < 64; j++) box(0, j * 4, 256, 1, '#e6ddd6');
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        box(i * 64 + 17, j * 64 + 12, 30, 40, '#4d555c');
        box(i * 64 + 31, j * 64 + 12, 2, 40, '#c9c6bf');
        box(i * 64 + 17, j * 64 + 31, 30, 2, '#c9c6bf');
        box(i * 64 + 14, j * 64 + 52, 36, 3, '#f3efe8');
      }
    } else if (kind === 'IVY') {
      box(0, 0, 256, 256, '#9aa58f');
      for (let i = 0; i < 2600; i++) { c.fillStyle = `hsl(${88 + rnd() * 28}, ${20 + rnd() * 25}%, ${52 + rnd() * 46}%)`; c.beginPath(); c.arc(rnd() * 256, rnd() * 256, 2.5 + rnd() * 4, 0, 7); c.fill(); }
    } else if (kind === 'ARCHES') {
      // れんがの壁に、床から上階まで届く大きなアーチの窓
      box(0, 0, 256, 256, '#efe6df');
      for (let j = 0; j < 64; j++) for (let i = -1; i < 12; i++) box(i * 24 + (j % 2) * 12, j * 4, 23, 3.4, `hsl(14, 12%, ${84 + rnd() * 16}%)`);
      const arch = (o: number, paint: string) => { c.fillStyle = paint; c.beginPath(); c.moveTo(58 - o, 256); c.lineTo(58 - o, 116); c.ellipse(128, 116, 70 + o, 56 + o * 0.6, 0, Math.PI, 0); c.lineTo(198 + o, 256); c.fill(); };
      arch(11, '#fff6e4');
      arch(0, '#59646b');
      c.save();
      c.clip();
      for (let i = 0; i < 6; i++) box(58 + i * 28, 40, 3, 216, '#aab4b8');
      for (let j = 0; j < 7; j++) box(58, 76 + j * 28, 140, 3, '#aab4b8');
      c.restore();
      box(0, 26, 256, 6, '#fff6e4');
    } else if (kind === 'STONE') {
      for (let j = 0; j < 8; j++) for (let i = -1; i < 5; i++) box(i * 64 + (j % 2) * 32 + 1, j * 32 + 1, 62, 30, `hsl(38, 8%, ${86 + rnd() * 12}%)`);
    } else {
      box(0, 0, 256, 256, '#c4c8ca');
      c.strokeStyle = '#ffffff';
      c.lineWidth = 14;
      c.beginPath();
      for (const [a, b, d, e] of [[0, 0, 256, 256], [256, 0, 0, 256], [0, 0, 256, 0], [0, 256, 256, 256], [0, 0, 0, 256]]) { c.moveTo(a, b); c.lineTo(d, e); }
      c.stroke();
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export interface BoxOptions { y?: number; turn?: number; skin?: Skin; topW?: number; roof?: number }

/** 球場ごとの目印を置く道具。方角は本塁から見て 0＝中堅・＋＝右翼、距離は m。面はためて、仕上げごとに1つのメッシュにまとめる */
export class ParkBuilder {
  readonly bm: StadiumBoundaryMetrics;
  readonly rnd: () => number;
  private skins = new Map<Skin, Mesher>();
  /** 光を当てない面（水面・画面・遠景） */
  readonly flat = new Mesher();
  /** 片側（グラウンド側）からだけ見える面 */
  private inner = new Map<Skin, Mesher>();
  private one = false;
  private leaves: { x: number; y: number; z: number; w: number; h: number; hue: number; light: number }[] = [];
  readonly painters: ScoreboardPainter[] = [];

  constructor(readonly g: THREE.Group, readonly spec: StadiumSpec, readonly look: StadiumLook, readonly tint: string, private scale: number) {
    this.bm = computeStadiumBoundaryMetrics(spec);
    this.rnd = seeded(`park${spec.name}`);
  }

  mesh(skin: Skin = 'PLAIN'): Mesher {
    const map = this.one ? this.inner : this.skins;
    let k = map.get(skin);
    if (!k) map.set(skin, (k = new Mesher()));
    return k;
  }

  /** 本塁側の客席の輪にそって向いた箱の角度 */
  yawOf(p: P3): number {
    return Math.atan2(-p[0], -45 - p[2]);
  }

  /** 表（反時計まわりに見える側）からだけ見える面 */
  oneSided(a: P3, b: P3, c: P3, d: P3, color: number, skin: Skin = 'PLAIN'): void {
    this.one = true;
    this.mesh(skin).quad(a, b, c, d, color);
    this.one = false;
  }

  shade(color: number, k: number): number {
    return new THREE.Color(color).multiplyScalar(k).getHex();
  }

  at(deg: number, r: number, y = 0): P3 {
    return [r * Math.sin(deg * RAD), y, -r * Math.cos(deg * RAD)];
  }

  /** 縦の面。模様は実寸でくり返す */
  wall(a: [number, number], b: [number, number], y0: number, y1: number, color: number, skin: Skin = 'PLAIN', u = 0): number {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const t = skin === 'PLAIN' ? [1, 1] : TILE[skin];
    this.mesh(skin).quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], color, [u / t[0], y0 / t[1], (u + len) / t[0], y1 / t[1]]);
    return u + len;
  }

  /** 本塁を向いた箱。turn＝そこからの回転（度） */
  box(deg: number, r: number, w: number, h: number, d: number, color: number, o: BoxOptions = {}) {
    const [x, , z] = this.at(deg, r);
    this.boxAt(x, z, w, h, d, -deg * RAD + (o.turn ?? 0) * RAD, color, o);
  }

  boxAt(x: number, z: number, w: number, h: number, d: number, yaw: number, color: number, o: BoxOptions = {}) {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const y = o.y ?? 0;
    const p = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
    const pts = [p(-w / 2, d / 2), p(w / 2, d / 2), p(w / 2, -d / 2), p(-w / 2, -d / 2)];
    for (let i = 0; i < 4; i++) this.wall(pts[i], pts[(i + 1) % 4], y, y + h, color, o.skin);
    const q = pts.map(([a, b]): P3 => [a, y + h, b]);
    this.mesh().quad(q[0], q[1], q[2], q[3], o.roof ?? this.shade(color, 0.8));
    const e = pts.map(([a, b]): P3 => [a, y, b]);
    if (y > 0.5) this.mesh().quad(e[3], e[2], e[1], e[0], this.shade(color, 0.6));
  }

  /** 高い建物。屋上に機械室が載る。top＝段々に細くなる・とがる */
  tower(deg: number, r: number, w: number, h: number, d: number, color: number, o: BoxOptions & { top?: 'STEP' | 'SPIRE' | 'WEDGE' | 'CROWN' } = {}) {
    const skin = o.skin ?? 'GRID';
    const top = o.top;
    const main = top === 'STEP' || top === 'SPIRE' ? h * 0.72 : h;
    this.box(deg, r, w, main, d, color, { ...o, skin });
    const [x, , z] = this.at(deg, r);
    const yaw = -deg * RAD + (o.turn ?? 0) * RAD;
    if (top === 'STEP' || top === 'SPIRE') {
      this.box(deg, r, w * 0.72, h * 0.16, d * 0.72, color, { ...o, skin, y: main });
      this.box(deg, r, w * 0.46, h * 0.12, d * 0.46, color, { ...o, skin, y: main + h * 0.16 });
      if (top === 'SPIRE') this.mesh().box([x, h, z], w * 0.3, h * 0.2, d * 0.3, yaw, this.shade(color, 0.7), 0.4);
    } else if (top === 'WEDGE') this.mesh().box([x, h, z], w, h * 0.16, d, yaw, this.shade(color, 0.85), w * 0.2);
    else if (top === 'CROWN') for (const s of [-1, 1]) for (const t of [-1, 1]) {
      const [c, q] = [Math.cos(yaw), Math.sin(yaw)];
      const [lx, lz] = [s * w * 0.36, t * d * 0.36];
      this.mesh().box([x + lx * c + lz * q, h, z - lx * q + lz * c], w * 0.24, h * 0.1, d * 0.24, yaw, this.shade(color, 0.9), 0.5);
    }
    else this.box(deg, r, w * 0.5, Math.min(5, h * 0.08), d * 0.5, this.shade(color, 0.85), { ...o, skin: 'PLAIN', y: h });
  }

  /** 内側からだけ見える壁。pts＝[右翼側へ, 中堅側へ] を上から見て時計まわりに。上空や外からは、向こう側の壁だけが見える */
  shell(pts: [number, number][], y0: number, y1: number, color: number, skin: Skin = 'PLAIN', closed = true) {
    this.one = true;
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
      const [p, q] = [pts[i], pts[(i + 1) % pts.length]];
      this.wall([p[0], -p[1]], [q[0], -q[1]], y0, y1, color, skin);
    }
    this.one = false;
  }

  /** 円い壁の点（中心 [x, n]・半径）。shell に渡す */
  circle(x: number, n: number, r: number, from = 0, to = 360, count = 48): [number, number][] {
    return Array.from({ length: count + (to - from < 360 ? 1 : 0) }, (_, i) => { const a = (from + ((to - from) * i) / count) * RAD; return [x + r * Math.sin(a), n + r * Math.cos(a)] as [number, number]; });
  }

  /** 遠くの山なみ。方角 from〜to に、高さ h の峰をつなぐ */
  range(from: number, to: number, r: number, h: number, color: number, snow?: number) {
    const n = Math.max(6, Math.round((to - from) / 2.5));
    const seed = Array.from({ length: n + 1 }, () => this.rnd());
    const y = (i: number) => h * Math.min(1, Math.min(i, n - i) / 3) * (0.55 + 0.45 * seed[i]);
    const at = (i: number, k: number): P3 => this.at(from + ((to - from) * i) / n, r + 60 * k, y(i) * k);
    for (let i = 0; i < n; i++) {
      this.mesh().quad(this.at(from + ((to - from) * i) / n, r), this.at(from + ((to - from) * (i + 1)) / n, r), at(i + 1, 1), at(i, 1), this.shade(color, 0.92 + 0.14 * seed[i]));
      if (snow !== undefined) this.mesh().quad(at(i, 0.72), at(i + 1, 0.72), at(i + 1, 1.01), at(i, 1.01), snow);
    }
  }

  /** 屋根の裏に並ぶ照明 */
  ceilingLamps(pts: [number, number][], y: number, w = 9, h = 2.6) {
    for (const [x, n] of pts) this.lampAt([x, y, -n], w, h, Math.atan2(-x, n - 45), 0x3a4046);
  }

  /** 屋根の上に立つ照明。degs＝客席の方角、d＝壁からの奥行き、y＝灯の下端、drop＝足の長さ */
  roofLamps(degs: number[], d: number, y: number, w: number, h: number, color: number, drop = 4.5) {
    for (const deg of degs) {
      const p = this.ring(deg, d);
      const yaw = Math.atan2(-p[0], -45 - p[2]);
      this.lampAt([p[0], y, p[2]], w, h, yaw, color);
      for (const k of [-0.36, 0, 0.36]) this.beam([p[0] + k * w * Math.cos(yaw), y - drop, p[2] - k * w * Math.sin(yaw)], [p[0] + k * w * Math.cos(yaw), y + h * 0.6, p[2] - k * w * Math.sin(yaw)], 0.45, color);
    }
  }

  /** 遠くの建物。本当の距離・大きさ m から、見かけの大きさを保って近くへ縮める（地面と空の届く範囲に収めるため） */
  far(deg: number, dist: number, w: number, h: number, d: number, color: number, o: Parameters<ParkBuilder['tower']>[6] = {}) {
    const r = Math.min(dist, 385 + dist / 60);
    const k = r / dist;
    this.tower(deg, r, w * k, h * k, d * k, color, { ...o, y: (o.y ?? 0) * k });
  }

  /** 方角 from〜to・距離 r0〜r1 に、大小のビルを散らす（街並みの埋め草） */
  downtown(from: number, to: number, r0: number, r1: number, n: number, h: [number, number], colors: number[]) {
    for (let i = 0; i < n; i++) {
      const deg = from + ((to - from) * (i + 0.2 + this.rnd() * 0.6)) / n;
      const r = r0 + (r1 - r0) * this.rnd();
      const tall = h[0] + (h[1] - h[0]) * this.rnd() ** 1.8;
      const skin = (['GRID', 'GLASS', 'GRID', 'MASONRY'] as const)[Math.floor(this.rnd() * 4)];
      this.tower(deg, r, 16 + this.rnd() * 18, tall, 14 + this.rnd() * 14, colors[Math.floor(this.rnd() * colors.length)], { skin, turn: Math.floor(this.rnd() * 3) * 15 - 15 });
    }
  }

  /** 上から見た形が pts（[右翼側へ, 中堅側へ] m）の、平らな面か角柱 */
  prism(pts: [number, number][], y0: number, y1: number, color: number, o: { skin?: Skin; top?: number; flat?: boolean; noTop?: boolean } = {}) {
    const tri = THREE.ShapeUtils.triangulateShape(pts.map(([x, n]) => new THREE.Vector2(x, n)), []);
    const top = o.flat ? this.flat : this.mesh();
    const at = (i: number, y: number): P3 => [pts[i][0], y, -pts[i][1]];
    if (!o.noTop) for (const [a, b, c] of tri) top.quad(at(a, y1), at(b, y1), at(c, y1), at(c, y1), o.top ?? color);
    if (y1 - y0 < 0.02) return;
    let u = 0;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      u = this.wall([p[0], -p[1]], [q[0], -q[1]], y0, y1, color, o.skin, u);
    });
  }

  /** 地面に描く面（池・芝・駐車場・道） */
  ground(pts: [number, number][], color: number, y = 0.02) {
    this.prism(pts, y, y, color, { flat: true });
  }

  /** 帯（道・川・線路）。w＝幅 m */
  path(pts: [number, number][], w: number, color: number, y = 0.03) {
    for (let i = 1; i < pts.length; i++) {
      const [[ax, an], [bx, bn]] = [pts[i - 1], pts[i]];
      const l = Math.hypot(bx - ax, bn - an);
      const [nx, nn] = [(-(bn - an) / l) * w * 0.5, ((bx - ax) / l) * w * 0.5];
      this.flat.quad([ax + nx, y, -(an + nn)], [bx + nx, y, -(bn + nn)], [bx - nx, y, -(bn - nn)], [ax - nx, y, -(an - nn)], color);
    }
  }

  beam(a: P3, b: P3, w: number, color: number) {
    this.mesh().beam(a, b, w, color);
  }

  /** 円柱。r1＝上の半径 */
  drum(x: number, z: number, r0: number, r1: number, y0: number, y1: number, color: number, n = 14, skin: Skin = 'PLAIN') {
    const t = skin === 'PLAIN' ? [1, 1] : TILE[skin];
    const p = (i: number, r: number, y: number): P3 => [x + r * Math.sin((i / n) * Math.PI * 2), y, z + r * Math.cos((i / n) * Math.PI * 2)];
    const seg = (Math.PI * 2 * r0) / n;
    for (let i = 0; i < n; i++) {
      const tone = this.shade(color, 0.9 + 0.1 * Math.sin((i / n) * Math.PI * 2));
      this.mesh(skin).quad(p(i, r0, y0), p(i + 1, r0, y0), p(i + 1, r1, y1), p(i, r1, y1), tone, [(seg * i) / t[0], y0 / t[1], (seg * (i + 1)) / t[0], y1 / t[1]]);
      if (r1 > 0.05) this.mesh().quad(p(i, r1, y1), p(i + 1, r1, y1), [x, y1, z], [x, y1, z], color);
    }
  }

  ball(x: number, y: number, z: number, r: number, color: number, sy = 1) {
    const [n, k] = [12, 8];
    const p = (i: number, j: number): P3 => {
      const [a, b] = [(i / n) * Math.PI * 2, (j / k) * Math.PI];
      return [x + r * Math.sin(b) * Math.sin(a), y - r * sy * Math.cos(b), z + r * Math.sin(b) * Math.cos(a)];
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) this.mesh().quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), color);
  }

  /** 角ばった自然の大岩。w＝横の半径、h＝高さ。形は1つずつ違う */
  boulder(x: number, y: number, z: number, w: number, h: number, color: number) {
    const [n, k] = [8, 4];
    const turn = this.rnd() * 6.28;
    const jit = Array.from({ length: n * (k + 1) }, () => 0.78 + 0.34 * this.rnd());
    const p = (i: number, j: number): P3 => {
      const a = ((i % n) / n) * Math.PI * 2 + turn;
      const b = (j / k) * Math.PI * 0.5;
      const q = jit[(i % n) + n * j];
      return [x + w * Math.cos(b) * Math.sin(a) * q, y + h * Math.sin(b) * (j === k ? 0.94 : q), z + w * Math.cos(b) * Math.cos(a) * q];
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) this.mesh().quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), this.shade(color, 0.84 + 0.05 * j + 0.1 * this.rnd()));
  }

  // --- 塀と客席に沿って -----------------------------------------------------
  /** 外野の塀の面に、数 cm 手前へ貼る（つた・れんが・色分け・画面） */
  face(from: number, to: number, y0: number, y1: number | 'TOP', color: number, skin: Skin = 'PLAIN', off = -0.07) {
    const list = fencePhis(this.spec, from * RAD, to * RAD, Math.max(4, Math.round((to - from) * 1.2)));
    let u = 0;
    for (let i = 1; i < list.length; i++) {
      const p = (phi: number): [number, number] => {
        const r = fenceDistance(this.spec, phi) + off;
        return [r * Math.sin(phi), -r * Math.cos(phi)];
      };
      const [a, b] = [list[i - 1], list[i]];
      const [ha, hb] = y1 === 'TOP' ? [fenceHeightAt(this.spec, a), fenceHeightAt(this.spec, b)] : [y1, y1];
      const [q, r] = [p(a), p(b)];
      const len = Math.hypot(r[0] - q[0], r[1] - q[1]);
      const t = skin === 'PLAIN' ? [1, 1] : TILE[skin];
      this.mesh(skin).quad([q[0], y0, q[1]], [r[0], y0, r[1]], [r[0], hb, r[1]], [q[0], ha, q[1]], color, [u / t[0], y0 / t[1], (u + len) / t[0], ha / t[1]]);
      u += len;
    }
  }

  /** 塀の上端に並ぶ線（本塁打の境目の黄線など） */
  line(from: number, to: number, y: number, color: number, h = 0.12) {
    this.face(from, to, y - h, y, color, 'PLAIN', -0.1);
  }

  /** ファウル側の壁の面に貼る。s0・s1＝ライン沿いの位置 m */
  sideFace(sign: -1 | 1, s0: number, s1: number, y0: number, y1: number, color: number, skin: Skin = 'PLAIN') {
    const n = Math.max(2, Math.round((s1 - s0) / 3));
    let u = 0;
    const p = (s: number): [number, number] => {
      const q = foulWallAt(this.bm, sign, s) - 0.08;
      return [sign * (s + q) * Math.SQRT1_2, (-s + q) * Math.SQRT1_2];
    };
    for (let i = 0; i < n; i++) u = this.wall(p(s0 + ((s1 - s0) * i) / n), p(s0 + ((s1 - s0) * (i + 1)) / n), y0, y1, color, skin, u);
  }

  /** 本塁の後ろの壁に貼る（れんがの壁など） */
  backFace(half: number, y0: number, y1: number, color: number, skin: Skin = 'PLAIN') {
    const n = 24;
    let u = 0;
    const p = (i: number): [number, number] => {
      const a = Math.min(half * RAD, this.bm.backstopHalfArc) * ((2 * i) / n - 1);
      if (this.bm.back) {
        const q = polarRadius(this.bm.back, a) - 0.08;
        return [q * Math.sin(a), q * Math.cos(a)];
      }
      const r = this.bm.backstopRadius - 0.08;
      return [r * Math.sin(a), r * Math.cos(a)];
    };
    for (let i = 0; i < n; i++) u = this.wall(p(i), p(i + 1), y0, y1, color, skin, u);
  }

  /** 図面の座標（グラウンドの中心から見た方角、壁からの奥行き m）の点 */
  ring(deg: number, d: number, y = 0): P3 {
    const loop = planLoop(this.spec, this.look);
    const q = behind(spotAt(loop, lenAtDeg(loop, deg)), d);
    return [q.x, y, q.z];
  }

  /** 客席のいちばん外の壁に、奥行き depth m の建物をつけて置くときの、建物の中心 */
  against(deg: number, depth: number): P3 {
    let d = 0;
    for (const st of this.look.plan!.stands) if (st.from <= deg && st.to >= deg) d = Math.max(d, spanAt(st.d1, (deg - st.from) / (st.to - st.from), spotAt(planLoop(this.spec, this.look), 0)));
    return this.ring(deg, d + depth / 2 - 1);
  }

  /** ふき上がる水：細い水の筋が開いて落ちる */
  jet(p: P3, h: number) {
    this.drum(p[0], p[2], 0.16, 0.05, p[1], p[1] + h, 0xf6fbfc, 5);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + this.rnd();
      const [c, z] = [Math.cos(a) * h * 0.13, Math.sin(a) * h * 0.13];
      const top: P3 = [p[0] + c * 0.7, p[1] + h * (0.7 + 0.14 * this.rnd()), p[2] + z * 0.7];
      this.beam(p, top, 0.09, 0xeaf4f7);
      this.beam(top, [p[0] + c * 1.7, p[1] + h * 0.18, p[2] + z * 1.7], 0.09, 0xdcebf0);
    }
  }

  /** 岩のあいだを段々に落ちる水 */
  cascade(a: P3, b: P3, w: number, steps = 5) {
    for (let i = 0; i < steps; i++) {
      const at = (t: number): P3 => [a[0] + (b[0] - a[0]) * t + Math.sin(i * 2.1) * 0.5, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      const [p, q] = [at(i / steps), at((i + 0.72) / steps)];
      for (const k of [-0.36, 0, 0.36]) this.beam([p[0] + k * w, p[1] + 0.1, p[2]], [q[0] + k * w * 1.1, b[1] * ((i + 1) / steps) + a[1] * (1 - (i + 1) / steps), q[2]], w * 0.26, k ? 0xdcebee : 0xf4fafb);
    }
  }

  /** 本塁側の外まわり：歩道、街路樹のある通り、止まった車 */
  apron(o: { from?: number; to?: number; palms?: boolean; lots?: boolean } = {}) {
    const [from, to] = [o.from ?? 96, o.to ?? 264];
    const n = Math.round((to - from) / 6);
    const at = (i: number, d: number): [number, number] => { const p = this.ring(from + ((to - from) * i) / n, d); return [p[0], -p[2]]; };
    const strip = (d0: number, d1: number, y: number, color: number) => {
      for (let i = 0; i < n; i++) { const [a, b, c, e] = [at(i, d0), at(i + 1, d0), at(i + 1, d1), at(i, d1)]; this.flat.quad([a[0], y, -a[1]], [b[0], y, -b[1]], [c[0], y, -c[1]], [e[0], y, -e[1]], color); }
    };
    strip(56, 86, 0.05, 0xb1aca0); strip(86, 101, 0.06, 0x64686b); strip(101, 106, 0.05, 0xb1aca0);
    const cars = [0xd9dbdc, 0x8d1f24, 0x2b4468, 0x33373a, 0xa8adb0];
    for (let i = 0; i < n; i++) {
      const [a, b] = [at(i, 93.5), at(i + 0.45, 93.5)];
      const yaw = Math.atan2(b[1] - a[1], b[0] - a[0]);
      this.path([a, b], 0.3, 0xe9e6d8, 0.09);
      for (const d of [83, 104]) { const p = at(i + 0.3, d); if (o.palms) this.palm(p[0], -p[1], 10 + this.rnd() * 4); else this.tree(p[0], -p[1], 7 + this.rnd() * 3, 2.7); }
      for (const [t, d] of [[0.1, 88.4], [0.55, 88.4], [0.3, 98.8], [0.8, 98.8]]) if (this.rnd() < 0.7) { const p = at(i + t, d); this.boxAt(p[0], -p[1], 4.4, 1.4, 1.9, yaw, cars[Math.floor(this.rnd() * 5)]); }
      if (o.lots) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) if (this.rnd() < 0.62) { const p = at(i + k * 0.25, 114 + r * 9); this.boxAt(p[0], -p[1], 1.9, 1.4, 4.4, yaw, cars[Math.floor(this.rnd() * 5)]); }
    }
    if (o.lots) strip(108, 150, 0.04, 0x77797a);
  }

  /** 図面の円周に沿って、n 等分した所ごとに置く */
  along(from: number, to: number, d: PlanSpan, n: number, put: (a: P3, b: P3, i: number) => void) {
    const loop = planLoop(this.spec, this.look);
    const [l0, l1] = [lenAtDeg(loop, from), lenAtDeg(loop, to)];
    const p = (t: number): P3 => {
      const w = spotAt(loop, l0 + (l1 - l0) * t);
      const q = behind(w, spanAt(d, t, w));
      return [q.x, 0, q.z];
    };
    for (let i = 0; i < n; i++) put(p(i / n), p((i + 1) / n), i);
  }

  /** 円周に沿った縦の面 */
  hoop(from: number, to: number, d: PlanSpan, y0: number, y1: number, color: number, skin: Skin = 'PLAIN') {
    let u = 0;
    this.along(from, to, d, Math.max(3, Math.round(Math.abs(to - from) / 2.5)), (a, b) => { u = this.wall([a[0], a[2]], [b[0], b[2]], y0, y1, color, skin, u); });
  }

  /** 屋根の前縁に並ぶ照明の列 */
  lampRow(from: number, to: number, d: PlanSpan, y: number, rows = 2, w = 1.5) {
    this.along(from, to, d, Math.max(2, Math.round(Math.abs(to - from) / 1.6)), (a, b) => {
      const mid: P3 = [(a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2];
      this.lampAt(mid, w, rows * 0.8, Math.atan2(-mid[0], -40 - mid[2]));
    });
  }

  /** 得点板の面にそろえた座標。x＝板の中央から右へ m、y＝高さ m、z＝手前へ m */
  onBoard() {
    const o = this.look.board;
    const deg = o.deg ?? 0;
    const p = this.at(deg, fenceDistance(this.spec, Math.max(-45, Math.min(45, deg)) * RAD) + (o.back ?? 20));
    const [c, s] = [Math.cos(-deg * RAD), Math.sin(-deg * RAD)];
    return { yaw: -deg * RAD, at: (x: number, y: number, z = 0): P3 => [p[0] + x * c + z * s, y, p[2] - x * s + z * c] };
  }

  /** 測量で位置・横幅・上下の高さを読んだ照明。[本塁から見た方角, 距離 m, 横幅 m, 灯の下端 m, 上端 m] の並び。
   *  foot＝柱の足もとの高さ、posts＝柱の数。style：POSTS＝細い柱を並べた架台、LATTICE＝三角の骨組みの塔、MAST＝1本柱 */
  banks(list: [number, number, number, number, number][], o: { color: number; foot?: number; posts?: number; style?: 'POSTS' | 'LATTICE' | 'MAST'; thick?: number }) {
    const { color, foot = 0, posts = 3, style = 'POSTS', thick = 0.55 } = o;
    for (const [deg, r, w, y0, y1] of list) {
      const p = this.at(deg, r);
      const yaw = Math.atan2(-p[0], -40 - p[2]);
      const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
      const at = (lx: number, y: number, lz = 0): P3 => [p[0] + lx * c + lz * s, y, p[2] - lx * s + lz * c];
      if (style === 'MAST') this.beam(at(0, foot, -0.6), at(0, y1 - 0.5, -0.6), thick, color);
      else if (style === 'POSTS') {
        for (let i = 0; i < posts; i++) { const x = posts === 1 ? 0 : (i / (posts - 1) - 0.5) * w * 0.86; this.beam(at(x, foot, -0.6), at(x, y1, -0.6), thick, color); }
        for (const y of [y0 - 0.5, (y0 + y1) / 2]) this.beam(at(-w / 2, y, -0.5), at(w / 2, y, -0.5), 0.3, color);
        if (y0 - foot > 9) this.beam(at(-w * 0.43, foot + (y0 - foot) * 0.55, -0.6), at(w * 0.43, foot + (y0 - foot) * 0.55, -0.6), 0.35, color);
      } else {
        const g = Math.min(2.2, w * 0.3);
        const n = Math.max(2, Math.round((y0 - foot) / 3.6));
        for (const x of [-g, g]) for (const z of [-0.6, -2.4]) this.beam(at(x, foot, z), at(x, y1, z), 0.32, color);
        for (let i = 0; i < n; i++) {
          const [a, b] = [foot + ((y0 - foot) * i) / n, foot + ((y0 - foot) * (i + 1)) / n];
          this.beam(at(-g, a, -0.6), at(g, b, -0.6), 0.2, color); this.beam(at(g, a, -0.6), at(-g, b, -0.6), 0.2, color); this.beam(at(-g, b, -0.6), at(g, b, -0.6), 0.2, color);
        }
        this.beam(at(-w / 2, y0 - 0.4, -0.5), at(w / 2, y0 - 0.4, -0.5), 0.35, color);
      }
      this.mesh().box(at(0, y0 - 0.55, 0.7), w, 0.16, 1.1, yaw, color);
      this.lampAt(at(0, y0), w, y1 - y0, yaw, color);
    }
  }

  /** 客席や屋根に沿って、ひと続きに長くのびる照明の列。from〜to＝客席の方角、d＝壁からの奥行き */
  lampRail(from: number, to: number, d: PlanSpan, y0: number, y1: number, o: { color: number; foot?: number; every?: number; thick?: number }) {
    const every = o.every ?? 2;
    let n = 0;
    this.along(from, to, d, 24, (a, b) => { n += Math.hypot(b[0] - a[0], b[2] - a[2]); });
    this.along(from, to, d, Math.max(2, Math.round(n / 6)), (a, b, i) => {
      const [x, z] = [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2];
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      let yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
      if (Math.sin(yaw) * -x + Math.cos(yaw) * (-40 - z) < 0) yaw += Math.PI;
      this.lampAt([x, y0, z], len + 0.1, y1 - y0, yaw, o.color);
      if (i % every === 0 && o.foot !== undefined) this.beam([a[0], o.foot, a[2]], [a[0], y1, a[2]], o.thick ?? 0.5, o.color);
    });
  }

  /** 外野の壁に沿った帯の面。奥行き d0・高さ y0 の線から、d1・y1 の線まで張る（d0＝d1 なら立った面） */
  strip(from: number, to: number, [d0, y0]: [number, number], [d1, y1]: [number, number], color: number | ((i: number) => number), step = 2) {
    const n = Math.max(1, Math.round((to - from) / step));
    for (let i = 0; i < n; i++) {
      const [g, h] = [from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n];
      this.mesh().quad(this.ring(g, d0, y0), this.ring(h, d0, y0), this.ring(h, d1, y1), this.ring(g, d1, y1), typeof color === 'number' ? color : color(i));
    }
  }

  /** 測量した屋根の前のふちに沿って並ぶ灯。up＝ふちからの高さ */
  eaves(up: number, h: number, color: number, out = 0.4) {
    for (const r of this.look.plan?.roofs ?? []) if (r.survey) this.lampRail(r.from, r.to, { rows: r.survey, col: 1, add: -out }, r.y0 + up, r.y0 + up + h, { color, foot: r.y0, every: 2, thick: 0.25 });
  }

  /** 灯の箱。白い灯を格子に並べる */
  lampAt(p: P3, w: number, h: number, yaw: number, frame = 0x30363b) {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const at = (lx: number, y: number, lz: number): P3 => [p[0] + lx * c + lz * s, p[1] + y, p[2] - lx * s + lz * c];
    this.mesh().box(p, w, h, 0.35, yaw, frame);
    const [nx, ny] = [Math.max(1, Math.round(w / 0.95)), Math.max(1, Math.round(h / 0.95))];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const [x, y] = [(w * (i + 0.5)) / nx - w / 2, (h * (j + 0.5)) / ny];
      this.flat.quad(at(x - 0.33, y - 0.33, 0.2), at(x + 0.33, y - 0.33, 0.2), at(x + 0.33, y + 0.33, 0.2), at(x - 0.33, y + 0.33, 0.2), 0xf4f7fa);
    }
  }

  /** 独立して立つ照明塔。style：MAST＝1本柱、TWIN＝2本柱、LATTICE＝鉄骨 */
  lightTower(deg: number, r: number, y0: number, h: number, w: number, tall: number, color: number, style: 'MAST' | 'TWIN' | 'LATTICE' = 'MAST') {
    const p = this.at(deg, r);
    const yaw = Math.atan2(-p[0], -40 - p[2]);
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const at = (lx: number, y: number, lz = 0): P3 => [p[0] + lx * c + lz * s, y, p[2] - lx * s + lz * c];
    if (style === 'MAST') this.beam(at(0, y0), at(0, h), 1, color);
    else {
      const g = style === 'TWIN' ? w * 0.3 : 1.7;
      for (const x of [-g, g]) this.beam(at(x, y0), at(x, h), style === 'TWIN' ? 0.6 : 0.36, color);
      const n = Math.max(2, Math.round((h - y0) / 4));
      for (let i = 0; i < n; i++) {
        const [a, b] = [y0 + ((h - y0) * i) / n, y0 + ((h - y0) * (i + 1)) / n];
        this.beam(at(-g, a), at(g, a), 0.22, color);
        if (style === 'LATTICE') { this.beam(at(-g, a), at(g, b), 0.18, color); this.beam(at(g, a), at(-g, b), 0.18, color); }
      }
    }
    this.lampAt(at(0, h - 0.2, 0.5), w, tall, yaw);
  }

  // --- 画面 -------------------------------------------------------------------
  /** 実物の映像装置の位置に置く、色だけの画面と枠 */
  screen(deg: number, r: number, y: number, w: number, h: number, o: { turn?: number; frame?: number; colors?: number[] } = {}) {
    const [x, , z] = this.at(deg, r);
    const yaw = -deg * RAD + (o.turn ?? 0) * RAD;
    this.mesh().box([x, y - 0.4, z], w + 0.9, h + 0.8, 1.1, yaw, o.frame ?? 0x23282d);
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const at = (lx: number, ly: number): P3 => [x + lx * c + 0.6 * s, y + ly, z - lx * s + 0.6 * c];
    const list = o.colors ?? [0x15305c, 0x1c4276, 0x15305c];
    // 文字や図柄のない、色の面の映像
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = Math.max(64, Math.round((256 * h) / w));
    const [g, H] = [canvas.getContext('2d', CPU_CANVAS)!, canvas.height];
    const css = (v: number) => `#${v.toString(16).padStart(6, '0')}`;
    const fill = g.createLinearGradient(0, 0, 256, H);
    [...new Set(list)].forEach((v, i, all) => fill.addColorStop(all.length < 2 ? 0 : i / (all.length - 1), css(v)));
    g.fillStyle = fill;
    g.fillRect(0, 0, 256, H);
    for (let i = -3; i < 9; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.13)';
      g.beginPath();
      g.moveTo(i * 40, H);
      g.lineTo(i * 40 + 34, H);
      g.lineTo(i * 40 + 34 + H * 0.6, 0);
      g.lineTo(i * 40 + H * 0.6, 0);
      g.fill();
    }
    g.fillStyle = 'rgba(5,9,15,0.62)';
    g.fillRect(0, H * 0.8, 256, H * 0.2);
    g.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 6; i++) g.fillRect(14 + i * 40, H * 0.87, 26, H * 0.055);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const face = new Mesher();
    face.quad(at(-w / 2, 0), at(w / 2, 0), at(w / 2, h), at(-w / 2, h), 0xffffff, [0, 0, 1, 1]);
    this.g.add(face.build(tex, true));
  }

  /** 得点を描く面。painters に加え、試合の経過で描きかえる */
  livePlane(p: P3, yaw: number, w: number, h: number, paint: (c: CanvasRenderingContext2D, H: number, d: Parameters<ScoreboardPainter>[0]) => void, name?: string) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024 * this.scale;
    canvas.height = Math.round((canvas.width * h) / w);
    const c = canvas.getContext('2d', CPU_CANVAS)!;
    c.scale(this.scale, this.scale);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const run: ScoreboardPainter = (d) => { paint(c, canvas.height / this.scale, d); tex.needsUpdate = true; };
    run(null);
    this.painters.push(run);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    mesh.position.set(p[0], p[1] + h / 2, p[2]);
    mesh.rotation.y = yaw;
    if (name) mesh.name = name;
    this.g.add(mesh);
  }

  /** 本塁から塀までの距離 m（度で指定） */
  fence(deg: number) { return fenceDistance(this.spec, deg * RAD); }

  /** 左翼の塀に組み込まれた手動の得点板 */
  wallBoard(deg: number, y: number, w: number, h: number) {
    const phi = deg * RAD;
    const at = (a: number) => { const r = fenceDistance(this.spec, a) - 0.14; return [r * Math.sin(a), -r * Math.cos(a)]; };
    const [a, b] = [at(phi - 0.004), at(phi + 0.004)];
    const [x, z] = at(phi);
    this.livePlane([x, y, z], Math.atan2(-(b[1] - a[1]), b[0] - a[0]), w, h, paintWallBoard);
  }

  // --- 木 ---------------------------------------------------------------------
  tree(x: number, z: number, h: number, r: number, o: { hue?: number; light?: number; y?: number; cone?: boolean } = {}) {
    const y = o.y ?? 0;
    if (o.cone) {
      this.drum(x, z, 0.25, 0.2, y, y + h * 0.2, 0x5b4a3a, 5);
      for (let i = 0; i < 4; i++) this.drum(x, z, r * (1 - i * 0.22), r * (0.35 - i * 0.1), y + h * (0.12 + i * 0.22), y + h * (0.4 + i * 0.2), this.shade(0x2e5138, 0.9 + i * 0.07), 8);
      return;
    }
    this.beam([x, y, z], [x, y + h * 0.55, z], Math.max(0.3, r * 0.14), 0x5b4a3a);
    this.leaves.push({ x, y: y + h - r * 0.75, z, w: r, h: r * 0.85, hue: o.hue ?? 0.27 + this.rnd() * 0.05, light: o.light ?? 0.22 + this.rnd() * 0.08 });
  }

  /** 方角と距離の範囲に木を散らす */
  grove(from: number, to: number, r0: number, r1: number, n: number, h: [number, number] = [7, 12], o: { cone?: boolean; hue?: number; light?: number } = {}) {
    for (let i = 0; i < n; i++) {
      const [x, , z] = this.at(from + (to - from) * this.rnd(), r0 + (r1 - r0) * Math.sqrt(this.rnd()));
      const t = h[0] + (h[1] - h[0]) * this.rnd();
      this.tree(x, z, t, t * (o.cone ? 0.26 : 0.36), o);
    }
  }

  /** 外野の裏の通り。両側に並木、車道に車 */
  avenue(from: number, to: number, r: number, o: { palms?: boolean; w?: number } = {}) {
    const w = o.w ?? 13;
    const n = Math.max(6, Math.round((r * (to - from) * Math.PI) / 180 / 12));
    const pts = Array.from({ length: n + 1 }, (_, i) => this.at(from + ((to - from) * i) / n, r));
    this.path(pts.map(([x, , z]): [number, number] => [x, -z]), w + 9, 0xb1ada2, 0.024);
    this.path(pts.map(([x, , z]): [number, number] => [x, -z]), w, 0x62666b, 0.045);
    pts.forEach((_, i) => {
      const deg = from + ((to - from) * i) / n;
      for (const s of [-1, 1]) {
        const [tx, , tz] = this.at(deg, r + s * (w / 2 + 2.6));
        if (o.palms) this.palm(tx, tz, 9 + this.rnd() * 3);
        else { const h = 6.5 + this.rnd() * 2.5; this.tree(tx, tz, h, h * 0.36); }
        if (this.rnd() < 0.75) { const [cx, , cz] = this.at(deg + 1.6, r + s * 3); this.boxAt(cx, cz, 4.4, 1.4, 1.9, (-deg * Math.PI) / 180, [0xd9dcde, 0x2a2e33, 0x9a2329, 0x2d4778, 0x9a9fa3][Math.floor(this.rnd() * 5)]); }
      }
    });
  }

  palm(x: number, z: number, h: number, y = 0) {
    const lean = (this.rnd() - 0.5) * 1.2;
    this.beam([x, y, z], [x + lean, y + h, z], 0.42, 0x8c7a62);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + this.rnd() * 0.4;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const p = (d: number, dy: number, w: number): P3 => [x + lean + c * d - s * w, y + h + dy, z + s * d + c * w];
      this.mesh().quad(p(0, 0, -0.2), p(0, 0, 0.2), p(1.9, 0.55, 0.42), p(1.9, 0.55, -0.42), 0x55773a);
      this.mesh().quad(p(1.9, 0.55, -0.42), p(1.9, 0.55, 0.42), p(3.5, -0.9, 0.1), p(3.5, -0.9, -0.1), 0x4b6b34);
    }
  }

  // --- 大きな屋根 -------------------------------------------------------------
  /**
   * 開閉式の屋根の1枚。corners＝[右翼側へ, 中堅側へ] の四隅（a→b が手前、c→d が奥）、y＝4隅の高さ、crown＝中央の盛り上がり。
   * 下から見た面だけを描くので、上空からは中が見える。solid なら上からも見える
   */
  roofPanel(corners: [[number, number], [number, number], [number, number], [number, number]], y: [number, number, number, number], crown: number, color: number, o: { truss?: number; solid?: number; bays?: number; thick?: number } = {}) {
    const [a, b, c, d] = corners;
    const mix = (p: number, q: number, t: number) => p + (q - p) * t;
    const at = (u: number, v: number, dy = 0): P3 => {
      const x = mix(mix(a[0], b[0], u), mix(d[0], c[0], u), v);
      const n = mix(mix(a[1], b[1], u), mix(d[1], c[1], u), v);
      return [x, mix(mix(y[0], y[1], u), mix(y[3], y[2], u), v) + crown * (1 - (2 * u - 1) ** 2) + dy, -n];
    };
    const [nu, nv] = [16, o.bays ?? 5];
    const under = new Mesher();
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const [u0, u1, v0, v1] = [i / nu, (i + 1) / nu, j / nv, (j + 1) / nv];
      // 下向きの面
      under.quad(at(u0, v1), at(u1, v1), at(u1, v0), at(u0, v0), this.shade(color, (i + j) % 2 ? 0.97 : 1));
      if (o.solid !== undefined) this.mesh().quad(at(u0, v0, o.thick ?? 1.2), at(u1, v0, o.thick ?? 1.2), at(u1, v1, o.thick ?? 1.2), at(u0, v1, o.thick ?? 1.2), o.solid);
    }
    // 手前と奥の端の、壁の上から屋根までのすき間をふさぐ
    if (o.solid === undefined && crown > 0) for (let i = 0; i < nu; i++) {
      const [u0, u1] = [i / nu, (i + 1) / nu];
      const low = (p: P3, i0: number): P3 => [p[0], i0 - 0.6, p[2]];
      under.quad(low(at(u0, 1), Math.min(y[3], y[2])), low(at(u1, 1), Math.min(y[3], y[2])), at(u1, 1), at(u0, 1), this.shade(color, 0.86));
      under.quad(low(at(u1, 0), Math.min(y[0], y[1])), low(at(u0, 0), Math.min(y[0], y[1])), at(u0, 0), at(u1, 0), this.shade(color, 0.86));
    }
    const mesh = under.build(undefined, true);
    (mesh.material as THREE.MeshBasicMaterial).side = o.solid === undefined ? THREE.FrontSide : THREE.DoubleSide;
    this.g.add(mesh);
    if (o.solid !== undefined) for (const v of [0, 1]) for (let i = 0; i < nu; i++) this.mesh().quad(at(i / nu, v), at((i + 1) / nu, v), at((i + 1) / nu, v, o.thick ?? 1.2), at(i / nu, v, o.thick ?? 1.2), o.solid);
    if (o.truss === undefined) return;
    // 桁行きの鉄骨。上弦は屋根、下弦は 4m 下
    const deep = 4;
    for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) {
      const [u0, u1, v] = [i / nu, (i + 1) / nu, j / nv];
      this.beam(at(u0, v, -deep), at(u1, v, -deep), 0.5, o.truss);
      this.beam(at(u0, v, -0.2), at((u0 + u1) / 2, v, -deep), 0.28, o.truss);
      this.beam(at((u0 + u1) / 2, v, -deep), at(u1, v, -0.2), 0.28, o.truss);
    }
  }

  finish() {
    const add = (o: THREE.Object3D, name: string) => { o.name = name; this.g.add(o); };
    for (const [skin, k] of this.skins) add(k.build(skin === 'PLAIN' ? undefined : skinTexture(skin)), `mlb-${skin}`);
    for (const [skin, k] of this.inner) {
      const mesh = k.build(skin === 'PLAIN' ? undefined : skinTexture(skin));
      (mesh.material as THREE.MeshLambertMaterial).side = THREE.FrontSide;
      add(mesh, `mlb-in-${skin}`);
    }
    add(this.flat.build(undefined, true), 'mlb-flat');
    if (!this.leaves.length) return;
    const crown = new THREE.IcosahedronGeometry(1, 2);
    const v = crown.getAttribute('position');
    for (let i = 0; i < v.count; i++) {
      const [x, y, z] = [v.getX(i), v.getY(i), v.getZ(i)];
      const k = 0.84 + 0.2 * Math.sin(x * 5 + y * 3) * Math.cos(z * 6 - y * 4) + 0.08 * Math.sin(x * 13 + z * 11);
      v.setXYZ(i, x * k, y * k, z * k);
    }
    crown.computeVertexNormals();
    const trees = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial(), this.leaves.length);
    const [mat, c] = [new THREE.Matrix4(), new THREE.Color()];
    this.leaves.forEach((t, i) => {
      trees.setMatrixAt(i, mat.makeScale(t.w, t.h, t.w).setPosition(t.x, t.y, t.z));
      trees.setColorAt(i, c.setHSL(t.hue, 0.34, t.light));
    });
    trees.frustumCulled = false;
    add(trees, 'mlb-trees');
  }
}

/** 得点板の本体（位置と大きさは look.board）と、その球場だけの物を置く */
export function buildPark(g: THREE.Group, park: MlbPark, scale: number, faceName: string): ScoreboardPainter {
  const { spec, look } = park;
  const o = look.board;
  const tint = `#${(o.lineups ?? 0x1b3a6b).toString(16).padStart(6, '0')}`;
  const b = new ParkBuilder(g, spec, look, tint, scale);
  const [w, h, y] = [o.width, o.h ?? 12, o.y ?? spec.fenceHeight + 6];
  const deg = o.deg ?? 0;
  const r = fenceDistance(spec, Math.max(-45, Math.min(45, deg)) * RAD) + (o.back ?? 20);
  const yaw = -deg * RAD + (o.twin?.deg ?? 0) * RAD;
  const p = b.at(deg, r);
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const local = (lx: number, ly: number, lz: number): P3 => [p[0] + lx * c + lz * s, ly, p[2] - lx * s + lz * c];
  const rim = o.rim ?? o.color;
  b.mesh().box(local(0, y - 0.6, 0), w + 1.4, h + 1.2, 1.8, yaw, o.color);
  for (const yy of [y - 0.6, y + h]) b.mesh().box(local(0, yy, 0.98), w + 1.4, 0.6, 0.3, yaw, rim);
  for (const q of [-1, 1]) b.mesh().box(local(q * (w / 2 + 0.35), y - 0.6, 0.98), 0.7, h + 1.2, 0.3, yaw, rim);
  if (o.foot) b.mesh().box(local(0, 0, -0.2), o.foot.w, y - 0.5, 1.6, yaw, o.foot.color);
  if (o.legs) for (const q of [-0.42, -0.14, 0.14, 0.42]) {
    b.beam(local(w * q, 0, -0.5), local(w * q, y, -0.5), 0.9, 0x8d9398);
    b.beam(local(w * q, y + h * 0.7, -1), local(w * q, 0, -5), 0.4, 0x8d9398);
  }
  if (o.truss !== undefined) {
    // 奥行きのある鉄骨の骨組み。前後2列の柱と、筋かい・横のはり
    const n = Math.max(3, Math.round(w / 8));
    const rows = Math.max(1, Math.round(y / 7));
    const X = (i: number) => (i / n - 0.5) * (w - 1);
    for (let i = 0; i <= n; i++) {
      for (const z of [-0.4, -4.2]) b.beam(local(X(i), 0, z), local(X(i), z < -1 ? y + h * 0.9 : y, z), 0.7, o.truss);
      for (let k = 0; k <= rows; k++) b.beam(local(X(i), (y * k) / rows, -0.4), local(X(i), (y * k) / rows, -4.2), 0.35, o.truss);
    }
    for (let k = 0; k < rows; k++) {
      const [y0, y1] = [(y * k) / rows, (y * (k + 1)) / rows];
      b.beam(local(X(0), y1 - 0.4, -0.4), local(X(n), y1 - 0.4, -0.4), 0.5, o.truss);
      for (let i = 0; i < n; i++) { const up = (i + k) % 2 === 0; b.beam(local(X(i), up ? y0 : y1, -0.4), local(X(i + 1), up ? y1 : y0, -0.4), 0.3, o.truss); }
    }
  }
  b.livePlane(local(0, y, 0.96), yaw, w, h, (ctx, H, d) => (park.face === 'WRIGLEY' ? paintHand(ctx, H, d) : paintLed(ctx, H, tint, d)), faceName);
  park.build?.(b);
  if (park.apron !== false) b.apron(park.apron);
  b.finish();
  return (d) => b.painters.forEach((run) => run(d));
}
