import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validStarters } from '../src/core/lineup';
import { opponentPowers } from '../src/core/opponents';
import { schoolsOf, createCustomSchool, DEFAULT_NEW_UNIFORM } from '../src/core/schools';
import { buildLineup, currentLineup, POS_ALL } from '../src/game/lineup';
import { matchToday } from '../src/game/qualifier';
import { simulateGame, type TeamProfile } from '../src/core/matchSim';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import type { Player } from '../src/core/types';
import { advanceGame, finishOfficialMatch, assignJerseys, createNewGame, game, loadSave, setGame, type GameState } from '../src/game/state';
import { startOf, strengthOf } from '../src/game/strength';

const SAVE = 'kokosim5.save.v1';
let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

const school = schoolsOf('鳥取県')[3];
/** 7月の大会のあとから始めて、行事だけで進める */
function start(date: GameState['date'], s = school): GameState {
  const g = createNewGame(s, '監督', 'cycle');
  g.date = date;
  g.quota.unlimited = true;
  g.assignments = Object.fromEntries(g.roster.map((p) => [p.id, 'REST' as const]));
  setGame(g);
  return game();
}
/** 秋の大会の試合は、敗れて先へ進む（相手が先攻、自校が後攻） */
function loseToday(): void {
  const s = game();
  const { match } = matchToday(s)!;
  const side = (id: string, roster: Player[]): TeamProfile => {
    const lineup = buildLineup(roster).map((l) => roster.find((p) => p.id === l.playerId)!);
    return { id, name: id, lineup, pitchers: roster.filter((p) => p.position === 'P') };
  };
  for (let i = 0; ; i++) {
    const g = simulateGame(side(match.opponent.id, createOpponentRoster(s.worldSeed, match.opponent, 2026, 'AUTUMN')), side(s.school.id, s.roster), new Rng(`lose/${i}`));
    if (g.winnerId === s.school.id) continue;
    expect(finishOfficialMatch(g)).toBe(true);
    return;
  }
}
function until(month: number, day: number): void {
  for (let i = 0; i < 60 && !(game().date.month === month && game().date.day === day); i++) {
    if (matchToday(game())) loseToday();
    expect(matchToday(game())).toBeNull();
    advanceGame('MONTH');
  }
  expect([game().date.month, game().date.day]).toEqual([month, day]);
}
const grades = () => [1, 2, 3].map((g) => game().roster.filter((p) => p.grade === g).length);

describe('自校の1年', () => {
  it('9月1日に3年生が引退し、3月1日に卒業、4月8日に10人が入る', () => {
    start({ year: 2026, month: 8, day: 10 });
    const seniors = game().roster.filter((p) => p.grade === 3).map((p) => p.id);
    currentLineup();
    until(9, 1);
    expect(grades()).toEqual([10, 10, 0]);
    expect(game().lastGraduates.map((p) => p.id)).toEqual(seniors);
    expect(seniors.some((id) => id in game().assignments || id in game().jersey)).toBe(false);
    expect(validStarters(currentLineup())).toBe(true);
    expect(currentLineup().every((l) => game().roster.some((p) => p.id === l.playerId))).toBe(true);
    until(3, 1);
    expect(grades()).toEqual([10, 10, 0]);
    expect(game().lastGraduates.map((p) => p.id)).toEqual(seniors);
    until(4, 8);
    expect(grades()).toEqual([10, 10, 10]);
    expect(game().roster.filter((p) => p.grade === 1).some((p) => p.position === 'P')).toBe(true);
    expect(new Set(game().roster.map((p) => p.id)).size).toBe(30);
  }, 60_000);

  it('3年生が残ったままの、前のセーブを秋に開くと、引退した形になる', () => {
    const s = start({ year: 2026, month: 8, day: 10 });
    s.date = { year: 2026, month: 11, day: 3 };
    const raw = JSON.stringify(s);
    store.set(SAVE, raw);
    const loaded = loadSave()!;
    expect(loaded.roster).toHaveLength(20);
    expect(loaded.lastGraduates).toHaveLength(10);
  });
});

describe('画面に出す戦力', () => {
  it('監督就任の前に見せる戦力と、始めたときの自校の戦力が同じ', () => {
    for (const s of [school, createCustomSchool('青雲', '福岡県', false, DEFAULT_NEW_UNIFORM, '')]) {
      const g = createNewGame(s, '監督', 'seed-x');
      expect(strengthOf(g, s)).toEqual(startOf('seed-x', s, 2026).strength);
      // 新規高校は、割り振りどおりになるように調整した戦力から作る
      expect(strengthOf(g, s).powers).toEqual(opponentPowers('seed-x', g.school, { schoolYear: 2026, term: 'SUMMER' }));
    }
  });

  it('部員を育てた年ほど、4月に入る1年生が良い', () => {
    const fresh = (up: number) => {
      const g = start({ year: 2027, month: 4, day: 7 });
      g.roster = g.roster.filter((p) => p.grade !== 3);
      for (const p of g.roster) for (const k of ['power', 'contact', 'eye', 'speed', 'fielding', 'arm', 'form', 'control', 'breaking'] as const) p.abilities[k] = Math.min(95, p.abilities[k] + up);
      until(4, 8);
      const list = game().roster.filter((p) => p.grade === 1);
      expect(list).toHaveLength(10);
      return list.reduce((a, p) => a + p.abilities.contact + p.abilities.speed + p.abilities.fielding, 0) / 30;
    };
    expect(fresh(25)).toBeGreaterThan(fresh(0) + 12);
  });
  it('自校の部員が育つと、自校の戦力も上がる', () => {
    const s = start({ year: 2026, month: 5, day: 1 });
    const before = strengthOf(s, s.school).powers;
    for (const p of s.roster) p.abilities.power = p.abilities.contact = 90;
    const after = strengthOf(s, s.school).powers;
    expect(after.batting).toBeGreaterThan(before.batting);
    expect({ ...after, batting: 0 }).toEqual({ ...before, batting: 0 });
  });
});

describe('背番号', () => {
  it('先発は守備位置の番号、控えは10番からで、同じ番号は無い', () => {
    const { roster } = createNewGame(schoolsOf('福岡県')[3], '監督', 'jersey');
    const jersey = assignJerseys(roster);
    for (const l of buildLineup(roster)) expect(jersey[l.playerId]).toBe(POS_ALL.indexOf(l.pos) + 1);
    expect(Object.values(jersey).sort((a, b) => a - b)).toEqual(roster.map((_, i) => i + 1));
  });
});
