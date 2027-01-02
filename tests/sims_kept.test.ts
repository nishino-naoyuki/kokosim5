import { describe, expect, it } from 'vitest';
import { PREFECTURES, schoolsOf } from '../src/core/schools';
import { champion } from '../src/core/tournament';
import { nationalKoshien, otherQualifier, SIMS_KEPT, simsHeld, summerAreas } from '../src/game/qualifier';
import { createNewGame } from '../src/game/state';

/** 大会の計算を全部残すと、何年も進めるうちに端末のメモリーが足りなくなる */
describe('大会の計算の控え', () => {
  const s = createNewGame(schoolsOf('佐賀県')[3], null, 'kept');
  const areas = PREFECTURES.flatMap((p) => summerAreas(p.name));
  const results = (sim: ReturnType<typeof otherQualifier>) => JSON.stringify([sim.bracket, [...sim.results]]);

  it('何年進めても、残す数は増えない。捨てたものを作り直しても、同じ結果になる', () => {
    s.date = { year: 2026, month: 8, day: 2 };
    const first = results(otherQualifier(s, areas[0]));
    const top = new Map(areas.map((a) => [a.id, champion(otherQualifier(s, a).bracket)!.id]));
    expect(simsHeld().summer).toBe(SIMS_KEPT.SUMMER);

    // 49の代表校は、計算を捨てた大会の分も、実際の優勝校のまま
    const field = nationalKoshien(s)!.bracket.slots.flatMap((t) => (t ? [t.id] : []));
    expect([...field].sort()).toEqual([...top.values()].sort());
    for (const day of [6, 9, 12, 15, 18, 21, 25]) nationalKoshien({ ...s, date: { year: 2026, month: 8, day } });
    expect(simsHeld().national).toBeLessThanOrEqual(SIMS_KEPT.NATIONAL);
    expect(results(otherQualifier(s, areas[0]))).toBe(first);

    for (let year = 2027; year < 2032; year++) for (const a of summerAreas('鳥取県')) for (const day of [5, 15, 31]) otherQualifier({ ...s, date: { year, month: 7, day } }, a);
    for (let year = 2027; year < 2029; year++) for (const a of areas) if (a.schools.length < 60) otherQualifier({ ...s, date: { year, month: 8, day: 2 } }, a);
    const held = simsHeld();
    expect(held.summer).toBe(SIMS_KEPT.SUMMER);
    expect(held.winners).toBeLessThanOrEqual(98);
  }, 120_000);
});
