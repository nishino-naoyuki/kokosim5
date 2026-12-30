import { describe, expect, it } from 'vitest';
import { GRAPHICS, GRAPHICS_LEVELS, parseGraphics } from '../src/render/graphicsQuality';

describe('画質の設定', () => {
  it('保存が無い・知らない値のときは、いちばんきれいに描く', () => {
    expect(parseGraphics(null)).toBe('HIGH');
    expect(parseGraphics('???')).toBe('HIGH');
    expect(parseGraphics('LOW')).toBe('LOW');
  });

  it('段階を下げるほど、画素と観客が減る', () => {
    const [high, middle, low] = GRAPHICS_LEVELS.map((l) => GRAPHICS[l]);
    expect(high.crowd).toBe(1);
    expect(middle.maxPixelRatio).toBeLessThan(high.maxPixelRatio);
    expect(low.maxPixelRatio).toBeLessThan(middle.maxPixelRatio);
    expect(middle.crowd).toBeLessThan(high.crowd);
    expect(low.crowd).toBeLessThan(middle.crowd);
  });
});
