import { proFoulOf } from './groundPro';
import { regionalGround } from './groundRegional';
import { isParkKind, parkOf } from './mlb';
import { RARE_GROUNDS } from './stadiumRare';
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
  /** レア球場：投手のあたりを中心にした、少し横長の土。まわりは芝 */
  | { k: 'OVAL' }
  /** 円い土が、ファウル側の壁まで続く。reach＝ライン沿いの長さ m */
  | { k: 'FULL'; radius: number; reach: number }
  /** 弧の形の土と、その内側の四角い芝 */
  /** lane＝本塁からマウンドまで土の道が通る、その幅 m */
  | { k: 'SKIN'; radius: number; apron: number; path: number; home: number; lane?: number }
  /** 塁のまわりだけ土（弧は白線） */
  | { k: 'CUTOUT'; base: number; home: number };

export type Mow = 'NONE' | 'ROWS' | 'COLUMNS' | 'DIAGONAL' | 'CHEVRON' | 'CHECKER' | 'PLAID' | 'ARCS';

export interface GroundProfile {
  infield: InfieldShape;
  /** 内野の土の色 */
  dirt: number;
  /** マウンドの土の色（省略時は dirt と同じ） */
  mound?: number;
  /** 芝の色、刈り跡の向き・幅 m・濃淡 */
  turf: number;
  mow: { k: Mow; w: number; amp: number };
  /** 本塁の後ろ・ファウル側の芝の色（省略時は同じ） */
  foulTurf?: number;
  /** 内野の四角い芝の刈り跡が外野と違うとき */
  mowIn?: { k: Mow; w: number; amp: number };
  /** 壁ぎわの帯。幅は外野・ファウル側・本塁の後ろの順。turf は土でなく人工芝（内側の縁に白線） */
  track: { out: number; side: number; back: number; color: number; turf?: boolean; /** 人工芝の帯の内側に白線がない */ noLine?: boolean };
  /** ファウルゾーンにある投球練習場 [s0, s1, p0, p1]（ライン沿いの位置と、ラインからの距離 m） */
  pens?: [number, number, number, number];
  /**
   * ファウル側の壁。wide＝内野での幅、pole＝ポールでの幅、bend＝狭まり始める位置（ラインに沿って m）。省略時は球場データの広さの区分から。
   * line＝壁を折れ線で測ってあるとき [ラインに沿った位置, ラインからの距離] m。本塁側の端から順に書き、最後の点からポール（pole）まではまっすぐ。
   * 最初の点は、本塁の後ろの円い壁とのつなぎ目。wide はダグアウトの前の距離、bend は、そこから先を細かく分けて描く位置
   * back があると、捕手の後ろの壁を1球場ずつ測った形で作る。flat＝平らな所の半分の幅（0 は丸い）、sides＝左右の壁を測った値（groundFoul.ts の FOUL_KNOTS の位置）
   */
  foul?: { wide: number; pole: number; bend: number; line?: [number, number][]; back?: number; flat?: number; bow?: number; sides?: [number[], number[]]; drawn?: [[number, number][], [number, number][]] };
  /** 本塁の後ろからダグアウトの前まで、壁ぎわに敷いた緑の人工芝。w＝幅、to＝終わるライン沿いの位置 m、text＝白い文字 */
  apron?: { w: number; to: number; text?: string };
  /** フェンスの上端の色と、ポールの色 */
  rail: number;
  pole: number;
  /** ポールの高さ m（省略時17） */
  poleH?: number;
  /** ダグアウトの屋根の色 */
  dugout: number;
  /** ダグアウトの中の、壁とベンチの色 */
  dugoutIn?: [number, number];
  /** ダグアウトの屋根が前へ下がって張り出し、両端に高い網の囲いがある（神宮）。tilt＝傾き rad、over＝張り出し m、cage＝囲いの上端 m */
  awning?: { tilt: number; over: number; cage: number };
}

const YELLOW = 0xf2c21c;
const ORANGE = 0xe8701f;

export const GROUND_PROFILES: Record<string, GroundProfile> = {
  阪神甲子園球場: {
    infield: { k: 'EGG', radius: 33, centerZ: -20, side: 13, apex: 15.45, mix: 2.5 },
    dirt: 0x4b3f3a, turf: 0x64893f, mow: { k: 'ROWS', w: 7.5, amp: 0.04 }, foulTurf: 0x71805c,
    track: { out: 4.57, side: 0, back: 0, color: 0x4a7040, turf: true }, pens: [43, 49, 9.6, 14.5],
    foul: { wide: 17.5, pole: 4, bend: 30 }, rail: ORANGE, pole: 0xeab020, poleH: 20, dugout: 0x2a5b4d, dugoutIn: [0x2f7a5c, 0x9cc13f],
  },
  明治神宮野球場: {
    infield: { k: 'SKIN', radius: 29, apron: 2.6, path: 1.9, home: 4.6 },
    dirt: 0xbd6a52, turf: 0x6c9450, mow: { k: 'NONE', w: 6, amp: 0 }, foulTurf: 0x718a50,
    track: { out: 4.4, side: 0, back: 0, color: 0xa8573f, turf: true, noLine: true }, pens: [40, 60, 7.2, 10.2],
    foul: { wide: 17, pole: 4, bend: 30 }, rail: YELLOW, pole: 0xf0a62c, poleH: 18, dugout: 0x3f9bdc, awning: { tilt: 0.14, over: 0.75, cage: 5.4 },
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
    foul: { wide: 20, pole: 3, bend: 27 }, rail: YELLOW, pole: 0xf08a1f, dugout: 0x1c4fa0,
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
    dirt: 0xbc5a3e, turf: 0x76954f, mow: { k: 'NONE', w: 6, amp: 0 },
    track: { out: 4.2, side: 3.6, back: 3.6, color: 0xb0543c },
    foul: { wide: 17, pole: 3.6, bend: 28 }, rail: 0x1d5a45, pole: YELLOW, dugout: 0x1d3a33,
  },
};

const regional = new WeakMap<StadiumSpec, GroundProfile>();

/** グラウンドの形と色。学校の球場は全面が土なので undefined */
export function groundProfileOf(spec: StadiumSpec): GroundProfile | undefined {
  if (spec.isSchoolGround) return undefined;
  if (spec.kind === 'RARE') return RARE_GROUNDS[spec.name];
  let g = regional.get(spec);
  if (g) return g;
  const own = proGroundOf(spec);
  if (isParkKind(spec) && !own) return undefined;
  const measured = own && proFoulOf(spec);
  g = !own ? regionalGround(spec) : !measured ? own : { ...own, foul: {
    ...own.foul!, back: measured.back, flat: measured.flat, bow: measured.bow, drawn: measured.drawn, wide: (measured.walls[0][0] + measured.walls[1][0]) / 2,
    pole: (measured.walls[0][6] + measured.walls[1][6]) / 2, bend: 26.5, sides: [measured.walls[0].slice(1), measured.walls[1].slice(1)],
  } };
  regional.set(spec, g);
  return g;
}

/** 甲子園・プロ野球の本拠地・メジャーの、測り直す前の形。客席の図面の奥行きは、この壁から測ってある */
export function proGroundOf(spec: StadiumSpec): GroundProfile | undefined {
  return isParkKind(spec) ? parkOf(spec)?.ground : GROUND_PROFILES[spec.name];
}

/** 上の表にない公式戦球場の、ポールでのファウルゾーンの幅 m（航空写真で見た球場の、だいたいの中ほど） */
export const DEFAULT_POLE_GAP = { NARROW: 3, NORMAL: 5, WIDE: 6.5 } as const;
export const DEFAULT_FOUL_BEND = 28;
