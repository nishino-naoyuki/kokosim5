/**
 * 塁に入る野手の時刻。判定（fieldingPhysics.ts）と描画（match3d.ts）が同じ式を使い、
 * 「だれも塁を踏んでいないのにアウト」が起きないようにする。
 */
import { planSprint, THROW_SPOTS } from '../render/playDirector';
import { buildFielderMoveProfile, type FielderRunAttributes } from './abilities';

/** 送球が間に合わないと見たとき、塁へ急ぐ野手が縮められる時間の割合 */
export const COVER_HURRY = 1.18;
/** 塁に入ってから、送球を受けられるまでの構え */
export const COVER_SET_SEC = 0.08;
/** 自分で塁を踏みに行くとき、捕ってから走り出すまで */
export const SELF_PICKUP_SEC = 0.3;
/** 横っ飛びに近い捕り方をしたとき、起き上がる分 */
export const SELF_GET_UP_SEC = 0.55;

interface Spot { x: number; z: number }

/** 投手は投げ終わりの体勢から立ち直ってから動く */
export const coverReactSec = (role: string, tReact: number): number => (role === 'P' ? Math.max(0.55, tReact) : tReact);

/** 定位置から塁へ入り、送球を受けられるようになる最も早い時刻（インパクトからの秒） */
export function coverReadySec(role: string, start: readonly [number, number, number], attrs: FielderRunAttributes, base: 1 | 2 | 3 | 4): number {
  const profile = buildFielderMoveProfile(attrs, 1, false);
  const spot = THROW_SPOTS[base];
  const dist = Math.hypot(start[0] - spot.x, start[2] - spot.z);
  const run = dist > 0.1 ? planSprint(dist, { ...profile, tReact: 0 }, 'STOP').arriveSec / COVER_HURRY : 0;
  return coverReactSec(role, profile.tReact) + run + COVER_SET_SEC;
}

/** 一塁手が捕ったとき、代わりに一塁へ入る人。投手が基本で、二塁手のほうがはっきり早ければ二塁手 */
export function pickFirstBaseCover(
  startOf: (role: 'P' | '2B') => readonly [number, number, number],
  attrsOf: (role: 'P' | '2B') => FielderRunAttributes,
): { role: 'P' | '2B'; readySec: number } {
  const p = coverReadySec('P', startOf('P'), attrsOf('P'), 1);
  const second = coverReadySec('2B', startOf('2B'), attrsOf('2B'), 1);
  return second < p - 0.15 ? { role: '2B', readySec: second } : { role: 'P', readySec: p };
}

/** 一塁手が捕って、自分で一塁を踏むまでの秒数（捕った時から）。走り出しは leaveSec */
export function selfTouchFirst(start: Spot, caught: Spot, attrs: FielderRunAttributes): { leaveSec: number; touchSec: number } {
  const spot = THROW_SPOTS[1];
  const moved = Math.hypot(caught.x - start.x, caught.z - start.z);
  const r = Math.hypot(start.x, start.z) || 1;
  const lateral = moved > 0.01 ? Math.abs((caught.x - start.x) * -start.z + (caught.z - start.z) * start.x) / (moved * r) : 0;
  const leaveSec = SELF_PICKUP_SEC + (moved > 4.6 && lateral > 0.72 ? SELF_GET_UP_SEC : 0);
  // 捕る時の体は、球より少し外にある
  const dist = Math.hypot(caught.x - spot.x, caught.z - spot.z) + 0.4;
  const profile = buildFielderMoveProfile(attrs, 0.95, true);
  return { leaveSec, touchSec: leaveSec + planSprint(dist, { ...profile, tReact: 0 }, 'STOP').arriveSec };
}
