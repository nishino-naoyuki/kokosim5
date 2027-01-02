import { describe, expect, it } from 'vitest';
import { INTAKE_CAP, intakePowers, rollFreshmen, yearLuck } from '../src/core/newcomers';
import { powerTotal } from '../src/core/schoolPower';
import { allSchools } from '../src/core/schools';
import { Rng } from '../src/core/rng';

/** 強いほど良い1年生が入り続けると、満点に張り付いて毎年同じ学校ばかりが勝つ */
describe('新入生の質の天井', () => {
  const s = allSchools().find((x) => powerTotal(x.powers) <= 70)!;
  const own = (teamTotal: number) => JSON.stringify(rollFreshmen(s, 2030, 'cap', { teamTotal }));
  const cpu = (each: number) => JSON.stringify(rollFreshmen({ ...s, powers: { batting: each, defense: each, pitching: each, running: each } }, 2030, 'cap'));

  it('自校は、総合80でも76のチームと同じ新入生が入る', () => {
    expect(own(80)).toBe(own(INTAKE_CAP));
    expect(own(77)).toBe(own(INTAKE_CAP));
    expect(own(75)).not.toBe(own(INTAKE_CAP));
  });

  it('相手校も同じ天井で決まる', () => {
    expect(cpu(20)).toBe(cpu(INTAKE_CAP / 4));
    expect(cpu(18)).not.toBe(cpu(INTAKE_CAP / 4));
    for (const x of allSchools()) expect(powerTotal(intakePowers(x.powers))).toBeLessThanOrEqual(INTAKE_CAP + 1e-9);
  });

  it('天井より弱い学校の戦力は、そのまま。強い学校も、得意・不得意の順は変わらない', () => {
    expect(intakePowers(s.powers)).toEqual(s.powers);
    const p = intakePowers({ batting: 20, defense: 19, pitching: 20, running: 18 });
    expect(p.batting).toBe(p.pitching);
    expect(p.defense).toBeGreaterThan(p.running);
  });
});

describe('安定度ごとの、新入生の当たり外れ', () => {
  it.each([[5, -2, 2], [4, -4, 4], [3, -6, 6], [2, -9, 9], [1, -12, 12]])('安定度%iは、総合に %i から +%i', (steady, worst, best) => {
    const rng = new Rng('luck');
    const seen = new Set(Array.from({ length: 2000 }, () => yearLuck(steady, rng)));
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: best - worst + 1 }, (_, i) => worst + i));
  });
});
