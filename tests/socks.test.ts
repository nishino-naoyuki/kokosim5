import { describe, expect, it } from 'vitest';
import { allSchools, UNIFORM_COLORS } from '../src/core/schools';
import { SOCK_DESIGNS, sockBands, sockUsesLine, sockUsesTrim } from '../src/core/socks';
import { sockFlat } from '../src/ui/uniformSvg';

const u = allSchools()[0].uniform;

describe('ソックスのデザイン', () => {
  it('どのデザインも、絵がほかと重ならない', () => {
    const art = SOCK_DESIGNS.map((s) => sockFlat({ ...u, socksType: s.type, socksBaseColor: '#111827', socksLineColor: '#ffffff' }).replace(/sk\d+/g, ''));
    expect(new Set(art).size).toBe(SOCK_DESIGNS.length);
  });

  it('2色目は、使えるデザインでだけ絵に出る', () => {
    for (const { type } of SOCK_DESIGNS) {
      expect(sockBands(type, '#fff', '#f00').some((b) => b.color === '#f00')).toBe(sockUsesTrim(type));
      expect(sockBands(type, '#fff').every((b) => b.color === '#fff')).toBe(true);
    }
    expect(sockUsesLine('PLAIN')).toBe(false);
  });

  it('学校データのソックスは、すべて選べるデザイン', () => {
    const known = new Set(SOCK_DESIGNS.map((s) => s.type));
    expect(allSchools().every((s) => known.has(s.uniform.socksType))).toBe(true);
  });
});

describe('選べる色', () => {
  it('名前も色も重ならず、学校データの色がすべて入っている', () => {
    expect(new Set(UNIFORM_COLORS.map((c) => c.hex)).size).toBe(UNIFORM_COLORS.length);
    expect(new Set(UNIFORM_COLORS.map((c) => c.name)).size).toBe(UNIFORM_COLORS.length);
    const hex = new Set(UNIFORM_COLORS.map((c) => c.hex));
    for (const s of allSchools()) for (const c of [s.uniform.capColor, s.uniform.shirtColor, s.uniform.socksBaseColor, s.uniform.underShirtColor]) expect(hex.has(c)).toBe(true);
  });
});
