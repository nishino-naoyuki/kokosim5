/** TV中継の、緊迫の場面の寄り（投手・打者・走者の顔と、スタンドで祈る生徒） */
import * as THREE from 'three';
import type { TensionCut } from '../match/tension';
import type { Vec3Like } from './broadcastCamera';
import type { CameraPlacement } from './cameraViews';
import { createGirl, type GirlRig } from './ceremony/actors';
import { computeStadiumBoundaryMetrics, foulWallAt, type StadiumSpec } from './stadium';
import { standFloorAt } from './standShape';

/** 1カットの長さ */
export const TENSION_CUT_SEC = 1.6;

const ease = (v: number): number => {
  const u = Math.max(0, Math.min(1, v));
  return u * u * (3 - 2 * u);
};
const lerp = (a: number, b: number, w: number): number => a + (b - a) * w;

/** target から off だけ離れた所から、縦 from → to(m) までゆっくり寄る */
function push(target: Vec3Like, off: Vec3Like, from: number, to: number, u: number): CameraPlacement {
  const dist = Math.hypot(off.x, off.y, off.z);
  return {
    pos: { x: target.x + off.x, y: Math.max(0.4, target.y + off.y), z: target.z + off.z },
    lookAt: target,
    fov: (2 * Math.atan(lerp(from, to, ease(u)) / 2 / dist) * 180) / Math.PI,
  };
}

export interface TensionHeads { pitcher: Vec3Like; batter: Vec3Like; runner: Vec3Like | null; bats: 'R' | 'L' }

/** 顔の寄り。祈る生徒は PrayingFans.shot */
export function tensionShot(cut: TensionCut, h: TensionHeads, u: number): CameraPlacement {
  const low = (v: Vec3Like, dy: number): Vec3Like => ({ x: v.x, y: v.y + dy, z: v.z });
  switch (cut) {
    case 'BATTER': {
      const side = h.bats === 'R' ? 1 : -1;
      return push(low(h.batter, -0.02), { x: side * 8.4, y: -0.9, z: -7.6 }, 0.78, 0.56, u);
    }
    case 'RUNNER': {
      const r = h.runner ?? h.batter;
      const d = Math.hypot(r.x, r.z) || 1;
      // 塁の内側（本塁の方）から見る
      return push(low(r, -0.18), { x: (-r.x / d) * 9 + 2, y: -0.2, z: (-r.z / d) * 9 }, 1.35, 1.1, u);
    }
    case 'WIDE':
      // バックネット裏の高い所から、グラウンド全体へゆっくり寄る
      return push({ x: 0, y: 0.6, z: -11 }, { x: 1.6, y: 7.4, z: 28 }, 14.5, 11.5, u);
    case 'FIELDERS':
      // 遊撃手の後ろの低い所から、待ち構える背中ごしに、投手と打者を見る
      return push({ x: lerp(-7.4, -6.6, u), y: 1.35, z: -31 }, { x: -6.2, y: 0.2, z: -17 }, 4.6, 4.1, u);
    case 'PITCHER_BACK':
      return push(low(h.pitcher, -0.3), { x: 2.6, y: 0.1, z: -10 }, 1.9, 1.5, u);
    default:
      return push(low(h.pitcher, -0.05), { x: -3.6, y: -0.35, z: 10.5 }, 0.8, 0.56, u);
  }
}

/** 画面を左右に割るときの、右半分（打者）。左半分は投手 */
export function duelShot(who: 'PITCHER' | 'BATTER', h: TensionHeads, u: number): CameraPlacement {
  const v = who === 'PITCHER' ? h.pitcher : h.batter;
  // 上の選手の札に顔が隠れないよう、顔を画面の真ん中に置く
  const at = { x: v.x, y: v.y + 0.12, z: v.z };
  return who === 'PITCHER' ? push(at, { x: -3.6, y: -0.35, z: 10.5 }, 1.45, 1.2, u) : push(at, { x: (h.bats === 'R' ? 1 : -1) * 8.4, y: -0.7, z: -7.6 }, 1.45, 1.2, u);
}

/** 三振のあとの、打者・投手の上半身の寄り */
export function strikeoutShot(who: 'BATTER' | 'PITCHER', head: Vec3Like, bats: 'R' | 'L', u: number): CameraPlacement {
  const at = { x: head.x, y: head.y - 0.36, z: head.z };
  return who === 'BATTER' ? push(at, { x: (bats === 'R' ? 1 : -1) * 6.4, y: -0.2, z: -8.6 }, 1.95, 1.6, u) : push(at, { x: -3.2, y: -0.1, z: 10.5 }, 2.0, 1.65, u);
}

/** アルプス席の最前列で、手を組んで祈る生徒たち。後ろには、いつもの観客が写る */
export class PrayingFans {
  readonly group = new THREE.Group();
  private readonly girls: GirlRig[];
  private yaw = 0;

  /** 祈る場所のない球場（学校のグラウンド）では null */
  static spotOf(spec: StadiumSpec, side: -1 | 1): (Vec3Like & { yaw: number }) | null {
    if (spec.isSchoolGround) return null;
    const bm = computeStadiumBoundaryMetrics(spec);
    const end = side < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS;
    const s = Math.min(70, end * 0.72);
    const at = (off: number) => ({ x: (side * (s + off)) / Math.SQRT2, z: (off - s) / Math.SQRT2 });
    const wall = foulWallAt(bm, side, s);
    const seat = at(wall + 1.5);
    const floor = standFloorAt(spec, 'SIDE', seat.x, seat.z) ?? 1.4;
    return { ...at(wall - 0.7), y: Math.max(0.9, floor - 0.1), yaw: side < 0 ? Math.PI / 4 : -Math.PI / 4 };
  }

  constructor() {
    const looks: [string, boolean][] = [['#2a2024', false], ['#1d1a1e', false], ['#33261f', true], ['#241d22', false], ['#1f1c20', true], ['#38291f', false], ['#1a181c', true]];
    this.girls = looks.map(([hair, short], i) => {
      const g = createGirl({ hat: false, skirt: '#23305a', top: '#fbfbfb', hair, vest: false, praying: true, short, ribbon: short ? undefined : '#9f1d2c' });
      const back = i >= 3;
      g.group.position.set(back ? (i - 4.5) * 0.56 : (i - 1) * 0.58, back ? 0.2 : 0, back ? -0.72 : 0);
      g.group.scale.setScalar(short ? 1.06 : 0.97 + (i % 3) * 0.02);
      g.group.rotation.y = -0.12 * (i % 3 - 1);
      g.pose(null, 0);
      this.group.add(g.group);
      return g;
    });
    this.group.visible = false;
  }

  place(at: Vec3Like & { yaw: number }): void {
    this.group.position.set(at.x, at.y, at.z);
    // グラウンド（本塁とマウンドの間）を見る
    this.yaw = Math.atan2(-at.x, -9 - at.z);
    this.group.rotation.y = this.yaw;
  }

  update(t: number): void {
    this.girls.forEach((g, i) => g.pray(Math.sin(t * 1.5 + i * 1.7), 0.5 + 0.5 * Math.sin(t * 0.9 + i * 2.3)));
  }

  shot(u: number): CameraPlacement {
    const { x, y, z } = this.group.position;
    const a = this.yaw + 0.14;
    return push({ x, y: y + 1.32, z }, { x: Math.sin(a) * 9, y: -0.5, z: Math.cos(a) * 9 }, 0.92, 0.66, u);
  }

  dispose(): void {
    this.girls.forEach((g) => g.dispose());
  }
}
