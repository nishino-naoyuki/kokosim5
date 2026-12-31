/**
 * ユニフォームの柄と線。地の柄と、7つの場所の線（本数・太さ）の組み合わせで表す。
 * 場所は、メーカーのライン加工で選べる所（襟・前立て・肩・袖の付け根・袖口・脇・パンツの横）に合わせた。
 */

/** 地の柄。NONE=無地 / PIN=細い縦じま / WIDE=太い縦じま / PAIR=2本1組の縦じま / SHADOW=織り柄の縦じま（地の色とほぼ同じ） */
export type StripeKind = 'NONE' | 'PIN' | 'WIDE' | 'PAIR' | 'SHADOW';
/** 線の種類。0=なし 1=細い1本 2=2本 3=3本 T=太い1本 */
export type LineKind = '0' | '1' | '2' | '3' | 'T';
/** 前立て。H は、胸までの途中で終わる線 */
export type FrontKind = LineKind | 'H';
/** 袖の付け根。F=前だけ B=前と後ろ */
export type ArmKind = '0' | 'F' | 'B';

export interface UniformLines {
  stripe: StripeKind;
  collar: LineKind;
  front: FrontKind;
  shoulder: LineKind;
  arm: ArmKind;
  sleeve: LineKind;
  side: LineKind;
  pants: LineKind;
  /** 2色目の線の色。太い線は両ふちに、2本・3本の線は2本目に使う */
  trim?: string;
  /** 代表のユニフォームだけの決まった飾り */
  kit?: UniformKit;
}

/** 代表のユニフォームの飾り。色は #rrggbb、使わないものは空の文字 */
export interface UniformKit {
  /** 胸の文字。番号と合わせて、白い布を付けずに描く */
  chest: string;
  /** B＝太い文字を弓なりに、S＝斜めの筆記体、L＝左胸に小さく */
  font: 'B' | 'S' | 'L';
  ink: string;
  rim: string;
  num: string;
  numRim: string;
  /** 帽子のマーク（文字か、STAR・CROWN・LEAF） */
  cap: string;
  capColor: string;
  capRim: string;
  /** 襟と袖口の線の色 */
  edge: string;
  /** 2本1組の縦じまの、2本目の色 */
  twin: string;
  /** 肩と脇腹に入る、ぼかした帯の色 */
  sash: string;
}
const KIT_KEYS = ['chest', 'font', 'ink', 'rim', 'num', 'numRim', 'cap', 'capColor', 'capRim', 'edge', 'twin', 'sash'] as const;
/** 線の表記に、代表の飾りを付けた柄。飾りも文字の中に入れるので、柄を渡すだけでどこでも同じ絵になる */
export const kitStyle = (lines: string, trim: string, kit: UniformKit): UniformPattern => `L:${lines}/${trim}/${KIT_KEYS.map((k) => kit[k]).join('|')}`;
function kitOf(text: string | undefined): UniformKit | undefined {
  const v = text?.split('|') ?? [];
  return v.length === KIT_KEYS.length ? (Object.fromEntries(KIT_KEYS.map((k, i) => [k, v[i]])) as unknown as UniformKit) : undefined;
}

/** 学校データの7つの型。これ以外は `L:` で始まる短い表記にする */
export type BaseStyle = 'NORMAL' | 'PINSTRIPE' | 'WIDE_STRIPE' | 'ACCENT_LINE' | 'EDGE_LINE' | 'SHOULDER_LINE' | 'SIDE_LINE';
/** 柄と線。3Dにも画面の絵にも、この文字のまま渡す。読むときは linesOf を使う */
export type UniformPattern = BaseStyle | `L:${string}`;

export const NO_LINES: UniformLines = { stripe: 'NONE', collar: '0', front: '0', shoulder: '0', arm: '0', sleeve: '0', side: '0', pants: '0' };
const BASE: Record<BaseStyle, UniformLines> = {
  NORMAL: NO_LINES,
  PINSTRIPE: { ...NO_LINES, stripe: 'PIN' },
  WIDE_STRIPE: { ...NO_LINES, stripe: 'WIDE' },
  ACCENT_LINE: { ...NO_LINES, collar: '1', front: '1', sleeve: '1', pants: '1' },
  EDGE_LINE: { ...NO_LINES, collar: '2', sleeve: '2' },
  SHOULDER_LINE: { ...NO_LINES, shoulder: 'T' },
  SIDE_LINE: { ...NO_LINES, sleeve: 'T', pants: 'T' },
};

const STRIPES: Record<string, StripeKind> = { N: 'NONE', P: 'PIN', W: 'WIDE', D: 'PAIR', S: 'SHADOW' };
const PLACES = ['collar', 'front', 'shoulder', 'arm', 'sleeve', 'side', 'pants'] as const;
export type LinePlace = (typeof PLACES)[number];
const ALLOWED: Record<LinePlace, string> = { collar: '0123T', front: '0123TH', shoulder: '0123T', arm: '0FB', sleeve: '0123T', side: '0123T', pants: '0123T' };

const cache = new Map<string, UniformLines>();
export function linesOf(style: UniformPattern): UniformLines {
  if (style in BASE) return BASE[style as BaseStyle];
  let v = cache.get(style);
  if (!v) {
    const [code = '', trim, kit] = style.slice(2).split('/');
    v = { ...NO_LINES, stripe: STRIPES[code[0]] ?? 'NONE' };
    PLACES.forEach((p, i) => { if (code[i + 1] && ALLOWED[p].includes(code[i + 1])) Object.assign(v!, { [p]: code[i + 1] }); });
    if (/^#[0-9a-f]{6}$/i.test(trim ?? '')) v.trim = trim;
    const own = kitOf(kit);
    if (own) v.kit = own;
    cache.set(style, v);
  }
  return v;
}

const codeOf = (l: UniformLines): string => Object.keys(STRIPES).find((k) => STRIPES[k] === l.stripe)! + PLACES.map((p) => l[p]).join('');
export function patternOf(l: UniformLines): UniformPattern {
  const code = codeOf(l);
  const plain = !l.trim && (Object.keys(BASE) as BaseStyle[]).find((k) => codeOf(BASE[k]) === code);
  if (l.kit) return kitStyle(code, l.trim ?? '', l.kit);
  return plain || `L:${code}${l.trim ? `/${l.trim}` : ''}`;
}

export const hasLines = (l: UniformLines): boolean => PLACES.some((p) => l[p] !== '0');
/** 2色目の線の色を使う所があるか */
export const usesTrim = (l: UniformLines): boolean => PLACES.some((p) => l[p] === '2' || l[p] === '3' || l[p] === 'T');

/**
 * 1か所の線を、中心からのずれと幅の並びにする。thin は細い線の幅、thick は太い線の幅、gap は線と線の間。
 * 2色目があれば、太い線は両ふち、2本・3本は2本目に使う
 */
export function bands(kind: FrontKind, main: string, trim: string | undefined, thin: number, thick: number, gap: number): { at: number; w: number; color: string }[] {
  const second = trim ?? main;
  switch (kind) {
    case '1': case 'H': return [{ at: 0, w: thin, color: main }];
    case '2': return [{ at: -(thin + gap) / 2, w: thin, color: main }, { at: (thin + gap) / 2, w: thin, color: second }];
    case '3': return [{ at: -(thin + gap), w: thin, color: main }, { at: 0, w: thin, color: second }, { at: thin + gap, w: thin, color: main }];
    case 'T': return trim ? [{ at: 0, w: thick, color: trim }, { at: 0, w: thick * 0.52, color: main }] : [{ at: 0, w: thick, color: main }];
    default: return [];
  }
}

const L = (code: string): UniformPattern => patternOf(linesOf(`L:${code}`));
/** 型の見本。名前は、線の入る所を表す */
export const LINE_PRESETS: readonly { name: string; style: UniformPattern }[] = [
  { name: '無地', style: 'NORMAL' },
  { name: '細い縦じま', style: 'PINSTRIPE' },
  { name: '太い縦じま', style: 'WIDE_STRIPE' },
  { name: '2本組の縦じま', style: L('D0000000') },
  { name: '織り柄の縦じま', style: L('S0000000') },
  { name: '前立てと襟', style: L('N1100000') },
  { name: '前立て・襟・袖・パンツ', style: 'ACCENT_LINE' },
  { name: '前立て2本', style: L('N1200101') },
  { name: '太い前立て', style: L('N0T00000') },
  { name: '胸までの前立て', style: L('N1H00100') },
  { name: '襟と袖口', style: L('N1000100') },
  { name: '襟と袖口2本', style: 'EDGE_LINE' },
  { name: '袖口1本', style: L('N0000100') },
  { name: '袖口2本', style: L('N0000200') },
  { name: '袖口3本', style: L('N0000300') },
  { name: '袖口の太線', style: L('N0000T00') },
  { name: '袖口2本・パンツ2本', style: L('N0000202') },
  { name: '袖口3本・パンツ3本', style: L('N0000303') },
  { name: '袖とパンツの太線', style: 'SIDE_LINE' },
  { name: '肩の太線', style: 'SHOULDER_LINE' },
  { name: '肩2本', style: L('N0020000') },
  { name: '肩3本・パンツ3本', style: L('N0030003') },
  { name: '肩とパンツの太線', style: L('N00T000T') },
  { name: '袖の付け根', style: L('N100F000') },
  { name: '付け根（前後）と袖口', style: L('N100B101') },
  { name: '脇とパンツ', style: L('N0000011') },
  { name: '脇の太線', style: L('N00000TT') },
  { name: 'パンツ横1本', style: L('N0000001') },
  { name: '縦じまに襟と袖口', style: L('P1000100') },
  { name: '縦じまに前立て', style: L('P1100101') },
];

/** 学校データの型のうち、線の入る場所や本数を資料で確かめていない学校に使う、同じ仲間の型 */
const KIN: Partial<Record<BaseStyle, readonly UniformPattern[]>> = {
  ACCENT_LINE: ['ACCENT_LINE', 'ACCENT_LINE', L('N1100000'), L('N1200101'), L('N1H00100'), L('N1100101'), L('N0T00000')],
  EDGE_LINE: ['EDGE_LINE', 'EDGE_LINE', L('N1000100'), L('N0000100'), L('N0000200'), L('N0000300'), L('N0000202'), L('N0000T00')],
  SIDE_LINE: ['SIDE_LINE', L('N0000303'), L('N00000TT'), L('N0000001')],
  SHOULDER_LINE: ['SHOULDER_LINE', L('N0020000'), L('N0030003'), L('N00T000T')],
};
/** 推定の学校の線を、学校ごとに決まった型にする */
export function kinStyle(style: UniformPattern, id: string): UniformPattern {
  const kin = KIN[style as BaseStyle];
  if (!kin) return style;
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0;
  return kin[(h >>> 8) % kin.length];
}
