import { describe, expect, it } from 'vitest';
import { closingBow, planClosing, SHAKE_X_M, shakeAmount } from '../src/render/closingPlan';
import { resultTelop } from '../src/ui/screens/prematch';

const CASES = (['A', 'B'] as const).flatMap((winner) => [false, true].map((walkOff) => ({ winner, walkOff })));

describe('試合終了の整列', () => {
  it.each(CASES)('並ぶ → 告げる → 礼 → 握手の順に進む（$winner の勝ち、サヨナラ $walkOff）', ({ winner, walkOff }) => {
    const p = planClosing(winner, walkOff);
    const order = [p.introSec, p.linedUpSec, p.callSec, p.bowSec, p.stepSec, p.shakeSec, p.releaseSec, p.endSec];
    order.slice(1).forEach((t, i) => expect(t).toBeGreaterThan(order[i]));
    expect(p.introSec > 0).toBe(walkOff);
    expect(p.endSec - p.introSec).toBeLessThan(15);
    expect(p.men.filter((m) => m.won && m.team === winner)).toHaveLength(9);
    // 礼は、9人ずつ向かい合って
    expect(closingBow(p, p.bowSec + 1)).toBeCloseTo(1);
    for (const m of p.men) {
      const at = m.at(p.bowSec + 1);
      expect(at.speedMps).toBe(0);
      expect(Math.sign(at.dirX)).toBe(-Math.sign(at.x));
    }
    // 握手は、同じ所の2人が手の届く近さで
    const hold = p.shakeSec + 1;
    expect(shakeAmount(p, hold)).toBeCloseTo(1);
    for (const m of p.men.filter((x) => x.team === 'A')) {
      const [a, b] = [m.at(hold), p.men.find((x) => x.team === 'B' && x.slot === m.slot)!.at(hold)];
      expect(b.x - a.x).toBeCloseTo(SHAKE_X_M * 2);
      expect(a.z).toBeCloseTo(b.z);
    }
  });

  it('整列へ向かう間も、選手は重ならない', () => {
    for (const { winner, walkOff } of CASES) {
      const p = planClosing(winner, walkOff);
      for (let t = 0; t < p.endSec; t += 0.1) {
        const at = p.men.map((m) => m.at(t)).filter((m) => Math.abs(m.x) < 40);
        at.forEach((a, i) => at.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z), `${t.toFixed(1)}秒`).toBeGreaterThan(0.55)));
      }
    }
  });

  it('結果の帯は、整列の見え方と同じく左に後攻を置き、勝った点に印を付ける', () => {
    const html = resultTelop({ title: '大会', note: '延長10回', teams: [{ name: '先攻校', score: 3 }, { name: '後攻校', score: 4 }] });
    expect(html.indexOf('後攻校')).toBeLessThan(html.indexOf('先攻校'));
    expect(html).toContain('<strong class="win">4</strong>');
    expect(html).toContain('<strong class="">3</strong>');
    expect(html).toContain('延長10回');
  });
});
