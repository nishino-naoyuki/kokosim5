import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MANAGER_KEYS, MANAGER_OPTIONS, managerHairClash, managerOf, managerPartsFromSeed } from '../src/core/manager';
import {
  MANAGER_ACCESSORIES, MANAGER_BACKS, MANAGER_BROWS, MANAGER_EXPRESSIONS, MANAGER_EYES, MANAGER_FRONTS, MANAGER_GLASSES, MANAGER_MOUTHS, MANAGER_NOSES, MANAGER_OUTLINES,
} from '../src/data/managerAtlas';

const at = (year: number, month: number, day: number, worldSeed = 'w1') =>
  managerOf({ worldSeed, school: { id: 'x', prefecture: '福岡県' }, startYear: 2026, date: { year, month, day } });

describe('マネージャー', () => {
  it('部品の名前と、画像の数が合っている', () => {
    const O = MANAGER_OPTIONS;
    expect([O.outline, O.eye, O.brow, O.nose, O.mouth, O.hairFront, O.hairBack, O.glasses, O.accessory].map((x) => x.length)).toEqual([
      MANAGER_OUTLINES.length, MANAGER_EYES.length, MANAGER_BROWS.length, MANAGER_NOSES.length, MANAGER_MOUTHS.length, MANAGER_FRONTS.length, MANAGER_BACKS.length,
      MANAGER_GLASSES.length + 1, MANAGER_ACCESSORIES.length + 1,
    ]);
    expect(MANAGER_EXPRESSIONS).toHaveLength(8);
    const sheets = [...MANAGER_OUTLINES, ...MANAGER_EYES, ...MANAGER_BACKS].map((x) => x.s);
    for (const s of new Set([...sheets, 'hair_front_1', 'hair_front_2', 'brows', 'noses', 'mouths', 'glasses', 'ribbons', 'expressions', 'body_1', 'body_2', 'body_3'])) {
      expect(existsSync(`public/manager/${s}.webp`), s).toBe(true);
    }
  });

  it('3年生の夏に引退し、次の日から1年生の新しい人に替わる。学年は入学式で上がる', () => {
    const first = at(2026, 4, 8);
    for (const [y, m, d, grade] of [[2026, 12, 1, 1], [2027, 4, 7, 1], [2027, 4, 8, 2], [2028, 4, 8, 3], [2028, 9, 1, 3]]) {
      expect(at(y, m, d)).toEqual({ ...first, grade });
    }
    const next = at(2028, 9, 2);
    expect(next).toMatchObject({ generation: 1, grade: 1 });
    expect(next.faceSeed).not.toBe(first.faceSeed);
    for (const [y, m, d, grade] of [[2029, 3, 1, 1], [2029, 9, 5, 2], [2030, 4, 8, 3], [2030, 9, 1, 3]]) expect(at(y, m, d)).toEqual({ ...next, grade });
    expect(at(2030, 9, 2)).toMatchObject({ generation: 2, grade: 1 });
    expect(at(2032, 7, 1)).toMatchObject({ generation: 2, grade: 3 });
  });

  it('引退式を行った日が分かっていれば、その次の日から替わる', () => {
    const w = { worldSeed: 'w1', school: { id: 'x', prefecture: '福岡県' }, startYear: 2026, managerOut: '2028-07-20' };
    expect(managerOf({ ...w, date: { year: 2028, month: 7, day: 20 } })).toMatchObject({ generation: 0, grade: 3 });
    expect(managerOf({ ...w, date: { year: 2028, month: 7, day: 21 } })).toMatchObject({ generation: 1, grade: 1 });
    // 2年後の代は、前の代の引退の日に左右されない
    expect(managerOf({ ...w, date: { year: 2030, month: 8, day: 1 } })).toMatchObject({ generation: 1, grade: 3 });
  });

  it('名前には読みがなが付き、前の代と名字も名前も重ならない', () => {
    for (let w = 0; w < 40; w++) for (let g = 0; g < 6; g++) {
      const [a, b] = [at(2026 + g * 2, 10, 1, `s${w}`), at(2028 + g * 2, 10, 1, `s${w}`)];
      expect(a.name.kana).toMatch(/^[ぁ-んー]+ [ぁ-ん]+$/);
      expect(a.name.family).not.toBe(b.name.family);
      expect(a.name.given).not.toBe(b.name.given);
    }
  });

  it('同じ番号からは同じ顔になり、合わない髪型の組み合わせは出ない', () => {
    const seen = Object.fromEntries(MANAGER_KEYS.map((k) => [k, new Set<number>()]));
    let glasses = 0;
    for (let i = 0; i < 4000; i++) {
      const p = managerPartsFromSeed(`t${i}`);
      if (i < 50) expect(managerPartsFromSeed(`t${i}`)).toEqual(p);
      expect(managerHairClash(p)).toBe(false);
      for (const k of MANAGER_KEYS) seen[k].add(p[k]);
      if (p.glasses) glasses++;
    }
    // ふだんの口は閉じた4種類だけ。ほかの部品は、足してもらった髪型も含めて全部出る
    for (const k of MANAGER_KEYS) expect(seen[k].size, k).toBe(k === 'mouth' ? 4 : MANAGER_OPTIONS[k].length);
    expect(glasses / 4000).toBeGreaterThan(0.15);
    expect(glasses / 4000).toBeLessThan(0.25);
  });
});
