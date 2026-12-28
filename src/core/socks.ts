/** ソックスのデザイン。3Dの選手も画面の絵も、ここで決めた並びで描く */
export type SockType =
  | 'PLAIN' | 'ONE_LINE' | 'TWO_LINE' | 'THREE_LINE' | 'THICK_LINE' | 'THICK_THIN' | 'TOP_LINE' | 'LOW_LINE' | 'BORDER' | 'TOP_COLOR' | 'BOTTOM_COLOR' | 'SIDE_LINE' | 'STIRRUP';

export const SOCK_DESIGNS: readonly { type: SockType; name: string }[] = [
  { type: 'PLAIN', name: '無地' },
  { type: 'ONE_LINE', name: '1本線' },
  { type: 'TWO_LINE', name: '2本線' },
  { type: 'THREE_LINE', name: '3本線' },
  { type: 'THICK_LINE', name: '太線' },
  { type: 'THICK_THIN', name: '太線と細線' },
  { type: 'TOP_LINE', name: '上に2本' },
  { type: 'LOW_LINE', name: '下に2本' },
  { type: 'BORDER', name: '横じま' },
  { type: 'TOP_COLOR', name: '上だけ別の色' },
  { type: 'BOTTOM_COLOR', name: '下だけ別の色' },
  { type: 'SIDE_LINE', name: '横に縦線' },
  { type: 'STIRRUP', name: '切れこみ型' },
];

/** 横の帯。0=パンツのすそ、1=くつの上 */
export interface SockBand { from: number; to: number; color: string }

/** 横の帯の並び。2色目 trim は、2本・3本の線の2本目、太線の両ふち、横じまの1本おきに使う */
export function sockBands(type: SockType, line: string, trim?: string): SockBand[] {
  const second = trim ?? line;
  const at = (mid: number, w: number, color: string): SockBand => ({ from: mid - w / 2, to: mid + w / 2, color });
  switch (type) {
    case 'ONE_LINE': return [at(0.33, 0.12, line)];
    case 'TWO_LINE': return [at(0.29, 0.105, line), at(0.5, 0.105, second)];
    case 'THREE_LINE': return [at(0.24, 0.095, line), at(0.42, 0.095, second), at(0.6, 0.095, line)];
    case 'THICK_LINE': return trim ? [at(0.42, 0.42, trim), at(0.42, 0.24, line)] : [at(0.42, 0.3, line)];
    case 'THICK_THIN': return [at(0.2, 0.06, second), at(0.42, 0.24, line), at(0.64, 0.06, second)];
    case 'TOP_LINE': return [at(0.12, 0.08, line), at(0.27, 0.08, second)];
    case 'LOW_LINE': return [at(0.62, 0.09, line), at(0.79, 0.09, second)];
    case 'BORDER': return [0.13, 0.35, 0.57, 0.79].map((m, i) => at(m, 0.11, i % 2 ? second : line));
    case 'TOP_COLOR': return [{ from: 0, to: 0.4, color: line }, ...(trim ? [at(0.42, 0.08, trim)] : [])];
    case 'BOTTOM_COLOR': return [{ from: 0.52, to: 1.6, color: line }, ...(trim ? [at(0.5, 0.08, trim)] : [])];
    default: return [];
  }
}

/** 線の色を使うデザインか */
export const sockUsesLine = (type: SockType): boolean => type !== 'PLAIN';
/** 2色目を使えるデザインか */
export const sockUsesTrim = (type: SockType): boolean => !['PLAIN', 'ONE_LINE', 'SIDE_LINE', 'STIRRUP'].includes(type);
