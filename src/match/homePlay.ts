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
  sampleThrowScatter, turnToThrowSec,
  type DefenseRole,
  type FielderFullAttributes,
  type PhysicalPlayResolution,
} from '../core/fieldingPhysics';
import { coverReadySec } from '../core/baseCover';
import type { Rng } from '../core/rng';
import type { Player } from '../core/types';
import { flightTime } from '../core/pitch';
import { planRunner, planStealRunner, STEAL_WALK_LEAD_M, THROW_SPOTS, type PlayRunContext, type RunnerJump, type ThirdJump } from '../render/playDirector';
import { clampFieldPositionToWalls, FIELDER_CLEARANCE_CATCH_M, type StadiumSpec } from '../render/stadium';
import type { StealRace, TrackingStats } from './types';

type Defense = Record<DefenseRole, FielderFullAttributes>;

/** 捕ってから、走者にタッチするまで（外野からの返球／内野からの送球） */
export const TAG_SEC = { outfield: 0.12, infield: 0.1 } as const;
/** 走者がこれより早く本塁に着くと見れば、外野手は本塁へ投げない (s) */
const HOME_THROW_WINDOW_SEC = 1.3;

/** 走者が、指定の塁に着く時刻。ballSec は送球がその塁に届く時刻（近ければ滑り込む） */
export function runnerArrivesAt(ctx: PlayRunContext, p: Player, from: 1 | 2 | 3, to: 2 | 3 | 4, early: boolean, ballSec?: number, jump?: RunnerJump, late?: { goSec: number; waitM: number }): number {
  const { speed, accel, reaction } = p.abilities;
  return planRunner(
    { ...ctx, ballAtBase: ballSec === undefined ? {} : { [to]: ballSec } },
    { from, to, out: false, speed: speed ?? 50, accel: accel ?? 50, reaction: reaction ?? 50, early, jump, ...late },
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

/**
 * 投手が始動してから球が捕手に届くまでの、投げる動作の分 (s)。球の飛ぶ時間を足した「クイック」は、
 * 守備力50の投手で約1.4秒。走者を警戒すると 0.3 秒縮む
 */
const deliverySec = (pitcherFielding: number, alert: boolean): number => Math.max(0.55, 1.01 - 0.0016 * pitcherFielding - (alert ? 0.3 : 0));
/** 投手の手を離れてから本塁までの距離 (m) */
const RELEASE_TO_HOME_M = 16.8;
/**
 * 走者が、投手の始動を見て走り出すまで (s)。能力がすべて50で約0.19秒。
 * 判断力（投手のくせや間合いの読み）が高いほど始動が早く、当たり外れも小さい。度胸がないと、出足が一瞬ためらう
 */
const stealJumpSec = (reaction: number, judgment: number, guts: number, luck: number): number =>
  Math.max(0.03, 0.32 - 0.0012 * reaction - 0.0015 * judgment + 0.0012 * (50 - guts) + luck * (0.15 - 0.001 * judgment));
/** 度胸のある走者ほど、大きくリードを取る (m) */
const stealLeadM = (from: 1 | 2, guts: number): number => Math.max(0, STEAL_WALK_LEAD_M[from] + (guts - 50) * (from === 1 ? 0.012 : 0.02));
/** ウエストの球は、捕手が立って前へ出ながら捕るので、早く投げられる (s) */
const PITCH_OUT_SEC = 0.12;
/** エンドランや、フルカウントで走る走者は、投球を確かめてから出る分だけ遅い (s) */
export const SURE_START_SEC = 0.12;
/** 捕手が捕って投げるまでは、内野手がゴロを捕って投げるより少し短い。守備・反応75で約0.74秒 */
const CATCHER_EXCHANGE = 0.9;

export interface StealInput {
  runner: Player;
  from: 1 | 2;
  pitcher: Player;
  defense: Defense;
  alert: boolean;
  pitchKmh: number;
  /** 捕りにくい球か（0〜1）。体勢が崩れた分、投げるのが遅れる */
  hardPitch?: number;
  pitchOut?: boolean;
  lateSec?: number;
  /** 省くと、ばらつきのない見込みになる */
  rng?: Rng;
}

/** 盗塁の勝負。投手の始動から、走者の足と、捕手の送球のどちらが先か */
export function planSteal(i: StealInput): StealRace & { out: boolean } {
  const { speed = 50, accel = 50, reaction = 50, judgment = 50, guts = 50 } = i.runner.abilities;
  const legs = { speed, accel, reaction };
  const base = (i.from + 1) as 2 | 3;
  const vary = (w: number) => (i.rng ? i.rng.float(-w, w) : 0);
  const pitchSec = deliverySec(i.pitcher.abilities.fielding ?? 50, i.alert) + flightTime(RELEASE_TO_HOME_M, i.pitchKmh) + vary(0.07);
  const startSec = -pitchSec + stealJumpSec(reaction, judgment, guts, vary(1)) + (i.lateSec ?? 0);
  const walkM = stealLeadM(i.from, guts);
  const arriveSec = planStealRunner({ from: i.from, to: base, out: false, ...legs }, { startSec, walkM }).arriveSec;

  const c = i.defense.C;
  const m = calcFielderThrowMetrics(c);
  const spot = THROW_SPOTS[base];
  const dist = Math.hypot(STEAL_THROW_FROM.x - spot.x, STEAL_THROW_FROM.y - STEAL_CATCH_Y, STEAL_THROW_FROM.z - spot.z);
  const releaseSec = 0.03 + m.transferSec * CATCHER_EXCHANGE + (i.pitchOut ? -PITCH_OUT_SEC : 0.25 * (i.hardPitch ?? 0));
  const flightSec = calcThrowFlightTimeSec(dist, m.throwSpeedMps);
  const sc = sampleThrowScatter({
    distMeters: dist, control: c.control, guts: c.guts, arm: c.arm, pressureLevel: 0.5,
    receiverFielding: i.defense[base === 2 ? 'SS' : '3B'].fielding, rng: i.rng,
  });
  const tagSec = releaseSec + flightSec + sc.receiveDelaySec + TAG_SEC.outfield;
  return {
    startSec, arriveSec, releaseSec, flightSec, tagSec, walkM, legs,
    scatter: { sideM: sc.sideM, vertM: sc.vertM, isOneHop: sc.isOneHop, isWildError: sc.isWildError, receiveDelaySec: sc.receiveDelaySec },
    out: !sc.isWildError && tagSec < arriveSec,
  };
}
/** 捕手が盗塁を刺す球を放す位置と、塁で受ける高さ */
export const STEAL_THROW_FROM = { x: 0.1, y: 1.75, z: 0.7 } as const;
export const STEAL_CATCH_Y = 0.55;

/** 内野手が base へ投げるとき、塁で受ける野手（3D再生と同じ決め方） */
export const infieldReceiver = (thrower: DefenseRole, base: 2 | 3 | 4): DefenseRole =>
  base === 2 ? (thrower === 'SS' || thrower === '3B' ? '2B' : 'SS') : base === 3 ? (thrower === '3B' ? 'SS' : '3B') : thrower === 'C' ? 'P' : 'C';

/** 内野手が、捕ったバントを先の塁へ投げるとどうなるか。受ける野手が塁に入るまでは、投げるのを待つ */
export function planLeadThrow(
  phys: PhysicalPlayResolution, defense: Defense, stadium: StadiumSpec, base: 2 | 3 | 4, isForce: boolean,
  startOf: (role: DefenseRole) => readonly [number, number, number], rng: Rng,
): InfieldHome {
  const role = phys.primaryFielderRole;
  const attrs = defense[role];
  const receiver = infieldReceiver(role, base);
  const m = calcFielderThrowMetrics(attrs);
  const from = clampFieldPositionToWalls(phys.interceptPos.x, phys.interceptPos.z, stadium, FIELDER_CLEARANCE_CATCH_M);
  const dist = Math.hypot(from.x - THROW_SPOTS[base].x, from.z - THROW_SPOTS[base].z);
  const flight = Math.max(0.3, calcThrowFlightTimeSec(dist, m.throwSpeedMps));
  const ready = coverReadySec(receiver, startOf(receiver), defense[receiver], base);
  const [sx, , sz] = startOf(role);
  const turn = turnToThrowSec({ x: sx, z: sz }, phys.interceptPos, THROW_SPOTS[base]);
  const reach = Math.max(phys.interceptTimeSec + m.transferSec + turn + flight, ready);
  const sc = sampleThrowScatter({
    distMeters: dist, control: base === 4 ? homeThrowAim(attrs) : attrs.control, guts: attrs.guts, arm: attrs.arm, pressureLevel: 0.7,
    receiverFielding: defense[receiver].fielding, tagHome: base === 4 && !isForce, rng,
  });
  const expectSec = reach + (isForce ? 0 : TAG_SEC.infield);
  return {
    releaseSec: reach - flight, expectSec, tagSec: expectSec + sc.receiveDelaySec,
    scatter: { sideM: sc.sideM, vertM: sc.vertM, isOneHop: sc.isOneHop, isWildError: sc.isWildError, receiveDelaySec: sc.receiveDelaySec },
  };
}

/** 外野からの返球が二塁に着く時刻（塁を踏めばアウト）。逸れたら Infinity */
export function relayAtSecond(phys: PhysicalPlayResolution): number {
  const plan = phys.outfieldRelay;
  if (!plan || phys.throwReleaseSec === undefined) return Infinity;
  const last = plan.leg2Scatter ?? plan.leg1Scatter;
  if (last.isWildError) return Infinity;
  return phys.throwReleaseSec + plan.leg1FlightSec + (plan.useRelay ? plan.relayTurnSec + plan.leg2FlightSec : 0) + (last.receiveDelaySec ?? 0);
}

/** 二塁走者が、アウトの危険を冒してでも三塁を狙う幅 (s)。野手は、たいてい確実な一塁へ投げる */
const THIRD_DARE_SEC = 0.4;
/** 野手が一塁のアウトを捨てて三塁へ投げるのは、これだけ余裕を持って刺せると見たとき (s) */
const THIRD_THROW_MARGIN_SEC = 0.45;

export interface SecondRunnerPlay {
  /** 三塁へ走る */
  goes: boolean;
  /** 一塁への送球を見てから走り出す時刻と、それまで待つ塁からの距離。すぐに走るなら無い */
  late?: { goSec: number; waitM: number };
  /** 捕った野手が、三塁へ投げる */
  thrown?: { plan: InfieldHome; out: boolean };
}

/**
 * 内野ゴロで、押し出されない二塁走者が三塁へ行くか。
 * 自分が着く時刻と、捕った野手の送球が三塁に着く時刻を比べて決める。残っても、一塁へ投げた球が三塁へ返るより早ければ走る。
 */
export function planSecondOnGrounder(
  ctx: PlayRunContext, phys: PhysicalPlayResolution, defense: Defense, stadium: StadiumSpec, runner: Player, early: boolean,
  startOf: (role: DefenseRole) => readonly [number, number, number], rng: Rng,
): SecondRunnerPlay {
  const role = phys.primaryFielderRole;
  const c = { ...ctx, outcome: 'GROUNDOUT' as const };
  const jump = early ? undefined : 'LEAD' as const;
  const plan = planLeadThrow(phys, defense, stadium, 3, false, startOf, rng);
  const arrive = runnerArrivesAt(c, runner, 2, 3, early, plan.tagSec, jump);
  const misread = 0.1 + (100 - (runner.abilities.judgment ?? 50)) * 0.002;
  if (early || plan.expectSec - arrive + rng.float(-misread, misread) > -THIRD_DARE_SEC) {
    const blur = 0.1 + (100 - defense[role].judgment) * 0.002;
    const thrown = arrive - plan.expectSec + rng.float(-blur, blur) > THIRD_THROW_MARGIN_SEC;
    return { goes: true, thrown: thrown ? { plan, out: !plan.scatter.isWildError && plan.tagSec < arrive } : undefined };
  }
  const leave = phys.selfTouchLeaveSec ?? phys.throwReleaseSec;
  if (leave === undefined || phys.throwEndSec === undefined) return { goes: false };
  const first = phys.selfTouchLeaveSec !== undefined || role !== '1B' ? '1B' : phys.firstCover ?? 'P';
  const m = calcFielderThrowMetrics(defense[first]);
  const back = phys.throwEndSec + m.transferSec * CATCHER_EXCHANGE + turnToThrowSec({ x: 0, z: THROW_SPOTS[1].z }, THROW_SPOTS[1], THROW_SPOTS[3])
    + calcThrowFlightTimeSec(THROW_SPOTS[1].x - THROW_SPOTS[3].x, m.throwSpeedMps) + TAG_SEC.infield;
  // 二塁へ投げられたら、球が飛んでいる間に戻れる所までしか離れられない
  const behind = Math.hypot(phys.interceptPos.x - THROW_SPOTS[2].x, phys.interceptPos.z - THROW_SPOTS[2].z) / calcFielderThrowMetrics(defense[role]).throwSpeedMps;
  const late = { goSec: leave + 0.2, waitM: Math.min(5.5, 1.8 + 3.2 * Math.max(0, behind + TAG_SEC.infield - 0.2)) };
  const margin = back - runnerArrivesAt(c, runner, 2, 3, false, back, jump, late);
  // 刺されては元も子もないので、見込みを誤っても間に合うときだけ走る
  return margin + rng.float(-misread, misread) > 0.35 ? { goes: true, late } : { goes: false };
}

/** 飛び出した走者のいる塁へ、捕った野手が投げる。戻るより球が早ければアウト */
export function planDoubleOff(
  phys: PhysicalPlayResolution, defense: Defense, ctx: PlayRunContext, p: Player, base: 1 | 3, early: boolean, jump?: ThirdJump,
): { base: 1 | 3; releaseSec: number; flightSec: number; out: boolean } {
  const m = calcFielderThrowMetrics(defense[phys.primaryFielderRole]);
  const spot = THROW_SPOTS[base];
  const releaseSec = phys.interceptTimeSec + m.transferSec;
  const flightSec = Math.max(0.3, Math.hypot(phys.interceptPos.x - spot.x, phys.interceptPos.z - spot.z) / m.throwSpeedMps);
  const { speed, accel, reaction } = p.abilities;
  const backSec = planRunner(
    { ...ctx, outcome: 'LINEOUT', ballAtBase: { [base]: -1 } },
    { from: base, to: base, out: true, speed: speed ?? 50, accel: accel ?? 50, reaction: reaction ?? 50, early, jump },
  ).arriveSec;
  return { base, releaseSec, flightSec, out: releaseSec + flightSec < backSec };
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
