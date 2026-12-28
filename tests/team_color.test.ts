import { describe, expect, it } from 'vitest';
import { PREFECTURES, schoolsOf } from '../src/core/schools';
import { colorGap, contrastRatio, plateColors, SIMILAR } from '../src/ui/teamColor';

const side = (under: string, cap: string, isPlayerTeam = false) => ({ isPlayerTeam, uniform: { capColor: cap, shirtColor: '#ffffff', pantsColor: '#ffffff', underShirtColor: under } });

describe('スコアの校名の色', () => {
  it('アンダーシャツの色になり、薄い色では濃い字になる', () => {
    const [a, b] = plateColors(side('#7f1d1d', '#000000', true), side('#ffffff', '#1e3a8a'));
    expect(a).toEqual({ bg: '#7f1d1d', ink: '#ffffff' });
    expect(b.bg).toBe('#ffffff');
    expect(b.ink).not.toBe('#ffffff');
  });
  it('似た色のときは、相手校だけを替える', () => {
    const [a, b] = plateColors(side('#111827', '#b91c1c'), side('#1e293b', '#1e293b', true));
    expect([a.bg, b.bg]).toEqual(['#b91c1c', '#1e293b']);
  });
  it('どの学校どうしでも、見分けられて校名が読める', () => {
    const all = PREFECTURES.flatMap((p) => schoolsOf(p.name).slice(0, 12));
    for (let i = 0; i < all.length; i++) {
      for (const step of [1, 7, 50]) {
        const [a, b] = plateColors({ uniform: all[i].uniform, isPlayerTeam: true }, { uniform: all[(i + step) % all.length].uniform, isPlayerTeam: false });
        expect(a.bg).toBe(all[i].uniform.underShirtColor);
        expect(colorGap(a.bg, b.bg)).toBeGreaterThanOrEqual(SIMILAR);
        for (const p of [a, b]) expect(contrastRatio(p.bg, p.ink)).toBeGreaterThan(4.3);
      }
    }
  });
});
