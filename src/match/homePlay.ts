/**
 * 走者の判断とバックホーム。
 *
 * 走者は「打球の処理と返球に何秒かかりそうか」と「自分が何秒で着くか」を比べて、次の塁を狙うか決める。
 * 守る側は、際どければ本塁へ投げる。セーフかアウトかは、球と走者のどちらが先に着くかだけで決まる。
 * 走者の時刻は、3D再生と同じ planRunner で求める（見た目と判定をずらさない）。
 */
import {
  calcFielderThrowMetrics,
  calcThrowFlightTimeSec,
  homeThrowAim,
  planOutfieldReturnThrow,
  sampleThrowScatter,
  type DefenseRole,
  type FielderFullAttributes,
  type PhysicalPlayResolution,
} from '../core/fieldingPhysics';
import type { Rng } from '../core/rng';
import type { Player } from '../core/types';
import { planRunner, THROW_SPOTS, type PlayRunContext, type ThirdJump } from '../render/playDirector';
import { clampFieldPositionToWalls, FIELDER_CLEARANCE_CATCH_M, type StadiumSpec } from '../render/stadium';
import type { TrackingStats } from './types';

type Defense = Record<DefenseRole, FielderFullAttributes>;

/** 捕ってから、走者にタッチするまで（外野からの返球／内野からの送球） */
export const TAG_SEC = { outfield: 0.12, infield: 0.1 } as const;
/** 走者がこれより早く本塁に着くと見れば、外野手は本塁へ投げない (s) */
const HOME_THROW_WINDOW_SEC = 1.3;

/** 走者が、指定の塁に着く時刻。ballSec は送球がその塁に届く時刻（近ければ滑り込む） */
export function runnerArrivesAt(ctx: PlayRunContext, p: Player, from: 1 | 2 | 3, to: 2 | 3 | 4, early: boolean, ballSec?: number, jump?: ThirdJump): number {
  const { speed, accel, reaction } = p.abilities;
  return planRunner(
    { ...ctx, ballAtBase: ballSec === undefined ? {} : { [to]: ballSec } },
    { from, to, out: false, speed: speed ?? 50, accel: accel ?? 50, reaction: reaction ?? 50, early, jump },
  ).arriveSec;
}

export interface OutfieldHome {
  homeThrow: NonNullable<TrackingStats['homeThrow']>;
  /** ふつうに送球がつながれば、タッチできる時刻（走者とコーチの読み） */
  expectSec: number;
  /** 実際にタッチできる時刻 */
  tagSec: number;
  wild: boolean;
}

/** 外野手が捕った球を、本塁へ返すとどうなるか */
export function planOutfieldHome(phys: PhysicalPlayResolution, defense: Defense, transferSec: number, isDeepChase: boolean, rng: Rng): OutfieldHome {
  const role = phys.primaryFielderRole;
  const { totalThrowAndRelaySec: total, ...plan } = planOutfieldReturnThrow({
    retPos: phys.interceptPos,
    targetBasePos: { x: 0, y: 1.0, z: 0.2 },
    ofRole: role,
    ofAttrs: defense[role],
    relaySSAttrs: defense.SS,
    relay2BAttrs: defense['2B'],
    receiverFielding: defense.C.fielding,
    isDeepChase,
    pressureLevel: 0.78,
    tagHome: true,
    rng,
  });
  const flight = plan.leg1FlightSec + (plan.useRelay ? plan.relayTurnSec + plan.leg2FlightSec : 0);
  const last = plan.useRelay && plan.leg2Scatter ? plan.leg2Scatter : plan.leg1Scatter;
  last.receiveDelaySec = Math.max(0, total - flight - (plan.useRelay ? 0.16 : 0.18));
  const expectSec = phys.interceptTimeSec + transferSec + flight + TAG_SEC.outfield;
  return { homeThrow: { transferSec, plan }, expectSec, tagSec: expectSec + last.receiveDelaySec, wild: last.isWildError };
}

/** 本塁へ突っ込むか。marginSec は、走者のほうが先に着くと見込む秒数（負なら送球が先） */
export function sendsHome(marginSec: number, outs: number, from: 1 | 2 | 3, rng: Rng): boolean {
  // 二死なら、際どくても回す（次の打者が打つのを待つより、突っ込むほうが点になる）
  const dare = outs === 2 ? (from === 1 ? 0.5 : 0.75) : outs === 1 ? 0.4 : 0.2;
  return marginSec + rng.float(-0.28, 0.28) > -dare;
}

/** 走者の生還に対し、外野手が本塁へ投げるか。間に合わないと見れば、二塁へ返して打者を止める */
export const throwsHome = (marginSec: number): boolean => marginSec < HOME_THROW_WINDOW_SEC;

/** 一塁走者が、単打で三塁まで行けるか。三塁でのアウトは割に合わないので、余裕があるときだけ */
export function takesThird(ctx: PlayRunContext, phys: PhysicalPlayResolution, defense: Defense, p: Player, early: boolean, throwGoesHome: boolean, rng: Rng): boolean {
  if (phys.throwReleaseSec === undefined) return false;
  const role = phys.primaryFielderRole;
  const ball = phys.throwReleaseSec + planOutfieldReturnThrow({
    retPos: phys.interceptPos, targetBasePos: THROW_SPOTS[3], ofRole: role, ofAttrs: defense[role],
    relaySSAttrs: defense.SS, relay2BAttrs: defense['2B'], receiverFielding: 50, isDeepChase: Boolean(phys.isDeepChase), pressureLevel: 0.5,
  }).totalThrowAndRelaySec;
  // 本塁へ投げている間は、三塁へは投げられない
  const margin = ball + (throwGoesHome ? 1.6 : 0) - runnerArrivesAt(ctx, p, 1, 3, early);
  return margin + rng.float(-0.2, 0.2) > 0.1;
}

export interface InfieldHome {
  releaseSec: number;
  expectSec: number;
  tagSec: number;
  scatter: NonNullable<TrackingStats['throwScatter']>;
}

/** 内野手が、捕ったゴロを本塁へ投げるとどうなるか */
export function planInfieldHome(phys: PhysicalPlayResolution, defense: Defense, stadium: StadiumSpec, isForce: boolean, rng: Rng): InfieldHome {
  const attrs = defense[phys.primaryFielderRole];
  const m = calcFielderThrowMetrics(attrs);
  const from = clampFieldPositionToWalls(phys.interceptPos.x, phys.interceptPos.z, stadium, FIELDER_CLEARANCE_CATCH_M);
  const dist = Math.hypot(from.x - THROW_SPOTS[4].x, from.z - THROW_SPOTS[4].z);
  const releaseSec = phys.interceptTimeSec + m.transferSec;
  const sc = sampleThrowScatter({
    distMeters: dist, control: homeThrowAim(attrs), guts: attrs.guts, arm: attrs.arm, pressureLevel: 0.85, receiverFielding: defense.C.fielding, tagHome: !isForce, rng,
  });
  const expectSec = releaseSec + Math.max(0.3, calcThrowFlightTimeSec(dist, m.throwSpeedMps)) + (isForce ? 0 : TAG_SEC.infield);
  return {
    releaseSec, expectSec, tagSec: expectSec + sc.receiveDelaySec,
    scatter: { sideM: sc.sideM, vertM: sc.vertM, isOneHop: sc.isOneHop, isWildError: sc.isWildError, receiveDelaySec: sc.receiveDelaySec },
  };
}
