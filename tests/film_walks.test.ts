import { describe, expect, it } from 'vitest';
import { planAlpsRun } from '../src/render/alpsRun';
import { planStrides, strideAt, strideCount } from '../src/render/ceremony/strides';
import { fieldToLine } from '../src/render/openingPlan';
import { STADIUMS } from '../src/render/stadium';

describe('式典の歩き', () => {
  const stairs = { from: 1.8, steps: 6, treadM: 0.3, riseM: 1 / 6 };
  const way = planStrides([{ x: 0, z: 3.3 }, { x: 0, z: -1.5 }, { x: -5, z: -3.3 }], [1], stairs);
  const floor = (s: number): number => Math.min(6, Math.max(0, Math.floor((s - stairs.from) / stairs.treadM + 1e-6) + 1)) / 6;

  it('着いている足はすべらず、いつも床か段の上にある', () => {
    for (let i = 0; i < strideCount(way); i++) {
      const stance = (k: number) => strideAt(way, k).feet.find((f) => !f.air || k === i)!;
      const on = way.feet[i + 1];
      for (const k of [i + 0.2, i + 0.5, i + 0.9]) expect(strideAt(way, k).feet.filter((f) => !f.air)).toEqual([{ s: on.s, y: on.y, air: false, roll: 0 }]);
      expect(stance(i + 0.5).y).toBeCloseTo(floor(on.s));
    }
  });

  it('体は後戻りせず、段をのぼって舞台の高さに着く', () => {
    let last = strideAt(way, 0);
    expect(last.y).toBe(0);
    for (let k = 0.1; k <= strideCount(way); k += 0.1) {
      const now = strideAt(way, k);
      expect(now.s).toBeGreaterThanOrEqual(last.s - 1e-9);
      expect(now.y).toBeGreaterThanOrEqual(last.y - 1e-9);
      expect(now.y - last.y).toBeLessThan(0.06);
      last = now;
    }
    expect(last.y).toBeCloseTo(1);
  });
});

describe('優勝のあと、アルプスへ走る', () => {
  const line = Array.from({ length: 20 }, (_, i) => ({ x: (i - 9.5) * 0.74, z: -1.9 }));
  it.each([1, -1] as const)('自校の側のアルプスの前に、ぶつからずに並ぶ（%i）', (side) => {
    const planOf = (q: number) => planAlpsRun(STADIUMS.koshien, side, line, (i) => ((i * 7 + q * 3 + ((i * q) % 4)) % 11) / 10);
    for (let q = 0; q < 6; q++) {
      const run = planOf(q);
      let near = Infinity;
      for (let t = 0; t <= run.allSec + 0.1; t += 0.1) {
        const at = run.men.map((m) => m.at(t));
        at.forEach((a, i) => at.slice(i + 1).forEach((b) => { near = Math.min(near, Math.hypot(a.x - b.x, a.z - b.z)); }));
      }
      expect(near).toBeGreaterThan(0.45);
    }
    const plan = planOf(0);
    for (const m of plan.men) {
      const { s, p } = fieldToLine(side, m.at(plan.allSec + 1));
      expect(s).toBeGreaterThan(64);
      expect(p).toBeGreaterThan(0);
      expect(p).toBeLessThan(plan.wallM);
    }
    // 約15秒で着き、全員が同時には着かない
    expect(plan.allSec).toBeGreaterThan(11);
    expect(plan.allSec).toBeLessThan(17);
    expect(plan.allSec - Math.min(...plan.men.map((m) => m.arriveSec))).toBeGreaterThan(1);
  });
});
