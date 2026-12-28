/**
 * こぼれ球（ファンブル・落球・悪送球・捕手の後逸）のあとの続き。
 *
 * インプレーは止まらない。いちばん早く着ける野手が球を追い、走者は「次の塁へ、球より先に着ける」と
 * 見たときだけ進む。慌てた送球は逸れやすく、逸れたらもう一度くり返す。
 * ここで決めた時刻と位置を、3D再生はそのまま使う（ballRollAt と planRunner を共用する）。
 */
import { buildFielderMoveProfile, solveSprintTimeForDistance } from '../core/abilities';
import {
  buildEffectiveFielderProfile,
  calcFielderThrowMetrics,
  calcThrowFlightTimeSec,
  sampleThrowScatter,
  type DefenseRole,
  type FielderFullAttributes,
} from '../core/fieldingPhysics';
import type { Rng } from '../core/rng';
import type { FielderActionPlan } from '../render/fielderPlans';
import { planRunner, scatteredGoal, THROW_SPOTS, type PlayRunContext } from '../render/playDirector';
import { clampFieldPositionToWalls, type StadiumSpec } from '../render/stadium';
import type { LooseBall, RunnerMove } from './types';

type Base = 1 | 2 | 3 | 4;

/** 1つの送球ミスから続けて起きる、こぼれ球の上限 */
const MAX_CHAIN = 3;
/** 球より何秒以上早く着けるなら、次の塁を狙うか */
const GO_MARGIN_SEC = 0.3;

/** 転がる球の、始まりから s 秒後の位置 */
export function ballRollAt(b: Pick<LooseBall, 'kind' | 'from' | 'dir' | 'rollM'>, s: number, stadium: StadiumSpec): { x: number; y: number; z: number } {
  const short = b.kind === 'FUMBLE' || b.kind === 'DROP';
  const d = b.rollM * (1 - Math.exp(-Math.max(0, s) * (short ? 1.7 : 1.1)));
  const c = clampFieldPositionToWalls(b.from.x + b.dir.x * d, b.from.z + b.dir.z * d, stadium, 0.25);
  // 落ちて、だんだん低く弾む
  const fall = Math.sqrt(Math.max(0, b.from.y) / 4.905);
  let y = b.from.y - 4.905 * s * s;
  if (s > fall) {
    let t = s - fall;
    let hop = 0.42;
    while (hop > 0.12 && t > hop) {
      t -= hop;
      hop *= 0.6;
    }
    y = t < hop ? 4.905 * t * (hop - t) : 0;
  }
  return { x: c.x, y: Math.max(0.045, y), z: c.z };
}

export interface LooseBallInput {
  kind: LooseBall['kind'];
  startSec: number;
  from: { x: number; y: number; z: number };
  dir: { x: number; z: number };
  rollM: number;
  stadium: StadiumSpec;
  defense: Record<DefenseRole, FielderFullAttributes>;
  /** 投球前の守備位置と、この打球での行き先 */
  startPos: Record<string, readonly [number, number, number] | number[]>;
  plans: Record<string, Pick<FielderActionPlan, 'action' | 'targetPos' | 'speedMultiplier'>>;
  /** こぼした人（すぐには動けない） */
  culprit: string;
  /** 逸れた球を受けようとしていた人 */
  receiver?: string;
  ctx: PlayRunContext;
  moves: RunnerMove[];
  /** 三振の球を逸らしたとき、打者が一塁へ走れるか */
  batterMayRun?: boolean;
  rng: Rng;
}

export interface LooseBallResult {
  loose: LooseBall[];
  moves: RunnerMove[];
  /** 走者がさらに進んだ、送球のやり直しぶんも含めた悪送球の数（はじめのこぼれ球は含まない） */
  extraErrors: number;
  /** はじめのこぼれ球の間に、だれかがさらに進んだか */
  advancedAtFirst: boolean;
}

const COVER: Record<Base, DefenseRole[]> = {
  1: ['1B', 'P', '2B'], 2: ['SS', '2B', 'CF'], 3: ['3B', 'SS', 'P'], 4: ['C', 'P', '1B'],
};

export function resolveLooseBall(input: LooseBallInput): LooseBallResult {
  const { stadium, defense, startPos, plans, ctx, rng } = input;
  const roles = Object.keys(startPos) as DefenseRole[];
  /** 追ったあとの位置（まだ動いていない人は、守備の行き先から求める） */
  const moved = new Map<DefenseRole, { x: number; z: number }>();
  const posAt = (role: DefenseRole, t: number): { x: number; z: number } => {
    const done = moved.get(role);
    if (done) return done;
    const [x0, , z0] = startPos[role];
    const plan = plans[role];
    if (!plan || plan.action === 'HOLD') return { x: x0, z: z0 };
    if (plan.action === 'FIELDING') return { x: plan.targetPos.x, z: plan.targetPos.z };
    const dist = Math.hypot(plan.targetPos.x - x0, plan.targetPos.z - z0);
    const need = solveSprintTimeForDistance(dist, buildFielderMoveProfile(defense[role], plan.speedMultiplier, false));
    const u = Math.min(1, Math.max(0, (t - 0.3) / Math.max(0.1, need - 0.3)));
    return { x: x0 + (plan.targetPos.x - x0) * u, z: z0 + (plan.targetPos.z - z0) * u };
  };

  const runners = input.moves.map((m) => ({
    move: { ...m } as RunnerMove,
    base: (ctx.isPitch ? m.from : m.to) as number,
    arrive: ctx.isPitch ? -1 : planRunner(ctx, m).arriveSec,
  }));
  const loose: LooseBall[] = [];
  let extraErrors = 0;
  let advancedAtFirst = false;
  let { kind, startSec, from, dir, rollM, culprit, receiver } = input;

  for (let n = 0; n < MAX_CHAIN; n++) {
    const roll = { kind, from, dir, rollM };
    // --- だれが追うか ---
    const early = kind === 'WILD_THROW' || kind === 'WILD_PITCH' || kind === 'PASSED_BALL';
    const catcherOnly = kind === 'WILD_PITCH' || kind === 'PASSED_BALL';
    let best: { role: DefenseRole; chaseSec: number; pickupSec: number } | null = null;
    for (const role of catcherOnly ? (['C'] as DefenseRole[]) : roles) {
      // こぼした本人は一瞬見失い、送球を逸らされた人は振り返る
      const react = role === culprit ? (kind === 'WILD_THROW' ? 1.2 : 0.4) : role === receiver || catcherOnly ? 0.45 : 0.3;
      const p = posAt(role, startSec);
      const profile = { ...buildEffectiveFielderProfile(defense[role], role, false), tReact: 0 };
      for (let s = react; s < 12; s += 0.05) {
        const at = ballRollAt(roll, s, stadium);
        const need = solveSprintTimeForDistance(Math.max(0, Math.hypot(at.x - p.x, at.z - p.z) - 0.45), profile);
        if (react + need > s) continue;
        const pickup = startSec + s + 0.15;
        if (!best || pickup < best.pickupSec) best = { role, chaseSec: startSec + react, pickupSec: pickup };
        break;
      }
    }
    if (!best) break;
    const chaser = best.role;
    const attrs = defense[chaser];
    const metrics = calcFielderThrowMetrics(attrs);
    const transfer = metrics.transferSec * 0.82;
    let pickupSec = best.pickupSec;
    const spotAt = (t: number) => ballRollAt(roll, t - startSec, stadium);
    const reachSec = (base: number, t = pickupSec) => {
      const p = spotAt(t);
      const g = THROW_SPOTS[base as Base];
      return t + transfer + Math.max(0.3, calcThrowFlightTimeSec(Math.hypot(p.x - g.x, p.z - g.z), metrics.throwSpeedMps));
    };
    // こぼれた球が手につかず、もともと進めた走者は必ず間に合っている
    for (const r of runners) {
      if (r.move.out || r.base === 0 || r.arrive < pickupSec) continue;
      pickupSec += Math.max(0, r.arrive + 0.25 - reachSec(r.base));
    }

    // --- 走者は、先の塁にいる人から順に、行けるなら行く ---
    let advanced = 0;
    const goSec = startSec + 0.32;
    for (const r of [...runners].sort((a, b) => b.base - a.base)) {
      if (r.move.out || r.base === 4) continue;
      if (r.base === 0 && !input.batterMayRun) continue;
      const next = (r.base + 1) as Base;
      if (next !== 4 && runners.some((o) => o !== r && !o.move.out && o.base === next)) continue;
      const go = r.base === 0 ? goSec + 0.35 : goSec;
      const steps = [...(r.move.steps ?? [])];
      const tryMove = (slide: boolean): RunnerMove => ({
        ...r.move, via: r.move.via ?? (r.base as RunnerMove['via']), to: next,
        steps: [...steps, { to: next, goSec: go, slide } as NonNullable<RunnerMove['steps']>[number]],
      });
      let plan = tryMove(false);
      let arrive = planRunner(ctx, plan).arriveSec;
      const ball = reachSec(next);
      if (arrive > ball - GO_MARGIN_SEC) continue;
      if (next !== 1 && ball < arrive + 1.1) {
        plan = tryMove(true);
        arrive = planRunner(ctx, plan).arriveSec;
      }
      plan.steps![plan.steps!.length - 1].arriveSec = arrive;
      r.move = plan;
      r.base = next;
      r.arrive = arrive;
      advanced++;
    }
    if (n === 0) advancedAtFirst = advanced > 0;
    else if (advanced > 0) extraErrors++;

    const at = spotAt(pickupSec);
    const phase: LooseBall = {
      kind, startSec, from, dir, rollM, chaser, chaseSec: best.chaseSec, pickupSec, pickupPos: { x: at.x, z: at.z },
    };
    loose.push(phase);
    moved.set(chaser, { x: at.x, z: at.z });

    // --- 際どい走者がいれば投げる。余裕で着かれるなら、持ったまま内野へ返す ---
    const target = runners
      .filter((r) => !r.move.out && r.base > 0 && r.arrive > pickupSec)
      .map((r) => ({ base: r.base as Base, margin: reachSec(r.base) - r.arrive }))
      .sort((a, b) => a.margin - b.margin)[0];
    if (!target || target.margin > 1.3) break;
    const goal = THROW_SPOTS[target.base];
    const catcherRole = COVER[target.base].find((role) => role !== chaser && !(role === culprit && early)) ?? COVER[target.base][0];
    const origin = { x: at.x, y: 1.7, z: at.z };
    const dist = Math.hypot(origin.x - goal.x, origin.z - goal.z);
    // 捕りそこねたあとは慌てる：狙いが甘くなり、冷静でない選手ほど逸らす
    const sc = sampleThrowScatter({
      distMeters: dist, control: attrs.control * 0.8, guts: attrs.guts * 0.7, arm: attrs.arm, pressureLevel: 1,
      receiverFielding: defense[catcherRole].fielding, rng,
    });
    const rushed = !sc.isWildError && rng.chance(0.03 + 0.09 * (1 - Math.min(100, Math.max(0, attrs.guts)) / 100));
    const scatter = {
      sideM: rushed ? (rng.chance(0.5) ? 1 : -1) * rng.float(2.2, 3.4) : sc.sideM, vertM: rushed ? rng.float(0.4, 1.8) : sc.vertM,
      isOneHop: rushed ? false : sc.isOneHop, isWildError: sc.isWildError || rushed, receiveDelaySec: sc.receiveDelaySec,
    };
    const releaseSec = pickupSec + transfer;
    const flightSec = reachSec(target.base) - releaseSec;
    phase.next = { base: target.base, receiver: catcherRole, releaseSec, flightSec, scatter };
    if (n === MAX_CHAIN - 1 && scatter.isWildError) Object.assign(scatter, { sideM: 0.4, vertM: 0.2, isWildError: false });
    if (!scatter.isWildError) break;

    const miss = scatteredGoal(origin, goal, scatter);
    moved.set(catcherRole, { x: goal.x, z: goal.z });
    kind = 'WILD_THROW';
    startSec = releaseSec + flightSec;
    from = miss;
    const len = Math.hypot(miss.x - origin.x, miss.z - origin.z) || 1;
    dir = { x: (miss.x - origin.x) / len, z: (miss.z - origin.z) / len };
    rollM = rng.float(9, 18);
    culprit = chaser;
    receiver = catcherRole;
  }
  return { loose, moves: runners.map((r) => r.move), extraErrors, advancedAtFirst };
}
