import { CPU_CANVAS } from '../cpuCanvas';
import * as THREE from 'three';
import type { Player } from '../../core/types';
import { createFielderAssetPool, type AnimatedFielder3D } from '../fielderRig';
import { canvasTexture, Mesher, seeded, type P3 } from '../meshKit';
import { throwHand } from '../practiceItems';
import { bareHead, BRUSH, createPeople, disposeScene, dressShirt, pose, SCHOOL_SHIRT, STAND, SUIT, type Person } from './actors';
import { planStrides, STEP_SEC, strideCount, walkStrides } from './strides';
import { artCut, ease, glide, mix, mix3, type CeremonyWorld, type Cut } from './stage';

export interface DrawTeam {
  /** 1回戦の枠の番号（0から） */
  slot: number;
  /** くじの番号（空き枠を飛ばして1から） */
  number: number;
  name: string;
  prefecture: string;
}

/** 抽選会に要るもの。組み合わせはもう決まっていて、それを引き当てる場面として見せる */
export interface DrawShow {
  title: string;
  /** 枠の並び。空き枠は null */
  slots: (DrawTeam | null)[];
  own: DrawTeam;
  leader: Player;
  /** 自校と1回戦で当たる相手。不戦勝なら null */
  foe: DrawTeam | null;
  foeLeader: Player | null;
  /** 自校の前に引く学校 */
  others: { team: DrawTeam; leader: Player }[];
  /** 「8月7日の2回戦から登場」など */
  when: string;
  seed: string;
}

const STAGE_Y = 1.0;
/** 客席の通路の先に置く、舞台へ上がる階段（左右に1つずつ）。いちばん上の段は舞台の床 */
const STAIRS = { x: 5.6, half: 0.85, steps: 6, treadM: 0.3 };
const BOARD = { w: 17, h: 6.6, y: 5.6, z: -9.6 };
const TEX = { w: 2550, h: 990 };

/** 組み合わせの板。2段に分け、1回戦の組を並べる */
class Board {
  readonly mesh: THREE.Mesh;
  readonly shown = new Set<number>();
  private readonly tex: THREE.CanvasTexture;
  private readonly pairs: number;
  private readonly cols: number;
  private glow = -1;

  constructor(private readonly show: DrawShow) {
    this.pairs = show.slots.length / 2;
    this.cols = Math.ceil(this.pairs / 2);
    this.tex = canvasTexture(TEX.w, TEX.h, () => undefined, true);
    this.tex.anisotropy = 8;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.w, BOARD.h), new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false }));
    this.mesh.position.set(0, BOARD.y, BOARD.z);
  }

  /** 札を掛ける所（画素） */
  private rect(slot: number): { x: number; y: number; w: number; h: number } {
    const pair = slot >> 1;
    const [cw, row] = [(TEX.w - 60) / this.cols, pair < this.cols ? 0 : 1];
    const x0 = 30 + (pair % this.cols) * cw;
    const w = Math.min(66, cw * 0.42);
    // 相手のいない組は、札を中央に1枚だけ掛ける
    const alone = !this.show.slots[slot ^ 1];
    const cx = x0 + cw / 2 + (alone ? 0 : (slot & 1 ? -1 : 1) * (w / 2 + 3));
    return { x: cx - w / 2, y: 176 + row * 402, w, h: 330 };
  }

  /** 札の真ん中の、3Dの場所 */
  at(slot: number): [number, number, number] {
    const r = this.rect(slot);
    return [((r.x + r.w / 2) / TEX.w - 0.5) * BOARD.w, BOARD.y + (0.5 - (r.y + r.h / 2) / TEX.h) * BOARD.h, BOARD.z];
  }

  paint(glow = -1): void {
    this.glow = glow;
    const c = (this.tex.image as HTMLCanvasElement).getContext('2d', CPU_CANVAS)!;
    const { w: W, h: H } = TEX;
    c.fillStyle = '#f7f5ec';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#17305e';
    c.fillRect(0, 0, W, 100);
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 62px ${BRUSH}`;
    c.fillText(`${this.show.title}　組み合わせ`, W / 2, 54, W * 0.92);
    const cw = (W - 60) / this.cols;
    let game = 0;
    for (let p = 0; p < this.pairs; p++) {
      const [a, b] = [this.show.slots[p * 2], this.show.slots[p * 2 + 1]];
      const x = 30 + (p % this.cols) * cw;
      const y = p < this.cols ? 112 : 514;
      c.fillStyle = p % 2 ? '#ebe6d5' : '#f4f0e2';
      c.fillRect(x + 2, y, cw - 4, 396);
      c.strokeStyle = '#7d8597';
      c.lineWidth = 2;
      c.strokeRect(x + 2, y, cw - 4, 396);
      c.fillStyle = a && b ? '#9f1239' : '#64748b';
      c.font = '800 25px "Yu Gothic UI", sans-serif';
      c.fillText(a && b ? `第${++game}試合` : '2回戦から', x + cw / 2, y + 34, cw - 12);
      for (const s of [p * 2, p * 2 + 1]) if (this.show.slots[s]) this.plate(c, s);
    }
    this.tex.needsUpdate = true;
  }

  private plate(c: CanvasRenderingContext2D, slot: number): void {
    const team = this.show.slots[slot]!;
    const r = this.rect(slot);
    if (!this.shown.has(slot)) {
      c.setLineDash([7, 6]);
      c.strokeStyle = '#a9a48f';
      c.strokeRect(r.x, r.y, r.w, r.h);
      c.setLineDash([]);
      c.fillStyle = '#a9a48f';
      c.font = '700 26px "Yu Gothic UI", sans-serif';
      c.fillText(String(team.number), r.x + r.w / 2, r.y + r.h / 2);
      return;
    }
    const own = slot === this.show.own.slot;
    c.fillStyle = slot === this.glow ? '#fde047' : own ? '#fff3b0' : '#ffffff';
    c.fillRect(r.x, r.y, r.w, r.h);
    c.strokeStyle = own ? '#b91c1c' : '#2b3040';
    c.lineWidth = own ? 5 : 2.5;
    c.strokeRect(r.x, r.y, r.w, r.h);
    c.fillStyle = '#15161c';
    const chars = [...team.name];
    const step = Math.min(r.w * 0.86, (r.h - 58) / chars.length);
    c.font = `900 ${Math.round(step * 0.94)}px ${BRUSH}`;
    const top = r.y + (r.h - 44 - step * chars.length) / 2 + step / 2;
    chars.forEach((ch, i) => {
      const y = top + i * step;
      // 縦書きでは、伸ばす棒を縦にする
      if (ch === 'ー' || ch === '―') {
        c.save();
        c.translate(r.x + r.w / 2, y);
        c.rotate(Math.PI / 2);
        c.scale(1, -1);
        c.fillText(ch, 0, 0);
        c.restore();
      } else c.fillText(ch, r.x + r.w / 2, y, r.w - 6);
    });
    c.fillStyle = '#b91c1c';
    c.font = '800 21px "Yu Gothic UI", sans-serif';
    c.fillText(team.prefecture.replace(/[都府県]$/, ''), r.x + r.w / 2, r.y + r.h - 22, r.w - 6);
  }
}

/** くじの札 */
function createCard(n: number): THREE.Mesh {
  const tex = canvasTexture(256, 340, (c) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 256, 340);
    c.strokeStyle = '#b91c1c';
    c.lineWidth = 16;
    c.strokeRect(12, 12, 232, 316);
    c.fillStyle = '#15161c';
    c.font = `900 ${n > 9 ? 176 : 210}px "Arial Black", Arial, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(n), 128, 180, 214);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.32), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }));
}

const SHIRTS = [0xfdfdfd, 0xf5f8ff, 0xfafafa, 0x22283a, 0xf0f4f8, 0xffffff];
/** 舞台の前から n 列目の、客席の床の高さ */
const floorY = (z: number): number => Math.max(0, (z - 6) * 0.13);

function buildHall(scene: THREE.Scene, show: DrawShow): void {
  const m = new Mesher();
  const lit = new Mesher();
  const [RED, WOOD, WALL, DARK] = [0x7f1d2d, 0xb98a55, 0x6f4c33, 0x2a2024];
  // 舞台
  m.box([0, 0, -6], 30, STAGE_Y, 12, 0, WOOD);
  m.box([0, STAGE_Y - 0.06, 0.03], 30, 0.08, 0.1, 0, 0x8a5f36);
  // 階段と手すり
  for (const s of [-1, 1]) {
    for (let i = 1; i < STAIRS.steps; i++) {
      const [y, z] = [(STAGE_Y * i) / STAIRS.steps, (STAIRS.steps - i - 0.5) * STAIRS.treadM];
      m.box([s * STAIRS.x, 0, z + 0.07], STAIRS.half * 2, y - 0.03, STAIRS.treadM, 0, 0x9a6f42);
      m.box([s * STAIRS.x, y - 0.03, z + 0.07], STAIRS.half * 2 + 0.04, 0.03, STAIRS.treadM + 0.03, 0, 0xd2a871);
    }
    for (const side of [-1, 1]) {
      const x = s * STAIRS.x + side * (STAIRS.half + 0.05);
      const z = (STAIRS.steps - 1.4) * STAIRS.treadM;
      m.beam([x, 0, z], [x, 1.0, z], 0.04, 0xd8b46a);
      m.beam([x, STAGE_Y, -0.1], [x, STAGE_Y + 0.9, -0.1], 0.04, 0xd8b46a);
      m.beam([x, 1.0, z], [x, STAGE_Y + 0.9, -0.1], 0.045, 0xd8b46a);
    }
  }
  // 緞帳のひだ
  const fold = (x0: number, x1: number, z: number, color: number, y0: number, y1: number) => {
    const n = Math.round((x1 - x0) / 0.5);
    for (let i = 0; i < n; i++) {
      const [a, b] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n];
      const [za, zb] = [z + (i % 2 ? 0.16 : 0), z + (i % 2 ? 0 : 0.16)];
      m.quad([a, y0, za], [b, y0, zb], [b, y1, zb], [a, y1, za], i % 2 ? color : new THREE.Color(color).multiplyScalar(0.8).getHex());
    }
  };
  for (const s of [-1, 1]) m.box([s * 15.8, STAGE_Y, -6], 0.4, 11, 12, 0, 0x1c2f52);
  fold(-15.8, 15.8, -10.6, 0x23406e, STAGE_Y, 11);
  fold(-15.5, -11.6, -1.4, RED, STAGE_Y, 11);
  fold(11.6, 15.5, -1.4, RED, STAGE_Y, 11);
  fold(-15.5, 15.5, -1.2, RED, 9.4, 11.4);
  for (let x = -15; x < 15; x += 0.3) m.box([x + 0.15, 9.26, -1.1], 0.08, 0.16, 0.08, 0, 0xf1c232);
  // 壁・天井・客席の床
  const wall = (x: number) => {
    for (let z = -1; z < 40; z += 2) m.box([x, 0, z + 1], 0.4, 12.5, 1.8, 0, z % 4 ? WALL : 0x7d583c);
    for (let z = 3; z < 38; z += 6) lit.box([x - Math.sign(x) * 0.35, 6.2, z], 0.16, 0.9, 0.5, 0, 0xffe2a8);
  };
  wall(-17);
  wall(17);
  // 後ろの壁と扉、2階席
  m.box([0, 0, 41.8], 34, 12.5, 0.4, 0, WALL);
  for (const x of [-9, 0, 9]) m.box([x, floorY(41), 41.5], 2.6, 3, 0.2, 0, 0x40281c);
  m.box([0, 7.4, 34], 34, 1.1, 0.4, 0, 0x8a5f36);
  m.box([0, 7.2, 38], 34, 0.3, 8, 0, WALL);
  m.quad([-17, 12.4, -12], [17, 12.4, -12], [17, 12.4, 42], [-17, 12.4, 42], 0x3a2c28);
  m.box([-16.3, 0, -1.3], 1.6, 12.4, 0.5, 0, DARK);
  m.box([16.3, 0, -1.3], 1.6, 12.4, 0.5, 0, DARK);
  m.box([0, 11.2, -1.0], 34, 1.4, 0.5, 0, DARK);
  for (let i = 0; i < 18; i++) lit.box([-12 + (i % 9) * 3, 12.3, 3 + Math.floor(i / 9) * 12], 0.6, 0.08, 0.6, 0, 0xfff0cf);
  m.quad([-17, 0, 6], [17, 0, 6], [17, 0, 0], [-17, 0, 0], 0x5b2430);
  m.quad([-17, floorY(42), 42], [17, floorY(42), 42], [17, 0, 6], [-17, 0, 6], 0x5b2430);
  // 舞台の上：左右の役員席、中央の演台とくじの箱
  for (const s of [-1, 1]) {
    m.box([s * 10.2, STAGE_Y, -5.2], 1.0, 0.74, 5.6, 0, 0xffffff);
    m.box([s * 10.2, STAGE_Y + 0.74, -5.2], 1.06, 0.03, 5.7, 0, 0xf1f5f9);
  }
  m.box([-1.3, STAGE_Y, -2.6], 1.5, 0.84, 0.7, 0, 0xffffff);
  m.box([-1.3, STAGE_Y + 0.84, -2.6], 0.46, 0.4, 0.4, 0, 0xc81e3a);
  m.box([-1.3, STAGE_Y + 1.24, -2.6], 0.5, 0.03, 0.44, 0, 0xf1c232);
  // マイク
  m.beam([1.2, STAGE_Y, -1.6], [1.2, STAGE_Y + 1.34, -1.6], 0.03, 0x22252e);
  m.beam([1.2, STAGE_Y + 1.34, -1.6], [1.2, STAGE_Y + 1.42, -1.76], 0.045, 0x111318);
  m.box([1.2, STAGE_Y, -1.6], 0.34, 0.03, 0.34, 0, 0x22252e);
  // 板の枠と、上の旗
  m.box([0, BOARD.y - BOARD.h / 2 - 0.16, BOARD.z - 0.12], BOARD.w + 0.5, BOARD.h + 0.32, 0.16, 0, 0x8a5f36);
  for (const s of [-1, 1]) m.box([s * 6.6, STAGE_Y, BOARD.z - 0.05], 0.18, 1.4, 0.3, 0, 0x8a5f36);
  // 花
  const rnd = seeded(`${show.seed}/hall`);
  for (let i = 0; i < 150; i++) {
    const x = -9 + rnd() * 18;
    const [z, h, turn, color] = [-0.35 - rnd() * 0.4, 0.14 + rnd() * 0.24, rnd() * 3, [0x2f7d3a, 0x3f9b4a, 0xf9a8c4, 0xffffff, 0xfde047][Math.floor(rnd() * 5)]];
    // 階段の上がり口には置かない
    if (Math.abs(Math.abs(x) - STAIRS.x) > STAIRS.half + 0.2) m.box([x, STAGE_Y, z], 0.12, h, 0.12, turn, color);
  }
  // 座席
  for (let row = 0; row < 17; row++) {
    const z = 5.4 + row * 1.35;
    for (let i = 0; i < 40; i++) {
      const x = -15.6 + i * 0.8;
      if (Math.abs(Math.abs(x) - 5.6) < 0.55) continue;
      m.box([x, floorY(z), z + 0.36], 0.62, 0.95, 0.12, 0, i % 2 ? 0xa61e34 : 0x9b1a2f);
    }
  }
  scene.add(m.build(), lit.build(undefined, true));
}

/** 客席の主将たち。縦の校名札が並ぶ */
function buildAudience(scene: THREE.Scene, show: DrawShow): void {
  const rnd = seeded(`${show.seed}/seats`);
  const people: Person[] = [];
  const signs: { x: number; y: number; z: number; name: string }[] = [];
  const teams = show.slots.flatMap((t) => t ?? []);
  const aisle = (x: number) => Math.abs(Math.abs(x) - 5.6) < 0.55;
  let k = 0;
  for (let row = 0; row < 17; row++) {
    const z = 5.4 + row * 1.35;
    for (let i = 0; i < 40; i++) {
      const x = -15.6 + i * 0.8;
      if (aisle(x) || rnd() > 0.88) continue;
      const captain = row < 6;
      people.push({ x, y: floorY(z) - 0.42, z, yaw: Math.PI + Math.atan2(x, z + 6) * 0.5, shirt: captain ? 0xfdfdfd : SHIRTS[Math.floor(rnd() * SHIRTS.length)], pants: 0x20242f, cap: rnd() < 0.7 ? 0x1c1a1c : 0x2c241f, bare: true, sit: true, scale: 0.96 + rnd() * 0.07 });
      if (captain && i % 5 === 2 && k < teams.length) signs.push({ x: x + 0.36, y: floorY(z), z: z - 0.25, name: teams[k++].name });
    }
  }
  // 役員席
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) people.push({ x: s * 11.1, y: STAGE_Y - 0.42, z: -7.4 + i * 1.1, yaw: -s * Math.PI / 2, shirt: 0x27324a, pants: 0x27324a, cap: rnd() < 0.5 ? 0x9aa0a8 : 0x2b2726, bare: true, sit: true });
  scene.add(createPeople(people).mesh);
  const poles = new Mesher();
  for (const s of signs) {
    poles.beam([s.x, s.y, s.z], [s.x, s.y + 1.5, s.z], 0.025, 0xd9d4c4);
    const tex = canvasTexture(80, 320, (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 80, 320);
      c.strokeStyle = '#1e3a8a';
      c.lineWidth = 6;
      c.strokeRect(3, 3, 74, 314);
      c.fillStyle = '#15161c';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const chars = [...s.name];
      const step = Math.min(62, 296 / chars.length);
      c.font = `900 ${Math.round(step * 0.92)}px ${BRUSH}`;
      chars.forEach((ch, i) => c.fillText(ch === 'ー' ? '｜' : ch, 40, 160 + (i - (chars.length - 1) / 2) * step, 66));
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.96), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
    plate.position.set(s.x, s.y + 1.98, s.z);
    // 舞台からも客席からも読めるように、両面に貼る
    const rear = plate.clone();
    rear.rotation.y = Math.PI;
    rear.position.z -= 0.012;
    scene.add(plate, rear);
  }
  scene.add(poles.build());
}

const MIC: P3 = [1.2, STAGE_Y, -2.05];
const BOX: P3 = [-1.3, STAGE_Y, -3.25];

export function buildDrawWorld(show: DrawShow): CeremonyWorld {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x120d10);
  scene.fog = new THREE.Fog(0x120d10, 34, 70);
  const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
  key.position.set(-6, 16, 18);
  scene.add(key, new THREE.AmbientLight(0xffffff, 1.25), new THREE.HemisphereLight(0xfff3e0, 0x5b3a2a, 0.8));
  buildHall(scene, show);
  buildAudience(scene, show);
  const board = new Board(show);
  scene.add(board.mesh);

  const shirts = createFielderAssetPool(SCHOOL_SHIRT);
  const suits = createFielderAssetPool(SUIT);
  const person = (pool: typeof shirts, face: Player | undefined): AnimatedFielder3D => {
    const f = pool.createFielder('BENCH', 0, face);
    bareHead(f);
    if (pool === shirts) dressShirt(f);
    f.group.visible = false;
    scene.add(f.group);
    pose(f, STAND);
    return f;
  };
  const own = person(shirts, show.leader);
  const foe = show.foeLeader ? person(shirts, show.foeLeader) : null;
  const others = show.others.map((o) => person(shirts, o.leader));
  const host = person(suits, undefined);
  host.group.visible = true;
  host.group.position.set(-6.4, STAGE_Y, -2.4);
  host.group.rotation.y = 0.5;
  const staff = person(suits, undefined);

  const card = createCard(show.own.number);
  const otherCards = show.others.map((o) => createCard(o.team.number));
  for (const c of [card, ...otherCards]) {
    c.visible = false;
    scene.add(c);
  }

  // はじめから掛かっている札：自校より前に引いた学校
  const rnd = seeded(`${show.seed}/order`);
  const hidden = new Set([show.own.slot, ...show.others.map((o) => o.team.slot)]);
  for (const t of show.slots) if (t && !hidden.has(t.slot) && (t.slot === show.foe?.slot || rnd() < 0.62)) board.shown.add(t.slot);
  board.paint();

  /** 両手で札を顔の横に掲げて、マイクに向かう */
  const holdUp = (f: AnimatedFielder3D, c: THREE.Mesh, k: number) => {
    pose(f, { spine: 0.03, head: 0.02 - 0.04 * k, r: [-1.5 * k, 0.24 * k, 0.12, -0.1 - 0.95 * k], l: [0.02, 0, 0.09, -0.12] });
    f.group.updateWorldMatrix(true, true);
    throwHand(f.bones).getWorldPosition(c.position);
    c.position.y += 0.17 * k;
    c.position.z += 0.05;
    c.rotation.set(0, 0, 0);
    c.visible = k > 0.25;
  };
  const place = (f: AnimatedFielder3D, at: P3, yaw: number) => {
    f.group.visible = true;
    f.group.position.set(...at);
    f.group.rotation.y = yaw;
  };
  const clear = () => {
    for (const f of [own, foe, ...others, staff]) if (f) f.group.visible = false;
    for (const c of [card, ...otherCards]) c.visible = false;
  };
  // 通路から舞台の階段を上がり、くじの箱の前まで歩く
  const way = planStrides([{ x: STAIRS.x, z: 3.3 }, { x: STAIRS.x, z: -1.5 }, { x: 0.7, z: -3.3 }, { x: BOX[0], z: BOX[2] }], [1.1, 0.8], { from: 3.3 - (STAIRS.steps - 1) * STAIRS.treadM, steps: STAIRS.steps, treadM: STAIRS.treadM, riseM: STAGE_Y / STAIRS.steps });
  const CLIMB = 11;
  const ARRIVE = 6;
  let follow: P3 = [STAIRS.x, 1.1, 3];
  const walk = (step: number) => {
    own.group.visible = true;
    const at = walkStrides(own, way, step);
    follow = [at.x, at.y + 1.05, at.z];
  };

  const lead = (p: Player) => `${p.name.family} ${p.name.given}`;
  const ownAt = board.at(show.own.slot);
  const cuts: Cut[] = [
    {
      sec: 6, title: show.title, sub: '組み合わせ抽選会', sound: 'APPLAUSE',
      cam: glide({ pos: [0, 6.6, 27], look: [0, 4.2, -8], fov: 44 }, { pos: [0, 5.2, 19], look: [0, 4.3, -8], fov: 42 }),
    },
    {
      sec: 5, text: `代表${show.slots.filter(Boolean).length}校の主将が、一堂に会しました。`,
      cam: glide({ pos: [-9.5, 3.0, -1.2], look: [0, 1.6, 9], fov: 40 }, { pos: [-3.5, 2.9, -1.2], look: [3.5, 1.5, 9], fov: 38 }),
    },
    // この時点の組み合わせ表は、絵の中と同じでまだ白い
    artCut({ name: 'draw_seats', y: [45, 8], zoom: [1.1, 1] }, { sec: 4.6, text: '組み合わせは、まだ真っ白。どこと、いつ当たるのか――。' }),
  ];
  show.others.forEach((o, i) => {
    const at = board.at(o.team.slot);
    cuts.push({
      sec: 4.6, who: `${o.team.name} 主将`, text: `「${o.team.name}高校、<b>${o.team.number}番</b>！」`, plate: { main: `${o.team.name}高校`, sub: `${o.team.prefecture}代表　主将 ${lead(o.leader)}` }, sound: 'CARD',
      enter: () => { clear(); place(others[i], MIC, 0); },
      tick: (t) => holdUp(others[i], otherCards[i], ease(t / 0.8)),
      cam: glide({ pos: [0.5, 2.5, 1.5], look: [1.2, 2.38, -2], fov: 30 }, { pos: [0.7, 2.5, 1.1], look: [1.2, 2.42, -2], fov: 28 }),
    }, {
      sec: 2.6, sound: 'APPLAUSE',
      enter: () => { clear(); board.shown.add(o.team.slot); board.paint(o.team.slot); },
      cam: glide({ pos: [at[0] * 0.8, at[1], -3.4], look: at, fov: 30 }, { pos: [at[0] * 0.9, at[1], -4.6], look: at, fov: 28 }),
    });
  });
  cuts.push(
    {
      sec: CLIMB * STEP_SEC, who: '司会', text: `続きまして、${show.own.prefecture}代表、<b>${show.own.name}高校</b>。`,
      enter: () => { clear(); board.paint(); },
      tick: (t) => walk(t / STEP_SEC),
      cam: (u) => ({ pos: mix3([0.4, 2.1, 4.3], [0.2, 2.4, 3.0], ease(u)), look: [follow[0] - 0.5, follow[1], follow[2] - 0.3], fov: 38 }),
    },
    {
      sec: ARRIVE * STEP_SEC + 0.3,
      tick: (t) => walk(strideCount(way) - ARRIVE + t / STEP_SEC),
      cam: (u) => ({ pos: mix3([-3.9, 2.6, 1.6], [-3.9, 2.5, 1.2], ease(u)), look: [follow[0] - 0.3, follow[1] + 0.05, follow[2]], fov: 34 }),
    },
    artCut({ name: 'draw_box', y: [15, 40], zoom: [1, 1.14] }, { sec: 3.4, text: '運命のくじを、引く――。' }),
    {
      sec: 3.2, plate: { main: `${show.own.name}高校`, sub: `主将 ${lead(show.leader)}（${show.leader.grade}年）` },
      enter: () => { clear(); place(own, BOX, 0); },
      // 絵の続きなので、手が箱に入った所から始める
      tick: (u) => {
        const t = u + 1.4;
        const k = Math.min(ease(t / 1.1), 1 - ease((t - 3.1) / 0.9) * 0.9);
        pose(own, { lean: 0.16 * k, spine: 0.1 * k, head: 0.24 * k, hip: -0.16 * k, r: [-1.02 * k, 0.1, 0.02, -0.42 * k + 0.05 * Math.sin(t * 9) * k], l: [0.02, 0, 0.09, -0.12] });
        if (t > 3.1) {
          own.group.updateWorldMatrix(true, true);
          throwHand(own.bones).getWorldPosition(card.position);
          card.position.y += 0.06;
          card.rotation.set(-1.0, 0, 0);
          card.visible = true;
        }
      },
      cam: glide({ pos: [0.6, 2.75, -0.7], look: [-1.3, 2.05, -3.0], fov: 32 }, { pos: [0.1, 2.62, -1.0], look: [-1.3, 2.12, -3.0], fov: 27 }),
    },
    {
      sec: 5.4, who: `${show.leader.name.family}主将`, text: `「<b>${show.own.name}高校、${show.own.number}番！</b>」`, sound: 'CARD',
      enter: () => { clear(); place(own, MIC, 0); },
      tick: (t) => holdUp(own, card, ease(t / 0.7)),
      cam: glide({ pos: [0.2, 2.44, 1.3], look: [1.2, 2.4, -2], fov: 31 }, { pos: [0.8, 2.46, 0.4], look: [1.24, 2.46, -2], fov: 29 }),
    },
    {
      sec: 5, sound: 'APPLAUSE', text: show.when,
      enter: () => {
        clear();
        for (const t of show.slots) if (t) board.shown.add(t.slot);
        board.paint(show.own.slot);
      },
      cam: glide({ pos: [ownAt[0] * 0.5, 4.6, 2.5], look: [ownAt[0] * 0.7, ownAt[1], BOARD.z], fov: 38 }, { pos: [ownAt[0] * 0.92, ownAt[1] - 0.15, -5.2], look: ownAt, fov: 30 }),
    },
  );
  if (show.foe && foe && show.foeLeader) {
    const f = show.foe;
    cuts.push({
      sec: 6, sound: 'CHEER', text: `相手は、<b>${f.name}高校</b>（${f.prefecture}）！`, plate: { main: `${show.own.name} 対 ${f.name}`, sub: `${lead(show.leader)} ／ ${lead(show.foeLeader)}` },
      enter: () => {
        clear();
        place(own, [-0.62, STAGE_Y, -3.2], 0.42);
        place(foe, [0.62, STAGE_Y, -3.2], -0.42);
      },
      // 握手をかわす
      tick: (t) => {
        const k = ease(t / 1.2);
        const shake = Math.sin(t * 7) * 0.05 * k;
        for (const q of [own, foe]) {
          q.group.rotation.y = (q === own ? 1 : -1) * mix(0.42, 1.5, k * (1 - ease((t - 3.4) / 0.9)) );
          pose(q, { spine: 0.03, r: [-0.95 * k * (1 - ease((t - 3.4) / 0.9)) + shake, 0.12, 0.02, -0.25], l: [0.02, 0, 0.09, -0.12] });
        }
      },
      cam: glide({ pos: [0, 2.5, 1.4], look: [0, 2.2, -3.2], fov: 34 }, { pos: [0.5, 2.44, 0.9], look: [0, 2.24, -3.2], fov: 32 }),
    });
  }
  cuts.push({
    sec: 6, title: '全組み合わせ、決定', sub: 'いよいよ、開幕',
    enter: () => { clear(); board.paint(show.own.slot); },
    cam: glide({ pos: [-5.5, 4.9, 2.5], look: [-4.5, 5.2, BOARD.z], fov: 36 }, { pos: [5.5, 4.9, 4.5], look: [3.5, 5.0, BOARD.z], fov: 42 }),
  });
  return {
    scene, cuts, exposure: 1.05,
    dispose() {
      shirts.dispose();
      suits.dispose();
      disposeScene(scene);
    },
  };
}
