import { describe, expect, it } from 'vitest';
import { createAbilities } from '../src/core/abilities';
import { addDays, dateKey, isSunday } from '../src/core/calendar';
import { FACILITY_ITEMS } from '../src/core/facilities';
import { applyDailyGrowth, dailyGain } from '../src/core/growth';
import { heightAt, standardCurve, valuesOf } from '../src/core/growthCurve';
import { generateFreshmen } from '../src/core/newcomers';
import { powersOfRoster } from '../src/core/opponents';
import { givePotential, limitMultiplier, PACES, usualRoom } from '../src/core/potential';
import { Rng } from '../src/core/rng';
import { powerTotal } from '../src/core/schoolPower';
import { allSchools } from '../src/core/schools';
import { processTrainingDay } from '../src/core/training';
import { ABILITY_KEYS, type Player } from '../src/core/types';
import { createNewGame, menuFor } from '../src/game/state';

const player = (over: Partial<Player> = {}): Player => ({
  ...generateFreshmen({ id: 'p', prefecture: '福岡県', baseRating: 40, stability: 60 }, 2026, 'w')[9],
  personality: 'MYPACE', growthType: 'NORMAL', grade: 2, condition: 0, monster: undefined, ...over,
});

describe('能力の限界と成長の速さ', () => {
  it('限界の8割までは同じ速さで伸び、近づくほど伸びにくい', () => {
    expect([40, 80, 85, 90, 95, 98, 99, 100].map((v) => limitMultiplier(v, 100))).toEqual([1, 1, 0.95, 0.85, 0.7, 0.45, 0.35, 0.3]);
    expect(limitMultiplier(92.5, 100)).toBeCloseTo(0.775);
    const at = (power: number) => dailyGain(player({ abilities: { ...createAbilities(50), power }, potential: createAbilities(70) }), 'power', { menu: 'BATTING' });
    expect(at(50)).toBeCloseTo(0.06);
    expect(at(66)).toBeLessThan(at(60));
    expect(at(60)).toBeLessThan(at(50));
  });
  it('どれだけ練習しても、限界は超えない。試合で上がって超えた度胸は下がらない', () => {
    const p = player({ abilities: { ...createAbilities(50), guts: 64 }, potential: createAbilities(60) });
    for (let i = 0; i < 1500; i++) applyDailyGrowth(p, { menu: i % 2 ? 'BATTING' : 'PHYSICAL' });
    expect(p.abilities.power).toBe(60);
    expect(p.abilities.guts).toBe(64);
  });
  it('成長の速い選手ほど、同じ練習でよく伸びる', () => {
    const gain = PACES.map((_, pace) => dailyGain(player({ pace }), 'contact', { menu: 'BATTING' }));
    for (let i = 1; i < gain.length; i++) expect(gain[i]).toBeGreaterThan(gain[i - 1]);
    expect(PACES.reduce((n, x) => n + x.weight, 0)).toBe(100);
  });
  it('同じ選手からは同じ限界が決まり、今の能力より低くならない。もとが高いほど伸びしろは小さい', () => {
    const rooms: number[] = [];
    for (let y = 0; y < 60; y++) {
      for (const p of generateFreshmen({ id: 'a', prefecture: '福岡県', baseRating: 45, stability: 60 }, 2000 + y, 'w')) {
        const q = structuredClone(p);
        givePotential(p, 'w');
        givePotential(q, 'w');
        expect(q).toEqual(p);
        for (const k of ABILITY_KEYS) {
          expect(p.potential![k]).toBeGreaterThanOrEqual(p.abilities[k]);
          expect(p.potential![k]).toBeLessThanOrEqual(99);
        }
        rooms.push(p.potential!.contact - p.abilities.contact);
      }
    }
    // 大化けする選手も、早く頭打ちになる選手もいる
    expect(Math.max(...rooms)).toBeGreaterThan(35);
    expect(Math.min(...rooms)).toBeLessThan(14);
    expect(usualRoom(35)).toBeGreaterThan(usualRoom(55) + 5);
    expect(usualRoom(55)).toBeGreaterThan(usualRoom(75));
  });
  it('標準の線も、限界に近づくとなだらかになる', () => {
    const p = player({ grade: 1, growthType: 'NORMAL', abilities: createAbilities(50), potential: createAbilities(60), pace: 2 });
    const line = standardCurve(p, { x: 0, v: valuesOf(p) }, 'BATTING');
    expect(line[line.length - 1].y).toBeLessThanOrEqual(60);
    expect(heightAt(line, 6) - heightAt(line, 0)).toBeGreaterThan(heightAt(line, 29) - heightAt(line, 23));
  });

  /** 試合をせず、標準の予定だけで years 年を進めたときの、入学式の前の総合 */
  function run(school: ReturnType<typeof allSchools>[number], seed: string, facilities: string[], years: number): number[] {
    const s = createNewGame(school, null, seed);
    const out = [powerTotal(powersOfRoster(s.roster, 'SUMMER'))];
    for (let y = 0; y < years; y++) {
      do {
        const menus = new Map(s.roster.map((p) => [p.id, menuFor(s, p, s.date)]));
        processTrainingDay(s.roster, menus, { isSunday: isSunday(s.date), facilities, month: s.date.month }, new Rng(seed + dateKey(s.date)));
        s.date = addDays(s.date, 1);
        if (s.date.month === 9 && s.date.day === 1) s.roster = s.roster.filter((p) => p.grade < 3);
      } while (s.date.month !== 4 || s.date.day !== 8);
      const total = powerTotal(powersOfRoster(s.roster, 'AUTUMN'));
      out.push(total);
      for (const p of s.roster) p.grade++;
      const fresh = generateFreshmen(s.school, s.date.year, seed, { teamTotal: total });
      for (const p of fresh) givePotential(p, seed);
      s.roster.push(...fresh);
    }
    return out;
  }
  it('10年続けても、練習だけで全国の頂点にはならない。設備をそろえると、もっと強くなる', () => {
    const all = allSchools().slice().sort((a, b) => a.total - b.total);
    const tools = FACILITY_ITEMS.filter((x) => x.effect).map((x) => x.id);
    const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
    const play = (q: number, f: string[]) => ['a', 'b', 'c'].map((seed) => run(all[Math.floor(all.length * q)], seed, f, 10));
    const [none, full] = [play(0.5, []), play(0.5, tools)];
    if (process.env.SHOW) for (const [q, f] of [[0.1, []], [0.1, tools], [0.5, []], [0.5, tools], [0.97, []], [0.97, tools]] as [number, string[]][]) console.log(q, f.length, play(q, f).map((r) => r.join(' ')).join(' | '));
    const last = (runs: number[][]) => mean(runs.map((r) => r[10]));
    expect(last(none)).toBeGreaterThan(mean(none.map((r) => r[0])) + 5);
    expect(last(none)).toBeLessThan(62);
    expect(last(full)).toBeGreaterThan(last(none) + 5);
    expect(last(full)).toBeLessThan(76);
  }, 60_000);
});
