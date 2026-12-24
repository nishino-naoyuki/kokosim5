/**
 * 球場の外観データの型と、書き起こしに使う小さな部品。
 */
export type RoofKind =
  /** 平らな庇 */
  | 'FLAT'
  /** 中央が高い曲面の大屋根 */
  | 'ARC'
  /** 山形が連なる膜屋根 */
  | 'WAVE'
  /** 骨組みが見える屋根 */
  | 'TRUSS';
export type LightStyle = 'POLE' | 'TWIN' | 'LATTICE' | 'FAN';
export type BoardShape =
  /** 長方形 */
  | 'SLAB'
  /** 横に長い */
  | 'WIDE'
  /** 上が広い台形 */
  | 'TRAPEZOID'
  /** 細い台の上に横長の板 */
  | 'TOP_HEAVY'
  /** 両肩が段になった形 */
  | 'STEPPED'
  /** 縦長の塔 */
  | 'TOWER'
  /** 中央に時計の塔が立つ */
  | 'CLOCK_TOWER'
  /** 上が丸い */
  | 'DOMED'
  /** バックスクリーンの隣に、別に得点板が立つ */
  | 'SPLIT'
  /** 甲子園：左右の表示面の間に、段のついた時計塔 */
  | 'KOSHIEN'
  /** 神宮：灰色の建物の上に、角形の時計を載せた大きな黒い板 */
  | 'JINGU';
export type Backdrop = 'TREES' | 'HILLS' | 'MOUNTAINS' | 'CITY' | 'FUJI' | 'GLASS_HALL';
/** 何の写真を見て決めたか（NONE は写真が見つからず、規模と土地柄からの推定） */
export type LookSource = 'INSIDE' | 'OUTSIDE' | 'AERIAL' | 'NONE';

export type OutfieldKind =
  /** 個別の座席がある外野スタンド */
  | 'STAND'
  /** 段のある長いす席 */
  | 'BENCH'
  /** 芝生席 */
  | 'BERM'
  /** 客席なし（フェンスのすぐ外が地面） */
  | 'NONE';

/** スタンド外壁の仕上げ */
export type Facade = 'PANEL' | 'IVY' | 'BRICK' | 'ARCH' | 'GLASS';

/** 捕手の後ろの壁。高さは打球の判定にも使う */
export interface BackstopLook {
  /** 壁の高さ m（この上に防球ネットが張られる） */
  h: number;
  /**
   * ROOMS＝記録室・放送室・本部室の窓が並ぶ／BAND＝横長の窓が1本／SLIT＝細いのぞき窓／NONE＝窓なし
   * WIDE＝壁いっぱいの大きな窓を柱で区切る／SASH＝引き違いの窓が何組も並ぶ／LOUVER＝横桟の格子
   */
  windows: 'ROOMS' | 'BAND' | 'SLIT' | 'WIDE' | 'SASH' | 'LOUVER' | 'NONE';
  /** 壁の色（省略時は stadiumBackstops.ts が決める） */
  color?: number;
  /** 足もとの帯（緩衝材か、塗り分け）の高さ m と色 */
  low?: { h: number; color: number };
  /** 窓枠と柱の色 */
  frame?: number;
  /** ゴムの緩衝材で覆われている（false はコンクリートの壁） */
  pad: boolean;
  /** 写真で確かめたもの。false は球場の規模からの推定 */
  seen?: boolean;
}

/**
 * 球場の外にある、その土地ならではのもの。
 * 角度は本塁から見た方角（0＝中堅、＋が右翼側、±180＝バックネットの後ろ）、距離は壁・フェンスの外側へ何 m か。
 */
export type Scenery =
  | { k: 'WATER'; from: number; to: number; near: number; far?: number }
  | { k: 'RAIL'; deg: number; dist: number; color: number; deck?: number }
  | { k: 'CASTLE'; deg: number; dist: number }
  | { k: 'WHEEL'; deg: number; dist: number }
  | { k: 'BIG_TREES'; from: number; to: number; dist: number; n: number; r: number }
  | { k: 'PALMS'; from: number; to: number; dist: number; n: number }
  | { k: 'WOODS'; from: number; to: number; near?: number }
  | { k: 'HOUSES'; from: number; to: number }
  | { k: 'NET'; from: number; to: number; h: number; color: number }
  /** style＝天井の作り。open＝屋根と客席のあいだが開いていて、外の緑が見える */
  | { k: 'DOME'; color: number; style: 'MEMBRANE' | 'RIBS' | 'RINGS' | 'LATTICE'; open?: boolean };

export interface StadiumLook {
  /** 内野席の色（下段から上段へ） */
  seats: number[];
  /** 外野席・外野寄りの席の色（省略時は内野席と同じ） */
  outerSeats?: number;
  /** 内野スタンドの奥行き m */
  depth: number;
  /** 内野スタンドがライン沿いに続く長さ m。その先は芝生席 */
  reach: number;
  outfield: OutfieldKind;
  /** 外野席の奥行き m（左右で違うときは [左, 右]） */
  outDepth?: number | [number, number];
  /** 内野席の傾き [手前, 奥, 折れ目の奥行き m]。省略時は一様に 0.66 */
  rake?: [number, number, number];
  /** 2階席：奥行き d から step m 高くなる */
  tier?: { d: number; step: number };
  /** 内野席と切れ目のある、一様な傾きの応援席（アルプススタンド）。from＝始まる位置 m */
  alps?: { from: number; slope: number; color: number };
  /** 芝生席の色 */
  berm?: number;
  roof?: { kind: RoofKind; color: number; reach: number; frame?: number; solar?: boolean; inner?: number };
  lights?: { count: 4 | 6 | 8; style: LightStyle; color: number; round?: boolean };
  /** up＝ふつうより高く掲げる分 m。twin＝正面でなく左右に1枚ずつ（deg＝方角、dist＝本塁からの距離、y＝下端の高さ） */
  board: { shape: BoardShape; color: number; width: number; deg?: number; back?: number; up?: number; twin?: { deg: number; dist: number; y: number } };
  backstop: BackstopLook;
  backdrop: Backdrop[];
  scenery?: Scenery[];
  /** 客の入り 0〜1 */
  crowd: number;
  /** スタンド外壁の色と仕上げ */
  wall?: number;
  facade?: Facade;
  source: LookSource;
}

export const C = {
  navy: 0x43598a, blue: 0x4a74ad, sky: 0x74aed0, aqua: 0x6fc0b8, mint: 0x82c3a4, green: 0x47805c, deepGreen: 0x33604a, teal: 0x4a8f88,
  red: 0xa94c45, orange: 0xc8774f, coral: 0xc07262, pink: 0xc98d86, yellow: 0xd9b44a, white: 0xdadfe2, gray: 0x9aa1a6,
  dark: 0x343a42, black: 0x1a1d21, concrete: 0xb0aca2, beige: 0xc9bb9f, brown: 0x6d4a38, steel: 0xaab4bb, redPole: 0x9c4a3c,
  boardBlack: 0x15181b, boardGreen: 0x1d4634, boardNavy: 0x1a2c4e, boardBlue: 0x27508c, dryGrass: 0xa79a5e,
} as const;

/** 市民球場の形：記録室・放送室の窓がある壁（色と窓の並びは stadiumBackstops.ts が球場ごとに決める） */
export const ROOMS: BackstopLook = { h: 2.9, windows: 'ROOMS', pad: false };
/** 小さい球場：腰より少し高い壁だけ */
export const LOW_WALL: BackstopLook = { h: 1.5, windows: 'NONE', pad: false };
/** プロが使う球場：緩衝材の低い壁のすぐ後ろが客席 */
export const PRO_PAD: BackstopLook = { h: 1.6, windows: 'NONE', pad: true };
/** 緩衝材の壁に、横長の窓が1本 */
export const PAD_BAND: BackstopLook = { h: 2.4, windows: 'BAND', pad: true };

/** 何も分からない地方球場の標準形 */
export const BASE: StadiumLook = {
  seats: [C.sky], depth: 13, reach: 58, outfield: 'BERM',
  lights: { count: 6, style: 'POLE', color: C.gray },
  board: { shape: 'SLAB', color: C.boardGreen, width: 20 },
  backstop: ROOMS,
  backdrop: ['TREES'], crowd: 0.3, source: 'NONE',
};
export const look = (o: Partial<StadiumLook>): StadiumLook => ({ ...BASE, source: 'INSIDE', ...o });
export const roof = (kind: RoofKind, color: number, reach: number) => ({ kind, color, reach });
export const lights = (count: 4 | 6 | 8, style: LightStyle, color: number) => ({ count, style, color });
export const board = (shape: BoardShape, color: number, width: number) => ({ shape, color, width });

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** 内野席の収容人数から、スタンドの長さと奥行きを決める（1席あたり通路込みで約 0.5m²） */
export function infieldSize(seats: number): { depth: number; reach: number } {
  const reach = seats < 1500 ? 24 : seats < 3000 ? 36 : seats < 5500 ? 50 : seats < 9000 ? 62 : seats < 14000 ? 74 : 86;
  return { reach, depth: Math.round(clamp((seats * 0.5) / (60 + reach * 2), 9, 26) * 10) / 10 };
}

/** 外野席の収容人数から奥行きを決める */
export const outfieldDepth = (seats: number): number => Math.round(clamp((seats * 0.5) / 190, 5, 26) * 10) / 10;
