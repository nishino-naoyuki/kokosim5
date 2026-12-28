/** スコアの校名の地の色。アンダーシャツの色を使い、両校が似た色なら相手校をほかの色に替える */
import type { TeamUniform } from '../core/types';

const rgb = (hex: string): number[] => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h, 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const luminance = (hex: string): number => {
  const [r, g, b] = rgb(hex).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** 2色の読みやすさの比（1〜21） */
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** 見た目の色の差（0〜約765） */
export function colorGap(a: string, b: string): number {
  const [p, q] = [rgb(a), rgb(b)];
  const red = (p[0] + q[0]) / 2;
  const [dr, dg, db] = p.map((v, i) => v - q[i]);
  return Math.sqrt((2 + red / 256) * dr * dr + 4 * dg * dg + (2 + (255 - red) / 256) * db * db);
}

const DARK_INK = '#0b1220';
/** これより近い2色は、小さな札では見分けにくい */
export const SIMILAR = 170;
export interface PlateColor { bg: string; ink: string }
type Side = { uniform: TeamUniform; isPlayerTeam: boolean };

export function plateColors(a: Side, b: Side): [PlateColor, PlateColor] {
  const bg = [a.uniform.underShirtColor, b.uniform.underShirtColor];
  if (colorGap(bg[0], bg[1]) < SIMILAR) {
    // 自校はそのまま。どちらも相手校なら、後攻を替える
    const k = b.isPlayerTeam ? 0 : 1;
    const u = [a, b][k].uniform;
    const choices = [u.capColor, u.accentLineColor, u.socksBaseColor, u.socksLineColor, u.numberColor, u.shirtColor, '#ffffff', '#1e293b'];
    bg[k] = choices.find((c): c is string => !!c && colorGap(c, bg[1 - k]) >= SIMILAR)!;
  }
  const plate = (c: string): PlateColor => ({ bg: c, ink: contrastRatio(c, '#ffffff') >= contrastRatio(c, DARK_INK) ? '#ffffff' : DARK_INK });
  return [plate(bg[0]), plate(bg[1])];
}
