import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { coachPartsFromSeed } from '../../core/coach';
import { managerPartsFromSeed } from '../../core/manager';
import { createAnimeCelMaterial, createCelMesh, createCelTube } from '../celStyle';
import type { AnimatedFielder3D } from '../fielderRig';
import { createManagerHead } from '../managerHead';
import { canvasTexture, Mesher, seeded } from '../meshKit';
import { coachFace } from '../playerHead';
import type { BodyPose } from '../practiceItems';
import { pose, STAND, SUIT } from './actors';
import { blend, createCast, reachHand } from './cast';
import { ease } from './stage';
import { dressSuit } from './suit';

// 記者会見の部屋に置く物と、いすに座って取材する記者たち

/** 壇の横に飾る花。白い台の花びんに、ガーベラ・カーネーション・小花と葉を丸く生ける */
export function createFlowerStand(seed: string): THREE.Group {
  const group = new THREE.Group();
  const rnd = seeded(`${seed}/flowers`);
  const parts = new Map<string, THREE.BufferGeometry[]>();
  const put = (color: string, geo: THREE.BufferGeometry, m: THREE.Matrix4) => {
    geo.applyMatrix4(m);
    if (!parts.has(color)) parts.set(color, []);
    parts.get(color)!.push(geo);
  };
  const ball = (x: number, y: number, z: number, w = 10, h = 7) => { const g = new THREE.SphereGeometry(1, w, h); g.scale(x, y, z); return g; };
  const at = new THREE.Matrix4();
  // 白い台と、首のくびれた花びん
  put('#f4f1ea', new THREE.CylinderGeometry(0.17, 0.2, 0.62, 28), at.makeTranslation(0, 0.31, 0));
  put('#d9c9a0', new THREE.CylinderGeometry(0.195, 0.195, 0.03, 28), at.makeTranslation(0, 0.63, 0));
  put('#3f6fa8', createCelTube([[0, 0.07], [0.02, 0.085], [0.1, 0.115], [0.17, 0.085], [0.21, 0.062], [0.235, 0.078]], 24, 5), at.makeTranslation(0, 0.645, 0));
  const center = new THREE.Vector3(0, 1.02, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const facing = (dir: THREE.Vector3, r: number, spin: number, scale = 1) => new THREE.Matrix4().compose(
    center.clone().addScaledVector(dir, r).add(new THREE.Vector3(0, dir.y * 0.07, 0)),
    new THREE.Quaternion().setFromUnitVectors(up, dir).multiply(new THREE.Quaternion().setFromAxisAngle(up, spin)), new THREE.Vector3(scale, scale, scale));
  // 外がわへ伸びる葉と茎
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const dir = new THREE.Vector3(Math.cos(a), -0.25 + 1.1 * rnd(), Math.sin(a)).normalize();
    const leaf = ball(0.032, 0.1, 0.008, 8, 8);
    leaf.translate(0, 0.07, 0);
    put(i % 3 ? '#3f8a4c' : '#5fa757', leaf, facing(dir, 0.19 + rnd() * 0.05, rnd() * 6));
  }
  const core = ball(0.19, 0.2, 0.19, 14, 10);
  put('#2f6b3c', core, at.makeTranslation(0, center.y, 0));
  // 花は、らせん状に並べると、すき間なくかたよらない
  const N = 34;
  for (let i = 0; i < N; i++) {
    const y = 1 - ((i + 0.5) / N) * 1.3;
    const a = i * 2.39996;
    const dir = new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
    const m = facing(dir, 0.235 + rnd() * 0.035, rnd() * 6, 0.92 + rnd() * 0.2);
    const kind = i % 4;
    if (kind === 0 || kind === 2) {
      // ガーベラ：細い花びらを2重に並べ、真ん中に丸い芯
      const color = kind === 0 ? '#e8546e' : ['#fdfdf8', '#f7c948'][(i >> 2) % 2];
      for (const [n, len, lift] of [[11, 0.056, 0], [8, 0.038, 0.012]]) for (let k = 0; k < n; k++) {
        const petal = ball(0.0125, 0.0045, len / 2, 6, 5);
        petal.translate(0, lift, 0.018 + len / 2);
        petal.rotateX(-0.18);
        petal.rotateY((k / n) * Math.PI * 2 + lift * 20);
        put(color, petal, m);
      }
      const eye = ball(0.018, 0.012, 0.018, 9, 6);
      eye.translate(0, 0.016, 0);
      put(color === '#f7c948' ? '#7a4a1e' : '#f2b632', eye, m);
    } else if (kind === 1) {
      // カーネーション：ひだのある花びらの玉
      for (let k = 0; k < 13; k++) {
        const [r, h] = k < 7 ? [0.033, 0.004] : k < 12 ? [0.018, 0.022] : [0, 0.03];
        const g = ball(0.021, 0.013, 0.021, 7, 5);
        g.translate(r * Math.cos(k * 0.9 + h * 30), h, r * Math.sin(k * 0.9 + h * 30));
        put(['#f6b4c4', '#fdfdf8'][(i >> 2) % 2], g, m);
      }
    } else {
      // 小さな花を、ひとかたまり
      for (let k = 0; k < 6; k++) {
        const g = ball(0.015, 0.012, 0.015, 6, 5);
        g.translate(0.032 * Math.cos(k * 1.26) * (k < 5 ? 1 : 0), 0.014 + (k % 2) * 0.01, 0.032 * Math.sin(k * 1.26) * (k < 5 ? 1 : 0));
        put('#9a86d8', g, m);
      }
    }
  }
  for (const [color, list] of parts) group.add(createCelMesh(mergeGeometries(list.map((g) => { const f = g.index ? g.toNonIndexed() : g; f.deleteAttribute('uv'); return f; })), createAnimeCelMaterial({ color })));
  return group;
}

/** 画面を支える台。画面の中心が原点。floor は床までの深さ、w・h は画面の大きさ */
export function createScreenStand(w: number, h: number, floor: number): THREE.Mesh {
  const m = new Mesher();
  const [dark, steel] = [0x1b1f29, 0x596072];
  const z = -0.14;
  for (const s of [-1, 1]) {
    const x = s * w * 0.27;
    m.box([x, -floor + 0.09, z], 0.075, floor + h * 0.3, 0.06, 0, steel);
    // 前後に伸びた脚と、車輪
    m.box([x, -floor + 0.06, z + 0.06], 0.085, 0.05, 0.74, 0, dark);
    for (const k of [-0.27, 0.39]) m.box([x, -floor, z + k], 0.05, 0.062, 0.07, 0, 0x0c0e13);
  }
  m.box([0, -floor + 0.36, z], w * 0.54, 0.05, 0.05, 0, steel);
  m.box([0, -h / 2 - 0.2, z + 0.02], w * 0.54, 0.05, 0.05, 0, steel);
  m.box([0, -h * 0.22, -0.09], w * 0.62, h * 0.44, 0.06, 0, dark);
  return m.build();
}

/** いすに座る。ももは床と平行で、足の裏は床 */
const SIT: BodyPose = { hip: -1.5, knee: 1.52, open: 0.13, spine: 0.03 };
type Job = 'NOTE' | 'LAPTOP' | 'CAMERA' | 'LISTEN';
const SIT_ARMS: Record<Job, Pick<BodyPose, 'r' | 'l' | 'spine' | 'head'>> = {
  NOTE: { spine: 0.1, head: 0.16, r: [-0.42, -0.2, 0.08, -1.05], l: [-0.42, -0.25, 0.1, -1.0] },
  LAPTOP: { spine: 0.08, head: 0.12, r: [-0.34, -0.08, 0.08, -1.12], l: [-0.34, -0.08, 0.08, -1.12] },
  CAMERA: { spine: 0.06, head: 0.05 },
  LISTEN: { spine: 0.02, head: 0.0, r: [-0.34, -0.3, 0.1, -0.86], l: [-0.34, -0.3, 0.1, -0.86] },
};
const SEAT_X = [-2.75, -1.85, -0.95, 1.95, 2.85, 3.75];
const SEAT_Z = [3.1, 4.25, 5.4];
/** 質問する記者の席（前の列） */
const ASKING = [3, 1];

export interface PressCorps {
  /** k 番目の質問をする記者 */
  asker: (k: number) => AnimatedFielder3D;
  /** standing は立って質問する人（-1 なら全員が座る）、u は立ち上がった割合 */
  tick: (t: number, standing: number, u: number) => void;
  /** フラッシュ。rate が大きいほどよく光る */
  flash: (t: number, rate: number) => void;
  dispose: () => void;
}

/** こぶしの真ん中は、手首からこれだけ先 */
const FIST_M = 0.055;
/** カメラを構える。右手は本体の右横をにぎり、左手はレンズを下から支える。ひじは下へしめる */
function holdCamera(f: AnimatedFielder3D, camera: THREE.Vector3, yaw: number): void {
  f.group.updateWorldMatrix(true, true);
  const b = f.bones;
  /** 体の左を正にした横の位置 */
  const across = (o: THREE.Object3D) => { const p = o.getWorldPosition(new THREE.Vector3()); return p.x * Math.cos(yaw) - p.z * Math.sin(yaw); };
  const rightArm = across(b.rShoulderBone) < across(b.lShoulderBone) ? 'r' : 'l';
  const place = (side: 'r' | 'l', left: number, up: number, ahead: number) => {
    const fist = new THREE.Vector3(camera.x + Math.cos(yaw) * left + Math.sin(yaw) * ahead, camera.y + up, camera.z - Math.sin(yaw) * left + Math.cos(yaw) * ahead);
    const at = fist.clone();
    // こぶしは前腕の先に付くので、前腕の向きに合わせて手首の位置を決める
    for (let i = 0; i < 4; i++) {
      reachHand(f, at, side);
      f.group.updateWorldMatrix(true, true);
      const fore = at.clone().sub((side === 'r' ? b.rElbowBone : b.lElbowBone).getWorldPosition(new THREE.Vector3())).normalize();
      at.copy(fist).addScaledVector(fore, -FIST_M);
    }
  };
  place(rightArm, -0.095, -0.02, 0);
  place(rightArm === 'r' ? 'l' : 'r', 0.015, -0.08, 0.105);
}

/** 3列のいすに座った記者。1人ずつ顔・髪・上着がちがい、書く・打つ・撮る・聞く */
export function createPressCorps(scene: THREE.Scene, seed: string): PressCorps {
  const rnd = seeded(`${seed}/press`);
  const JACKETS = [0x26324a, 0x4d545f, 0x25272e, 0x6a5a48];
  const casts = JACKETS.map((c) => createCast({ ...SUIT, shirtColor: c, pantsColor: c === 0x6a5a48 ? 0x2c2f38 : c, undershirtColor: c, accentColor: c }, scene));
  const TIES = ['#2f6f8f', '#8c1d2b', '#3d5a45', '#c19a3a', '#5a4a86'];
  const trash: (() => void)[] = [];
  const things = new Mesher();
  const glow = canvasTexture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 1, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(235,244,255,.8)');
    g.addColorStop(1, 'rgba(220,235,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  const flashes: { m: THREE.Mesh; at: number; gap: number }[] = [];
  const people = SEAT_Z.flatMap((z, row) => SEAT_X.map((x0, i) => {
    const n = row * SEAT_X.length + i;
    const x = x0 + (row % 2 ? 0.3 * Math.sign(x0) : 0);
    const k = (n * 3 + row) % JACKETS.length;
    const rig = casts[k].add(coachFace(coachPartsFromSeed(`${seed}/press/${n}`)), 0, true);
    trash.push(dressSuit(rig, `#${JACKETS[k].toString(16).padStart(6, '0')}`, TIES[(n * 2 + row) % TIES.length]));
    if ((n + row) % 4 === 1 && !(row === 0 && ASKING.includes(i))) {
      // 女性の記者
      const head = createManagerHead(managerPartsFromSeed(`${seed}/press/${n}`), 0.125);
      rig.bones.headBone.children.forEach((c) => { c.visible = false; });
      rig.bones.headBone.add(head.group);
      trash.push(() => { head.group.removeFromParent(); head.dispose(); });
    }
    const yaw = Math.PI + Math.atan2(x, z + 1.5);
    rig.group.position.set(x, 0.02, z);
    rig.group.rotation.y = yaw;
    const asks = row === 0 && ASKING.includes(i);
    const job: Job = asks ? 'LISTEN' : (['CAMERA', 'NOTE', 'LAPTOP', 'NOTE', 'CAMERA', 'LISTEN'] as Job[])[(n + row * 2) % 6];
    const on = (ahead: number, side = 0): [number, number] => [x + Math.sin(yaw) * ahead + Math.cos(yaw) * side, z + Math.cos(yaw) * ahead - Math.sin(yaw) * side];
    // いす：座る板・背もたれ・4本の脚
    const [cx, cz] = on(-0.44);
    things.box([cx, 0.4, cz], 0.46, 0.045, 0.44, yaw, 0x2b3a5c);
    const [bx, bz] = on(-0.68);
    things.box([bx, 0.58, bz], 0.44, 0.32, 0.035, yaw, 0x2b3a5c);
    for (const s of [-0.21, 0.21]) {
      for (const a of [-0.25, -0.64]) { const [lx, lz] = on(a, s); things.box([lx, 0, lz], 0.028, 0.41, 0.028, yaw, 0x9aa1ad); }
      const [px, pz] = on(-0.67, s);
      things.box([px, 0.4, pz], 0.028, 0.5, 0.028, yaw, 0x9aa1ad);
    }
    const camera = new THREE.Vector3();
    if (job === 'NOTE') {
      const [px, pz] = on(-0.1, 0.02);
      things.box([px, 0.665, pz], 0.17, 0.012, 0.23, yaw, 0xfdfdf6);
      things.box([px, 0.655, pz], 0.18, 0.011, 0.24, yaw, 0x2c4a7c);
    } else if (job === 'LAPTOP') {
      const [px, pz] = on(-0.12);
      things.box([px, 0.63, pz], 0.33, 0.016, 0.23, yaw, 0xb9bec8);
      const [[ax, az], [dx, dz], [ex, ez], [fx, fz]] = [on(0.0, -0.165), on(0.0, 0.165), on(0.07, 0.165), on(0.07, -0.165)];
      things.quad([ax, 0.645, az], [dx, 0.645, dz], [ex, 0.85, ez], [fx, 0.85, fz], 0x8f96a3);
    }
    pose(rig, { ...SIT, ...SIT_ARMS[job] });
    rig.group.updateWorldMatrix(true, true);
    if (job === 'CAMERA') {
      // 顔の前に構えたカメラ。両手は左右から支える
      camera.copy(rig.bones.headBone.localToWorld(new THREE.Vector3(0, 0.035, 0.2)));
      const along = (d: number, up = 0): [number, number, number] => [camera.x + Math.sin(yaw) * d, camera.y + up, camera.z + Math.cos(yaw) * d];
      things.box(along(0, -0.045), 0.15, 0.095, 0.075, yaw, 0x15171d);
      things.box(along(0, 0.05), 0.06, 0.03, 0.06, yaw, 0x1f222a);
      things.beam(along(0.03), along(0.17), 0.082, 0x23262f);
      things.beam(along(0.165), along(0.175), 0.06, 0x6f8fb5);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }));
      m.position.set(...along(0.14, 0.1));
      m.visible = false;
      scene.add(m);
      flashes.push({ m, at: rnd() * 2, gap: 0.9 + rnd() * 1.9 });
    }
    return { rig, job, yaw, camera, seed: rnd() * 9 };
  }));
  scene.add(things.build());
  const seatOf = (k: number) => ASKING[k % ASKING.length];
  return {
    asker: (k) => people[seatOf(k)].rig,
    tick(t, standing, u) {
      people.forEach(({ rig, job, yaw, camera, seed: s }, i) => {
        const beat = t + s * 3;
        // ときどき手を止めて、前を見る
        const look = job === 'NOTE' || job === 'LAPTOP' ? ease((Math.sin(beat * 0.55) - 0.1) * 2) : 0;
        const base = SIT_ARMS[job];
        const busy = (1 - look) * Math.sin(beat * (job === 'LAPTOP' ? 13 : 9));
        const nod = job === 'LISTEN' ? 0.07 * Math.max(0, Math.sin(beat * 1.7)) ** 4 : 0;
        const r = base.r && ([base.r[0] + 0.018 * busy, base.r[1], base.r[2], base.r[3]] as BodyPose['r']);
        const sit: BodyPose = { ...SIT, ...base, r, head: (base.head ?? 0) * (1 - look) + nod + 0.01 * Math.sin(beat), turn: job === 'CAMERA' ? 0 : 0.05 * Math.sin(beat * 0.4) };
        const up = standing >= 0 && i === seatOf(standing) ? u : 0;
        // 立つ途中は、いったん上体を前へ倒す
        pose(rig, up ? blend({ ...sit, lean: 0.5 * Math.sin(Math.PI * up), hip: (sit.hip ?? 0) - 0.5 * Math.sin(Math.PI * up) }, { ...STAND, head: 0.02 * Math.sin(t * 5), l: [0.03, 0, 0.1, -0.15] }, up) : sit);
        if (job === 'CAMERA') holdCamera(rig, camera, yaw);
      });
    },
    flash: (t, rate) => flashes.forEach(({ m, at, gap }) => { m.visible = rate > 0 && ((t * rate + at) % gap) < 0.06 * rate; }),
    dispose() {
      trash.forEach((f) => f());
      casts.forEach((c) => c.dispose());
    },
  };
}
