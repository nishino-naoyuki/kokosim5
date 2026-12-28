import { describe, expect, it } from 'vitest';
import { aptitude } from '../src/core/aptitude';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import type { Position } from '../src/core/types';
import { buildLineup } from '../src/game/lineup';
import { cpuMoveText, manageCpuTeams, type TeamMove } from '../src/match/cpuManager';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import type { LiveMatchState } from '../src/match/types';
import { PRACTICE_STADIUMS } from '../src/render/stadium';

const uniform = { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' };
const schools = schoolsOf('福岡県');
function newMatch(i: number): LiveMatchState {
  const team = (k: number, isPlayerTeam: boolean) => {
    const s = schools[k % schools.length];
    const roster = createOpponentRoster('cpu', s, 2026, 'SUMMER' as never);
    return { id: s.id, name: s.name, prefecture: s.prefecture, isPlayerTeam, uniform, roster, starters: buildLineup(roster) };
  };
  return createLiveMatch({ matchId: `c${i}`, tournamentTitle: 't', roundName: 'r', stadium: PRACTICE_STADIUMS.practiceA, teamA: team(i * 2, false), teamB: team(i * 2 + 1, true) });
}

describe('相手校の選手交代', () => {
  it('投手交代も代打もあり、自校は動かず、同じ選手が2度出たり2か所に立ったりしない', () => {
    const count: Record<string, number> = {};
    for (let g = 0; g < 40; g++) {
      const m = newMatch(g);
      const rng = new Rng(`cpu-${g}`);
      const left = new Set<string>();
      for (let i = 0; i < 1500 && !m.isGameOver; i++) {
        const moves: TeamMove[] = manageCpuTeams(m);
        for (const v of moves) {
          count[v.kind] = (count[v.kind] ?? 0) + 1;
          expect(v.team.isPlayerTeam).toBe(false);
          expect(left.has(v.in.id)).toBe(false);
          left.add(v.out.id);
          expect(cpuMoveText(v).sub).toContain(v.in.name.family);
        }
        expect(new Set(m.teamA.lineup.map((p) => p.id)).size).toBe(9);
        // 守りにつくときは、だれも守れない位置に残っていない
        if (moves.length && m.isBottom) {
          m.teamA.lineup.forEach((p, k) => {
            const came = m.boxScoreA[p.id]?.position;
            if (came === 'PH' || came === 'PR') expect(aptitude(p, m.teamA.lineupPositions[k] as Position)).not.toBe('×');
          });
        }
        expect(manageCpuTeams(m).filter((v) => v.kind !== 'PINCH_RUN')).toEqual([]);
        stepPitch(m, rng);
      }
      expect(m.isGameOver).toBe(true);
    }
    console.log('40試合の交代', count);
    expect(count.PITCHER).toBeGreaterThan(20);
    expect(count.PINCH_HIT).toBeGreaterThan(5);
  });

  it('疲れた投手と、大量に取られた投手を代える。元気な投手は代えない', () => {
    const m = newMatch(0);
    m.isBottom = true;
    m.lineScoreB = [0];
    expect(manageCpuTeams(m)).toEqual([]);
    const first = m.teamA.pitcher.player;
    m.teamA.pitcher.stamina = m.teamA.pitcher.maxStamina * 0.1;
    expect(manageCpuTeams(m)).toMatchObject([{ kind: 'PITCHER', out: { id: first.id } }]);
    expect(m.teamA.pitcher.player.id).not.toBe(first.id);

    const h = newMatch(1);
    h.isBottom = true;
    h.lineScoreB = [5];
    h.pitcherBoxA[h.teamA.pitcher.player.id].runs = 5;
    expect(manageCpuTeams(h)).toMatchObject([{ kind: 'PITCHER' }]);
  });
});
