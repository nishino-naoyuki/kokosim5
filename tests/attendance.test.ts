import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { crowdFill } from '../src/game/attendance';
import { buildCrowd, setAttendance } from '../src/render/stadiumParts';

type Kind = Parameters<typeof crowdFill>[0]['kind'];
const fills = (kind: Kind, rounds: number) => Array.from({ length: rounds }, (_, r) => crowdFill({ kind, rounds }, r));

describe('客の入り', () => {
  it('夏の地方大会は、1回戦はほぼ無人で、回が進むたびに増える', () => {
    const f = fills('SUMMER', 8);
    expect(f[0]).toBeLessThan(0.05);
    for (let i = 1; i < f.length; i++) expect(f[i]).toBeGreaterThan(f[i - 1]);
  });
  it('夏の甲子園は半分から満員まで。1回戦のS同士は3割増しで、満員は超えない', () => {
    const cup = { kind: 'KOSHIEN' as const, rounds: 6 };
    expect(crowdFill(cup, 0)).toBe(0.5);
    expect(crowdFill(cup, 0, ['S', 'S'])).toBeCloseTo(0.65);
    expect(crowdFill(cup, 0, ['SS', 'S'])).toBeCloseTo(0.65);
    expect(crowdFill(cup, 0, ['S', 'A'])).toBe(0.5);
    expect(crowdFill(cup, 5)).toBe(1);
    expect(crowdFill(cup, 5, ['S', 'S'])).toBe(1);
  });
  it('同じ段階なら、どの回も 春＜秋＜夏', () => {
    for (const [a, b, c] of [['SPRING', 'AUTUMN', 'SUMMER'], ['SENBATSU', 'JINGU', 'KOSHIEN']] as const) {
      const [x, y, z] = [fills(a, 6), fills(b, 6), fills(c, 6)];
      x.forEach((v, i) => { expect(v).toBeLessThan(y[i]); expect(y[i]).toBeLessThan(z[i]); });
    }
    fills('SPRING_AREA', 4).forEach((v, i) => expect(v).toBeLessThan(fills('AUTUMN_AREA', 4)[i]));
  });
  it('描く人数だけが変わり、内野から先に埋まる。減らしてから戻しても同じ', () => {
    const near = Array.from({ length: 500 }, (_, i) => ({ x: i * 0.02, y: 2, z: 20 }));
    const far = Array.from({ length: 500 }, (_, i) => ({ x: i * 0.02, y: 8, z: -125 }));
    const g = new THREE.Group();
    const [a, b] = [near, far].map((f) => buildCrowd(f, [], () => 0.5));
    g.add(a, b);
    expect(setAttendance(g, 0.3)).toEqual({ shown: 300, seats: 1000 });
    expect(a.count).toBeGreaterThan(b.count);
    expect(setAttendance(g, 0).shown).toBe(0);
    expect(setAttendance(g, 1).shown).toBe(1000);
  });
});
