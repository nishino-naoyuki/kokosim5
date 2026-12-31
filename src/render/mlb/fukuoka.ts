import * as THREE from 'three';

import { canvasTexture, Mesher, seeded, type P3 } from '../meshKit';
import { paintLed } from './board';
import { K, park, type MlbPark } from './kit';
import type { ParkBuilder, Skin } from './parts';

/**
 * みずほPayPayドーム福岡。将来用の国内のプロ球場（球場ビューだけで使う）。
 *
 * 塀の距離と高さは公表値。建物の半径と高さは設計施工者の論文の平面図と断面図、向き・屋根の継ぎ目・まわりの建物は
 * 国土地理院の航空写真、客席・画面・照明の位置は2026年の内野席からの写真をもとに測った。広告・ロゴ・文字は入れない。
 */
const RAD = Math.PI / 180;
/** ドームの中心（本塁から中堅へ m） */
const CN = 48.7;
/** ドームの中心から見た方角 g（0＝中堅、＋＝右翼）と半径の点。[右翼側へ, 中堅側へ] */
const xn = (g: number, r: number): [number, number] => [r * Math.sin(g * RAD), CN + r * Math.cos(g * RAD)];
const pt = (g: number, r: number, y: number): P3 => { const [x, n] = xn(g, r); return [x, y, -n]; };
/** 航空写真の上の点（北が上、1m＝1.75画素）を、球場の向きへ直す */
const map = (px: number, py: number): [number, number] => {
  const [e, n] = [(px - 702) / 1.75, -(py - 718) / 1.75];
  return [-0.469 * e + 0.883 * n, -0.883 * e - 0.469 * n + 48];
};
const maps = (list: [number, number][]) => list.map(([x, y]) => map(x, y));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const inTable = (list: [number, number][], v: number): number => {
  if (v <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) if (v <= list[i][0]) return mix(list[i - 1][1], list[i][1], (v - list[i - 1][0]) / (list[i][0] - list[i - 1][0]));
  return list[list.length - 1][1];
};

/** 外野のもとの壁（テラスの後ろ）の、中心からの半径と高さ */
const REAR = { r: 73.45, h: 5.84 };
/** テラスの床の高さ */
const TERRACE_Y = 2.75;
/** 客席のいちばん奥と、個室の階の前面 */
const RIM = 99.7;
/** 中ほどの通路 */
const AISLE = 78;
const WALL = 0x17392e;
const SEAT = 0x1f9e58;
const DARK = 0x4b4f55;
/** 外野席は光が斜めに当たって沈むので、明るめの緑にして、実物の一様な照明にそろえる */
const SEAT_OUT = 0x2fc474;

const ring = (r: number) => ({ r, z: -CN });
/** ファウル側のせり出した席 [方角, 手前, 奥, 手前の高さ, 奥の高さ] */
const FIELD_R = [[78, 0.5, 0.9, 1, 1.1], [90, 0.5, 2.2, 1, 1.25], [103, 0.5, 4.2, 1, 1.5], [116, 0.5, 6.6, 1, 1.8], [130, 0.5, 8.6, 1, 2.1], [141, 0.5, 8.4, 1, 2.1], [146, 0.5, 7.2, 1, 2]];
const FIELD_L = FIELD_R.map(([g, ...rest]) => [360 - g, ...rest]).reverse();
/** 内野の下の段 [方角, 手前, （未使用）, 高さ…] */
const LOWER_HALF = [...FIELD_R.map(([g, , d, , y]) => [g, d + 0.5, 20, y + 0.5, mix(y, 6.8, 0.5), 6.8]), [147.5, 0, 20, 1.45, 3.9, 6.8], [160, 0, 20, 1.45, 3.9, 6.8], [180, 0, 20, 1.35, 3.8, 6.8]];
const LOWER = [...LOWER_HALF, ...LOWER_HALF.slice(0, -1).map(([g, ...rest]) => [360 - g, ...rest]).reverse()];
const lower = (from: number, to: number, colors: number[]) => ({ from, to, d0: { rows: LOWER, col: 1 }, d1: ring(AISLE - 0.7), survey: LOWER, slope: 0.3, colors });
const upper = (from: number, to: number, colors: number[]) => ({ from, to, d0: ring(AISLE + 0.6), d1: ring(RIM), y0: 7, slope: 0.445, colors, fascia: 0x9aa09c });
const out = (from: number, to: number, o: object = {}) => ({ from, to, d0: ring(REAR.r + 0.2), d1: ring(RIM), y0: 6, slope: 0.375, colors: [SEAT_OUT], fascia: 0x2d5a4b, ...o });

/** 屋根の継ぎ目。中心からの半径ごとの方位（北から時計回り）。3枚の扇形が、上・中・下に重なる */
const SEAM = {
  north: [[8, 60], [15, 37], [30, 17], [60, 8.1], [78, 13.2], [110, 28.6]] as [number, number][],
  east: [[8, 95], [15, 100], [30, 109], [61, 114], [80, 108], [106, 92.5]] as [number, number][],
  south: [[8, 180], [15, 205], [28, 225], [56, 232], [76, 226], [95, 215.5], [109, 209.5]] as [number, number][],
};
/** 本塁から中堅への方位 */
const HEADING = 242;
const roofIn = (r: number) => -96.4 + Math.sqrt(165 * 165 - r * r);
const roofOut = (r: number) => 84 - 154.1 + Math.sqrt(154.1 * 154.1 - r * r);

/** 円周に沿った面。inside＝内側からだけ見える */
function hoop(b: ParkBuilder, g0: number, g1: number, r: number, y0: number, y1: number, color: number | ((i: number) => number), o: { inside?: boolean; /** 光を当てない */ flat?: boolean; step?: number; skin?: Skin; r1?: number } = {}) {
  const n = Math.max(1, Math.round((g1 - g0) / (o.step ?? 3)));
  let u = 0;
  for (let i = 0; i < n; i++) {
    const [a, c] = [mix(g0, g1, i / n), mix(g0, g1, (i + 1) / n)];
    const tone = typeof color === 'number' ? color : color(i);
    if (o.flat) b.flat.quad(pt(a, r, y0), pt(c, r, y0), pt(c, r, y1), pt(a, r, y1), tone);
    else if (o.inside) b.oneSided(pt(a, r, y0), pt(c, r, y0), pt(c, o.r1 ?? r, y1), pt(a, o.r1 ?? r, y1), tone);
    else if (o.r1 !== undefined) b.mesh().quad(pt(a, r, y0), pt(c, r, y0), pt(c, o.r1, y1), pt(a, o.r1, y1), tone);
    else { const [p, q] = [xn(a, r), xn(c, r)]; u = b.wall([p[0], -p[1]], [q[0], -q[1]], y0, y1, tone, o.skin, u); }
  }
}
/** 円周に沿った水平の帯 */
const floor = (b: ParkBuilder, g0: number, g1: number, r0: number, r1: number, y: number, color: number) => hoop(b, g0, g1, r0, y, y, color, { r1 });

/** 円周に沿って曲がった、絵のついた面（内側から見る） */
function curved(b: ParkBuilder, g0: number, g1: number, r: number, y0: number, y1: number, tex: THREE.Texture, repeat = 1, name = '') {
  const k = new Mesher();
  const n = Math.max(2, Math.round((g1 - g0) / 3));
  for (let i = 0; i < n; i++) {
    const [s, t] = [i / n, (i + 1) / n];
    k.quad(pt(mix(g0, g1, s), r, y0), pt(mix(g0, g1, t), r, y0), pt(mix(g0, g1, t), r, y1), pt(mix(g0, g1, s), r, y1), 0xffffff, [s * repeat, 0, t * repeat, 1]);
  }
  const mesh = k.build(tex, true);
  const mat = mesh.material as THREE.MeshBasicMaterial;
  mat.side = THREE.FrontSide;
  mat.toneMapped = false;
  mesh.name = name;
  b.g.add(mesh);
}

/** 画面の絵。文字も実在の図柄も入れない */
function screenArt(w: number, h: number, seed: string): THREE.CanvasTexture {
  const rnd = seeded(seed);
  return canvasTexture(w, h, (c) => {
    const back = c.createLinearGradient(0, 0, w, 0);
    back.addColorStop(0, '#f3b52a'); back.addColorStop(0.55, '#f7f4ea'); back.addColorStop(1, '#f0a41e');
    c.fillStyle = back;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) {
      c.fillStyle = ['rgba(255,255,255,.55)', 'rgba(230,130,20,.6)', 'rgba(20,24,30,.8)', 'rgba(250,200,60,.7)'][i % 4];
      const [x, q] = [rnd() * w * 1.1 - h, h * (0.1 + rnd() * 0.5)];
      c.beginPath(); c.moveTo(x, h); c.lineTo(x + q, h); c.lineTo(x + q + h * 0.8, 0); c.lineTo(x + h * 0.8, 0); c.fill();
    }
  });
}

/** 個室の階。明かりのついた窓と、その前の暗い席。1枚で 6m ぶん */
function suiteTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(256, 128, (c) => {
    c.fillStyle = '#2a2420';
    c.fillRect(0, 0, 256, 128);
    for (const [x, w] of [[12, 72], [92, 72], [172, 72]]) {
      const glow = c.createLinearGradient(0, 12, 0, 92);
      glow.addColorStop(0, '#e6b878'); glow.addColorStop(0.35, '#a87a4c'); glow.addColorStop(1, '#3a2c22');
      c.fillStyle = glow;
      c.fillRect(x, 14, w, 78);
      c.fillStyle = '#ffe7bd';
      c.fillRect(x + 12, 20, 14, 3); c.fillRect(x + 44, 20, 14, 3);
      c.fillStyle = 'rgba(30,22,18,.75)';
      c.fillRect(x + 6, 62, 20, 30); c.fillRect(x + 40, 54, 14, 38);
    }
    c.fillStyle = '#17191c';
    c.fillRect(0, 92, 256, 36);
    c.fillStyle = '#34383d';
    for (let i = 0; i < 16; i++) c.fillRect(i * 16 + 2, 98, 11, 12);
    c.fillStyle = '#8b8880';
    c.fillRect(0, 0, 9, 128);
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/** 屋根の裏。三角に組んだ鉄骨と暗い屋根裏、3枚の屋根の継ぎ目 */
function ceiling(b: ParkBuilder) {
  const S = 2048;
  const R = 105;
  const tex = canvasTexture(S, S, (c) => {
    c.fillStyle = '#343734';
    c.fillRect(0, 0, S, S);
    const rnd = seeded('fukuoka-roof');
    c.translate(S / 2, S / 2);
    const k = S / 2 / R;
    // 屋根板の、細かな明るさのむら
    for (let i = 0; i < 2600; i++) {
      c.fillStyle = `rgba(${rnd() < 0.5 ? '20,22,20' : '120,124,114'},${0.05 + rnd() * 0.06})`;
      c.fillRect((rnd() * 2 - 1) * S / 2, (rnd() * 2 - 1) * S / 2, 20 + rnd() * 60, 10 + rnd() * 14);
    }
    const net = (step: number, width: number, paint: string, turn: number) => {
      c.strokeStyle = paint;
      c.lineWidth = width;
      for (let t = 0; t < 3; t++) {
        c.save();
        c.rotate(((t * 60 + turn) * Math.PI) / 180);
        c.beginPath();
        for (let y = -S; y <= S; y += step * k) { c.moveTo(-S, y); c.lineTo(S, y); }
        c.stroke();
        c.restore();
      }
    };
    net(7.4, 9, '#262927', 0);
    net(7.4, 3.4, '#63675f', 0);
    net(3.7, 1.6, 'rgba(92,96,88,.55)', 0);
    // 付け根の灯に照らされて、縁ほど明るい
    const glow = c.createRadialGradient(0, 0, 60 * k, 0, 0, 104 * k);
    glow.addColorStop(0, 'rgba(160,164,154,0)'); glow.addColorStop(1, 'rgba(176,180,170,.3)');
    c.fillStyle = glow;
    c.fillRect(-S / 2, -S / 2, S, S);
    // 3枚の屋根は、かぶさる向きで明るさが違う。継ぎ目には、上の屋根の縁の影と細い通路
    const edge = Object.values(SEAM);
    const trace = (line: [number, number][], back = false) => { const list = Array.from({ length: 27 }, (_, i) => 4 + i * 4); for (const r of back ? list.reverse() : list) { const g = (inTable(line, r) - HEADING) * RAD; c.lineTo(r * k * Math.sin(g), -r * k * Math.cos(g)); } };
    edge.forEach((line, i) => {
      const next = edge[(i + 1) % 3];
      c.fillStyle = ['rgba(0,0,0,.1)', 'rgba(150,150,140,.05)', 'rgba(150,150,140,.1)'][i];
      c.beginPath(); trace(line);
      const [g0, g1] = [inTable(line, 108), inTable(next, 108) + (i === 2 ? 360 : 0)];
      for (let g = g0; g < g1; g += 5) { const q = (g - HEADING) * RAD; c.lineTo(108 * k * Math.sin(q), -108 * k * Math.cos(q)); }
      trace(next, true);
      c.fill();
    });
    for (const line of edge) for (const [w, paint] of [[44, 'rgba(18,20,19,.55)'], [20, '#1f2220'], [3, '#74776f']] as const) { c.strokeStyle = paint; c.lineWidth = w; c.lineJoin = 'round'; c.beginPath(); trace(line); c.stroke(); }
  });
  const geo = new THREE.BufferGeometry();
  const [pos, uv, idx]: [number[], number[], number[]] = [[], [], []];
  const [NG, NR] = [72, 16];
  for (let j = 0; j <= NR; j++) for (let i = 0; i <= NG; i++) {
    const r = (R * j) / NR;
    const [x, y, z] = pt((i / NG) * 360, r, roofIn(r));
    pos.push(x, y, z);
    uv.push(0.5 + x / R / 2, 0.5 + (-z - CN) / R / 2);
    if (j && i) { const a = j * (NG + 1) + i; idx.push(a, a - 1, a - NG - 2, a, a - NG - 2, a - NG - 1); }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const down = geo.getAttribute('normal').getY(NG + 5) < 0;
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: down ? THREE.FrontSide : THREE.BackSide, toneMapped: false }));
  mesh.name = 'fukuoka-ceiling';
  b.g.add(mesh);
  // 上の屋根の縁を支える、三角に組んだ太い骨組み。屋根を省く上空からは、これも描かない
  const truss = new Mesher();
  for (const line of Object.values(SEAM)) {
    const at = (r: number, side: number, dy: number): P3 => { const g = inTable(line, r) - HEADING + (side / r) / RAD; return pt(g, r, roofIn(r) + dy); };
    for (let r = 10; r < 100; r += 7.5) {
      const q = r + 7.5;
      for (const side of [-1.8, 1.8]) { truss.beam(at(r, side, -0.6), at(q, side, -0.6), 0.45, 0x73776f); truss.beam(at(r, side, -0.6), at(r + 3.75, 0, -4.2), 0.3, 0x666a63); truss.beam(at(r + 3.75, 0, -4.2), at(q, side, -0.6), 0.3, 0x666a63); }
      if (r + 11.25 < 104) truss.beam(at(r + 3.75, 0, -4.2), at(r + 11.25, 0, -4.2), 0.5, 0x7b7f77);
    }
  }
  const frame = truss.build();
  const steel = frame.material as THREE.Material;
  frame.name = 'fukuoka-truss';
  frame.onBeforeRender = (_r, _s, camera) => { steel.colorWrite = steel.depthWrite = camera.matrixWorld.elements[13] < 60; };
  b.g.add(frame);
}

/** 上から見下ろすとグラウンドが見えるよう、低い所から見たときだけ描く屋根 */
const ROOF_SHOWS_BELOW = Math.sin(23 * RAD);

/** 屋根の外側。赤銅色のチタンの板を張った3枚の扇形 */
function roofTop(b: ParkBuilder) {
  const k = new Mesher();
  const rnd = seeded('fukuoka-titanium');
  const tones = [0x735a57, 0x775e59, 0x705757, 0x7d645d, 0x72595c, 0x6b5453];
  const lines = [SEAM.north, SEAM.east, SEAM.south, SEAM.north.map(([r, a]): [number, number] => [r, a + 360])];
  const radii = [8, ...Array.from({ length: 27 }, (_, i) => 12 + i * 3.654)];
  lines.slice(0, 3).forEach((from, leaf) => {
    const to = lines[leaf + 1];
    const up = [-4, -2, 0][leaf];
    const n = 40;
    const at = (r: number, t: number, dy = 0): P3 => pt(mix(inTable(from, r), inTable(to, r), t) - HEADING, r, roofOut(r) + up * Math.min(1, r / 30) + dy);
    for (let j = 1; j < radii.length; j++) for (let i = 0; i < n; i++) {
      const [r0, r1] = [radii[j - 1], radii[j]];
      k.quad(at(r0, i / n), at(r1, i / n), at(r1, (i + 1) / n), at(r0, (i + 1) / n), tones[Math.floor(rnd() * tones.length)]);
    }
    // 板の境に通る、細い明るい筋
    for (const t of [0.25, 0.5, 0.75]) for (let j = 5; j < radii.length; j++) k.beam(at(radii[j - 1], t, 0.12), at(radii[j], t, 0.12), 0.34, 0xb5a6a2);
    // 上に重なる屋根の、切り口
    for (const t of [0, 1]) for (let j = 1; j < radii.length; j++) {
      const [r0, r1] = [radii[j - 1], radii[j]];
      const q: [P3, P3, P3, P3] = [at(r0, t, -3.4), at(r1, t, -3.4), at(r1, t, 0.25), at(r0, t, 0.25)];
      k.quad(...q, 0x8f8a84);
      k.quad(q[1], q[0], q[3], q[2], 0x8f8a84);
    }
    for (let i = 0; i < n; i++) k.quad(at(107, i / n, -4), at(107, (i + 1) / n, -4), at(107, (i + 1) / n), at(107, i / n), 0x7f8a8c);
  });
  for (let i = 0; i < 24; i++) k.quad(pt(i * 15, 8.2, roofOut(8)), pt((i + 1) * 15, 8.2, roofOut(8)), pt(0, 0, 84), pt(0, 0, 84), tones[i % 6]);
  const mesh = k.build();
  const mat = mesh.material as THREE.MeshLambertMaterial;
  mesh.name = 'fukuoka-roof';
  const eye = new THREE.Vector3();
  mesh.onBeforeRender = (_r, _s, camera) => {
    eye.setFromMatrixPosition(camera.matrixWorld).sub(new THREE.Vector3(0, 0, -CN));
    const show = eye.y / Math.max(1, eye.length()) < ROOF_SHOWS_BELOW && Math.hypot(eye.x, eye.z) > 104;
    mat.colorWrite = mat.depthWrite = show;
  };
  b.g.add(mesh);
}

/** 屋根の付け根の輪に沿った、2段の白い灯の列 */
function lamps(b: ParkBuilder, g0: number, g1: number) {
  const n = Math.round(((g1 - g0) * RAD * 96) / 4.6);
  for (let i = 0; i < n; i++) {
    const g = mix(g0, g1, (i + 0.5) / n);
    const [x, , z] = pt(g, 96, 0);
    b.boxAt(x, z, 4.7, 2.3, 0.5, Math.atan2(-x, -CN - z), 0x7d868a, { y: 34.2 });
    const [a, c] = [mix(g0, g1, i / n), mix(g0, g1, (i + 1) / n)];
    // 遠目には1本の光に見える、すき間なく並んだ灯
    for (const y of [34.4, 35.45]) for (let k = 0; k < 6; k++) { const [p, q] = [mix(a, c, (k + 0.06) / 6), mix(a, c, (k + 0.94) / 6)]; b.flat.quad(pt(p, 95.6, y), pt(q, 95.6, y), pt(q, 95.6, y + 0.9), pt(p, 95.6, y + 0.9), 0xffffff); }
  }
  hoop(b, g0, g1, 96.6, 33.6, 34, 0x4a5055);
}

/** ホームランテラス：低い柵のすぐ後ろの席。右翼は1列のカウンター、左翼はテーブルとデッキチェア */
function terrace(b: ParkBuilder) {
  const front = (g: number, back: number, y: number): P3 => b.at(g, b.fence(g) + back, y);
  /** 後ろの壁まで。本塁から見た方角 */
  const rear = (g: number) => CN * Math.cos(g * RAD) + Math.sqrt(REAR.r ** 2 - (CN * Math.sin(g * RAD)) ** 2);
  const deep = (g: number) => rear(g) - b.fence(g);
  for (const s of [-1, 1]) for (let i = 0; i < 36; i++) {
    const [g, h] = [s * (9 + i), s * (10 + i)];
    b.mesh().quad(front(g, 0.35, TERRACE_Y), front(h, 0.35, TERRACE_Y), front(h, deep(h), TERRACE_Y), front(g, deep(g), TERRACE_Y), 0x6e6a64);
  }
  const chair = (g: number, back: number, yaw = -g * RAD) => {
    const [x, , z] = front(g, back, 0);
    b.boxAt(x, z, 0.44, 0.1, 0.42, yaw, DARK, { y: TERRACE_Y + 0.62 });
    b.boxAt(x + Math.sin(-yaw) * -0.2, z - Math.cos(yaw) * 0.2, 0.44, 0.42, 0.07, yaw, DARK, { y: TERRACE_Y + 0.7 });
    b.beam([x, TERRACE_Y, z], [x, TERRACE_Y + 0.62, z], 0.08, 0x777d80);
  };
  // 右翼：塀に沿ったカウンター
  for (let g = 13; g < 42; g += 1) if (deep(g) > 1.8) b.mesh().quad(front(g, 0.4, TERRACE_Y + 1.02), front(g + 1, 0.4, TERRACE_Y + 1.02), front(g + 1, 0.95, TERRACE_Y + 1.02), front(g, 0.95, TERRACE_Y + 1.02), 0xc79a62);
  // 発表の166席を、前の列102・後ろの列64に分ける（分け方は推定）
  for (let i = 0; i < 102; i++) chair(mix(12.6, 41.4, i / 101), 1.35);
  for (let i = 0; i < 64; i++) chair(mix(16, 38.6, i / 63), 2.9);
  for (let g = 16; g < 39; g += 1) if (deep(g) > 3.6) b.mesh().quad(front(g, 2.0, TERRACE_Y + 1.02), front(g + 1, 2.0, TERRACE_Y + 1.02), front(g + 1, 2.5, TERRACE_Y + 1.02), front(g, 2.5, TERRACE_Y + 1.02), 0xc79a62);
  // 左翼：発表の内訳は、4人×17・6人×4・2人×7のテーブルと、デッキチェア2人×7。並べ方は推定
  const table = (g: number, back: number, seats: number) => {
    const [x, , z] = front(g, back, 0);
    const wide = seats * 0.32 + 0.1;
    b.boxAt(x, z, wide, 0.08, 0.6, -g * RAD, 0xc79a62, { y: TERRACE_Y + 0.72 });
    b.beam([x, TERRACE_Y, z], [x, TERRACE_Y + 0.72, z], 0.1, 0x777d80);
    for (let i = 0; i < seats / 2; i++) for (const s of [-1, 1]) chair(g + ((i - (seats / 2 - 1) / 2) * 0.6) / 110 / RAD, back + s * 0.62, -g * RAD + (s < 0 ? Math.PI : 0));
  };
  for (let i = 0; i < 17; i++) table(-mix(14.5, 39.5, i / 16), 1.35, 4);
  for (let i = 0; i < 11; i++) table(-mix(18.5, 35.5, i / 10), 3.1, i % 3 === 1 ? 6 : 2);
  for (let i = 0; i < 7; i++) for (const s of [-0.2, 0.2]) {
    const g = -mix(41, 43.4, i / 6) + s * 0.8;
    const [p, q] = [front(g, 0.75, TERRACE_Y + 0.4), front(g, 1.7, TERRACE_Y + 0.75)];
    b.beam(p, q, 0.3, 0xe8e4d8);
  }
}

function inside(b: ParkBuilder) {
  // 外野の後ろの壁と、上の細長い画面
  hoop(b, -73, 73, REAR.r, 0, REAR.h, 0x1d4437, { flat: true });
  hoop(b, -73, 73, REAR.r - 0.06, 4.35, REAR.h - 0.15, 0x101318, { flat: true });
  hoop(b, -73, 73, REAR.r - 0.1, REAR.h - 0.12, REAR.h + 0.02, 0x9aa6a2, { flat: true });
  for (let g = -66; g < 66; g += 11) for (let i = 0; i < 9; i++) {
    const [a, c] = [g + i * 0.62, g + i * 0.62 + 0.44];
    b.flat.quad(pt(a, REAR.r - 0.1, 4.8), pt(c, REAR.r - 0.1, 4.8), pt(c, REAR.r - 0.1, 5.2), pt(a, REAR.r - 0.1, 5.2), i % 3 ? 0xd7dce6 : 0x8fa0d8);
  }
  terrace(b);
  // 客席の上の通路。奥の壁に店の明かり、柱に色の札
  const lit = [0x5a4632, 0x3a332d, 0x6b5136, 0x40372f, 0x54483c];
  hoop(b, 0, 360, 104.5, 14.8, 20.4, (i) => lit[(i * 7) % 5], { inside: true });
  floor(b, 0, 360, RIM, 104.5, 15.6, 0x8d8b86);
  hoop(b, 0, 360, RIM + 0.15, 15.4, 17.1, 0x5b5f61, { inside: true });
  for (let g = 0; g < 360; g += 5) {
    const col = g > 60 && g < 300;
    const [x, , z] = pt(g, RIM + 0.6, 0);
    b.boxAt(x, z, 0.9, 4.6, 0.9, -g * RAD, 0x8b8a84, { y: 16.2 });
    if (col) { const [p, q] = [g - 0.24, g + 0.24]; b.oneSided(pt(p, RIM - 0.1, 17.2), pt(q, RIM - 0.1, 17.2), pt(q, RIM - 0.1, 20.2), pt(p, RIM - 0.1, 20.2), g > 110 && g < 250 ? 0xe2693a : 0xe9c62f); }
    for (let i = 0; i < 2; i++) { const a = g + 1.6 + i * 1.7; b.flat.quad(pt(a, 104.3, 19.6), pt(a + 0.9, 104.3, 19.6), pt(a + 0.9, 104.3, 19.85), pt(a, 104.3, 19.85), 0xfff0cf); }
  }
  // 個室の2つの階（画面のない側）と、手すりに並ぶ文字のない板
  const boards = [0xd5d6d2, 0xc9cccb, 0x5b7ea6, 0xd8d6ce, 0xcdd0cf, 0xa85a58, 0xd2d3cf, 0x6f8f7c];
  const suites = suiteTexture();
  for (const [y, h] of [[20.4, 1.1], [24.6, 1.1]]) hoop(b, 56, 304, RIM, y, y + h, (i) => boards[(i * 5) % 8], { inside: true, step: 3 });
  // 個室の上。ポール寄りは大きな板が続き、内野は灰色の梁に小さな板がまばら
  hoop(b, 88, 272, RIM + 0.02, 28.8, 31.8, 0x6a6f70, { inside: true });
  for (const [g0, g1] of [[56, 88], [272, 304]]) hoop(b, g0, g1, RIM + 0.02, 28.8, 31.8, (i) => (i % 5 === 4 ? 0x4b5054 : boards[(i * 3) % 8]), { inside: true, step: 3.2 });
  for (let g = 92, i = 0; g < 268; g += 5.5, i++) if (Math.abs(g - 180) > 33) hoop(b, g, g + 3.4, RIM - 0.1, 29.6, 31, boards[(i * 5) % 8], { inside: true });
  // 屋根から外野の上へ下がる、無地の幕
  for (const [g, w, c] of [[-41, 3.4, 0xe9e7df], [-32, 5.6, 0xeceae4], [-21, 5.6, 0xe6e9e6], [-8, 6, 0xd9602f], [8, 6, 0xd9602f], [-70, 4.6, 0x3f6fae], [-61, 4.6, 0xe6c25a]] as const) {
    const [p, q] = [g - w / 1.6, g + w / 1.6];
    b.mesh().quad(pt(p, 90, 37.6), pt(q, 90, 37.6), pt(q, 87.5, 42), pt(p, 87.5, 42), c);
    for (const e of [p, q]) b.beam(pt(e, 87.5, 42), pt(e, 86.5, roofIn(86.5)), 0.08, 0x8b8f8a);
  }
  // 屋根の付け根をめぐる、小さな色の灯
  for (let g = 1, i = 0; g < 360; g += 4, i++) { const [a, c] = [g, g + 0.28]; b.flat.quad(pt(a, 98.6, 32.2), pt(c, 98.6, 32.2), pt(c, 98.6, 32.65), pt(a, 98.6, 32.65), [0x3f7cff, 0x35d06a, 0xff4a35][i % 3]); }
  const arc = 248 * RAD * 101.4;
  for (const y of [21.5, 25.7]) {
    curved(b, 56, 304, 101.4, y, y + 3.1, suites, Math.round(arc / 6));
    hoop(b, 56, 304, RIM, y - 0.02, y - 0.02, 0x33373b, { r1: 101.5 });
    hoop(b, 56, 304, RIM, y + 3.1, y + 3.1, 0x5a5f61, { r1: 101.5 });
  }
  hoop(b, 56, 304, RIM + 0.4, 31.8, 38.5, 0x5f625a, { inside: true });
  hoop(b, -56, 56, RIM + 0.4, 34.6, 38.5, 0x5f625a, { inside: true });
  // 外野の3つの画面。中央は得点板、両わきは弧を描いて続く
  for (const s of [-1, 1]) {
    const span = (a: number, c: number): [number, number] => (s < 0 ? [-c, -a] : [a, c]);
    curved(b, ...span(17.2, 35.6), 100.6, 22, 34, screenArt(1024, 384, `side${s}`), 1, 'side-vision');
    curved(b, ...span(35.6, 54.6), 100.4, 21.6, 29.4, screenArt(1024, 240, `wing${s}`), 1, 'wing-vision');
    hoop(b, ...span(16.8, 55), 100.9, 20.4, 34.6, 0x14171a, { inside: true });
    hoop(b, ...span(36, 54.6), 100.3, 30, 33.4, (i) => boards[(i * 3 + 1) % 8], { inside: true, step: 4.6 });
  }
  hoop(b, -17, 17, 103, 15.4, 36, 0x101316, { inside: true });
  // 中堅の、打者の背景になる暗い幕と青い板
  b.boxAt(0, -(CN + 97), 60, 3.4, 1, 0, 0x101417, { y: 15.4 });
  b.boxAt(0, -(CN + 90), 9, 5.5, 1, 0, 0x15191c, { y: 11 });
  b.boxAt(0, -(CN + 86.5), 13, 2.6, 0.4, 0, 0x3a72dc, { y: 9.4 });
  for (const [g0, g1] of [[24, 60], [71, 93], [104, 126], [137, 159]]) { lamps(b, g0, g1); lamps(b, 360 - g1, 360 - g0); }
  // バックネットの上の、小さな得点板。両わきは横長の画面
  b.livePlane(pt(180, 99.2, 27.2), Math.PI, 14.7, 5, (c, H, d) => paintLed(c, H, '#1d2a44', d));
  b.boxAt(0, 99.5 - CN, 15.4, 5.7, 0.5, 0, 0x14171a, { y: 26.85 });
  for (const s of [-1, 1]) { const g = 180 + s * 24; curved(b, g - 6, g + 6, 99.3, 27.6, 31.6, screenArt(512, 100, `home${s}`)); hoop(b, g - 6.2, g + 6.2, 99.4, 27.3, 31.9, 0x14171a, { inside: true }); }
  // 段のさかいの通路。三塁側は手前に黄色い、一塁側は黒いカウンター席が並ぶ。内野の後ろ寄りはクリーム色の手すり
  floor(b, 78, 282, AISLE - 0.8, AISLE + 0.8, 6.85, 0x8f8f8a);
  for (let g = 212; g < 250; g += 0.52) { const [x, , z] = pt(g, AISLE - 1.5, 0); b.boxAt(x, z, 0.5, 0.95, 0.5, -g * RAD, 0xe5a52e, { y: 6.6 }); }
  for (let g = 110; g < 148; g += 0.52) { const [x, , z] = pt(g, AISLE - 1.5, 0); b.boxAt(x, z, 0.5, 0.95, 0.5, -g * RAD, 0x23262a, { y: 6.6 }); }
  for (let g = 148; g < 212; g += 2) { for (const y of [7.35, 7.8]) b.beam(pt(g, AISLE + 0.75, y), pt(g + 2, AISLE + 0.75, y), 0.07, 0xd9d3b4); b.beam(pt(g, AISLE + 0.75, 6.85), pt(g, AISLE + 0.75, 7.8), 0.07, 0xd9d3b4); }
  ceiling(b);
}

/** 外壁・庇・張り出し窓・人工地盤・大階段 */
function outside(b: ParkBuilder) {
  const TOPE = 0x8f8276;
  const DECK = 9.5;
  hoop(b, 0, 360, 111, DECK, 40.6, (i) => b.shade(TOPE, i % 2 ? 1 : 0.985), { step: 3 });
  floor(b, 0, 360, 104.8, 111, 40.6, 0xaab4b4);
  hoop(b, 0, 360, 104.8, 38, 40.6, 0x8b9494);
  // 上のほうを一周する、縦に細長い窓
  for (let i = 0; i < 124; i++) { const g = (i / 124) * 360; b.mesh().quad(pt(g - 0.34, 111.12, 33.4), pt(g + 0.34, 111.12, 33.4), pt(g + 0.34, 111.12, 37.4), pt(g - 0.34, 111.12, 37.4), 0x30363b); }
  // 白い格子の、3階建ての張り出し窓
  for (const [mid, half] of [[88, 18.8], [180, 18.5], [-93, 18], [-4, 13.6]]) {
    const [g0, g1] = [mid - half, mid + half];
    const bays = Math.round((half * 2 * RAD * 116) / 6);
    hoop(b, g0, g1, 115.4, 14.4, 29.4, 0x55646c, { step: 2 });
    for (let k = 0; k <= 3; k++) { const y = 14 + k * 5; hoop(b, g0, g1, 117, y, y + 0.9, 0xe4e2da, { step: 2 }); floor(b, g0, g1, 111, 117, y + 0.9, 0xd4d2ca); floor(b, g0, g1, 111, 117, y, 0x9c9a94); }
    for (let i = 0; i <= bays; i++) { const g = mix(g0, g1, i / bays); const [x, , z] = pt(g, 116.6, 0); b.boxAt(x, z, 0.8, 15, 0.9, -g * RAD, 0xe4e2da, { y: 14.4 }); }
    for (const g of [g0, g1]) b.mesh().quad(pt(g, 111, 14), pt(g, 117, 14), pt(g, 117, 29.8), pt(g, 111, 29.8), 0xd4d2ca);
  }
  // 足もとのガラスと、ぎざぎざの縁の庇
  hoop(b, 0, 360, 111.2, DECK, 12.6, 0x56616a, { skin: 'GLASS' });
  for (let i = 0; i < 120; i++) {
    const [g, h] = [i * 3, i * 3 + 3];
    b.mesh().quad(pt(g, 111, 13.6), pt(h, 111, 13.6), pt(h, 117.4, 12.7), pt(g, 118.4, 12.7), 0xa3adb0);
    b.mesh().quad(pt(g, 118.4, 12.4), pt(h, 117.4, 12.4), pt(h, 117.4, 12.7), pt(g, 118.4, 12.7), 0xc6cccc);
  }
  // 人工地盤。三塁側が広い
  const edge = (g: number) => 135 + 14 * Math.max(0, Math.min(1, (32 - Math.abs(g + 90)) / 12));
  const step = 5;
  for (let g = -180; g < 180; g += step) {
    const [r0, r1] = [edge(g), edge(g + step)];
    b.mesh().quad(pt(g, 111, DECK), pt(g + step, 111, DECK), pt(g + step, r1, DECK), pt(g, r0, DECK), 0xa09a90);
    b.mesh().quad(pt(g, 111, DECK - 0.9), pt(g + step, 111, DECK - 0.9), pt(g + step, r1, DECK - 0.9), pt(g, r0, DECK - 0.9), 0x6c6a66);
    for (const [y0, y1, c] of [[DECK - 1.1, DECK + 1, 0xb9b5aa], [4.3, 5.5, 0xb9b5aa], [0, 0.6, 0x9a968c]]) b.mesh().quad(pt(g, r0, y0), pt(g + step, r1, y0), pt(g + step, r1, y1), pt(g, r0, y1), c);
    b.mesh().quad(pt(g, r0 - 6, 0), pt(g + step, r1 - 6, 0), pt(g + step, r1 - 6, DECK), pt(g, r0 - 6, DECK), 0x34373a);
    b.beam(pt(g, r0 - 0.4, 0), pt(g, r0 - 0.4, DECK), 0.8, 0xa9a59a);
    // 縁の植え込み
    b.mesh().quad(pt(g, r0 - 1.6, DECK + 1.2), pt(g + step, r1 - 1.6, DECK + 1.2), pt(g + step, r1 - 0.2, DECK + 1.2), pt(g, r0 - 0.2, DECK + 1.2), 0x4b7040);
  }
  // 三塁側の2つの大階段と、あいだの植え込みの斜面
  for (const [g, w] of [[-72, 26], [-109, 30]]) {
    const [r0, r1, n] = [edge(g) - 1, edge(g) + 21, 44];
    const half = w / 2 / 158 / RAD;
    for (let i = 0; i < n; i++) {
      const [a, c, y] = [mix(r0, r1, i / n), mix(r0, r1, (i + 1) / n), DECK * (1 - i / n)];
      b.mesh().quad(pt(g - half, a, y), pt(g + half, a, y), pt(g + half, c, y), pt(g - half, c, y), i % 2 ? 0x705d50 : 0x665448);
      b.mesh().quad(pt(g - half, c, y - DECK / n), pt(g + half, c, y - DECK / n), pt(g + half, c, y), pt(g - half, c, y), 0x7d6a5c);
    }
    for (const s of [-1, 1]) b.mesh().quad(pt(g + s * half, r0, 0), pt(g + s * half, r1, 0), pt(g + s * half, r1, 1), pt(g + s * half, r0, DECK + 1), 0xb9b5aa);
    for (const q of [1.2, 2.2]) { b.beam(pt(g + half + q, r0, DECK + 0.6), pt(g + half + q, r1, 0.6), 1.1, 0x8d969b); }
  }
  for (let i = 0; i < 6; i++) b.mesh().quad(pt(-101 + i * 3.6, 148, DECK), pt(-97.4 + i * 3.6, 148, DECK), pt(-97.4 + i * 3.6, 164, 0), pt(-101 + i * 3.6, 164, 0), i % 2 ? 0x56803f : 0x4b7339);
  // 大階段の下の、赤い石だたみの広場
  for (let g = -122; g < -58; g += 4) b.ground([xn(g, 150), xn(g + 4, 150), xn(g + 4, 184), xn(g, 184)], 0xa86a60, 0.072);
  roofTop(b);
}

/** 白〜クリームの横縞の、帆の形をした高いホテル。壁の絵は 1階ぶん×8m */
function hotel(b: ParkBuilder) {
  const face = canvasTexture(128, 64, (c) => {
    c.fillStyle = '#e9ddc2'; c.fillRect(0, 0, 128, 64);
    c.fillStyle = '#8c9695'; c.fillRect(0, 10, 128, 30);
    c.fillStyle = '#c6c9c0'; c.fillRect(0, 34, 128, 6);
    c.fillStyle = '#d9cdb2'; for (let i = 0; i < 4; i++) c.fillRect(i * 32, 8, 4, 34);
  });
  face.wrapS = face.wrapT = THREE.RepeatWrapping;
  const k = new Mesher();
  const plan = maps([[182, 694], [204, 728], [232, 780], [258, 838], [276, 896], [246, 912], [218, 880], [198, 824], [186, 760]]);
  const tops = [120, 126, 132, 138, 143, 143, 138, 131, 124];
  const base = 22;
  let u = 0;
  plan.forEach(([x, n], i) => {
    const j = (i + 1) % plan.length;
    const [q, m] = plan[j];
    const v = u + Math.hypot(q - x, m - n) / 8;
    const [h0, h1] = [tops[i] - 9, tops[j] - 9];
    k.quad([x, base, -n], [q, base, -m], [q, 110, -m], [x, 110, -n], 0xffffff, [u, 0, v, (110 - base) / 3.35]);
    b.mesh().quad([x, 110, -n], [q, 110, -m], [q, h1 + 9, -m], [x, h0 + 9, -n], 0xe5d3ae);
    b.mesh().quad([x, 0, -n], [q, 0, -m], [q, base, -m], [x, base, -n], 0xe2cda2);
    u = v;
  });
  const [cx, cn] = [plan.reduce((s, p) => s + p[0], 0) / 9, plan.reduce((s, p) => s + p[1], 0) / 9];
  plan.forEach(([x, n], i) => { const j = (i + 1) % 9; b.mesh().quad([x, tops[i], -n], [plan[j][0], tops[j], -plan[j][1]], [cx, 132, -cn], [cx, 132, -cn], 0x8d8a80); });
  const mesh = k.build(face);
  mesh.name = 'fukuoka-hotel';
  b.g.add(mesh);
  // 足もとの、橙と白の横縞の低い棟・ガラスの吹き抜け・青緑の円筒
  const wing = maps([[285, 905], [285, 850], [330, 835], [400, 838], [452, 865], [462, 905], [410, 880], [340, 880]]);
  for (let i = 0; i < 12; i++) b.prism(wing, i * 1.9, i * 1.9 + 1.9, i % 2 ? 0xe9d3b4 : 0xc56b45, { noTop: i < 11, top: 0xb9a58c });
  // 吹き抜けは、かまぼこ形に丸いガラスの大屋根。白い骨が弧を描く
  const [p0, p1] = maps([[282, 790], [392, 742]]);
  const [ux, un] = [(p1[0] - p0[0]) / Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), (p1[1] - p0[1]) / Math.hypot(p1[0] - p0[0], p1[1] - p0[1])];
  const vault = (t: number, a: number): P3 => { const k = Math.sqrt(1 - (0.92 * t) ** 2); return [mix(p0[0], p1[0], t) - un * Math.cos(a) * 27 * k, 9 + Math.sin(a) * 24 * k, -(mix(p0[1], p1[1], t) + ux * Math.cos(a) * 27 * k)]; };
  for (let i = 0; i < 9; i++) for (let j = 0; j < 10; j++) {
    const [t, q, a, c] = [i / 9, (i + 1) / 9, (j / 10) * Math.PI, ((j + 1) / 10) * Math.PI];
    b.mesh().quad(vault(t, a), vault(q, a), vault(q, c), vault(t, c), (i + j) % 2 ? 0x7f9cab : 0x8aa8b6);
    b.beam(vault(t, a), vault(t, c), 0.5, 0xdfe5e6);
  }
  b.prism(maps([[270, 740], [385, 690], [408, 790], [392, 832], [285, 842]]), 0, 9, 0xd8b48c, { top: 0xb9a58c });
  const [dx, dn] = map(474, 888);
  b.drum(dx, -dn, 9.5, 9.5, 0, 21, 0x3f6b6c, 20); b.drum(dx, -dn, 9.8, 9.8, 17, 17.6, 0x9fb5b0, 20);
}

function town(b: ParkBuilder) {
  const auto = (x: number, z: number, yaw: number, color: number) => { b.boxAt(x, z, 4.4, 0.85, 1.8, yaw, color); b.boxAt(x, z, 2.4, 0.6, 1.6, yaw, 0x39434b, { y: 0.85 }); };
  const SEA = 0x4c7480;
  b.ground(maps([[-900, 480], [0, 480], [100, 474], [210, 440], [330, 372], [450, 300], [560, 225], [600, 190], [690, 285], [725, 325], [900, 205], [845, 80], [960, 30], [1100, -60], [1500, -400], [1500, -1100], [-900, -1100]]), SEA, 0.05);
  b.ground(maps([[-300, 640], [0, 600], [60, 575], [190, 520], [380, 440], [450, 385], [560, 330], [690, 290], [600, 190], [560, 225], [450, 300], [330, 372], [210, 440], [100, 474], [0, 480], [-300, 500]]), 0xdccbaa, 0.06);
  b.path(maps([[300, 92], [430, 30], [600, 190], [725, 325]]), 5, 0xa9a89f, 0.9);
  // 東の水路と、西の川
  b.ground(maps([[725, 325], [900, 250], [920, 310], [1400, 820], [1800, 1220], [1800, 1390], [1400, 985], [1100, 700], [840, 440]]), 0x47707a, 0.05);
  b.ground(maps([[-400, 740], [38, 735], [150, 1010], [0, 1085], [-400, 1240]]), 0x47707a, 0.05);
  b.ground(maps([[10, 1150], [180, 1080], [345, 1500], [350, 1700], [130, 1700]]), 0x47707a, 0.05);
  // 海沿いの高架の都市高速と、下の道路
  const road: [number, number][] = [[-600, 960], [-300, 830], [0, 705], [180, 628], [480, 500], [610, 415], [730, 330], [900, 212], [1200, 0], [1500, -210]];
  b.path(maps(road.map(([x, y]) => [x + 12, y + 34])), 20, 0x70757a, 0.07);
  const high = maps(road);
  b.path(high, 21, 0x7d8286, 11);
  b.path(high, 21, 0xa5a399, 9.8);
  for (let i = 1; i < high.length; i++) {
    const [[ax, an], [cx, cn]] = [high[i - 1], high[i]];
    const l = Math.hypot(cx - ax, cn - an);
    const [ox, on] = [(-(cn - an) / l) * 10.5, ((cx - ax) / l) * 10.5];
    for (const s of [-1, 1]) b.wall([ax + s * ox, -(an + s * on)], [cx + s * ox, -(cn + s * on)], 9.6, 12.2, 0xb9b7ad);
    for (let d = 15; d < l; d += 34) { const [x, n] = [mix(ax, cx, d / l), mix(an, cn, d / l)]; b.beam([x, 0, -n], [x, 9.8, -n], 2.6, 0xa5a399); }
  }
  // 浜の松林
  const pines: [number, number][] = [[-200, 720], [0, 640], [100, 600], [230, 520], [330, 490], [460, 425], [560, 380], [640, 310], [700, 300]];
  for (let i = 0; i < 120; i++) {
    const t = (i / 120) * (pines.length - 1);
    const k = Math.floor(t);
    const [x, n] = map(mix(pines[k][0], pines[k + 1][0], t - k) + (b.rnd() - 0.5) * 24, mix(pines[k][1], pines[k + 1][1], t - k) + (b.rnd() - 0.5) * 34);
    const h = 9 + b.rnd() * 5;
    b.tree(x, -n, h, h * 0.52, { hue: 0.3 + b.rnd() * 0.03, light: 0.15 + b.rnd() * 0.05 });
  }
  // 南の大通りと、球場前の通り
  b.path(maps([[-300, 1235], [0, 1108], [230, 1012], [340, 958], [470, 935], [560, 945], [640, 1010], [720, 1150], [800, 1300], [920, 1560]]), 24, 0x666b70, 0.08);
  b.path(maps([[690, 1075], [860, 1015], [1050, 935], [1085, 880], [1020, 700], [940, 540], [830, 440], [740, 370]]), 13, 0x6d7276, 0.08);
  b.path(maps([[1050, 935], [1200, 1100], [1330, 1260], [1500, 1450]]), 14, 0x6d7276, 0.08);
  // 病院のわきの駐車場、球場の前の車寄せ、横断歩道
  const car = [0xe3e5e6, 0xd5d8da, 0x33373a, 0x2b4468, 0x8d1f24, 0xa8adb0, 0xd8b32c];
  b.ground(maps([[585, 1110], [650, 1090], [710, 1240], [640, 1290], [590, 1280]]), 0x77797a, 0.08);
  for (let i = 0; i < 7; i++) for (let j = 0; j < 17; j++) if (b.rnd() < 0.8) { const [x, n] = map(596 + i * 15 + j * 1.5, 1118 + j * 9.6); auto(x, -n, 0.4 + Math.PI / 2, car[Math.floor(b.rnd() * 6)]); }
  for (const [x0, y0, x1, y1, n] of [[240, 1004, 470, 930, 14], [560, 940, 720, 1140, 13], [730, 1160, 860, 1420, 12], [700, 1066, 860, 1010, 9], [880, 1003, 1040, 934, 9], [20, 712, 480, 520, 18], [620, 430, 900, 230, 14]]) for (let i = 0; i < n; i++) { const t = (i + b.rnd() * 0.3) / n; const s = i % 2 ? -5 : 5; const [x, m] = map(mix(x0, x1, t) + s, mix(y0, y1, t) + s); const [q, w] = map(x0, y0); const [q2, w2] = map(x1, y1); auto(x, -m, Math.atan2(w2 - w, q2 - q), car[Math.floor(b.rnd() * 7)]); }
  b.ground(maps([[725, 1070], [770, 985], [905, 930], [930, 1000], [850, 1040], [790, 1110]]), 0x8d8a84, 0.075);
  // 円い広場と、子どもの野球場のある公園
  const spot = (px: number, py: number, r: number, color: number, y: number) => { const [x, n] = map(px, py); b.ground(b.circle(x, n, r, 0, 360, 28), color, y); };
  spot(365, 1050, 52, 0x6f9150, 0.09); spot(322, 1118, 13, 0xcdb48c, 0.1); spot(498, 1030, 28, 0xb9a994, 0.09); spot(498, 1030, 21, 0x7d9a5a, 0.1); spot(498, 1030, 6, 0xc9c3b6, 0.11);
  for (let i = 0; i < 18; i++) { const [x, n] = map(498 + 56 * Math.cos(i / 2.865), 1030 + 56 * Math.sin(i / 2.865)); b.tree(x, -n, 7, 2.8); }
  for (const [x0, y0, x1, y1, n] of [[240, 1000, 440, 950, 16], [250, 1150, 600, 1080, 24], [560, 965, 690, 1110, 16], [700, 385, 900, 530, 20], [920, 540, 1080, 700, 20], [430, 545, 640, 440, 22], [250, 1034, 560, 962, 16], [660, 1010, 850, 1390, 22], [690, 1040, 860, 990, 9], [300, 660, 470, 880, 16]]) for (let i = 0; i < n; i += 1.6) { const [x, m] = map(mix(x0, x1, i / n), mix(y0, y1, i / n)); const h = 6 + b.rnd() * 3; b.tree(x, -m, h, h * 0.38); }
  // 西どなりの白い三角の店の棟
  b.prism(maps([[386, 636], [494, 570], [506, 600], [450, 716]]), 0, 14, 0xe9e8e2, { top: 0xf0f0ea });
  { const [x, n] = map(440, 655); b.drum(x, -n, 7, 7, 14, 17, 0xdfe2df, 20); }
  // 南東どなりの、灰色の角ばった娯楽施設。壁を下りる銀の管と、屋上の鉄骨
  b.prism(maps([[985, 690], [1006, 692], [1010, 762], [996, 830], [1016, 884], [988, 904], [946, 832], [960, 760]]), 0, 44, 0xb3b8ba, { top: 0x9da2a4 });
  { const q = maps([[985, 690], [960, 760], [946, 832], [988, 904], [1016, 884]]); for (let i = 1; i < q.length; i++) { const [[ax, an], [cx, cn]] = [q[i - 1], q[i]]; const l = Math.hypot(cx - ax, cn - an); const [ox, on] = [(cn - an) / l * 0.12, -(cx - ax) / l * 0.12];
    // 外壁の板の継ぎ目と、低い階のガラス
    for (const s of [-1, 1]) { for (let d = 0; d < l; d += 5) { const [x, n] = [mix(ax, cx, d / l) + s * ox, mix(an, cn, d / l) + s * on]; b.beam([x, 0, -n], [x, 44, -n], 0.16, 0x6b7275); } b.wall([ax + s * ox, -(an + s * on)], [cx + s * ox, -(cn + s * on)], 9.5, 15, 0x7f949e, 'GLASS'); b.wall([ax + s * ox, -(an + s * on)], [cx + s * ox, -(cn + s * on)], 0.3, 6, 0x59666d, 'GLASS'); } } }
  b.prism(maps([[962, 768], [1008, 768], [996, 830], [950, 830]]), 44, 48, 0x6f7578);
  { const q = maps([[958, 745], [950, 790], [942, 830]]); let y = 44; for (let i = 0; i < 24; i++) { const a = i * 0.9; const [x, n] = [q[1][0] + Math.cos(a) * 5, q[1][1] + Math.sin(a) * 5]; const [x2, n2] = [q[1][0] + Math.cos(a + 0.9) * 5, q[1][1] + Math.sin(a + 0.9) * 5]; b.beam([x, y, -n], [x2, y - 1.7, -n2], 1.7, 0xc9d0d3); y -= 1.7; } }
  { const rail = maps([[975, 700], [1002, 720], [1000, 770], [970, 800], [975, 850], [1005, 880]]); rail.forEach(([x, n], i) => { const h = [58, 62, 55, 61, 56, 60][i]; b.beam([x, 44, -n], [x, h, -n], 0.7, 0xd6dadb); if (i) b.beam([rail[i - 1][0], [58, 62, 55, 61, 56, 60][i - 1], -rail[i - 1][1]], [x, h, -n], 0.9, 0xe04e2f); }); }
  // 六角形の高層住宅2棟・商業施設・病院
  for (const [px, py] of [[975, 1050], [1112, 1068]]) { const [x, n] = map(px, py); b.drum(x, -n, 23, 23, 0, 96, 0xd8d6cf, 6, 'GRID'); b.drum(x, -n, 15, 15, 96, 101, 0xc3c1ba, 6); }
  b.prism(maps([[772, 1140], [880, 1085], [1005, 1265], [1070, 1400], [905, 1440]]), 0, 27, 0xe4e3dd, { top: 0xd3d4d1 });
  // 商業施設の、大通りの角。縦の細い羽根が並ぶ、丸くふくらんだ壁
  { const corner = maps([[905, 1440], [850, 1310], [800, 1200], [768, 1140], [775, 1108], [805, 1088], [850, 1068], [880, 1065], [930, 1150]]);
    const tall = [24, 27, 31, 35, 37, 36, 33, 29, 25];
    for (let i = 1; i < corner.length; i++) { const [[ax, an], [cx, cn]] = [corner[i - 1], corner[i]]; const n = Math.max(2, Math.round(Math.hypot(cx - ax, cn - an) / 2)); for (let j = 0; j < n; j++) { const [t, q] = [j / n, (j + 1) / n]; const [h0, h1] = [mix(tall[i - 1], tall[i], t), mix(tall[i - 1], tall[i], q)]; const a: [number, number] = [mix(ax, cx, t), mix(an, cn, t)]; const c: [number, number] = [mix(ax, cx, q), mix(an, cn, q)];
      b.mesh().quad([a[0], 0, -a[1]], [c[0], 0, -c[1]], [c[0], 9, -c[1]], [a[0], 9, -a[1]], 0x7a6a58); b.mesh().quad([a[0], 9, -a[1]], [c[0], 9, -c[1]], [c[0], h1, -c[1]], [a[0], h0, -a[1]], j % 2 ? 0xc9cbc8 : 0xa9adac); } }
    b.prism(corner, 24, 24.2, 0xc4c6c3); } b.prism(maps([[1000, 1290], [1110, 1240], [1170, 1330], [1050, 1400]]), 0, 22, 0xdcdbd4);
  b.prism(maps([[1108, 1180], [1190, 1115], [1272, 1200], [1182, 1282]]), 0, 21, 0xdddcd6, { top: 0xcdd0ce }); b.prism(maps([[970, 1120], [1040, 1070], [1095, 1160], [1020, 1200]]), 0, 12, 0xcfcdc4);
  b.prism(maps([[285, 1240], [390, 1195], [420, 1290], [310, 1330]]), 0, 24, 0xcfcac0, { skin: 'GRID' }); b.prism(maps([[410, 1190], [530, 1145], [570, 1260], [450, 1310]]), 0, 38, 0xc9c3b8, { skin: 'GRID' }); b.prism(maps([[390, 1310], [560, 1260], [590, 1370], [420, 1430]]), 0, 30, 0xd3cec4, { skin: 'GRID' });
  // 水路の向こうの学校と団地
  b.prism(maps([[1040, 760], [1100, 720], [1165, 800], [1100, 870]]), 0, 14, 0xd9d8d2, { skin: 'GRID' });
  for (const [px, py, w, h] of [[1190, 530, 52, 15], [1330, 600, 50, 15], [1120, 390, 34, 12], [1300, 330, 44, 14], [1370, 510, 40, 14], [1260, 620, 34, 15]]) { const [x, n] = map(px, py); b.boxAt(x, -n, w, h, 11, 1.13, 0xe2e0d8, { skin: 'GRID' }); }
  { const [x, n] = map(1220, 260); b.ground(b.circle(x, n, 46, 0, 360, 4), 0xcfc3a4, 0.08); }
  b.downtown(-172, -118, 330, 425, 44, [10, 34], [0xe2e0d8, 0xd3cbb8, 0xc9c5bb, 0xb9c1c4]);
  b.downtown(-112, -46, 345, 430, 40, [10, 46], [0xe2e0d8, 0xd3cbb8, 0xc9c5bb, 0xa9b4b9]);
  // 百道浜の街並みと、三角柱の鏡張りの塔
  b.downtown(-30, 9, 400, 440, 16, [16, 40], [0xd9dcdc, 0xc7b8a4, 0xb8c4c9]);
  tower(b);
  hotel(b);
  // 湾の向こうの島と、南の山
  b.range(52, 84, 452, 17, 0x6f8b8c); b.range(92, 124, 455, 14, 0x7891a0); b.range(-84, -28, 450, 34, 0x7a92a0);
}

/** 福岡の海辺の塔。三角柱のガラスの上に、細いアンテナ */
function tower(b: ParkBuilder) {
  // 本当は本塁から約1km。地面の届く所まで縮めて置く。三塁側の人工地盤から見て、ホテルの左どなりに見える位置
  const k = 0.43;
  const [x, z] = [73, -428];
  const tri = (w: number, y: number): P3[] => [0, 1, 2].map((i): P3 => [x + Math.sin(i * 2.094 + 0.3) * w * k, y * k, z + Math.cos(i * 2.094 + 0.3) * w * k]);
  const [lo, hi, tip] = [tri(17, 0), tri(15, 123), tri(3, 150)];
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    b.mesh('GLASS').quad(lo[i], lo[j], hi[j], hi[i], [0x7fa2b6, 0x92b2c2, 0x6e91a6][i], [0, 0, 1.6, 6]);
    b.mesh().quad(hi[i], hi[j], tip[j], tip[i], 0x8fa9b6);
  }
  b.beam([x, 145 * k, z], [x, 234 * k, z], 1.6 * k + 0.4, 0xb4bdc2);
  // となりの、赤茶色の格子の高層住宅。塔と同じ割合で縮める
  b.boxAt(x - 42, z + 6, 34 * k, 104 * k, 30 * k, 0.4, 0xa5553c, { skin: 'GRID' });
  b.boxAt(x - 42, z + 6, 38 * k, 4 * k, 34 * k, 0.4, 0xb8654a, { y: 104 * k });
}

export const FUKUOKA: MlbPark = park({
  id: 'fuk', league: 'NPB', metric: true, name: 'みずほPayPayドーム福岡', capacity: 40029, airView: [22, 34],
  note: '福岡市中央区地行浜。1993年開場、日本で最初の開閉式屋根の球場。旧名は福岡ドーム、福岡Yahoo! JAPANドーム（ヤフードーム）、福岡ヤフオク!ドーム、福岡PayPayドーム（英語名 Mizuho PayPay Dome Fukuoka）。外野の柵の後ろにホームランテラス。将来用で、試合の会場にはまだ選ばれない。',
  fence: [[-45, 100], [-31, 105.2], [-17.5, 113.2], [-12, 117], [-6, 121.3], [0, 122], [6, 121.3], [12, 117], [17.5, 113.2], [31, 105.2], [45, 100]],
  tops: [[-45, 4.2], [45, 4.2]], solid: 2.7,
  // 客席の図面を写し取ったときの値。いまの壁は foulDrawings.ts
  backstop: 20.5, wallColor: WALL, surface: 'ARTIFICIAL_TURF',
  marks: [[-42.8, '100'], [0, '122'], [42.8, '100']],
  look: {
    seats: [SEAT], wall: 0x8f8276, ground: 0x8b8a86, crowd: 0.5,
    plan: {
      stands: [
        lower(78, 112, [DARK, SEAT, SEAT, SEAT]), lower(112, 146.6, [DARK, DARK, DARK, SEAT]), lower(147, 213, [DARK]), lower(213.4, 248, [DARK, DARK, DARK, SEAT]), lower(248, 282, [DARK, SEAT, SEAT, SEAT]),
        { from: 78, to: 146, d0: { rows: FIELD_R, col: 1 }, d1: { rows: FIELD_R, col: 2 }, survey: FIELD_R, slope: 0.1, colors: [0x7d2c33, DARK, 0x7d2c33, DARK, 0x7d2c33, DARK, 0x7d2c33, DARK] },
        { from: 214, to: 282, d0: { rows: FIELD_L, col: 1 }, d1: { rows: FIELD_L, col: 2 }, survey: FIELD_L, slope: 0.1, colors: [0x7d2c33, DARK, 0x7d2c33, DARK, 0x7d2c33, DARK, 0x7d2c33, DARK] },
        upper(78, 146, [SEAT]), upper(146, 214, [DARK, DARK, SEAT]), upper(214, 226, [SEAT]), upper(226, 233, [SEAT, DARK]), upper(233, 282, [SEAT]),
        out(-78, -5.6), out(-5.6, 5.6, { dark: true }), out(5.6, 78),
        { from: -74, to: -9, d0: 0.35, d1: ring(REAR.r - 0.1), y0: TERRACE_Y, slope: 0, colors: [DARK], bare: true }, { from: 9, to: 74, d0: 0.35, d1: ring(REAR.r - 0.1), y0: TERRACE_Y, slope: 0, colors: [DARK], bare: true },
      ],
    },
    board: { shape: 'WIDE', color: 0x0e1114, width: 60, h: 15, y: 19, deg: 0, back: 22, lineups: 0x1d2a44 },
    scenery: [],
  },
  ground: {
    infield: { k: 'CUTOUT', base: 3.7, home: 4 }, dirt: 0xc9672f, mound: 0xb0703c, turf: 0x99b93d, mow: { k: 'NONE', w: 6, amp: 0 },
    track: { out: 4.6, side: 0, back: 0, color: 0xb8502c, turf: true, noLine: true },
    // line は、客席の図面を写し取ったときの壁。いまの壁の形は foulDrawings.ts（2026年の場内写真とも合う）
    foul: { wide: 19.3, pole: 1.6, bend: 26.6, line: [[0, 19.3], [9.4, 19.3], [26.6, 19.3], [28, 16.6], [29.5, 14.4], [32.3, 11.8], [35.1, 9.2], [40.6, 6.5], [44.7, 4.7], [52.9, 2.4], [66, 1.8]] },
    rail: K.orange, pole: 0xf09a26, poleH: 17, dugout: 0x17392e, dugoutIn: [0x15332a, 0x2a4a3e],
  },
  net: { top: 9.5, reach: 46 },
  apron: false,
  build(b) { inside(b); outside(b); town(b); },
});

