import { describe, expect, it } from 'vitest';
import type { BatLine } from '../src/core/matchSim';
import { avgText, battingText, battingWithToday } from '../src/ui/statTable';
import { createOpponentRoster, levelOfPower } from '../src/core/opponents';
import { YEAR_LUCK } from '../src/core/newcomers';
import { schoolsOf } from '../src/core/schools';
import { champion } from '../src/core/tournament';
import { battingAverage, simulateTournament, squadOf, tournamentRecords } from '../src/core/tournamentSim';

const WORLD = { worldSeed: 'w', schoolYear: 2026 };
const list = schoolsOf('福岡県');
const sim = simulateTournament(list, 'cup', WORLD);
const total = (lines: [string, BatLine][], k: keyof BatLine) => lines.reduce((s, [, l]) => s + l[k], 0);
const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

describe('相手校の選手', () => {
  it('主力の打力と守備力、エースの投手力は、学校の戦力に合う', () => {
    const near = list.slice(0, 40).map((s) => {
      const { roster, starters } = squadOf(WORLD, s);
      const men = starters.filter((l) => l.pos !== 'P').map((l) => roster.find((p) => p.id === l.playerId)!.abilities);
      const ace = roster.find((p) => p.id === starters.find((l) => l.pos === 'P')!.playerId)!.abilities;
      // 新入生は外れの幅のほうが大きいので、長い目で見た能力は、その平均の分だけ戦力より低い（総合1点は能力0.675）
      const luck = avg([...YEAR_LUCK[s.steadiness as 1 | 2 | 3 | 4 | 5]]) * 0.675;
      return [
        avg(men.map((a) => (a.power + a.contact + a.eye) / 3)) - levelOfPower(s.powers.batting) - 2 - luck,
        avg(men.map((a) => (a.fielding + a.arm + a.reaction + a.judgment) / 4)) - levelOfPower(s.powers.defense) - luck,
        (ace.arm + ace.form + ace.control + ace.breaking) / 4 - levelOfPower(s.powers.pitching) - 4 - luck, // 投手の能力は、ほかの戦力より4低く作る（newcomers.ts の POSITION_BIAS）
      ];
    });
    for (const i of [0, 1, 2]) expect(Math.abs(avg(near.map((n) => n[i])))).toBeLessThan(1.5);
  });

  it('翌年も同じ選手が同じIDで残り、全体としては能力が伸びている', () => {
    const grown: number[] = [];
    for (const s of list.slice(0, 40)) {
      const now = createOpponentRoster('w', s, 2026);
      const next = new Map(createOpponentRoster('w', s, 2027).map((p) => [p.id, p]));
      expect(new Set(now.map((p) => p.id)).size).toBe(30);
      for (const p of now) {
        const later = next.get(p.id);
        expect(Boolean(later)).toBe(p.grade < 3);
        if (!later) continue;
        expect([later.name, later.faceSeed, later.personality, later.grade]).toEqual([p.name, p.faceSeed, p.personality, p.grade + 1]);
        grown.push(later.abilities.contact - p.abilities.contact);
      }
    }
    expect(avg(grown)).toBeGreaterThan(3);
  });
});

describe('他校同士の試合の成績', () => {
  it('選手の成績を足すと、必ず試合のスコアになる', () => {
    for (const g of sim.results.values()) {
      for (const [bat, pit, runs, hits] of [[g.boxA, g.boxB, g.scoreA, g.hitsA], [g.boxB, g.boxA, g.scoreB, g.hitsB]] as const) {
        const pitched = (k: 'r' | 'er' | 'h' | 'k' | 'hr' | 'bb') => pit.pit.reduce((s, [, l]) => s + l[k], 0);
        expect(total(bat.bat, 'h')).toBe(hits);
        expect(pitched('h')).toBe(hits);
        expect(pitched('r')).toBe(runs);
        expect(pitched('er')).toBeLessThanOrEqual(runs);
        for (const k of ['k', 'hr', 'bb'] as const) expect(pitched(k)).toBe(total(bat.bat, k));
        expect(total(bat.bat, 'rbi')).toBeLessThanOrEqual(runs);
        for (const [, l] of bat.bat) expect(l.ab + l.bb).toBeLessThanOrEqual(l.pa);
      }
      const all = [...g.boxA.pit, ...g.boxB.pit].map(([, l]) => l);
      expect(all.reduce((s, l) => s + l.win, 0)).toBe(1);
      expect(all.reduce((s, l) => s + l.loss, 0)).toBe(1);
      const winners = g.scoreA > g.scoreB ? g.boxA : g.boxB;
      expect(winners.pit.some(([, l]) => l.win)).toBe(true);
    }
  });

  it('決勝で当たる相手には、そこまでの打率が付いている（全員 .000 にならない）', () => {
    const last = sim.bracket.matches[sim.bracket.rounds - 1][0];
    const before = tournamentRecords(sim, last.round);
    for (const t of [last.a!, last.b!]) {
      const { roster, starters } = squadOf(WORLD, list.find((s) => s.id === t.id)!);
      const avgs = starters.map((l) => battingAverage(before.get(l.playerId)!.bat)!);
      expect(new Set(avgs).size).toBeGreaterThan(5);
      expect(avg(avgs)).toBeGreaterThan(0.2);
      expect(avg(avgs)).toBeLessThan(0.45);
      expect(roster.some((p) => before.get(p.id)?.pit?.outs)).toBe(true);
    }
    const champ = squadOf(WORLD, list.find((s) => s.id === champion(sim.bracket)!.id)!).starters[0].playerId;
    expect(tournamentRecords(sim).get(champ)!.bat.games).toBe(before.get(champ)!.bat.games + 1);
  });

  it('自校は、育てている部員とスタメンで出る', () => {
    const roster = createOpponentRoster('my', list[0], 2026).map((p, i) => ({ ...p, id: `me${i}` }));
    const starters = roster.slice(2, 11).map((p, i) => ({ order: i + 1, pos: p.position, playerId: p.id }));
    const cup = simulateTournament(list, 'cup', { ...WORLD, mine: { schoolId: list[0].id, roster, starters } });
    const record = tournamentRecords(cup);
    expect(starters.every((l) => record.get(l.playerId)!.bat.pa > 0)).toBe(true);
  });
});

describe('試合中に出す打率', () => {
  it('打席のアップの字幕も右のカードも、大会の成績に今日の打席を足した同じ値になる', () => {
    const past = { pa: 5, ab: 4, h: 1, hr: 0 } as BatLine;
    const now = battingWithToday(past, { atBats: 2, hits: 2, homeRuns: 1 }, 3);
    expect(now).toEqual({ pa: 8, ab: 6, h: 3, hr: 1 });
    expect(battingText(now)).toBe(`打率${avgText(now)} 1本`);
    expect(avgText(now)).toBe('.500');
    expect(battingText(battingWithToday(undefined, undefined, 0))).toBe('');
  });
});
