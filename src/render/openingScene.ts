import type { PlayerFace } from './playerHead';
import * as THREE from 'three';
import type { Vec3Like } from './broadcastCamera';
import type { CameraPlacement } from './cameraViews';
import { createFielderAssetPool, type AnimatedFielder3D, type FielderAssetPool } from './fielderRig';
import type { PlayerStyleOptions, UmpirePose } from './matchPlayers';
import { bowAmount, planOpening, UMPIRE_ROLES, waitingRow, type OpeningActor, type OpeningPlan, type Side } from './openingPlan';
import { MOUND_DISTANCE, type StadiumSpec } from './stadium';
import { startTour, tourPlacement } from './stadiumTour';

/** 先攻（三塁側のベンチ）と後攻（一塁側のベンチ）のユニフォーム */
export type OpeningTeams = Record<'A' | 'B', PlayerStyleOptions>;
export type RoleFaces = Partial<Record<string, PlayerFace>>;
export type DefenseFaces = Record<'A' | 'B', RoleFaces>;

export interface OpeningHooks {
  /** 上空の場面が終わり、挨拶の場面に入った */
  onCeremony: () => void;
  /** 正面から整列を写し始めた */
  onLineUp: () => void;
  /** 礼を始めた */
  onBow: () => void;
  /** 開始の場面がすべて終わった（試合の画面に戻したあとに呼ぶ） */
  onEnd: () => void;
}

export interface OpeningSceneOptions extends OpeningHooks {
  scene: THREE.Scene;
  spec: StadiumSpec;
  teams: OpeningTeams;
  /** 守備位置ごとの選手の顔 */
  faces: DefenseFaces;
  /** 球審・一塁・二塁・三塁の順 */
  umpires: THREE.Group[];
  /** 挨拶の場面も見せるか */
  ceremony: boolean;
  /** 上空の場面を短く見せるか（高速） */
  quick: boolean;
  backstopM: number;
  aspect: () => number;
  /** ベンチの前の柵の扉を開く（0〜1） */
  setGates: (open: number) => void;
}

/** 球場を上空から見せる秒数。挨拶を省くとき（高速）は短くする */
export const SPLASH_SEC = 7;
export const SPLASH_SHORT_SEC = 3.5;
/** 見どころのある球場で、初めに見どころを映す秒数と、そこから上空の眺めへ移る秒数。上空を見せる時間が減らないよう、紹介を2秒延ばす */
const FEATURE_SEC = 3.5;
const FEATURE_GLIDE_SEC = 2;
const FEATURE_EXTRA_SEC = 2;

export const splashSec = (spec: StadiumSpec, full: boolean): number =>
  full ? SPLASH_SEC + (spec.feature ? FEATURE_EXTRA_SEC : 0) : SPLASH_SHORT_SEC;

const ease = (v: number): number => {
  const c = Math.max(0, Math.min(1, v));
  return c * c * (3 - 2 * c);
};
const mix = (a: number, b: number, w: number): number => a + (b - a) * w;

/** マウンドの盛り上がりに合わせた足元の高さ */
function groundY(x: number, z: number): number {
  const r = Math.hypot(x, z + MOUND_DISTANCE);
  return 0.02 + 0.23 * Math.max(0, Math.min(1, (3.4 - r) / 0.7));
}

/** 上空のカメラ。球場のまわりをゆっくり回りながら、少しずつ近づく */
export function splashPlacement(spec: StadiumSpec, sec: number, aspect: number): CameraPlacement {
  const s = startTour(spec, 'AIR', aspect);
  const dist = s.dist * (1 - 0.018 * sec);
  const p = tourPlacement(spec, { ...s, yaw: s.yaw - 0.3 + sec * 0.075, dist }, aspect);
  // 画面の下に校名の帯が重なるので、球場を上に寄せて写す
  const air = { ...p, lookAt: { ...p.lookAt, y: p.lookAt.y - dist * 0.11 } };
  const w = ease((sec - FEATURE_SEC) / FEATURE_GLIDE_SEC);
  if (!spec.feature || w >= 1) return air;
  // 見どころへゆっくり寄ってから、向きを変えながら上空へ引く
  const f = tourPlacement(spec, startTour(spec, 'FEATURE', aspect), aspect);
  const between = (a: Vec3Like, b: Vec3Like): Vec3Like => ({ x: mix(a.x, b.x, w), y: mix(a.y, b.y, w), z: mix(a.z, b.z, w) });
  const aimAt = (q: CameraPlacement): Vec3Like => {
    const v = { x: q.lookAt.x - q.pos.x, y: q.lookAt.y - q.pos.y, z: q.lookAt.z - q.pos.z };
    const len = Math.hypot(v.x, v.y, v.z);
    return { x: v.x / len, y: v.y / len, z: v.z / len };
  };
  const pos = between(f.pos, air.pos);
  const dir = between(aimAt(f), aimAt(air));
  return { pos, lookAt: { x: pos.x + dir.x * 100, y: pos.y + dir.y * 100, z: pos.z + dir.z * 100 }, fov: mix(f.fov * (1 - 0.02 * Math.min(sec, FEATURE_SEC)), air.fov, w) };
}

/** 正面から整列を写し始める時刻。校名の帯も、ここから出す */
export const frontSec = (plan: OpeningPlan): number => plan.linedUpSec - 0.9;

/** 挨拶の場面のカメラ。待つ列 → 走り出す列を正面から → 両校が本塁へ集まる全景 → 整列の正面 → 守備位置へ散る場面 */
export function ceremonyPlacement(plan: OpeningPlan, spec: StadiumSpec, backstopM: number, sec: number): CameraPlacement {
  const { dashSec: dash, leaveSec, endSec } = plan;
  const front = frontSec(plan);
  const head = (side: Side, i: number) => waitingRow(spec, side)[i];
  if (sec < dash - 0.1) {
    // 自校の列を端からなめて、奥まで写す
    const w = sec / dash;
    const [first, last] = [head(1, 0), head(1, 8)];
    const [ux, uz] = [(last.x - first.x) / 8.4, (last.z - first.z) / 8.4];
    const from = mix(-2.6, -1.7, w);
    return { pos: { x: first.x + ux * from - 1.5, y: 1.35, z: first.z + uz * from - 1.1 }, lookAt: { x: first.x + ux * 3, y: 1.12, z: first.z + uz * 3 }, fov: 38 };
  }
  if (sec < dash + 1.15) {
    // 相手の列が、いっせいにこちらへ走ってくる
    const mid = head(-1, 4);
    const w = sec - dash;
    return { pos: { x: mid.x * 0.6, y: 0.7, z: mid.z * 0.6 + 0.8 }, lookAt: { x: mid.x, y: 1.05 + 0.1 * w, z: mid.z }, fov: 46 };
  }
  if (sec < front) {
    const w = (sec - dash - 1.15) / (front - dash - 1.15);
    return { pos: { x: 0, y: 9 - w, z: -31 + 3 * w }, lookAt: { x: 0, y: 0, z: -3 }, fov: 38 };
  }
  if (sec < leaveSec) {
    const w = ease((sec - front) / (leaveSec - front));
    return { pos: { x: mix(0.8, 0.2, w), y: mix(3.9, 3.5, w), z: mix(-15.5, -13.2, w) }, lookAt: { x: 0, y: -0.35, z: -2.6 }, fov: 38 };
  }
  const w = (sec - leaveSec) / (endSec - leaveSec);
  return { pos: { x: 0, y: 8.5 + w, z: Math.min(13.5, backstopM - 1.2) }, lookAt: { x: 0, y: 0.4, z: mix(-9, -17, ease(w)) }, fov: 50 };
}

interface Cast {
  actor: OpeningActor;
  rig: AnimatedFielder3D;
  yaw: number | null;
}

/** 試合開始の場面。選手は自分で作り、審判は試合の審判を借りる */
export class OpeningScene {
  readonly camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.3, 1200);
  private phase: 'SPLASH' | 'CEREMONY' | 'DONE' = 'SPLASH';
  private sec = 0;
  private lined = false;
  private bowed = false;
  private readonly plan: OpeningPlan;
  private readonly pools: FielderAssetPool[] = [];
  private readonly cast: Cast[] = [];
  private readonly umpireYaw: (number | null)[];

  constructor(private readonly o: OpeningSceneOptions) {
    this.plan = planOpening(o.spec, 'B');
    this.umpireYaw = o.umpires.map(() => null);
    if (o.ceremony) {
      const pools = { A: createFielderAssetPool(o.teams.A), B: createFielderAssetPool(o.teams.B) };
      this.pools.push(pools.A, pools.B);
      for (const actor of this.plan.actors) {
        if (!actor.team) continue;
        // 背番号は守備位置の番号。練習試合では jerseyNumber が 0 で、付けない
        // 防具を着けて出るのは、これから守る捕手だけ
        const face = o.faces[actor.team][actor.role];
        const rig = actor.team === 'A' && actor.role === 'C' ? pools.A.createFielder('BENCH', o.teams.A.jerseyNumber ?? 2, face) : pools[actor.team].createFielder(actor.role, o.teams[actor.team].jerseyNumber, face);
        rig.group.visible = false;
        o.scene.add(rig.group);
        this.cast.push({ actor, rig, yaw: null });
      }
    }
    this.aim(splashPlacement(o.spec, 0, o.aspect()));
  }

  get showsUmpires(): boolean {
    return this.phase === 'CEREMONY';
  }

  update(dtSec: number): void {
    if (this.phase === 'DONE') return;
    this.sec += dtSec;
    if (this.phase === 'SPLASH') {
      this.aim(splashPlacement(this.o.spec, this.sec, this.o.aspect()));
      if (this.sec >= splashSec(this.o.spec, !this.o.quick)) this.next();
      return;
    }
    if (this.sec >= this.plan.endSec) {
      this.finish();
      return;
    }
    this.play(dtSec);
    if (!this.lined && this.sec >= frontSec(this.plan)) {
      this.lined = true;
      this.o.onLineUp();
    }
    if (!this.bowed && this.sec >= this.plan.bowSec) {
      this.bowed = true;
      this.o.onBow();
    }
  }

  /** 次の場面へ進む */
  next(): void {
    if (this.phase !== 'SPLASH' || !this.o.ceremony) {
      this.finish();
      return;
    }
    this.phase = 'CEREMONY';
    this.sec = 0;
    this.o.setGates(1);
    for (const c of this.cast) c.rig.group.visible = true;
    for (const u of this.o.umpires) u.userData.resetPose?.();
    this.play(0);
    this.o.onCeremony();
  }

  finish(): void {
    if (this.phase === 'DONE') return;
    this.phase = 'DONE';
    this.o.onEnd();
  }

  dispose(): void {
    this.phase = 'DONE';
    this.o.setGates(0);
    for (const c of this.cast) this.o.scene.remove(c.rig.group);
    this.cast.length = 0;
    for (const p of this.pools) p.dispose();
    this.pools.length = 0;
  }

  private aim(p: CameraPlacement): void {
    this.camera.aspect = this.o.aspect();
    this.camera.fov = p.fov;
    this.camera.position.set(p.pos.x, p.pos.y, p.pos.z);
    this.camera.lookAt(p.lookAt.x, p.lookAt.y, p.lookAt.z);
    this.camera.updateProjectionMatrix();
  }

  private play(dtSec: number): void {
    const { plan, sec } = this;
    const bow = bowAmount(plan, sec);
    /** 体の向きは、急に変えずに回す */
    const turn = (cur: number | null, x: number, z: number): number => {
      const want = Math.atan2(x, z);
      if (cur === null) return want;
      return cur + Math.atan2(Math.sin(want - cur), Math.cos(want - cur)) * (1 - Math.exp(-dtSec * 11));
    };
    this.cast.forEach((c, i) => {
      const m = c.actor.sample(sec);
      c.yaw = turn(c.yaw, m.dirX, m.dirZ);
      c.rig.group.position.set(m.x, groundY(m.x, m.z), m.z);
      c.rig.group.rotation.y = c.yaw;
      if (m.speedMps > 0.25) c.rig.setMotion({ mode: 'SPRINT', speedMps: m.speedMps, dtSec });
      else if (sec < c.actor.startSec) c.rig.setMotion({ mode: 'READY', cycleRad: sec * 3 + i, dtSec });
      else if (sec < plan.leaveSec) c.rig.setMotion({ mode: 'BOW', actionP: bow, dtSec });
      else c.rig.setMotion({ mode: 'RELAX', cycleRad: sec * 1.9 + i, dtSec });
    });
    this.o.umpires.forEach((u, i) => {
      const m = plan.actors.find((a) => a.role === UMPIRE_ROLES[i])!.sample(sec);
      const yaw = turn(this.umpireYaw[i], m.dirX, m.dirZ);
      this.umpireYaw[i] = yaw;
      u.position.set(m.x, groundY(m.x, m.z), m.z);
      u.rotation.set(0, yaw, 0);
      const pose: UmpirePose = m.speedMps > 0.6 ? 'RUN' : bow > 0.35 ? 'BOW' : 'STAND';
      u.userData.setPose?.(pose);
      u.userData.update?.(dtSec);
    });
    this.aim(ceremonyPlacement(plan, this.o.spec, this.o.backstopM, sec));
  }
}
