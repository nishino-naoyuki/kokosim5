import type { StadiumSpec } from './stadium';
import { applyFence } from './stadiumFence';
import {
  beside, board, C, infieldSize, lights, look, LOW_WALL, outfieldDepth, PAD_BAND, PRO_PAD, roof, ROOMS,
  type LightStyle, type Scenery, type StadiumLook,
} from './stadiumLookKit';

/**
 * 都道府県のメイン・サブ以外で、2016〜2026年の地方大会（春・夏・秋）に使われた球場。
 *
 * 両翼・中堅・収容人数は公開資料の値。est が付くものは資料が見つからず、規模の近い球場からの推定。
 * 外観は公開されている航空写真・写真を見て特徴だけを書き起こした（写真はゲームに含めない）。
 */
export interface Venue {
  prefecture: string;
  spec: StadiumSpec;
  look: StadiumLook;
}

const GROUNDS = {
  CLAY: { dirtColor: 0x8a6847, infieldSurface: 'DIRT', infieldSurfaceLabel: '土（クレー舗装）' },
  BLACK: { dirtColor: 0x4b3b2f, infieldSurface: 'DIRT', infieldSurfaceLabel: '土（黒土）' },
  MIX: { dirtColor: 0x5d4939, infieldSurface: 'DIRT', infieldSurfaceLabel: '土（混合土）' },
  TURF: { dirtColor: 0x7b5c3f, infieldSurface: 'ARTIFICIAL_TURF', infieldSurfaceLabel: '人工芝' },
  RED: { dirtColor: 0x9b4d32, infieldSurface: 'ARTIFICIAL_TURF', infieldSurfaceLabel: '人工芝（赤土色の走路）' },
} as const satisfies Record<string, Partial<StadiumSpec>>;

interface Options extends Partial<StadiumLook> {
  /** 収容人数。[内野, 外野] か合計 */
  cap: number | [number, number];
  /** 照明塔の本数（0＝なし） */
  l: 0 | 4 | 6 | 8;
  ls?: LightStyle;
  fence?: number;
  /** 上側が網のフェンスの、ラバー部分の高さ */
  fenceSolid?: number;
  fenceColor?: number;
  /** 左翼だけ・右翼だけ違うとき */
  right?: number;
  bs?: number;
  foul?: StadiumSpec['foulTerritorySize'];
  curve?: StadiumSpec['fenceCurve'];
  /** 寸法が推定 */
  est?: boolean;
  note?: string;
}

const FENCE = { green: 0x27573f, blue: 0x2b65a8, navy: 0x2b3a58, dark: 0x1c4431 };

function v(prefecture: string, name: string, foulLine: number, center: number, ground: keyof typeof GROUNDS, o: Options): Venue {
  const { cap, l, ls, fence, fenceSolid, fenceColor, right, bs, foul, curve, est, note, ...rest } = o;
  const [inner, outer] = typeof cap === 'number' ? [cap * 0.5, cap * 0.5] : cap;
  const none = outer === 0;
  return {
    prefecture,
    spec: applyFence<StadiumSpec>({
      name, foulLine, center, kind: 'OFFICIAL',
      ...(right !== undefined ? { leftFoulLine: foulLine, rightFoulLine: right } : {}),
      fenceHeight: fence ?? 2.8,
      fenceColor: fenceColor ?? FENCE.green,
      ...GROUNDS[ground],
      foulTerritorySize: foul ?? 'NORMAL',
      backstopDepthSize: 'NORMAL',
      backstopDistanceMeters: bs ?? 18.5,
      ...(fenceSolid ? { fenceSolid } : {}),
      ...(curve ? { fenceCurve: curve } : {}),
      capacity: inner + outer,
      note: [est ? '両翼・中堅は推定値。' : '', note ?? ''].join('') || undefined,
    }),
    look: look({
      ...infieldSize(inner),
      outfield: none ? 'NONE' : 'BERM',
      ...(none ? {} : { outDepth: outfieldDepth(outer) }),
      lights: l === 0 ? undefined : lights(l, ls ?? 'POLE', C.gray),
      backstop: inner < 1600 ? LOW_WALL : ROOMS,
      crowd: 0.25, source: 'AERIAL',
      ...rest,
    }),
  };
}

const woods = (from = -100, to = 100, near?: number): Scenery => ({ k: 'WOODS', from, to, near });
const houses = (from = -120, to = 120): Scenery => ({ k: 'HOUSES', from, to });
const net = (from: number, to: number, h: number, color: number = C.green): Scenery => ({ k: 'NET', from, to, h, color });
const water = (from: number, to: number, near: number, far?: number): Scenery => ({ k: 'WATER', from, to, near, far });
type DomeScenery = Extract<Scenery, { k: 'DOME' }>;
const DOME = (seat: number, up: number, boardW: number, tone: number, style: DomeScenery['style'], cap: number, o: Partial<Options> = {}): Options => ({
  cap, l: 0, depth: 26, reach: 200, outfield: 'STAND', outDepth: 22, seats: [seat, up], tier: { d: 15, step: 3.2 },
  board: board('WIDE', C.boardBlack, boardW), backstop: PRO_PAD, backdrop: [], scenery: [{ k: 'DOME', color: tone, style }], crowd: 0.45, ...o,
});

export const VENUES: Venue[] = [
  // --- 北海道 ---
  v('北海道', '帯広の森野球場', 97.6, 122, 'CLAY', { cap: [8008, 15000], l: 0, fence: 2.5, bs: 20, seats: [C.green, C.blue], board: board('SLAB', C.boardBlack, 22), scenery: [woods()] }),
  v('北海道', '稚内大沼球場', 95, 120, 'CLAY', { cap: [2000, 5000], l: 0, seats: [C.sky], board: board('SLAB', C.boardBlue, 18), backdrop: ['HILLS'] }),
  v('北海道', '岩見沢市営球場', 98, 122, 'CLAY', { cap: [3000, 4500], l: 6, seats: [C.blue], backdrop: ['TREES'] }),
  v('北海道', '北見東陵公園野球場', 98, 122, 'CLAY', { cap: [5000, 7000], l: 0, seats: [C.green], backdrop: ['TREES', 'HILLS'], note: '中堅は推定。' }),
  v('北海道', 'ウインドヒルひがし北海道スタジアム', 97.6, 122, 'TURF', { cap: [5988, 12000], l: 0, seats: [C.coral], outerSeats: C.blue, note: '釧路市民球場。', outDepth: 18, sideSeats: { left: [C.white] }, ...beside(1, [18, 10.6, 0x1d5148], [C.boardBlack, 26], { gap: 0.4, low: 3.4 }) }),
  v('北海道', '士別ふどう野球場', 92, 116, 'MIX', { cap: [800, 4000], l: 0, seats: [C.gray], board: board('SLAB', C.boardGreen, 14), scenery: [woods(-110, 110, 4)], backdrop: ['HILLS'], outDepth: 10 }),
  v('北海道', '滝川市営球場', 98, 122, 'CLAY', { cap: [1000, 6000], l: 0, seats: [C.sky], board: board('SLAB', C.boardGreen, 16), outDepth: 8 }),
  v('北海道', '深川市民球場', 98, 122, 'CLAY', { cap: [1800, 5400], l: 6, fence: 2.7, seats: [C.sky], backdrop: ['TREES', 'HILLS'], note: 'ネット裏に本部・記録室・審判室・放送室。' }),
  v('北海道', '芦別市民球場', 99.1, 122, 'MIX', { cap: [1774, 2440], l: 0, seats: [C.blue], backdrop: ['TREES', 'HILLS'] }),
  v('北海道', '札幌市麻生球場', 92, 111, 'CLAY', { cap: [8000, 4000], l: 0, seats: [C.gray, C.sky], reach: 82, depth: 14, outDepth: 7, scenery: [houses(), net(-45, 45, 10)], backdrop: ['CITY'], ...beside(-1, [17, 9.1, C.boardGreen], [C.boardGreen, 17], { gap: 17, shift: 8 }) }),
  v('北海道', '札幌市モエレ沼公園野球場', 101.5, 122, 'CLAY', { cap: [4025, 0], l: 6, seats: [0xcdb48c], wall: 0xaab0b2, reach: 86, depth: 11, outfield: 'BERM', outDepth: 6, board: board('SLAB', C.boardBlack, 13), scenery: [{ k: 'HILL', deg: 27, dist: 62, r: 112, h: 44, color: 0x7fa650 }, woods(-60, -4, 8)], backdrop: ['TREES'], note: '右翼の後ろに、公園の名物の草の山（モエレ山）がそびえる。', source: 'INSIDE' }),
  v('北海道', 'とましんスタジアム', 98, 122, 'CLAY', { cap: [1066, 2500], l: 6, seats: [C.sky], scenery: [woods()], note: '苫小牧市営緑ケ丘球場。管理棟に記録室・放送室。', outDepth: 12 }),
  v('北海道', 'オーシャンスタジアム', 99.1, 122, 'CLAY', { cap: [12000, 8000], l: 6, seats: [C.coral], outerSeats: C.gray, board: board('WIDE', C.boardBlack, 26), backdrop: ['CITY', 'HILLS'], note: '函館・千代台公園野球場。', outDepth: 13, sideSeats: { left: [C.sky] }, reach: 80, scenery: [woods(-60, 60, 2)] }),
  v('北海道', 'エムデジ桜ケ丘球場', 91.79, 109.3, 'CLAY', { cap: [2500, 0], l: 0, right: 90.76, seats: [C.sky], scenery: [woods(-140, 140, 3)], backdrop: ['HILLS'], note: '小樽。まわりを林に囲まれる。' }),
  // --- 青森 ---
  v('青森県', '青森市営野球場', 98, 121, 'CLAY', { cap: [2945, 7065], l: 6, seats: [C.sky], fenceColor: FENCE.blue, board: board('SLAB', C.boardGreen, 20), backdrop: ['CITY', 'TREES'], backstop: { h: 2.6, windows: 'ROOMS', color: 0x2557a8, pad: false, seen: true }, outDepth: 10, sideSeats: { left: [C.white] } }),
  v('青森県', '八戸東運動公園野球場', 93, 120, 'CLAY', { cap: [4050, 5000], l: 6, seats: [C.white, C.gray], outDepth: 16, berm: 0x8f9a5c, board: { ...board('SLAB', C.boardGreen, 18), deg: -10 }, scenery: [woods(-60, 60, 4), houses(-150, -70)], backdrop: ['TREES'] }),
  v('青森県', '六戸メイプルスタジアム', 97.5, 122, 'CLAY', { cap: [2000, 3000], l: 6, seats: [C.green] }),
  v('青森県', '八戸市長根公園野球場', 91, 120, 'CLAY', { cap: [7500, 3500], l: 6, seats: [C.coral], outDepth: 7, backdrop: ['CITY', 'TREES'], sideSeats: { left: [C.coral, C.aqua] } }),
  // --- 岩手 ---
  v('岩手県', '岩手県営野球場', 91.5, 122, 'CLAY', { cap: [15000, 10000], l: 6, ls: 'TWIN', foul: 'WIDE', bs: 21.7, seats: [C.green], depth: 22, board: board('TOWER', C.boardBlack, 18), backdrop: ['TREES', 'MOUNTAINS'], outDepth: 24 }),
  v('岩手県', '森山総合公園野球場', 92, 122, 'MIX', { cap: [1930, 2150], l: 6, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], outDepth: 10, sideSeats: { left: [C.coral] }, ...beside(-1, [18, 9.1, 0x26513f], [C.boardGreen, 14], { gap: 4 }) }),
  // --- 宮城 ---
  v('宮城県', 'セイホクパーク石巻（石巻市民球場）', 100, 122, 'RED', { cap: [3000, 7000], l: 4, seats: [C.gray], backdrop: ['TREES', 'HILLS'] }),
  v('宮城県', '利府町中央公園野球場', 98, 122, 'RED', { cap: [1512, 2000], l: 6, seats: [C.white], wall: C.white, board: board('SLAB', C.boardBlack, 22), backdrop: ['TREES', 'HILLS'], scenery: [{ k: 'BUILDING', deg: -9, dist: 60, w: 34, h: 15, color: 0xd9dcda }, { k: 'BUILDING', deg: 12, dist: 70, w: 62, h: 18, color: 0xe6e8e6 }] }),
  v('宮城県', '名取市民球場', 93, 120, 'CLAY', { cap: [1000, 3000], l: 6, seats: [C.sky] }),
  v('宮城県', '蔵王球場', 91.5, 120, 'MIX', { cap: [1000, 2000], l: 4, seats: [C.blue], backdrop: ['TREES', 'MOUNTAINS'] }),
  v('宮城県', '鹿島台中央野球場', 98, 122, 'CLAY', { cap: [1500, 3500], l: 0, seats: [C.green] }),
  v('宮城県', '平成の森しおかぜ球場', 90, 120, 'MIX', { cap: [3000, 7000], l: 6, seats: [C.sky], scenery: [woods(-110, 110, 4)], backdrop: ['HILLS'], outDepth: 10, sideSeats: { left: [C.coral] } }),
  // --- 秋田 ---
  v('秋田県', 'ITOKEN 80th スタジアムよこて', 100, 122, 'MIX', { cap: [5000, 5000], l: 6, seats: [C.coral], wall: C.white, backdrop: ['TREES', 'MOUNTAINS'], outDepth: 13, sideSeats: { left: [C.gray] } }),
  v('秋田県', '山田久志サブマリンスタジアム', 98, 122, 'CLAY', { cap: [4500, 7500], l: 0, seats: [C.mint], scenery: [woods(-60, 60)], note: '能代球場。', outDepth: 13, sideSeats: { left: [C.sky] } }),
  v('秋田県', '大曲球場', 100, 122, 'MIX', { cap: [2916, 2500], l: 4, seats: [C.coral], wall: C.white, backdrop: ['MOUNTAINS', 'TREES'], sideSeats: { left: [C.sky] } }),
  v('秋田県', '由利本荘市水林球場', 100, 122, 'RED', { cap: [2500, 2500], l: 0, seats: [C.coral], board: board('TOWER', C.boardBlue, 17), scenery: [woods(-40, 110), water(-110, -50, 160)], backdrop: ['TREES'], sideSeats: { left: [C.gray] } }),
  v('秋田県', '協和野球場', 100, 122, 'MIX', { cap: [1900, 4000], l: 6, seats: [C.coral], scenery: [{ k: 'BUILDING', deg: 150, dist: 40, w: 46, h: 11, color: 0xeceae4, top: 'GABLE' }, woods()], sideSeats: { left: [C.sky] } }),
  // --- 山形 ---
  v('山形県', '天童市スポーツセンター野球場', 100, 122, 'CLAY', { cap: [1994, 8000], l: 0, seats: [C.coral, C.sky], backdrop: ['TREES', 'MOUNTAINS'], outDepth: 9, sideSeats: { left: [C.sky, C.concrete] } }),
  v('山形県', '皆川球場', 97.6, 122, 'CLAY', { cap: [5378, 6622], l: 4, seats: [C.gray, C.white], backdrop: ['TREES', 'MOUNTAINS'], note: '米沢市営野球場。' }),
  v('山形県', '新庄市民球場', 98, 122, 'CLAY', { cap: [3000, 5000], l: 6, seats: [C.orange, C.white], backdrop: ['TREES', 'MOUNTAINS'] }),
  v('山形県', '酒田市光ケ丘野球場', 97.6, 122, 'TURF', { cap: [4000, 6000], l: 6, seats: [0x8b97a6], scenery: [woods(-130, 130, 4)], note: '砂防林の松に囲まれる。', outDepth: 8 }),
  // --- 福島 ---
  v('福島県', '福島市信夫ケ丘球場', 100, 115.8, 'CLAY', { cap: [7000, 8000], l: 0, seats: [C.beige, C.white], backdrop: ['CITY', 'MOUNTAINS'], outDepth: 6, sideSeats: { left: [C.sky] }, reach: 80 }),
  v('福島県', 'ヨーク開成山スタジアム', 100.7, 122, 'CLAY', { cap: [10074, 8126], l: 6, right: 101, seats: [C.red], roof: roof('FLAT', 0xc98573, 6), lights: lights(6, 'POLE', 0x33261f), board: board('WIDE', C.boardBlack, 28), backdrop: ['CITY', 'TREES'], crowd: 0.4, outDepth: 10, sideSeats: { left: [C.dark] }, reach: 80 }),
  v('福島県', 'しらさわグリーンパーク野球場', 100, 122, 'CLAY', { cap: [1826, 2000], l: 4, seats: [C.green], backdrop: ['TREES', 'HILLS'], outDepth: 10 }),
  v('福島県', 'いわき市平野球場', 99, 122, 'CLAY', { cap: [8000, 12000], l: 0, seats: [C.coral], backdrop: ['CITY', 'HILLS'], outDepth: 10, sideSeats: { left: [C.sky] } }),
  v('福島県', 'あいづ球場', 100, 122, 'CLAY', { cap: [7000, 8000], l: 6, seats: [C.blue], backdrop: ['TREES', 'MOUNTAINS'] }),
  v('福島県', '白河グリーンスタジアム', 97, 122, 'CLAY', { cap: [3000, 6000], l: 6, est: true, seats: [C.green], backdrop: ['TREES', 'HILLS'], source: 'NONE' }),
  v('福島県', '表郷天狗山球場', 95, 122, 'CLAY', { cap: [1000, 3000], l: 0, seats: [C.sky], board: board('WIDE', 0x23503f, 32), scenery: [{ k: 'HILL', deg: -34, dist: 26, r: 60, h: 24, color: 0x4d6f3c, trees: true }], backdrop: ['TREES', 'HILLS', 'MOUNTAINS'], note: '両翼は推定。得点板は、横に長い緑の壁に組み込まれている。', source: 'INSIDE' }),
  v('福島県', '鶴沼球場', 95, 120, 'CLAY', { cap: [1000, 3000], l: 0, est: true, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], source: 'NONE' }),
  // --- 茨城 ---
  v('茨城県', 'ひたちなか市民球場', 100, 122, 'CLAY', { cap: [13000, 12000], l: 6, seats: [C.sky], roof: roof('ARC', C.white, 26), board: board('WIDE', C.boardBlack, 28), crowd: 0.35, sideSeats: { left: [C.white] } }),
  v('茨城県', '日立市池の川さくらスタジアム', 94, 120, 'RED', { cap: [5000, 7000], l: 6, seats: [C.blue], scenery: [{ k: 'BUILDING', deg: -26, dist: 80, w: 34, h: 16, color: 0xe2dfd6 }, { k: 'BUILDING', deg: -6, dist: 84, w: 40, h: 14, color: 0xd9d8d2 }, net(-50, 50, 20)], backdrop: ['HILLS', 'CITY'] }),
  v('茨城県', '笠間市民球場', 95, 120, 'CLAY', { cap: [3200, 5000], l: 0, seats: [C.blue, C.teal], backdrop: ['TREES', 'HILLS'], source: 'INSIDE' }),
  v('茨城県', '県立堀原運動公園野球場', 91.5, 117, 'BLACK', { cap: [5500, 7000], l: 0, fence: 2.3, seats: [0x9c8873], wall: 0x9c8873, scenery: [woods()], backdrop: ['CITY'], ...beside(1, [21, 10.1, 0x2a5a45], [C.boardGreen, 15], { gap: 3 }) }),
  // --- 栃木 ---
  v('栃木県', 'とちぎ木の花スタジアム', 98, 122, 'CLAY', { cap: [4000, 5000], l: 6, est: true, seats: [C.sky], source: 'NONE', note: '栃木市総合運動公園。' }),
  v('栃木県', '真岡ハイトラ運動公園野球場', 98, 122, 'BLACK', { cap: [2000, 1000], l: 4, ls: 'POLE', seats: [C.gray], roof: roof('ARC', C.white, 12), outDepth: 6, board: board('SLAB', C.boardGreen, 18), scenery: [net(-60, 60, 14), woods(-70, 70, 8), water(95, 125, 60, 90)], backdrop: ['TREES'], source: 'INSIDE' }),
  // --- 群馬 ---
  v('群馬県', '小倉クラッチ・スタジアム', 100, 122, 'CLAY', { cap: [9195, 5855], l: 6, seats: [C.concrete], backdrop: ['TREES', 'MOUNTAINS'], note: '桐生球場。' }),
  v('群馬県', 'グレースイン前橋市民球場', 100, 122, 'MIX', { cap: [5107, 8000], l: 6, seats: [C.gray, C.blue], roof: roof('FLAT', C.white, 16), backdrop: ['TREES', 'MOUNTAINS'] }),
  // --- 埼玉 ---
  v('埼玉県', 'レジデンシャルスタジアム大宮', 91, 122, 'CLAY', { cap: [5000, 5000], l: 6, seats: [C.mint], board: board('CLOCK_TOWER', C.boardGreen, 22), backdrop: ['TREES', 'CITY'], sideSeats: { left: [C.sky] } }),
  v('埼玉県', 'アイル・スタジアム浦和', 93, 120, 'CLAY', { cap: [4160, 5000], l: 0, seats: [C.mint, C.white], board: board('WIDE', C.boardGreen, 28), backdrop: ['TREES', 'CITY'], outDepth: 9, sideSeats: { left: [C.white] }, scenery: [{ k: 'BIG_TREES', from: -40, to: 40, dist: 10, n: 12, r: 3.6 }] }),
  v('埼玉県', 'ハレニワスタジアム熊谷', 90, 120, 'CLAY', { cap: [8500, 16000], l: 6, foul: 'NARROW', bs: 17, seats: [C.mint], scenery: [woods(-50, 50)], backdrop: ['CITY'], outDepth: 13, sideSeats: { left: [C.beige] } }),
  v('埼玉県', '朝霞市営球場', 90, 120, 'CLAY', { cap: [2000, 4000], l: 6, seats: [C.green], backdrop: ['TREES', 'CITY'] }),
  v('埼玉県', '越谷市民球場', 98, 122, 'CLAY', { cap: [3000, 7000], l: 6, fence: 2, seats: [C.mint], backdrop: ['TREES', 'CITY'], outDepth: 17, scenery: [{ k: 'BUILDING', deg: -20, dist: 60, w: 11, h: 42, d: 11, color: 0x9d9a94, plain: true }, { k: 'BUILDING', deg: -30, dist: 50, w: 44, h: 15, color: 0x8f8b86 }] }),
  v('埼玉県', '川口市営球場', 95, 118, 'CLAY', { cap: [3000, 3000], l: 6, est: true, seats: [C.sky], outDepth: 6, scenery: [woods(-60, 60, 3)], backdrop: ['CITY'] }),
  v('埼玉県', '所沢航空記念公園野球場', 92, 120, 'MIX', { cap: [2000, 2000], l: 0, seats: [C.gray], scenery: [woods()], outDepth: 6, ...beside(-1, [14, 10.1, 0x22392e], [0x2a3d34, 15], { gap: 1, low: 0.3 }) }),
  v('埼玉県', '川越初雁球場', 91, 110, 'CLAY', { cap: [4500, 6000], l: 4, seats: [C.concrete], scenery: [woods(-120, 60, 3)], backdrop: ['CITY'], note: '川越城の跡に建つ。', outDepth: 6 }),
  v('埼玉県', '幸手市ひばりケ丘球場', 92, 120, 'CLAY', { cap: [1200, 1800], l: 6, est: true, seats: [C.coral], source: 'NONE', outDepth: 8 }),
  v('埼玉県', 'ケイアイスタジアム', 95, 120, 'CLAY', { cap: [3450, 6550], l: 6, seats: [C.white], note: '本庄総合公園市民球場。', outDepth: 12, sideSeats: { left: [C.sky] } }),
  v('埼玉県', '北本総合公園野球場', 92, 120, 'CLAY', { cap: [1000, 1500], l: 6, est: true, seats: [C.sky], source: 'NONE' }),
  v('埼玉県', '飯能市民球場', 92, 120, 'BLACK', { cap: [1500, 0], l: 6, seats: [C.sky], scenery: [net(-60, 60, 18), woods(-130, 130, 2)], backdrop: ['HILLS'] }),
  v('埼玉県', 'ベルーナドーム', 100, 122, 'TURF', DOME(0x477a66, 0x528570, 36, 0xe6dfce, 'RIBS', 31552, { fence: 4.37, fenceSolid: 3.2, fenceColor: 0x1d5a45, bs: 18.5, scenery: [{ k: 'DOME', color: 0xe6dfce, style: 'RIBS', open: true }, woods(-180, 180)], note: '2020年の県大会で使用。' })),
  // --- 千葉 ---
  v('千葉県', '千葉県総合スポーツセンター野球場', 98, 122, 'CLAY', { cap: [7366, 5300], l: 6, seats: [C.white, C.blue], roof: roof('FLAT', C.gray, 16), scenery: [{ k: 'RAIL', deg: 120, dist: 45, color: 0x4d9bd0, deck: 10 }], backdrop: ['TREES', 'CITY'], note: '天台球場。そばをモノレールが走る。', outDepth: 19 }),
  v('千葉県', '青葉の森スポーツプラザ野球場', 91.4, 118.9, 'MIX', { cap: [5000, 5000], l: 0, seats: [C.gray], scenery: [net(-50, 50, 16), woods()], outDepth: 9, sideSeats: { left: [C.orange] }, ...beside(1, [20, 11.1, 0x3f6a5c], [C.boardGreen, 19], { gap: 2, low: 0.2 }) }),
  v('千葉県', '船橋市民球場', 90, 120, 'CLAY', { cap: [3500, 4000], l: 6, seats: [C.teal], backdrop: ['TREES', 'CITY'], ...beside(1, [19, 10.1, 0x26513f], [C.boardGreen, 20], { gap: 2 }) }),
  v('千葉県', '第一カッター球場', 92, 122, 'CLAY', { cap: [4800, 5200], l: 6, seats: [C.coral], reach: 44, backdrop: ['CITY'], note: '習志野市秋津野球場。', outDepth: 8 }),
  v('千葉県', '浦安市運動公園野球場', 98, 122, 'TURF', { cap: [1500, 1000], l: 6, seats: [C.white], scenery: [net(-60, 60, 30, 0x5c6b75)], backdrop: ['CITY'], outDepth: 6 }),
  v('千葉県', '柏の葉公園野球場', 98, 122, 'CLAY', { cap: [4000, 8000], l: 0, seats: [C.sky], scenery: [net(-50, 50, 14)], backdrop: ['TREES', 'CITY'], sideSeats: { left: [C.sky, C.coral] } }),
  v('千葉県', 'ナスパ・スタジアム', 100, 122, 'CLAY', { cap: [1500, 0], l: 6, seats: [C.aqua], fenceColor: FENCE.blue, board: board('TOP_HEAVY', C.boardBlue, 24), note: '成田市大栄野球場。外野は人工芝。', sideSeats: { left: [C.beige] } }),
  v('千葉県', '成田市大谷津運動公園野球場', 92, 120, 'CLAY', { cap: [5000, 7000], l: 6, seats: [C.navy, C.white], roof: roof('TRUSS', C.white, 14), scenery: [{ k: 'RAIL', deg: 15, dist: 60, color: 0xdfe4e8, deck: 9 }], outDepth: 18, sideSeats: { left: [C.white] } }),
  v('千葉県', '長生の森公園野球場', 98, 122, 'CLAY', { cap: [3100, 5900], l: 0, seats: [C.sky], scenery: [net(-50, 50, 14), woods(-130, 130, 4)], outDepth: 20 }),
  v('千葉県', '袖ケ浦市営球場', 98, 122, 'MIX', { cap: [2100, 3000], l: 6, seats: [C.coral], note: 'ネット裏に本部席・放送室・審判室。', sideSeats: { left: [C.white] } }),
  v('千葉県', '国府台スタジアム', 95, 122, 'CLAY', { cap: [3200, 0], l: 6, seats: [C.blue], scenery: [woods(-60, 60, 3)], backdrop: ['CITY'] }),
  v('千葉県', '八千代市総合運動公園野球場', 92, 120, 'CLAY', { cap: [3000, 0], l: 0, est: true, seats: [C.coral, C.gray], source: 'NONE', }),
  v('千葉県', '野田市総合公園野球場', 92, 120, 'CLAY', { cap: [1500, 2000], l: 6, est: true, seats: [C.sky], source: 'NONE' }),
  v('千葉県', '佐倉市岩名球場', 92, 120, 'MIX', { cap: [2500, 4500], l: 6, seats: [C.pink], board: board('SLAB', C.boardBlack, 20), outDepth: 8 }),
  v('千葉県', '鴨川市営球場', 97.5, 122, 'CLAY', { cap: [1480, 3000], l: 0, seats: [C.sky], backdrop: ['TREES', 'HILLS'], ...beside(1, [13, 10.1, 0x2a6148], [C.boardGreen, 16], { gap: 8 }), scenery: [{ k: 'BUILDING', deg: 19, dist: 26, w: 58, h: 9, d: 34, color: 0xe4e4de, top: 'ARCH' }] }),
  // --- 東京 ---
  v('東京都', 'ジャイアンツタウンスタジアム', 100, 122, 'RED', { cap: [2900, 0], l: 6, fence: 5.5, seats: [C.orange, C.dark], board: board('WIDE', C.boardBlack, 26), backstop: PRO_PAD, scenery: [woods(-60, 60, 8)], backdrop: ['HILLS', 'CITY'], outDepth: [8, 3], roof: roof('FLAT', 0xe4e6e4, 8) }),
  v('東京都', '駒沢オリンピック公園硬式野球場', 91, 120, 'TURF', { cap: [3040, 0], l: 6, seats: [C.white], wall: C.white, board: board('SLAB', C.boardGreen, 14), scenery: [woods(-140, 140, 3)], backdrop: ['CITY'] }),
  v('東京都', 'オーエンススタジアム江戸川', 90, 118, 'CLAY', { cap: [2004, 2000], l: 6, seats: [C.blue], outDepth: 6, scenery: [net(-60, 60, 15), houses()], backdrop: ['CITY'] }),
  v('東京都', '大田スタジアム', 97.6, 122, 'RED', { cap: [3223, 0], l: 6, lights: { ...lights(6, 'POLE', C.white), round: true }, seats: [C.blue, C.white], wall: C.white, board: board('WIDE', C.boardBlack, 24), backstop: PAD_BAND, backdrop: ['CITY', 'TREES'] }),
  v('東京都', 'S&D昭島スタジアム', 97, 121, 'CLAY', { cap: [2312, 3000], l: 6, seats: [C.blue], backdrop: ['TREES', 'CITY'], ...beside(1, [18, 9.1, 0x26513f], [C.boardGreen, 16], { gap: 2 }) }),
  v('東京都', 'コトブキヤスタジアム', 97, 120, 'BLACK', { cap: [4000, 6000], l: 4, seats: [C.gray], scenery: [net(-50, 50, 19.5)], backdrop: ['TREES', 'CITY'], note: '立川公園野球場。', outDepth: 11 }),
  v('東京都', '府中市民球場', 95, 120, 'CLAY', { cap: [2500, 2500], l: 6, seats: [C.white], board: board('SLAB', C.boardGreen, 20), backdrop: ['TREES', 'CITY'], outDepth: 6, sideSeats: { left: [C.beige] }, scenery: [{ k: 'BUILDING', deg: 24, dist: 90, w: 18, h: 40, color: 0xd6d8da }] }),
  v('東京都', '多摩市一本杉公園野球場', 91, 120, 'CLAY', { cap: [1000, 1000], l: 4, seats: [C.gray], outDepth: 6, scenery: [woods(-140, 140, 3)], backdrop: ['HILLS'] }),
  v('東京都', '上柚木公園野球場', 98, 122, 'CLAY', { cap: [1600, 1400], l: 0, seats: [C.gray], scenery: [woods(-120, 120)], backdrop: ['HILLS'], sideSeats: { left: [C.gray, C.orange] } }),
  v('東京都', '小野路公園野球場', 93.5, 120, 'CLAY', { cap: [1999, 0], l: 6, seats: [C.sky], scenery: [woods(-120, 120, 4)], backdrop: ['HILLS'] }),
  v('東京都', '明治神宮第二球場', 91, 116, 'TURF', { cap: [2500, 500], l: 0, est: true, seats: [C.green], outDepth: 6, scenery: [net(-70, 70, 26), woods(-60, 60, 12)], backdrop: ['CITY'], note: 'ゴルフ練習場を兼ねた球場。2019年秋まで使用し、いまはない。' }),
  v('東京都', '内海・島岡ボールパーク', 100, 125, 'TURF', { cap: [222, 0], l: 6, seats: [0x5a2a6e], board: board('SLAB', 0x1c2536, 18), scenery: [net(-60, 60, 18), { k: 'HILL', deg: -10, dist: 24, r: 62, h: 21, color: 0x6b6a43, trees: true }, { k: 'BUILDING', deg: 17, dist: 9, w: 26, h: 10, color: 0xeceeee }, houses(50, 170)], backdrop: ['TREES', 'CITY'], note: '明治大学の球場。', source: 'INSIDE' }),
  v('東京都', '東京ドーム', 100, 122, 'TURF', DOME(0x46689f, 0x4d72ac, 44, 0xece9e0, 'MEMBRANE', 45000, { outerSeats: 0x4d72ac, board: { ...board('WIDE', C.boardBlack, 44), back: 20, up: 5 }, outBand: { to: 34, up: 3, h: 7, led: true }, fence: 4, fenceColor: 0x1f4a36, bs: 18.3, note: '2021年の東・西東京大会の準決勝と決勝で使用。左中間・右中間のふくらみが小さい。' })),
  // --- 神奈川 ---
  v('神奈川県', 'バッティングパレス相石スタジアムひらつか', 91, 120, 'CLAY', { cap: [7000, 9000], l: 6, seats: [C.coral, C.white], wall: C.white, board: board('CLOCK_TOWER', C.boardBlack, 24), scenery: [woods()], crowd: 0.35, outDepth: 20, sideSeats: { left: [C.gray] } }),
  v('神奈川県', '相模原ギオンベースボールパーク', 95, 120, 'CLAY', { cap: [8064, 8000], l: 6, ls: 'FAN', seats: [0xc4bca0], wall: C.concrete, backdrop: ['TREES', 'CITY'], outDepth: 20, roof: roof('FLAT', 0x9fb0ae, 10) }),
  v('神奈川県', '横須賀スタジアム', 98, 122, 'RED', { cap: [4000, 1000], l: 4, seats: [C.gray, C.blue], depth: 14, reach: 60, board: board('WIDE', C.boardBlack, 26), backstop: PAD_BAND, scenery: [{ k: 'BUILDING', deg: 16, dist: 34, w: 46, h: 19, color: 0xe4e0d4 }, net(-46, 46, 12)], backdrop: ['CITY', 'HILLS'], outDepth: 6 }),
  v('神奈川県', '大和スタジアム', 95, 120, 'TURF', { cap: [5000, 6000], l: 6, seats: [C.blue, C.sky], wall: 0x9c5a44, facade: 'BRICK', scenery: [woods()], backdrop: ['CITY'], note: '愛称ドカベンスタジアム。', outDepth: 12 }),
  v('神奈川県', '等々力球場', 100, 122, 'TURF', { cap: [5779, 3500], l: 4, seats: [C.gray, C.dark], roof: roof('FLAT', C.dark, 20), board: board('CLOCK_TOWER', C.boardBlack, 26), backstop: PAD_BAND, backdrop: ['TREES', 'CITY'] }),
  v('神奈川県', 'いせはらサンシャイン・スタジアム', 95, 120, 'CLAY', { cap: [6000, 9000], l: 6, seats: [C.blue], backdrop: ['TREES', 'MOUNTAINS'] }),
  v('神奈川県', '藤沢市八部野球場', 91, 116, 'CLAY', { cap: [4300, 0], l: 0, seats: [C.black, C.yellow], fenceColor: FENCE.navy, scenery: [net(-60, 60, 18.5), houses()], backdrop: ['CITY'], backstop: { h: 2.7, windows: 'BAND', color: 0x1c2c4d, pad: false, seen: true }, source: 'INSIDE' }),
  v('神奈川県', '中栄信金スタジアム秦野', 94, 120, 'MIX', { cap: [1500, 0], l: 0, seats: [C.white], scenery: [woods(-120, 120, 4)], backdrop: ['MOUNTAINS'], sideSeats: { left: [C.mint] } }),
  v('神奈川県', '小田原球場', 95, 120, 'CLAY', { cap: [3000, 7000], l: 6, seats: [C.coral], wall: C.white, facade: 'ARCH', backdrop: ['TREES', 'MOUNTAINS'], note: '上府中公園。', sideSeats: { left: [C.white] } }),
  v('神奈川県', '俣野公園・横浜薬大スタジアム', 99, 122, 'CLAY', { cap: [3000, 2000], l: 6, seats: [C.sky], outDepth: 8, scenery: [woods(-60, 60)], backdrop: ['CITY'] }),
  // --- 新潟 ---
  v('新潟県', '新潟市鳥屋野運動公園野球場', 97, 120, 'CLAY', { cap: [9680, 4320], l: 0, fence: 2, seats: [C.mint], backdrop: ['TREES', 'CITY'], outDepth: 13, sideSeats: { left: [C.beige, C.coral] } }),
  v('新潟県', '新潟市小針野球場', 90, 120, 'CLAY', { cap: [4550, 0], l: 0, fence: 2, seats: [C.sky], scenery: [houses()], backdrop: ['CITY'], note: 'すでに取り壊された。', }),
  v('新潟県', 'みどりと森の運動公園野球場', 98, 122, 'CLAY', { cap: [3027, 0], l: 6, seats: [C.gray], scenery: [woods()], reach: 80 }),
  v('新潟県', '新発田市五十公野公園野球場', 98, 122, 'CLAY', { cap: [5000, 6000], l: 6, seats: [C.sky], scenery: [woods()], backdrop: ['MOUNTAINS'], sideSeats: { left: [C.concrete] } }),
  v('新潟県', '五泉市営野球場', 96, 120, 'CLAY', { cap: [1000, 1200], l: 0, fence: 2, seats: [C.sky], outDepth: 6, backdrop: ['MOUNTAINS'], note: 'まわりは田んぼ。' }),
  v('新潟県', '長岡市悠久山野球場', 98, 122, 'CLAY', { cap: [5218, 3000], l: 0, seats: [C.mint], outDepth: 6, outerSeats: C.orange, scenery: [woods(-130, 130, 4)], backdrop: ['HILLS'], sideSeats: { left: [C.gray, C.coral] }, reach: 80 }),
  v('新潟県', 'ベーマガSTADIUM', 100, 122, 'CLAY', { cap: [3000, 0], l: 0, fence: 2, seats: [C.white], backdrop: ['TREES', 'MOUNTAINS'], note: '南魚沼市大原運動公園野球場。外野は人工芝。', sideSeats: { left: [C.green] } }),
  v('新潟県', '柏崎市佐藤池野球場', 98, 122, 'CLAY', { cap: [6400, 8600], l: 0, seats: [C.white], backdrop: ['TREES', 'HILLS'], sideSeats: { left: [C.aqua] } }),
  v('新潟県', '高田城址公園野球場', 95, 120, 'CLAY', { cap: [4000, 3000], l: 6, fence: 3, seats: [C.sky], outDepth: 8, scenery: [water(-75, 20, 4, 46), { k: 'CASTLE', deg: -95, dist: 70 }], backdrop: ['TREES', 'MOUNTAINS'], note: '高田城の堀に面する。スタンドの下に本部室・記者室。' }),
  v('新潟県', '村上市神林球場', 95, 120, 'CLAY', { cap: [1000, 0], l: 0, est: true, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], source: 'NONE', }),
  v('新潟県', '水原野球場', 93, 120, 'CLAY', { cap: [1000, 2000], l: 0, est: true, seats: [C.gray], backdrop: ['TREES', 'MOUNTAINS'], source: 'NONE', outDepth: 6 }),
  v('新潟県', '見附運動公園野球場', 96, 120, 'MIX', { cap: [4900, 2600], l: 6, seats: [C.gray, C.coral], bs: 20, board: board('TOP_HEAVY', C.boardGreen, 22), scenery: [woods(-62, 2, 6), { k: 'HILL', deg: -32, dist: 34, r: 74, h: 26, color: 0x4a6a3a, trees: true }, { k: 'BUILDING', deg: 13, dist: 26, w: 52, h: 12, color: 0xb9bcbb }], backdrop: ['TREES', 'HILLS'], source: 'INSIDE' }),
  v('新潟県', '十日町市笹山野球場', 91, 120, 'CLAY', { cap: [1000, 2000], l: 0, seats: [C.sky], ...beside(1, [16, 10.1, 0x2a6148], [C.boardGreen, 15], { gap: 1, low: 0.2 }), scenery: [woods(-64, -8, 5), { k: 'HILL', deg: -18, dist: 60, r: 104, h: 46, color: 0x47693c, trees: true }, { k: 'HILL', deg: 28, dist: 90, r: 84, h: 26, color: 0x4d6f40, trees: true }], backdrop: ['TREES', 'MOUNTAINS'], note: '収容人数は推定。', source: 'INSIDE' }),
  v('新潟県', '糸魚川市美山球場', 95, 120, 'CLAY', { cap: [1000, 2000], l: 0, est: true, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], source: 'NONE' }),
  // --- 長野 ---
  v('長野県', '長野県営上田野球場', 95, 120, 'CLAY', { cap: [8000, 10000], l: 6, seats: [C.mint], wall: C.white, backdrop: ['CITY', 'MOUNTAINS'], backstop: { h: 2.8, windows: 'SLIT', color: 0xcdcec6, pad: false, seen: true }, note: '記録員室・放送室・本部がある。', outDepth: 24, sideSeats: { left: [C.sky] } }),
  v('長野県', 'しんきん諏訪湖スタジアム', 98, 122, 'CLAY', { cap: [4000, 3000], l: 6, lights: { ...lights(6, 'POLE', C.white), round: true }, seats: [C.sky], facade: 'GLASS', scenery: [water(-120, -20, 40)], backdrop: ['MOUNTAINS', 'TREES'], sideSeats: { left: [C.white, C.coral] } }),
  // --- 静岡 ---
  v('静岡県', '愛鷹球場', 98, 122, 'CLAY', { cap: [9500, 4100], l: 6, lights: { ...lights(6, 'POLE', C.white), round: true }, seats: [C.green], board: board('DOMED', C.boardGreen, 24), backdrop: ['TREES', 'FUJI'], note: '台地を掘り下げて造られている。', outDepth: 10, sideSeats: { left: [C.gray] } }),
  v('静岡県', 'ちゅ〜るスタジアム清水', 100, 122, 'CLAY', { cap: [4000, 6000], l: 6, seats: [C.white, C.orange], backdrop: ['TREES', 'HILLS'], outDepth: 12, sideSeats: { left: [C.green] }, roof: roof('WAVE', C.white, 4) }),
  v('静岡県', '島田球場', 91, 118, 'BLACK', { cap: [6800, 9200], l: 6, seats: [0x8fc4ac], sideSeats: { left: [0x5f86b4] }, wall: C.concrete, scenery: [water(60, 120, 60, 130)], backdrop: ['TREES', 'HILLS'], note: '大井川の河川敷に近い。' }),
  v('静岡県', '焼津球場', 91, 115, 'CLAY', { cap: [4000, 6000], l: 4, seats: [C.red], backdrop: ['CITY'], outDepth: 10, sideSeats: { left: [C.sky] } }),
  v('静岡県', '富士球場', 91, 120, 'CLAY', { cap: [3400, 10000], l: 6, est: true, seats: [C.sky], wall: C.white, facade: 'ARCH', backdrop: ['TREES', 'FUJI'], source: 'OUTSIDE' }),
  v('静岡県', '掛川いこいの広場野球場', 92, 120, 'CLAY', { cap: [5000, 7000], l: 6, seats: [C.orange], backdrop: ['TREES', 'HILLS'], sideSeats: { left: [C.teal] } }),
  v('静岡県', '裾野市運動公園野球場', 95, 120, 'CLAY', { cap: [2000, 3000], l: 6, est: true, seats: [C.sky], backdrop: ['TREES', 'FUJI'], source: 'NONE' }),
  v('静岡県', '磐田城山球場', 92, 118, 'CLAY', { cap: [6800, 5200], l: 6, seats: [0xd8663a], fenceColor: FENCE.blue, ...beside(1, [18, 10.6, 0x2a6148], [C.boardGreen, 19], { gap: 8, low: 2.4 }), scenery: [woods(-4, 70, 6)], backdrop: ['TREES', 'CITY'], source: 'INSIDE' }),
  v('静岡県', '浜岡球場', 95, 118, 'CLAY', { cap: [2000, 3000], l: 6, ls: 'LATTICE', seats: [C.gray], wall: 0x8d8b84, board: board('SLAB', C.boardGreen, 22), scenery: [net(-128, -52, 18, C.steel), net(52, 128, 18, C.steel), { k: 'HILL', deg: -40, dist: 120, r: 80, h: 22, color: 0x5c7d4d, trees: true }], backdrop: ['TREES', 'HILLS'], note: '収容人数は推定。', source: 'INSIDE' }),
  // --- 愛知 ---
  v('愛知県', 'パロマ瑞穂野球場', 99.1, 122, 'TURF', { cap: [10000, 8600], l: 6, seats: [C.blue], board: board('SLAB', C.boardBlack, 24), backdrop: ['TREES', 'CITY'], crowd: 0.35 }),
  v('愛知県', '小牧市民球場', 92, 120, 'CLAY', { cap: [5751, 6250], l: 6, ls: 'FAN', seats: [0xc4694a], sideSeats: { left: [C.gray], right: [0x8fbccb] }, wall: 0xc3c1b8, facade: 'DECKS', backdrop: ['TREES', 'CITY'], note: '外野は人工芝。', outDepth: 14 }),
  v('愛知県', '一宮市平島公園野球場', 91.4, 118, 'CLAY', { cap: [1000, 1492], l: 4, seats: [C.sky], outDepth: 6, backdrop: ['TREES', 'CITY'] }),
  v('愛知県', '阿久比球場', 98, 122, 'CLAY', { cap: [2000, 4000], l: 0, seats: [C.gray], scenery: [woods(-110, 110, 4)], note: 'バックスクリーンの隣に、得点板が別に立つ。', outDepth: 6, ...beside(1, [15, 10.1, 0x233f35], [0x2b4238, 15], { gap: 1.4, low: 1.4 }) }),
  v('愛知県', '豊橋市民球場', 93, 115, 'CLAY', { cap: [7895, 8000], l: 6, fence: 3, seats: [C.blue], wall: 0xb9c46a, backdrop: ['TREES', 'CITY'], note: 'スタンド1階に放送席。', sideSeats: { left: [C.blue, C.coral] } }),
  v('愛知県', '豊田市運動公園野球場', 94, 118, 'BLACK', { cap: [5400, 2500], l: 6, seats: [C.coral], board: board('SLAB', C.boardBlack, 20), scenery: [woods()], backdrop: ['HILLS'], sideSeats: { left: [C.sky] } }),
  v('愛知県', '刈谷球場', 95, 122, 'CLAY', { cap: [5000, 5000], l: 6, seats: [C.beige], backdrop: ['TREES', 'CITY'], outDepth: 10, sideSeats: { left: [C.navy] } }),
  v('愛知県', '春日井市民球場', 97, 121, 'CLAY', { cap: [2000, 4000], l: 0, seats: [C.sky], board: board('SLAB', C.boardGreen, 15), scenery: [{ k: 'BIG_TREES', from: -38, to: 38, dist: 13, n: 9, r: 3.8 }], backdrop: ['TREES', 'CITY'], note: '外野の芝生席に木が並ぶ。', outDepth: 14 }),
  v('愛知県', 'バンテリンドーム ナゴヤ', 100, 122, 'TURF', DOME(C.blue, 0xd8cfab, 52, 0x565b64, 'LATTICE', 36370, { outerSeats: C.blue, outDepth: 19, board: { ...board('WIDE', C.boardBlack, 52), back: 32, up: 11 }, outBand: { to: 44, up: 2.4, h: 4 }, outTiers: [
    // 内外野とも3層。中段は2人がけの細い席、上段はクリーム色
    { from: 0, to: 45, d: 19, up: 2, depth: 3, slope: 0.5, color: 0x2a2e33 },
    { from: 0, to: 45, d: 22, up: 2.4, depth: 11, slope: 0.62, color: 0xd8cfab },
  ], fence: 3.6, fenceSolid: 2.6, fenceColor: 0x23408f, bs: 18.3, curve: [[-33, 105], [-22.5, 110], [-13, 117], [13, 117], [22.5, 110], [33, 105]], note: '2026年の愛知大会で使用。同年にホームランウイングを新設し、左右中間は110m。' })),
  // --- 岐阜 ---
  v('岐阜県', '大野町レインボースタジアム', 92, 120, 'CLAY', { cap: [2257, 3468], l: 4, depth: 11, seats: [C.coral, C.green], sideSeats: { left: [C.mint] }, wall: 0xcba896, roof: roof('ARC', 0x8fd0dc, 13), ...beside(1, [18, 10.6, 0x1f4d3a], [0x24473a, 19], { gap: 4, low: 2.6 }), scenery: [{ k: 'HILL', deg: 172, dist: 90, r: 110, h: 46, color: 0x44683a, trees: true }, { k: 'PYLON', deg: 160, dist: 60, h: 44 }], backdrop: ['TREES'], note: 'ネット裏の後ろに山が迫る。', source: 'INSIDE' }),
  v('岐阜県', 'プリニーの野球場', 92, 122, 'CLAY', { cap: [2100, 3000], l: 0, seats: [C.coral], board: board('SLAB', C.boardGreen, 18), backdrop: ['TREES', 'HILLS'], note: '各務原市民球場。本部席あり。', sideSeats: { left: [C.gray] } }),
  v('岐阜県', '関市民球場', 98, 122, 'CLAY', { cap: [1196, 1000], l: 0, seats: [C.white, C.beige], outDepth: 6, backdrop: ['TREES', 'HILLS'], note: '外野は人工芝。' }),
  v('岐阜県', 'カヤバスタジアム', 99.2, 122, 'TURF', { cap: [3200, 3000], l: 6, lights: lights(6, 'POLE', C.blue), seats: [C.coral], outDepth: 14, backdrop: ['TREES', 'HILLS'], sideSeats: { left: [C.gray] } }),
  v('岐阜県', '土岐市総合公園野球場', 93, 120, 'CLAY', { cap: [3000, 4000], l: 6, seats: [C.pink], backdrop: ['TREES', 'HILLS'] }),
  v('岐阜県', '夜明け前スタジアム', 100, 122, 'CLAY', { cap: [3000, 4500], l: 6, seats: [C.white, C.sky], backdrop: ['TREES', 'MOUNTAINS'], note: '中津川公園野球場。', outDepth: 8, sideSeats: { left: [C.white] } }),
  // --- 三重 ---
  v('三重県', '松阪球場', 92.8, 120, 'CLAY', { cap: [3600, 11000], l: 0, seats: [C.teal], scenery: [woods()], outDepth: 20 }),
  v('三重県', 'ダイムスタジアム伊勢', 97.5, 122, 'RED', { cap: [5122, 5000], l: 4, fence: 3, seats: [C.coral, C.sky], roof: roof('ARC', 0x4d5862, 8), scenery: [woods()], note: '倉田山公園野球場。', outfield: 'BENCH', outDepth: 10, sideSeats: { left: [C.sky] }, reach: 200, outerSeats: C.beige }),
  v('三重県', 'くまのスタジアム', 98, 122, 'TURF', { cap: [1500, 4000], l: 6, est: true, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], ...beside(1, [22, 10.6, 0x263b34], [C.boardGreen, 18], { gap: 5 }) }),
  // --- 富山 ---
  v('富山県', 'ボールパーク高岡', 100, 122, 'BLACK', { cap: [4000, 4000], l: 6, seats: [C.white], roof: roof('WAVE', C.white, 20), scenery: [{ k: 'RAIL', deg: 100, dist: 40, color: 0xc8503c, deck: 1.2 }], backdrop: ['MOUNTAINS'], note: '一塁側のすぐ外を線路が通る。', sideSeats: { left: [C.green] } }),
  v('富山県', '富山県営富山野球場', 98, 122, 'CLAY', { cap: [8000, 12000], l: 0, seats: [C.sky], backdrop: ['TREES', 'CITY', 'MOUNTAINS'], outDepth: 19, sideSeats: { left: [C.teal] }, reach: 72 }),
  v('富山県', '黒部市宮野運動公園野球場', 96.5, 121, 'CLAY', { cap: [2000, 4000], l: 6, seats: [C.blue], board: board('CLOCK_TOWER', C.boardBlack, 22), backdrop: ['TREES', 'MOUNTAINS'], note: 'ポールと得点板は甲子園で使われていたもの。寸法は完成時の値。', outDepth: 7 }),
  v('富山県', '魚津市桃山野球場', 92, 122, 'CLAY', { cap: [3246, 5000], l: 6, seats: [C.sky], roof: roof('ARC', 0x9c7a55, 14), scenery: [woods(-110, 110, 4)], backdrop: ['MOUNTAINS'] }),
  v('富山県', '砺波市野球場', 95, 120, 'CLAY', { cap: [2000, 3000], l: 6, est: true, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], source: 'NONE' }),
  // --- 石川・福井 ---
  v('石川県', '金沢市民野球場', 99, 122, 'CLAY', { cap: [7000, 3000], l: 6, seats: [C.coral], outDepth: 10, backdrop: ['CITY', 'TREES'], sideSeats: { left: [C.coral, C.blue] } }),
  v('福井県', '福井フェニックススタジアム', 100, 122, 'CLAY', { cap: [5000, 5000], l: 6, seats: [C.white, C.sky], board: board('SLAB', C.boardGreen, 22), scenery: [{ k: 'HILL', deg: -6, dist: 90, r: 84, h: 48, color: 0x4b7040, trees: true }, woods()], backdrop: ['HILLS'], outDepth: 16, sideSeats: { left: [C.coral] } }),
  // --- 近畿 ---
  v('京都府', 'あやべ球場', 101, 123, 'CLAY', { cap: [2500, 3300], l: 6, seats: [C.white], scenery: [{ k: 'HILL', deg: 8, dist: 36, r: 92, h: 38, color: 0x4a6339, trees: true }, woods(-120, 120)], backdrop: ['HILLS'], sideSeats: { left: [C.sky] }, ...beside(1, [12, 7.5, 0x3f8f6c], [C.boardGreen, 21], { gap: 3 }) }),
  v('大阪府', '万博記念公園野球場', 90, 120, 'MIX', { cap: [3400, 4300], l: 0, seats: [C.concrete], scenery: [{ k: 'BUILDING', deg: 12, dist: 90, w: 120, h: 20, d: 60, color: 0x7d858c, top: 'ARCH', plain: true }, woods(-130, 130)], backdrop: ['CITY'] }),
  v('大阪府', 'くら寿司スタジアム堺', 100, 122, 'CLAY', { cap: [3000, 2000], l: 6, seats: [C.white, C.gray], roof: roof('FLAT', C.white, 18), outDepth: 15, backstop: PAD_BAND, backdrop: ['TREES', 'CITY'], ...beside(-1, [20, 10.1, 0x1f3d2c], [C.boardBlack, 20], { gap: 7 }) }),
  v('大阪府', '住之江公園野球場', 90, 110, 'MIX', { cap: [2500, 0], l: 6, seats: [C.sky], scenery: [net(-60, 60, 14), woods(-80, 80, 5)], backdrop: ['CITY'] }),
  v('大阪府', '豊中ローズ球場', 95, 115, 'CLAY', { cap: [1188, 0], l: 6, seats: [C.coral, C.white], roof: roof('ARC', C.steel, 14), scenery: [net(-55, 55, 14), houses()], backdrop: ['CITY'], backstop: PAD_BAND }),
  v('大阪府', '久宝寺緑地野球場', 91.4, 120, 'MIX', { cap: [2500, 0], l: 0, seats: [C.concrete], scenery: [woods(-120, 120, 4)], backdrop: ['CITY'] }),
  v('大阪府', '花園セントラルスタジアム', 97, 120, 'CLAY', { cap: [1600, 0], l: 6, seats: [C.green], board: board('SLAB', C.boardGreen, 20), scenery: [net(-50, 50, 12)], backdrop: ['TREES', 'MOUNTAINS'], note: '2023年まで使用。生駒山が見える。' }),
  v('大阪府', '京セラドーム大阪', 100, 122, 'TURF', DOME(0x436aa8, 0x4c76b4, 50, 0x7b8289, 'RINGS', 36220, { outDepth: 13, board: { ...board('WIDE', C.boardBlack, 50), back: 27, up: 10 }, outTiers: [
    // 上段の最前列が、下段の上にせり出す
    { from: 0, to: 45, d: 13, up: 3.6, depth: 14, slope: 0.6, color: 0x3a5f9c, fascia: 0x3f83bd },
  ], fence: 4.2, fenceColor: 0x274a8c, bs: 18.3, note: '大阪大会の開幕戦などで使用。' })),
  v('兵庫県', 'ウインク球場', 100, 120, 'CLAY', { cap: [8000, 6000], l: 6, seats: [C.green], roof: roof('WAVE', C.white, 26), board: board('WIDE', C.boardBlack, 26), backdrop: ['CITY', 'HILLS'], crowd: 0.35, note: '姫路球場。', sideSeats: { left: [C.green, C.teal] } }),
  v('兵庫県', '高砂市野球場', 91.2, 120, 'CLAY', { cap: [5000, 15000], l: 0, seats: [C.brown], backdrop: ['TREES', 'CITY'], outDepth: 20, sideSeats: { left: [C.white] }, roof: roof('FLAT', 0xcfd3d2, 4) }),
  v('兵庫県', 'ベイコム野球場', 91, 119, 'BLACK', { cap: [5000, 5000], l: 4, seats: [C.aqua], backdrop: ['TREES', 'CITY'], note: '尼崎市記念公園。', outDepth: 7, scenery: [woods(-60, 60, 3)], roof: roof('FLAT', 0xa9c0bd, 4) }),
  v('兵庫県', '淡路佐野運動公園第1野球場', 100, 122, 'BLACK', { cap: [2500, 3500], l: 6, seats: [C.sky], ...beside(1, [19, 10.1, 0x1f5f45], [0x55636e, 18], { gap: 2, low: 1.8 }), scenery: [{ k: 'PALMS', from: -55, to: 55, dist: 8, n: 12 }, { k: 'BUILDING', deg: 26, dist: 14, w: 60, h: 11, color: 0xb4b9bb, plain: true }, water(-30, 60, 90)], backdrop: ['TREES', 'MOUNTAINS'], note: '大阪湾のすぐそば。', source: 'INSIDE' }),
  v('兵庫県', 'アメニスキッピースタジアム', 95, 120, 'TURF', { cap: [1250, 0], l: 6, seats: [C.sky], wall: 0x8a5442, facade: 'BRICK', scenery: [woods(-70, 70, 6)], backdrop: ['HILLS'], note: '三田市城山公園野球場。' }),
  v('兵庫県', 'こうのとりスタジアム', 90, 120, 'TURF', { cap: [1500, 1500], l: 0, seats: [C.sky], scenery: [woods(-120, 120)], backdrop: ['HILLS'] }),
  v('兵庫県', 'G7スタジアム神戸', 98, 122, 'CLAY', { cap: [3000, 0], l: 6, est: true, seats: [C.green], board: board('SLAB', C.boardBlack, 20), scenery: [woods()], backdrop: ['HILLS'] }),
  // --- 中国 ---
  v('岡山県', '倉敷市営球場', 93, 121, 'CLAY', { cap: [8350, 2200], l: 6, fence: 3.1, seats: [C.sky], backdrop: ['TREES', 'CITY'], outDepth: 8, sideSeats: { left: [C.yellow, C.gray] }, roof: roof('FLAT', 0xd5d8d6, 2) }),
  v('広島県', 'Balcom BMWスタジアム', 92, 113, 'MIX', { cap: [6250, 7000], l: 6, seats: [C.mint], backdrop: ['CITY', 'HILLS'], note: '広島県総合グランド野球場。', outDepth: 12, sideSeats: { left: [C.beige] } }),
  v('広島県', '鶴岡一人記念球場', 97.5, 122, 'CLAY', { cap: [9900, 5100], l: 6, seats: [C.coral], scenery: [{ k: 'RAIL', deg: -80, dist: 55, color: 0xd9c8a0, deck: 9 }], backdrop: ['CITY', 'HILLS'], note: '呉市二河野球場。', outDepth: 10, sideSeats: { left: [C.coral, C.gray] } }),
  v('広島県', 'やまみ三原市民球場', 93, 120, 'CLAY', { cap: [3330, 2560], l: 6, seats: [0xc9573c], fenceColor: FENCE.blue, outDepth: 9, board: board('SLAB', 0x1d2a3a, 18), scenery: [{ k: 'HILL', deg: 14, dist: 40, r: 88, h: 27, color: 0x47653a, trees: true }], backdrop: ['TREES', 'HILLS'], source: 'INSIDE' }),
  v('広島県', '三次きんさいスタジアム', 100, 122, 'RED', { cap: [7000, 9000], l: 4, seats: [C.white], outDepth: [15, 24], backdrop: ['TREES', 'MOUNTAINS'], note: '右翼側の芝生席のほうが広い。', sideSeats: { left: [C.sky] }, roof: roof('FLAT', C.white, 6) }),
  v('広島県', 'エブリイ福山市民球場', 90, 120, 'CLAY', { cap: [9453, 6000], l: 6, seats: [C.red, C.orange, C.green], tier: { d: 9, step: 1.8 }, scenery: [water(-130, -60, 40, 110)], backdrop: ['CITY', 'HILLS'], note: '一・三塁側は2段のスタンド。芦田川のそば。' }),
  v('広島県', '東広島アクアスタジアム', 100, 122, 'CLAY', { cap: [2150, 1650], l: 6, seats: [C.blue], roof: roof('WAVE', C.white, 18), outDepth: 8, fenceColor: FENCE.blue, backdrop: ['TREES', 'HILLS'] }),
  v('山口県', 'ビジコム柳井スタジアム', 98, 122, 'CLAY', { cap: [5000, 3000], l: 0, seats: [C.gray], backdrop: ['TREES', 'HILLS'], outDepth: 10, sideSeats: { left: [C.aqua] } }),
  v('山口県', '津田恒実メモリアルスタジアム', 100, 122, 'MIX', { cap: [7000, 8000], l: 6, seats: [C.coral], outerSeats: 0xc85a3a, backdrop: ['TREES', 'CITY', 'HILLS'], note: '周南市野球場。', outDepth: 20, sideSeats: { left: [C.mint, C.coral], right: [C.sky, C.coral] }, reach: 80, ...beside(-1, [22, 10.6, 0x2b5a44], [C.boardBlack, 24], { gap: 3 }) }),
  v('山口県', 'オーヴィジョンスタジアム下関', 100, 122, 'CLAY', { cap: [14000, 11000], l: 6, seats: [C.green], outerSeats: C.green, board: board('WIDE', 0x18223a, 28), backdrop: ['TREES', 'HILLS'], sideSeats: { left: [C.coral, C.sky, C.yellow] } }),
  v('山口県', '絆スタジアム', 100, 122, 'BLACK', { cap: [3000, 5000], l: 6, seats: [C.navy, C.deepGreen], sideSeats: { left: [C.deepGreen] }, wall: C.white, roof: roof('TRUSS', C.white, 20), outDepth: 9, board: board('WIDE', C.boardBlack, 24), backstop: PAD_BAND, scenery: [woods(-60, 60, 4), { k: 'BUILDING', deg: 168, dist: 90, w: 70, h: 24, color: 0xe3e4e2 }, { k: 'BUILDING', deg: 196, dist: 110, w: 40, h: 40, color: 0xd9d6cf }], backdrop: ['MOUNTAINS', 'HILLS'], note: '岩国市愛宕スポーツコンプレックス。', source: 'INSIDE' }),
  // --- 四国 ---
  v('愛媛県', '今治市営球場', 100, 122, 'CLAY', { cap: [4393, 3200], l: 6, seats: [C.gray], roof: roof('ARC', 0x6a757b, 8), backdrop: ['TREES', 'HILLS'], sideSeats: { left: [C.teal] } }),
  v('愛媛県', '西条市ひうち球場', 98, 122, 'MIX', { cap: [6340, 4500], l: 6, seats: [C.teal], backdrop: ['TREES', 'MOUNTAINS'], outDepth: 8, sideSeats: { left: [C.coral] }, roof: roof('FLAT', 0x9fb6ba, 4) }),
  v('愛媛県', '宇和島市営丸山球場', 100, 122, 'CLAY', { cap: [2300, 1700], l: 6, fence: 3, seats: [C.sky], outDepth: 6, scenery: [{ k: 'HILL', deg: 4, dist: 14, r: 74, h: 34, color: 0x6f9150, trees: true }, woods(-60, 60, 2)], backdrop: ['HILLS'], note: '外野のすぐ後ろが丘。', roof: roof('FLAT', 0xd5d8d6, 2) }),
  // --- 九州・沖縄 ---
  v('福岡県', '桃園球場', 100, 125, 'MIX', { cap: [4500, 6000], l: 0, seats: [0xd9c98c], backdrop: ['CITY', 'HILLS'], outDepth: 6, sideSeats: { left: [C.concrete] }, scenery: [woods(-60, 60, 3)] }),
  v('福岡県', '的場池球場', 91, 115, 'CLAY', { cap: [2500, 3500], l: 4, seats: [C.sky], scenery: [water(-60, 10, 30, 80)], backdrop: ['TREES', 'CITY'] }),
  v('福岡県', '中間市営野球場', 92, 120, 'BLACK', { cap: [5000, 8000], l: 4, seats: [C.sky], backdrop: ['TREES', 'CITY'], outDepth: 8 }),
  v('福岡県', '筑豊緑地野球場', 91, 116, 'TURF', { cap: [1470, 1500], l: 4, seats: [C.aqua, C.white], roof: roof('FLAT', C.white, 14), outDepth: 6, scenery: [woods()], backdrop: ['HILLS'], sideSeats: { left: [C.aqua] } }),
  v('福岡県', '光陵グリーンスタジアム', 97.5, 121.9, 'CLAY', { cap: [2000, 3000], l: 0, seats: [C.gray], scenery: [woods()], backdrop: ['HILLS'], outDepth: 8, ...beside(-1, [20, 10.1, 0x2b5a44], [C.boardGreen, 18], { gap: 6 }) }),
  v('福岡県', '桧原運動公園野球場', 95, 120, 'CLAY', { cap: [1200, 1800], l: 6, est: true, seats: [C.sky], scenery: [woods()], backdrop: ['CITY'], source: 'NONE' }),
  v('福岡県', '小郡市野球場', 98, 122, 'BLACK', { cap: [5000, 8000], l: 6, seats: [C.blue], backdrop: ['TREES', 'HILLS'] }),
  v('福岡県', '久留米市野球場', 98, 122, 'BLACK', { cap: [10000, 5000], l: 4, seats: [C.red, C.yellow], outDepth: 6, scenery: [houses(-60, 60)], backdrop: ['CITY', 'MOUNTAINS'], note: '外野席は狭くて平ら。後ろに高良山。', sideSeats: { left: [C.yellow, C.aqua] } }),
  v('福岡県', '大牟田延命球場', 95, 120, 'MIX', { cap: [3102, 3000], l: 0, seats: [C.coral], outDepth: 6, scenery: [woods(-120, 120, 4)], backdrop: ['CITY'], sideSeats: { left: [C.sky] } }),
  v('佐賀県', '佐賀市立野球場', 93, 120, 'CLAY', { cap: [1200, 1200], l: 0, seats: [C.coral], outDepth: 7, backdrop: ['TREES', 'CITY'], note: '2023年まで使用。', sideSeats: { left: [C.coral, C.gray] } }),
  // 両翼・中堅・収容人数・照明4基は市の資料。フェンスの高さは公表がなく、写真からの見立て
  v('佐賀県', '唐津市野球場', 96, 121, 'CLAY', { cap: [2376, 1325], l: 4, fence: 2.2, fenceColor: 0x2a52b4, bs: 19.5, seats: [0x3f8fc6], outDepth: 7, backdrop: ['HILLS'], note: '唐津市民球場。愛称はSHOWAハンバーガースタジアム唐津。2020年開場。フェンスの高さは推定。' }),
  v('長崎県', '諫早市第1野球場', 100, 122, 'CLAY', { cap: [3200, 4000], l: 0, seats: [C.white], roof: roof('ARC', 0xcfe3df, 6), outDepth: 12, backdrop: ['TREES', 'HILLS'], note: '外野は人工芝。', sideSeats: { left: [C.aqua, C.white] } }),
  v('熊本県', '山鹿市民球場', 98, 122, 'BLACK', { cap: [6000, 6000], l: 0, seats: [0x9fd0e6, C.steel], sideSeats: { left: [C.steel] }, outDepth: 9, board: board('SLAB', C.boardBlack, 19), scenery: [woods(-60, 60, 5), { k: 'BUILDING', deg: 19, dist: 20, w: 44, h: 17, color: 0x9a6c58 }, { k: 'HILL', deg: 168, dist: 120, r: 96, h: 40, color: 0x4c6c3e, trees: true }], backdrop: ['TREES', 'HILLS'], source: 'INSIDE' }),
  v('宮崎県', '清武SOKKENスタジアム', 100, 122, 'CLAY', { cap: [2840, 2660], l: 0, seats: [C.gray], scenery: [net(-60, 60, 16)], backstop: PAD_BAND, backdrop: ['TREES', 'HILLS'], outDepth: 12 }),
  v('沖縄県', 'Agreスタジアム北谷', 98, 122, 'CLAY', { cap: [4000, 7000], l: 0, seats: [C.coral], scenery: [water(-150, -40, 70), { k: 'PALMS', from: -60, to: 60, dist: 24, n: 22 }], backdrop: ['CITY'], note: '東シナ海のそば。', outDepth: 12, sideSeats: { left: [C.coral, C.sky] } }),
  v('沖縄県', '西崎球場', 97.6, 122, 'CLAY', { cap: [5000, 7000], l: 6, seats: [C.white], scenery: [water(-140, -40, 110), { k: 'PALMS', from: -60, to: 60, dist: 24, n: 16 }], backdrop: ['TREES', 'CITY'], outDepth: 16, sideSeats: { left: [C.teal] } }),
  v('沖縄県', 'ANA BALL PARK浦添', 98, 122, 'BLACK', { cap: [8404, 6095], l: 6, seats: [C.coral, C.sky], scenery: [woods()], backdrop: ['CITY'], outDepth: 16, sideSeats: { left: [C.sky] } }),
  v('沖縄県', 'アトムホームスタジアム宜野湾', 100, 122, 'CLAY', { cap: [5800, 6000], l: 6, seats: [C.orange, C.white], scenery: [water(95, 180, 60), { k: 'PALMS', from: -60, to: 60, dist: 22, n: 20 }], backdrop: ['CITY'], note: '一塁側の後ろが海。', sideSeats: { left: [C.white] }, ...beside(1, [20, 11.1, 0x33507f], [C.boardNavy, 18], { gap: 0.6, low: 1.6 }) }),
];
