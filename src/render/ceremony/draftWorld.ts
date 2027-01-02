import * as THREE from 'three';
import { coachPartsFromSeed, type CoachParts } from '../../core/coach';
import type { ManagerParts } from '../../core/manager';
import type { Player } from '../../core/types';
import { PRO_CLUBS } from '../../data/proClubs';
import { canvasTexture, Mesher, seeded } from '../meshKit';
import { coachFace } from '../playerHead';
import type { BodyPose } from '../practiceItems';
import { createGirl, createPeople, disposeScene, pose, STAND, SUIT, type Person } from './actors';
import { blend, createCast, faceY, gripOf, reachHand, stepForward } from './cast';
import { createSingFace, speaking, type SingFace } from './singFace';
import { ease, glide, mix, type CeremonyWorld, type Cut, type Shot } from './stage';
import { dressSuit } from './suit';

/** 大画面に出す、指名の1枚 */
export interface DraftCard {
  /** 「第2巡選択希望選手」 */
  head: string;
  club: number;
  name: string;
  kana: string;
  /** 「投手」「青葉台高校」 */
  role: string;
  from: string;
  own: boolean;
}
/** ドラフト会議の中継と、自校の控室。指名の結果はもう決まっていて（game/proDraft.ts）、それをそのまま見せる */
export interface DraftShow {
  year: number;
  school: string;
  /** 制服のネクタイの色 */
  tie: string;
  /** 1回目の入札。球団の並びの順 */
  first: DraftCard[];
  /** くじ引きを見せる選手。先に競合がなければ null */
  lot: { card: DraftCard; clubs: number[]; winner: number; /** 何回目の入札か */ turn: number } | null;
  /** プロ志望届を出した3年生。指名された人が先。card が無ければ、指名されなかった */
  men: { player: Player; card: DraftCard | null; round: string }[];
  /** 志望届を出した人数（控室に映らない人も入れる） */
  entered: number;
  /** 控室で見守る仲間 */
  mates: Player[];
  coach: string;
  coachFace: CoachParts;
  manager: ManagerParts;
  /** だれも指名されなかったときの、本人の言葉 */
  missed: string | null;
  main: number;
  farm: number;
  high: number;
  seed: string;
  said: Record<string, number>;
}

const GOTHIC = '"Yu Gothic UI", "Hiragino Sans", "Noto Sans JP", sans-serif';
const MINCHO = '"Yu Mincho", "Hiragino Mincho ProN", serif';
const [W, H] = [1280, 720];
const FLOOR = 0.3;
/** くじの箱の真ん中（床の上の場所） */
const BOX = { x: 0, z: -1.3, top: FLOOR + 1.27 };

/** いすに座る。k が 1 で座り、0 で立つ。足の裏は動かない */
export const seated = (k: number): BodyPose => {
  const up = Math.sin(Math.PI * k);
  return { lean: 0.5 * up, hip: -1.5 * k - 0.5 * up, knee: 1.5 * k, open: mix(0.09, 0.15, k), head: 0.04, r: [-0.6 * k, 0.05, 0.09, mix(-0.1, -0.72, k)], l: [-0.6 * k, 0.05, 0.09, mix(-0.1, -0.72, k)] };
};
const LETTER: BodyPose = { spine: 0.05, head: 0.16, r: [-0.44, -0.36, 0.05, -1.25], l: [-0.44, -0.36, 0.05, -1.25] };
const WIN: BodyPose = { spine: -0.06, head: -0.12, r: [-2.72, 0, 0.16, -0.32], l: [-0.44, -0.36, 0.05, -1.25] };
const BOW: BodyPose = { lean: 0.5, hip: -0.5, spine: 0.3, head: 0.14, r: [-0.36, 0, 0.09, -0.1], l: [-0.36, 0, 0.09, -0.1] };

/** 会場の大画面（控室のテレビにも、同じ絵を映す） */
function createScreen(show: DraftShow): { tex: THREE.CanvasTexture; title: () => void; board: (shown: number, mark: readonly string[]) => void; card: (c: DraftCard, name: boolean, foot?: string) => void } {
  const tex = canvasTexture(W, H, () => undefined, true);
  tex.anisotropy = 8;
  const c = (tex.image as HTMLCanvasElement).getContext('2d')!;
  let drawn = '';
  const once = (key: string, draw: () => void) => {
    if (key === drawn) return;
    drawn = key;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    draw();
    tex.needsUpdate = true;
  };
  const paper = () => {
    c.fillStyle = '#f6f8fc';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#102a5c';
    c.fillRect(0, 0, W, 92);
    c.fillStyle = '#ffffff';
    c.font = `800 42px ${GOTHIC}`;
    c.fillText(`${show.year}年 プロ野球ドラフト会議`, W / 2, 49, W - 80);
  };
  const put = (text: string, x: number, y: number, font: string, color: string, max: number) => { c.font = font; c.fillStyle = color; c.fillText(text, x, y, max); };
  return {
    tex,
    title: () => once('title', () => {
      const g = c.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#16387c');
      g.addColorStop(1, '#071230');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      c.strokeStyle = '#d9b95b';
      c.lineWidth = 6;
      c.strokeRect(40, 40, W - 80, H - 80);
      put(`${show.year}年`, W / 2, 220, `800 76px ${GOTHIC}`, '#f3dc94', 900);
      put('プロ野球ドラフト会議', W / 2, 370, `900 108px ${MINCHO}`, '#ffffff', W - 180);
      put('新人選手選択会議', W / 2, 510, `700 52px ${GOTHIC}`, '#cdd9f7', 900);
    }),
    board: (shown, mark) => once(`board/${shown}/${mark.join()}`, () => {
      paper();
      show.first.forEach((x, i) => {
        const [px, py] = [i < 6 ? 24 : W / 2 + 8, 108 + (i % 6) * 100];
        const w = W / 2 - 32;
        const club = PRO_CLUBS[x.club];
        const on = i < shown;
        c.fillStyle = on && mark.includes(x.name) ? '#fff0a3' : '#ffffff';
        c.fillRect(px, py, w, 92);
        c.fillStyle = club.color;
        c.fillRect(px, py, 236, 92);
        c.strokeStyle = on && x.own ? '#d4202f' : '#b9c3d6';
        c.lineWidth = on && x.own ? 6 : 2;
        c.strokeRect(px, py, w, 92);
        put(club.name, px + 118, py + 48, `800 29px ${GOTHIC}`, club.ink, 222);
        if (!on) return;
        put(x.name, px + 236 + (w - 236) / 2, py + 34, `900 43px ${MINCHO}`, '#10131c', w - 256);
        put(`${x.role}　${x.from}`, px + 236 + (w - 236) / 2, py + 73, `700 22px ${GOTHIC}`, '#3c475e', w - 256);
      });
    }),
    card: (x, name, foot = '') => once(`card/${x.head}/${x.club}/${x.name}/${name}/${foot}`, () => {
      const club = PRO_CLUBS[x.club];
      paper();
      put(x.head, W / 2, 148, `800 46px ${GOTHIC}`, '#102a5c', W - 120);
      c.fillStyle = club.color;
      c.fillRect(90, 192, W - 180, 116);
      put(club.name, W / 2, 253, `900 76px ${GOTHIC}`, club.ink, W - 260);
      if (!name) return;
      if (x.kana) put(x.kana, W / 2, 352, `700 36px ${GOTHIC}`, '#4c5871', W - 300);
      put(x.name, W / 2, 448, `900 138px ${MINCHO}`, '#10131c', W - 200);
      put(`${x.role}　${x.from}`, W / 2, 572, `800 54px ${GOTHIC}`, '#1d2942', W - 200);
      if (foot) put(foot, W / 2, 660, `900 50px ${GOTHIC}`, '#c8202f', W - 200);
    }),
  };
}

/** 壇と大画面のある、明かりを落とした宴会場。丸テーブルに12球団が着く */
function buildHall(hall: THREE.Group, screen: THREE.Texture, rnd: () => number): void {
  const m = new Mesher();
  m.box([0, -0.05, 6], 30, 0.05, 26, 0, 0x5e3646);
  m.box([0, 0, -2.3], 15, FLOOR, 5.8, 0, 0x6e1523);
  m.box([0, FLOOR - 0.03, 0.62], 15.1, 0.05, 0.06, 0, 0xc9a24a);
  for (let i = 0; i < 20; i++) m.box([-14.25 + i * 1.5, 0, -5.5], 1.42, 7.4, 0.2, 0, i % 2 ? 0x1d2438 : 0x222a42);
  for (const s of [-1, 1]) for (let z = -5; z < 19; z += 2) m.box([s * 15, 0, z + 1], 0.2, 7.4, 1.9, 0, 0x2a2536);
  m.box([0, 0, 19], 30, 7.4, 0.2, 0, 0x241f2e);
  m.quad([-15, 7.4, -6], [15, 7.4, -6], [15, 7.4, 19], [-15, 7.4, 19], 0x171521);
  m.box([0, 1.42, -4.78], 8.9, 5.1, 0.1, 0, 0x0a0c12);
  // くじの台
  m.box([BOX.x, FLOOR, BOX.z], 0.78, 0.86, 0.6, 0, 0xf4f6fb, 0.7);
  m.box([BOX.x, FLOOR + 0.86, BOX.z], 0.84, 0.03, 0.66, 0, 0xffffff);
  // 司会の台
  m.box([-5.3, FLOOR, -1.6], 0.8, 1.05, 0.5, 0, 0x5b3d2b, 0.88);
  for (let i = 0; i < 90; i++) m.box([-4 + rnd() * 8, FLOOR, 0.2 + rnd() * 0.25], 0.1, 0.12 + rnd() * 0.18, 0.1, rnd() * 3, [0x2f7d3a, 0x3f9b4a, 0xffffff, 0xf3c6d4][i % 4]);
  const people: Person[] = [];
  const plates = new THREE.Group();
  PRO_CLUBS.forEach((club, i) => {
    // 真ん中は、正面のカメラのために空ける
    const col = i % 4;
    const [x, z] = [[-8.6, -4, 4, 8.6][col], 4 + Math.floor(i / 4) * 3.7 + (col % 3 ? 0 : 0.7)];
    m.box([x, 0, z], 2.3, 0.72, 2.3, 0.4, 0xe9ecf4, 2.1);
    m.box([x, 0.72, z], 2.2, 0.03, 2.2, 0.4, 0xffffff);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3;
      people.push({ x: x + Math.sin(a) * 1.62, y: -0.42, z: z + Math.cos(a) * 1.62, yaw: a + Math.PI, shirt: [0x26324a, 0x1f2937, 0x333b4d, 0x2b2f38][(i + k) % 4], pants: 0x20242d, cap: rnd() < 0.3 ? 0x8a8f9c : 0x1a1512, bare: true, sit: true });
      m.box([x + Math.sin(a) * 1.78, 0, z + Math.cos(a) * 1.78], 0.44, 0.95, 0.08, a, 0x4a3a33);
      m.box([x + Math.sin(a) * 0.72, 0.75, z + Math.cos(a) * 0.72], 0.24, 0.015, 0.32, a, 0xdfe5f0);
    }
    const tex = canvasTexture(384, 96, (c) => {
      c.fillStyle = club.color;
      c.fillRect(0, 0, 384, 96);
      c.fillStyle = club.ink;
      c.font = `900 46px ${GOTHIC}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(club.name, 192, 50, 360);
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), new THREE.MeshBasicMaterial({ map: tex }));
    plate.position.set(x, 0.95, z - 0.02);
    plate.rotation.y = Math.PI;
    const rear = plate.clone();
    rear.rotation.y = 0;
    rear.position.z += 0.04;
    plates.add(plate, rear);
  });
  const lit = new Mesher();
  for (let i = 0; i < 15; i++) lit.box([-12 + (i % 5) * 6, 7.3, 1 + Math.floor(i / 5) * 6], 0.5, 0.06, 0.5, 0, 0xffe9bf);
  hall.add(m.build(), lit.build(undefined, true), createPeople(people, 0.95).mesh, plates);
  const wide = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 8.6 * (H / W)), new THREE.MeshBasicMaterial({ map: screen, toneMapped: false }));
  wide.position.set(0, 3.98, -4.7);
  hall.add(wide);
  // 青白く光る、くじの箱。上に手を入れる穴
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.38), new THREE.MeshBasicMaterial({ color: 0xa9dcff, toneMapped: false }));
  box.position.set(BOX.x, BOX.top - 0.19, BOX.z);
  const rim = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), new THREE.LineBasicMaterial({ color: 0xffffff }));
  rim.position.copy(box.position);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), new THREE.MeshBasicMaterial({ color: 0x14273f }));
  hole.rotation.x = -Math.PI / 2;
  hole.position.set(BOX.x, BOX.top + 0.004, BOX.z);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.4), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: canvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 6, 64, 64, 64);
    g.addColorStop(0, 'rgba(120,190,255,.5)');
    g.addColorStop(1, 'rgba(60,120,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  }) }));
  glow.position.set(BOX.x, BOX.top - 0.15, BOX.z - 0.24);
  hall.add(box, rim, hole, glow);
}

/** 学校の控室。いす・校名の幕・テレビ */
function buildRoom(room: THREE.Group, show: DraftShow, screen: THREE.Texture): void {
  const m = new Mesher();
  m.box([0, -0.05, 0.6], 12, 0.05, 9, 0, 0xb58a5c);
  for (let i = 0; i < 12; i++) m.box([-5.5 + i, -0.001, 0.6], 0.02, 0.004, 9, 0, 0x94703f);
  m.box([0, 0, -3.5], 12, 3.2, 0.2, 0, 0xefe9da);
  m.box([0, 0, -3.38], 12, 0.14, 0.05, 0, 0x8a6a44);
  m.box([0, 0, 5.1], 12, 3.2, 0.2, 0, 0xe9e2d2);
  for (const s of [-1, 1]) m.box([s * 6, 0, 0.6], 0.2, 3.2, 9, 0, 0xe8e0ce);
  // 左右の窓と、後ろの棚
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    m.box([s * 5.88, 1, -2 + i * 2.1], 0.04, 1.6, 1.7, 0, 0xffffff);
    m.box([s * 5.85, 1.06, -2 + i * 2.1], 0.04, 1.48, 1.56, 0, 0xa9c7e8);
    m.box([s * 5.83, 1, -2 + i * 2.1], 0.04, 1.6, 0.05, 0, 0xffffff);
  }
  m.box([-4.6, 0, -3.1], 2, 0.95, 0.5, 0, 0x8a6a44);
  for (let i = 0; i < 4; i++) {
    m.box([-5.3 + i * 0.46, 0.95, -3.1], 0.13, 0.12, 0.13, 0, 0x33281f);
    m.box([-5.3 + i * 0.46, 1.07, -3.1], 0.06, 0.16 + (i % 2) * 0.08, 0.06, 0, 0xe2b93b, 0.16);
  }
  const n = show.men.length;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.95;
    m.box([x, 0.4, -0.42], 0.44, 0.04, 0.42, 0, 0x3f6fae);
    m.box([x, 0.6, -0.65], 0.42, 0.34, 0.04, 0, 0x3f6fae);
    for (const a of [-1, 1]) for (const b of [-1, 1]) m.beam([x + a * 0.19, 0, -0.42 + b * 0.18], [x + a * 0.19, 0.4, -0.42 + b * 0.18], 0.025, 0x9aa3ae);
  }
  // テレビ
  m.box([0, 0, 3.5], 1.5, 0.7, 0.45, 0, 0x6b4d33);
  m.box([0, 0.78, 3.53], 2.1, 1.22, 0.07, 0, 0x14161c);
  room.add(m.build());
  const tv = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.0 * (H / W)), new THREE.MeshBasicMaterial({ map: screen, toneMapped: false }));
  tv.position.set(0, 1.39, 3.48);
  tv.rotation.y = Math.PI;
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.72), new THREE.MeshLambertMaterial({ map: canvasTexture(1380, 216, (c) => {
    c.fillStyle = show.tie;
    c.fillRect(0, 0, 1380, 216);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 8;
    c.strokeRect(12, 12, 1356, 192);
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 124px ${MINCHO}`;
    c.fillText(`${show.school} 野球部`, 690, 114, 1290);
  }) }));
  flag.position.set(0, 2.66, -3.37);
  room.add(tv, flag);
}

/** くじの封筒と、中の紙 */
function createLetter(won: boolean): { group: THREE.Group; open: (k: number) => void } {
  const group = new THREE.Group();
  const cover = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13, 0.008), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.25), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: canvasTexture(228, 300, (c) => {
    c.fillStyle = '#fffdf4';
    c.fillRect(0, 0, 228, 300);
    c.strokeStyle = won ? '#c8202f' : '#aab1bf';
    c.lineWidth = 10;
    c.strokeRect(8, 8, 212, 284);
    if (!won) return;
    c.fillStyle = '#c8202f';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 52px ${MINCHO}`;
    [...'交渉権確定'].forEach((ch, i) => c.fillText(ch, 114, 46 + i * 53));
  }) }));
  group.add(cover, sheet);
  return { group, open(k) { sheet.visible = k > 0.02; sheet.position.set(0, 0.02 + 0.13 * k, 0.006); sheet.scale.y = Math.max(0.05, k); } };
}

export function buildDraftWorld(show: DraftShow): CeremonyWorld {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0d16);
  const lamp = new THREE.DirectionalLight(0xfff4e2, 1.7);
  lamp.position.set(-4, 8, 9);
  const [sky, amb] = [new THREE.HemisphereLight(0xdfe6ff, 0x6b5a5a, 0.9), new THREE.AmbientLight(0xffffff, 0.5)];
  scene.add(lamp, sky, amb);
  const rnd = seeded(`${show.seed}/draft`);
  const screen = createScreen(show);
  const [hall, room] = [new THREE.Group(), new THREE.Group()];
  scene.add(hall, room);
  buildHall(hall, screen.tex, rnd);
  const undress: (() => void)[] = [];
  const faces: SingFace[] = [];

  // --- 会場の人：司会と、くじを引く代表 ---
  const suits = createCast(SUIT, hall);
  const mc = suits.add(undefined, 0, true);
  undress.push(dressSuit(mc));
  mc.group.position.set(-5.3, FLOOR, -2);
  mc.group.rotation.y = 0.35;
  pose(mc, { spine: 0.08, head: 0.1, r: [-0.5, -0.1, 0.16, -0.7], l: [-0.5, -0.1, 0.16, -0.7] });
  const clubs = show.lot?.clubs ?? [];
  const n = clubs.length;
  const R = 1.16 + Math.max(0, n - 4) * 0.12;
  const reps = clubs.map((club, i) => {
    const face = coachFace(coachPartsFromSeed(`${show.seed}/rep/${club}`));
    const rig = suits.add(face, 0, true);
    undress.push(dressSuit(rig, '#26324a', PRO_CLUBS[club].color));
    // 箱の後ろに、弓なりに並ぶ
    const a = n > 1 ? (i / (n - 1) - 0.5) * Math.min(2.7, 0.86 * (n - 1)) : 0;
    const won = club === show.lot!.winner;
    const letter = createLetter(won);
    hall.add(letter.group);
    const voice = won ? createSingFace(rig, face, false) : null;
    if (voice) faces.push(voice);
    return { rig, a, x: BOX.x + Math.sin(a) * R, z: BOX.z - Math.cos(a) * R, letter, won, voice };
  });
  /** k は箱へ進んだ割合、reach は手を箱へ入れた割合 */
  const atBox = (i: number, k: number, reach: number) => {
    const r = reps[i];
    const dist = R - 0.56;
    pose(r.rig, blend({ ...STAND, head: 0.1 }, { spine: 0.12, lean: 0.1, hip: -0.1, head: 0.3, r: STAND.r, l: STAND.l }, reach));
    const go = stepForward(r.rig, k, dist);
    r.rig.group.position.set(r.x - Math.sin(r.a) * go, FLOOR, r.z + Math.cos(r.a) * go);
    r.rig.group.rotation.y = -r.a;
    if (reach > 0.01) {
      r.rig.group.updateWorldMatrix(true, true);
      const rest = gripOf(r.rig);
      const side = new THREE.Vector3(Math.cos(r.a), 0, Math.sin(r.a)).multiplyScalar(0.02);
      reachHand(r.rig, rest.lerp(new THREE.Vector3(BOX.x, BOX.top + 0.07, BOX.z).add(side), reach));
    }
  };
  /** 封筒を両手で持つ */
  const holding = (i: number, p: BodyPose, open: number, yaw = -reps[i].a) => {
    const r = reps[i];
    r.rig.group.position.set(r.x, FLOOR, r.z);
    r.rig.group.rotation.y = yaw;
    pose(r.rig, p);
    const at = gripOf(r.rig);
    if (p.r !== p.l) {
      // 片手を上げたときは、紙を左手に残す
      pose(r.rig, { ...p, r: p.l });
      at.copy(gripOf(r.rig));
      pose(r.rig, p);
    }
    r.letter.group.visible = true;
    r.letter.group.position.set(at.x + Math.sin(yaw) * 0.05, at.y + 0.05, at.z + Math.cos(yaw) * 0.05);
    r.letter.group.rotation.set(0, yaw, 0);
    r.letter.open(open);
  };

  // --- 控室の人 ---
  const has = show.men.length > 0;
  if (has) buildRoom(room, show, screen.tex);
  const wear = createCast(SUIT, room);
  const person = (player: Player) => { const rig = wear.add(player, 0, true); undress.push(dressSuit(rig, '#26324a', show.tie)); return rig; };
  const count = show.men.length;
  const men = show.men.map((m, i) => {
    const rig = person(m.player);
    const voice = createSingFace(rig, m.player, false);
    faces.push(voice);
    return { ...m, rig, voice, x: (i - (count - 1) / 2) * 0.95, up: false };
  });
  const mates = (has ? show.mates : []).map((p, i) => {
    const rig = person(p);
    const row = i < 5 ? 0 : 1;
    const [size, k] = row ? [Math.min(6, show.mates.length - 5), i - 5] : [Math.min(5, show.mates.length), i];
    rig.group.position.set((k - (size - 1) / 2) * 0.78 + (row ? 0.05 : 0), row * 0.16, -1.25 - row * 0.85);
    const voice = i < 4 ? createSingFace(rig, p, false) : null;
    if (voice) faces.push(voice);
    return { rig, voice, k: rnd() * 6 };
  });
  const coach = has ? wear.add(coachFace(show.coachFace), 0, true) : null;
  const coachAt = { x: Math.max(1.35, count * 0.5 + 0.75), z: -0.35 };
  if (coach) undress.push(dressSuit(coach, '#3a3f4b', '#2f6f8f'));
  const girl = has ? createGirl({ hat: false, skirt: '#23305a', top: '#ffffff', hair: '#2a2024', vest: false, praying: true, manager: show.manager }) : null;
  if (girl) { girl.group.position.set(-coachAt.x - 0.1, 0, -0.5); girl.group.rotation.y = 0.14; room.add(girl.group); }

  /** 控室の、待っている姿。who は立って喜ぶ人、joy は喜びの大きさ */
  const waiting = (t: number, joy = 0, who = -1, sad = 0) => {
    if (coach) { coach.group.position.set(coachAt.x, 0, coachAt.z); coach.group.rotation.y = -0.12; }
    men.forEach((m, i) => {
      m.rig.group.position.set(m.x, 0, 0);
      m.rig.group.rotation.y = 0;
      const k = m.up && i !== who ? 1 : i === who ? ease(joy * 1.6) : 0;
      const base = seated(1 - k);
      const breath = 0.014 * Math.sin(t * 1.9 + i);
      let p: BodyPose = { ...base, spine: 0.05 + breath + 0.16 * sad, head: 0.05 + 0.3 * sad };
      if (i === who) p = blend(p, { ...STAND, spine: -0.04, head: -0.12, ...{ r: [-1.25 - 1.3 * joy, -0.1, 0.16, -1.5 + 1.1 * joy], l: [-0.7, -0.3, 0.1, -1.7] } }, ease((joy - 0.3) * 2));
      pose(m.rig, p);
      m.voice.mouth(i === who && joy > 0.3 && speaking(t, 3.4));
    });
    mates.forEach(({ rig, voice, k }, i) => {
      const hop = joy > 0.05 && i % 2 === 0 ? 0.09 * Math.abs(Math.sin(t * 6 + k)) * joy : 0;
      const up: BodyPose = i % 3 === 2 ? { spine: -0.03, head: -0.08, r: [-1.1, -0.35, 0.05, -1.5 + 0.35 * Math.sin(t * 15 + k)], l: [-1.1, -0.35, 0.05, -1.5 - 0.35 * Math.sin(t * 15 + k)] } : { spine: -0.04, head: -0.12, r: [-2.6 + 0.25 * Math.sin(t * 8 + k), 0, 0.14, -0.35], l: i % 3 ? [0.02, 0, 0.1, -0.3] : [-2.5 + 0.25 * Math.sin(t * 8 + k), 0, 0.14, -0.4] };
      pose(rig, blend({ ...STAND, spine: 0.02 + 0.012 * Math.sin(t * 1.7 + k) + 0.08 * sad, head: 0.08 + 0.26 * sad }, up, joy));
      rig.group.position.y = (i < 5 ? 0 : 0.16) + hop;
      voice?.mouth(joy > 0.3 && speaking(t + k, 9));
    });
    if (coach) pose(coach, blend({ ...STAND, spine: 0.03, head: 0.04 + 0.2 * sad, r: [-0.5, -0.62, 0.02, -1.5], l: [-0.42, -0.62, 0.02, -1.35] }, { ...STAND, spine: 0.02, head: 0.02, r: [-0.95, -0.35, 0.05, -1.35 + 0.3 * Math.sin(t * 13)], l: [-0.95, -0.35, 0.05, -1.35 - 0.3 * Math.sin(t * 13)] }, joy));
    girl?.pray(Math.sin(t * 1.2), 0.7 * (1 - joy) + 0.3 * sad);
  };
  const go = (place: 'HALL' | 'ROOM', lot = false) => {
    hall.visible = place === 'HALL';
    room.visible = place === 'ROOM';
    lamp.intensity = place === 'HALL' ? 1.7 : 2.3;
    sky.intensity = place === 'HALL' ? 1.25 : 1.3;
    amb.intensity = place === 'HALL' ? 0.5 : 0.75;
    for (const r of reps) { r.rig.group.visible = lot; r.letter.group.visible = false; }
  };

  const club = (i: number) => `<b>${PRO_CLUBS[i].name}</b>`;
  const names = (list: readonly number[]) => list.map((i) => PRO_CLUBS[i].name).join('、');
  const full = (p: Player) => `${p.name.family} ${p.name.given}`;
  const lot = show.lot;
  const SCREEN_IN: [Shot, Shot] = [{ pos: [1.6, 2.5, 7.2], look: [0, 3.2, -4.7], fov: 46 }, { pos: [0.6, 2.8, 5.2], look: [0, 3.55, -4.7], fov: 42 }];
  const SCREEN_FULL: [Shot, Shot] = [{ pos: [0, 3.9, 4.2], look: [0, 3.55, -4.7], fov: 37 }, { pos: [0, 3.9, 3.7], look: [0, 3.55, -4.7], fov: 37 }];
  const OVER: [Shot, Shot] = [{ pos: [0.5, 1.62, -1.15], look: [-0.5, 1.1, 3.4], fov: 52 }, { pos: [0.45, 1.58, -1.05], look: [-0.45, 1.14, 3.4], fov: 48 }];
  const cuts: Cut[] = [
    { sec: 5.6, title: `${show.year}年 プロ野球ドラフト会議`, sub: '12球団が、未来のスターを選ぶ日', sound: 'APPLAUSE', enter: () => { go('HALL'); screen.title(); }, cam: glide({ pos: [0, 5.6, 16.5], look: [0, 2.4, -3], fov: 46 }, { pos: [0, 4.2, 11.5], look: [0, 2.7, -4], fov: 46 }) },
    { sec: 4.4, text: '各球団のテーブルに、監督とスカウトが着きました。', enter: () => { go('HALL'); screen.title(); }, cam: glide({ pos: [-2.2, 2.7, -1.2], look: [-4.6, 0.7, 6], fov: 46 }, { pos: [2.2, 2.7, -1.2], look: [4.6, 0.7, 6], fov: 46 }) },
  ];
  if (has) {
    const lead = men[0];
    const more = show.entered - 1;
    cuts.push({
      sec: 5.6, text: `${show.school}の控室。<b>${lead.player.name.family}</b>${more > 0 ? `たち${show.entered}人` : ''}が、プロ志望届を出しました。`, enter: () => { go('ROOM'); screen.title(); }, tick: (t) => waiting(t),
      cam: glide({ pos: [2.5, 1.85, 4.3], look: [0, 1.12, -1], fov: 40 }, { pos: [1.6, 1.7, 3.5], look: [0, 1.1, -1], fov: 39 }),
    });
  }
  cuts.push({
    sec: 9, who: '司会', text: '「第1巡選択希望選手。いっせいに、発表します」', sound: 'CARD', enter: () => { go('HALL'); screen.board(0, []); },
    tick: (t) => screen.board(Math.max(0, Math.min(12, Math.floor((t - 0.9) / 0.5))), []), cam: glide(SCREEN_IN[0], SCREEN_FULL[1]),
  });
  if (lot) {
    const who = `<b>${lot.card.name}</b>（${lot.card.from}）`;
    if (lot.turn === 1) cuts.push({ sec: 4.6, text: `${who}に、<b>${n}球団が競合！</b>`, sound: 'CHEER', enter: () => { go('HALL'); screen.board(12, [lot.card.name]); }, cam: glide(...SCREEN_FULL) });
    else cuts.push({ sec: 5, text: `くじに外れた球団の、${lot.turn}回目の入札。${who}に<b>${n}球団</b>が重なりました！`, sound: 'CHEER', enter: () => { go('HALL'); screen.card({ ...lot.card, head: `第1巡選択希望選手（${lot.turn}回目の入札）`, club: lot.clubs[0] }, true, `${n}球団が競合`); }, cam: glide(...SCREEN_FULL) });
    if (lot.card.own) cuts.push({ sec: 4, text: `${show.school}の控室が、どよめく――。`, enter: () => go('ROOM'), tick: (t) => waiting(t, 0.35 * ease((t - 0.2) / 0.5) * (1 - ease((t - 2) / 1))), cam: glide({ pos: [1.3, 1.5, 3.1], look: [0, 1.15, -0.9], fov: 38 }, { pos: [0.9, 1.45, 2.7], look: [0, 1.15, -0.8], fov: 36 }) });
    const STEP = Math.min(1.35, 7.5 / n);
    cuts.push({
      sec: 1 + n * STEP + 0.4, text: n > 5 ? `${n}球団の代表が、順に抽選箱へ手を入れる――。` : `抽選箱に、手を入れる。${names(lot.clubs)}――。`, enter: () => { go('HALL', true); screen.card(lot.card, true, `${n}球団が競合`); },
      tick: (t) => reps.forEach((_, i) => {
        const at = (t - 0.7 - i * STEP) / STEP;
        if (at > 1) return holding(i, LETTER, 0);
        atBox(i, Math.min(1, Math.max(0, at / 0.36)) - Math.max(0, (at - 0.66) / 0.34), ease((at - 0.26) / 0.14) * (1 - ease((at - 0.6) / 0.14)));
      }),
      cam: glide({ pos: [2.1, 2.35, 2.5], look: [0, 1.42, BOX.z - 0.4], fov: 36 }, { pos: [0.9, 2.25, 2.2], look: [0, 1.45, BOX.z - 0.5], fov: 36 }),
    }, {
      sec: 3.4, text: '封筒を、いっせいに開く。', sound: 'CARD', enter: () => go('HALL', true),
      tick: (t) => reps.forEach((_, i) => holding(i, { ...LETTER, head: 0.28 }, ease((t - 1.5) / 0.9), mix(-reps[i].a, 0, ease(t / 0.6)))),
      cam: glide({ pos: [-1.4, 1.95, 1.7], look: [0, 1.6, BOX.z - 1], fov: 40 }, { pos: [-0.8, 1.9, 1.4], look: [0, 1.62, BOX.z - 1], fov: 38 }),
    }, {
      sec: 5.4, text: `${club(lot.winner)}が、交渉権を獲得！`, sound: ['CHEER', 'APPLAUSE'], enter: () => go('HALL', true),
      tick: (t) => reps.forEach((r, i) => {
        const k = ease((t - 0.25) / 0.35);
        holding(i, r.won ? blend({ ...LETTER, head: 0.28 }, { ...WIN, r: [-2.72 + 0.16 * Math.sin(t * 9), 0, 0.16, -0.32] }, k) : blend({ ...LETTER, head: 0.28 }, { ...LETTER, spine: 0.14, head: 0.42 }, k), 1, 0);
        r.voice?.mouth(k > 0.5 && speaking(t, 3.5));
      }),
      cam: (u) => {
        const w = reps.find((r) => r.won)!;
        return glide({ pos: [w.x * 0.6, 2.0, 1.9], look: [w.x * 0.8, 1.72, w.z], fov: 38 }, { pos: [w.x * 0.85 + 0.25, 1.9, 0.85], look: [w.x, 1.78, w.z], fov: 36 })(u);
      },
    });
    if (!lot.card.own) cuts.push({ sec: 3.6, text: `${lot.card.name}（${lot.card.from}）は、${club(lot.winner)}へ。`, sound: 'APPLAUSE', enter: () => { go('HALL'); screen.card({ ...lot.card, club: lot.winner }, true, '交渉権獲得'); }, cam: glide(...SCREEN_FULL) });
  }

  const called = men.filter((m) => m.card).slice(0, 3);
  const wait = (text: string): Cut => ({ sec: 4.6, text, enter: () => { go('ROOM'); screen.board(12, []); }, tick: (t) => waiting(t), cam: glide(...OVER) });
  if (called.length && !(lot?.card.own) && called[0].round !== '1位') cuts.push(wait(called[0].round.startsWith('育成') ? '支配下の指名が終わっても、まだ名前は呼ばれません。残るは、育成選手の指名――。' : '次々と、名前が呼ばれていく。控室は、静まり返ったまま――。'));
  called.forEach((m, i) => {
    const card = m.card!;
    const k = men.indexOf(m);
    if (!(i === 0 && lot?.card.own)) cuts.push({
      sec: 5, who: '司会', text: `「${card.head}、${club(card.club)}――」`, sound: 'CARD', enter: () => { go('HALL'); screen.card(card, false); }, tick: (t) => screen.card(card, t > 2.9), cam: glide(...SCREEN_FULL),
    });
    cuts.push({
      sec: 5.6, plate: { main: full(m.player), sub: `${PRO_CLUBS[card.club].name}　ドラフト${m.round}指名` }, sound: ['ROAR', 'APPLAUSE'],
      enter: () => { go('ROOM'); screen.card({ ...card }, true); }, tick: (t) => { waiting(t, ease((t - 0.35) / 0.7), k); if (t > 4) m.up = true; },
      cam: glide({ pos: [m.x * 0.6 + 0.7, 1.5, 3.0], look: [m.x * 0.7, 1.28, -0.4], fov: 41 }, { pos: [m.x * 0.8 + 0.35, 1.55, 2.5], look: [m.x * 0.85, 1.38, -0.3], fov: 39 }),
    });
    if (i || !coach) return;
    const spot = { x: coachAt.x - 0.35, z: 0.62 };
    cuts.push({
      sec: 5.2, text: `${show.coach}と、固い握手。「<b>ありがとうございました！</b>」`, sound: 'APPLAUSE', enter: () => { go('ROOM'); m.up = true; },
      tick: (t) => {
        waiting(t, 0.55, -1);
        m.voice.mouth(t > 1.5 && speaking(t, 3.2));
        const grip = ease((t - 0.1) / 0.5);
        const bow = ease((t - 1.3) / 0.5) * (1 - ease((t - 3) / 0.6));
        const at = new THREE.Vector3(spot.x, 1.08 + 0.03 * Math.sin(t * 8) * (t < 3.4 ? 1 : 0), spot.z);
        m.rig.group.position.set(spot.x - 0.42, 0, spot.z);
        m.rig.group.rotation.y = Math.PI / 2;
        coach.group.position.set(spot.x + 0.42, 0, spot.z);
        coach.group.rotation.y = -Math.PI / 2;
        pose(m.rig, blend({ ...STAND, lean: 0.14, hip: -0.14, spine: 0.16, head: 0.03 }, { ...BOW, lean: 0.24, hip: -0.24 }, bow));
        pose(coach, { ...STAND, lean: 0.15, hip: -0.15, spine: 0.18, head: 0.02, l: blend(STAND, { l: [-1.15, 0.1, 0.1, -0.3] }, ease((t - 2.4) / 0.5)).l });
        for (const [rig, s] of [[m.rig, -1], [coach, 1]] as const) {
          rig.group.updateWorldMatrix(true, true);
          reachHand(rig, new THREE.Vector3(at.x + s * 0.03, mix(0.8, at.y, grip), at.z));
        }
      },
      cam: glide({ pos: [spot.x + 0.7, 1.55, 3.1], look: [spot.x, 1.3, spot.z], fov: 36 }, { pos: [spot.x + 0.2, 1.5, 2.9], look: [spot.x, 1.32, spot.z], fov: 33 }),
    });
  });
  if (has && !called.length) {
    const m = men[0];
    cuts.push(wait('2巡目、3巡目……。呼ばれるのは、ほかの学校の名前ばかり。'), {
      sec: 5, text: '最後まで、名前が呼ばれることはありませんでした。', enter: () => go('ROOM'), tick: (t) => waiting(t, 0, -1, ease((t - 0.6) / 1.4)),
      cam: glide({ pos: [1.7, 1.6, 3.4], look: [0, 1.1, -0.9], fov: 38 }, { pos: [2.1, 1.7, 3.9], look: [0, 1.1, -0.9], fov: 40 }),
    });
    if (show.missed) {
      pose(m.rig, seated(1));
      const y = faceY(m.rig);
      cuts.push({
        sec: Math.min(8, 3 + show.missed.length * 0.08), who: full(m.player), text: `「${show.missed}」`, enter: () => go('ROOM'),
        tick: (t) => { waiting(t, 0, -1, 1 - 0.75 * ease((t - 0.3) / 1)); m.voice.mouth(t > 0.5 && speaking(t, show.missed!.length * 0.08)); },
        cam: glide({ pos: [m.x + 0.5, y + 0.06, 1.9], look: [m.x, y - 0.13, -0.4], fov: 27 }, { pos: [m.x + 0.4, y + 0.05, 1.75], look: [m.x, y - 0.12, -0.4], fov: 26 }),
      });
    }
  }
  cuts.push({
    sec: 5.4, title: 'ドラフト会議、閉幕', sub: `支配下 ${show.main}人（うち高校生 ${show.high}人）・育成 ${show.farm}人`, sound: 'APPLAUSE', enter: () => { go('HALL'); screen.title(); },
    cam: glide({ pos: [-4.5, 3.4, 9], look: [0, 2.6, -4], fov: 46 }, { pos: [-2, 5.2, 15], look: [0, 2.4, -4], fov: 46 }),
  });
  return {
    scene, cuts, exposure: 1.05,
    dispose() {
      faces.forEach((f) => f.dispose());
      undress.forEach((f) => f());
      suits.dispose();
      wear.dispose();
      girl?.dispose();
      disposeScene(scene);
    },
  };
}
