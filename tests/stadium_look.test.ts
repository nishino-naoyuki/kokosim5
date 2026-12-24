import { describe, expect, it } from 'vitest';
import { getAllStadiumCatalog } from '../src/render/stadium';
import { getStadiumLook, STADIUM_LOOKS } from '../src/render/stadiumLook';

const specs = getAllStadiumCatalog().map((e) => e.spec);

describe('球場の外観データ', () => {
  it('公式戦の球場にはすべて個別の外観があり、使われない名前が残っていない', () => {
    const official = specs.filter((s) => s.kind === 'OFFICIAL').map((s) => s.name);
    expect(official.filter((n) => !STADIUM_LOOKS[n])).toEqual([]);
    expect(Object.keys(STADIUM_LOOKS).filter((n) => !official.includes(n))).toEqual([]);
  });

  it('学校の球場とレア球場は従来の作りのまま', () => {
    for (const s of specs) {
      const old = Boolean(s.isSchoolGround) || s.kind === 'RARE';
      expect(getStadiumLook(s) === null, s.name).toBe(old);
    }
  });

  it('客席の奥行き・客の入り・得点板の幅が、組み立てられる範囲に収まる', () => {
    for (const s of specs) {
      const l = getStadiumLook(s);
      if (!l) continue;
      expect(l.seats.length, s.name).toBeGreaterThan(0);
      expect(l.depth, s.name).toBeGreaterThanOrEqual(11);
      expect(l.depth, s.name).toBeLessThanOrEqual(26);
      expect(l.reach, s.name).toBeGreaterThan(30);
      expect(l.crowd, s.name).toBeGreaterThan(0);
      expect(l.crowd, s.name).toBeLessThanOrEqual(1);
      expect(l.board.width, s.name).toBeLessThanOrEqual(36);
    }
  });
});
