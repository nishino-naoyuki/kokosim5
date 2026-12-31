import { describe, expect, it } from 'vitest';
import { resolvePhysicalBattedBall } from '../src/core/fieldingPhysics';
import type { DefenseShift } from '../src/match/types';
import { schoolsOf } from '../src/core/schools';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { STADIUMS } from '../src/render/stadium';

const stadium = Object.values(STADIUMS)[0];

describe('弱いバントの処理', () => {
  it('内野で止まった球は、外野手ではなく内野手がすぐに拾う', () => {
    for (const isBuntPlay of [true, false]) {
      for (const defenseShift of ['NORMAL', 'DEEP_OUTFIELD', 'DOUBLE_PLAY', 'BUNT_DEFENSE'] as DefenseShift[]) {
        for (const spray of [-38, -30, -20, 20, 30, 35, 38]) {
          for (const exitVelocityKmh of [38, 41, 45, 50]) {
            const r = resolvePhysicalBattedBall({
              exitVelocityKmh, launchAngleDeg: -10, sprayAngleDeg: spray, stadium, defenseShift,
              batterSpeed: 55, batterAccel: 50, batterReaction: 50, batterBats: 'R', outs: 0,
              bases: { b1: true, b2: false, b3: false }, isBuntPlay,
            });
            expect(r.primaryFielderRole, `${defenseShift} ${spray} ${exitVelocityKmh}`).not.toMatch(/^[LCR]F$/);
            expect(r.interceptTimeSec).toBeLessThan(4);
          }
        }
      }
    }
  });
});

describe('送りバントの勝負', () => {
  const [a, b] = schoolsOf('鳥取県');
  const side = (s: typeof a) => ({ id: s.id, name: s.name, prefecture: s.prefecture, isPlayerTeam: false, uniform: s.uniform, roster: createOpponentRoster('bunt', s, 2026) });
  const fresh = () => createLiveMatch({ matchId: 'b', tournamentTitle: '', roundName: '', stadium: { ...STADIUMS.koshien }, teamA: side(a), teamB: side(b) });

  it('一塁のアウトとセーフは、送球と打者走者の着いた時刻のとおりになり、どちらも起きる', () => {
    const rng = new Rng('bunt-race');
    const seen = { out: 0, safe: 0 };
    for (let i = 0; i < 700; i++) {
      const m = fresh();
      m.bases.b1 = m.teamA.lineup[7];
      m.offenseTactic = 'BUNT';
      const o = stepPitch(m, rng);
      const k = o.tracking;
      if (o.ballResult !== 'IN_PLAY' || o.inPlayOutcome === 'ERROR' || k.throwBase || !k.hasInfieldThrow) continue;
      const out = k.runnerMoves!.find((r) => r.from === 0)!.out;
      expect(out).toBe(k.throwEndSec! < k.firstBaseArrivalSec!);
      seen[out ? 'out' : 'safe']++;
    }
    // アウトは約52%。乱数の並びで前後するので、幅を見る
    expect(seen.out).toBeGreaterThan(seen.safe * 0.75);
    expect(seen.safe).toBeGreaterThan(0);
  });
});
