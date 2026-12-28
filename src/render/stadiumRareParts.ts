import * as THREE from 'three';
import { canvasTexture, Mesher, type P3 } from './meshKit';
import { behind, lenAtDeg, planLoop, spotAt } from './planShape';
import { computeStadiumBoundaryMetrics, fenceDistance, type StadiumSpec } from './stadium';
import type { StadiumLook } from './stadiumLookKit';

/** レア球場だけにある建物。打球と選手が触れるものは含まない */
const css = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k).getStyle();

/** 石積みの目地と雨だれ。step＝石の高さ px */
function paintStone(c: CanvasRenderingContext2D, w: number, h: number, base: number, step: number) {
  const noise = (i: number) => { const v = Math.sin(i * 127.1) * 43758.5453; return v - Math.floor(v); };
  c.fillStyle = css(base, 0.62);
  c.fillRect(0, 0, w, h);
  const wide = w / Math.round(w / (step * 1.9));
  for (let y = 0, r = 0; y < h; y += step, r++) for (let x = -wide, i = 0; x < w; x += wide, i++) {
    // 左右の端がつながるよう、段ごとに半分ずらす
    const n = noise(r * 57 + (i % Math.round(w / wide)) + 3);
    c.fillStyle = css(base, 0.84 + n * 0.3);
    c.fillRect(x + (r % 2) * wide * 0.5 + 1.5, y + 1.5, wide - 3, step - 3);
  }
  for (let i = 0; i < 46; i++) {
    const x = noise(i + 900) * w;
    const g = c.createLinearGradient(0, 0, 0, h * (0.3 + noise(i + 300) * 0.7));
    g.addColorStop(0, `rgba(18,20,18,${0.12 + noise(i) * 0.2})`);
    g.addColorStop(1, 'rgba(18,20,18,0)');
    c.fillStyle = g;
    c.fillRect(x, 0, 5 + noise(i + 60) * 26, h);
  }
}

function paintBars(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, bars: number) {
  c.fillStyle = '#a19e93';
  c.fillRect(x - 5, y - 5, w + 10, h + 10);
  c.fillStyle = '#0d1012';
  c.fillRect(x, y, w, h);
  c.fillStyle = '#565d60';
  for (let i = 1; i <= bars; i++) c.fillRect(x + (w * i) / (bars + 1) - 1.6, y, 3.2, h);
  c.fillRect(x, y + h * 0.5 - 2, w, 4);
}

/** 牢獄球場の、高さ20mの外野の壁。石積みに鉄格子の窓が2段、足もとは黒い緩衝材。1枚＝横およそ14m */
export function prisonWallTexture(padColor: number): THREE.CanvasTexture {
  const tex = canvasTexture(716, 1024, (c) => {
    paintStone(c, 716, 1024, 0x74736c, 46);
    c.fillStyle = css(0x74736c, 1.2);
    for (const y of [0, 235, 590]) c.fillRect(0, y, 716, 16);
    c.fillStyle = 'rgba(0,0,0,0.4)';
    for (const y of [16, 251, 606]) c.fillRect(0, y, 716, 9);
    for (const y of [300, 660]) for (const x of [70, 310, 550]) paintBars(c, x, y, 92, 104, 5);
    // コンクリートで塞いだ跡
    c.fillStyle = css(0x9a988e, 1);
    c.fillRect(190, 420, 96, 118);
    c.fillStyle = css(padColor, 1.25);
    c.fillRect(0, 906, 716, 118);
    c.fillStyle = css(padColor, 0.6);
    for (let x = 0; x < 716; x += 89.5) c.fillRect(x, 906, 4, 118);
    c.fillStyle = css(padColor, 2.1);
    c.fillRect(0, 903, 716, 6);
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

interface Ctx { g: THREE.Group; m: Mesher; spec: StadiumSpec; /** 壁の上の方角 deg（グラウンドの中心から）で、奥行き d の点 */ at: (deg: number, d: number, y: number) => P3 }

/** 壁に沿って曲がる、厚みのある建物。絵は横 tile m で1枚 */
function curvedBlock({ g, at, m }: Ctx, from: number, to: number, d0: number, d1: number, y0: number, y1: number, tex: THREE.Texture, tile: number, roof: number, lip = 1) {
  const face = new Mesher();
  const n = Math.max(4, Math.round(Math.abs(to - from) / 3));
  let run = 0;
  const q = (i: number, d: number, y: number) => at(from + ((to - from) * i) / n, d, y);
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [q(i, d0, y0), q(i + 1, d0, y0), q(i, d1, 0), q(i + 1, d1, 0)];
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]) / tile;
    face.quad(a, b, q(i + 1, d0, y1), q(i, d0, y1), 0xffffff, [run, y0 / y1, run + len, 1]);
    face.quad(c, d, q(i + 1, d1, y1), q(i, d1, y1), 0xe4e4e4, [run, 0, run + len, 1]);
    m.quad(q(i, d0, y1), q(i + 1, d0, y1), q(i + 1, d1, y1), q(i, d1, y1), roof);
    m.beam(q(i, d0, y1 + lip / 2), q(i + 1, d0, y1 + lip / 2), lip, roof);
    run += len;
  }
  for (const i of [0, n]) face.quad(q(i, d0, y0), q(i, d1, y0), q(i, d1, y1), q(i, d0, y1), 0xd2d2d2, [0, y0 / y1, (d1 - d0) / tile, 1]);
  tex.wrapS = THREE.RepeatWrapping;
  g.add(face.build(tex));
}

/** 監視塔：石の胴、張り出した見張り台、窓、探照灯、屋根 */
function watchtower(m: Mesher, [x, , z]: P3, h: number, yaw: number, stone: number) {
  m.box([x, 0, z], 7, h, 7, yaw, stone, 5.6);
  for (let y = 5; y < h - 4; y += 6) m.box([x, y, z], 1, 1.8, 7.1, yaw, 0x14181a);
  m.box([x, h, z], 6, 1.4, 6, yaw, 0x55564f, 9.4);
  m.box([x, h + 1.4, z], 8.2, 1, 8.2, yaw, 0x5b5d58);
  m.box([x, h + 2.4, z], 6.6, 1.9, 6.6, yaw, 0x1a2226);
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const p = (lx: number, y: number, lz: number): P3 => [x + lx * c + lz * s, y, z - lx * s + lz * c];
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    m.beam(p(a * 3.3, h + 2.4, b * 3.3), p(a * 3.3, h + 4.4, b * 3.3), 0.4, 0x5b5d58);
    m.beam(p(a * 4.5, h + 1.4, b * 4.5), p(a * 4.5, h + 3, b * 4.5), 0.14, 0x2d3235);
  }
  for (const t of [2.2, 2.95]) for (const [a, b] of [[[-4.5, -4.5], [4.5, -4.5]], [[4.5, -4.5], [4.5, 4.5]], [[4.5, 4.5], [-4.5, 4.5]], [[-4.5, 4.5], [-4.5, -4.5]]]) {
    m.beam(p(a[0], h + t, a[1]), p(b[0], h + t, b[1]), 0.12, 0x2d3235);
  }
  m.box([x, h + 4.3, z], 9, 2.6, 9, yaw, 0x3b4043, 1.4);
  // 探照灯
  for (const a of [-2.6, 2.6]) {
    m.beam(p(a, h + 2.4, 4.6), p(a, h + 3.5, 4.6), 0.2, 0x2d3235);
    m.beam(p(a, h + 3.8, 4), p(a, h + 3.5, 5.3), 1.3, 0x2d3235);
    m.beam(p(a, h + 3.5, 5.3), p(a, h + 3.47, 5.42), 1.1, 0xfff6d2);
  }
}

function prison(ctx: Ctx) {
  const { g, m, spec, at } = ctx;
  const cells = canvasTexture(1024, 1024, (c) => {
    paintStone(c, 1024, 1024, 0x7e7c73, 38);
    // 5階ぶんの房と、階ごとの鉄の通路
    for (let f = 0; f < 5; f++) {
      const y = 70 + f * 186;
      for (let i = 0; i < 6; i++) paintBars(c, 46 + i * 171, y, 80, 96, 5);
      c.fillStyle = '#2a2f32';
      c.fillRect(0, y + 122, 1024, 9);
      c.fillRect(0, y + 88, 1024, 4);
      for (let x = 0; x < 1024; x += 24) c.fillRect(x, y + 88, 3, 38);
      c.fillStyle = 'rgba(0,0,0,0.32)';
      c.fillRect(0, y + 131, 1024, 14);
    }
  });
  // 客席の後ろを囲む獄舎。本塁の後ろは一段高い本棟
  curvedBlock(ctx, 102, 146, 17.6, 31, 0, 24, cells, 24, 0x4b4e4d);
  curvedBlock(ctx, 214, 258, 17.6, 31, 0, 24, cells, 24, 0x4b4e4d);
  curvedBlock(ctx, 146, 214, 17.4, 36, 0, 31, cells, 27, 0x4b4e4d);
  // 高い壁の裏の獄舎。得点板の左右に頭が見える
  curvedBlock(ctx, 24, 66, 21, 37, 0, 33, cells, 26, 0x4b4e4d);
  curvedBlock(ctx, -66, -24, 21, 37, 0, 33, cells, 26, 0x4b4e4d);
  const wall = canvasTexture(1024, 1024, (c) => paintStone(c, 1024, 1024, 0x74736c, 46));
  wall.wrapS = THREE.RepeatWrapping;
  // 20mの壁の外側
  const outer = new Mesher();
  for (let deg = -104; deg < 104; deg += 4) outer.quad(at(deg, 9.3, 0), at(deg + 4, 9.3, 0), at(deg + 4, 9.3, 21), at(deg, 9.3, 21), 0xffffff, [0, 0, 0.4, 1]);
  // ポールの脇で、壁の高さの差をふさぐ袖壁
  for (const s of [-1, 1]) outer.quad(at(s * 103.4, 0.1, 0), at(s * 103.4, 10, 0), at(s * 103.4, 10, 22), at(s * 103.4, 0.1, 22), 0xffffff, [0, 0, 0.45, 1]);
  g.add(outer.build(wall));
  // 壁を支える控え柱と、歩廊の後ろに渡した有刺鉄線
  const bm = computeStadiumBoundaryMetrics(spec);
  for (let i = 0; i <= 12; i++) {
    const phi = bm.outfieldMinPhi + ((bm.outfieldMaxPhi - bm.outfieldMinPhi) * i) / 12;
    if (Math.abs(phi) > Math.PI / 4 - 0.02) continue;
    const r = fenceDistance(spec, phi);
    const p = (y: number): P3 => [(r + 0.35) * Math.sin(phi), y, -(r + 0.35) * Math.cos(phi)];
    m.beam(p(0), p(19.9), 1, 0x5a5b56);
  }
  const step = 2;
  for (let deg = -102; deg < 102; deg += step) {
    if (Math.abs(deg + 1) < 16) continue;
    const y = 25.4;
    m.beam(at(deg, 9, 24), at(deg, 9.6, 26.8), 0.12, 0x3b4043);
    for (const k of [0, 0.6, 1.2]) m.beam(at(deg, 9.1 + k * 0.3, y + k), at(deg + step, 9.1 + k * 0.3, y + k), 0.05, 0x9aa0a2);
    // らせんに巻いた鉄線
    for (let i = 0; i < 6; i++) {
      const c = (k: number): P3 => at(deg + (step * k) / 6, 9.4 + 0.45 * Math.cos(k * 2.1), 27.1 + 0.45 * Math.sin(k * 2.1));
      m.beam(c(i), c(i + 1), 0.05, 0xb4b9ba);
    }
  }
  const facing = ([x, , z]: P3) => Math.atan2(-x, -45 - z);
  for (const [deg, d, h] of [[-103, 13.5, 30], [103, 13.5, 30], [-20.5, 15.5, 34], [20.5, 15.5, 34], [-68, 15, 32], [68, 15, 32], [146, 34, 38], [214, 34, 38]]) {
    const p = at(deg, d, 0);
    watchtower(m, p, h, facing(p), 0x7a7970);
  }
  // 発電所の煙突と、正門の門楼
  const chimney = at(-40, 48, 0);
  for (let i = 0; i < 8; i++) m.box([chimney[0], i * 6.5, chimney[2]], 5.4 - i * 0.3, 6.5, 5.4 - i * 0.3, 0.4, i === 7 ? 0xb54a3a : 0x8d5b48);
  const gate = at(180, 50, 0);
  for (const s of [-1, 1]) m.box([s * 9, 0, gate[2]], 8, 17, 9, 0, 0x7a7970);
  m.box([0, 9, gate[2]], 12, 6, 8, 0, 0x6a6a64);
  for (let x = -4.5; x <= 4.5; x += 0.9) m.beam([x, 0, gate[2] + 2], [x, 9, gate[2] + 2], 0.18, 0x22272a);
}

function oval({ m, at }: Ctx) {
  // 屋根を吊る、外へ傾いた白いマストと綱
  for (let deg = 40; deg <= 320; deg += 20) {
    const [foot, top] = [at(deg, 43, 0), at(deg, 49, 52)];
    m.beam(foot, top, 1.3, 0xf3f5f5);
    for (const k of [-7, 0, 7]) m.beam(top, at(deg + k, 17, 36.4), 0.16, 0xd9dfe2);
    m.beam(top, at(deg, 60, 0), 0.22, 0xd9dfe2);
  }
  // 中堅の後ろの聖火台
  const p = at(-24, 30, 0);
  m.box(p, 5, 26, 5, 0.4, 0xe4e7e7, 2.6);
  m.box([p[0], 26, p[2]], 3, 2.6, 3, 0.4, 0xb98a3c, 7);
  m.box([p[0], 28.6, p[2]], 4.6, 4.5, 4.6, 0.8, 0xf08a35, 0.3);
}

function weird(ctx: Ctx) {
  const { m, at } = ctx;
  // 右翼のすぐ後ろにそびえる、窓の並ぶれんが倉庫
  const brick = canvasTexture(1024, 1024, (c) => {
    for (let y = 0; y < 1024; y += 8) for (let x = -22, i = 0; x < 1024; x += 22, i++) {
      const v = Math.sin((y * 3 + i) * 12.9) * 43758.5;
      c.fillStyle = css(0xa35c40, 0.82 + (v - Math.floor(v)) * 0.32);
      c.fillRect(x + ((y / 8) % 2) * 11, y, 20.5, 6.8);
    }
    for (let f = 0; f < 5; f++) for (let i = 0; i < 5; i++) {
      const [x, y] = [48 + i * 204.8, 74 + f * 190];
      c.fillStyle = '#d9cfb9';
      c.beginPath();
      c.moveTo(x - 9, y + 118);
      c.lineTo(x - 9, y + 20);
      c.quadraticCurveTo(x + 54, y - 34, x + 117, y + 20);
      c.lineTo(x + 117, y + 118);
      c.fill();
      c.fillStyle = (i * 3 + f * 5) % 7 === 2 ? '#c9b26d' : '#38505a';
      c.fillRect(x, y + 12, 108, 98);
      c.fillStyle = '#2c3a35';
      for (const q of [34, 70]) c.fillRect(x + q, y + 12, 4, 98);
      for (const q of [42, 76]) c.fillRect(x, y + q, 108, 4);
    }
    c.fillStyle = '#d9cfb9';
    for (const y of [0, 230, 610]) c.fillRect(0, y, 1024, 12);
  });
  curvedBlock(ctx, 24, 103, 17, 35, 0, 31, brick, 30, 0x5d5148, 1.2);
  // 屋上の木の水槽と、煙突
  for (const [deg, d] of [[42, 25], [84, 27]]) {
    const [x, , z] = at(deg, d, 0);
    for (const a of [-2, 2]) for (const b of [-2, 2]) m.beam([x + a, 31, z + b], [x + a * 0.8, 36, z + b * 0.8], 0.3, 0x3a3f42);
    for (const yaw of [0, Math.PI / 6, Math.PI / 3]) m.box([x, 36, z], 5, 5.5, 5, yaw, 0x8a6a48);
    m.box([x, 41.5, z], 6, 2.6, 6, 0.3, 0x5d5148, 0.4);
  }
  for (const [deg, h] of [[60, 58], [66, 50]]) {
    const [x, , z] = at(deg, 27, 0);
    for (let i = 0; i < 6; i++) m.box([x, (h * i) / 6, z], 4.4 - i * 0.3, h / 6, 4.4 - i * 0.3, 0.2, i === 5 ? 0xd9cfb9 : 0x9a5c42);
  }
  // 三塁側の客席の上に突き出た、色ちがいの小屋
  for (const [deg, w, h, color] of [[228, 9, 17, 0xd29a35], [246, 12, 21, 0x6d8f8b], [258, 7, 14, 0xb8493a]]) {
    const [x, , z] = at(deg, 22, 0);
    const yaw = Math.atan2(-x, -55 - z);
    m.box([x, 0, z], w, h, 7, yaw, color);
    m.box([x, h - 3.4, z], w - 1.2, 1.8, 7.2, yaw, 0x2b3a40);
    m.box([x, h, z], w + 1.4, 2.4, 8.4, yaw, 0x4d4a46, w * 0.3);
  }
}

function needle({ m, spec }: Ctx) {
  // 中堅の先に立つ、針のような展望塔
  const z0 = -(spec.center + 48);
  const n = 16;
  const pt = (r: number, y: number, k: number): P3 => [r * Math.sin((k / n) * Math.PI * 2), y, z0 + r * Math.cos((k / n) * Math.PI * 2)];
  const turn = (rows: [number, number, number][]) => {
    for (let i = 1; i < rows.length; i++) for (let k = 0; k < n; k++) {
      const [[r0, y0], [r1, y1, color]] = [rows[i - 1], rows[i]];
      m.quad(pt(r0, y0, k), pt(r0, y0, k + 1), pt(r1, y1, k + 1), pt(r1, y1, k), new THREE.Color(color).multiplyScalar(k % 2 ? 0.95 : 1).getHex());
    }
  };
  turn([[13, 0, 0], [13, 7, 0x9fc0cf], [10, 9, 0xe9eef0], [5.2, 20, 0xe9eef0], [3.6, 60, 0xdfe5e8], [3.2, 92, 0xe9eef0], [9.5, 97, 0xc7d0d5], [10.5, 99.5, 0x4d7f99], [10.5, 103, 0x4d7f99], [8, 106, 0xe9eef0], [2.4, 110, 0xe9eef0], [1.7, 128, 0xdfe5e8], [0.9, 146, 0xe9eef0], [0.05, 172, 0xd8584a]]);
  // 胴を伝う縦の筋と、根元から広がる3本の足
  for (let k = 0; k < n; k += 2) m.beam(pt(4.3, 30, k), pt(3.35, 92, k), 0.3, 0x7f97a4);
  for (const k of [0, n / 3, (n * 2) / 3]) m.beam(pt(20, 0, k), pt(4, 42, k), 1.5, 0xe9eef0);
}

const EXTRAS: Record<string, (c: Ctx) => void> = {
  '牢獄球場（監獄スタジアム）': prison, '縦長球場（オーバルスタジアム）': oval, 'ヘンテコ球場（極端左右非対称）': weird, '長細球場（ニードルスタジアム）': needle,
};

export function addRareParts(g: THREE.Group, spec: StadiumSpec, look: StadiumLook) {
  const make = EXTRAS[spec.name];
  if (!make || !look.plan) return;
  const loop = planLoop(spec, look);
  const m = new Mesher();
  make({ g, m, spec, at: (deg, d, y) => {
    const q = behind(spotAt(loop, lenAtDeg(loop, deg)), d);
    return [q.x, y, q.z];
  } });
  g.add(m.build());
}
