import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import type { Player } from '../src/core/types';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { swingText } from '../src/match/highlights';
import type { DefenseShift, LiveBases, OffenseTactic } from '../src/match/types';
import { PRACTICE_STADIUMS } from '../src/render/stadium';

const roster = (id: string): Player[] =>
  (['P', 'P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'P', 'C', '1B'] as Player['position'][]).map((position, i) => ({
    id: `${id}_${i}`, name: { family: id, given: `${i}` }, grade: 2, position, throws: 'R', bats: 'R',
    personality: 'COOL', growthType: 'NORMAL', faceSeed: `${id}${i}`,
    abilities: {
      power: 65, contact: 72, eye: 60, speed: 40 + ((i * 17) % 55), accel: 60, fielding: 50, arm: 55, reaction: 55, judgment: 55,
      control: 40, stamina: 70, breaking: 40, form: 50, guts: 50, bunt: 50, lead: 50,
    },
    fatigue: 0, injury: null, traits: [], condition: 0,
  }));
const uniform = { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' };
const team = (id: string) => ({ id, name: id, prefecture: '福岡県', isPlayerTeam: false, uniform, roster: roster(id) });

const TACTICS: OffenseTactic[] = ['NORMAL', 'NORMAL', 'NORMAL', 'BUNT', 'SQUEEZE', 'STEAL', 'HIT_AND_RUN'];
const SHIFTS: DefenseShift[] = ['NORMAL', 'NORMAL', 'BUNT_DEFENSE'];

/** 1球ごとに、点・走者・アウトのつじつまを確かめ、食い違いを種類ごとに数える */
function audit(matches: number): { wrong: Record<string, number>; runs: number } {
  const wrong: Record<string, number> = {};
  const note = (k: string) => { wrong[k] = (wrong[k] ?? 0) + 1; };
  let runs = 0;
  for (let g = 0; g < matches; g++) {
    const m = createLiveMatch({
      matchId: `s${g}`, tournamentTitle: 't', roundName: 'r', stadium: PRACTICE_STADIUMS.practiceA, teamA: team('A'), teamB: team('B'),
    });
    const rng = new Rng(`score-${g}`);
    for (let i = 0; i < 1200 && !m.isGameOver; i++) {
      m.offenseTactic = rng.pick(TACTICS);
      m.defenseShift = rng.pick(SHIFTS);
      const before: LiveBases = { ...m.bases };
      const outs = m.outs;
      const [inning, bottom] = [m.inning, m.isBottom];
      const score = m.scoreA + m.scoreB;
      const bat = bottom ? m.teamB : m.teamA;
      const batter = bat.lineup[bat.currentBatterIndex % bat.lineup.length];
      const next = bat.currentBatterIndex;
      const o = stepPitch(m, rng);
      const kind = `${o.inPlayOutcome ?? o.ballResult}`;
      runs += o.runsScored;
      if (m.scoreA + m.scoreB - score !== o.runsScored) note(`${kind}: 点の足し算`);
      const paOver = bat.currentBatterIndex !== next;
      const on = [before.b1, before.b2, before.b3].filter((p): p is Player => !!p);
      const changed = m.inning !== inning || m.isBottom !== bottom || m.isGameOver;
      if (outs + o.outsAdded > 3) note(`${kind}: アウトが4つ以上`);
      if (!changed) {
        const after = [m.bases.b1, m.bases.b2, m.bases.b3].filter((p): p is Player => !!p);
        if (new Set(after.map((p) => p.id)).size !== after.length) note(`${kind}: 同じ走者が2つの塁にいる`);
        if (on.length + (paOver ? 1 : 0) !== after.length + o.runsScored + o.outsAdded) note(`${kind}: 人数が合わない`);
        if (after.some((p) => p !== batter && !on.includes(p))) note(`${kind}: いなかった走者がいる`);
      }
      const moves = o.tracking.runnerMoves;
      if (moves) {
        if (moves.filter((r) => r.to === 4 && !r.out).length !== o.runsScored) note(`${kind}: 生還した人数と点が違う`);
        if (moves.filter((r) => r.out).length !== o.outsAdded) note(`${kind}: アウトの人数が違う`);
        const at = moves.filter((r) => !r.out && r.to < 4).map((r) => r.to);
        if (new Set(at).size !== at.length && outs + o.outsAdded < 3) note(`${kind}: 同じ塁に2人止まる`);
        // 3つ目のアウトがタッチアウト（本塁、単打で三塁を狙った一塁走者、一塁を踏んだ後に二塁を狙った打者）なら、その前に還った先の走者の点は認められる
        const cutHome = moves.find((r) => r.out && (r.from !== 0 && r.to === 4 || o.inPlayOutcome === '1B' && r.to - r.from === 2));
        const beforeIt = cutHome !== undefined && moves.every((r) => r.to !== 4 || r.out || r.from > cutHome.from);
        if (outs + o.outsAdded >= 3 && o.outsAdded > 0 && o.runsScored > 0 && !beforeIt) note(`${kind}: 3アウトなのに点が入る`);
      } else if (o.ballResult === 'IN_PLAY') note(`${kind}: 走者の記録が無い`);
    }
  }
  return { wrong, runs: runs / matches };
}

describe('点と走者のつじつま', () => {
  it('入った点・還った走者・残った走者・アウトの数が、どの球でも合う', () => {
    const { wrong, runs } = audit(60);
    expect(wrong, `1試合の得点 ${runs.toFixed(1)}`).toEqual({});
  });
});

describe('得点の呼び名', () => {
  it('点差の動きどおりに呼ぶ', () => {
    expect(swingText(0, 1, 1, false)).toBe('先制');
    expect(swingText(0, 1, 5, false)).toBe('勝ち越し');
    expect(swingText(-1, 1, 6, false)).toBe('同点');
    expect(swingText(-1, 2, 7, false)).toBe('逆転');
    expect(swingText(-3, 1, 5, false)).toBe('');
    expect(swingText(2, 1, 5, false)).toBe('');
    expect(swingText(-1, 2, 7, true)).toBe('サヨナラ');
  });
});
