import * as THREE from 'three';
import type { Player } from '../core/types';
import { ACE_SLOT, closingBow, planClosing, SHAKE_Y_M, shakeAmount, type ClosingMan, type ClosingPlan, type ClosingTeam } from './closingPlan';
import { arms, blend, capOf, crouch, kneel, reachHand } from './ceremony/cast';
import { pose } from './ceremony/actors';
import { createSingFace, speaking, type SingFace } from './ceremony/singFace';
import type { CameraPlacement } from './cameraViews';
import { createFielderAssetPool, type AnimatedFielder3D, type FielderAssetPool } from './fielderRig';
import { jumpAt } from './gameSet';
import type { PlayerStyleOptions, UmpirePose } from './matchPlayers';
import { takeOffGlove, throwHand, type BodyPose } from './practiceItems';
import { MOUND_DISTANCE } from './stadium';

export interface ClosingShow {
  teams: Record<ClosingTeam, PlayerStyleOptions>;
  /** 守備位置ごとの選手と背番号 */
  men: Record<ClosingTeam, Partial<Record<string, Player>>>;
  jersey: (team: ClosingTeam, p: Player) => number | undefined;
  winner: ClosingTeam;
  walkOff: boolean;
  /** 負けた側で泣く人数 */
  weepers: number;
}
export interface ClosingHooks {
  /** 整列に入った（サヨナラの場面のあと） */
  onLine: () => void;
  /** 球審が試合終了を告げた */
  onCall: () => void;
  onBow: () => void;
  onEnd: () => void;
}
interface Options extends ClosingShow, ClosingHooks {
  scene: THREE.Scene;
  umpires: THREE.Group[];
  aspect: () => number;
}

const STAND: BodyPose = { head: 0.02, r: [0.04, 0, 0.13, -0.22], l: [0.02, 0, 0.09, -0.12] };
const BOW: BodyPose = { lean: 0.7, hip: -0.7, spine: 0.4, head: 0.16, r: [-0.6, 0, 0.1, -0.12], l: [-0.6, 0, 0.1, -0.12] };
/** うつむく・腕で目をぬぐう */
const DOWN: BodyPose = { spine: 0.18, head: 0.44, r: [0.04, 0, 0.13, -0.2], l: [0.02, 0, 0.09, -0.12] };
const WIPE: BodyPose = { spine: 0.12, head: 0.24, r: [0.04, 0, 0.13, -0.2], l: [-1.5, -0.55, 0.12, -2.02] };
/** 手をひざについて、動けない */
const KNEES = crouch(0.62, 0.42, { spine: 0.36, head: 0.34, open: 0.2, ...arms([-0.95, 0, 0.16, -0.2]) });
/** 相手の肩に左手を置く */
const PAT: [number, number, number, number] = [-1.3, 0.12, 0.08, -0.5];

const ease = (v: number): number => {
  const c = Math.max(0, Math.min(1, v));
  return c * c * (3 - 2 * c);
};
const mix = (a: number, b: number, w: number): number => a + (b - a) * w;
const groundY = (x: number, z: number): number => 0.02 + 0.23 * Math.max(0, Math.min(1, (3.4 - Math.hypot(x, z + MOUND_DISTANCE)) / 0.7));

/** 歩く足と逆に、腕を軽く振る */
function swingArms(rig: AnimatedFielder3D, mps: number): void {
  const b = rig.bones;
  const k = 0.32 * Math.min(1, mps / 1.5) * (b.lHipBone.rotation.x - b.rHipBone.rotation.x);
  b.lShoulderBone.rotation.x -= k;
  b.rShoulderBone.rotation.x += k;
}

/** サヨナラの場面のカメラ：うずくまる投手 → 喜ぶ輪を背に立ち尽くす野手 → 投手に手を貸す捕手 */
function walkOffShot(sec: number): CameraPlacement {
  if (sec < 2.2) return { pos: { x: mix(1.5, 1.2, sec / 2.2), y: 0.95, z: -14.2 }, lookAt: { x: 0.2, y: 0.72, z: -16.9 }, fov: 32 };
  if (sec < 4.2) {
    const w = (sec - 2.2) / 2;
    return { pos: { x: mix(-9.4, -8.9, w), y: 2.2, z: -41 }, lookAt: { x: mix(-3.3, -3.1, w), y: 0.9, z: -14 }, fov: 13.5 };
  }
  return { pos: { x: mix(-1.7, -1.4, ease((sec - 4.2) / 2)), y: 1.25, z: -14.1 }, lookAt: { x: 0.55, y: 0.85, z: -16.8 }, fov: 34 };
}

/** 整列のカメラ。礼までは本塁を正面から。握手は、列の間・投手どうしの肩ごし。最後は、残って話す2人 */
export function closingPlacement(plan: ClosingPlan, winner: ClosingTeam, sec: number): CameraPlacement {
  if (sec < plan.introSec) return walkOffShot(sec);
  const w = winner === 'B' ? 1 : -1;
  if (sec < plan.callSec - 0.1) {
    const u = ease((sec - plan.introSec) / (plan.callSec - plan.introSec));
    return { pos: { x: mix(7.4, 6.2, u), y: 2.3, z: 4.6 }, lookAt: { x: 0, y: 0.8, z: -3.2 }, fov: 44 };
  }
  if (sec < plan.shakeSec - 0.45) {
    const u = ease((sec - plan.callSec) / (plan.shakeSec - plan.callSec));
    return { pos: { x: mix(0.7, 0.1, u), y: mix(3.9, 3.4, u), z: mix(-15.5, -13, u) }, lookAt: { x: 0, y: -0.5, z: -2.6 }, fov: 38 };
  }
  const t = sec - plan.shakeSec + 0.45;
  if (t < 1.75) return { pos: { x: 0.25 - 0.1 * t, y: 1.75, z: -11.4 + 0.25 * t }, lookAt: { x: 0, y: 0.92, z: -6 }, fov: 34 };
  // 勝った側の肩ごしに、負けた側の顔
  const aceZ = 0.35 - ACE_SLOT;
  if (t < 3.6) return { pos: { x: w * 0.95, y: 1.66, z: aceZ - 1.35 + 0.05 * t }, lookAt: { x: -w * 0.12, y: 1.28, z: aceZ }, fov: 40 };
  // ほかの選手が引きあげていく中で、話す2人
  const u = ease((t - 3.6) / 4);
  return { pos: { x: w * mix(0.9, 0.5, u), y: 1.62, z: aceZ - mix(4.4, 3.7, u) }, lookAt: { x: 0, y: mix(1.0, 1.08, u), z: aceZ }, fov: 32 };
}

interface Cast {
  man: ClosingMan;
  rig: AnimatedFielder3D;
  /** 頭の帽子と、右手に持つ帽子 */
  cap: THREE.Object3D;
  held: THREE.Object3D;
  weeps: 'DOWN' | 'WIPE' | null;
  face: SingFace | null;
  yaw: number | null;
  k: number;
}

/** 試合終了の整列。選手は自分で作り、審判は試合の審判を借りる */
export class ClosingScene {
  readonly camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 1200);
  readonly plan: ClosingPlan;
  private readonly pools: Record<ClosingTeam, FielderAssetPool>;
  private readonly cast: Cast[] = [];
  private readonly fired = new Set<string>();
  private readonly hand = new THREE.Vector3();
  private sec = 0;
  private done = false;

  constructor(private readonly o: Options) {
    this.plan = planClosing(o.winner, o.walkOff);
    this.pools = { A: createFielderAssetPool(o.teams.A), B: createFielderAssetPool(o.teams.B) };
    let left = o.weepers;
    // 投手は、握手と、そのあとの話で大きく写る
    const order = [ACE_SLOT, 6, 7, 2, 1, 5, 3, 8, 0];
    const weepers = new Set(this.plan.men.filter((m) => !m.won).sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot)).filter(() => left-- > 0));
    this.plan.men.forEach((man, k) => {
      const player = o.men[man.team][man.role];
      const rig = this.pools[man.team].createFielder('BENCH', (player && o.jersey(man.team, player)) ?? 0, player);
      takeOffGlove(rig.bones);
      const cap = capOf(rig);
      const held = cap.clone();
      held.position.set(0, -0.1, 0.03);
      held.rotation.set(2.6, 0, 0);
      throwHand(rig.bones).add(held);
      const weeps = weepers.has(man) ? (k % 2 ? 'DOWN' : 'WIPE') : null;
      o.scene.add(rig.group);
      this.cast.push({ man, rig, cap, held, weeps, face: (weeps || man.talks) && player ? createSingFace(rig, player, !!weeps) : null, yaw: null, k });
    });
    for (const u of o.umpires) u.userData.resetPose?.();
    this.play(0);
  }

  get showsUmpires(): boolean {
    return this.sec >= this.plan.introSec;
  }

  update(dtSec: number): void {
    if (this.done) return;
    this.sec += dtSec;
    const { plan, o } = this;
    if (this.sec >= plan.endSec) {
      this.finish();
      return;
    }
    this.play(dtSec);
    this.once('line', plan.introSec, o.onLine);
    this.once('call', plan.callSec, o.onCall);
    this.once('bow', plan.bowSec, o.onBow);
  }

  private once(key: string, at: number, run: () => void): void {
    if (this.sec < at || this.fired.has(key)) return;
    this.fired.add(key);
    run();
  }

  /** サヨナラの場面なら整列へ、整列なら終わりへ進める */
  next(): void {
    if (this.sec < this.plan.introSec) this.sec = this.plan.introSec;
    else this.finish();
  }

  finish(): void {
    if (this.done) return;
    this.done = true;
    this.o.onEnd();
  }

  dispose(): void {
    this.done = true;
    for (const c of this.cast) {
      c.face?.dispose();
      this.o.scene.remove(c.rig.group);
    }
    this.cast.length = 0;
    this.pools.A.dispose();
    this.pools.B.dispose();
  }

  private play(dtSec: number): void {
    const { plan, sec } = this;
    const bow = closingBow(plan, sec);
    const intro = sec < plan.introSec;
    // 帽子は、並び終えたら取る
    const bare = !intro && sec > plan.callSec + 0.55;
    for (const c of this.cast) {
      const { man, rig } = c;
      const shake = shakeAmount(man, sec);
      const m = man.at(sec);
      const want = Math.atan2(m.dirX, m.dirZ);
      const cut = c.yaw === null || Math.abs(sec - plan.introSec) < 0.05;
      c.yaw = cut ? want : c.yaw! + Math.atan2(Math.sin(want - c.yaw!), Math.cos(want - c.yaw!)) * (1 - Math.exp(-dtSec * 9));
      const jump = intro && man.won ? jumpAt(sec, c.k) : null;
      rig.group.position.set(m.x, groundY(m.x, m.z) + (jump?.air ?? 0) * 0.27, m.z);
      rig.group.rotation.y = c.yaw;
      c.cap.visible = !bare;
      // 握手をする人は、手を出す前に左手へ持ちかえる（手を放したら、また右手に見せる）
      c.held.visible = bare && shake < 0.05 && !(sec > plan.stepSec && sec < man.shake.to);
      if (jump) rig.setMotion({ mode: 'JOY', actionP: jump.dip, dtSec });
      // 歩くときは、体を起こしたまま足だけ運ぶ
      else if (m.speedMps > 0.05 && m.speedMps < 2.2 && !intro && sec > plan.stepSec) {
        rig.setMotion({ mode: 'RELAX', dtSec });
        swingArms(rig, m.speedMps);
      }
      else if (m.speedMps > 0.25) rig.setMotion({ mode: 'SPRINT', speedMps: m.speedMps, dtSec });
      else {
        rig.setMotion({ mode: 'RELAX', cycleRad: sec * 1.9 + c.k, dtSec });
        this.stand(c, sec, intro, bow, shake);
      }
    }
    this.o.umpires.forEach((u, i) => {
      u.position.set([-0.55, 1.65, 0.55, -1.65][i], 0.02, 2.75);
      u.rotation.set(0, Math.PI, 0);
      // 球審だけが、右手を上げて試合の終わりを告げる
      const call = i === 0 && sec > plan.callSec && sec < plan.callSec + 0.9;
      const p: UmpirePose = bow > 0.35 ? 'BOW' : call ? 'STRIKE' : 'STAND';
      u.userData.setPose?.(p);
      u.userData.update?.(dtSec);
    });
    const cam = closingPlacement(plan, this.o.winner, sec);
    this.camera.aspect = this.o.aspect();
    this.camera.fov = cam.fov;
    this.camera.position.set(cam.pos.x, cam.pos.y, cam.pos.z);
    this.camera.lookAt(cam.lookAt.x, cam.lookAt.y, cam.lookAt.z);
    this.camera.updateProjectionMatrix();
  }

  /** 投手どうしの立ち話。勝った側が話しかけ、負けた側がうなずいて、ひと言返す */
  private talkPose(c: Cast, sec: number): BodyPose {
    const { man, k } = c;
    const t = sec - this.plan.releaseSec;
    const mine = man.won ? t < 1.9 : t >= 2 && t < 3.2;
    c.face?.mouth(mine && speaking(t, 9));
    const nod = mine ? 0.05 * Math.sin(t * 6 + k) : 0.1 * Math.max(0, Math.sin(t * 5.2)) ** 2;
    // 勝った側は、相手の肩に左手を置いたまま話し、最後にぽんとたたく
    const tap = man.won ? 0.07 * Math.max(0, Math.sin((t - 2.2) * 12)) * (t > 2.2 && t < 3 ? 1 : 0) : 0;
    return {
      spine: 0.05, head: (man.won ? 0.05 : 0.14) + nod, r: STAND.r,
      l: man.won ? [PAT[0] + tap, PAT[1], PAT[2], PAT[3]] : STAND.l,
    };
  }

  /** 立ち止まっている選手の姿勢 */
  private stand(c: Cast, sec: number, intro: boolean, bow: number, shake: number): void {
    const { man, rig, k } = c;
    const sob = Math.max(0, Math.sin(sec * 0.9 + k)) * Math.sin(sec * 15 + k);
    if (intro) {
      if (man.role === 'P') kneel(rig, 0.62, 0.72, { spine: 0.42 + 0.03 * sob, head: 0.4, ...arms([-0.95, 0.1, 0.14, -0.25]) });
      else if (man.role === 'C') pose(rig, crouch(0.5, 0.3, { spine: 0.24, head: 0.2, r: [-0.72, 0.1, 0.1, -0.25], l: [-0.4, 0, 0.1, -0.5] }));
      else if (man.role === 'SS') kneel(rig, 0.3, 0.3, { spine: 0.3, head: 0.44, ...arms([-0.4, 0, 0.1, -0.3]) });
      else pose(rig, k % 2 ? KNEES : { ...DOWN, spine: 0.2 + 0.02 * sob });
      return;
    }
    const breath = 0.012 * Math.sin(sec * 2 + k);
    let p: BodyPose = { ...STAND, spine: breath };
    if (c.weeps) p = { ...(c.weeps === 'WIPE' ? WIPE : DOWN), spine: 0.15 + 0.025 * sob };
    else if (!man.won) p = { ...STAND, spine: 0.05 + breath, head: 0.2 };
    if (bow > 0) p = blend(p, BOW, bow);
    if (man.talks && sec > this.plan.releaseSec) p = blend(p, this.talkPose(c, sec), ease((sec - this.plan.releaseSec) / 0.5));
    if (shake > 0) {
      // 勝った側の何人かは、左手で相手の肩をたたく
      const pats = man.won && man.slot % 3 !== 0;
      p = blend(p, { spine: 0.12, head: man.won ? 0.08 : c.weeps ? 0.36 : 0.14, r: p.r, l: pats ? PAT : p.l }, shake);
    }
    pose(rig, p);
    if (shake > 0.02) {
      const at = man.at(sec);
      const rest = throwHand(rig.bones).getWorldPosition(this.hand);
      const pump = 0.035 * Math.sin((sec - man.shake.from) * (7.4 + ((man.slot * 5) % 4) * 0.9)) * shake;
      // 手首は、握った所から自分の側へ少し離れる
      const side = Math.sign(at.x);
      const goal = new THREE.Vector3(side * 0.075, SHAKE_Y_M + pump, at.z);
      reachHand(rig, rest.clone().lerp(goal, shake));
    }
  }
}
