import * as THREE from 'three';
import type { PlayerFace } from '../playerHead';
import { createAnimeCelMaterial, createCelGripGeometry, createCelMesh, createCelTube } from '../celStyle';
import { createFielderAssetPool, type AnimatedFielder3D } from '../fielderRig';
import type { PlayerStyleOptions } from '../matchPlayers';
import { seeded } from '../meshKit';
import { dugoutOf, lineToField } from '../openingPlan';
import { poseBody, takeOffGlove, throwHand, catchHand, type BodyPose } from '../practiceItems';
import type { StadiumSpec } from '../stadium';
import { ease, mix, type Shot } from './stage';

// 円陣・土・インタビュー・引退式・入学式で共通に使う、人の動きと場所

export interface Cast {
  add: (player: PlayerFace | undefined, jersey: number, bare?: boolean) => AnimatedFielder3D;
  dispose: () => void;
}
/** 素手の部員を作る。bare は無帽 */
export function createCast(style: PlayerStyleOptions, scene: THREE.Object3D): Cast {
  const pool = createFielderAssetPool(style);
  return {
    add(player, jersey, bare = false) {
      const rig = pool.createFielder('BENCH', jersey, player);
      takeOffGlove(rig.bones);
      capOf(rig).visible = !bare;
      scene.add(rig.group);
      return rig;
    },
    dispose: () => pool.dispose(),
  };
}
/** 練習着：白い上下に、学校の帽子 */
export const practiceWear = (style: PlayerStyleOptions): PlayerStyleOptions => ({ ...style, shirtColor: 0xfbfbfa, pantsColor: 0xfbfbfa, accentColor: 0xfbfbfa, uniformPattern: 'NORMAL' });

export const capOf = (f: AnimatedFielder3D): THREE.Object3D => f.bones.headBone.children.at(-1)!;

const lerpArm = (a: BodyPose['r'], b: BodyPose['r'], k: number): BodyPose['r'] => {
  const [p, q] = [a ?? [0, 0, 0.1, -0.2], b ?? [0, 0, 0.1, -0.2]];
  return [mix(p[0], q[0], k), mix(p[1], q[1], k), mix(p[2], q[2], k), mix(p[3], q[3], k)];
};
/** 2つの姿勢の間 */
export function blend(a: BodyPose, b: BodyPose, k: number): BodyPose {
  const n = (key: 'lean' | 'spine' | 'head' | 'turn' | 'hip' | 'knee' | 'ankle') => mix(a[key] ?? 0, b[key] ?? 0, k);
  return { lean: n('lean'), spine: n('spine'), head: n('head'), turn: n('turn'), hip: n('hip'), knee: n('knee'), ankle: n('ankle'), open: mix(a.open ?? 0.1, b.open ?? 0.1, k), r: lerpArm(a.r, b.r, k), l: lerpArm(a.l, b.l, k) };
}
/** 足の裏を着けたまま、ひざを squat だけ曲げて、体を lean だけ前へ倒す */
export const crouch = (lean: number, squat: number, more: BodyPose = {}): BodyPose => ({ lean, hip: -squat - lean, knee: squat * 2, ankle: -squat, ...more });
/** 同じ形に左右の腕を置く */
export const arms = (a: [number, number, number, number]): Pick<BodyPose, 'r' | 'l'> => ({ r: a, l: a });

/** 両ひざを地面につく。sit は、かかとのほうへ腰を落とす角度 */
export function kneel(f: AnimatedFielder3D, sit: number, lean: number, more: BodyPose): void {
  poseBody(f.bones, { ...more, lean, hip: -sit - lean, knee: Math.PI / 2 + sit, ankle: 1.1, open: more.open ?? 0.16 });
}

/** 顔の真ん中の高さ。背の高さで変わるので、寄りのカメラはこれに合わせる */
export function faceY(f: AnimatedFielder3D): number {
  f.group.updateWorldMatrix(true, true);
  return f.bones.headBone.getWorldPosition(new THREE.Vector3()).y + 0.1;
}
/** 両手の真ん中（世界の座標） */
export function gripOf(f: AnimatedFielder3D): THREE.Vector3 {
  f.group.updateWorldMatrix(true, true);
  return throwHand(f.bones).getWorldPosition(new THREE.Vector3()).add(catchHand(f.bones).getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
}
export const handAt = (f: AnimatedFielder3D, side: 'r' | 'l' = 'r'): THREE.Vector3 => {
  f.group.updateWorldMatrix(true, true);
  return (side === 'r' ? throwHand : catchHand)(f.bones).getWorldPosition(new THREE.Vector3());
};

/** 場面の中の座標。+z がグラウンドの内側、x が横 */
export interface Site {
  group: THREE.Group;
  at: (x: number, y: number, z: number) => [number, number, number];
  shot: (pos: [number, number, number], look: [number, number, number], fov: number) => Shot;
}
/** 一塁側ベンチの扉の前。group に置いた物は、グラウンドへ向いた座標で並べられる */
export function benchFront(spec: StadiumSpec, fromWall: number): Site {
  const d = dugoutOf(spec, 1);
  const { x, z } = d ? lineToField(1, d.gateS, d.wall - fromWall) : lineToField(1, 16, 8);
  return siteAt(x, z, -Math.PI * 0.75);
}
export function siteAt(x: number, z: number, yaw: number): Site {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = yaw;
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const at = (px: number, y: number, pz: number): [number, number, number] => [x + px * c + pz * s, y, z - px * s + pz * c];
  return { group, at, shot: (pos, look, fov) => ({ pos: at(...pos), look: at(...look), fov }) };
}

/** 口をひもでしばる、白い布の袋 */
export function createSandBag(): THREE.Group {
  const g = new THREE.Group();
  const tube = createCelTube([[0, 0.085], [0.03, 0.115], [0.1, 0.12], [0.16, 0.1], [0.2, 0.085], [0.23, 0.1]], 16, 4);
  tube.scale(1, 1, 0.8);
  g.add(createCelMesh(tube, createAnimeCelMaterial({ color: '#f6f5f0' })));
  const inside = new THREE.Mesh(new THREE.CircleGeometry(0.08, 14), new THREE.MeshLambertMaterial({ color: 0x3f3128 }));
  inside.rotation.x = -Math.PI / 2;
  inside.position.y = 0.19;
  g.add(inside);
  return g;
}

/** 手に持つマイク。にぎりは -Y、頭は +Y */
export function createMic(): THREE.Group {
  const g = new THREE.Group();
  const part = (geo: THREE.BufferGeometry, color: string, y: number) => {
    const m = createCelMesh(geo, createAnimeCelMaterial({ color }));
    m.position.y = y;
    g.add(m);
  };
  part(new THREE.CylinderGeometry(0.02, 0.016, 0.19, 12), '#20232b', 0);
  part(new THREE.CylinderGeometry(0.027, 0.027, 0.016, 14), '#e4e7ee', 0.098);
  part(new THREE.CapsuleGeometry(0.034, 0.035, 6, 14), '#15171d', 0.145);
  return g;
}

/** ひじを下にして、送球する手（side が 'l' なら反対の手）の手首を target（世界の座標）へ置く。届かないときは、その向きへ伸ばす */
export function reachHand(f: AnimatedFielder3D, target: THREE.Vector3, side: 'r' | 'l' = 'r'): void {
  const [shoulder, elbow, wrist] = side === 'r' ? [f.bones.rShoulderBone, f.bones.rElbowBone, throwHand(f.bones)] : [f.bones.lShoulderBone, f.bones.lElbowBone, catchHand(f.bones)];
  const torso = shoulder.parent!;
  torso.updateWorldMatrix(true, false);
  const [upper, fore] = [-elbow.position.y, -wrist.position.y];
  const to = torso.worldToLocal(target.clone()).sub(shoulder.position);
  const reach = Math.max(0.12, Math.min((upper + fore) * 0.985, to.length()));
  to.normalize();
  const pole = new THREE.Vector3(side === 'r' ? 0.3 : -0.3, -1, -0.12);
  pole.addScaledVector(to, -pole.dot(to)).normalize();
  const along = (upper * upper + reach * reach - fore * fore) / (2 * reach);
  const bone = to.clone().multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - along * along))).normalize();
  const z = pole.clone().negate().addScaledVector(bone, pole.dot(bone)).normalize();
  const y = bone.clone().negate();
  shoulder.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
  elbow.rotation.set(Math.acos(Math.max(-1, Math.min(1, (upper * upper + fore * fore - reach * reach) / (2 * upper * fore)))) - Math.PI, 0, 0);
}

/** マイクの頭の中心と、握る所の間（m） */
const MIC_GRIP = 0.185;
/** 手首は、握った所からこれだけ離れる */
const WRIST_M = 0.05;
export interface HandMic {
  group: THREE.Group;
  /** マイクの頭を head に、柄から頭への向きを axis にして、f の右手で握らせる。姿勢を付けた後に呼ぶ */
  hold: (f: AnimatedFielder3D, head: THREE.Vector3, axis: THREE.Vector3) => void;
  /** 手を放して、しまう */
  hide: () => void;
}
/** 右手で握るマイク。指が柄に巻き、手首は柄とほぼ直角につながる */
export function createHandMic(): HandMic {
  const group = createMic();
  const skin = new THREE.MeshBasicMaterial();
  const hand = createCelMesh(createCelGripGeometry(), skin);
  const part = (geo: THREE.BufferGeometry) => { const m = createCelMesh(geo, skin); hand.add(m); return m; };
  const thumb = part(new THREE.CapsuleGeometry(0.0135, 0.042, 5, 10));
  thumb.position.set(0.012, 0.047, 0.024);
  thumb.rotation.set(0.25, 0, 0.95);
  const wrist = part(new THREE.SphereGeometry(0.038, 14, 10));
  wrist.position.set(WRIST_M - 0.008, 0, -0.008);
  hand.position.y = 0.145 - MIC_GRIP;
  group.add(hand);
  let holder: AnimatedFielder3D | null = null;
  const fist = (f: AnimatedFielder3D, on: boolean) => { throwHand(f.bones).children[0].visible = on; };
  const [x, y, z, grip, at, elbow] = Array.from({ length: 6 }, () => new THREE.Vector3());
  return {
    group,
    hold(f, head, axis) {
      if (holder !== f) {
        if (holder) fist(holder, true);
        holder = f;
        fist(f, false);
        const own = (f.bones.headBone.parent!.children[0].children[0] as THREE.Mesh).material;
        for (const m of [hand, thumb, wrist]) (m.children[0] as THREE.Mesh).material = own;
      }
      group.visible = true;
      y.copy(axis).normalize();
      group.position.copy(head).addScaledVector(y, -0.145);
      grip.copy(head).addScaledVector(y, -MIC_GRIP);
      at.copy(grip);
      // 手首の向きは前腕の向きで決まり、前腕の向きは手首の位置で決まるので、くり返して合わせる
      for (let i = 0; i < 4; i++) {
        reachHand(f, at);
        f.group.updateWorldMatrix(true, true);
        x.copy(f.bones.rElbowBone.getWorldPosition(elbow)).sub(at);
        x.addScaledVector(y, -x.dot(y)).normalize();
        at.copy(grip).addScaledVector(x, WRIST_M);
      }
      z.crossVectors(x, y);
      group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    },
    hide() {
      if (holder) fist(holder, true);
      holder = null;
      group.visible = false;
    },
  };
}
/** 口の前の点（世界の座標）。ahead は、くちびるからの距離 */
export function mouthOf(f: AnimatedFielder3D, ahead: number): THREE.Vector3 {
  f.group.updateWorldMatrix(true, true);
  return f.bones.headBone.localToWorld(new THREE.Vector3(0, 0.018, 0.1 + ahead));
}

/** 片足の長さ・もも・すねから、足の裏が (前へ ahead, 高さ lift) に来る関節の角度を出す */
function legTo(len: { thigh: number; shin: number }, ahead: number, drop: number): [hip: number, knee: number] {
  const d = Math.min(len.thigh + len.shin - 0.001, Math.hypot(ahead, drop));
  const at = Math.atan2(-ahead, drop);
  const inner = Math.acos((len.thigh ** 2 + d * d - len.shin ** 2) / (2 * len.thigh * d));
  return [at - inner, Math.PI - Math.acos((len.thigh ** 2 + len.shin ** 2 - d * d) / (2 * len.thigh * len.shin))];
}
/**
 * 前へ dist だけ1歩出る。k は 0〜1。左足を踏み出し、体を運び、右足をそろえる。地面に着いた足は、すべらない。
 * 姿勢を付けた後に呼び、戻り値だけ体を前へ動かす。
 */
export function stepForward(f: AnimatedFielder3D, k: number, dist: number): number {
  const b = f.bones;
  const len = b.legLens!;
  const c = Math.max(0, Math.min(1, k));
  if (c <= 0 || c >= 1) return c * dist;
  const body = dist * ease(c);
  const foot = (from: number) => { const u = Math.max(0, Math.min(1, (c - from) / 0.5)); return { at: dist * ease(u), lift: 0.075 * Math.sin(Math.PI * u), roll: Math.sin(Math.PI * 2 * u) * 0.22 }; };
  const [l, r] = [foot(0), foot(0.5)];
  // いちばん遠い着いた足に、届く高さまで腰を下げる
  const far = Math.max(...[l, r].map((p) => Math.abs(p.at - body)));
  const down = Math.min(len.thigh + len.shin - 0.012, Math.sqrt((len.thigh + len.shin - 0.004) ** 2 - far * far));
  b.pelvisBone.position.set(0, len.hipDrop + down + len.sole, 0);
  for (const [h, n, a, p, s] of [[b.lHipBone, b.lKneeBone, b.lAnkleBone, l, -1], [b.rHipBone, b.rKneeBone, b.rAnkleBone, r, 1]] as const) {
    const [hip, knee] = legTo(len, p.at - body, down - p.lift);
    h.rotation.set(hip, 0, 0.05 * s);
    n.rotation.set(knee, 0, 0);
    a.rotation.set(-hip - knee + p.roll, 0, 0);
  }
  const swing = 0.3 * Math.sin(Math.PI * 2 * c);
  b.lShoulderBone.rotation.x += swing;
  b.rShoulderBone.rotation.x -= swing;
  return body;
}

/** 満開の桜。花は1本につき大きなかたまりをいくつか重ねる */
export function createCherries(list: readonly { x: number; z: number; h: number }[], seed: string): THREE.Group {
  const g = new THREE.Group();
  const rnd = seeded(`${seed}/cherry`);
  const [bark, puffs]: [THREE.BufferGeometry[], THREE.Matrix4[]] = [[], []];
  const q = new THREE.Quaternion();
  const branch = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) => {
    const geo = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 7);
    geo.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()), new THREE.Vector3(1, 1, 1)));
    bark.push(geo);
  };
  for (const { x, z, h } of list) {
    const fork = new THREE.Vector3(x + (rnd() - 0.5) * 0.3, h * 0.36, z);
    branch(new THREE.Vector3(x, 0, z), fork, h * 0.045, h * 0.034);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rnd();
      const tip = new THREE.Vector3(x + Math.cos(a) * h * 0.34, h * (0.62 + rnd() * 0.2), z + Math.sin(a) * h * 0.34);
      branch(fork, tip, h * 0.022, h * 0.01);
      for (let k = 0; k < 9; k++) {
        const s = h * (0.07 + rnd() * 0.08);
        puffs.push(new THREE.Matrix4().compose(tip.clone().add(new THREE.Vector3((rnd() - 0.5) * h * 0.4, (rnd() - 0.42) * h * 0.26, (rnd() - 0.5) * h * 0.4)), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, 0)), new THREE.Vector3(s, s * 0.8, s)));
      }
    }
  }
  const wood = new THREE.MeshLambertMaterial({ color: 0x54403a });
  for (const b of bark) g.add(new THREE.Mesh(b, wood));
  const flower = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x6b3f4c }), puffs.length);
  const c = new THREE.Color();
  puffs.forEach((m, i) => {
    flower.setMatrixAt(i, m);
    flower.setColorAt(i, c.set([0xfbd0dd, 0xf7bccd, 0xfde3ea, 0xf3aec3][i % 4]));
  });
  flower.frustumCulled = false;
  g.add(flower);
  return g;
}

/** 舞い落ちる花びら（または砂ぼこり） */
export function createPetals(n: number, box: { x: number; y: number; z: number; w: number; h: number; d: number }, seed: string): { mesh: THREE.InstancedMesh; tick: (t: number) => void } {
  const rnd = seeded(`${seed}/petal`);
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.05, 0.034), new THREE.MeshBasicMaterial({ color: 0xffd3df, side: THREE.DoubleSide }), n);
  mesh.frustumCulled = false;
  const at = Array.from({ length: n }, () => ({ x: rnd(), y: rnd(), z: rnd(), v: 0.35 + rnd() * 0.3, a: rnd() * 6.3 }));
  const m = new THREE.Matrix4();
  const [q, e, p, one] = [new THREE.Quaternion(), new THREE.Euler(), new THREE.Vector3(), new THREE.Vector3(1, 1, 1)];
  return {
    mesh,
    tick(t) {
      at.forEach((o, i) => {
        const y = (((o.y * box.h - o.v * t) % box.h) + box.h) % box.h;
        p.set(box.x + (((o.x + t * 0.03) % 1) - 0.5) * box.w + 0.25 * Math.sin(t * 1.3 + o.a), box.y + y, box.z + (o.z - 0.5) * box.d);
        mesh.setMatrixAt(i, m.compose(p, q.setFromEuler(e.set(t * 1.9 + o.a, o.a, t * 1.3)), one));
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
