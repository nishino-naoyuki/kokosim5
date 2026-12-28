import { describe, expect, it } from 'vitest';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import { buildLineup } from '../src/game/lineup';
import { createLiveMatch, earlyStarters, stepPitch } from '../src/match/engine';
import { PRACTICE_STADIUMS } from '../src/render/stadium';

const uniform = { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' };
const schools = schoolsOf('福岡県');
const team = (k: number) => {
  const s = schools[k % schools.length];
  const roster = createOpponentRoster('home', s, 2026, 'SUMMER' as never);
  return { id: s.id, name: s.name, prefecture: s.prefecture, isPlayerTeam: false, uniform, roster, starters: buildLineup(roster) };
};
const match = (g: number) => createLiveMatch({ matchId: `h${g}`, tournamentTitle: 't', roundName: 'r', stadium: PRACTICE_STADIUMS.practiceA, teamA: team(g * 2), teamB: team(g * 2 + 1) });

describe('バックホーム・投手の守備・走者の判断', () => {
  it('本塁へ返す場面が何度もあり、アウトもセーフもある。投手は正面のゴロを取りすぎない', () => {
    const N = 40;
    const n = { throws: 0, out: 0, safe: 0, grounders: 0, byPitcher: 0, through: 0, deflected: 0, singles2: 0, tried: 0 };
    for (let g = 0; g < N; g++) {
      const m = match(g);
      const rng = new Rng(`home-${g}`);
      for (let i = 0; i < 1500 && !m.isGameOver; i++) {
        const [outs, on2] = [m.outs, Boolean(m.bases.b2)];
        const o = stepPitch(m, rng);
        if (o.ballResult !== 'IN_PLAY') continue;
        const t = o.tracking;
        const moves = t.runnerMoves ?? [];
        if (t.homeThrow || t.throwBase === 4) {
          n.throws++;
          if (moves.some((r) => r.to === 4 && r.out && r.from > 0)) n.out++;
          else if (o.runsScored > 0) n.safe++;
        }
        if (t.trajectoryType === 'GROUNDER' && Math.abs(t.sprayAngleDeg ?? 99) < 12 && !t.isBunt) {
          n.grounders++;
          if (t.deflected) n.deflected++;
          else if (t.primaryFielderRole === 'P') n.byPitcher++;
          else if (t.primaryFielderRole === 'CF') n.through++;
        }
        if (outs === 2 && on2 && o.inPlayOutcome === '1B') {
          n.singles2++;
          if (moves.some((r) => r.from === 2 && r.to === 4)) n.tried++;
        }
      }
    }
    console.log('40試合', n);
    expect(n.throws / N).toBeGreaterThan(0.8);
    expect(n.out).toBeGreaterThan(N * 0.2);
    expect(n.safe).toBeGreaterThan(N * 0.2);
    expect(n.byPitcher / n.grounders).toBeLessThan(0.4);
    expect(n.through).toBeGreaterThan(0);
    expect(n.deflected).toBeGreaterThan(0);
    // 二死二塁からの単打では、ほとんど本塁を狙う
    expect(n.tried / n.singles2).toBeGreaterThan(0.7);
  });

  it('フルカウントでは、押し出される走者が投球と同時に走る', () => {
    const m = match(0);
    const [a, b, c] = m.teamA.lineup;
    m.balls = 3; m.strikes = 2; m.outs = 2;
    m.bases = { b1: a, b2: b, b3: null };
    expect([...earlyStarters(m)].sort()).toEqual([1, 2]);
    m.bases = { b1: null, b2: b, b3: null };
    expect(earlyStarters(m)).toEqual([]);
    m.outs = 1;
    m.bases = { b1: a, b2: null, b3: null };
    expect(earlyStarters(m)).toEqual([1]);
    m.bases = { b1: a, b2: b, b3: c };
    expect(earlyStarters(m)).toEqual([]);
    m.strikes = 1; m.outs = 2;
    expect(earlyStarters(m)).toEqual([]);
  });
});
