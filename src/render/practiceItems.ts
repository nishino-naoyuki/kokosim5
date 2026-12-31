import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createAnimeCelMaterial, createCelMesh } from './celStyle';
import type { FielderRigBones } from './fielderRig';
import { canvasTexture, meshNetMaterial, NET_TILE_M, type P3 } from './meshKit';

/**
 * 部費で買った道具の3D。購入画面の画像（public/facility）と同じ形・色にそろえる。
 * 練習風景（practiceScene.ts）だけで使い、試合では使わない。
 */

const NAVY = 0x23407c;
const STEEL = 0x5b6470;
const DARK = 0x2a2d35;
const SILVER = 0xc3cad2;
const WHITE = 0xf3f3ee;
const YELLOW = 0xf2bd2e;

type Rot = [number, number, number];

/** 部品を色ごとに1つの形へまとめる（描く回数を増やさないため） */
export class PropKit {
  private readonly parts = new Map<string, { color: number; gloss: boolean; geos: THREE.BufferGeometry[] }>();

  add(geo: THREE.BufferGeometry, color: number, at: P3 = [0, 0, 0], rot: Rot = [0, 0, 0], gloss = false): this {
    const flat = geo.index ? geo.toNonIndexed() : geo;
    if (flat !== geo) geo.dispose();
    flat.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(1, 1, 1)));
    const key = `${color}${gloss}`;
    const p = this.parts.get(key) ?? { color, gloss, geos: [] };
    p.geos.push(flat);
    this.parts.set(key, p);
    return this;
  }

  /** 底面の中心が at の箱 */
  box(at: P3, w: number, h: number, d: number, color: number, rot: Rot = [0, 0, 0]): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, [at[0], at[1] + h / 2, at[2]], rot);
  }

  /** p から q への丸棒 */
  rod(p: P3, q: P3, r: number, color: number, r2 = r, gloss = false): this {
    const [a, b] = [new THREE.Vector3(...p), new THREE.Vector3(...q)];
    const dir = b.clone().sub(a);
    const geo = new THREE.CylinderGeometry(r2, r, dir.length(), 12);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    return this.add(geo, color, a.add(b).multiplyScalar(0.5).toArray() as P3, [e.x, e.y, e.z], gloss);
  }

  build(): THREE.Group {
    const g = new THREE.Group();
    for (const p of this.parts.values()) {
      const geo = mergeGeometries(p.geos)!;
      p.geos.forEach((x) => x.dispose());
      g.add(createCelMesh(geo, createAnimeCelMaterial({ color: p.color, gloss: p.gloss })));
    }
    return g;
  }
}

/** 道具を片づける。主線の材質は全員で使い回しているので残す */
export function disposeProps(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const mat = mesh.material as THREE.MeshBasicMaterial;
    if (mat.side === THREE.BackSide) return;
    mat.map?.dispose();
    mat.dispose();
  });
}

// ---------------------------------------------------------------------------
// 部員の姿勢（野手の骨組みに、試合にはない姿勢をさせる）
// ---------------------------------------------------------------------------
export interface BodyPose {
  /** 腰・背中・頭の前への傾き */
  lean?: number; spine?: number; head?: number; turn?: number;
  /** 脚：もも・開き・ひざ・足首 */
  hip?: number; open?: number; knee?: number; ankle?: number;
  /** 投げる手 r とグラブの手 l の腕：[前へ, ひねり, 横へ, ひじ] */
  r?: [number, number, number, number];
  l?: [number, number, number, number];
}

/** setMotion の後に呼ぶ。足の裏が地面に着く高さに腰を置く */
export function poseBody(b: FielderRigBones, p: BodyPose): void {
  const { lean = 0, spine = 0, head = 0, turn = 0, hip = 0, open = 0.1, knee = 0, ankle = 0 } = p;
  const len = b.legLens!;
  const down = len.hipDrop * Math.cos(lean) + (len.thigh * Math.cos(lean + hip) + len.shin * Math.cos(lean + hip + knee)) * Math.cos(open) + len.sole;
  // 重心が足の上に来るよう、腰を後ろへ引く
  b.pelvisBone.position.set(0, down, len.thigh * Math.sin(lean + hip) + len.shin * Math.sin(lean + hip + knee));
  b.pelvisBone.rotation.set(lean, 0, 0);
  b.spineBone.rotation.set(spine, 0, 0);
  b.headBone.rotation.set(head, turn, 0);
  for (const [h, k, a, s] of [[b.lHipBone, b.lKneeBone, b.lAnkleBone, -1], [b.rHipBone, b.rKneeBone, b.rAnkleBone, 1]] as const) {
    h.rotation.set(hip, 0, open * s);
    k.rotation.set(knee, 0, 0);
    a.rotation.set(ankle, 0, 0);
  }
  const [r, l] = [p.r ?? [0, 0, 0.1, -0.2], p.l ?? [0, 0, 0.1, -0.2]];
  b.rShoulderBone.rotation.set(r[0], r[1], r[2]);
  b.rElbowBone.rotation.set(r[3], 0, 0);
  b.lShoulderBone.rotation.set(l[0], -l[1], -l[2]);
  b.lElbowBone.rotation.set(l[3], 0, 0);
}

const wrist = (elbow: THREE.Group): THREE.Object3D => elbow.children[2];
export const throwHand = (b: FielderRigBones): THREE.Object3D => wrist(b.rElbowBone);
export const catchHand = (b: FielderRigBones): THREE.Object3D => wrist(b.lElbowBone);

/** グラブを外して素手にする */
export function takeOffGlove(b: FielderRigBones): void {
  const l = wrist(b.lElbowBone);
  l.children[0].visible = false;
  l.add(wrist(b.rElbowBone).children[0].clone());
}

// ---------------------------------------------------------------------------
// 打撃
// ---------------------------------------------------------------------------
/** 新基準バット10本と、バット立て */
export function buildBatStand(): THREE.Group {
  const k = new PropKit();
  for (const x of [-0.95, 0.95]) {
    k.box([x, 0, 0], 0.07, 0.62, 0.07, NAVY);
    k.box([x, 0, 0], 0.09, 0.06, 0.6, NAVY);
  }
  k.box([0, 0.56, 0], 1.95, 0.05, 0.14, NAVY).box([0, 0.08, 0.1], 1.95, 0.04, 0.2, NAVY);
  for (let i = 0; i < 10; i++) {
    const x = -0.81 + i * 0.18;
    const c = i % 3 === 1 ? DARK : SILVER;
    // 太いほうを下にして立てかける
    k.rod([x, 0.12, 0.1], [x, 0.46, 0.04], 0.034, c, 0.031, true).rod([x, 0.46, 0.04], [x, 0.7, 0], 0.031, c, 0.015, true)
      .rod([x, 0.7, 0], [x, 0.94, -0.04], 0.0165, DARK).rod([x, 0.94, -0.04], [x, 0.965, -0.044], 0.026, DARK);
  }
  return k.build();
}

/** 3つの車輪で球を送り出すマシン。球は +Z へ出る */
export function buildRotorMachine(): { group: THREE.Group; spin: (rad: number) => void; mouth: P3 } {
  const Y = 1.3;
  const k = new PropKit();
  for (const a of [0.5, 2.6, 4.7]) {
    k.rod([0, 0.92, -0.05], [Math.cos(a) * 0.62, 0.05, Math.sin(a) * 0.62 - 0.05], 0.035, DARK);
    k.box([Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62 - 0.05], 0.13, 0.06, 0.13, DARK);
  }
  k.rod([0, 0.86, -0.05], [0, 1.0, -0.05], 0.09, STEEL);
  k.add(new THREE.TorusGeometry(0.3, 0.035, 8, 24), NAVY, [0, Y, -0.1]).box([0, 0.96, -0.1], 0.2, 0.08, 0.16, NAVY);
  k.rod([0, Y, -0.75], [0, Y, -0.2], 0.05, SILVER);
  const group = k.build();
  const wheels: THREE.Object3D[] = [];
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
    const hold = new THREE.Group();
    hold.position.set(Math.cos(a) * 0.235, Y + Math.sin(a) * 0.235, 0);
    hold.rotation.z = a - Math.PI / 2;
    const arm = new PropKit().box([0.1, -0.06, -0.06], 0.05, 0.16, 0.2, NAVY).rod([0.1, 0, 0], [0.24, 0, 0], 0.05, SILVER).build();
    const tire = new PropKit()
      .add(new THREE.TorusGeometry(0.135, 0.052, 10, 24), DARK, [0, 0, 0], [0, Math.PI / 2, 0])
      .rod([-0.035, 0, 0], [0.035, 0, 0], 0.095, SILVER);
    for (let s = 0; s < 5; s++) tire.rod([-0.045, 0, 0], [-0.045, Math.cos(s * 1.257) * 0.09, Math.sin(s * 1.257) * 0.09], 0.012, STEEL);
    const w = tire.build();
    hold.add(arm, w);
    group.add(hold);
    wheels.push(w);
  }
  return { group, spin: (rad) => wheels.forEach((w) => { w.rotation.x = rad; }), mouth: [0, Y, 0.15] };
}

/** 金網の防球フェンス。x0〜x1 に並べる */
export function buildBallFence(x0: number, x1: number, h: number): THREE.Group {
  const n = Math.max(1, Math.round((x1 - x0) / 3.6));
  const k = new PropKit();
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    k.rod([x, 0, 0], [x, h + 0.06, 0], 0.055, STEEL).rod([x, 0, 0], [x, 0.32, 0], 0.2, 0xa9aaa5);
  }
  for (const y of [0.3, h]) k.rod([x0, y, 0], [x1, y, 0], 0.045, STEEL);
  const g = k.build();
  const net = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, h - 0.3), meshNetMaterial('58, 68, 78', 0.95));
  // 金網は防球ネットより目が粗い
  (net.material as THREE.MeshBasicMaterial).map!.repeat.set((x1 - x0) / (NET_TILE_M * 3), (h - 0.3) / (NET_TILE_M * 3));
  net.position.set((x0 + x1) / 2, h / 2 + 0.15, 0);
  g.add(net);
  return g;
}

// ---------------------------------------------------------------------------
// 投手
// ---------------------------------------------------------------------------
/** 手に持つスピードガン。レンズは +Z、にぎりは -Y */
export function buildSpeedGun(): THREE.Group {
  return new PropKit()
    .box([0, 0.03, 0], 0.1, 0.13, 0.15, DARK)
    .rod([0, 0.095, 0.07], [0, 0.095, 0.2], 0.055, 0x3b404a, 0.066).rod([0, 0.095, 0.2], [0, 0.095, 0.206], 0.054, 0xa7b0b8)
    .box([0, -0.12, -0.02], 0.05, 0.16, 0.06, DARK)
    .box([0, 0.05, -0.08], 0.075, 0.08, 0.012, 0xff8a1f)
    .rod([0, 0.19, -0.06], [0, 0.19, 0.06], 0.014, DARK)
    .build();
}

/** 球速を出す表示板 */
export function buildSpeedBoard(): { group: THREE.Group; show: (name: string, kmh: number | null) => void } {
  const [W, H] = [1.7, 0.95];
  const k = new PropKit().box([0, 1.0, -0.06], W + 0.12, H + 0.12, 0.1, DARK);
  for (const x of [-0.6, 0.6]) k.rod([x, 0, -0.06], [x, 1.05, -0.06], 0.035, STEEL).box([x, 0, -0.06], 0.1, 0.06, 0.7, STEEL);
  const group = k.build();
  let ctx!: CanvasRenderingContext2D;
  const tex = canvasTexture(512, 288, (c) => { ctx = c; }, true);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  face.position.set(0, 1.06 + H / 2, 0.002);
  group.add(face);
  let shown = '';
  const show = (name: string, kmh: number | null): void => {
    const key = `${name}${kmh}`;
    if (key === shown) return;
    shown = key;
    ctx.fillStyle = '#0c1118';
    ctx.fillRect(0, 0, 512, 288);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8eef6';
    ctx.font = '800 58px "Yu Gothic", "Hiragino Sans", "Meiryo", sans-serif';
    ctx.fillText(name, 256, 70, 480);
    ctx.fillStyle = '#ff9a2e';
    ctx.font = '900 160px Arial, sans-serif';
    ctx.fillText(kmh === null ? '---' : String(kmh), 178, 244);
    ctx.font = '800 50px Arial, sans-serif';
    ctx.fillText('km/h', 440, 240);
    tex.needsUpdate = true;
  };
  show('', null);
  return { group, show };
}

// ---------------------------------------------------------------------------
// 外野・体力
// ---------------------------------------------------------------------------
export const LADDER_STEP_M = 0.46;

/** X 方向へ伸びるラダー。rungs はマスの数 */
export function buildLadder(rungs: number): THREE.Group {
  const len = rungs * LADDER_STEP_M;
  const k = new PropKit();
  for (const z of [-0.26, 0.26]) k.box([0, 0.012, z], len, 0.012, 0.045, DARK);
  for (let i = 0; i <= rungs; i++) k.box([-len / 2 + i * LADDER_STEP_M, 0.024, 0], 0.055, 0.016, 0.56, YELLOW);
  for (const [x, z] of [[-len / 2 - 0.7, -0.5], [-len / 2 - 0.7, 0.5], [len / 2 + 0.7, -0.5], [len / 2 + 0.7, 0.5]] as const) {
    k.add(new THREE.CylinderGeometry(0.05, 0.16, 0.12, 16), 0xf26a1b, [x, 0.07, z]).add(new THREE.CylinderGeometry(0.17, 0.17, 0.015, 16), 0xf26a1b, [x, 0.012, z]);
  }
  return k.build();
}

/** 肩に担ぐバーベル（X 方向） */
export function buildBarbell(): THREE.Group {
  const k = new PropKit().rod([-1.08, 0, 0], [1.08, 0, 0], 0.016, SILVER);
  for (const s of [-1, 1]) {
    for (const [x, r] of [[0.8, 0.225], [0.86, 0.225], [0.915, 0.16]]) k.rod([s * x, 0, 0], [s * (x + 0.045), 0, 0], r, DARK);
    k.rod([s * 0.965, 0, 0], [s * 1.0, 0, 0], 0.035, STEEL);
  }
  return k.build();
}

export function buildPowerRack(): THREE.Group {
  const k = new PropKit();
  const [w, d, h] = [0.62, 0.62, 2.3];
  for (const x of [-w, w]) {
    for (const z of [-d, d]) {
      k.box([x, 0.06, z], 0.075, h, 0.075, NAVY);
      for (let i = 0; i < 9; i++) k.box([x, 0.55 + i * 0.17, z + 0.038], 0.022, 0.03, 0.006, 0x14233f);
    }
    k.box([x, 0, 0], 0.09, 0.07, d * 2 + 0.36, NAVY).box([x, h, 0], 0.075, 0.075, d * 2, NAVY);
    // 落としても受け止める横棒
    k.rod([x, 0.62, -d], [x, 0.62, d], 0.026, SILVER);
  }
  for (const z of [-d, d]) k.box([0, h, z], w * 2, 0.075, 0.075, NAVY);
  k.box([0, 0, -d], w * 2, 0.07, 0.075, NAVY);
  k.box([0, 0, 0], 3.4, 0.03, 2.4, 0x3d4450);
  return k.build();
}

export function buildBench(len = 1.2, color = DARK): THREE.Group {
  const k = new PropKit().box([0, 0.4, 0], len, 0.07, 0.34, color);
  for (const x of [-len / 2 + 0.12, len / 2 - 0.12]) k.box([x, 0.04, 0], 0.07, 0.37, 0.07, NAVY).box([x, 0, 0], 0.08, 0.05, 0.46, NAVY);
  return k.build();
}

// ---------------------------------------------------------------------------
// 体調ケア
// ---------------------------------------------------------------------------
/** 運動会で使うような、白い屋根のテント */
export function buildTent(w: number, d: number): THREE.Group {
  const k = new PropKit();
  const [h, top] = [2.5, 3.3];
  for (const x of [-w / 2, 0, w / 2]) for (const z of [-d / 2, d / 2]) if (x || z < 0) k.rod([x, 0, z], [x, h, z], 0.035, SILVER);
  const roof = new THREE.BufferGeometry();
  const [a, b] = [w / 2 + 0.15, d / 2 + 0.15];
  const v: number[] = [];
  const quad = (...p: P3[]) => v.push(...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]);
  for (const o of [0, -0.04]) {
    const [y0, y1] = [h + o, top + o];
    const [p, q, r, s, m, n]: P3[] = [[-a, y0, b], [a, y0, b], [a, y0, -b], [-a, y0, -b], [-a, y1, 0], [a, y1, 0]];
    if (!o) quad(p, q, n, m), quad(r, s, m, n);
    else quad(m, n, q, p), quad(n, m, s, r);
  }
  quad([-a, h - 0.28, b], [a, h - 0.28, b], [a, h, b], [-a, h, b]);
  quad([a, h - 0.28, b], [-a, h - 0.28, b], [-a, h, b], [a, h, b]);
  roof.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  roof.computeVertexNormals();
  roof.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
  k.add(roof, WHITE);
  k.box([0, -0.01, 0], w - 0.2, 0.03, d - 0.2, 0x5f86a8);
  return k.build();
}

export const CAPSULE_BED_Y = 0.62;

/** 酸素カプセル（X 方向に長い）。上の窓から中が見える */
export function buildCapsule(): THREE.Group {
  const [R, Y, L] = [0.56, 0.88, 0.78];
  const k = new PropKit();
  const shell = (len: number, from: number, sweep: number, r = R) => new THREE.CylinderGeometry(r, r, len, 28, 1, true, from, sweep);
  const lie: Rot = [0, 0, Math.PI / 2];
  // 胴：両端は輪、真ん中は窓の下だけ
  for (const s of [-1, 1]) {
    k.add(shell(0.3, 0, Math.PI * 2), WHITE, [s * (L + 0.15), Y, 0], lie, true);
    const cap = new THREE.SphereGeometry(R, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.scale(1, 0.5, 1);
    k.add(cap, WHITE, [s * (L + 0.3), Y, 0], [0, 0, -s * Math.PI / 2], true);
    k.box([s * 0.72, 0, 0], 0.16, 0.42, 0.72, NAVY).box([s * 0.72, 0, 0], 0.2, 0.07, 1.0, NAVY);
  }
  // 円筒の角度は、寝かせると 0 が +Z、π/2 が真上になる
  k.add(shell(L * 2, Math.PI - 0.12, Math.PI + 0.24), WHITE, [0, Y, 0], lie, true);
  k.box([0, 0.12, 0], 1.3, 0.07, 0.09, NAVY);
  k.add(shell(L * 2 + 0.6, -0.18, 0.24, R + 0.006), 0x2f6fc0, [0, Y, 0], lie).add(shell(L * 2 + 0.6, Math.PI - 0.06, 0.24, R + 0.006), 0x2f6fc0, [0, Y, 0], lie);
  // 布団と枕
  k.box([0, CAPSULE_BED_Y - 0.12, 0], 2.0, 0.12, 0.84, 0xaed3ee).box([-0.86, CAPSULE_BED_Y, 0], 0.3, 0.09, 0.5, 0xffffff);
  // 圧力計
  k.rod([-L - 0.15, Y + R, 0], [-L - 0.15, Y + R + 0.12, 0], 0.02, SILVER).rod([-L - 0.15, Y + R + 0.2, -0.03], [-L - 0.15, Y + R + 0.2, 0.03], 0.1, SILVER).rod([-L - 0.15, Y + R + 0.2, 0.03], [-L - 0.15, Y + R + 0.2, 0.036], 0.08, 0xffffff);
  const g = k.build();
  g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && m.side === THREE.FrontSide) m.side = THREE.DoubleSide; });
  const glass = new THREE.Mesh(shell(L * 2, 0.12, Math.PI - 0.24), new THREE.MeshBasicMaterial({ color: 0x9fd6ee, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
  glass.position.set(0, Y, 0);
  glass.rotation.set(...lie);
  g.add(glass);
  return g;
}

export function buildShaker(): THREE.Group {
  return new PropKit().rod([0, 0, 0], [0, 0.15, 0], 0.034, 0xf3e7c4, 0.042).rod([0, 0.15, 0], [0, 0.185, 0], 0.045, 0x2f6fc0).rod([0.018, 0.185, 0], [0.018, 0.215, 0], 0.015, 0x2f6fc0).build();
}

/** プロテインの缶・段ボール・シェイカーを並べた机 */
export function buildProteinTable(): THREE.Group {
  const k = new PropKit().box([0, 0.7, 0], 1.5, 0.04, 0.6, 0xe3ddd0);
  for (const x of [-0.66, 0.66]) for (const z of [-0.24, 0.24]) k.rod([x, 0, z], [x, 0.7, z], 0.018, SILVER);
  for (const x of [-0.5, -0.2]) k.rod([x, 0.74, 0], [x, 0.98, 0], 0.115, 0x1d2f5e, 0.115, true).rod([x, 0.89, 0], [x, 0.92, 0], 0.118, 0xd9a53a).rod([x, 0.98, 0], [x, 1.04, 0], 0.09, DARK);
  k.box([0.42, 0.74, -0.06], 0.42, 0.3, 0.34, 0xb98a55);
  for (const s of [-1, 1]) k.box([0.42 + s * 0.27, 1.03, -0.06], 0.16, 0.012, 0.34, 0xc99b66, [0, 0, s * 0.5]);
  const g = k.build();
  for (const [x, z] of [[0.04, 0.12], [0.16, 0.2]]) {
    const s = buildShaker();
    s.position.set(x, 0.74, z);
    g.add(s);
  }
  return g;
}

/** 肩のアイシング（背骨に付ける）。side は投げる手の側 +1 */
export function buildIcePack(): THREE.Group {
  const strap = new THREE.TorusGeometry(0.17, 0.022, 8, 28);
  strap.scale(1.08, 0.86, 1);
  const cap = new THREE.SphereGeometry(0.098, 18, 12);
  cap.scale(1, 1.02, 1.05);
  const bag = new THREE.SphereGeometry(0.085, 18, 12);
  bag.scale(1, 0.72, 1);
  return new PropKit()
    .add(cap, 0x22335c, [0.165, 0.36, 0])
    .add(strap, 0x22335c, [0, 0.27, 0], [Math.PI / 2, 0, 0])
    .add(bag, 0x2f6fc0, [0.165, 0.45, 0.012], [0, 0, -0.25], true)
    .rod([0.175, 0.5, 0.012], [0.183, 0.535, 0.012], 0.04, 0xffffff)
    .build();
}

/** 氷を入れたクーラーボックス */
export function buildIceBox(): THREE.Group {
  const k = new PropKit().box([0, 0, 0], 0.7, 0.4, 0.42, 0x2f6fc0).box([0, 0.4, 0], 0.72, 0.05, 0.44, WHITE);
  for (let i = 0; i < 9; i++) k.box([-0.24 + (i % 5) * 0.12, 0.44 + (i > 4 ? 0.05 : 0), -0.08 + (i % 3) * 0.08], 0.085, 0.085, 0.085, 0xcdeaf7, [0, i, 0]);
  return k.build();
}

// ---------------------------------------------------------------------------
// グラウンド
// ---------------------------------------------------------------------------
/** 黒土を入れた内野の色。塁線（白線）にはかからない */
export function buildBlackSoil(): THREE.Mesh {
  const N = 1024;
  const SPAN = 46;
  const tex = canvasTexture(N, N, (c) => {
    // 本塁を下の真ん中に置いた、内野の扇形
    const k = N / SPAN;
    c.translate(N / 2, N - 1.5 * k);
    c.scale(k, k);
    c.beginPath();
    c.moveTo(0, -3.4);
    c.lineTo(20.6, -24);
    c.arc(0, -18.4, 21.4, -0.26, Math.PI + 0.26, true);
    c.lineTo(-20.6, -24);
    c.closePath();
    // ふちをぼかして、元の土となじませる
    c.filter = 'blur(9px)';
    c.fillStyle = 'rgba(44,31,22,.6)';
    c.fill();
    c.filter = 'none';
    c.clip();
    // トンボをかけた筋。途切れ途切れの短い弧にする
    for (let i = 0; i < 260; i++) {
      const [q, w] = [3.6 + ((i * 7.13) % 23), (i * 2.399) % (Math.PI * 2)];
      c.strokeStyle = i % 2 ? 'rgba(20,13,8,.1)' : 'rgba(170,136,102,.09)';
      c.lineWidth = 0.14;
      c.beginPath();
      c.arc(0, -18.44, q, w, w + 0.25 + (i % 5) * 0.06);
      c.stroke();
    }
    // マウンドは元の土のまま
    c.globalCompositeOperation = 'destination-out';
    c.beginPath();
    c.arc(0, -18.44, 2.8, 0, Math.PI * 2);
    c.fill();
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(SPAN, SPAN), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, 0.006, 1.5 - SPAN / 2);
  m.renderOrder = -1;
  return m;
}

/** 夜間照明に照らされた内野。暗くした地面の上に光を足す */
export function buildLightPool(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), new THREE.MeshBasicMaterial({
    map: canvasTexture(256, 256, (c) => {
      const f = c.createRadialGradient(128, 128, 8, 128, 128, 128);
      f.addColorStop(0, 'rgba(255,226,180,.42)');
      f.addColorStop(0.55, 'rgba(255,214,160,.24)');
      f.addColorStop(1, 'rgba(255,205,150,0)');
      c.fillStyle = f;
      c.fillRect(0, 0, 256, 256);
    }),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, 0.29, -38); // マウンドより上
  return m;
}

/** 黒土の袋と山、トンボ */
export function buildSoilPile(): THREE.Group {
  const pile = new THREE.ConeGeometry(0.95, 0.62, 18, 3);
  const pos = pile.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const [x, z] = [pos.getX(i), pos.getZ(i)];
    const w = 1 + Math.sin(x * 9 + z * 5) * 0.09;
    pos.setXYZ(i, x * w, pos.getY(i), z * w);
  }
  pile.computeVertexNormals();
  const sack = (k: PropKit, x: number, z: number, h: number) => k
    .add(new THREE.CylinderGeometry(0.27, 0.32, h, 14), 0xcdb285, [x, h / 2, z])
    .add(new THREE.TorusGeometry(0.265, 0.035, 8, 18), 0xdcc59b, [x, h, z], [Math.PI / 2, 0, 0])
    .add(new THREE.SphereGeometry(0.25, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 1), 0x3a281c, [x, h - 0.01, z]);
  const k = new PropKit().add(pile, 0x3a281c, [0, 0.3, 0]);
  sack(k, -1.0, -0.35, 0.72);
  sack(k, -1.65, -0.15, 0.68);
  // 立てかけたトンボ
  k.rod([1.35, 0.03, 0.35], [0.45, 1.75, -0.55], 0.024, 0xc08a4d).box([0.45, 1.72, -0.55], 0.95, 0.13, 0.05, 0xc08a4d, [0, 0.2, 0.1]);
  return k.build();
}

export const DOME = { w: 8, h: 4.3, d: 11 };

/** 雨天練習用のドーム。入口は +Z */
export function buildDome(): THREE.Group {
  const { w, h, d } = DOME;
  const g = new THREE.Group();
  const arch = (u: number, r = 0): [number, number] => [-Math.cos(u * Math.PI) * (w / 2 + r), Math.sin(u * Math.PI) ** 0.8 * (h + r)];
  const k = new PropKit();
  const N = 16;
  const skin: number[] = [];
  const lining: number[] = [];
  const push = (to: number[], ...p: P3[]) => to.push(...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]);
  for (let i = 0; i < N; i++) {
    const [[x0, y0], [x1, y1]] = [arch(i / N), arch((i + 1) / N)];
    push(skin, [x1, y1, d / 2], [x1, y1, -d / 2], [x0, y0, -d / 2], [x0, y0, d / 2]);
    const [[a0, b0], [a1, b1]] = [arch(i / N, -0.05), arch((i + 1) / N, -0.05)];
    push(lining, [a0, b0, d / 2], [a0, b0, -d / 2], [a1, b1, -d / 2], [a1, b1, d / 2]);
    // 奥の壁
    push(lining, [a0, 0, -d / 2 + 0.03], [a1, 0, -d / 2 + 0.03], [a1, b1, -d / 2 + 0.03], [a0, b0, -d / 2 + 0.03]);
    push(skin, [x1, 0, -d / 2], [x0, 0, -d / 2], [x0, y0, -d / 2], [x1, y1, -d / 2]);
    for (let r = 0; r <= 4; r++) {
      const z = -d / 2 + (d * r) / 4;
      const [[p0, q0], [p1, q1]] = [arch(i / N, 0.05), arch((i + 1) / N, 0.05)];
      k.rod([p0, q0, z], [p1, q1, z], 0.055, STEEL);
    }
  }
  const sheet = (v: number[]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geo.computeVertexNormals();
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
    return geo;
  };
  k.add(sheet(skin), WHITE).add(sheet(lining), 0xc9d6cf);
  for (const s of [-1, 1]) k.box([s * (w / 2 + 0.1), 0, 0], 0.5, 0.3, d + 0.4, 0xb7b7b0);
  k.box([0, 0, 0], w - 0.2, 0.03, d - 0.1, 0x4f9a4a);
  g.add(k.build());
  // 奥と左右の緑の網
  const net = new THREE.Mesh(new THREE.PlaneGeometry(w - 1.4, h - 1.1), meshNetMaterial('20, 92, 52', 0.9));
  (net.material as THREE.MeshBasicMaterial).map!.repeat.set((w - 1.4) / NET_TILE_M / 1.6, (h - 1.1) / NET_TILE_M / 1.6);
  net.position.set(0, (h - 1.1) / 2 + 0.05, -d / 2 + 0.9);
  g.add(net);
  return g;
}

/** 夜間照明。灯具は +Z を向く。glow は点灯の明るさ 0〜1 */
export function buildLightTower(h = 15): { group: THREE.Group; glow: (v: number) => void } {
  const k = new PropKit();
  k.box([0, 0, 0], 1.6, 0.4, 1.6, 0xb7b7b0).rod([0, 0.3, 0], [0, h, 0], 0.32, STEEL, 0.2);
  for (let i = 0; i < h - 2; i++) k.box([0.36, 1 + i, 0], 0.06, 0.05, 0.4, DARK);
  const [W, H] = [6.2, 3.1];
  for (const y of [h, h + H / 2, h + H]) for (const z of [0.1, -0.35]) k.rod([-W / 2, y, z], [W / 2, y, z], 0.07, DARK);
  for (let i = 0; i <= 4; i++) {
    const x = -W / 2 + (W * i) / 4;
    for (const z of [0.1, -0.35]) k.rod([x, h, z], [x, h + H, z], 0.06, DARK);
  }
  for (const s of [-1, 1]) k.rod([0, h - 1.7, 0], [s * 1.9, h, 0], 0.09, DARK);
  const lamps: THREE.BufferGeometry[] = [];
  for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) {
    const [x, y] = [-W / 2 + W * ((i + 0.5) / 4), h + H * ((r + 0.5) / 2)];
    k.rod([x, y, -0.15], [x, y, 0.22], 0.42, DARK, 0.58);
    lamps.push(new THREE.CircleGeometry(0.52, 20).translate(x, y, 0.24));
  }
  const group = k.build();
  const face = new THREE.Mesh(mergeGeometries(lamps)!, new THREE.MeshBasicMaterial({ color: 0xffe9b0, toneMapped: false }));
  lamps.forEach((l) => l.dispose());
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(26, 20), new THREE.MeshBasicMaterial({
    map: canvasTexture(128, 128, (c) => {
      const f = c.createRadialGradient(64, 64, 4, 64, 64, 64);
      f.addColorStop(0, 'rgba(255,246,214,.95)');
      f.addColorStop(0.25, 'rgba(255,232,170,.4)');
      f.addColorStop(1, 'rgba(255,225,150,0)');
      c.fillStyle = f;
      c.fillRect(0, 0, 128, 128);
    }),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  halo.position.set(0, h + H / 2, 0.6);
  halo.renderOrder = 12;
  group.add(face, halo);
  return {
    group,
    glow: (v) => {
      halo.visible = v > 0;
      (halo.material as THREE.MeshBasicMaterial).opacity = v;
      (face.material as THREE.MeshBasicMaterial).color.set(v > 0 ? 0xfffbe8 : 0xdfe3dc);
    },
  };
}
