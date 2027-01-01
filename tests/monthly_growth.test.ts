import { describe, expect, it } from 'vitest';
import { addDays, dateKey, type GameDate } from '../src/core/calendar';
import { GROWTH_TYPE_TABLE } from '../src/core/constants';
import { createOpponentRoster, monthsOf, opponentCores, opponentPowers, seasonOf } from '../src/core/opponents';
import { powerRank, powerTotal } from '../src/core/schoolPower';
import { allSchools, schoolsOf } from '../src/core/schools';
import { createFixture } from '../src/game/fixture';
import { otherQualifier, summerAreas } from '../src/game/qualifier';
import { runCup } from '../src/game/season';
import { createNewGame, type GameState } from '../src/game/state';
import { PREFECTURE_STADIUMS } from '../src/render/stadium';

const day = (year: number, month: number, d: number): GameDate => ({ year, month, day: d });
const rosterOn = (date: GameDate, x = schoolsOf('福岡県')[3]) => {
  const { schoolYear, term, months } = seasonOf(date);
  return createOpponentRoster('monthly', x, schoolYear, term, undefined, months);
};

describe('相手校の部員の、毎月の成長', () => {
  it('伸びた回数は、4月8日からの年度で、毎月1日に1つ増える', () => {
    expect([[4, 8], [4, 30], [5, 1], [8, 31], [9, 1], [12, 31], [1, 1], [3, 31], [4, 1], [4, 7]].map(([m, d]) => monthsOf(day(2026, m, d)))).toEqual([0, 0, 1, 4, 5, 8, 9, 11, 12, 12]);
  });

  it('能力が変わるのは1日だけ。入学式をはさんでも、進級の前後で同じ能力になる', () => {
    let before = rosterOn(day(2027, 4, 8));
    for (let d = day(2027, 4, 9); dateKey(d) < '2028-04-08'; d = addDays(d, 1)) {
      const now = rosterOn(d);
      const was = new Map(before.map((p) => [p.id, p]));
      const moved = now.filter((p) => JSON.stringify(p.abilities) !== JSON.stringify(was.get(p.id)!.abilities)).length;
      if (d.day === 1) expect(moved).toBeGreaterThan(0);
      else expect(moved).toBe(0);
      before = now;
    }
    const next = new Map(rosterOn(day(2028, 4, 8)).map((p) => [p.id, p]));
    for (const p of before) expect([next.get(p.id)!.grade, next.get(p.id)!.abilities]).toEqual([p.grade + 1, p.abilities]);
  }, 60_000);

  it('1年の伸びは、成長の速さと学年で決まる', () => {
    const at = (date: GameDate, x: (typeof all)[number]) => opponentCores('monthly', x, seasonOf(date));
    const all = allSchools().filter((_, i) => i % 40 === 0);
    for (const x of all) {
      const [a, b] = [at(day(2027, 9, 1), x), at(day(2028, 4, 1), x)];
      a.forEach((p, i) => {
        const grade = i < a.length / 2 ? 2 : 1;
        const gain = (GROWTH_TYPE_TABLE[p.growthType].byGrade[grade] * 6 * 7) / 12;
        if (b[i].abilities.contact < 97 && p.abilities.contact > 5) expect(Math.abs(b[i].abilities.contact - p.abilities.contact - gain)).toBeLessThanOrEqual(1);
      });
    }
  });

  it('月が進んでも、強さのランクの分かれ方はほとんど変わらない', () => {
    const all = allSchools().filter((_, i) => i % 12 === 0);
    const mean = [day(2028, 4, 8), day(2028, 8, 5), day(2028, 9, 5), day(2028, 11, 15), day(2029, 3, 19)].map((d) => {
      const totals = all.map((x) => powerTotal(opponentPowers('monthly', x, seasonOf(d))));
      return [totals.reduce((a, b) => a + b, 0) / all.length, totals.filter((t) => ['S', 'A'].includes(powerRank(t))).length / all.length];
    });
    for (const [total, top] of mean) {
      expect(Math.abs(total - mean[0][0])).toBeLessThan(1);
      expect(Math.abs(top - mean[0][1])).toBeLessThan(0.02);
    }
  });
});

describe('大会の名簿', () => {
  const game = (date: GameDate): GameState => Object.assign(createNewGame(schoolsOf('福岡県')[0], null, 'monthly-cup'), { date });
  const summary = (sim: { results: Map<string, { scoreA: number; scoreB: number }> }, keys: Iterable<string>) => [...keys].map((k) => [k, sim.results.get(k)!.scoreA, sim.results.get(k)!.scoreB]);

  it('6月に開幕した大会は、7月になっても6月の能力のまま。終わった試合の結果も変わらない', () => {
    const area = summerAreas('沖縄県')[0];
    const first = otherQualifier(game(day(2026, 6, 28)), area);
    const later = otherQualifier(game(day(2026, 7, 31)), area);
    expect(first.months).toBe(2);
    expect(later.months).toBe(2);
    expect(first.results.size).toBeGreaterThan(0);
    expect(later.results.size).toBeGreaterThan(first.results.size);
    expect(summary(later, first.results.keys())).toEqual(summary(first, first.results.keys()));
    const [id, squad] = [...later.squads][0];
    const x = schoolsOf('沖縄県').find((s) => s.id === id)!;
    expect(squad.roster.map((p) => p.abilities)).toEqual(createOpponentRoster('monthly-cup', x, 2026, 'SUMMER', undefined, 2).map((p) => p.abilities));
  });

  it('秋の大会も、10月に入る前と後で同じ', () => {
    const [a, b] = [day(2026, 9, 20), day(2026, 10, 5)].map((d) => runCup(game(d), 'AUTUMN', '鳥取県')!.stages[0].groups[0].sim);
    expect([a.months, b.months]).toEqual([5, 5]);
    expect(summary(b, a.results.keys())).toEqual(summary(a, a.results.keys()));
  });

  it('前の版のセーブで開幕していた大会は、前の数え方のまま。次の大会から毎月の成長になる', () => {
    const area = summerAreas('沖縄県')[0];
    const s = Object.assign(createNewGame(schoolsOf('福岡県')[0], null, 'monthly-old'), { date: day(2026, 6, 28) });
    s.growthSince = dateKey(s.date);
    expect(otherQualifier(s, area).months).toBeUndefined();
    expect(runCup({ ...s, date: day(2026, 9, 20) }, 'AUTUMN', '鳥取県')!.stages[0].groups[0].sim.months).toBe(5);
  });

  it('練習試合の相手は、その月の能力', () => {
    const foe = schoolsOf('福岡県')[5];
    for (const [m, months] of [[5, 1], [8, 4]]) {
      const f = createFixture(game(day(2026, m, 20)), foe, PREFECTURE_STADIUMS['福岡県'].main);
      expect(f.roster.map((p) => p.abilities)).toEqual(createOpponentRoster('monthly-cup', foe, 2026, 'SUMMER', undefined, months).map((p) => p.abilities));
    }
  });
});
