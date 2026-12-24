import type { StadiumSpec } from './stadium';

/**
 * 球場ごとの外観（席の色・屋根・照明・スコアボード・外野席・周りの景色）。
 *
 * 公開写真を見て特徴だけを読み取り、手で書き起こしたデータ。写真そのものはゲームに含めない。
 * 寸法・フェンス・地面の種類は StadiumSpec のまま使い、ここでは打球の判定に関わる値を持たない。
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
  | 'CLOCK_TOWER';
export type Backdrop = 'TREES' | 'HILLS' | 'MOUNTAINS' | 'CITY' | 'FUJI' | 'GLASS_HALL';
/** 何の写真を見て決めたか（NONE は写真が見つからず、規模と土地柄からの推定） */
export type LookSource = 'INSIDE' | 'OUTSIDE' | 'AERIAL' | 'NONE';

export interface StadiumLook {
  /** 内野席の色（下段から上段へ） */
  seats: number[];
  /** 外野寄りの席の色（省略時は内野席と同じ） */
  outerSeats?: number;
  /** 内野スタンドの奥行き m */
  depth: number;
  /** 内野スタンドがライン沿いに続く長さ m。その先は芝生席 */
  reach: number;
  outfield: 'STAND' | 'BERM';
  /** 芝生席の色 */
  berm?: number;
  roof?: { kind: RoofKind; color: number; reach: number };
  lights?: { count: 4 | 6 | 8; style: LightStyle; color: number };
  board: { shape: BoardShape; color: number; width: number };
  backdrop: Backdrop[];
  /** 客の入り 0〜1 */
  crowd: number;
  /** スタンド外壁の色 */
  wall?: number;
  /** 芝・土の見た目の色（省略時は球場データから） */
  turf?: number;
  dirt?: number;
  source: LookSource;
}

const C = {
  navy: 0x24365e, blue: 0x2c62b4, sky: 0x74aed0, aqua: 0x6fc0b8, mint: 0x82c3a4, green: 0x2f7a4c, deepGreen: 0x1f5238,
  red: 0xb23a34, orange: 0xd4683a, coral: 0xc9604f, pink: 0xc98d86, yellow: 0xd9b44a, white: 0xdadfe2, gray: 0x9aa1a6,
  dark: 0x343a42, black: 0x1a1d21, concrete: 0xb0aca2, beige: 0xc9bb9f, brown: 0x6d4a38, steel: 0xaab4bb, redPole: 0x9c4a3c,
  boardBlack: 0x15181b, boardGreen: 0x1d4634, boardNavy: 0x1a2c4e, boardBlue: 0x27508c, dryGrass: 0xa79a5e,
} as const;

/** 何も分からない地方球場の標準形 */
const BASE: StadiumLook = {
  seats: [C.sky], depth: 13, reach: 58, outfield: 'BERM',
  lights: { count: 6, style: 'POLE', color: C.gray },
  board: { shape: 'SLAB', color: C.boardGreen, width: 20 },
  backdrop: ['TREES'], crowd: 0.3, source: 'NONE',
};
const look = (o: Partial<StadiumLook>): StadiumLook => ({ ...BASE, source: 'INSIDE', ...o });
const roof = (kind: RoofKind, color: number, reach: number) => ({ kind, color, reach });
const lights = (count: 4 | 6 | 8, style: LightStyle, color: number) => ({ count, style, color });
const board = (shape: BoardShape, color: number, width: number) => ({ shape, color, width });

export const STADIUM_LOOKS: Record<string, StadiumLook> = {
  // --- 全国 ---
  阪神甲子園球場: look({
    seats: [C.deepGreen, 0x2a5f45], outerSeats: 0xb9bdb6, depth: 26, reach: 200, outfield: 'STAND', roof: roof('TRUSS', 0x3a4046, 58),
    lights: lights(6, 'LATTICE', 0x4c5358), board: board('CLOCK_TOWER', C.boardBlack, 34), backdrop: ['MOUNTAINS', 'CITY'], crowd: 0.93, wall: 0x4d6b45,
  }),
  明治神宮野球場: look({
    seats: [C.blue, 0x3d78c8], depth: 24, reach: 200, outfield: 'STAND', lights: lights(6, 'LATTICE', C.white),
    board: board('CLOCK_TOWER', 0x1d2226, 28), backdrop: ['TREES', 'CITY'], crowd: 0.5, wall: 0x9b6b58,
  }),
  旭川スタルヒン球場: look({
    seats: [C.pink, C.coral], depth: 18, reach: 62, roof: roof('ARC', C.gray, 14), lights: lights(6, 'POLE', C.gray),
    board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES', 'MOUNTAINS'],
  }),
  // --- 北海道・東北 ---
  エスコンフィールドHOKKAIDO: look({
    seats: [0x23272c, 0x30363c], depth: 26, reach: 200, outfield: 'STAND', roof: roof('FLAT', 0x24282d, 80), lights: undefined,
    board: board('WIDE', C.boardBlack, 34), backdrop: ['GLASS_HALL', 'TREES'], crowd: 0.55, wall: 0x6a4a3e,
  }),
  札幌市円山球場: look({
    seats: [C.green], depth: 15, reach: 60, roof: roof('FLAT', C.dark, 12), lights: undefined, board: board('SLAB', C.boardGreen, 20),
    backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: 0xd9cfae,
  }),
  弘前市運動公園はるか夢球場: look({
    seats: [C.navy, C.blue], depth: 20, reach: 62, roof: roof('TRUSS', 0x6b7278, 24), lights: lights(6, 'POLE', C.gray),
    board: board('WIDE', C.boardBlack, 28), backdrop: ['TREES', 'MOUNTAINS'], source: 'OUTSIDE', wall: 0x6b3f3a,
  }),
  青森県営野球場: look({
    seats: [C.mint], depth: 12, reach: 62, lights: lights(4, 'POLE', C.dark), board: board('SLAB', C.boardGreen, 18), backdrop: ['TREES'], crowd: 0.22,
  }),
  きたぎんボールパーク: look({
    seats: [C.navy, 0x3b4a6b], depth: 20, reach: 62, berm: C.dryGrass, roof: roof('TRUSS', C.white, 22), lights: lights(6, 'POLE', C.dark),
    board: board('TOP_HEAVY', C.boardNavy, 26), backdrop: ['MOUNTAINS'], dirt: 0xa8422f, crowd: 0.45, wall: 0x5a4250,
  }),
  花巻球場: look({
    seats: [C.green], depth: 15, reach: 60, lights: lights(6, 'LATTICE', C.gray), backdrop: ['TREES', 'MOUNTAINS'], source: 'OUTSIDE', wall: 0xa5573f,
  }),
  こまちスタジアム: look({
    seats: [C.blue, C.blue, C.red], depth: 22, reach: 70, roof: roof('ARC', C.white, 28), lights: lights(6, 'POLE', C.dark),
    board: board('TOP_HEAVY', C.boardBlack, 26), backdrop: ['TREES'], wall: C.white,
  }),
  さきがけ八橋球場: look({
    seats: [C.aqua], depth: 11, reach: 58, lights: undefined, board: board('SLAB', C.boardGreen, 18), backdrop: ['TREES'], wall: C.white,
  }),
  ヤマリョースタジアム山形: look({
    seats: [C.aqua, C.sky], depth: 17, reach: 72, lights: lights(6, 'POLE', C.redPole), board: board('SLAB', C.boardGreen, 24),
    backdrop: ['TREES', 'MOUNTAINS'], crowd: 0.4,
  }),
  鶴岡ドリームスタジアム: look({
    seats: [C.white], depth: 11, reach: 40, lights: undefined, board: board('SLAB', C.boardBlue, 18), backdrop: ['TREES', 'MOUNTAINS'], crowd: 0.2,
  }),
  楽天モバイルパーク宮城: look({
    seats: [0x7a1f2b, C.red], depth: 24, reach: 200, outfield: 'STAND', roof: roof('FLAT', C.white, 16), lights: lights(6, 'LATTICE', C.redPole),
    board: board('TOWER', C.boardBlack, 20), backdrop: ['TREES', 'CITY'], crowd: 0.5,
  }),
  仙台市民球場: look({ seats: [C.yellow, C.gray], depth: 14, reach: 56, backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.concrete }),
  ヨークいわきスタジアム: look({
    seats: [C.blue, C.red], depth: 17, reach: 62, lights: lights(6, 'TWIN', C.gray), board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES', 'HILLS'],
  }),
  福島県営あづま球場: look({
    seats: [C.green, C.mint], depth: 20, reach: 66, roof: roof('ARC', C.concrete, 18), lights: lights(6, 'POLE', C.gray),
    board: board('TOP_HEAVY', 0x5a8f9c, 28), backdrop: ['TREES', 'MOUNTAINS'], wall: C.concrete,
  }),
  // --- 関東・東京 ---
  ノーブルホームスタジアム水戸: look({
    seats: [C.coral, C.coral, C.sky], depth: 20, reach: 72, roof: roof('ARC', 0x6e6660, 30), lights: lights(6, 'POLE', C.redPole),
    board: board('SLAB', C.boardBlue, 24), backdrop: ['TREES'], wall: C.dark,
  }),
  'J:COMスタジアム土浦': look({
    seats: [0x4a5666, C.dark], outerSeats: C.sky, depth: 16, reach: 66, lights: lights(6, 'POLE', C.brown), board: board('WIDE', C.boardBlack, 28),
    backdrop: ['TREES', 'CITY'], wall: C.concrete,
  }),
  エイジェックスタジアム: look({
    seats: [C.blue, C.green, C.orange], depth: 18, reach: 66, roof: roof('FLAT', C.dark, 14), lights: lights(6, 'POLE', C.gray),
    board: board('SLAB', C.boardGreen, 24), backdrop: ['TREES'], wall: C.beige,
  }),
  清原球場: look({
    seats: [C.blue], depth: 18, reach: 74, roof: roof('ARC', C.dark, 12), lights: lights(6, 'POLE', C.redPole), backdrop: ['TREES'], source: 'AERIAL', wall: C.concrete,
  }),
  上毛新聞敷島球場: look({
    seats: [C.navy, C.mint], depth: 19, reach: 74, lights: lights(6, 'POLE', C.white), board: board('SLAB', C.boardNavy, 22), backdrop: ['TREES', 'MOUNTAINS'],
  }),
  高崎市城南球場: look({ seats: [C.gray], depth: 11, reach: 48, lights: lights(6, 'POLE', C.redPole), backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.concrete }),
  埼玉県営大宮公園野球場: look({
    seats: [C.coral, C.navy], depth: 20, reach: 200, outfield: 'STAND', lights: lights(6, 'TWIN', C.dark), board: board('WIDE', C.boardBlack, 26),
    backdrop: ['TREES', 'CITY'], crowd: 0.35,
  }),
  上尾市民球場: look({
    seats: [C.sky], depth: 13, reach: 54, lights: lights(6, 'POLE', C.brown), board: board('TRAPEZOID', C.boardGreen, 24), backdrop: ['TREES'], crowd: 0.22,
  }),
  ZOZOマリンスタジアム: look({
    seats: [C.orange, C.navy], depth: 26, reach: 200, outfield: 'STAND', lights: lights(8, 'POLE', C.white), board: board('WIDE', C.boardBlack, 34),
    backdrop: ['CITY'], crowd: 0.45, wall: C.sky,
  }),
  ゼットエーボールパーク: look({
    seats: [C.sky], depth: 16, reach: 60, roof: roof('WAVE', C.white, 24), lights: lights(6, 'POLE', C.brown), board: board('TRAPEZOID', C.boardBlue, 24), backdrop: ['TREES'],
  }),
  スリーボンドスタジアム八王子: look({
    seats: [C.green], depth: 13, reach: 56, lights: lights(6, 'POLE', C.brown), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.concrete,
  }),
  横浜スタジアム: look({
    seats: [C.blue, 0x1f57b0], depth: 26, reach: 200, outfield: 'STAND', lights: lights(6, 'FAN', C.white), board: board('WIDE', C.boardBlack, 34),
    backdrop: ['TREES', 'CITY'], crowd: 0.55,
  }),
  'サーティーフォー保土ケ谷球場': look({
    seats: [C.blue, 0x356a9e], depth: 18, reach: 64, roof: roof('FLAT', 0x4b5f62, 20), lights: lights(6, 'TWIN', C.gray),
    board: board('STEPPED', C.boardGreen, 26), backdrop: ['TREES'], wall: C.concrete,
  }),
  山日YBS球場: look({
    seats: [C.orange, C.gray], depth: 18, reach: 66, berm: C.dryGrass, lights: lights(6, 'POLE', C.brown), board: board('TRAPEZOID', 0x2a2422, 32),
    backdrop: ['TREES', 'MOUNTAINS'], wall: C.concrete,
  }),
  富士北麓公園野球場: look({
    seats: [C.white], depth: 11, reach: 42, lights: undefined, board: board('SLAB', C.boardGreen, 18), backdrop: ['TREES', 'FUJI'], source: 'AERIAL', crowd: 0.2,
  }),
  // --- 北信越・東海 ---
  'HARD OFF ECOスタジアム新潟': look({
    seats: [C.navy, 0x33507f], depth: 25, reach: 90, roof: roof('ARC', C.white, 46), lights: lights(6, 'POLE', C.dark),
    board: board('TOP_HEAVY', C.boardBlack, 30), backdrop: ['TREES'], dirt: 0xa84f3a, crowd: 0.35, wall: C.white,
  }),
  三条パール金属スタジアム: look({
    seats: [C.orange], depth: 16, reach: 60, lights: lights(6, 'POLE', C.dark), board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES', 'HILLS'],
  }),
  セキスイハイム松本スタジアム: look({
    seats: [C.green, C.sky], depth: 19, reach: 66, roof: roof('ARC', C.white, 22), lights: lights(6, 'POLE', C.gray), backdrop: ['TREES', 'MOUNTAINS'], source: 'OUTSIDE', wall: C.white,
  }),
  長野オリンピックスタジアム: look({
    seats: [C.sky, C.blue], depth: 25, reach: 92, berm: C.dryGrass, lights: lights(6, 'POLE', C.gray), board: board('TOP_HEAVY', 0x2c4238, 36),
    backdrop: ['TREES', 'MOUNTAINS'], wall: C.concrete,
  }),
  '富山市民球場アルペンスタジアム': look({
    seats: [C.navy, C.gray], depth: 22, reach: 82, lights: lights(6, 'TWIN', C.dark), board: board('TOP_HEAVY', 0x35304a, 26),
    backdrop: ['TREES', 'MOUNTAINS'], turf: 0x2f9a80, crowd: 0.4, wall: C.white,
  }),
  高岡市営城光寺野球場: look({ seats: [C.sky], depth: 12, reach: 52, lights: undefined, backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.beige }),
  石川県立野球場: look({
    seats: [C.sky, C.orange], depth: 17, reach: 72, lights: lights(6, 'FAN', C.dark), board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES'], crowd: 0.25,
  }),
  弁慶スタジアム: look({ seats: [C.blue], depth: 16, reach: 58, roof: roof('TRUSS', C.white, 24), backdrop: ['TREES'], source: 'OUTSIDE', wall: C.concrete }),
  'セーレン・ドリームスタジアム': look({
    seats: [C.sky, C.white], depth: 20, reach: 70, lights: lights(6, 'TWIN', C.dark), board: board('STEPPED', C.boardNavy, 24), backdrop: ['TREES', 'HILLS'],
  }),
  敦賀市総合運動公園野球場: look({
    seats: [C.blue], depth: 12, reach: 48, lights: lights(6, 'POLE', C.dark), board: board('SLAB', 0x33291f, 18), backdrop: ['TREES', 'MOUNTAINS'], crowd: 0.2, wall: C.white,
  }),
  静岡草薙球場: look({
    seats: [C.navy, 0x4a5a78], depth: 21, reach: 84, roof: roof('FLAT', C.dark, 16), lights: lights(6, 'POLE', C.gray), board: board('WIDE', C.boardBlack, 28),
    backdrop: ['CITY', 'FUJI'], crowd: 0.6,
  }),
  浜松球場: look({
    seats: [C.blue], depth: 19, reach: 200, outfield: 'STAND', lights: lights(6, 'LATTICE', C.white), board: board('SLAB', 0x33211d, 24), backdrop: ['TREES'], crowd: 0.55,
  }),
  岡崎レッドダイヤモンドスタジアム: look({
    seats: [C.aqua, C.sky], depth: 18, reach: 64, roof: roof('FLAT', C.white, 26), lights: lights(6, 'FAN', C.redPole), board: board('SLAB', C.boardNavy, 20), backdrop: ['TREES'], wall: C.white,
  }),
  熱田愛知時計120スタジアム: look({
    seats: [C.blue], depth: 12, reach: 52, lights: lights(4, 'POLE', C.white), backdrop: ['TREES', 'CITY'], crowd: 0.18,
  }),
  ぎふしん長良川球場: look({
    seats: [0x2f8f86, C.aqua], outerSeats: C.orange, depth: 21, reach: 200, outfield: 'STAND', lights: lights(6, 'TWIN', C.brown), board: board('WIDE', C.boardBlack, 28),
    backdrop: ['CITY', 'HILLS'], wall: C.concrete,
  }),
  大垣市営北公園野球場: look({ seats: [C.sky], depth: 14, reach: 56, lights: lights(6, 'POLE', C.dark), backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.concrete }),
  津球場公園内野球場: look({
    seats: [C.gray], depth: 13, reach: 54, lights: lights(6, 'LATTICE', C.steel), board: board('STEPPED', 0x215a3e, 22), backdrop: ['TREES', 'CITY'], crowd: 0.2,
  }),
  四日市市営霞ヶ浦第一野球場: look({ seats: [C.green], depth: 14, reach: 56, backdrop: ['TREES'], source: 'NONE' }),
  // --- 近畿 ---
  マイネットスタジアム皇子山: look({
    seats: [C.deepGreen, C.green], depth: 20, reach: 74, roof: roof('WAVE', C.white, 24), lights: lights(6, 'LATTICE', C.gray),
    board: board('SLAB', C.boardBlack, 22), backdrop: ['TREES', 'HILLS'],
  }),
  オセアンBC彦根球場: look({
    seats: [C.blue], depth: 16, reach: 58, lights: lights(6, 'POLE', C.dark), backdrop: ['TREES', 'MOUNTAINS'], source: 'OUTSIDE', wall: C.concrete,
  }),
  わかさスタジアム京都: look({
    seats: [C.navy], outerSeats: C.orange, depth: 21, reach: 200, outfield: 'STAND', lights: lights(6, 'LATTICE', C.steel), board: board('WIDE', 0x20483a, 32),
    backdrop: ['TREES', 'HILLS'], crowd: 0.4,
  }),
  太陽が丘球場: look({ seats: [C.green], depth: 13, reach: 54, backdrop: ['TREES', 'HILLS'], source: 'NONE' }),
  大阪シティ信用金庫スタジアム: look({
    seats: [C.navy, C.sky], depth: 19, reach: 78, roof: roof('FLAT', C.dark, 18), lights: lights(6, 'FAN', C.white), board: board('WIDE', C.boardBlack, 28),
    backdrop: ['TREES'], crowd: 0.4,
  }),
  南港中央野球場: look({
    seats: [C.orange, C.red], depth: 16, reach: 62, roof: roof('FLAT', C.dark, 14), lights: lights(6, 'POLE', C.dark), board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES', 'CITY'],
  }),
  ほっともっとフィールド神戸: look({
    seats: [C.green, C.deepGreen], depth: 25, reach: 200, outfield: 'STAND', roof: roof('FLAT', C.white, 18), lights: lights(6, 'TWIN', C.dark),
    board: board('WIDE', C.boardBlack, 34), backdrop: ['TREES', 'HILLS'], crowd: 0.45,
  }),
  明石トーカロ球場: look({
    seats: [C.orange, C.blue], depth: 17, reach: 74, lights: undefined, board: board('SLAB', C.boardNavy, 24), backdrop: ['TREES', 'CITY'], crowd: 0.45,
  }),
  さとやくスタジアム: look({
    seats: [C.blue], depth: 16, reach: 60, roof: roof('FLAT', C.white, 12), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.white,
  }),
  大和郡山市営球場: look({ seats: [C.gray], depth: 11, reach: 46, lights: lights(4, 'POLE', C.gray), backdrop: ['TREES', 'CITY'], source: 'AERIAL', crowd: 0.2 }),
  紀三井寺公園野球場: look({
    seats: [C.white, C.sky], depth: 17, reach: 70, lights: lights(6, 'POLE', C.gray), board: board('SLAB', C.boardBlack, 18), backdrop: ['TREES', 'HILLS'], wall: C.white,
  }),
  上富田スポーツセンター野球場: look({ seats: [C.green], depth: 11, reach: 44, backdrop: ['TREES', 'HILLS'], source: 'NONE', crowd: 0.18 }),
  // --- 中国・四国 ---
  ヤマタスポーツパーク野球場: look({ seats: [C.green], depth: 14, reach: 56, backdrop: ['TREES', 'HILLS'], source: 'AERIAL' }),
  'どらドラパーク米子市民球場': look({
    seats: [C.green], outerSeats: C.coral, depth: 17, reach: 72, berm: 0xb09a55, lights: lights(6, 'POLE', C.brown), board: board('SLAB', C.boardBlack, 20),
    backdrop: ['TREES', 'HILLS'], wall: C.concrete,
  }),
  島根県立浜山公園野球場: look({ seats: [C.green], depth: 14, reach: 56, backdrop: ['TREES'], source: 'NONE' }),
  松江市営野球場: look({ seats: [C.green], depth: 13, reach: 52, backdrop: ['TREES', 'HILLS'], source: 'NONE' }),
  倉敷マスカットスタジアム: look({
    seats: [C.coral, C.blue, C.green], depth: 25, reach: 96, roof: roof('ARC', 0x5a7280, 44), lights: lights(6, 'TWIN', C.gray),
    board: board('WIDE', 0x1d3f4a, 34), backdrop: ['TREES', 'HILLS'], crowd: 0.45,
  }),
  エイコンスタジアム: look({
    seats: [C.mint, C.white], depth: 14, reach: 60, berm: C.dryGrass, lights: lights(6, 'LATTICE', C.steel), board: board('SLAB', C.boardGreen, 20), backdrop: ['TREES', 'CITY'], crowd: 0.2,
  }),
  'MAZDA Zoom-Zoom スタジアム': look({
    seats: [C.red, 0x8f2c2a], depth: 25, reach: 200, outfield: 'STAND', roof: roof('FLAT', 0x4a4f55, 40), lights: lights(6, 'FAN', C.white),
    board: board('WIDE', C.boardBlack, 32), backdrop: ['CITY', 'HILLS'], crowd: 0.55, wall: 0x9c4038,
  }),
  ぶんちゃんしまなみ球場: look({
    seats: [C.green, C.mint], depth: 18, reach: 72, lights: lights(6, 'POLE', C.brown), board: board('SLAB', C.boardGreen, 22), backdrop: ['TREES', 'HILLS'], crowd: 0.45, wall: C.concrete,
  }),
  山口マツダ西京きずなスタジアム: look({
    seats: [C.sky], depth: 17, reach: 62, roof: roof('ARC', C.concrete, 16), lights: lights(6, 'POLE', C.dark), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.concrete,
  }),
  ユーピーアールスタジアム: look({
    seats: [C.blue], depth: 17, reach: 62, roof: roof('ARC', C.white, 20), lights: lights(6, 'POLE', C.gray), backdrop: ['TREES'], source: 'OUTSIDE', wall: C.white,
  }),
  むつみスタジアム: look({
    seats: [C.green, C.mint], depth: 15, reach: 60, lights: lights(6, 'TWIN', C.gray), board: board('SLAB', C.boardGreen, 22), backdrop: ['TREES', 'HILLS'],
  }),
  オロナミンC球場: look({
    seats: [C.orange, C.green], depth: 18, reach: 66, lights: lights(6, 'LATTICE', C.dark), board: board('SLAB', 0x2f6f66, 24), backdrop: ['TREES', 'HILLS'], crowd: 0.35,
  }),
  レクザムスタジアム: look({
    seats: [C.green, C.deepGreen], outerSeats: C.orange, depth: 22, reach: 88, roof: roof('TRUSS', C.dark, 46), lights: lights(6, 'TWIN', C.redPole),
    board: board('SLAB', C.boardBlack, 24), backdrop: ['TREES', 'HILLS'], crowd: 0.35, wall: C.brown,
  }),
  レクザムボールパーク丸亀: look({
    seats: [C.sky], depth: 16, reach: 58, roof: roof('WAVE', C.white, 26), lights: lights(6, 'POLE', C.white), board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE',
  }),
  坊っちゃんスタジアム: look({
    seats: [C.sky, C.blue], depth: 25, reach: 200, outfield: 'STAND', roof: roof('FLAT', C.white, 30), lights: lights(6, 'POLE', C.gray),
    board: board('WIDE', C.boardNavy, 34), backdrop: ['CITY', 'MOUNTAINS'], crowd: 0.4,
  }),
  マドンナスタジアム: look({
    seats: [C.sky], depth: 12, reach: 44, roof: roof('ARC', C.white, 10), lights: lights(6, 'POLE', C.brown), board: board('SLAB', C.boardNavy, 20), backdrop: ['TREES', 'HILLS'], crowd: 0.2, wall: C.white,
  }),
  高知県立春野運動公園野球場: look({
    seats: [C.green, 0x4c9a5c], depth: 21, reach: 74, roof: roof('FLAT', 0x4d5a50, 40), lights: undefined, board: board('SLAB', C.boardBlack, 22), backdrop: ['TREES', 'HILLS'],
  }),
  高知市野球場: look({
    seats: [C.mint], depth: 12, reach: 54, lights: lights(4, 'POLE', C.green), board: board('SLAB', C.boardBlack, 22), backdrop: ['HILLS', 'CITY'],
  }),
  // --- 九州・沖縄 ---
  北九州市民球場: look({
    seats: [C.coral, C.gray], outerSeats: 0x5d6468, depth: 20, reach: 200, outfield: 'STAND', lights: lights(6, 'LATTICE', C.steel), board: board('CLOCK_TOWER', C.boardBlack, 22),
    backdrop: ['CITY', 'HILLS'], crowd: 0.35, wall: C.sky,
  }),
  春日公園野球場: look({
    seats: [C.sky], depth: 16, reach: 60, lights: lights(6, 'POLE', C.redPole), backdrop: ['TREES'], source: 'OUTSIDE', wall: C.concrete,
  }),
  さがみどりの森球場: look({
    seats: [C.green], depth: 19, reach: 66, roof: roof('TRUSS', 0x35523f, 28), lights: lights(6, 'POLE', C.dark), backdrop: ['TREES'], source: 'OUTSIDE', wall: C.beige,
  }),
  鳥栖市民球場: look({
    seats: [C.blue], depth: 12, reach: 48, lights: lights(6, 'POLE', C.gray), board: board('SLAB', C.boardGreen, 18), backdrop: ['TREES', 'HILLS'], crowd: 0.2, wall: C.white,
  }),
  '長崎ビッグNスタジアム': look({
    seats: [C.sky, C.blue], depth: 22, reach: 86, roof: roof('TRUSS', C.white, 24), lights: lights(6, 'LATTICE', C.steel), board: board('WIDE', C.boardBlack, 28),
    backdrop: ['CITY', 'HILLS'], crowd: 0.4, wall: 0xa9705a,
  }),
  佐世保市総合グラウンド野球場: look({ seats: [C.blue], depth: 15, reach: 56, lights: lights(6, 'POLE', C.dark), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.white }),
  リブワーク藤崎台球場: look({
    seats: [C.green, C.mint], depth: 20, reach: 72, roof: roof('FLAT', 0x7a6a52, 14), lights: lights(6, 'LATTICE', C.white), board: board('WIDE', 0x27333c, 28),
    backdrop: ['TREES'], crowd: 0.45, wall: C.gray,
  }),
  県南運動公園野球場: look({ seats: [C.sky], depth: 13, reach: 54, backdrop: ['TREES'], source: 'AERIAL' }),
  別大興産スタジアム: look({
    seats: [C.blue], depth: 17, reach: 62, roof: roof('FLAT', C.concrete, 16), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.concrete,
  }),
  臼杵市民球場: look({ seats: [C.gray], depth: 11, reach: 44, backdrop: ['TREES', 'HILLS'], source: 'NONE', crowd: 0.18 }),
  ひなたサンマリンスタジアム宮崎: look({
    seats: [C.sky, C.blue], depth: 24, reach: 92, roof: roof('ARC', 0x8fa3b3, 48), lights: lights(6, 'FAN', C.white), board: board('TOP_HEAVY', 0x1f3a34, 32),
    backdrop: ['TREES', 'MOUNTAINS'], crowd: 0.45,
  }),
  ひなたアイビースタジアム: look({
    seats: [C.orange, C.red], depth: 16, reach: 60, lights: lights(6, 'POLE', C.white), board: board('SLAB', C.boardNavy, 22), backdrop: ['TREES', 'HILLS'],
  }),
  平和リース球場: look({
    seats: [C.sky, C.blue], depth: 20, reach: 78, lights: lights(6, 'LATTICE', C.dark), board: board('SLAB', 0x2f4a4a, 26), backdrop: ['TREES', 'MOUNTAINS'], source: 'OUTSIDE',
  }),
  鴨池市民球場: look({ seats: [C.sky], depth: 12, reach: 48, roof: roof('FLAT', C.dark, 10), lights: undefined, backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.beige }),
  沖縄セルラースタジアム那覇: look({
    seats: [C.sky, C.blue], depth: 23, reach: 82, roof: roof('ARC', C.white, 36), lights: lights(6, 'LATTICE', C.white), board: board('TOP_HEAVY', 0xb9c2c6, 26),
    backdrop: ['TREES', 'CITY'], crowd: 0.4, wall: C.white,
  }),
  コザしんきんスタジアム: look({
    seats: [C.orange, C.sky], depth: 20, reach: 74, roof: roof('ARC', 0x74bda8, 30), lights: lights(6, 'POLE', C.white), backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.white,
  }),
};

const PRACTICE_A = look({ seats: [C.sky], depth: 12, reach: 48, lights: lights(4, 'POLE', C.gray), backdrop: ['TREES', 'HILLS'], crowd: 0.12, source: 'NONE' });
const PRACTICE_B = look({ seats: [C.green], depth: 11, reach: 42, lights: undefined, board: board('SLAB', C.boardGreen, 16), backdrop: ['TREES', 'CITY'], crowd: 0.1, source: 'NONE' });

/** 外観データ。学校の球場とレア球場は従来の作りのままなので null */
export function getStadiumLook(spec: StadiumSpec): StadiumLook | null {
  if (spec.isSchoolGround || spec.kind === 'RARE') return null;
  const own = STADIUM_LOOKS[spec.name];
  if (own) return own;
  if (spec.kind === 'PRACTICE') return spec.foulLine < 88 ? PRACTICE_B : PRACTICE_A;
  return BASE;
}
