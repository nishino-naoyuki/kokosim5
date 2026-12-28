import { describe, it, expect } from 'vitest';
import { Rng } from '../src/core/rng';
import { resolvePhysicalBattedBall } from '../src/core/fieldingPhysics';
import { STADIUMS } from '../src/render/stadium';
import {
  BASE_POINTS,
  planBaseRunner,
  planBatterRunner,
  scatteredGoal,
  throwPosition,
  type PlayRunContext,
  type RunnerMoveInput,
  type RunnerTimeline,
} from '../src/render/playDirector';

const legs = { speed: 50, accel: 50, reaction: 50 };

function contextOf(play: ReturnType<typeof resolvePhysicalBattedBall>, outs: number): PlayRunContext {
  return {
    outcome: play.inPlayOutcome,
    isFoul: false,
    bats: 'R',
    firstBaseArrivalSec: play.firstBaseArrivalSec,
    interceptSec: play.interceptTimeSec,
    firstImpactSec: play.sim.firstImpactTimeSec,
    hasInfieldThrow: play.hasInfieldThrow,
    ballAtBase: play.throwEndSec ? { 1: play.throwEndSec } : {},
    outsBefore: outs,
    isAirBall: play.trajectoryType !== 'GROUNDER',
  };
}

/** 位置の飛び・ありえない速さ・表示速度と実際の移動の食い違いを調べる */
function audit(tl: RunnerTimeline, untilSec = 14) {
  let maxJump = 0;
  let maxV = 0;
  let maxMismatch = 0;
  const dt = 1 / 60;
  let prev = tl.sample(0);
  for (let t = dt; t < untilSec; t += dt) {
    const s = tl.sample(t);
    const v = Math.hypot(s.x - prev.x, s.z - prev.z) / dt;
    maxJump = Math.max(maxJump, Math.hypot(s.x - prev.x, s.z - prev.z));
    maxV = Math.max(maxV, v);
    maxMismatch = Math.max(maxMismatch, Math.abs(v - s.speedMps));
    prev = s;
  }
  return { maxJump, maxV, maxMismatch };
}

describe('走者の時間割と送球', () => {
  it('打者走者は、判定に使った時刻ちょうどに一塁・二塁・三塁へ着き、位置が飛ばない', () => {
    const rng = new Rng('runner-plan');
    const seen: Record<string, number> = {};
    for (let i = 0; i < 1500; i++) {
      const play = resolvePhysicalBattedBall({
        exitVelocityKmh: rng.float(70, 165),
        launchAngleDeg: rng.float(-12, 45),
        sprayAngleDeg: rng.float(-43, 43),
        stadium: STADIUMS.koshien,
        batterSpeed: 50, batterAccel: 50, batterReaction: 50, batterBats: 'R',
        outs: 0, bases: { b1: false, b2: false, b3: false }, rng,
      });
      const o = play.inPlayOutcome;
      if ((seen[o] ?? 0) >= 12) continue;
      seen[o] = (seen[o] ?? 0) + 1;
      const isOut = o === 'GROUNDOUT' || o === 'FLYOUT' || o === 'LINEOUT';
      const to = o === 'HR' ? 4 : o === '3B' ? 3 : o === '2B' ? 2 : 1;
      const tl = planBatterRunner(contextOf(play, 0), { from: 0, to, out: isOut, ...legs } as RunnerMoveInput);
      const a = audit(tl, 12);
      expect(a.maxV, `${o} 最高速`).toBeLessThan(9.6);
      expect(a.maxMismatch, `${o} 表示速度`).toBeLessThan(1.2);
      if (play.hasInfieldThrow) {
        const s = tl.sample(play.firstBaseArrivalSec);
        expect(Math.hypot(s.x - BASE_POINTS[1].x, s.z - BASE_POINTS[1].z)).toBeLessThan(0.2);
      }
      if (o === '2B' || o === '3B') {
        const s = tl.sample(tl.arriveSec);
        expect(Math.hypot(s.x - BASE_POINTS[to].x, s.z - BASE_POINTS[to].z)).toBeLessThan(0.1);
      }
    }
    for (const k of ['GROUNDOUT', 'FLYOUT', '1B', '2B', '3B', 'HR', 'ERROR']) expect(seen[k], k).toBeGreaterThan(0);
  });

  it('塁上の走者は目的の塁へ着き、アウトの走者は送球より先に着かない', () => {
    const base: PlayRunContext = {
      outcome: '1B', isFoul: false, bats: 'R', firstBaseArrivalSec: 4.36, interceptSec: 3.2, firstImpactSec: 1.1,
      hasInfieldThrow: false, ballAtBase: {}, outsBefore: 0, isAirBall: true,
    };
    const cases: Array<[Partial<PlayRunContext>, RunnerMoveInput]> = [
      [{}, { from: 1, to: 2, out: false, ...legs }],
      [{}, { from: 1, to: 3, out: false, ...legs }],
      [{}, { from: 2, to: 4, out: false, ...legs }],
      [{}, { from: 3, to: 4, out: false, ...legs }],
      [{ outcome: '2B' }, { from: 1, to: 4, out: false, ...legs }],
      [{ outcome: 'HR' }, { from: 1, to: 4, out: false, ...legs }],
      [{ outcome: 'SAC_FLY', interceptSec: 4.4 }, { from: 3, to: 4, out: false, ...legs }],
      [{ outcome: 'FLYOUT', interceptSec: 4.4 }, { from: 1, to: 1, out: false, ...legs }],
      [{ outcome: 'GROUNDOUT', isAirBall: false }, { from: 2, to: 2, out: false, ...legs }],
      [{ outcome: 'DOUBLE_PLAY', isAirBall: false, hasInfieldThrow: true, ballAtBase: { 2: 2.4, 1: 3.9 } },
        { from: 1, to: 2, out: true, ...legs }],
    ];
    for (const [over, move] of cases) {
      const ctx = { ...base, ...over };
      const tl = planBaseRunner(ctx, move);
      const label = `${ctx.outcome} ${move.from}→${move.to}`;
      const a = audit(tl, 24);
      expect(a.maxV, label).toBeLessThan(9.6);
      expect(a.maxMismatch, label).toBeLessThan(1.2);
      if (move.to !== move.from) {
        const s = tl.sample(tl.arriveSec);
        expect(Math.hypot(s.x - BASE_POINTS[move.to].x, s.z - BASE_POINTS[move.to].z), label).toBeLessThan(0.15);
      }
      if (move.out) expect(tl.arriveSec).toBeGreaterThan(ctx.ballAtBase[move.to]!);
      if (ctx.outcome === 'SAC_FLY') {
        // 捕球より先に塁を離れない
        const s = tl.sample(ctx.interceptSec - 0.02);
        expect(Math.hypot(s.x - BASE_POINTS[3].x, s.z - BASE_POINTS[3].z)).toBeLessThan(0.05);
      }
    }
  });

  it('本塁打では、走者は打者に追いつかれずに、塁の順に1人ずつ還る', () => {
    for (const land of [2.6, 4.5, 6.8]) {
      for (const [speed, first] of [[20, 4.9], [99, 3.8]]) {
        const ctx: PlayRunContext = {
          outcome: 'HR', isFoul: false, bats: 'R', firstBaseArrivalSec: first, interceptSec: land, firstImpactSec: land,
          hasInfieldThrow: false, ballAtBase: {}, outsBefore: 1, isAirBall: true,
        };
        const batter = planBatterRunner(ctx, { ...legs, from: 0, to: 4, out: false, speed } as RunnerMoveInput);
        const men = ([3, 2, 1] as const).map((from) => planBaseRunner(ctx, { ...legs, from, to: 4, out: false, speed: 20 } as RunnerMoveInput));
        const homes = [...men, batter].map((r) => r.arriveSec);
        for (let i = 1; i < homes.length; i++) expect(homes[i] - homes[i - 1]).toBeGreaterThan(2);
        for (let t = 0; t < men[2].arriveSec; t += 0.1) {
          const [a, b] = [batter.sample(t), men[2].sample(t)];
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(5);
        }
      }
    }
  });

  it('送球は判定と同じ秒数でグラブに届き、重力どおりの山なりになる', () => {
    const from = { x: -9, y: 1.7, z: -32 };
    const to = { x: 19.1, y: 1.15, z: -19.1 };
    const T = Math.hypot(28.1, 12.9) / 27.85;
    const end = throwPosition(from, to, T, T, false).pos;
    expect(Math.hypot(end.x - to.x, end.y - to.y, end.z - to.z)).toBeLessThan(1e-6);
    const mid = throwPosition(from, to, T, T / 2, false).pos;
    expect(mid.y - (from.y + to.y) / 2).toBeCloseTo((9.81 * T * T) / 8, 5);
    // ワンバウンド：途中で地面に触れ、胸より下で収まる
    const hop = scatteredGoal(from, to, { sideM: 0.4, vertM: -1.2, isOneHop: true });
    let minY = 9;
    for (let t = 0; t <= T; t += 0.002) minY = Math.min(minY, throwPosition(from, hop, T, t, true).pos.y);
    expect(minY).toBeLessThan(0.08);
    expect(minY).toBeGreaterThan(-0.02);
  });
});
