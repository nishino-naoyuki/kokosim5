import { describe, expect, it, vi } from 'vitest';
import type { GameDate } from '../src/core/calendar';
import { buildTeamProfile, simulateGame } from '../src/core/matchSim';
import { createOpponentRoster, seasonOf } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { findSchool, schoolsOf, type SchoolEntry } from '../src/core/schools';
import { tournamentRecords } from '../src/core/tournamentSim';
import { createCupFixture } from '../src/game/cupMatch';
import { ownStatNote, rivalStats } from '../src/game/playerStats';
import { matchToday, otherQualifier, summerAreas } from '../src/game/qualifier';
import { schoolCups } from '../src/game/schoolCups';
import { advanceGame, createNewGame, finishOfficialMatch, game, setGame, type GameState } from '../src/game/state';

const PREF = '佐賀県';
const at = (s: GameState, date: GameDate): GameState => ({ ...s, date });
const day = (month: number, d: number, year = 2026): GameDate => ({ year, month, day: d });
const base = createNewGame(schoolsOf(PREF)[3], '監督', 'cups');
const menOf = (s: GameState, x: SchoolEntry) => {
  const { schoolYear, term, months } = seasonOf(s.date);
  return createOpponentRoster(s.worldSeed, x, schoolYear, term, undefined, months);
};
const boxText = (r: ReturnType<ReturnType<typeof rivalStats>['rows']>[number]['record']) => JSON.stringify([r?.bat ?? null, r?.pit ?? null]);

describe('相手校の選手の成績は、どの画面から見ても同じ試合の集計から出る', () => {
  it('公式戦の前は成績がなく、その理由が出る', () => {
    const s = at(base, day(4, 20));
    const x = schoolsOf('岩手県')[0];
    const stats = rivalStats(s, x);
    const p = menOf(s, x)[0];
    expect(stats.rows(p.id).every((r) => !r.record)).toBe(true);
    expect(stats.note(p)).toContain('まだない');
    expect(ownStatNote(s, s.roster[0].id)).toContain('まだ試合がない');
  });

  it('自校と関係のない県の学校でも、夏の大会の成績が、トーナメント表の成績と同じになる。負けた学校も同じ', () => {
    const s = at(base, day(7, 28));
    const area = summerAreas('岩手県')[0];
    const sim = otherQualifier(s, area);
    const records = tournamentRecords(sim);
    const first = sim.bracket.matches[0].find((m) => m.a && m.b)!;
    const loser = first.winner!.id === first.a!.id ? first.b!.id : first.a!.id;
    for (const id of [loser, first.winner!.id]) {
      const x = findSchool(id)!;
      const stats = rivalStats(s, x);
      const men = menOf(s, x).filter((p) => records.has(p.id));
      expect(men.length).toBeGreaterThan(8);
      for (const p of men) {
        const row = stats.rows(p.id).find((r) => r.label === '今大会')!;
        expect(boxText(row.record)).toBe(boxText(records.get(p.id)));
        expect(stats.note(p)).toContain('夏の岩手大会');
      }
    }
  });

  it('出ていない選手には、試合数と、出場していないことが出る', () => {
    const s = at(base, day(7, 28));
    const x = schoolsOf('岩手県')[0];
    const stats = rivalStats(s, x);
    const p = menOf(s, x).find((m) => stats.rows(m.id).every((r) => !r.record))!;
    expect(stats.note(p)).toMatch(/公式戦\d+試合.*(出場|登板)していない/);
  });

  it('県大会を勝ち抜いた学校は、地区大会の分も足される', () => {
    const s = at(base, day(6, 5));
    const went = schoolsOf('福岡県').map((x) => schoolCups(s, x)).filter((c) => c.some((k) => k.kind === 'SPRING_AREA'));
    expect(went.length).toBeGreaterThan(0);
    expect(went[0].map((c) => c.kind)).toEqual(['SPRING', 'SPRING_AREA']);
  });

  it('甲子園に出た学校は、8月に甲子園の試合の成績が今大会になる', () => {
    const s = at(base, day(8, 23));
    const champions = schoolsOf('秋田県').map((x) => ({ x, cups: schoolCups(s, x) })).filter((c) => c.cups.some((k) => k.kind === 'KOSHIEN'));
    expect(champions).toHaveLength(1);
    const { x, cups } = champions[0];
    expect(cups.at(-1)!.boxes.length).toBeGreaterThan(0);
    const stats = rivalStats(s, x);
    const ace = cups.at(-1)!.boxes[0].pit[0][0];
    const [now, year] = stats.rows(ace);
    expect(now.record!.pit!.outs).toBeGreaterThan(0);
    expect(year.record!.pit!.outs).toBeGreaterThan(now.record!.pit!.outs);
  }, 60_000);

  it('対戦前に出る成績と、高校の詳細から見る成績が同じ', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    try {
      const s = createNewGame(schoolsOf(PREF)[0], '監督', 'cups-own');
      Object.assign(s, { date: day(6, 10) });
      s.quota.unlimited = true;
      setGame(s);
      let seen = 0;
      for (let i = 0; i < 60 && seen < 3; i++) {
        const due = matchToday(game());
        if (!due) {
          advanceGame('WEEK');
          continue;
        }
        const f = createCupFixture(game())!;
        const stats = rivalStats(game(), f.opponent);
        for (const p of f.roster) expect(boxText(stats.rows(p.id)[0].record)).toBe(boxText(f.records!.get(p.id)));
        if (f.roster.some((p) => f.records!.get(p.id)?.bat.ab)) seen++;
        const me = buildTeamProfile(game().school.id, '自校', game().roster);
        for (let k = 0, won = false; !won; k++) {
          const g = simulateGame(buildTeamProfile(f.opponent.id, '相手', f.roster), me, new Rng(`${i}/${k}`));
          won = g.winnerId === game().school.id && finishOfficialMatch(g);
        }
      }
      expect(seen).toBe(3);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 60_000);
});
