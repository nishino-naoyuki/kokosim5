import * as THREE from 'three';
import { buildRidge } from './stadiumParts';
import { canvasTexture, Mesher, seeded, type P3 } from './meshKit';

/**
 * 合宿所の景色。メイン画面の練習風景（practiceScene.ts）で、校舎の代わりに置く。
 * 山あいの木の宿と、のぼり・マイクロバス・物干し・薪。夏と冬で、山と屋根の色が変わる
 */
const FONT = '"Yu Gothic", "Hiragino Sans", "Meiryo", sans-serif';
const WOOD = 0x9a6b42;
const DARK = 0x5f4029;
const CREAM = 0xeadfc6;

function plate(w: number, h: number, bg: string, fg: string, text: string, vertical = false): THREE.Mesh {
  const [pw, ph] = vertical ? [128, Math.round((128 * h) / w)] : [Math.round((128 * w) / h), 128];
  const tex = canvasTexture(pw, ph, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, pw, ph);
    c.fillStyle = fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const size = vertical ? Math.min(pw * 0.72, (ph * 0.9) / text.length) : Math.min(ph * 0.7, (pw * 0.92) / text.length);
    c.font = `900 ${size}px ${FONT}`;
    if (vertical) [...text].forEach((ch, i) => c.fillText(ch, pw / 2, ph / 2 + (i - (text.length - 1) / 2) * size * 1.08));
    else c.fillText(text, pw / 2, ph * 0.53);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
}

/** とがった形の木（杉）。winter は、枝に雪をのせる */
function cedars(spots: { x: number; z: number; h: number }[], winter: boolean): THREE.Group {
  const g = new THREE.Group();
  const cone = new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0);
  const leaves = new THREE.InstancedMesh(cone, new THREE.MeshLambertMaterial(), spots.length * 3);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.3, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0x4c3a2a }), spots.length);
  const mat = new THREE.Matrix4();
  const c = new THREE.Color();
  spots.forEach((t, i) => {
    trunks.setMatrixAt(i, mat.makeScale(t.h / 8, t.h * 0.3, t.h / 8).setPosition(t.x, 0, t.z));
    for (let k = 0; k < 3; k++) {
      const w = t.h * (0.24 - k * 0.055);
      leaves.setMatrixAt(i * 3 + k, mat.makeScale(w, t.h * 0.42, w).setPosition(t.x, t.h * (0.16 + k * 0.22), t.z));
      leaves.setColorAt(i * 3 + k, winter && k === 2 ? c.set(0xe8eef4) : c.setHSL(winter ? 0.36 : 0.33, winter ? 0.2 : 0.42, 0.17 + k * 0.035 + (i % 4) * 0.012));
    }
  });
  leaves.frustumCulled = trunks.frustumCulled = false;
  g.add(leaves, trunks);
  return g;
}

/** 合宿所の正面の壁の z。外野の柵より外 */
export const lodgeFront = (center: number): number => -(center + 24);

export function buildCampGround(center: number, winter: boolean): THREE.Group {
  const g = new THREE.Group();
  const rnd = seeded(winter ? 'camp-winter' : 'camp-summer');
  const front = lodgeFront(center);
  const m = new Mesher();
  const roofColor = winter ? 0xeef3f8 : 0x8a3f2e;

  // 遠くの山と、裏の林
  g.add(buildRidge(420, 70, 150, winter ? 0x8ea3b8 : 0x6f94a8, winter ? 0xf2f6fa : 0x86a8b8, 0.4));
  g.add(buildRidge(270, 30, 74, winter ? 0x6b7a6c : 0x3f7043, winter ? 0xcfd9df : 0x58874c, 2.4));
  const spots: { x: number; z: number; h: number }[] = [];
  for (let i = 0; i < 74; i++) {
    const x = -120 + i * 3.3 + rnd() * 2;
    spots.push({ x, z: front - 20 - rnd() * 26, h: 13 + rnd() * 9 });
    if (Math.abs(x) > 44 && i % 2) spots.push({ x: x + rnd() * 3, z: front - 4 - rnd() * 8, h: 10 + rnd() * 6 });
  }
  g.add(cedars(spots, winter));

  // 宿の前の草地（冬は雪）
  m.box([0, -0.05, front + 7], 170, 0.08, 17, 0, winter ? 0xe9eff5 : 0x6d9a4a);
  m.box([-1, 0.03, front + 5], 6, 0.03, 13, 0, 0xb9a88a);

  // 2階建ての木の宿。左の棟と、手前に張り出した玄関
  const [L, H, D] = [52, 7.4, 12];
  const cx = -6;
  m.box([cx, 0, front - D / 2], L, H, D, 0, CREAM);
  m.box([cx, 0, front + 0.06], L + 0.2, 1.1, 0.16, 0, DARK);
  for (let k = 0; k <= 13; k++) m.box([cx - L / 2 + k * 4, 0, front + 0.12], 0.32, H, 0.26, 0, WOOD);
  for (const y of [3.45, H - 0.2]) m.box([cx, y, front + 0.12], L, 0.3, 0.28, 0, WOOD);
  for (let k = 0; k < 13; k++) {
    const x = cx - L / 2 + 2 + k * 4;
    for (const y of [1.35, 4.6]) {
      if (y < 2 && Math.abs(x + 2) < 4) continue;
      m.box([x, y, front + 0.1], 2.7, 1.75, 0.1, 0, (k * 7 + (y > 2 ? 3 : 0)) % 5 < (winter ? 3 : 1) ? 0xffd98a : 0x9fc4d8);
      m.box([x, y, front + 0.18], 0.09, 1.75, 0.06, 0, DARK);
    }
  }
  // 2階の手すりと、干したふとん
  m.box([cx, 3.6, front + 1.3], L, 0.16, 2.4, 0, WOOD);
  for (let k = 0; k <= 52; k++) m.box([cx - L / 2 + k, 3.7, front + 2.4], 0.07, 0.95, 0.07, 0, DARK);
  m.box([cx, 4.62, front + 2.4], L, 0.1, 0.12, 0, DARK);
  if (!winter) for (let k = 0; k < 9; k++) m.box([cx - 23 + k * 5.6 + rnd(), 3.55, front + 2.52], 1.5, 1.2, 0.2, 0, [0xffffff, 0xdfeaf7, 0xf7e3e6][k % 3]);
  // 屋根
  const [x0, x1, y0, y1, z0, z1, zm] = [cx - L / 2 - 1.4, cx + L / 2 + 1.4, H, H + 4.6, front + 3.4, front - D - 1.4, front - D / 2 + 1];
  m.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, zm], [x0, y1, zm], roofColor);
  m.quad([x1, y0, z1], [x0, y0, z1], [x0, y1, zm], [x1, y1, zm], roofColor);
  for (const x of [x0 + 1.2, x1 - 1.2]) m.quad([x, y0, front], [x, y0, front - D], [x, y1, zm], [x, y1, zm], CREAM);
  m.box([(x0 + x1) / 2, y0 - 0.24, z0], x1 - x0, 0.26, 0.2, 0, DARK);
  m.box([cx + 17, H + 1.6, front - 5], 1.5, 4.6, 1.5, 0, 0x8d7464);
  // 玄関
  const px = -2;
  for (const s of [-1, 1]) m.box([px + s * 3, 0, front + 5], 0.42, 3.4, 0.42, 0, WOOD);
  m.quad([px - 4.2, 3.3, front + 6.2], [px, 5.4, front + 6.2], [px, 5.4, front], [px - 4.2, 3.3, front], roofColor);
  m.quad([px, 5.4, front + 6.2], [px + 4.2, 3.3, front + 6.2], [px + 4.2, 3.3, front], [px, 5.4, front], roofColor);
  m.quad([px - 3.6, 3.3, front + 5.9], [px + 3.6, 3.3, front + 5.9], [px, 5.1, front + 5.9], [px, 5.1, front + 5.9], CREAM);
  m.box([px, 0, front + 0.3], 4.2, 2.9, 0.2, 0, 0xffe3a6);
  for (const s of [-1, 0, 1]) m.box([px + s * 2, 0, front + 0.45], 0.14, 2.9, 0.1, 0, DARK);

  // 横の棟（大浴場）と湯けむりの煙突
  m.box([33, 0, front - 5], 17, 4.4, 9, 0, 0xd9c9a8);
  m.quad([24, 4.4, front + 0.8], [42, 4.4, front + 0.8], [42, 6.9, front - 5], [24, 6.9, front - 5], roofColor);
  m.quad([42, 4.4, front - 10.6], [24, 4.4, front - 10.6], [24, 6.9, front - 5], [42, 6.9, front - 5], roofColor);

  // マイクロバス
  const bus: P3 = [-43, 0, front + 6.5];
  m.box([bus[0], 0.5, bus[2]], 8.6, 2.5, 2.4, 0, 0xf4f6f8);
  m.box([bus[0], 1.0, bus[2] + 1.22], 8.62, 0.42, 0.04, 0, 0x2563a8);
  m.box([bus[0] - 0.2, 1.75, bus[2] + 1.22], 7.6, 0.85, 0.05, 0, 0x36505f);
  for (const s of [-2.7, 2.6]) m.box([bus[0] + s, 0, bus[2] + 1.05], 0.95, 0.95, 0.35, 0, 0x22272b);

  // 物干し（夏）か、薪の山（冬）
  if (winter) for (let r = 0; r < 5; r++) for (let k = 0; k < 12 - r; k++) m.box([13 + k * 0.62 + r * 0.31, r * 0.52, front + 1.3], 0.56, 0.5, 1.3, 0, [0xb98a57, 0xa97844, 0xc49a68][(k + r) % 3]);
  else for (const row of [0, 1]) {
    const z = front + 8 + row * 2.4;
    for (const x of [12, 26]) m.box([x, 0, z], 0.1, 2.3, 0.1, 0, 0x8d9694);
    m.box([19, 2.25, z], 14, 0.06, 0.06, 0, 0xb8c0c2);
    for (let k = 0; k < 9; k++) m.box([13 + k * 1.5, 1.15, z], 0.95, 1.05, 0.05, 0, [0xffffff, 0xf1f4f8, 0x2a4a86][(k + row) % 3]);
  }
  g.add(m.build());

  const put = (o: THREE.Object3D, x: number, y: number, z: number) => { o.position.set(x, y, z); g.add(o); };
  put(plate(8.4, 1.5, '#6b4527', '#fff4d8', '野球部合宿所'), px, 6.6, front + 3.6);
  put(plate(12, 2, '#fffdf5', '#b3261e', winter ? '冬季強化合宿' : '夏季強化合宿'), -20.5, 5.3, front + 2.62);
  put(plate(5.4, 1.1, '#1f4f7a', '#ffffff', '大浴場 ゆ'), 33, 3.5, front - 0.42);
  // のぼり
  const poles = new Mesher();
  [-34, -29, -14, 8].forEach((x, i) => {
    poles.box([x - 0.42, 0, front + 10], 0.08, 4.4, 0.08, 0, 0xdadfe2);
    put(plate(0.9, 3.3, ['#1e3a8a', '#b3261e'][i % 2], '#ffffff', ['全員野球', '一球入魂', '必勝合宿', '日々前進'][i], true), x + 0.08, 2.65, front + 10);
  });
  g.add(poles.build());
  return g;
}

/** 庭の長い食卓と、湯気の立つ大なべ。原点は食卓の真ん中で、選手は z の手前と奥に座る */
export function buildMealTable(winter: boolean): THREE.Group {
  const g = new THREE.Group();
  const m = new Mesher();
  m.box([0, 0.66, 0], 4.6, 0.07, 0.95, 0, 0xc79a64);
  for (const x of [-2, 2]) for (const z of [-0.36, 0.36]) m.box([x, 0, z], 0.08, 0.66, 0.08, 0, DARK);
  for (const z of [-0.95, 0.95]) {
    m.box([0, 0.38, z], 4.6, 0.06, 0.34, 0, 0xb98a57);
    for (const x of [-2, 2]) m.box([x, 0, z], 0.08, 0.38, 0.3, 0, DARK);
  }
  for (const x of [-1.6, -0.55, 0.55, 1.6]) for (const s of [-1, 1]) {
    m.box([x, 0.73, s * 0.26], 0.42, 0.015, 0.28, 0, 0x8c3b2c);
    m.box([x - 0.1, 0.745, s * 0.26], 0.13, 0.07, 0.13, 0, 0xf6f8fa, 0.16);
    m.box([x - 0.1, 0.815, s * 0.26], 0.13, 0.05, 0.13, 0, 0xffffff, 0.06);
    m.box([x + 0.1, 0.745, s * 0.26], 0.13, 0.06, 0.13, 0, winter ? 0x3a2c25 : 0xd9a441, 0.15);
  }
  // おひつと、大なべ
  m.box([0, 0.73, 0], 0.34, 0.2, 0.3, 0, 0xd8b077);
  m.box([0, 0.93, 0], 0.3, 0.07, 0.26, 0, 0xffffff, 0.2);
  m.box([3.3, 0, 0.1], 0.8, 0.55, 0.8, 0, 0x4b5560);
  g.add(m.build());
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.48, 18), new THREE.MeshLambertMaterial({ color: 0xaab4ba }));
  pot.position.set(3.3, 0.79, 0.1);
  g.add(pot);
  const soup = new THREE.Mesh(new THREE.CircleGeometry(0.38, 18), new THREE.MeshLambertMaterial({ color: winter ? 0xc99a62 : 0xb8711f }));
  soup.rotation.x = -Math.PI / 2;
  soup.position.set(3.3, 1.035, 0.1);
  g.add(soup);
  const steam = canvasTexture(64, 64, (c) => {
    const r = c.createRadialGradient(32, 32, 2, 32, 32, 30);
    r.addColorStop(0, 'rgba(255,255,255,.75)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = r;
    c.fillRect(0, 0, 64, 64);
  });
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steam, transparent: true, opacity: 0.6, depthWrite: false }));
    s.name = 'steam';
    s.userData.at = i / 4;
    g.add(s);
  }
  return g;
}
/** 湯気をのぼらせる */
export function moveSteam(table: THREE.Group, t: number): void {
  for (const o of table.children) {
    if (o.name !== 'steam') continue;
    const u = (t * 0.32 + (o.userData.at as number)) % 1;
    o.position.set(3.3 + Math.sin((u + o.userData.at) * 5) * 0.12, 1.05 + u * 1.15, 0.1);
    o.scale.setScalar(0.35 + u * 0.75);
    ((o as THREE.Sprite).material).opacity = 0.65 * Math.sin(Math.PI * u);
  }
}
