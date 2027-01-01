import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasDh, validStarters } from '../src/core/lineup';
import { splitTotal } from '../src/core/newcomers';
import { powerRank, powerTotal } from '../src/core/schoolPower';
import { Rng } from '../src/core/rng';
import { createCustomSchool, DEFAULT_NEW_UNIFORM, DIFFICULTIES, schoolsOf, type Difficulty } from '../src/core/schools';
import type { Player } from '../src/core/types';
import { createFixture } from '../src/game/fixture';
import { currentLineup } from '../src/game/lineup';
import { matchToday } from '../src/game/qualifier';
import { advanceGame, createNewGame, finishOfficialMatch, game, loadSave, setGame, type GameState } from '../src/game/state';
import { startOf, strengthOf } from '../src/game/strength';
import { buildTeamProfile, simulateGame } from '../src/core/matchSim';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { PRACTICE_STADIUMS } from '../src/render/stadium';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

const custom = (d: Difficulty) => createCustomSchool('青雲', '福岡県', false, DEFAULT_NEW_UNIFORM, '', d);
function start(d: Difficulty, seed = 'level'): GameState {
  const g = createNewGame(custom(d), null, seed);
  g.quota.unlimited = true;
  setGame(g);
  return game();
}
const hurt = (p: Player, days: number) => (p.injury = { severity: 'MODERATE', totalDays: days, daysRemaining: days });

describe('新規高校の難易度', () => {
  it.each([['HARD', 500_000, 10, 'E'], ['NORMAL', 1_000_000, 30, 'D'], ['EASY', 1_000_000, 30, 'C']] as const)('%s：部費・部員・ランクが、どの種でも決めたとおり', (d, funds, members, rank) => {
    for (let i = 0; i < 40; i++) {
      const g = createNewGame(custom(d), null, `seed-${i}`);
      expect([g.funds, g.roster.length, strengthOf(g, g.school).rank]).toEqual([funds, members, rank]);
      expect(g.roster.some((p) => p.position === 'P')).toBe(true);
      if (d === 'HARD') expect(g.roster.every((p) => p.grade === 1)).toBe(true);
      // 監督就任の画面で見せる強さと同じ
      expect(startOf(`seed-${i}`, custom(d), 2026).strength).toEqual(strengthOf(g, g.school));
    }
  });
  it.each(['HARD', 'NORMAL', 'EASY'] as const)('%s：割り振った数字が、そのまま始めたときの戦力になる', (d) => {
    const points = powerTotal(DIFFICULTIES[d].powers);
    expect(powerRank(points)).toBe(DIFFICULTIES[d].rank);
    // 1つに集めた、極端な割り振りも確かめる
    const top = Math.min(20, points - 3);
    const rest = points - top - 2;
    const wild = [{ batting: top, defense: 1, pitching: 1, running: rest }, { batting: 1, defense: top, pitching: rest, running: 1 }, { batting: rest, defense: 1, pitching: top, running: 1 }, { batting: 1, defense: rest, pitching: 1, running: top }];
    for (let i = 0; i < 60; i++) {
      const powers = i < 20 ? wild[i % 4] : splitTotal(points, new Rng(`split/${i}`));
      const g = createNewGame(createCustomSchool('青雲', '福岡県', false, DEFAULT_NEW_UNIFORM, '', d, powers), null, `points-${i}`);
      expect(strengthOf(g, g.school).powers).toEqual(powers);
    }
  });
  it('実在校の始まり方は変わらない', () => {
    const s = schoolsOf('福岡県')[3];
    const g = createNewGame(s, null, 'real');
    expect(g.school).toBe(s);
    expect(g.roster).toHaveLength(30);
  });
});

describe('部員10人で始める1年', () => {
  it('夏の大会・新チーム・卒業式を越えて、翌年4月に20人になる', () => {
    start('HARD');
    for (let i = 0; i < 150 && !(game().date.year === 2027 && game().date.month === 4 && game().date.day >= 8); i++) {
      const due = matchToday(game());
      if (due) {
        expect(validStarters(currentLineup())).toBe(true);
        const foe = createFixture(game(), due.match.opponent, PRACTICE_STADIUMS.practiceA).roster;
        const own = { ...buildTeamProfile(game().school.id, '青雲', game().roster), lineup: currentLineup().filter((l) => !hasDh(currentLineup()) || l.pos !== 'P').map((l) => game().roster.find((p) => p.id === l.playerId)!) };
        for (let k = 0, done = false; !done; k++) {
          const g = simulateGame(buildTeamProfile(due.match.opponent.id, '相手', foe), own, new Rng(`${i}/${k}`));
          if (g.winnerId === game().school.id) continue;
          done = finishOfficialMatch(g);
          expect(done).toBe(true);
        }
      }
      advanceGame('WEEK');
    }
    expect(game().date).toMatchObject({ year: 2027, month: 4 });
    expect([1, 2, 3].map((g) => game().roster.filter((p) => p.grade === g).length)).toEqual([10, 10, 0]);
    expect(game().log.some((l) => l.includes('0名'))).toBe(false);
    expect(loadSave()!.school.difficulty).toBe('HARD');
  }, 60_000);

  it.each([1, 2, 4])('けが人が%i人いても、9人そろって最後まで試合ができる', (n) => {
    const s = start('HARD');
    currentLineup();
    s.roster.slice(0, n).forEach((p, i) => hurt(p, 30 - i));
    const slots = currentLineup();
    expect(validStarters(slots)).toBe(true);
    const out = slots.filter((l) => s.roster.find((p) => p.id === l.playerId)!.injury);
    // 9人に足りない分だけ、けがの軽い選手が出る
    expect(new Set(out.map((l) => l.playerId)).size).toBe(n - 1);
    expect(out.some((l) => l.playerId === s.roster[0].id)).toBe(false);
    const foe = createFixture(s, schoolsOf('福岡県')[5], PRACTICE_STADIUMS.practiceA);
    const m = createLiveMatch({
      matchId: `few-${n}`, tournamentTitle: 't', roundName: 'r', stadium: PRACTICE_STADIUMS.practiceA,
      teamA: { id: 'A', name: 'A', prefecture: '福岡県', isPlayerTeam: false, uniform: foe.opponent.uniform, roster: foe.roster, starters: foe.starters },
      teamB: { id: 'B', name: 'B', prefecture: '福岡県', isPlayerTeam: true, uniform: s.school.uniform, roster: s.roster, starters: slots },
    });
    expect(new Set(m.teamB.lineup.map((p) => p.id)).size).toBe(9);
    expect(m.teamB.pitcher.player.id).toBe(slots.find((l) => l.pos === 'P')!.playerId);
    const rng = new Rng(`few/${n}`);
    for (let i = 0; i < 2000 && !m.isGameOver; i++) stepPitch(m, rng);
    expect(m.isGameOver).toBe(true);
  });
});
