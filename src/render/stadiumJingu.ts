import { stadiumLabel } from '../core/stadiumNames';
import { CPU_CANVAS } from './cpuCanvas';
import * as THREE from 'three';
import { DUGOUT_DEPTH_M, dugoutOf, GATE_HALF_M, lineToField } from './openingPlan';
import { behind, lenAtDeg, planLoop, planStandY, spanAt, spotAt } from './planShape';
import { groundProfileOf } from './groundProfile';
import { computeStadiumBoundaryMetrics, fenceDistance, foulWallAt, type StadiumSpec } from './stadium';
import type { ScoreboardData, ScoreboardPainter } from './stadiumParts';
import type { StadiumLook } from './stadiumLookKit';
import { canvasTexture, Mesher, meshNetMaterial, NET_TILE_M, type P3 } from './meshKit';

/**
 * 明治神宮野球場だけの作り込み（得点板のまわり・外野席の上の網・ネット裏の屋根・外観・周辺）。
 *
 * 得点板は表示面 27.2×12.0m・外形 28.9×14.3×3.0m（公表値）。ほかの位置と大きさは、航空写真と、
 * ネット裏からの映像に外形の幅を当てて測った。看板は位置・形・色だけを実物に合わせ、広告や商標は描かない。
 */
export const JINGU = '明治神宮野球場';
/** 2つに分けて掲げる球場名（「外苑の杜」と「球場」）。分けられない名前は、1つめだけに出す */
const nameHalves = (): [string, string] => {
  const label = stadiumLabel(JINGU);
  const m = /^(.+?)(野?球場|スタジアム|ドーム|パーク)$/.exec(label);
  return m ? [m[1], m[2]] : [label, ''];
};

const BOARD = { w: 27.2, h: 12, outW: 28.9, outH: 14.3, depth: 3, bottom: 14.2, front: 149.6 };
const TAUPE = 0x8f8580;
const TERRACOTTA = 0xc07762;
const SANS = '"Yu Gothic", "Hiragino Sans", sans-serif';

/** 文字の入った1枚の看板 */
function sign(g: THREE.Group, w: number, h: number, at: P3, yaw: number, paper: string | null, ink: string, str: string, o: { vertical?: boolean; size?: number } = {}): THREE.Mesh {
  const W = w >= h ? 1024 : Math.round((1024 * w) / h);
  const H = w >= h ? Math.max(32, Math.round((1024 * h) / w)) : 1024;
  const tex = canvasTexture(W, H, (c) => {
    if (paper) {
      c.fillStyle = paper;
      c.fillRect(0, 0, W, H);
    }
    c.fillStyle = ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const size = Math.round(Math.min(W, H) * (o.size ?? 0.56));
    c.font = `bold ${size}px ${SANS}`;
    if (o.vertical) [...str].forEach((ch, i) => c.fillText(ch, W / 2, H * ((i + 0.5) / str.length)));
    else c.fillText(str, W / 2, H * 0.53, W * 0.92);
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: !paper, depthWrite: Boolean(paper) }));
  mesh.position.set(...at);
  mesh.rotation.y = yaw;
  g.add(mesh);
  return mesh;
}

const KANJI = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五'];
const [AMBER, WHITE] = ['#ffab52', '#e6e9e8'];

/** 盤面。両端に縦の看板、その内側に両校の打順、中央の上にカウント、まん中に回ごとの得点 */
export function paintJinguFace(c: CanvasRenderingContext2D, W: number, H: number, d: ScoreboardData | null) {
  c.fillStyle = '#0b0d0f';
  c.fillRect(0, 0, W, H);
  c.textBaseline = 'middle';
  const text = (str: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center', max?: number) => {
    c.font = `bold ${Math.round(size)}px ${SANS}`;
    c.textAlign = align;
    c.fillStyle = color;
    c.fillText(str, x, y, max);
  };
  // 両端の縦長の看板：上に白い四角、下は水色の地に白い文字
  for (const x of [0.017, 0.871]) {
    const [x0, w] = [W * x, W * 0.112];
    c.fillStyle = '#f4f7f8';
    c.fillRect(x0, H * 0.03, w, H * 0.16);
    text('白球', x0 + w / 2, H * 0.115, W * 0.04, '#1c57a5');
    c.fillStyle = '#1f9fdc';
    c.fillRect(x0, H * 0.19, w, H * 0.78);
    [...'全力応援'].forEach((ch, i) => text(ch, x0 + w / 2, H * (0.29 + i * 0.19), W * 0.074, '#ffffff'));
  }
  const row = (H * 0.93) / 10;
  const y = (i: number) => H * 0.035 + row * (i + 0.5);
  const short = (name: string) => name.replace(/(高等学校|高校|高)$/, '') || name;
  ([[d?.nameA, d?.lineupA, 'A', 0.139], [d?.nameB, d?.lineupB, 'B', 0.743]] as const).forEach(([name, lineup, side, x]) => {
    const [x0, w] = [W * x, W * 0.118];
    c.fillStyle = '#15181b';
    for (let i = 0; i < 9; i++) {
      c.fillRect(x0, y(i + 1) - row * 0.43, w * 0.19, row * 0.86);
      c.fillRect(x0 + w * 0.23, y(i + 1) - row * 0.43, w * 0.77, row * 0.86);
    }
    if (name) text(short(name), x0 + w / 2, y(0), row * 0.74, WHITE, 'center', w);
    for (let i = 0; i < 9; i++) {
      const b = lineup?.batters[i];
      const now = d?.batting === side && lineup?.current === i;
      if (now) {
        c.fillStyle = '#ff4a35';
        c.fillRect(x0 - W * 0.006, y(i + 1) - row * 0.4, W * 0.004, row * 0.8);
      }
      if (!b) continue;
      text(b.pos, x0 + w * 0.095, y(i + 1), row * 0.7, now ? '#ffffff' : WHITE, 'center', w * 0.18);
      text(b.name, x0 + w * 0.615, y(i + 1), row * 0.76, now ? '#fff0cf' : AMBER, 'center', w * 0.74);
    }
  });

  // 上の段：TIME・JUDGE の見出しと、縦に並ぶカウント
  text('TIME', W * 0.325, y(0), row * 0.7, WHITE);
  text('JUDGE', W * 0.42, y(0), row * 0.7, WHITE);
  const lamps = [['B', d?.balls ?? 0, 3, '#4be07c'], ['S', d?.strikes ?? 0, 2, '#ffd23f'], ['O', d?.outs ?? 0, 2, '#ff5a4a']] as const;
  lamps.forEach(([label, on, max, lit], r) => {
    const yy = y(0) + row * 0.82 * r;
    text(label, W * 0.505, yy, row * 0.72, WHITE);
    for (let i = 0; i < max; i++) {
      c.fillStyle = i < on ? lit : '#22272b';
      c.beginPath();
      c.arc(W * (0.535 + i * 0.024), yy, row * 0.31, 0, Math.PI * 2);
      c.fill();
    }
  });
  text('AV', W * 0.655, y(0), row * 0.66, WHITE);
  text('HR', W * 0.655, y(0) + row * 0.82, row * 0.66, WHITE);

  // 得点。上から 安打・先攻・回・後攻・安打
  const innings = Math.max(9, d?.lineA.length ?? 0, d?.lineB.length ?? 0);
  const from = innings - 9;
  const x = (i: number) => W * (0.322 + i * 0.0378);
  const rx = W * 0.688;
  const [ha, ra, head, rb, hb] = [0.325, 0.42, 0.51, 0.6, 0.695].map((k) => H * k);
  c.fillStyle = '#15181b';
  for (let i = 0; i < 9; i++) for (const yy of [ra, rb]) c.fillRect(x(i) - W * 0.0165, yy - row * 0.5, W * 0.033, row);
  for (const yy of [ra, rb]) c.fillRect(rx - W * 0.022, yy - row * 0.5, W * 0.044, row);
  for (let i = 0; i < 9; i++) text(KANJI[from + i] ?? String(from + i + 1), x(i), head, row * 0.6, WHITE, 'center', W * 0.034);
  text('R', rx, head, row * 0.66, WHITE);
  ([[d?.nameA, d?.lineA, d?.totalA, d?.hitsA, ra, ha], [d?.nameB, d?.lineB, d?.totalB, d?.hitsB, rb, hb]] as const).forEach(([name, line, total, hits, yy, hy]) => {
    text('H', W * 0.285, hy, row * 0.56, WHITE);
    if (!name) return;
    text([...short(name)][0], W * 0.285, yy, row * 0.86, WHITE);
    for (let i = 0; i < 9; i++) text(line?.[from + i] ?? '', x(i), yy, row * 0.98, AMBER);
    text(String(total), rx, yy, row * 1.02, '#ffd39a', 'center', W * 0.042);
    text(String(hits), rx, hy, row * 0.6, AMBER);
  });
  // 下の段：両わきに失策、まん中は案内
  for (const [ex, v] of [[0.285, d?.errorsA], [0.688, d?.errorsB]] as const) {
    text('E', W * ex, H * 0.81, row * 0.72, WHITE);
    if (v !== undefined) text(String(v), W * ex, H * 0.9, row * 0.78, AMBER);
  }
  const up = d?.batting === 'A' ? d.lineupA : d?.batting === 'B' ? d.lineupB : undefined;
  const now = up?.batters[up.current];
  if (now) text(`${up.current + 1}番  ${now.name}`, W * 0.487, H * 0.855, row * 1.1, AMBER, 'center', W * 0.34);
  else text(d ? `${short(d.nameA)} 対 ${short(d.nameB)}` : stadiumLabel(JINGU), W * 0.487, H * 0.855, row * 1.05, AMBER, 'center', W * 0.34);
}

/** ネット裏の屋根の上の小さな得点板 */
function paintSub(c: CanvasRenderingContext2D, W: number, H: number, d: ScoreboardData | null) {
  c.fillStyle = '#0b0d0f';
  c.fillRect(0, 0, W, H);
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  const t = (s: string, x: number, y: number, k: number, color: string, max: number) => {
    c.font = `bold ${Math.round(H * k)}px ${SANS}`;
    c.fillStyle = color;
    c.fillText(s, W * x, H * y, W * max);
  };
  if (!d) {
    t(nameHalves()[0], 0.5, 0.35, 0.26, WHITE, 0.9);
    t(nameHalves()[1], 0.5, 0.7, 0.26, WHITE, 0.9);
    return;
  }
  ([[d.nameA, d.totalA, 0.2], [d.nameB, d.totalB, 0.48]] as const).forEach(([name, n, y]) => {
    t(name.replace(/(高等学校|高校|高)$/, '') || name, 0.36, y, 0.2, WHITE, 0.62);
    t(String(n), 0.84, y, 0.26, AMBER, 0.24);
  });
  t(`B${d.balls}  S${d.strikes}  O${d.outs}`, 0.5, 0.82, 0.2, '#8fe39b', 0.9);
}

/** 得点板と、その下から外の壁までの、中堅の建物ひとまとまり */
export function buildJinguBoard(parent: THREE.Group, spec: StadiumSpec, look: StadiumLook, scale: number, faceName: string, clock: (c: CanvasRenderingContext2D, r: number) => void): ScoreboardPainter {
  const g = new THREE.Group();
  parent.add(g);
  const m = new Mesher();
  const F = -BOARD.front;
  const top = BOARD.bottom + BOARD.outH;
  // 黒い箱と縁
  m.box([0, BOARD.bottom, F - BOARD.depth / 2], BOARD.outW, BOARD.outH, BOARD.depth, 0, 0x191c1f);
  m.box([0, top, F - BOARD.depth / 2], BOARD.outW + 0.3, 0.25, BOARD.depth + 0.3, 0, 0x2a2e31);
  // 上に載る、時計をはさんだ銀色の看板。点検の手すりと旗竿3本
  const crown = F - 1;
  m.box([0, top + 0.45, crown], 15.4, 2.5, 0.8, 0, 0xc9cdcf);
  for (const x of [-6.6, -3.4, 3.4, 6.6]) m.beam([x, top, crown], [x, top + 0.6, crown], 0.22, 0x6d7276);
  m.box([0, top + 0.3, crown + 0.1], 3.7, 3.7, 1, 0, 0xdfe5e9);
  for (const [x, tall] of [[-10.2, 7.5], [0, 10.5], [10.2, 7.5]] as const) m.beam([x, top, F - 2.2], [x, top + tall, F - 2.2], 0.14, 0xe1e4e5);
  m.beam([-14, top + 1.1, F - 2.8], [14, top + 1.1, F - 2.8], 0.07, 0xaeb3b6);
  for (let i = 0; i <= 10; i++) m.beam([-14 + i * 2.8, top, F - 2.8], [-14 + i * 2.8, top + 1.1, F - 2.8], 0.07, 0xaeb3b6);
  sign(g, 5.4, 1.7, [-4.75, top + 1.7, crown + 0.43], 0, '#d3d7d9', '#23292d', nameHalves()[0], { size: 0.62 });
  sign(g, 5.4, 1.7, [4.75, top + 1.7, crown + 0.43], 0, '#d3d7d9', '#23292d', nameHalves()[1], { size: 0.62 });
  const dial = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 3.3), new THREE.MeshBasicMaterial({ map: canvasTexture(256, 256, (c) => clock(c, 128)) }));
  dial.position.set(0, top + 2.15, crown + 0.63);
  g.add(dial);

  // 板のすぐ下の、3色の看板の段
  const row = F + 1.2;
  m.box([0, 9.4, row - 0.7], 43.6, 0.4, 1.6, 0, 0x5d6165);
  m.box([0, 9.6, row - 1.4], 43.6, 4.5, 0.4, 0, 0x33383c);
  sign(g, 14.6, 4.3, [-14.45, 12, row], 0, '#d0282d', '#ffffff', 'フェアプレー', { size: 0.5 });
  sign(g, 13.3, 2.7, [0, 11.2, row], 0, '#4fb4dc', '#ffffff', '一球に心をこめて', { size: 0.62 });
  sign(g, 14.8, 4.3, [14.4, 12, row], 0, '#f5c21b', '#23201a', '全力プレー', { size: 0.5 });

  // 看板の段の手前の、灰色の平らな屋根の建物
  m.box([0, 0, -142], 43.6, 8.5, 14.4, 0, 0x9d9b97);
  m.box([0, 8.5, -142], 44.6, 0.45, 14.8, 0, 0xc3c3bf);
  for (const s of [-1, 1]) m.box([s * 12.5, 8.95, -137.6], 1.1, 0.9, 0.6, 0, 0xeef0f0);
  // 打者の正面：黒い枠の壁。試合中は暗い面、試合前は看板の面が見える
  m.box([0, 0, -134.9], 31, 8.4, 0.7, 0, 0x15191c);
  m.box([0, 8.4, -134.8], 31.4, 0.3, 1.1, 0, 0x24292d);
  for (const x of [-15.2, -8.7, 8.7, 15.2]) m.box([x, 0, -134.4], 0.35, 8.4, 0.3, 0, 0x262b2f);
  const before = [
    sign(g, 16.4, 5.3, [0, 4.5, -134.2], 0, '#f1f3f2', '#1d4a94', stadiumLabel(JINGU), { size: 0.42 }),
    sign(g, 6.1, 4.2, [-11.95, 4.4, -134.2], 0, '#1c3a78', '#ffffff', '一球', { size: 0.5 }),
    sign(g, 6.1, 4.2, [11.95, 4.4, -134.2], 0, '#1c3a78', '#ffffff', '入魂', { size: 0.5 }),
  ];
  // その手前の、カメラ席と低い通路
  m.box([0, 0, -128.4], 30.4, 1.35, 11.4, 0, 0x4a4f52);
  m.box([0, 1.35, -123.2], 30.4, 0.75, 0.3, 0, 0x1d3f80);
  for (const s of [-1, 1]) {
    m.box([s * 9.6, 1.35, -129.8], 10.6, 0.25, 2.8, 0, 0x7d8285);
    m.box([s * 15.3, 0, -128.6], 0.4, 2.7, 11.6, 0, 0x9fa3a3);
  }

  // 左右の外野席の上に立つ、白い大きな看板。外から白い柱で支える
  for (const s of [-1, 1]) {
    const a = s * 13.4 * (Math.PI / 180);
    const [x, z, yaw] = [146 * Math.sin(a), -146 * Math.cos(a), -a];
    const p = (lx: number, y: number, lz: number): P3 => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), y, z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
    m.box(p(0, 12.8, -0.6), 15, 4.6, 0.9, yaw, 0x3d4042);
    for (const lx of [-5.2, 0, 5.2]) m.beam(p(lx, 0, -2.6), p(lx, 14.5, -1.2), 0.75, 0xe8eaea);
    sign(g, 14.6, 4.2, p(0, 15.1, -0.1), yaw, '#f4f5f3', '#2c3338', s < 0 ? '白球に夢を' : 'ようこそ球場へ', { size: 0.46 });
  }

  // 外から見た中堅の大きな壁。下は鉄骨の斜めの柱で支えられ、奥に通用口
  const back = F - BOARD.depth;
  m.box([0, 6, back - 0.5], 29.4, top - 6.2, 1, 0, TAUPE);
  for (let y = 8.4; y < top - 1; y += 2.4) m.box([0, y, back - 1.02], 29.4, 0.09, 0.05, 0, 0x7d736f);
  m.quad([-14.7, 6, back - 1], [14.7, 6, back - 1], [14.7, 5.2, F + 1], [-14.7, 5.2, F + 1], 0x5f5956);
  for (const s of [-1, 1]) {
    m.box([s * 18.4, 5.2, back + 0.6], 7.4, 4.6, 1.8, 0, 0xa59a94);
    m.box([s * 18.4, 0, back + 1.8], 7.4, 5.2, 0.6, 0, TERRACOTTA);
  }
  for (let i = 0; i < 6; i++) {
    const x = -13.5 + i * 5.4;
    m.beam([x, 0, back - 2.4], [x, 6.2, back + 0.6], 0.55, 0x6e6763);
    m.beam([x, 0, back - 2.4], [x + (i < 3 ? 2.7 : -2.7), 6, back - 0.4], 0.28, i === 2 || i === 3 ? 0xe2b52c : 0x7a726e);
  }
  sign(g, 21, 2.3, [0, 23.6, back - 1.1], Math.PI, null, '#ece8e2', stadiumLabel(JINGU), { size: 0.86 });
  sign(g, 8, 1.4, [0, 8.6, back - 1.1], Math.PI, null, '#f0eeea', '外野中央', { size: 0.86 });
  // 入口の前の、丸い植え込みと車止め
  for (const [x, z, r] of [[-11, back - 11, 3.2], [9, back - 12, 3.8], [24, back - 9, 2.6]] as const) for (let k = 0; k < 14; k++) {
    const e = (q: number, rr: number, y: number): P3 => [x + Math.cos((q / 14) * Math.PI * 2) * rr, y, z + Math.sin((q / 14) * Math.PI * 2) * rr];
    m.quad(e(k, r, 0), e(k + 1, r, 0), e(k + 1, r * 0.86, 0.8), e(k, r * 0.86, 0.8), k % 2 ? 0x47703c : 0x3f6637);
    m.quad(e(k, r * 0.86, 0.8), e(k + 1, r * 0.86, 0.8), e(k + 1, 0, 1.15), e(k, 0, 1.15), k % 2 ? 0x54804a : 0x4a7540);
  }
  for (let i = 0; i < 9; i++) m.beam([-16 + i * 4, 0, back - 19], [-16 + i * 4, 0.95, back - 19], 0.22, 0x26292b);
  g.add(m.build());

  const [W, H] = [1024 * scale, Math.round((1024 * scale * BOARD.h) / BOARD.w)];
  const screen = (w: number, h: number, W2: number, H2: number, at: P3, yaw: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = W2;
    canvas.height = H2;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
    mesh.position.set(...at);
    mesh.rotation.y = yaw;
    g.add(mesh);
    return { mesh, tex, c: canvas.getContext('2d', CPU_CANVAS)! };
  };
  const main = screen(BOARD.w, BOARD.h, W, H, [0, BOARD.bottom + BOARD.outH / 2, F + 0.05], 0);
  main.mesh.name = faceName;
  // ネット裏の屋根の上（外形 6.8×4.2m、表示 6.4×3.6m）
  const loop = planLoop(spec, look);
  const subZ = behind(spotAt(loop, lenAtDeg(loop, 180)), 27).z;
  const holder = new Mesher();
  holder.box([0, 30.6, subZ + 0.5], 6.8, 4.2, 0.9, 0, 0x1b1f22);
  for (const x of [-2.6, 2.6]) holder.beam([x, 27.5, subZ + 0.6], [x, 31, subZ + 0.6], 0.3, 0x8f979b);
  g.add(holder.build());
  const sub = screen(6.4, 3.6, 512, 288, [0, 32.7, subZ], Math.PI);
  const paint: ScoreboardPainter = (d) => {
    paintJinguFace(main.c, W, H, d);
    paintSub(sub.c, 512, 288, d);
    main.tex.needsUpdate = true;
    sub.tex.needsUpdate = true;
    for (const s of before) s.visible = d === null;
  };
  paint(null);
  return paint;
}

/** 客席のいちばん上に並ぶ細い柱と網、フェンスの白い文字、正面の看板と庇、まわりの建物 */
export function addJinguParts(g: THREE.Group, spec: StadiumSpec, look: StadiumLook) {
  const m = new Mesher();
  const net = new Mesher();
  const loop = planLoop(spec, look);
  for (const st of look.plan!.stands) {
    if (st.d0 !== 0) continue;
    const [l0, l1] = [lenAtDeg(loop, st.from), lenAtDeg(loop, st.to)];
    const mid = ((((st.from + st.to) / 2 + 540) % 360) - 180);
    // 2階席のうしろには網がない
    if (Math.abs(mid) > 158) continue;
    const out = Math.abs(mid) < 101;
    const spotOf = (t: number) => {
      const w = spotAt(loop, l0 + (l1 - l0) * t);
      const d = spanAt(st.d1, t, w);
      return { ...behind(w, d - 0.25), y: planStandY(st, w, t, d), ox: w.ox, oz: w.oz };
    };
    const tall = out ? 6.4 : 5;
    const long = Math.hypot(spotOf(0).x - spotOf(0.5).x, spotOf(0).z - spotOf(0.5).z) + Math.hypot(spotOf(1).x - spotOf(0.5).x, spotOf(1).z - spotOf(0.5).z);
    const n = Math.max(2, Math.round(long / 5.2));
    for (let i = 0; i <= n; i++) {
      const a = spotOf(i / n);
      // 得点板の下の看板の段には、網をかけない
      if (Math.abs(a.x) < 22.4 && a.z < 0) continue;
      m.beam([a.x, a.y, a.z], [a.x, a.y + tall, a.z], 0.16, 0xd8dcde);
      if (i === n) break;
      const b = spotOf((i + 1) / n);
      const len = Math.hypot(a.x - b.x, a.z - b.z);
      for (const k of [1, 0.5]) m.beam([a.x, a.y + tall * k, a.z], [b.x, b.y + tall * k, b.z], 0.04, 0xaab0b3);
      net.quad([a.x, a.y + 0.9, a.z], [b.x, b.y + 0.9, b.z], [b.x, b.y + tall, b.z], [a.x, a.y + tall, a.z], 0xffffff, [0, 0, len / NET_TILE_M, tall / NET_TILE_M]);
      // 最上段のうしろは青い壁。外野では、そこに白い看板が掛かる
      if (len > 1) {
        const w = (e: typeof a, y: number): P3 => [e.x - e.ox * 0.12, e.y + y, e.z - e.oz * 0.12];
        m.quad(w(a, 0), w(b, 0), w(b, 1.25), w(a, 1.25), 0x2558a4);
      }
      if (out && i % 4 === 1 && len > 3) {
        const q = (t: number, y: number): P3 => [a.x + (b.x - a.x) * t - a.ox * 0.2, a.y + (b.y - a.y) * t + y, a.z + (b.z - a.z) * t - a.oz * 0.2];
        m.quad(q(0.04, 0.35), q(0.96, 0.35), q(0.96, 1.5), q(0.04, 1.5), 0xf0f2f1);
      }
    }
  }
  const mesh = net.build();
  (mesh.material as THREE.Material).dispose();
  mesh.material = meshNetMaterial('28, 38, 52', 0.3);
  mesh.raycast = () => {};
  g.add(mesh);
  addFenceWords(g, spec);
  addDugoutWords(g, m, spec);
  addFront(g, m, spec, look);
  addAround(m);
  g.add(m.build());
}

/** 青いフェンスに並ぶ白い文字。広告ではなく、球場の名前などの決まり文句 */
function addFenceWords(g: THREE.Group, spec: StadiumSpec) {
  const words = ['PLAY BALL', stadiumLabel(JINGU), 'FAIR PLAY', '全力プレー', 'NEVER GIVE UP', '感謝と尊敬', 'TOKYO', '白球に夢を'];
  const rowH = 96;
  const tex = canvasTexture(1024, rowH * words.length, (c) => {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#f3f5f6';
    words.forEach((w, i) => {
      c.font = `bold ${/[A-Z]/.test(w) ? 80 : 84}px ${SANS}`;
      c.fillText(w, 512, rowH * (i + 0.53), 960);
    });
  });
  const m = new Mesher();
  const RAD = Math.PI / 180;
  const half = 2.5;
  let k = 0;
  for (let deg = 5.5; deg < 39; deg += 5.6) for (const s of [-1, 1]) {
    const i = k++ % words.length;
    const n = 6;
    const p = (t: number, y: number): P3 => {
      const a = (s * deg + half * (2 * t - 1)) * RAD;
      const r = fenceDistance(spec, a) - 0.07;
      return [r * Math.sin(a), y, -r * Math.cos(a)];
    };
    const [v0, v1] = [1 - (i + 1) / words.length, 1 - i / words.length];
    for (let j = 0; j < n; j++) m.quad(p(j / n, 0.32), p((j + 1) / n, 0.32), p((j + 1) / n, 1.5), p(j / n, 1.5), 0xffffff, [j / n, v0, (j + 1) / n, v1]);
  }
  // 内野の低い壁。ダグアウトの先からポールの手前まで
  const bm = computeStadiumBoundaryMetrics(spec);
  for (const s of [-1, 1] as const) for (let q = 0; q < 5; q++) {
    const i = (q * 3 + (s > 0 ? 1 : 0)) % words.length;
    const p = (t: number, y: number): P3 => {
      const l = 36 + q * 9.5 + 5.6 * (s > 0 ? t : 1 - t);
      const w = foulWallAt(bm, s, l) - 0.06;
      return [s * (l + w) * Math.SQRT1_2, y, (w - l) * Math.SQRT1_2];
    };
    const [v0, v1] = [1 - (i + 1) / words.length, 1 - i / words.length];
    for (let j = 0; j < 5; j++) m.quad(p(1 - j / 5, 0.3), p(1 - (j + 1) / 5, 0.3), p(1 - (j + 1) / 5, 1.05), p(1 - j / 5, 1.05), 0xffffff, [j / 5, v0, (j + 1) / 5, v1]);
  }
  const mesh = m.build(tex, true);
  Object.assign(mesh.material, { transparent: true, depthWrite: false });
  g.add(mesh);
}

/** ダグアウトの水色の屋根の白い文字。ブルペンの板と白線 */
function addDugoutWords(g: THREE.Group, m: Mesher, spec: StadiumSpec) {
  const rows = [stadiumLabel(JINGU), 'ようこそ球場へ'];
  const tex = canvasTexture(1024, 256, (c) => {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#f3f5f6';
    c.font = `bold 104px ${SANS}`;
    rows.forEach((w, i) => c.fillText(w, 512, 128 * (i + 0.53), 960));
  });
  const words = new Mesher();
  const ground = groundProfileOf(spec);
  for (const side of [-1, 1] as const) {
    const d = dugoutOf(spec, side);
    if (!d || !ground?.awning) continue;
    const { tilt, over } = ground.awning;
    const pMid = d.wall + (DUGOUT_DEPTH_M - over) / 2 - 0.05;
    const p = (s: number, off: number): P3 => {
      const f = lineToField(side, s, pMid + off);
      return [f.x, 2.52 + 0.12 + 0.075 + off * Math.tan(tilt), f.z];
    };
    // 客席の側から読める向き
    const mid = (d.s0 + d.s1) / 2;
    const [a, b] = side > 0 ? [mid - 5.6, mid + 5.6] : [mid + 5.6, mid - 5.6];
    const v = side > 0 ? 0 : 0.5;
    // ベンチの柵に掛かる、赤い当て物。中央の扉は開くので避ける
    for (const [s0, s1, row] of [[d.s0 + 0.3, d.gateS - GATE_HALF_M - 0.2, 0], [d.gateS + GATE_HALF_M + 0.2, d.s1 - 0.3, 0.5]] as const) {
      const q = (s: number, y: number, off = 0): P3 => {
        const f = lineToField(side, s, d.wall - 0.17 - off);
        return [f.x, y, f.z];
      };
      const [l, r] = side > 0 ? [s0, s1] : [s1, s0];
      m.quad(q(l, 0.5), q(r, 0.5), q(r, 1), q(l, 1), 0xc3322f);
      const c = (l + r) / 2;
      const half = Math.sign(l - r) * Math.min(1.9, Math.abs(r - l) / 2 - 0.1);
      words.quad(q(c - half, 0.5, 0.02), q(c + half, 0.5, 0.02), q(c + half, 1, 0.02), q(c - half, 1, 0.02), 0xffffff, [0, row, 1, row + 0.5]);
    }
    // ダグアウトと記録室のあいだの、灰色の窓の小部屋
    const bm = computeStadiumBoundaryMetrics(spec);
    const [h0, h1] = [bm.sideWallStartS + 0.05, d.s0 - 0.15];
    const cell = (s: number, y: number, off: number): P3 => {
      const f = lineToField(side, s, d.wall + off);
      return [f.x, y, f.z];
    };
    const slab = (s0: number, s1: number, y0: number, y1: number, off: number, color: number) => {
      const [l, r] = side > 0 ? [s0, s1] : [s1, s0];
      m.quad(cell(l, y0, off), cell(r, y0, off), cell(r, y1, off), cell(l, y1, off), color);
    };
    slab(h0, h1, 1.3, 2.2, 0.02, 0x2350a0);
    slab(h0 + 0.12, h1 - 0.12, 1.42, 2.08, -0.01, 0x8d9aa0);
    slab((h0 + h1) / 2 - 0.03, (h0 + h1) / 2 + 0.03, 1.42, 2.08, -0.03, 0x1b3f80);
    m.quad(cell(h0, 2.2, 0.02), cell(h1, 2.2, 0.02), cell(h1, 2.2, 1.2), cell(h0, 2.2, 1.2), 0x2f66b4);
    words.quad(p(a, 0.8), p(b, 0.8), p(b, -0.75), p(a, -0.75), 0xffffff, [0, v, 1, v + 0.5]);
    const pen = ground.pens;
    if (!pen) continue;
    const [q0, q1] = [pen[2] + 0.8, pen[3] - 0.8];
    for (const q of [q0 + 0.2, q1 - 0.2]) for (const [s, w, h] of [[pen[0] + 0.75, 0.43, 0.43], [pen[1] - 0.8, 0.15, 0.6]] as const) {
      const at = (ds: number, dp: number): P3 => {
        const f = lineToField(side, s + ds * w / 2, q + dp * h / 2);
        return [f.x, 0.045, f.z];
      };
      m.quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), 0xf4f4f0);
    }
  }
  const mesh = words.build(tex, true);
  Object.assign(mesh.material, { transparent: true, depthWrite: false });
  g.add(mesh);
}

/** 正面（ネット裏の外側）：球場名の看板、庇、足もとの窓口 */
function addFront(g: THREE.Group, m: Mesher, spec: StadiumSpec, look: StadiumLook) {
  const loop = planLoop(spec, look);
  const upper = look.plan!.stands.find((s) => s.d0 !== 0)!;
  const at = (deg: number, more: number) => {
    const w = spotAt(loop, lenAtDeg(loop, deg));
    return behind(w, (upper.d1 as number) + more);
  };
  const n = 16;
  for (let i = 0; i < n; i++) {
    const [a, b] = [164 + (32 * i) / n, 164 + (32 * (i + 1)) / n];
    const [p, q, r, s] = [at(a, 0.1), at(b, 0.1), at(b, 4.2), at(a, 4.2)];
    // 庇
    m.quad([p.x, 5, p.z], [q.x, 5, q.z], [r.x, 4.7, r.z], [s.x, 4.7, s.z], 0xb9b6af);
    m.quad([p.x, 4.4, p.z], [q.x, 4.4, q.z], [r.x, 4.4, r.z], [s.x, 4.4, s.z], 0x6d6a65);
    m.quad([s.x, 4.4, s.z], [r.x, 4.4, r.z], [r.x, 5, r.z], [s.x, 5, s.z], 0xc9c6bf);
    if (i % 2 === 0) m.beam([s.x, 0, s.z], [s.x, 4.4, s.z], 0.45, 0xa9a69f);
  }
  const c = at(180, 0.55);
  m.box([c.x, 10.6, c.z - 0.3], 21, 2.6, 0.5, 0, 0x57534f);
  sign(g, 20.4, 2.2, [c.x, 11.9, c.z + 0.02], 0, '#57534f', '#f4f2ec', stadiumLabel(JINGU), { size: 0.8 });
  // 庇の上の青い札と、切符売り場の文字
  const e = at(180, 4.3);
  sign(g, 7, 1, [c.x - 8, 5.6, e.z + 0.02], 0, null, '#f2f4f5', 'TICKETS', { size: 0.95 });
  for (const s of [-1, 1]) sign(g, 2.6, 1.1, [c.x + 8 + s * 1.5, 5.6, e.z + 0.02], 0, '#1f4f9d', '#f4f6f7', s < 0 ? '一塁' : '三塁', { size: 0.6 });
}

/** 国立競技場、三塁側の高い建物、第二球場の跡の工事の囲い、ラグビー場、絵画館。[右翼側へ, 中堅側へ] m */
function addAround(m: Mesher) {
  const P = (x: number, up: number, y = 0): P3 => [x, y, -up];

  // 国立競技場：木の軒が重なる楕円の外周と、まん中の開いた白い屋根（遠いぶん、見かけの大きさを保って手前へ寄せる）
  const N = 56;
  const oval = (i: number, kx: number, ky: number, y: number): P3 => {
    const a = (i / N) * Math.PI * 2;
    // 楕円より角の張った形
    const f = (v: number) => Math.sign(v) * Math.abs(v) ** 0.85;
    return P(-290 + kx * f(Math.cos(a)), 255 + ky * f(Math.sin(a)), y);
  };
  for (let i = 0; i < N; i++) {
    const band = (r: number, y0: number, y1: number, color: number) => m.quad(oval(i, 100 - r, 136 - r, y0), oval(i + 1, 100 - r, 136 - r, y0), oval(i + 1, 100 - r, 136 - r, y1), oval(i, 100 - r, 136 - r, y1), color);
    band(7, 0, 26, i % 2 ? 0x59605e : 0x666d69);
    for (const y of [8, 14, 20]) {
      m.quad(oval(i, 97, 133, y), oval(i + 1, 97, 133, y), oval(i + 1, 92, 128, y + 1.6), oval(i, 92, 128, y + 1.6), 0xc7b08c);
      band(3, y - 0.9, y, i % 2 ? 0xd9c7a6 : 0xcbb692);
    }
    if (i % 2 === 0) m.beam(oval(i, 95, 131, 0), oval(i, 98, 134, 26.5), 0.9, 0xeceded);
    m.quad(oval(i, 101, 137, 26.5), oval(i + 1, 101, 137, 26.5), oval(i + 1, 74, 106, 32), oval(i, 74, 106, 32), 0xf0f2f2);
    m.quad(oval(i, 74, 106, 32), oval(i + 1, 74, 106, 32), oval(i + 1, 45, 74, 30), oval(i, 45, 74, 30), i % 2 ? 0xe4e8e9 : 0xf4f5f5);
    m.quad(oval(i, 101, 137, 25.1), oval(i + 1, 101, 137, 25.1), oval(i + 1, 101, 137, 26.5), oval(i, 101, 137, 26.5), 0xd7dadb);
  }

  /** 縦の筋が並ぶ建物。w は手前の面の幅 */
  const tower = (x: number, up: number, w: number, d: number, h: number, yaw: number, y: number, glass: number, rib: number, step: number) => {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const at = (lx: number, lz: number): P3 => [x + lx * c + lz * s, y, -up - lx * s + lz * c];
    m.box(at(0, 0), w, h, d, yaw, glass);
    m.box([x, y + h, -up], w + 0.8, 1, d + 0.8, yaw, rib);
    for (const [len, off, side] of [[w, d / 2, 0], [d, w / 2, 1]] as const) {
      const n = Math.round(len / step);
      for (let i = 0; i <= n; i++) for (const k of [-1, 1]) {
        const v = -len / 2 + (len * i) / n;
        m.box(side ? at(k * (off + 0.2), v) : at(v, k * (off + 0.2)), side ? 0.5 : step * 0.42, h, side ? step * 0.42 : 0.5, yaw, rib);
      }
    }
    // 階ごとの帯
    for (let f = 12; f < h; f += 12) m.box([x, y + f, -up], w + 0.9, 0.7, d + 0.9, yaw, rib);
  };
  // 三塁側のすぐ外：れんが色の低い階の上に、白い縦じまの高いホテル
  m.box(P(-137, 26), 62, 15, 38, 1.32, 0xa05c40);
  tower(-137, 26, 58, 32, 32, 1.32, 15, 0x59656e, 0xe9ebea, 3);
  tower(-148, 34, 46, 18, 56, 1.32, 15, 0x69747b, 0xe2e4e2, 3.6);
  // その左奥の、暗い色の曲面の高層ビル
  // 手前の面が弓なりにふくらむ。縦の細い筋と、上の丸い屋上
  const [bx, bup, bh, segs] = [-238, -66, 88, 18];
  const bow = (i: number, off: number, y: number): P3 => {
    const t = i / segs - 0.5;
    return P(bx + 10 * Math.cos(t * 2.4) + off, bup + t * 78 + (off < 0 ? 0 : t * 4), y);
  };
  for (let i = 0; i < segs; i++) {
    m.quad(bow(i, 0, 0), bow(i + 1, 0, 0), bow(i + 1, 0, bh), bow(i, 0, bh), i % 2 ? 0x454d53 : 0x3f474d);
    m.quad(bow(i, -28, 0), bow(i + 1, -28, 0), bow(i + 1, -28, bh), bow(i, -28, bh), 0x3f474d);
    m.quad(bow(i, 0, bh), bow(i + 1, 0, bh), bow(i + 1, -28, bh + 4), bow(i, -28, bh + 4), 0x5a6267);
    for (const k of [0, 0.5]) m.beam(bow(i + k, 0.3, 0), bow(i + k, 0.3, bh), 0.7, 0x858d91);
  }
  for (const i of [0, segs]) m.quad(bow(i, 0, 0), bow(i, -28, 0), bow(i, -28, bh + 4), bow(i, 0, bh), 0x4a5258);
  tower(-258, 96, 34, 24, 50, 1.2, 0, 0x6b757b, 0xd5d2ca, 3.6);

  // 第二球場の跡：土の更地を白い囲いが取り巻き、クレーンが立つ
  const site: [number, number][] = [[-36, 178], [-122, 92], [-186, 122], [-190, 190], [-140, 232], [-70, 222], [-36, 178]];
  for (let i = 1; i < site.length - 2; i++) m.quad(P(...site[0], 0.05), P(...site[i], 0.05), P(...site[i + 1], 0.05), P(...site[0], 0.05), 0xa08a70);
  for (let i = 1; i < site.length; i++) {
    const [[ax, ay], [bx, by]] = [site[i - 1], site[i]];
    const n = Math.round(Math.hypot(bx - ax, by - ay) / 3);
    for (let k = 0; k < n; k++) {
      const q = (t: number, y: number) => P(ax + (bx - ax) * t, ay + (by - ay) * t, y);
      // 道に面した所は、緑の模様の板が交じる
      const green = i >= 5 && k % 3 === 1;
      m.quad(q(k / n, 0), q((k + 0.98) / n, 0), q((k + 0.98) / n, 3), q(k / n, 3), green ? 0x6d9a56 : k % 2 ? 0xeff0f0 : 0xe4e6e7);
    }
  }
  for (const [x, up, turn, h] of [[-120, 170, 0.6, 34], [-158, 150, 2.3, 28]] as const) {
    m.box(P(x, up), 6, 3, 4, turn, 0xd98b2b);
    const tip: P3 = [x + Math.cos(turn) * h * 0.5, h, -up + Math.sin(turn) * h * 0.5];
    m.beam(P(x, up, 2.6), tip, 0.9, 0xd98b2b);
    m.beam(tip, [tip[0], 6, tip[2]], 0.12, 0x33383c);
  }

  // 外野の木立から頭を出す、背の高い針葉樹
  for (const [x, up, h] of [[-26, 196, 25], [-17, 201, 22], [-33, 204, 20], [84, 190, 21], [98, 178, 27], [112, 186, 20], [70, 205, 19]] as const) {
    m.beam(P(x, up), P(x, up, h * 0.4), 0.7, 0x57483a);
    for (let k = 0; k < 4; k++) {
      const [y0, y1, r] = [h * (0.2 + k * 0.19), h * (0.5 + k * 0.17), h * (0.2 - k * 0.042)];
      for (let j = 0; j < 7; j++) {
        const e = (q: number): P3 => [x + Math.cos((q / 7) * Math.PI * 2 + k) * r, y0, -up + Math.sin((q / 7) * Math.PI * 2 + k) * r];
        m.quad(e(j), e(j + 1), [x, y1, -up], [x, y1, -up], j % 2 ? 0x35573a : 0x2e4d35);
      }
    }
  }

  // 正面と一塁側の道に沿った、刈り込んだ生け垣。入口の車止め
  for (const [ax, au, bx, bu] of [[78, -52, 96, -18], [98, -14, 118, 22], [-62, -84, -24, -98], [16, -98, 34, -84]] as const) {
    const len = Math.hypot(bx - ax, bu - au);
    m.box(P((ax + bx) / 2, (au + bu) / 2), len, 0.7, 2, Math.atan2(bu - au, bx - ax), 0xa8a49b);
    m.box(P((ax + bx) / 2, (au + bu) / 2, 0.7), len - 0.4, 2.1, 1.6, Math.atan2(bu - au, bx - ax), 0x47653a);
    // 道沿いは、見上げる高さの生け垣
    if (ax > 70) for (let k = 0; k < 6; k++) m.box(P(ax + (bx - ax) * (k + 0.5) / 6, au + (bu - au) * (k + 0.5) / 6, 2.4), len / 6 + 0.2, 2 + (k % 3) * 0.25, 2.3, Math.atan2(bu - au, bx - ax), k % 2 ? 0x3f5f36 : 0x47693c);
  }
  for (let i = 0; i < 12; i++) m.beam(P(-14 + i * 2.5, -88), P(-14 + i * 2.5, -88, 0.9), 0.22, 0x3a3f42);

  // 絵画館：石の低い建物と、まん中の丸屋根
  m.box(P(-100, 405), 88, 13, 22, 0.24, 0xcfc8b8);
  m.box(P(-100, 405), 24, 20, 25, 0.24, 0xd8d2c3);
  for (let i = 0; i < 4; i++) m.box(P(-100, 405, 20 + i * 2.6), 17 - i * 3.6, 2.6, 17 - i * 3.6, 0.24 + i * 0.3, 0x8e9a90, 14 - i * 3.6);

  // 一塁側の奥：ラグビー場のスタンドと屋根
  const [rc, rs] = [Math.cos(0.72), Math.sin(0.72)];
  const R = (u: number, v: number, y: number): P3 => P(190 + u * rc - v * rs, -84 - u * rs - v * rc, y);
  for (const [v0, v1, h, hue] of [[42, 68, 17, 0x3b6b9e], [-42, -58, 9, 0x3b6b9e]] as const) for (let i = 0; i < 12; i++) {
    const [u0, u1] = [-62 + (124 * i) / 12, -62 + (124 * (i + 1)) / 12];
    m.quad(R(u0, v0, 1.5), R(u1, v0, 1.5), R(u1, v1, h), R(u0, v1, h), i > 3 && i < 8 ? 0xb99c3c : hue);
    m.quad(R(u0, v1, 0), R(u1, v1, 0), R(u1, v1, h + 1), R(u0, v1, h + 1), 0xb7b5ae);
  }
  m.quad(R(-60, 46, 25), R(60, 46, 25), R(60, 71, 21), R(-60, 71, 21), 0xe6e8e8);
  for (let i = 0; i <= 8; i++) m.beam(R(-60 + i * 15, 68, 0), R(-60 + i * 15, 68, 21.4), 0.6, 0xb9bdbd);
  // 屋内の施設、軟式球場の青い屋根の建物、正面の右の展示館
  m.box(P(22, 226), 40, 9, 26, 0.35, 0xd3d6d6, 38);
  m.box(P(22, 226, 9), 42, 1.2, 28, 0.35, 0x4d8fc4);
  tower(56, -104, 46, 44, 16, 0.5, 0, 0x7f898e, 0xc3c5c3, 5);
}
