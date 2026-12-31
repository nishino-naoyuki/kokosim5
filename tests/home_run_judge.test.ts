import { describe, expect, it } from 'vitest';
import { simulateBattedBall } from '../src/core/battedBallPhysics';
import { resolvePhysicalBattedBall, type ResolvePhysicalBattedBallInput } from '../src/core/fieldingPhysics';
import { Rng } from '../src/core/rng';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import type { Player } from '../src/core/types';
import { playCall } from '../src/ui/playCallout';
import { fenceDistance, getAllStadiumCatalog } from '../src/render/stadium';

const specs = getAllStadiumCatalog().map((e) => e.spec);
const startPos = { x: 0, y: 0.9, z: 0.2 };

describe('本塁打の判定', () => {
  it('弾んでからフェンスを越えた打球は、どの球場でも本塁打にしない', () => {
    const rng = new Rng('home-run');
    let homers = 0;
    let bounced = 0;
    for (const stadium of specs) {
      for (let i = 0; i < 40; i++) {
        const spray = rng.float(-44, 44);
        const sim = simulateBattedBall({ exitVelocityKmh: rng.float(125, 170), launchAngleDeg: rng.float(9, 34), sprayAngleDeg: spray, stadium, startPos });
        const fence = fenceDistance(stadium, (spray * Math.PI) / 180);
        const first = Math.hypot(sim.firstImpactPos.x, sim.firstImpactPos.z);
        if (sim.clearedFenceHR) {
          homers++;
          expect(first, `${stadium.name} ${spray}`).toBeGreaterThan(fence - 0.3);
        }
        if (sim.bouncedOverFence) {
          bounced++;
          expect(sim.clearedFenceHR).toBe(false);
          expect(first, `${stadium.name} ${spray}`).toBeLessThan(fence);
        }
      }
    }
    expect(homers).toBeGreaterThan(500);
    expect(bounced).toBeGreaterThan(50);
  });

  it('だれも追いつけずに弾んで越えたら、返球のないエンタイトル二塁打になる', () => {
    const input = {
      batterSpeed: 50, batterAccel: 50, batterReaction: 50, batterBats: 'R', outs: 1,
      bases: { b1: false, b2: false, b3: false },
    } as Omit<ResolvePhysicalBattedBallInput, 'stadium' | 'exitVelocityKmh' | 'launchAngleDeg' | 'sprayAngleDeg'>;
    let seen = 0;
    const low = specs.filter((q) => ['飯能市民球場', 'ベーマガSTADIUM', '等々力球場'].includes(q.name));
    for (const stadium of low) for (let v = 126; v <= 164; v += 2) for (let a = 22; a <= 34; a += 1) for (const spray of [-40, -37, -14, -9, 6, 13, 40]) {
      const r = resolvePhysicalBattedBall({ ...input, stadium, exitVelocityKmh: v, launchAngleDeg: a, sprayAngleDeg: spray });
      if (r.inPlayOutcome === 'HR') expect(r.sim.bounces[0]?.t ?? Infinity).toBeGreaterThanOrEqual(r.sim.firstWallOrStandTimeSec);
      if (!r.groundRule) continue;
      seen++;
      expect(r.inPlayOutcome).toBe('2B');
      expect(r.sim.bouncedOverFence).toBe(true);
      expect(r.throwReleaseSec).toBeUndefined();
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('エンタイトル二塁打では、走者も打者も2つずつ進む', () => {
    const roster = (id: string): Player[] => (['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'P'] as Player['position'][]).map((position, i) => ({
      id: `${id}${i}`, name: { family: id, given: `${i}` }, grade: 2, position, throws: 'R', bats: 'R', personality: 'COOL', growthType: 'NORMAL', faceSeed: `${id}${i}`,
      abilities: {
        power: 70, contact: 90, eye: 60, speed: 50, accel: 50, fielding: 20, arm: 50, reaction: 20, judgment: 20,
        control: 60, stamina: 70, breaking: 20, form: 50, guts: 50, bunt: 50, lead: 50,
      },
      fatigue: 0, injury: null, traits: [], condition: 0,
    }));
    const team = (id: string) => ({ id, name: id, prefecture: '福岡県', isPlayerTeam: false, uniform: { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' }, roster: roster(id) });
    const m = createLiveMatch({ matchId: 'g', tournamentTitle: 't', roundName: 'r', stadium: specs.find((s) => s.name === '明治神宮野球場')!, teamA: team('A'), teamB: team('B') });
    const [first, second, third] = m.teamA.lineup.slice(6);
    m.bases = { b1: first, b2: second, b3: third };
    for (let i = 0; i < 30000; i++) {
      const now = structuredClone(m);
      const batter = now.teamA.lineup[now.teamA.currentBatterIndex].id;
      const o = stepPitch(now, new Rng(`ground-${i}`));
      if (!o.tracking.groundRule) continue;
      expect(o.runsScored).toBe(2);
      expect([now.bases.b1, now.bases.b2?.id, now.bases.b3?.id]).toEqual([null, batter, first.id]);
      expect(now.scoreA).toBe(2);
      expect(playCall(o)?.main).toBe('エンタイトル二塁打');
      return;
    }
    throw new Error('エンタイトル二塁打が出なかった');
  }, 60000);
});
