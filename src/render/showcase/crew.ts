import * as THREE from 'three';
import type { Player } from '../../core/types';
import { SCHOOL_SHIRT, createGirl, pose, type GirlRig } from '../ceremony/actors';
import { capOf } from '../ceremony/cast';
import type { CameraPlacement } from '../cameraViews';
import type { Vec3Like } from '../broadcastCamera';
import { createAnimeCelMaterial, createCelMesh, createCelTube } from '../celStyle';
import { createFielderAssetPool, type AnimatedFielder3D, type FielderAssetPool } from '../fielderRig';
import type { PlayerStyleOptions } from '../matchPlayers';
import { takeOffGlove, throwHand, type BodyPose } from '../practiceItems';

/** 喜ぶ場面の生徒と、手に持つもの */

const skinOf = (f: AnimatedFielder3D): THREE.Material => (f.bones.headBone.parent!.children[0].children[0] as THREE.Mesh).material as THREE.Material;

/** 右手の人さし指を立てる。付けた指を返す（使わないときは visible を下ろす） */
export function addIndexFinger(f: AnimatedFielder3D): THREE.Object3D {
  const finger = createCelMesh(new THREE.CapsuleGeometry(0.0125, 0.062, 4, 10), skinOf(f));
  finger.position.set(0.008, -0.098, 0.004);
  throwHand(f.bones).add(finger);
  return finger;
}

/** 口の広がったメガホン。にぎる所が原点で、-Y の先へ広がる */
function createMegaphone(color: string): THREE.Group {
  const g = new THREE.Group();
  const cone = createCelTube([[-0.34, 0.105], [-0.32, 0.1], [0, 0.035], [0.05, 0.032]], 18, 6);
  g.add(createCelMesh(cone, createAnimeCelMaterial({ color })));
  const rim = createCelMesh(new THREE.TorusGeometry(0.103, 0.008, 6, 22), createAnimeCelMaterial({ color: '#ffffff' }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.335;
  g.add(rim);
  return g;
}

/** 頭に巻いた長いハチマキ。結び目から2本たれる */
function addHeadband(f: AnimatedFielder3D, color: string): THREE.Object3D[] {
  const mat = createAnimeCelMaterial({ color });
  const band = createCelMesh(createCelTube([[-0.017, 0.1165], [0.017, 0.1145]], 24, 2), mat);
  band.position.set(0, 0.108, -0.002);
  band.rotation.x = -0.12;
  f.bones.headBone.add(band);
  return [-1, 1].map((s) => {
    const tail = new THREE.Group();
    const cloth = createCelMesh(new THREE.BoxGeometry(0.03, 0.36, 0.005), mat);
    cloth.position.y = -0.18;
    tail.add(cloth);
    tail.position.set(s * 0.018, 0.108, -0.118);
    f.bones.headBone.add(tail);
    return tail;
  });
}

export type CrewKind = 'MEGA' | 'DAN' | 'GIRLS' | 'MATES';
/** 詰め襟の学生服 */
const GAKURAN: PlayerStyleOptions = {
  ...SCHOOL_SHIRT, capColor: 0x15171f, shirtColor: 0x171a24, pantsColor: 0x171a24, undershirtColor: 0x171a24, accentColor: 0x171a24, socksColor: 0x171a24, socksLine: { color: '#171a24', type: 'PLAIN' },
};
const UP: BodyPose['r'] = [-2.75, 0, 0.2, -0.22];
const HIP: BodyPose['r'] = [0.35, -0.9, 0.75, -1.5];
const lerpArm = (a: NonNullable<BodyPose['r']>, b: NonNullable<BodyPose['r']>, k: number): BodyPose['r'] => a.map((v, i) => v + (b[i] - v) * k) as BodyPose['r'];
/** 0〜1 を行き来する拍。押しは速く、戻りはゆっくり */
const beat = (t: number, sec: number): number => { const u = ((t / sec) % 1 + 1) % 1; return u < 0.3 ? Math.sin((u / 0.3) * Math.PI / 2) : Math.cos(((u - 0.3) / 0.7) * Math.PI / 2) ** 2; };

/** スタンドの最前列で喜ぶ一団。2列に並び、後ろの列は一段高い */
export class StandCrew {
  readonly group = new THREE.Group();
  private readonly pool: FielderAssetPool | null = null;
  private readonly men: AnimatedFielder3D[] = [];
  private readonly girls: GirlRig[] = [];
  private readonly tails: THREE.Object3D[] = [];
  private yaw = 0;

  constructor(readonly kind: CrewKind, team: PlayerStyleOptions, seed: string, players: Player[] = []) {
    const color = `#${new THREE.Color(team.capColor).getHexString()}`;
    const spot = (i: number, front: number, gap: number): [number, number, number] =>
      (i < front ? [(i - (front - 1) / 2) * gap, 0, 0] : [(i - front - front / 2) * gap, 0.34, -0.8]);
    if (kind === 'GIRLS') {
      const looks: [string, boolean][] = [['#2a2024', false], ['#1d1a1e', true], ['#38291f', false], ['#241d22', false], ['#33261f', true], ['#1a181c', false], ['#2b2126', false]];
      looks.forEach(([hair, short], i) => {
        const g = createGirl({ hat: false, skirt: '#23305a', top: '#fbfbfb', hair, vest: false, short, ribbon: short ? undefined : color });
        g.group.position.set(...spot(i, 3, 0.66));
        this.group.add(g.group);
        this.girls.push(g);
      });
    } else {
      this.pool = createFielderAssetPool(kind === 'DAN' ? GAKURAN : kind === 'MATES' ? team : SCHOOL_SHIRT);
      const front = kind === 'DAN' ? 3 : 4;
      for (let i = 0; i < (kind === 'DAN' ? 7 : 9); i++) {
        const rig = this.pool.createFielder('BENCH', kind === 'MATES' ? 0 : undefined, players[i] ?? { faceSeed: `${seed}/${kind}/${i}` });
        takeOffGlove(rig.bones);
        capOf(rig).visible = kind === 'MATES';
        rig.group.position.set(...spot(i, front, kind === 'DAN' ? 0.86 : 0.68));
        if (kind === 'DAN') this.tails.push(...addHeadband(rig, i === 1 ? '#c81e2b' : '#ffffff'));
        else if (kind === 'MEGA') throwHand(rig.bones).add(createMegaphone(i % 3 === 1 ? '#ffd23c' : color === '#ffffff' ? '#1d4ed8' : color));
        this.group.add(rig.group);
        this.men.push(rig);
      }
    }
    this.group.visible = false;
  }

  place(at: Vec3Like): void {
    this.group.position.set(at.x, at.y, at.z);
    this.yaw = Math.atan2(-at.x, -9 - at.z);
    this.group.rotation.y = this.yaw;
  }

  /** 前へ出る向きに対して、t 秒の喜び方 */
  update(t: number, dtSec: number): void {
    this.girls.forEach((g, i) => {
      const k = beat(t + i * 0.17, 0.62);
      const baseY = i < 3 ? 0 : 0.34;
      g.group.position.y = baseY + 0.13 * k;
      // となり同士で手を取り合う子と、両手を上げて跳ねる子
      if (i === 0 || i === 1) {
        g.group.rotation.y = (i === 0 ? 1 : -1) * 0.75;
        g.pose(null, 1.35 + 0.3 * k, 0.12, 0.6);
      } else g.pose(null, 2.5 + 0.35 * k, 0.22, 0.25);
    });
    this.men.forEach((m, i) => {
      m.setMotion({ mode: 'RELAX', cycleRad: t * 2 + i, dtSec });
      const baseY = m.group.position.z < -0.4 ? 0.34 : 0;
      if (this.kind === 'DAN') {
        // そろって右の拳を突き上げ、左手は腰
        const k = beat(t, 0.78);
        m.group.position.y = baseY;
        pose(m, { spine: -0.12 * k + 0.06, head: -0.18 * k, open: 0.26, hip: -0.05, r: lerpArm([-1.15, 0.2, 0.2, -1.9], UP!, k), l: HIP });
        return;
      }
      if (this.kind === 'MATES') {
        // 肩を組んで、左右に揺れながら跳ねる
        const k = beat(t, 0.7);
        m.group.position.y = baseY + 0.1 * k;
        m.group.rotation.z = 0.05 * Math.sin((t / 0.7) * Math.PI);
        // 列の端の部員は、外側の腕を突き上げる
        const [last, first] = [i === 0 || i === 4, i === 3 || i === this.men.length - 1];
        const raised = lerpArm([-1.9, 0, 0.3, -0.8], UP!, k);
        const onShoulder: BodyPose['r'] = [-0.25, 0, 1.4, -0.1];
        pose(m, { spine: 0.02, head: -0.14, r: last ? raised : onShoulder, l: first ? raised : onShoulder });
        return;
      }
      const k = beat(t + (i % 3) * 0.05, 0.56);
      m.group.position.y = baseY + (i % 2 ? 0.12 * k : 0);
      pose(m, { spine: 0.04, head: -0.12, r: lerpArm([-1.75, 0, 0.2, -0.9], UP!, k), l: i % 3 === 0 ? UP : lerpArm([-1.5, 0.3, 0.1, -1.3], [-2.3, 0, 0.25, -0.5], k) });
    });
    this.tails.forEach((tail, i) => tail.rotation.set(0.5 + 0.25 * Math.sin(t * 6 + i), 0, (i % 2 ? 1 : -1) * 0.14));
  }

  shot(u: number): CameraPlacement {
    const { x, y, z } = this.group.position;
    const a = this.yaw + 0.2 - 0.12 * u;
    const d = 9.5;
    return { pos: { x: x + Math.sin(a) * d, y: Math.max(0.5, y + 0.95), z: z + Math.cos(a) * d }, lookAt: { x, y: y + 1.62, z }, fov: 14.5 - 1.6 * u };
  }

  dispose(): void {
    this.girls.forEach((g) => g.dispose());
    this.pool?.dispose();
  }
}
