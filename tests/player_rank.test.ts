import { describe, expect, it } from 'vitest';
import { abilityRank, overallRank, pitchVelocity } from '../src/core/abilities';
import { overall } from '../src/core/lineup';
import { createOpponentRoster } from '../src/core/opponents';
import { allSchools } from '../src/core/schools';

describe('評価の文字', () => {
  it('能力は S〜G、総合力は SSS〜G。区切りの数字と、その1つ下で変わる', () => {
    const edges = (rank: (v: number) => string, floors: [number, string, string][]) => {
      for (const [min, at, below] of floors) expect([rank(min), rank(min - 1)]).toEqual([at, below]);
    };
    edges(abilityRank, [[90, 'S', 'A'], [80, 'A', 'B'], [65, 'B', 'C'], [50, 'C', 'D'], [40, 'D', 'E'], [30, 'E', 'F'], [20, 'F', 'G']]);
    edges(overallRank, [[95, 'SSS', 'SS'], [90, 'SS', 'S'], [80, 'S', 'A'], [70, 'A', 'B'], [60, 'B', 'C'], [45, 'C', 'D'], [35, 'D', 'E'], [25, 'E', 'F'], [15, 'F', 'G']]);
    expect([abilityRank(100), abilityRank(0), overallRank(100), overallRank(0)]).toEqual(['S', 'G', 'SSS', 'G']);
  });
  it('画面に出す四捨五入した数字と、評価が食い違わない', () => {
    expect([abilityRank(89.5), abilityRank(89.4)]).toEqual(['S', 'A']);
  });
});

describe('全国の選手の分布', () => {
  const men = allSchools().flatMap((s) => createOpponentRoster('rank', s, 2026));
  const share = (ranks: string[]) => men.filter((p) => ranks.includes(overallRank(overall(p)))).length / men.length;
  const mean = (pitcher: boolean) => {
    const v = men.filter((p) => (p.position === 'P') === pitcher).map(overall);
    return v.reduce((a, b) => a + b, 0) / v.length;
  };
  it('C と D が大半で、S 以上はごくわずか', () => {
    expect(share(['C', 'D'])).toBeGreaterThan(0.6);
    expect(share(['SSS', 'SS', 'S'])).toBeLessThan(0.004);
  });
  it('投手と野手の総合力は、平均がほぼ同じ', () => {
    expect(Math.abs(mean(true) - mean(false))).toBeLessThan(3);
  });
  it('150km/h 以上を投げる投手は、全国で数人〜30人', () => {
    const fast = men.filter((p) => p.position === 'P' && !p.monster && pitchVelocity(p.abilities.arm, p.abilities.form, p.traits) >= 150).length;
    expect(fast).toBeGreaterThanOrEqual(4);
    expect(fast).toBeLessThanOrEqual(30);
  });
});
