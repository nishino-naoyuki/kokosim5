import * as THREE from 'three';
import type { ManagerParts } from '../../core/manager';
import { createManagerHead } from '../managerHead';
import { CEL_SKIN, createAnimeCelMaterial, createCelHeadGeometry, createCelMesh, createCelTube, drawAnimeHead } from '../celStyle';
import { blouseGeometry, blouseTexture, bowGeometry, calfGeometry, collarGeometry, girlHandGeometry, loaferGeometry, skirtGeometry, thighGeometry, waistGeometry } from './girlParts';
import type { AnimatedFielder3D, FielderRigBones } from '../fielderRig';
import type { ManagerMood } from '../managerPortrait';
import type { PlayerStyleOptions } from '../matchPlayers';
import { canvasTexture } from '../meshKit';
import { poseBody, takeOffGlove, type BodyPose } from '../practiceItems';

// ---------------------------------------------------------------------------
// 選手（野手の骨組みに、式での姿勢をさせる）
// ---------------------------------------------------------------------------
/** 行進の速さ (m/s) と、1周期（2歩）の秒 */
export const MARCH_MPS = 1.12;
export const MARCH_CYCLE_SEC = 1.06;

/** 片脚の角度。phase 0〜1。前半は地面を押し、後半はひざを高く上げて前へ出す */
function marchLeg(phase: number): { hip: number; knee: number; ankle: number } {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.54) {
    const w = p / 0.54;
    return { hip: -0.33 + 0.66 * w, knee: 0.04 + 0.12 * w * w, ankle: 0.28 - 0.5 * w };
  }
  const w = (p - 0.54) / 0.46;
  const lift = Math.sin(Math.PI * Math.min(1, w * 1.08));
  return { hip: 0.33 - 0.66 * w - 0.72 * lift, knee: 0.16 * (1 - w) + 1.12 * lift, ankle: -0.2 + 0.4 * w };
}

/** 腕を肩の高さまで振り、ひざを高く上げる入場行進。arms を false にすると、手は動かさない（旗や板を持つとき） */
export function marchPose(b: FielderRigBones, phase: number, arms = true): void {
  const len = b.legLens!;
  const [l, r] = [marchLeg(phase), marchLeg(phase + 0.5)];
  const stance = ((phase % 1) + 1) % 1 < 0.54 ? l : r;
  const down = len.hipDrop + len.thigh * Math.cos(stance.hip) + len.shin * Math.cos(stance.hip + stance.knee) + len.sole;
  b.pelvisBone.position.set(0, down, 0);
  const s = Math.sin(phase * Math.PI * 2);
  b.pelvisBone.rotation.set(0, 0.08 * s, 0);
  b.spineBone.rotation.set(-0.03, -0.16 * s, 0);
  b.headBone.rotation.set(-0.03, 0.08 * s, 0);
  for (const [h, k, a, leg, side] of [[b.lHipBone, b.lKneeBone, b.lAnkleBone, l, -1], [b.rHipBone, b.rKneeBone, b.rAnkleBone, r, 1]] as const) {
    h.rotation.set(leg.hip, 0, 0.03 * side);
    k.rotation.set(leg.knee, 0, 0);
    a.rotation.set(leg.ankle, 0, 0);
  }
  if (!arms) return;
  const swing = Math.sin(phase * Math.PI * 2 + 0.5);
  b.lShoulderBone.rotation.set(-0.42 + 1.05 * swing, 0, -0.07);
  b.rShoulderBone.rotation.set(-0.42 - 1.05 * swing, 0, 0.07);
  b.lElbowBone.rotation.set(-0.08, 0, 0);
  b.rElbowBone.rotation.set(-0.08, 0, 0);
}

export const STAND: BodyPose = { head: 0, r: [0.02, 0, 0.09, -0.1], l: [0.02, 0, 0.09, -0.1] };
export const HOLD_OUT: BodyPose = { spine: 0.06, head: 0.12, r: [-1.18, 0.3, -0.02, -0.38], l: [-1.18, 0.3, -0.02, -0.38] };
/** 両手で受け取り、頭を下げる（k 0〜1） */
export const receivePose = (k: number, bow: number): BodyPose => ({
  lean: 0.5 * bow, spine: 0.04 + 0.4 * bow, head: 0.1 * k + 0.1 * bow, hip: -0.5 * bow,
  r: [mix(0.02, -1.15 - 0.35 * bow, k), 0.3 * k, 0.05, mix(-0.1, -0.45, k)], l: [mix(0.02, -1.15 - 0.35 * bow, k), 0.3 * k, 0.05, mix(-0.1, -0.45, k)],
});
const mix = (a: number, b: number, w: number): number => a + (b - a) * w;

export const pose = (f: AnimatedFielder3D, p: BodyPose): void => poseBody(f.bones, p);

/** 素手・無帽にする */
export function bareHead(f: AnimatedFielder3D): void {
  takeOffGlove(f.bones);
  f.bones.headBone.children.at(-1)!.visible = false;
}

/** 半袖の白シャツと黒いズボン（夏の制服） */
export const SCHOOL_SHIRT: PlayerStyleOptions = {
  capColor: 0x111827, shirtColor: 0xfdfdfd, pantsColor: 0x232733, undershirtColor: new THREE.Color(CEL_SKIN).getHex(), accentColor: 0xffffff, uniformPattern: 'NORMAL', socksColor: 0x232733, socksLine: { color: '#232733', type: 'PLAIN' },
};
/** 上着を着た大人 */
export const SUIT: PlayerStyleOptions = {
  capColor: 0x1f2937, shirtColor: 0x26324a, pantsColor: 0x26324a, undershirtColor: 0x26324a, accentColor: 0x26324a, uniformPattern: 'NORMAL', socksColor: 0x26324a, socksLine: { color: '#26324a', type: 'PLAIN' },
};

/** 白シャツの衿。首の前だけ開いた、外へ折った布 */
function createShirtCollar(): THREE.BufferGeometry {
  const profile = [[0.064, -0.02], [0.063, 0.014], [0.067, 0.019], [0.075, 0.012], [0.1, -0.016], [0.094, -0.021]].reverse().map(([r, y]) => new THREE.Vector2(r, y));
  const open = 0.3;
  return new THREE.LatheGeometry(profile, 26, open, Math.PI * 2 - open * 2);
}
/** 制服の白シャツを着せる。腕と首の下を、その選手の肌の色にそろえ（顔と腕の色の境目を無くす）、衿を付ける */
export function dressShirt(f: AnimatedFielder3D): void {
  const { headBone, spineBone, rShoulderBone, lShoulderBone, rElbowBone, lElbowBone } = f.bones;
  const neck = headBone.parent!;
  // 首の材質は、あごの影に入る色（いつも暗い）なので、腕には手と同じ材質を使う
  const skin = (rElbowBone.children[2].children[0].children[0] as THREE.Mesh).material;
  const paint = (o: THREE.Object3D) => { (o.children[0] as THREE.Mesh).material = skin; };
  for (const s of [rShoulderBone, lShoulderBone]) paint(s.children[1]);
  for (const e of [rElbowBone, lElbowBone]) {
    paint(e.children[0]);
    paint(e.children[1]);
  }
  const under = spineBone.children[spineBone.children.indexOf(neck) - 1];
  (under.children[0] as THREE.Mesh).material = (neck.children[0].children[0] as THREE.Mesh).material;
  // 首の付け根の輪は、衿の中に隠す
  under.scale.set(0.86, 1, 0.86);
  const collar = createCelMesh(createShirtCollar(), createAnimeCelMaterial({ color: '#fdfdfd' }));
  (collar.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.side = THREE.DoubleSide;
  collar.position.set(0, 0.452, 0.002);
  collar.rotation.x = 0.1;
  spineBone.add(collar);
}

// ---------------------------------------------------------------------------
// プラカード係・女子マネージャー
// ---------------------------------------------------------------------------
export interface GirlRig {
  group: THREE.Group;
  /** phase を渡すと行進、null なら立つ。arms は腕を前へ上げる角度、cross は左手を右手のほうへ寄せる角度 */
  pose: (phase: number | null, arms: number, spread?: number, elbow?: number, cross?: number) => void;
  /** 胸の前で両手を組んで祈る。sway は体の揺れ（-1〜1） */
  pray: (sway: number, bow: number) => void;
  dispose: () => void;
}

/** ひたいを隠す前髪 */
function fringeOf(c: CanvasRenderingContext2D, hair: string): void {
  c.fillStyle = hair;
  c.beginPath();
  c.moveTo(150, 190);
  for (const [px, py] of [[158, 262], [178, 240], [190, 250], [208, 236], [224, 248], [240, 234], [254, 247], [272, 233], [290, 249], [306, 236], [324, 250], [336, 240], [354, 262], [362, 190]]) c.lineTo(px, py);
  c.fill();
}

/** 目を閉じて、眉を寄せた顔 */
const prayFace = (hair: string): THREE.CanvasTexture => canvasTexture(512, 512, (c) => {
  drawAnimeHead(c, 'FOCUS', 0, { skin: CEL_SKIN, hair });
  c.fillStyle = CEL_SKIN;
  c.fillRect(178, 236, 156, 40);
  fringeOf(c, hair);
  c.lineCap = 'round';
  for (const s of [-1, 1]) {
    const x = 256 + s * 33;
    const line = (color: string, w: number, [x0, y0, cx, cy, x1, y1]: number[]) => {
      c.strokeStyle = color;
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(x + s * x0, y0);
      c.quadraticCurveTo(x + s * cx, cy, x + s * x1, y1);
      c.stroke();
    };
    c.fillStyle = 'rgba(240, 120, 110, 0.3)';
    c.beginPath();
    c.ellipse(x + s * 10, 294, 13, 7, 0, 0, Math.PI * 2);
    c.fill();
    line('#1f1518', 4.6, [-14, 268, 1, 279, 17, 269]);
    line('#1f1518', 2.4, [13, 272, 17, 275, 21, 275]);
    line('#3a2a26', 3.4, [-13, 250, -2, 249, 16, 256]);
  }
  c.strokeStyle = '#a4433c';
  c.lineWidth = 3.2;
  c.beginPath();
  c.moveTo(248, 319);
  c.quadraticCurveTo(256, 316, 264, 319);
  c.stroke();
});

/** 丸い目と、ほほえんだ口。bangs は、ひたいを隠す前髪を付けるか */
const girlFace = (hair: string, bangs = false): THREE.CanvasTexture => canvasTexture(512, 512, (c) => {
  drawAnimeHead(c, 'FOCUS', 0, { skin: CEL_SKIN, hair });
  c.fillStyle = CEL_SKIN;
  c.fillRect(178, 236, 156, 40);
  if (bangs) fringeOf(c, hair);
  c.lineCap = 'round';
  for (const s of [-1, 1]) {
    const x = 256 + s * 33;
    const oval = (color: string, dx: number, y: number, w: number, h: number) => {
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(x + dx, y, w, h, 0, 0, Math.PI * 2);
      c.fill();
    };
    oval('rgba(240, 120, 110, 0.35)', s * 12, 296, 13, 7);
    oval('#ffffff', 0, 269, 15, 15);
    oval('#4a2c20', 0, 270, 10, 14);
    oval('#1a1013', 0, 270, 5, 8);
    oval('#ffffff', -3, 263, 3.4, 4.4);
    c.strokeStyle = '#1f1518';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(x - s * 14, 262);
    c.quadraticCurveTo(x, 248, x + s * 18, 262);
    c.stroke();
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(x - s * 12, 243);
    c.quadraticCurveTo(x + s * 2, 235, x + s * 17, 242);
    c.stroke();
  }
  c.strokeStyle = '#a4433c';
  c.lineWidth = 3.4;
  c.beginPath();
  c.moveTo(243, 316);
  c.quadraticCurveTo(256, 325, 269, 316);
  c.stroke();
});

/** manager を渡すと、そのマネージャーの顔と髪にする。praying は、大写しに耐える形（前髪・えり・組んだ両手）で、目を閉じて祈る。awake を足すと、目を開けてほほえむ */
export function createGirl(o: { hat: boolean; skirt: string; top: string; hair: string; vest: boolean; praying?: boolean; awake?: boolean; short?: boolean; ribbon?: string; manager?: ManagerParts; mood?: ManagerMood }): GirlRig {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const mat = (color: string, skin = false) => {
    const m = createAnimeCelMaterial({ color, skin });
    mats.push(m);
    return m;
  };
  const tube = (p: [number, number][], m: THREE.Material, y: number, flat = 1) => {
    const g = createCelTube(p, 22, 8);
    g.scale(1, 1, flat);
    geos.push(g);
    const mesh = createCelMesh(g, m);
    mesh.position.y = y;
    return mesh;
  };
  const own = o.manager ? createManagerHead(o.manager, 0.119, o.mood ?? (o.awake ? 'SMILE' : o.praying ? 'CALM' : 'NORMAL')) : null;
  const [skin, skirt, hair, white, shoe, sock] = [mat(own?.skin ?? CEL_SKIN, true), mat(o.skirt), mat(o.hair), mat('#ffffff'), mat('#2a1d18'), mat(o.hat ? '#ffffff' : '#1d2644')];
  const solid = (g: THREE.BufferGeometry, m: THREE.Material) => { geos.push(g); return createCelMesh(g, m); };
  const ribbon = o.ribbon ?? (own ? '#2b3f68' : undefined);
  const body = new THREE.Group();
  body.position.y = 0.83;
  group.add(body);
  // プリーツのスカートと、腰の帯
  const pleats = skirtGeometry();
  geos.push(pleats.fold);
  skirt.side = THREE.DoubleSide;
  const crease = new THREE.MeshBasicMaterial({ color: new THREE.Color(o.skirt).multiplyScalar(0.3), side: THREE.DoubleSide, toneMapped: false });
  mats.push(crease);
  body.add(solid(pleats.cloth, skirt), new THREE.Mesh(pleats.fold, crease), solid(waistGeometry(), skirt));
  const blouseTex = new THREE.CanvasTexture(blouseTexture(o.top, own?.skin ?? CEL_SKIN));
  blouseTex.colorSpace = THREE.SRGBColorSpace;
  blouseTex.anisotropy = 8;
  const top = mat(o.top);
  const front = createAnimeCelMaterial({ map: blouseTex });
  mats.push(front);
  body.add(solid(blouseGeometry(), o.vest ? skirt : front));
  // 首と、えりの開いた所の肌
  body.add(tube([[0.4, 0.05], [0.425, 0.041], [0.45, 0.036], [0.54, 0.0355]], skin, 0));
  const collar = collarGeometry();
  white.side = THREE.DoubleSide;
  geos.push(collar.edge);
  const ink = new THREE.MeshBasicMaterial({ color: '#2b3550', toneMapped: false });
  mats.push(ink);
  body.add(solid(collar.cloth, white), new THREE.Mesh(collar.edge, ink));
  if (ribbon) {
    const bow = solid(bowGeometry(), mat(ribbon));
    bow.position.set(0, 0.374, 0.099);
    bow.rotation.x = -0.3;
    body.add(bow);
  }
  const hands = new THREE.Group();
  const head = new THREE.Group();
  head.position.y = own ? 0.625 : o.praying ? 0.585 : 0.605;
  // 絵の顔は、体に合う大きさにする
  if (!own) head.scale.setScalar(o.praying ? 1.24 : 1.1);
  body.add(head);
  let faceTex: THREE.Texture | null = null;
  if (own) head.add(own.group);
  else {
    const headGeo = createCelHeadGeometry(0.102, 26, 22);
    geos.push(headGeo);
    faceTex = o.praying && !o.awake ? prayFace(o.hair) : girlFace(o.hair, o.praying);
    const face = createAnimeCelMaterial({ map: faceTex, face: true });
    mats.push(face);
    head.add(createCelMesh(headGeo, face));
    // 髪：頭の後ろを包み、肩の下まで
    const back = createCelHeadGeometry(0.113, 22, 18);
    back.translate(0, 0.012, -0.02);
    geos.push(back);
    head.add(createCelMesh(back, hair));
    const fringe = new THREE.SphereGeometry(0.112, 20, 8, 0, Math.PI * 2, 0, o.praying ? 1.32 : 1.12);
    fringe.translate(0, 0.012, 0.004);
    geos.push(fringe);
    head.add(createCelMesh(fringe, hair));
    const tail = tube([[-0.3, 0.018], [-0.2, 0.05], [-0.06, 0.07], [0.04, 0.055]], hair, -0.05, 0.62);
    tail.position.z = -0.085;
    if (!o.short) head.add(tail);
    if (o.praying && !o.short) {
      // 耳の前に下ろした髪
      for (const s of [-1, 1]) {
        const lock = tube([[-0.13, 0.004], [-0.09, 0.013], [0.0, 0.021], [0.06, 0.016]], hair, 0, 0.75);
        lock.position.set(s * 0.099, -0.012, 0.028);
        lock.rotation.z = s * -0.07;
        head.add(lock);
      }
    }
  }
  if (o.praying) {
    // 組んだ両手：左右の指を互い違いに重ねる
    for (const s of [-1, 1]) {
      const palm = new THREE.SphereGeometry(0.034, 14, 10);
      palm.scale(0.62, 1.15, 0.95);
      geos.push(palm);
      const p = createCelMesh(palm, skin);
      p.position.x = s * 0.016;
      hands.add(p);
      for (let i = 0; i < 4; i++) {
        const finger = new THREE.CapsuleGeometry(0.0082, 0.036, 3, 8);
        finger.rotateZ(Math.PI / 2 + s * 0.35);
        geos.push(finger);
        const f = createCelMesh(finger, skin);
        f.position.set(s * 0.006, 0.031 - i * 0.0165 - (s > 0 ? 0.008 : 0), 0.034 - Math.abs(i - 1.2) * 0.002);
        hands.add(f);
      }
      const thumb = new THREE.CapsuleGeometry(0.009, 0.026, 3, 8);
      thumb.rotateX(0.7);
      geos.push(thumb);
      const th = createCelMesh(thumb, skin);
      th.position.set(s * 0.009, 0.043, 0.006);
      hands.add(th);
    }
    body.add(hands);
  }
  if (o.hat) {
    const brim = new THREE.CylinderGeometry(0.2, 0.215, 0.012, 28);
    const crown = createCelTube([[0, 0.121], [0.06, 0.116], [0.1, 0.09], [0.115, 0.03]], 24, 6);
    geos.push(brim, crown);
    const hat = new THREE.Group();
    hat.add(createCelMesh(brim, white), createCelMesh(crown, white));
    const band = tube([[0, 0.123], [0.03, 0.12]], mat('#1e3a8a'), 0.006);
    hat.add(band);
    hat.position.set(0, 0.052, -0.006);
    hat.rotation.x = -0.1;
    head.add(hat);
  }
  const hem = mat('#c3cddd');
  const arms: { shoulder: THREE.Group; elbow: THREE.Group; side: number }[] = [];
  const legs: { hip: THREE.Group; knee: THREE.Group }[] = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.124, 0.345, 0);
    // そで：肩からなだらかに下り、そで口が少し開く
    shoulder.add(tube([[-0.1175, 0.033], [-0.118, 0.049], [-0.06, 0.0475], [-0.01, 0.0435], [0.02, 0.034], [0.036, 0.018], [0.041, 0.001]], top, 0), tube([[-0.1065, 0.0502], [-0.1045, 0.0502]], hem, 0));
    shoulder.add(tube([[-0.25, 0.001], [-0.245, 0.014], [-0.235, 0.0228], [-0.22, 0.0262], [-0.15, 0.0285], [-0.08, 0.032]], skin, 0));
    const elbow = new THREE.Group();
    elbow.position.y = -0.22;
    elbow.add(tube([[-0.212, 0.0155], [-0.19, 0.0162], [-0.1, 0.0222], [-0.03, 0.0258], [0.005, 0.0258], [0.02, 0.018], [0.027, 0.001]], skin, 0));
    if (o.hat) elbow.add(tube([[-0.28, 0.001], [-0.273, 0.016], [-0.248, 0.029], [-0.22, 0.029], [-0.19, 0.021]], white, 0));
    else if (o.praying) elbow.add(tube([[-0.245, 0.001], [-0.24, 0.012], [-0.212, 0.018]], skin, 0));
    else {
      const hand = solid(girlHandGeometry(side), skin);
      hand.position.y = -0.208;
      elbow.add(hand);
    }
    shoulder.add(elbow);
    body.add(shoulder);
    arms.push({ shoulder, elbow, side });
    const hip = new THREE.Group();
    hip.position.set(side * 0.062, -0.06, 0);
    hip.add(solid(thighGeometry(), skin));
    const knee = new THREE.Group();
    knee.position.y = -0.38;
    knee.add(solid(calfGeometry(-0.16, 0.012), skin), solid(calfGeometry(-0.36, o.hat ? -0.2 : -0.1, 0.0022), sock), solid(loaferGeometry(-0.388), shoe));
    hip.add(knee);
    body.add(hip);
    legs.push({ hip, knee });
  }
  return {
    group,
    pose(phase, lift, spread = 0.1, bend = 0.15, cross = 0) {
      for (const { shoulder, elbow, side } of arms) {
        shoulder.rotation.set(side < 0 && cross ? -lift * 0.55 : -lift, side < 0 ? cross : 0, side * spread);
        elbow.rotation.set(-bend, 0, 0);
      }
      legs.forEach(({ hip, knee }, i) => {
        const leg = phase === null ? { hip: 0, knee: 0 } : marchLeg(phase + i * 0.5);
        hip.rotation.x = leg.hip * 0.5;
        knee.rotation.x = leg.knee * 0.66;
      });
      body.position.y = 0.83 - (phase === null ? 0 : 0.012 + 0.012 * Math.cos(phase * Math.PI * 4));
      head.rotation.x = 0;
    },
    pray(sway, bow) {
      for (const { shoulder, elbow, side } of arms) {
        shoulder.rotation.set(-0.62, side * -0.74, 0);
        elbow.rotation.set(-2.3, 0, 0);
      }
      // 左右の手首の間に、組んだ手を置く
      hands.position.set(0, 0.425, 0.262);
      hands.rotation.set(-0.35, 0, 0);
      body.rotation.set(0.04 + 0.05 * bow, 0.03 * sway, 0.012 * sway);
      head.rotation.set(0.06 + 0.13 * bow, 0, 0);
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      blouseTex.dispose();
      faceTex?.dispose();
      own?.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 持ち物
// ---------------------------------------------------------------------------
const MINCHO = '"Yu Mincho", "Hiragino Mincho ProN", "MS Mincho", serif';
export const BRUSH = MINCHO;

/** 校名の板。白い板に黒い字、黒い縁 */
/** pole は、板の下に出る持ち手の長さ */
export function createPlacard(name: string, w = 1.3, h = 0.4, pole = 0): THREE.Group {
  const g = new THREE.Group();
  if (pole) {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, pole, 8), new THREE.MeshLambertMaterial({ color: 0xe2d3a4 }));
    stick.position.set(0.137, -h / 2 - pole / 2, 0);
    g.add(stick);
  }
  const tex = canvasTexture(1024, Math.round((1024 * h) / w), (c) => {
    const { width: W, height: H } = c.canvas;
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#121318';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 ${Math.round(H * 0.66)}px ${MINCHO}`;
    c.fillText(name, W / 2, H * 0.53, W * 0.92);
  });
  const board = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, h + 0.05, 0.03), new THREE.MeshLambertMaterial({ color: 0x1f2430 }));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  face.position.z = 0.017;
  const rear = face.clone();
  rear.position.z = -0.017;
  rear.rotation.y = Math.PI;
  g.add(board, face, rear);
  return g;
}

/** 縦長の三角旗のような、深い赤の校旗。風で揺れる */
export function createFlag(text: string, color: string, w = 1.5, h = 1.05): { group: THREE.Group; wave: (t: number) => void } {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 2.7, 8), new THREE.MeshLambertMaterial({ color: 0xe2d3a4 }));
  pole.position.y = 1.35;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), new THREE.MeshLambertMaterial({ color: 0xf1c232 }));
  tip.position.y = 2.72;
  const tex = canvasTexture(768, Math.round((768 * h) / w), (c) => {
    const { width: W, height: H } = c.canvas;
    c.fillStyle = color;
    c.fillRect(0, 0, W, H);
    c.strokeStyle = '#f2c94c';
    c.lineWidth = 16;
    c.strokeRect(12, 12, W - 24, H - 24);
    c.fillStyle = '#fff6d8';
    c.font = `900 ${Math.round(H * 0.3)}px ${MINCHO}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, W / 2, H / 2, W * 0.84);
  });
  const geo = new THREE.PlaneGeometry(w, h, 18, 6);
  geo.translate(w / 2, 0, 0);
  const cloth = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
  cloth.position.y = 2.14;
  group.add(pole, tip, cloth);
  const base = (geo.getAttribute('position').array as Float32Array).slice();
  return {
    group,
    wave(t) {
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3];
        const k = x / w;
        pos.setXYZ(i, x * (1 - 0.05 * k), base[i * 3 + 1] - 0.13 * k * k + 0.03 * k * Math.sin(t * 3.1 + x * 3), 0.13 * k * Math.sin(t * 5.2 - x * 4.6));
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    },
  };
}

/** 背番号の布 */
export function createNumberCloth(n: number): THREE.Mesh {
  const tex = canvasTexture(256, 288, (c) => {
    c.fillStyle = '#fdfdfb';
    c.fillRect(0, 0, 256, 288);
    c.strokeStyle = '#c9ccd4';
    c.lineWidth = 5;
    c.setLineDash([9, 7]);
    c.strokeRect(9, 9, 238, 270);
    c.fillStyle = '#121318';
    c.font = `900 ${n > 9 ? 190 : 220}px "Arial Black", Arial, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(n), 128, 154, 226);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.28), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }));
}

// ---------------------------------------------------------------------------
// 遠くの大勢（1回の描画でまとめて描く、簡単な人）
// ---------------------------------------------------------------------------
export interface Person {
  x: number; y: number; z: number; yaw: number;
  shirt: number; pants: number; cap: number;
  /** 髪だけ（帽子のつばを出さない） */
  bare?: boolean;
  /** いすに座っている */
  sit?: boolean;
  phase?: number;
  scale?: number;
}

const PEOPLE_VERTEX = `
  attribute float aPart; attribute float aTint;
  attribute vec3 iShirt; attribute vec3 iPants; attribute vec3 iCap; attribute vec3 iMove;
  uniform float uTime; uniform float uMarch;
  varying vec3 vColor; varying vec3 vN;
  vec3 turnX(vec3 p, float y, float a) { float c = cos(a), s = sin(a); p.y -= y; return vec3(p.x, p.y * c - p.z * s + y, p.y * s + p.z * c); }
  void main() {
    vec3 p = position; vec3 n = normal;
    float w = (uTime + iMove.x) * 6.2832 / ${MARCH_CYCLE_SEC.toFixed(3)};
    float side = aPart == 1.0 || aPart == 3.0 ? 1.0 : -1.0;
    if (aPart == 1.0 || aPart == 2.0) { float a = (-0.4 + 1.05 * side * sin(w)) * uMarch; p = turnX(p, 1.36, a); n = turnX(n, 0.0, a); }
    if (aPart >= 3.0 && iMove.z > 0.5) {
      // 座る：ももを前へ倒し、すねを下ろす
      if (p.y > 0.7) { p.y = 0.86; } else { bool knee = p.y > 0.3; p.z += 0.42; p.y += 0.38; if (knee) { p.y = 0.8 + position.z; p.z = 0.46; } }
    } else if (aPart >= 3.0) { float a = -0.75 * max(0.0, -side * sin(w)) * uMarch + 0.3 * max(0.0, side * sin(w)) * uMarch; p = turnX(p, 0.86, a); n = turnX(n, 0.0, a); }
    if (aTint == 5.0 && iMove.y > 0.5) p = vec3(0.0, 1.6, 0.0);
    p.y += 0.02 * abs(cos(w)) * uMarch;
    vColor = aTint == 0.0 ? vec3(0.86, 0.5, 0.29) : aTint == 1.0 ? iShirt : aTint == 2.0 ? iPants : aTint == 4.0 ? vec3(0.02) : iCap;
    vN = normalize(normalMatrix * mat3(instanceMatrix) * n);
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  }`;
const PEOPLE_FRAGMENT = `
  uniform float uDim; varying vec3 vColor; varying vec3 vN;
  void main() {
    float d = dot(normalize(vN), normalize(vec3(-0.4, 0.74, 0.54)));
    vec3 c = vColor * mix(0.58, 1.0, smoothstep(0.02, 0.14, d)) * uDim;
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

/** 部位の番号（0 体、1・2 腕、3・4 脚）と色の番号（0 肌、1 上着、2 ズボン、3 帽子、4 靴、5 つば）を頂点に持たせて、1つにまとめる */
function personGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], part: number[] = [], tint: number[] = [];
  const add = (g0: THREE.BufferGeometry, m: [number, number, number], p: number, t: number) => {
    const g = g0.index ? g0.toNonIndexed() : g0;
    g.translate(...m);
    pos.push(...(g.getAttribute('position').array as Float32Array));
    nor.push(...(g.getAttribute('normal').array as Float32Array));
    for (let i = 0; i < g.getAttribute('position').count; i++) { part.push(p); tint.push(t); }
    g.dispose();
    g0.dispose();
  };
  const torso = new THREE.CylinderGeometry(0.19, 0.14, 0.54, 9);
  torso.scale(1, 1, 0.66);
  add(torso, [0, 1.17, 0], 0, 1);
  const hip = new THREE.CylinderGeometry(0.145, 0.16, 0.15, 9);
  hip.scale(1, 1, 0.75);
  add(hip, [0, 0.87, 0], 0, 2);
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 6), [0, 1.46, 0], 0, 0);
  add(new THREE.SphereGeometry(0.108, 10, 8), [0, 1.59, 0], 0, 0);
  add(new THREE.SphereGeometry(0.119, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5), [0, 1.61, -0.006], 0, 3);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.02, 0.03, 0.012), [s * 0.036, 1.585, 0.104], 0, 4);
  const visor = new THREE.BoxGeometry(0.15, 0.014, 0.1);
  add(visor, [0, 1.622, 0.14], 0, 5);
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.05, 0.045, 0.24, 6), [s * 0.215, 1.27, 0], s < 0 ? 1 : 2, 1);
    add(new THREE.CylinderGeometry(0.036, 0.034, 0.32, 6), [s * 0.215, 1.0, 0], s < 0 ? 1 : 2, 0);
    add(new THREE.CylinderGeometry(0.078, 0.052, 0.78, 7, 2), [s * 0.08, 0.47, 0], s < 0 ? 3 : 4, 2);
    add(new THREE.BoxGeometry(0.09, 0.07, 0.24), [s * 0.08, 0.035, 0.04], s < 0 ? 3 : 4, 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 1));
  return g;
}

export interface People {
  mesh: THREE.InstancedMesh;
  set: (time: number, march: number) => void;
}
export function createPeople(list: readonly Person[], dim = 1): People {
  const geo = personGeometry();
  const mat = new THREE.ShaderMaterial({
    vertexShader: PEOPLE_VERTEX, fragmentShader: PEOPLE_FRAGMENT, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uMarch: { value: 0 }, uDim: { value: dim } },
  });
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  mesh.frustumCulled = false;
  const [shirt, pants, cap, move] = [3, 3, 3, 3].map((n) => new Float32Array(list.length * n));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  list.forEach((p, i) => {
    const s = p.scale ?? 1;
    m.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.yaw), new THREE.Vector3(s, s, s));
    mesh.setMatrixAt(i, m);
    c.set(p.shirt).toArray(shirt, i * 3);
    c.set(p.pants).toArray(pants, i * 3);
    c.set(p.cap).toArray(cap, i * 3);
    move.set([p.phase ?? 0, p.bare ? 1 : 0, p.sit ? 1 : 0], i * 3);
  });
  geo.setAttribute('iShirt', new THREE.InstancedBufferAttribute(shirt, 3));
  geo.setAttribute('iPants', new THREE.InstancedBufferAttribute(pants, 3));
  geo.setAttribute('iCap', new THREE.InstancedBufferAttribute(cap, 3));
  geo.setAttribute('iMove', new THREE.InstancedBufferAttribute(move, 3));
  return {
    mesh,
    set(time, march) {
      mat.uniforms.uTime.value = time;
      mat.uniforms.uMarch.value = march;
    },
  };
}

/** 場面で作ったものを片づける。主線の材質は全員で使い回しているので残す */
export function disposeScene(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.geometry) return;
    mesh.geometry.dispose();
    for (const mat of [mesh.material].flat() as THREE.MeshBasicMaterial[]) {
      if (!mat || mat.side === THREE.BackSide) continue;
      mat.map?.dispose();
      mat.dispose();
    }
  });
}
