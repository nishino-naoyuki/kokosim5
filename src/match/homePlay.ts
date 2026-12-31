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
import { clamp, Rng } from '../core/rng';
import type { Player } from '../core/types';
import { quickSec, stealStartSec } from '../core/traits';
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

/** 外野手の、本塁（または base の塁）への送球 */
export interface OutfieldHome {
  homeThrow: NonNullable<TrackingStats['homeThrow']>;
  /** ふつうに送球がつながれば、タッチできる時刻（走者とコーチの読み） */
  expectSec: number;
  /** 実際にタッチできる時刻 */
  tagSec: number;
  wild: boolean;
}

/** 外野手が捕った球を、本塁（または base の塁）へ返すとどうなるか */
export function planOutfieldHome(
  phys: Pick<PhysicalPlayResolution, 'primaryFielderRole' | 'interceptPos' | 'interceptTimeSec'>, defense: Defense, transferSec: number, isDeepChase: boolean, rng: Rng, base: 2 | 3 | 4 = 4,
): OutfieldHome {
  const role = phys.primaryFielderRole;
  const { totalThrowAndRelaySec: total, ...plan } = planOutfieldReturnThrow({
    retPos: phys.interceptPos,
    targetBasePos: base === 4 ? { x: 0, y: 1.0, z: 0.2 } : THROW_SPOTS[base],
    ofRole: role,
    ofAttrs: defense[role],
    relaySSAttrs: defense.SS,
    relay2BAttrs: defense['2B'],
    receiverFielding: defense[base === 4 ? 'C' : base === 3 ? '3B' : 'SS'].fielding,
    isDeepChase,
    pressureLevel: base === 4 ? 0.78 : 0.6,
    tagHome: base === 4,
    rng,
  });
  const flight = plan.leg1FlightSec + (plan.useRelay ? plan.relayTurnSec + plan.leg2FlightSec : 0);
  const last = plan.useRelay && plan.leg2Scatter ? plan.leg2Scatter : plan.leg1Scatter;
  last.receiveDelaySec = Math.max(0, total - flight - (plan.useRelay ? 0.16 : 0.18));
  const expectSec = phys.interceptTimeSec + transferSec + flight + TAG_SEC.outfield;
  return { homeThrow: base === 4 ? { transferSec, plan } : { transferSec, plan, base }, expectSec, tagSec: expectSec + last.receiveDelaySec, wild: last.isWildError };
}

/** 本塁へ突っ込むか。marginSec は、走者のほうが先に着くと見込む秒数（負なら送球が先）。thrower は投げてくる外野手 */
export function sendsHome(marginSec: number, outs: number, from: 1 | 2 | 3, rng: Rng, thrower?: Pick<FielderFullAttributes, 'arm' | 'fielding'>): boolean {
  // 二死なら、際どくても回す（次の打者が打つのを待つより、突っ込むほうが点になる）
  // 無死・一死なら、三塁に止まっても次の打者で還れる。長打で一塁から還るときは、なおさら無理をしない
  const dare = outs === 2 ? (from === 1 ? 0.35 : 0.6) : from === 1 ? outs * 0.15 - 0.2 : from === 2 ? outs * 0.2 : outs === 1 ? 0.4 : 0.2;
  // 送球が先でも回すのは、返球が乱れるのを当てにしてのこと。肩も守備もよい外野手には通じない
  const sloppy = dare > 0 && thrower ? clamp((85 - (thrower.arm + thrower.fielding) / 2) / 35, 0.2, 1) : 1;
  return marginSec + rng.float(-0.28, 0.28) > -dare * sloppy;
}

/** 走者の生還に対し、外野手が本塁へ投げるか。間に合わないと見れば、二塁へ返して打者を止める */
export const throwsHome = (marginSec: number): boolean => marginSec < HOME_THROW_WINDOW_SEC;

/** 三塁で刺されると痛い分の、余裕の見方 (s)。一死なら三塁に行けば犠飛やゴロで還れるので、いちばん思いきって狙う */
const THIRD_NEED_SEC = [0.1, -0.05, 0.15] as const;
/** タッチアップで求める余裕。無理をして刺されると、2つ目のアウトになる。一塁からは得るものが小さいので、なおさら (s) */
const TAG_NEED_SEC = { 3: 0.4, 2: 1 } as const;
/** 走者がこれより早くその塁に着くと見れば、外野手はそこへ投げない (s) */
const THIRD_THROW_WINDOW_SEC = 0.75;
/** 本塁へ投げた球を、ほかの塁へ投げ直すまでの分 (s) */
const HOME_THROW_COVER_SEC = 1.6;

export interface NextBaseTry {
  goes: boolean;
  /** 外野手がその塁へ投げた */
  thrown?: OutfieldHome;
  out: boolean;
  /** その塁に着く（タッチされる）時刻 */
  arriveSec: number;
}

/**
 * 後ろの走者が、外野からの返球より先に次の塁（to）へ行けるか（単打で三塁を狙う一塁走者と、飛球でタッチアップする一・二塁走者）。
 * 行くかどうかは見込みだけで決め、外野手がそこへ投げれば、実際に着いた時刻でアウトかセーフかが決まる。
 */
export function tryNextBase(i: {
  ctx: PlayRunContext; phys: PhysicalPlayResolution; defense: Defense; runner: Player; from: 1 | 2; to: 2 | 3; early: boolean; jump?: RunnerJump;
  transferSec: number; isDeepChase: boolean;
  /** 前の走者を刺しに、本塁へ投げている */
  throwGoesHome: boolean;
  rng: Rng;
}): NextBaseTry {
  const { ctx, phys, runner, from, to, rng } = i;
  const ball = planOutfieldHome(phys, i.defense, i.transferSec, i.isDeepChase, rng, to);
  const arriveSec = runnerArrivesAt(ctx, runner, from, to, i.early, ball.expectSec, i.jump);
  const misread = 0.1 + (100 - (runner.abilities.judgment ?? 50)) * 0.003;
  const margin = ball.expectSec - arriveSec;
  const need = ctx.outcome === 'FLYOUT' ? TAG_NEED_SEC[to] : THIRD_NEED_SEC[Math.min(2, ctx.outsBefore)];
  if (margin + (i.throwGoesHome ? HOME_THROW_COVER_SEC : 0) + rng.float(-misread, misread) <= need) return { goes: false, out: false, arriveSec };
  if (i.throwGoesHome || margin > THIRD_THROW_WINDOW_SEC) return { goes: true, out: false, arriveSec };
  const out = !ball.wild && ball.tagSec < arriveSec;
  return { goes: true, thrown: ball, out, arriveSec: out ? ball.tagSec : arriveSec };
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
 * 走者が、投手の始動を見て走り出すまで (s)。能力がすべて50で約0.26秒。
 * 見てから動くだけなら0.3秒ほどかかるので、くせを読んだ分だけ早い。
 * 判断力（投手のくせや間合いの読み）が高いほど始動が早く、当たり外れも小さい。度胸がないと、出足が一瞬ためらう
 */
const stealJumpSec = (reaction: number, judgment: number, guts: number, luck: number): number =>
  Math.max(0.08, 0.395 - 0.0012 * reaction - 0.0015 * judgment + 0.0012 * (50 - guts) + luck * (0.15 - 0.001 * judgment));
/** 度胸のある走者ほど、大きくリードを取る (m) */
const stealLeadM = (from: 1 | 2, guts: number): number => Math.max(0, STEAL_WALK_LEAD_M[from] + (guts - 50) * (from === 1 ? 0.012 : 0.02));
/** ウエストの球は、捕手が立って前へ出ながら捕るので、早く投げられる (s) */
const PITCH_OUT_SEC = 0.12;
/** エンドランや、フルカウントで走る走者は、投球を確かめてから出る分だけ遅い (s) */
export const SURE_START_SEC = 0.12;
/** 捕手が捕って投げるまでは、内野手がゴロを捕って投げるより少し短い。守備・反応75で約0.74秒 */
const CATCHER_EXCHANGE = 0.9;
/**
 * 盗塁を刺すときに、捕ってから放すまで (s)。投げる構えで捕って足を運びながら放すので、ふつうの送球より短い。
 * 守備・反応45で約0.83秒（ふつうの肩なら二塁まで約2.25秒）、75で約0.73秒（肩80なら約1.9秒）
 */
const stealReleaseSec = (transferSec: number): number => 0.315 + 0.5 * transferSec;
/** 塁の上で受けてから走者に触れるまで。球が1mそれるごとに、これだけ長くかかる (s) */
const STEAL_TAG_REACH_SEC = 0.12;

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

/** 盗塁を刺す送球のずれ。正確さは、本塁への送球と同じく守備のうまさが主（制球は投手の能力なので、捕手は低い） */
function stealScatter(defense: Defense, base: 2 | 3, distMeters: number, rng?: Rng) {
  const sc = sampleThrowScatter({
    distMeters, control: homeThrowAim(defense.C), guts: defense.C.guts, arm: defense.C.arm, pressureLevel: 0.5,
    receiverFielding: defense[base === 2 ? 'SS' : '3B'].fielding, rng,
  });
  return { ...sc, receiveDelaySec: sc.receiveDelaySec + STEAL_TAG_REACH_SEC * Math.min(1.4, sc.radialOffsetM) };
}
/** 投手の始動から捕手に届くまでの、1球ごとのばらつき (s) */
const PITCH_VARY_SEC = 0.12;

/** 盗塁の勝負。投手の始動から、走者の足と、捕手の送球のどちらが先か */
export function planSteal(i: StealInput): StealRace & { out: boolean } {
  const { speed = 50, accel = 50, reaction = 50, judgment = 50, guts = 50 } = i.runner.abilities;
  const legs = { speed, accel, reaction };
  const base = (i.from + 1) as 2 | 3;
  const vary = (w: number) => (i.rng ? i.rng.float(-w, w) : 0);
  const pitchSec = deliverySec(i.pitcher.abilities.fielding ?? 50, i.alert) + quickSec(i.pitcher) + flightTime(RELEASE_TO_HOME_M, i.pitchKmh) + vary(PITCH_VARY_SEC);
  const startSec = -pitchSec + stealJumpSec(reaction, judgment, guts, vary(1)) + stealStartSec(i.runner) + (i.lateSec ?? 0);
  const walkM = stealLeadM(i.from, guts);
  const arriveSec = planStealRunner({ from: i.from, to: base, out: false, ...legs }, { startSec, walkM }).arriveSec;

  const c = i.defense.C;
  const m = calcFielderThrowMetrics(c);
  const spot = THROW_SPOTS[base];
  const dist = Math.hypot(STEAL_THROW_FROM.x - spot.x, STEAL_THROW_FROM.y - STEAL_CATCH_Y, STEAL_THROW_FROM.z - spot.z);
  const releaseSec = stealReleaseSec(m.transferSec) + (i.pitchOut ? -PITCH_OUT_SEC : 0.25 * (i.hardPitch ?? 0));
  const flightSec = calcThrowFlightTimeSec(dist, m.throwSpeedMps);
  const sc = stealScatter(i.defense, base, dist, i.rng);
  const tagSec = releaseSec + flightSec + sc.receiveDelaySec + TAG_SEC.outfield;
  return {
    startSec, arriveSec, releaseSec, flightSec, tagSec, walkM, legs,
    scatter: { sideM: sc.sideM, vertM: sc.vertM, isOneHop: sc.isOneHop, isWildError: sc.isWildError, receiveDelaySec: sc.receiveDelaySec },
    out: !sc.isWildError && tagSec < arriveSec,
  };
}

/** 捕手が捕りにくい球の、ふつうの度合い（見込みに使う） */
const USUAL_HARD_PITCH = 0.2;
const ODDS_TRIES = 40;
/**
 * 監督が見込む、盗塁の成功率（0〜1）。平均の時刻に、出足と送球のばらつきを重ねて数える。
 * 決まった乱数の列を使うので、同じ場面なら同じ値になり、試合の乱数も進まない。成否には使わない
 */
export function stealOdds(i: Omit<StealInput, 'rng' | 'hardPitch' | 'pitchOut'>): number {
  const plan = planSteal({ ...i, hardPitch: USUAL_HARD_PITCH });
  const { reaction = 50, judgment = 50, guts = 50 } = i.runner.abilities;
  const base = (i.from + 1) as 2 | 3;
  const spot = THROW_SPOTS[base];
  const dist = Math.hypot(STEAL_THROW_FROM.x - spot.x, STEAL_THROW_FROM.y - STEAL_CATCH_Y, STEAL_THROW_FROM.z - spot.z);
  const reachSec = plan.tagSec - plan.scatter.receiveDelaySec;
  const jump = stealJumpSec(reaction, judgment, guts, 0);
  const rng = new Rng('steal-odds');
  let safe = 0;
  for (let n = 0; n < ODDS_TRIES; n++) {
    const late = stealJumpSec(reaction, judgment, guts, rng.float(-1, 1)) - jump - rng.float(-PITCH_VARY_SEC, PITCH_VARY_SEC);
    const sc = stealScatter(i.defense, base, dist, rng);
    if (sc.isWildError || plan.arriveSec + late <= reachSec + sc.receiveDelaySec) safe++;
  }
  return safe / ODDS_TRIES;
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

/** 捕手が本塁を踏んで受けてから、一塁へ投げて届くまで（送球が乱れないとき） */
export function homeRelaySec(defense: Defense, gotSec: number): number {
  const m = calcFielderThrowMetrics(defense.C);
  return gotSec + m.transferSec * CATCHER_EXCHANGE + calcThrowFlightTimeSec(HOME_TO_FIRST_M, m.throwSpeedMps);
}
const HOME_TO_FIRST_M = Math.hypot(THROW_SPOTS[1].x - THROW_SPOTS[4].x, THROW_SPOTS[1].z - THROW_SPOTS[4].z);

/** 満塁で本塁を封殺したあとの、捕手から一塁への転送 */
export function planHomeRelay(phys: PhysicalPlayResolution, defense: Defense, gotSec: number, rng: Rng): NonNullable<TrackingStats['relayThrow']> & { firstCover?: 'P' } {
  const { C } = defense;
  const receiver = phys.primaryFielderRole === '1B' ? 'P' : '1B';
  const m = calcFielderThrowMetrics(C);
  const flightSec = calcThrowFlightTimeSec(HOME_TO_FIRST_M, m.throwSpeedMps);
  const sc = sampleThrowScatter({
    distMeters: HOME_TO_FIRST_M, control: C.control, guts: C.guts, arm: C.arm, pressureLevel: 0.7, receiverFielding: defense[receiver].fielding, rng,
  });
  return {
    from: 4, thrower: 'C', receiver, releaseSec: gotSec + m.transferSec * CATCHER_EXCHANGE, flightSec, firstCover: receiver === 'P' ? 'P' : undefined,
    scatter: { sideM: sc.sideM, vertM: sc.vertM, isOneHop: sc.isOneHop, isWildError: sc.isWildError, receiveDelaySec: sc.receiveDelaySec },
  };
}

/** 一塁か二塁で球を受けた野手が、振り向いて本塁へ投げ、走者にタッチするまで (s) */
export function returnHomeSec(defense: Defense, holder: DefenseRole, at: 1 | 2): number {
  const m = calcFielderThrowMetrics(defense[holder]);
  const [a, b] = [THROW_SPOTS[at], THROW_SPOTS[4]];
  return m.transferSec * CATCHER_EXCHANGE + 0.15 + calcThrowFlightTimeSec(Math.hypot(a.x - b.x, a.z - b.z), m.throwSpeedMps) + TAG_SEC.infield;
}

/** 本塁へ投げている間に、止まっていた三塁走者が走れるか。返ってくる球（backSec）より、余裕を持って早いときだけ */
export function planLateHome(ctx: PlayRunContext, runner: Player, releaseSec: number, backSec: number, rng: Rng, jump?: RunnerJump): { goSec: number; waitM: number } | null {
  const late = { goSec: releaseSec + 0.15, waitM: 5 };
  const misread = 0.1 + (100 - (runner.abilities.judgment ?? 50)) * 0.002;
  const margin = backSec - runnerArrivesAt(ctx, runner, 3, 4, false, backSec, jump, late);
  return margin + rng.float(-misread, misread) > 0.2 ? late : null;
}

/** 内野手が、捕ったゴロを本塁へ投げるとどうなるか。transferSec は、捕ってから放すまで（体勢が崩れた分を含む） */
export function planInfieldHome(
  phys: Pick<PhysicalPlayResolution, 'primaryFielderRole' | 'interceptPos' | 'interceptTimeSec'>, defense: Defense, stadium: StadiumSpec, isForce: boolean, rng: Rng, transferSec?: number,
): InfieldHome {
  const attrs = defense[phys.primaryFielderRole];
  const m = calcFielderThrowMetrics(attrs);
  const from = clampFieldPositionToWalls(phys.interceptPos.x, phys.interceptPos.z, stadium, FIELDER_CLEARANCE_CATCH_M);
  const dist = Math.hypot(from.x - THROW_SPOTS[4].x, from.z - THROW_SPOTS[4].z);
  const releaseSec = phys.interceptTimeSec + (transferSec ?? m.transferSec);
  const sc = sampleThrowScatter({
    distMeters: dist, control: homeThrowAim(attrs), guts: attrs.guts, arm: attrs.arm, pressureLevel: 0.85, receiverFielding: defense.C.fielding, tagHome: !isForce, rng,
  });
  const expectSec = releaseSec + Math.max(0.3, calcThrowFlightTimeSec(dist, m.throwSpeedMps)) + (isForce ? 0 : TAG_SEC.infield);
  return {
    releaseSec, expectSec, tagSec: expectSec + sc.receiveDelaySec,
    scatter: { sideM: sc.sideM, vertM: sc.vertM, isOneHop: sc.isOneHop, isWildError: sc.isWildError, receiveDelaySec: sc.receiveDelaySec },
  };
}
