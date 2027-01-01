import { describe, expect, it } from 'vitest';
import { carryOver, FAME_POINTS, famePoints, fameYearOf, fameYearOfCup, reachesOf } from '../src/core/fame';
import { bracketOf, type Bracket } from '../src/core/tournament';

/** a0 が必ず勝ち上がる、番号の小さい学校が勝つ大会 */
const played = (n: number, until = Infinity): Bracket => {
  const b = bracketOf(Array.from({ length: n }, (_, i) => ({ id: `a${i}`, name: `a${i}` })));
  b.matches.slice(0, until).forEach((round, r) => round.forEach((m, i) => {
    m.winner = m.a;
    const next = b.matches[r + 1]?.[i >> 1];
    if (next) next[i % 2 ? 'b' : 'a'] = m.winner;
  }));
  return b;
};
const points = (kind: Parameters<typeof famePoints>[0], b: Bracket, asPref = false) => famePoints(kind, [{ main: true, sim: { bracket: b } }], asPref);

describe('名声度の点', () => {
  it('いちばん上の成績の点だけが入り、勝ち数の点を足す', () => {
    const pref = points('SUMMER', played(16));
    expect(pref.get('a0')).toBe(4 + 25);
    expect(pref.get('a8')).toBe(3 + 15);
    expect(pref.get('a4')).toBe(2 + 10);
    expect(pref.get('a2')).toBe(1 + 3);
    expect(pref.get('a1') ?? 0).toBe(0);
    const koshien = points('SENBATSU', played(32));
    expect([0, 16, 8, 4, 2].map((i) => koshien.get(`a${i}`))).toEqual([10 + 120, 8 + 70, 6 + 50, 4 + 30, 2]);
    expect(points('JINGU', played(8)).get('a0')).toBe(3 + 30);
  });
  it('県大会の本戦がない都道の本大会は、県大会の成績の点も入る', () => {
    expect(points('AUTUMN_AREA', played(8), true).get('a0')).toBe(3 + 30 + 25);
  });
  it('予選の勝ちは勝ち数だけ、不戦勝は数えない。途中の大会は、そこまでの分', () => {
    expect(famePoints('AUTUMN', [{ main: false, sim: { bracket: played(8) } }]).get('a0')).toBe(3);
    const bye = bracketOf([{ id: 'x', name: 'x' }, null]);
    expect(famePoints('AUTUMN', [{ main: false, sim: { bracket: bye } }]).get('x')).toBeUndefined();
    expect(reachesOf({ bracket: played(16, 1) }).get('a0')).toBe(8);
    expect(reachesOf({ bracket: played(16, 0) }).size).toBe(0);
  });
  it('秋から翌年の夏までが1年度で、3分の1の端数は切り捨てる', () => {
    expect(fameYearOf({ year: 2026, month: 8, day: 31 })).toBe(2026);
    expect(fameYearOf({ year: 2026, month: 9, day: 1 })).toBe(2027);
    expect([fameYearOfCup('AUTUMN', 2026), fameYearOfCup('SENBATSU', 2026), fameYearOfCup('KOSHIEN', 2027)]).toEqual([2027, 2027, 2027]);
    expect(carryOver(200)).toBe(66);
    expect(FAME_POINTS.KOSHIEN[1]).toBe(120);
  });
});
