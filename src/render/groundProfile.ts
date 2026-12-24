import { regionalGround } from './groundRegional';
import type { StadiumSpec } from './stadium';

/**
 * 球場のグラウンドの形と色。プロ野球の本拠地と、ドーム球場はここ、地方球場は groundRegional.ts。
 * 形は国土地理院の航空写真に実寸の目盛りを重ねて測り、色はテレビ中継・観戦動画のコマから拾った。
 * （バンテリンドームは屋根があり、エスコンは写真が工事中のため、形は動画からの推定）
 */
export type InfieldShape =
  /** 甲子園：内野からファウルゾーンまで、卵形にまとまった土。まわりは芝 */
  | { k: 'EGG'; radius: number; centerZ: number; side: number; apex: number; mix: number }
  /** 投手のあたりを中心にした円い土。まわりは芝 */
  | { k: 'ROUND'; radius: number }
  /** 円い土が、ファウル側の壁まで続く。reach＝ライン沿いの長さ m */
  | { k: 'FULL'; radius: number; reach: number }
  /** 弧の形の土と、その内側の四角い芝 */
  | { k: 'SKIN'; radius: number; apron: number; path: number; home: number }
  /** 塁のまわりだけ土（弧は白線） */
  | { k: 'CUTOUT'; base: number; home: number };

export type Mow = 'NONE' | 'ROWS' | 'COLUMNS' | 'DIAGONAL' | 'CHEVRON' | 'CHECKER';

export interface GroundProfile {
  infield: InfieldShape;
  /** 内野の土の色 */
  dirt: number;
  /** 芝の色、刈り跡の向き・幅 m・濃淡 */
  turf: number;
  mow: { k: Mow; w: number; amp: number };
  /** 本塁の後ろ・ファウル側の芝の色（省略時は同じ） */
  foulTurf?: number;
  /** 壁ぎわの帯。幅は外野・ファウル側・本塁の後ろの順。turf は土でなく人工芝（内側の縁に白線） */
  track: { out: number; side: number; back: number; color: number; turf?: boolean };
  /** ファウルゾーンにある投球練習場 [s0, s1, p0, p1]（ライン沿いの位置と、ラインからの距離 m） */
  pens?: [number, number, number, number];
  /** ファウル側の壁。wide＝内野での幅、pole＝ポールでの幅、bend＝狭まり始める位置（ラインに沿って m）。省略時は球場データの広さの区分から */
  foul?: { wide: number; pole: number; bend: number };
  /** フェンスの上端の色と、ポールの色 */
  rail: number;
  pole: number;
  /** ダグアウトの屋根の色 */
  dugout: number;
  /** 内野の防球ネット。top＝上端の高さ、reach＝ライン沿いに続く長さ */
  net?: { top: number; reach: number };
}

const YELLOW = 0xf2c21c;
const ORANGE = 0xe8701f;

export const GROUND_PROFILES: Record<string, GroundProfile> = {
  阪神甲子園球場: {
    infield: { k: 'EGG', radius: 33, centerZ: -20, side: 13, apex: 15.45, mix: 2.5 },
    dirt: 0x655850, turf: 0x5d8245, mow: { k: 'ROWS', w: 7.5, amp: 0.06 }, foulTurf: 0x72824f,
    track: { out: 4.57, side: 0, back: 0, color: 0x6a8346, turf: true },
    foul: { wide: 17.5, pole: 4, bend: 30 }, rail: ORANGE, pole: ORANGE, dugout: 0x1d4038, net: { top: 5.1, reach: 54 },
  },
  明治神宮野球場: {
    infield: { k: 'SKIN', radius: 29, apron: 2.6, path: 1.9, home: 4.6 },
    dirt: 0xb5655a, turf: 0x6b845a, mow: { k: 'NONE', w: 6, amp: 0 },
    track: { out: 0, side: 0, back: 0, color: 0xb5655a }, pens: [40, 60, 7.2, 10.2],
    foul: { wide: 17, pole: 4, bend: 30 }, rail: YELLOW, pole: YELLOW, dugout: 0x6fb6d6,
  },
  エスコンフィールドHOKKAIDO: {
    infield: { k: 'SKIN', radius: 29, apron: 1.8, path: 1.2, home: 4.1 },
    dirt: 0xb36a45, turf: 0x5f9a3e, mow: { k: 'CHECKER', w: 6, amp: 0.045 },
    track: { out: 4.8, side: 5.2, back: 4.5, color: 0xa95f3e },
    foul: { wide: 13, pole: 2.5, bend: 28 }, rail: 0x3a3f44, pole: YELLOW, dugout: 0x24282c,
  },
  楽天モバイルパーク宮城: {
    infield: { k: 'SKIN', radius: 29, apron: 1.8, path: 1.6, home: 4.4 },
    dirt: 0x5b4a41, turf: 0x5e9343, mow: { k: 'COLUMNS', w: 5.5, amp: 0.085 },
    track: { out: 4, side: 3.4, back: 3.4, color: 0xb4503d },
    foul: { wide: 16, pole: 2, bend: 28 }, rail: YELLOW, pole: 0xf5a71c, dugout: 0x7b1f2c,
  },
  ZOZOマリンスタジアム: {
    infield: { k: 'SKIN', radius: 29.5, apron: 3, path: 1.7, home: 5.5 },
    dirt: 0xb04a3e, turf: 0x6f8049, mow: { k: 'DIAGONAL', w: 7, amp: 0.075 },
    track: { out: 2.6, side: 2.4, back: 2.4, color: 0xaa463b },
    foul: { wide: 20, pole: 4.2, bend: 34 }, rail: YELLOW, pole: YELLOW, dugout: 0x25507d,
  },
  横浜スタジアム: {
    infield: { k: 'SKIN', radius: 29, apron: 1.6, path: 1.6, home: 4.8 },
    dirt: 0xc4643c, turf: 0x619a40, mow: { k: 'COLUMNS', w: 6, amp: 0.05 },
    track: { out: 4.4, side: 3, back: 3, color: 0xba5b36 },
    foul: { wide: 20, pole: 3, bend: 27 }, rail: 0x2f6fc4, pole: 0xf08a1f, dugout: 0x1c4fa0,
  },
  'バンテリンドーム ナゴヤ': {
    infield: { k: 'CUTOUT', base: 3.6, home: 4.4 },
    dirt: 0xbf4f49, turf: 0x7d9055, mow: { k: 'DIAGONAL', w: 5, amp: 0.12 },
    track: { out: 3.2, side: 0, back: 0, color: 0xb8553c },
    foul: { wide: 17, pole: 4, bend: 28 }, rail: YELLOW, pole: YELLOW, dugout: 0x234a94,
  },
  ほっともっとフィールド神戸: {
    infield: { k: 'SKIN', radius: 29, apron: 3, path: 1.6, home: 4.6 },
    dirt: 0x66483c, turf: 0x5f8f42, mow: { k: 'COLUMNS', w: 6.5, amp: 0.075 },
    track: { out: 5, side: 4.4, back: 5, color: 0x86594a },
    foul: { wide: 17.5, pole: 4.5, bend: 28 }, rail: 0x1f5a43, pole: YELLOW, dugout: 0x1f5a43,
  },
  'MAZDA Zoom-Zoom スタジアム': {
    infield: { k: 'SKIN', radius: 29, apron: 2.2, path: 1.5, home: 4.2 },
    dirt: 0xba7650, turf: 0x4b7034, mow: { k: 'CHEVRON', w: 5.5, amp: 0.15 },
    track: { out: 4.6, side: 4.4, back: 4.4, color: 0xb0694a },
    foul: { wide: 11.5, pole: 1.4, bend: 27 }, rail: 0x20352c, pole: YELLOW, dugout: 0x23392f,
  },
  // 次の3つは屋根があって航空写真では測れないので、形は動画からの推定
  東京ドーム: {
    infield: { k: 'CUTOUT', base: 3.7, home: 4.4 },
    dirt: 0x9c5842, turf: 0x639a4b, mow: { k: 'NONE', w: 6, amp: 0 },
    track: { out: 4.2, side: 0, back: 0, color: 0xb0683f },
    foul: { wide: 14.5, pole: 3.2, bend: 27 }, rail: YELLOW, pole: YELLOW, dugout: 0x2a3f6a,
  },
  京セラドーム大阪: {
    infield: { k: 'SKIN', radius: 29, apron: 2.4, path: 1.7, home: 4.6 },
    dirt: 0xbf5a40, turf: 0x7f9660, mow: { k: 'NONE', w: 6, amp: 0 },
    track: { out: 4.2, side: 3, back: 3, color: 0xb5553d },
    foul: { wide: 16, pole: 3.6, bend: 28 }, rail: YELLOW, pole: YELLOW, dugout: 0x26457f,
  },
  ベルーナドーム: {
    infield: { k: 'SKIN', radius: 29, apron: 2.4, path: 1.7, home: 4.6 },
    dirt: 0xbc5a3e, turf: 0x5b9a47, mow: { k: 'NONE', w: 6, amp: 0 },
    track: { out: 4.2, side: 3.6, back: 3.6, color: 0xb0543c },
    foul: { wide: 17, pole: 3.6, bend: 28 }, rail: 0x20407c, pole: YELLOW, dugout: 0x1d3a33,
  },
};

const regional = new WeakMap<StadiumSpec, GroundProfile>();

/** グラウンドの形と色。学校の球場とレア球場は従来の作りのままなので undefined */
export function groundProfileOf(spec: StadiumSpec): GroundProfile | undefined {
  if (spec.isSchoolGround || spec.kind === 'RARE') return undefined;
  const own = GROUND_PROFILES[spec.name];
  if (own) return own;
  let g = regional.get(spec);
  if (!g) regional.set(spec, (g = regionalGround(spec)));
  return g;
}

/** 上の表にない公式戦球場の、ポールでのファウルゾーンの幅 m（航空写真で見た球場の、だいたいの中ほど） */
export const DEFAULT_POLE_GAP = { NARROW: 3, NORMAL: 5, WIDE: 6.5 } as const;
export const DEFAULT_FOUL_BEND = 28;
