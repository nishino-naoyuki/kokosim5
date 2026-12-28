import { describe, expect, it } from 'vitest';
import { FACE_KEYS, FACE_OPTIONS, facePartsFromSeed } from '../src/core/faceParts';
import { BROW_ATLAS, EYE_ATLAS, HAIR_ATLAS, MOUTH_ATLAS, NOSE_ATLAS, OUTLINE_ATLAS } from '../src/data/faceAtlas';

const seeds = Array.from({ length: 3000 }, (_, i) => `seed${i}`);

describe('部品の画像から作る顔', () => {
  it('部品の名前と、切り出し位置の数が同じ', () => {
    const pairs = [[OUTLINE_ATLAS, 'outline'], [EYE_ATLAS, 'eye'], [BROW_ATLAS, 'brow'], [NOSE_ATLAS, 'nose'], [MOUTH_ATLAS, 'mouth'], [HAIR_ATLAS, 'hair']] as const;
    for (const [atlas, key] of pairs) expect(atlas.length, key).toBe(FACE_OPTIONS[key].length);
  });

  it('同じ番号なら同じ顔になり、番号はすべて範囲の中', () => {
    for (const s of seeds.slice(0, 200)) {
      const p = facePartsFromSeed(s, { position: 'P', personality: 'COOL' });
      expect(p).toEqual(facePartsFromSeed(s, { position: 'P', personality: 'COOL' }));
      for (const key of FACE_KEYS) expect(FACE_OPTIONS[key][p[key]]).toBeDefined();
    }
  });

  it('食いしばり以外の部品はすべて使われ、同じ顔はめったに出ない', () => {
    const faces = seeds.map((s) => facePartsFromSeed(s));
    for (const key of FACE_KEYS) {
      const used = new Set(faces.map((f) => f[key]));
      expect(used.size, key).toBe(FACE_OPTIONS[key].length - (key === 'mouth' ? 1 : 0));
    }
    expect(new Set(faces.map((f) => JSON.stringify(f))).size).toBe(seeds.length);
  });

  it('捕手はがっしり・ぽっちゃり、二塁手はほっそりが多い', () => {
    const count = (position: 'C' | '2B', from: number, to: number) =>
      seeds.filter((s) => { const o = facePartsFromSeed(s, { position }).outline; return o >= from && o <= to; }).length;
    expect(count('C', 16, 23)).toBeGreaterThan(count('2B', 16, 23) * 1.4);
    expect(count('2B', 0, 7)).toBeGreaterThan(count('C', 0, 7) * 1.4);
  });
});
