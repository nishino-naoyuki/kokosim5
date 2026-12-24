import type { StadiumSpec } from './stadium';
import {
  board, C, infieldSize, lights, look, LOW_WALL, outfieldDepth, PAD_BAND, PRO_PAD, roof, ROOMS,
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
    spec: {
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
    },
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
  v('北海道', 'ウインドヒルひがし北海道スタジアム', 97.6, 122, 'TURF', { cap: [7988, 10000], l: 0, seats: [C.white, C.orange, C.yellow], outerSeats: C.blue, board: board('WIDE', C.boardBlack, 28), note: '釧路市民球場。' }),
  v('北海道', '士別ふどう野球場', 92, 116, 'MIX', { cap: [800, 4000], l: 0, seats: [C.gray], board: board('SLAB', C.boardGreen, 14), scenery: [woods(-110, 110, 4)], backdrop: ['HILLS'] }),
  v('北海道', '滝川市営球場', 98, 122, 'CLAY', { cap: [1500, 5500], l: 0, seats: [C.sky], board: board('SLAB', C.boardGreen, 16) }),
  v('北海道', '深川市民球場', 98, 122, 'CLAY', { cap: [2200, 5000], l: 6, fence: 2.7, seats: [C.sky], backdrop: ['TREES', 'HILLS'], note: 'ネット裏に本部・記録室・審判室・放送室。' }),
  v('北海道', '芦別市民球場', 99.1, 122, 'MIX', { cap: [2000, 5000], l: 0, seats: [C.blue], backdrop: ['TREES', 'HILLS'] }),
  v('北海道', '札幌市麻生球場', 92, 111, 'CLAY', { cap: [8000, 4000], l: 0, seats: [C.green], reach: 82, depth: 14, outDepth: 7, scenery: [houses(), net(-45, 45, 10)], backdrop: ['CITY'] }),
  v('北海道', '札幌市モエレ沼公園野球場', 101.5, 122, 'CLAY', { cap: [2025, 2000], l: 6, seats: [C.white], outDepth: 12, backdrop: ['TREES'], note: '公園の広い芝生に囲まれる。' }),
  v('北海道', 'とましんスタジアム', 98, 122, 'CLAY', { cap: [3566, 0], l: 6, seats: [C.green], scenery: [woods()], note: '苫小牧市営緑ケ丘球場。管理棟に記録室・放送室。' }),
  v('北海道', 'オーシャンスタジアム', 99.1, 122, 'CLAY', { cap: [12000, 8000], l: 6, seats: [C.pink, C.blue], outfield: 'BENCH', outerSeats: C.gray, roof: roof('TRUSS', C.white, 14), board: board('WIDE', C.boardBlack, 26), backdrop: ['CITY', 'HILLS'], note: '函館・千代台公園野球場。' }),
  v('北海道', 'エムデジ桜ケ丘球場', 91.79, 109.3, 'CLAY', { cap: [2500, 0], l: 0, right: 90.76, seats: [C.green], scenery: [woods(-140, 140, 3)], backdrop: ['HILLS'], note: '小樽。まわりを林に囲まれる。' }),
  // --- 青森 ---
  v('青森県', '青森市営野球場', 98, 121, 'CLAY', { cap: [5010, 5000], l: 6, seats: [C.sky], fenceColor: FENCE.blue, board: board('SLAB', C.boardGreen, 20), backdrop: ['CITY', 'TREES'], backstop: { h: 2.6, windows: 'ROOMS', color: 0x2557a8, pad: false, seen: true } }),
  v('青森県', '八戸東運動公園野球場', 93, 120, 'CLAY', { cap: [4050, 5000], l: 6, seats: [C.green] }),
  v('青森県', '六戸メイプルスタジアム', 97.5, 122, 'CLAY', { cap: [2000, 3000], l: 6, seats: [C.green] }),
  v('青森県', '八戸市長根公園野球場', 91, 120, 'CLAY', { cap: [8000, 3000], l: 6, seats: [C.pink, C.teal], outDepth: 7, backdrop: ['CITY', 'TREES'] }),
  // --- 岩手 ---
  v('岩手県', '岩手県営野球場', 91.5, 122, 'CLAY', { cap: [15000, 10000], l: 6, ls: 'TWIN', foul: 'WIDE', bs: 21.7, seats: [C.green], depth: 22, board: board('TOWER', C.boardBlack, 18), backdrop: ['TREES', 'MOUNTAINS'] }),
  v('岩手県', '森山総合公園野球場', 92, 122, 'MIX', { cap: [5000, 7000], l: 6, seats: [C.blue], backdrop: ['TREES', 'MOUNTAINS'] }),
  // --- 宮城 ---
  v('宮城県', 'セイホクパーク石巻（石巻市民球場）', 100, 122, 'RED', { cap: [3000, 7000], l: 4, seats: [C.gray], backdrop: ['TREES', 'HILLS'] }),
  v('宮城県', '利府町中央公園野球場', 98, 122, 'RED', { cap: [1512, 2000], l: 6, seats: [C.white], wall: C.white, board: board('SLAB', C.boardBlack, 22), backdrop: ['TREES', 'HILLS'] }),
  v('宮城県', '名取市民球場', 93, 120, 'CLAY', { cap: [1000, 3000], l: 6, seats: [C.sky] }),
  v('宮城県', '蔵王球場', 91.5, 120, 'MIX', { cap: [1000, 2000], l: 4, seats: [C.blue], backdrop: ['TREES', 'MOUNTAINS'] }),
  v('宮城県', '鹿島台中央野球場', 98, 122, 'CLAY', { cap: [1500, 3500], l: 0, seats: [C.green] }),
  v('宮城県', '平成の森しおかぜ球場', 90, 120, 'MIX', { cap: [3000, 7000], l: 6, seats: [C.blue], scenery: [woods(-110, 110, 4)], backdrop: ['HILLS'] }),
  // --- 秋田 ---
  v('秋田県', 'ITOKEN 80th スタジアムよこて', 100, 122, 'MIX', { cap: [5000, 5000], l: 6, seats: [C.gray], wall: C.white, backdrop: ['TREES', 'MOUNTAINS'] }),
  v('秋田県', '山田久志サブマリンスタジアム', 98, 122, 'CLAY', { cap: [4000, 8000], l: 0, seats: [C.concrete, C.blue], scenery: [woods(-60, 60)], note: '能代球場。' }),
  v('秋田県', '大曲球場', 100, 122, 'MIX', { cap: [2916, 2500], l: 4, seats: [C.blue, C.gray], wall: C.white, backdrop: ['MOUNTAINS', 'TREES'] }),
  v('秋田県', '由利本荘市水林球場', 100, 122, 'RED', { cap: [2500, 2500], l: 0, seats: [C.blue], board: board('TOWER', C.boardBlue, 17), scenery: [woods(-40, 110), water(-110, -50, 160)], backdrop: ['TREES'] }),
  v('秋田県', '協和野球場', 100, 122, 'MIX', { cap: [1900, 4000], l: 6, seats: [C.sky], scenery: [woods()] }),
  // --- 山形 ---
  v('山形県', '天童市スポーツセンター野球場', 100, 122, 'CLAY', { cap: [1994, 0], l: 0, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'] }),
  v('山形県', '皆川球場', 97.6, 122, 'CLAY', { cap: [5000, 7000], l: 4, seats: [C.blue], backdrop: ['TREES', 'MOUNTAINS'], note: '米沢市営野球場。' }),
  v('山形県', '新庄市民球場', 98, 122, 'CLAY', { cap: [3000, 5000], l: 6, seats: [C.orange, C.white], backdrop: ['TREES', 'MOUNTAINS'] }),
  v('山形県', '酒田市光ケ丘野球場', 97.6, 122, 'TURF', { cap: [4000, 6000], l: 6, seats: [C.green], scenery: [woods(-130, 130, 4)], note: '砂防林の松に囲まれる。' }),
  // --- 福島 ---
  v('福島県', '福島市信夫ケ丘球場', 100, 115.8, 'CLAY', { cap: [7000, 8000], l: 0, seats: [C.concrete, C.blue], backdrop: ['CITY', 'MOUNTAINS'] }),
  v('福島県', 'ヨーク開成山スタジアム', 100.7, 122, 'CLAY', { cap: [10200, 8000], l: 6, right: 101, seats: [C.red, C.green, C.dark], roof: roof('TRUSS', C.white, 34), lights: lights(6, 'POLE', 0x33261f), board: board('WIDE', C.boardBlack, 28), backdrop: ['CITY', 'TREES'], crowd: 0.4 }),
  v('福島県', 'しらさわグリーンパーク野球場', 100, 122, 'CLAY', { cap: [1826, 2000], l: 4, seats: [C.green], backdrop: ['TREES', 'HILLS'] }),
  v('福島県', 'いわき市平野球場', 99, 122, 'CLAY', { cap: [8000, 12000], l: 0, seats: [C.orange, C.white], backdrop: ['CITY', 'HILLS'] }),
  v('福島県', 'あいづ球場', 100, 122, 'CLAY', { cap: [7000, 8000], l: 6, seats: [C.blue], backdrop: ['TREES', 'MOUNTAINS'] }),
  v('福島県', '白河グリーンスタジアム', 97, 122, 'CLAY', { cap: [3000, 6000], l: 6, est: true, seats: [C.green], backdrop: ['TREES', 'HILLS'], source: 'NONE' }),
  v('福島県', '表郷天狗山球場', 95, 120, 'CLAY', { cap: [1000, 3000], l: 0, est: true, seats: [C.sky], backdrop: ['TREES', 'HILLS'], source: 'NONE' }),
  v('福島県', '鶴沼球場', 95, 120, 'CLAY', { cap: [1000, 3000], l: 0, est: true, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], source: 'NONE' }),
  // --- 茨城 ---
  v('茨城県', 'ひたちなか市民球場', 100, 122, 'CLAY', { cap: [13000, 12000], l: 6, seats: [C.blue, C.white], roof: roof('ARC', C.white, 26), board: board('WIDE', C.boardBlack, 28), crowd: 0.35 }),
  v('茨城県', '日立市池の川さくらスタジアム', 94, 120, 'RED', { cap: [6000, 6000], l: 6, seats: [C.blue], scenery: [net(-50, 50, 20)], backdrop: ['HILLS', 'CITY'] }),
  v('茨城県', '笠間市民球場', 95, 120, 'CLAY', { cap: [3200, 5000], l: 0, seats: [C.blue, C.teal], backdrop: ['TREES', 'HILLS'], source: 'INSIDE' }),
  v('茨城県', '県立堀原運動公園野球場', 91.5, 117, 'BLACK', { cap: [5500, 7000], l: 0, fence: 2.3, seats: [0x9c8873], wall: 0x9c8873, scenery: [woods()], backdrop: ['CITY'] }),
  // --- 栃木 ---
  v('栃木県', 'とちぎ木の花スタジアム', 98, 122, 'CLAY', { cap: [4000, 5000], l: 6, est: true, seats: [C.sky], source: 'NONE', note: '栃木市総合運動公園。' }),
  v('栃木県', '真岡ハイトラ運動公園野球場', 100, 122, 'CLAY', { cap: [3000, 4000], l: 6, est: true, seats: [C.blue], source: 'NONE' }),
  // --- 群馬 ---
  v('群馬県', '小倉クラッチ・スタジアム', 100, 122, 'CLAY', { cap: [7050, 8000], l: 6, seats: [C.concrete], backdrop: ['TREES', 'MOUNTAINS'], note: '桐生球場。' }),
  v('群馬県', 'グレースイン前橋市民球場', 100, 122, 'MIX', { cap: [5107, 8000], l: 6, seats: [C.gray, C.blue], roof: roof('FLAT', C.white, 16), backdrop: ['TREES', 'MOUNTAINS'] }),
  // --- 埼玉 ---
  v('埼玉県', 'レジデンシャルスタジアム大宮', 91, 122, 'CLAY', { cap: [5000, 5000], l: 6, seats: [C.sky], board: board('CLOCK_TOWER', C.boardGreen, 22), backdrop: ['TREES', 'CITY'] }),
  v('埼玉県', 'アイル・スタジアム浦和', 93, 120, 'CLAY', { cap: [4160, 5000], l: 0, seats: [C.blue], board: board('WIDE', C.boardGreen, 28), backdrop: ['TREES', 'CITY'] }),
  v('埼玉県', 'ハレニワスタジアム熊谷', 90, 120, 'CLAY', { cap: [8500, 16000], l: 6, foul: 'NARROW', bs: 17, seats: [C.concrete], scenery: [woods(-50, 50)], backdrop: ['CITY'] }),
  v('埼玉県', '朝霞市営球場', 90, 120, 'CLAY', { cap: [2000, 4000], l: 6, seats: [C.green], backdrop: ['TREES', 'CITY'] }),
  v('埼玉県', '越谷市民球場', 98, 122, 'CLAY', { cap: [5000, 5000], l: 6, fence: 2, seats: [C.sky, C.blue], backdrop: ['TREES', 'CITY'] }),
  v('埼玉県', '川口市営球場', 92, 120, 'CLAY', { cap: [3000, 3000], l: 6, est: true, seats: [C.green], outDepth: 7, scenery: [net(-60, 60, 18), houses()], backdrop: ['CITY'] }),
  v('埼玉県', '所沢航空記念公園野球場', 92, 120, 'MIX', { cap: [2000, 2000], l: 0, seats: [C.gray], scenery: [woods()], outDepth: 9 }),
  v('埼玉県', '川越初雁球場', 91, 110, 'CLAY', { cap: [4500, 6000], l: 4, seats: [C.concrete], scenery: [woods(-120, 60, 3)], backdrop: ['CITY'], note: '川越城の跡に建つ。' }),
  v('埼玉県', '幸手市ひばりケ丘球場', 92, 120, 'CLAY', { cap: [1200, 1800], l: 6, est: true, seats: [C.sky], source: 'NONE' }),
  v('埼玉県', 'ケイアイスタジアム', 95, 120, 'CLAY', { cap: [4000, 6000], l: 6, seats: [C.orange, C.white], note: '本庄総合公園市民球場。' }),
  v('埼玉県', '北本総合公園野球場', 92, 120, 'CLAY', { cap: [1000, 1500], l: 6, est: true, seats: [C.sky], source: 'NONE' }),
  v('埼玉県', '飯能市民球場', 92, 120, 'BLACK', { cap: [1500, 0], l: 6, seats: [C.sky], scenery: [net(-60, 60, 18), woods(-130, 130, 2)], backdrop: ['HILLS'] }),
  v('埼玉県', 'ベルーナドーム', 100, 122, 'TURF', DOME(0x477a66, 0x528570, 36, 0xe6dfce, 'RIBS', 31552, { fence: 4.37, fenceSolid: 3.2, fenceColor: 0x23457e, bs: 18.5, curve: [[-22.5, 116], [22.5, 116]], scenery: [{ k: 'DOME', color: 0xe6dfce, style: 'RIBS', open: true }, woods(-180, 180)], note: '2020年の県大会で使用。' })),
  // --- 千葉 ---
  v('千葉県', '千葉県総合スポーツセンター野球場', 98, 122, 'CLAY', { cap: [7666, 5000], l: 6, seats: [C.white, C.blue], roof: roof('FLAT', C.gray, 16), scenery: [{ k: 'RAIL', deg: 120, dist: 45, color: 0x4d9bd0, deck: 10 }], backdrop: ['TREES', 'CITY'], note: '天台球場。そばをモノレールが走る。' }),
  v('千葉県', '青葉の森スポーツプラザ野球場', 91.4, 118.9, 'MIX', { cap: [7000, 8000], l: 0, seats: [C.orange, C.green], scenery: [net(-50, 50, 16), woods()] }),
  v('千葉県', '船橋市民球場', 90, 120, 'CLAY', { cap: [3500, 4000], l: 6, seats: [C.teal], backdrop: ['TREES', 'CITY'] }),
  v('千葉県', '第一カッター球場', 92, 122, 'CLAY', { cap: [4800, 5200], l: 6, seats: [C.blue], reach: 44, backdrop: ['CITY'], note: '習志野市秋津野球場。' }),
  v('千葉県', '浦安市運動公園野球場', 98, 122, 'TURF', { cap: [2500, 0], l: 6, seats: [C.blue], scenery: [net(-60, 60, 30, 0x5c6b75)], backdrop: ['CITY'] }),
  v('千葉県', '柏の葉公園野球場', 98, 122, 'CLAY', { cap: [4000, 8000], l: 0, seats: [C.green], scenery: [net(-50, 50, 14)], backdrop: ['TREES', 'CITY'] }),
  v('千葉県', 'ナスパ・スタジアム', 100, 122, 'CLAY', { cap: [1500, 0], l: 6, seats: [C.blue], fenceColor: FENCE.blue, roof: roof('ARC', C.coral, 10), board: board('TOP_HEAVY', C.boardBlue, 24), note: '成田市大栄野球場。外野は人工芝。' }),
  v('千葉県', '成田市大谷津運動公園野球場', 92, 120, 'CLAY', { cap: [5000, 7000], l: 6, seats: [C.sky], roof: roof('TRUSS', C.white, 14), scenery: [{ k: 'RAIL', deg: 15, dist: 60, color: 0xdfe4e8, deck: 9 }] }),
  v('千葉県', '長生の森公園野球場', 98, 122, 'CLAY', { cap: [3000, 6000], l: 0, seats: [C.sky], scenery: [net(-50, 50, 14), woods(-130, 130, 4)] }),
  v('千葉県', '袖ケ浦市営球場', 98, 122, 'MIX', { cap: [2100, 3000], l: 6, seats: [C.sky], note: 'ネット裏に本部席・放送室・審判室。' }),
  v('千葉県', '国府台スタジアム', 95, 122, 'CLAY', { cap: [3200, 0], l: 6, seats: [C.blue], scenery: [woods(-60, 60, 3)], backdrop: ['CITY'] }),
  v('千葉県', '八千代市総合運動公園野球場', 92, 120, 'CLAY', { cap: [1500, 1500], l: 0, est: true, seats: [C.sky], source: 'NONE' }),
  v('千葉県', '野田市総合公園野球場', 92, 120, 'CLAY', { cap: [1500, 2000], l: 6, est: true, seats: [C.sky], source: 'NONE' }),
  v('千葉県', '佐倉市岩名球場', 92, 120, 'MIX', { cap: [2500, 4500], l: 6, seats: [C.sky], board: board('SLAB', C.boardBlack, 20) }),
  v('千葉県', '鴨川市営球場', 97.5, 122, 'CLAY', { cap: [1480, 3000], l: 0, seats: [C.sky], backdrop: ['TREES', 'HILLS'] }),
  // --- 東京 ---
  v('東京都', 'ジャイアンツタウンスタジアム', 100, 122, 'RED', { cap: [2900, 0], l: 6, fence: 5.5, seats: [C.orange, C.dark], board: board('WIDE', C.boardBlack, 26), backstop: PRO_PAD, scenery: [woods(-60, 60, 8)], backdrop: ['HILLS', 'CITY'] }),
  v('東京都', '駒沢オリンピック公園硬式野球場', 91, 120, 'TURF', { cap: [3040, 0], l: 6, seats: [C.white], wall: C.white, board: board('SLAB', C.boardGreen, 14), scenery: [woods(-140, 140, 3)], backdrop: ['CITY'] }),
  v('東京都', 'オーエンススタジアム江戸川', 90, 118, 'CLAY', { cap: [2004, 2000], l: 6, seats: [C.blue], outDepth: 8, scenery: [net(-60, 60, 15), houses()], backdrop: ['CITY'] }),
  v('東京都', '大田スタジアム', 97.6, 122, 'RED', { cap: [3223, 0], l: 6, lights: { ...lights(6, 'POLE', C.white), round: true }, seats: [C.blue, C.white], wall: C.white, board: board('WIDE', C.boardBlack, 24), backstop: PAD_BAND, backdrop: ['CITY', 'TREES'] }),
  v('東京都', 'S&D昭島スタジアム', 97, 121, 'CLAY', { cap: [2312, 3000], l: 6, seats: [C.blue], backdrop: ['TREES', 'CITY'] }),
  v('東京都', 'コトブキヤスタジアム', 97, 120, 'BLACK', { cap: [4000, 6000], l: 4, seats: [C.sky], scenery: [net(-50, 50, 19.5)], backdrop: ['TREES', 'CITY'], note: '立川公園野球場。' }),
  v('東京都', '府中市民球場', 95, 120, 'CLAY', { cap: [2500, 2500], l: 6, seats: [C.green], board: board('SLAB', C.boardGreen, 20), backdrop: ['TREES', 'CITY'] }),
  v('東京都', '多摩市一本杉公園野球場', 91, 120, 'CLAY', { cap: [1000, 1000], l: 4, seats: [C.gray], outDepth: 6, scenery: [woods(-140, 140, 3)], backdrop: ['HILLS'] }),
  v('東京都', '上柚木公園野球場', 98, 122, 'CLAY', { cap: [1500, 1500], l: 0, seats: [C.sky], scenery: [woods(-120, 120)], backdrop: ['HILLS'] }),
  v('東京都', '小野路公園野球場', 93.5, 120, 'CLAY', { cap: [1999, 0], l: 6, seats: [C.sky], scenery: [woods(-120, 120, 4)], backdrop: ['HILLS'] }),
  v('東京都', '明治神宮第二球場', 91, 116, 'TURF', { cap: [2500, 500], l: 0, est: true, seats: [C.green], outDepth: 6, scenery: [net(-70, 70, 26), woods(-60, 60, 12)], backdrop: ['CITY'], note: 'ゴルフ練習場を兼ねた球場。2019年秋まで使用し、いまはない。' }),
  v('東京都', '内海・島岡ボールパーク', 100, 125, 'TURF', { cap: [222, 0], l: 6, seats: [0x5a2a6e], scenery: [net(-60, 60, 18), houses(-80, 80)], backdrop: ['CITY'], note: '明治大学の球場。' }),
  v('東京都', '東京ドーム', 100, 122, 'TURF', DOME(0x46689f, 0x4d72ac, 44, 0xece9e0, 'MEMBRANE', 45000, { outerSeats: 0x4d72ac, board: { ...board('WIDE', C.boardBlack, 44), up: 6 }, fence: 4, fenceColor: 0x1f4a36, bs: 18.3, curve: [[-22.5, 110], [22.5, 110]], note: '2021年の東・西東京大会の準決勝と決勝で使用。左中間・右中間のふくらみが小さい。' })),
  // --- 神奈川 ---
  v('神奈川県', 'バッティングパレス相石スタジアムひらつか', 91, 120, 'CLAY', { cap: [7000, 9000], l: 6, seats: [C.white, C.blue], wall: C.white, board: board('CLOCK_TOWER', C.boardBlack, 24), scenery: [woods()], crowd: 0.35 }),
  v('神奈川県', '相模原ギオンベースボールパーク', 95, 120, 'CLAY', { cap: [8064, 8000], l: 6, ls: 'FAN', seats: [C.sky], wall: C.concrete, backdrop: ['TREES', 'CITY'] }),
  v('神奈川県', '横須賀スタジアム', 98, 122, 'RED', { cap: [5000, 0], l: 4, seats: [C.gray, C.blue], depth: 14, reach: 60, board: board('WIDE', C.boardBlack, 26), backstop: PAD_BAND, scenery: [net(-46, 46, 12)], backdrop: ['CITY', 'HILLS'] }),
  v('神奈川県', '大和スタジアム', 95, 120, 'TURF', { cap: [5000, 6000], l: 6, seats: [C.blue, C.sky], wall: 0x9c5a44, facade: 'BRICK', scenery: [woods()], backdrop: ['CITY'], note: '愛称ドカベンスタジアム。' }),
  v('神奈川県', '等々力球場', 100, 122, 'TURF', { cap: [5779, 3500], l: 4, seats: [C.gray, C.dark], roof: roof('FLAT', C.dark, 20), board: board('CLOCK_TOWER', C.boardBlack, 26), backstop: PAD_BAND, backdrop: ['TREES', 'CITY'] }),
  v('神奈川県', 'いせはらサンシャイン・スタジアム', 95, 120, 'CLAY', { cap: [6000, 9000], l: 6, seats: [C.blue], backdrop: ['TREES', 'MOUNTAINS'] }),
  v('神奈川県', '藤沢市八部野球場', 91, 116, 'CLAY', { cap: [4300, 0], l: 0, seats: [C.black, C.yellow], fenceColor: FENCE.navy, scenery: [net(-60, 60, 18.5), houses()], backdrop: ['CITY'], backstop: { h: 2.7, windows: 'BAND', color: 0x1c2c4d, pad: false, seen: true }, source: 'INSIDE' }),
  v('神奈川県', '中栄信金スタジアム秦野', 94, 120, 'MIX', { cap: [1500, 0], l: 0, seats: [C.green], scenery: [woods(-120, 120, 4)], backdrop: ['MOUNTAINS'] }),
  v('神奈川県', '小田原球場', 95, 120, 'CLAY', { cap: [5000, 5000], l: 6, seats: [C.white], wall: C.white, facade: 'ARCH', backdrop: ['TREES', 'MOUNTAINS'], note: '上府中公園。' }),
  v('神奈川県', '俣野公園・横浜薬大スタジアム', 99, 122, 'CLAY', { cap: [3000, 2000], l: 6, seats: [C.sky], outDepth: 8, scenery: [woods(-60, 60)], backdrop: ['CITY'] }),
  // --- 新潟 ---
  v('新潟県', '新潟市鳥屋野運動公園野球場', 97, 120, 'CLAY', { cap: [6000, 8000], l: 0, fence: 2, seats: [C.yellow, C.green, C.orange], backdrop: ['TREES', 'CITY'] }),
  v('新潟県', '新潟市小針野球場', 90, 120, 'CLAY', { cap: [1550, 3000], l: 0, fence: 2, seats: [C.sky], scenery: [houses()], backdrop: ['CITY'], note: 'すでに取り壊された。' }),
  v('新潟県', 'みどりと森の運動公園野球場', 98, 122, 'CLAY', { cap: [1027, 2000], l: 6, seats: [C.green], scenery: [woods()] }),
  v('新潟県', '新発田市五十公野公園野球場', 98, 122, 'CLAY', { cap: [5000, 6000], l: 6, seats: [C.sky], scenery: [woods()], backdrop: ['MOUNTAINS'] }),
  v('新潟県', '五泉市営野球場', 96, 120, 'CLAY', { cap: [1000, 1200], l: 0, fence: 2, seats: [C.sky], outDepth: 6, backdrop: ['MOUNTAINS'], note: 'まわりは田んぼ。' }),
  v('新潟県', '長岡市悠久山野球場', 98, 122, 'CLAY', { cap: [5218, 3000], l: 0, seats: [C.orange, C.teal, C.blue], outfield: 'BENCH', outDepth: 6, outerSeats: C.orange, scenery: [woods(-130, 130, 4)], backdrop: ['HILLS'] }),
  v('新潟県', 'ベーマガSTADIUM', 100, 122, 'CLAY', { cap: [1500, 1500], l: 0, fence: 2, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], note: '南魚沼市大原運動公園野球場。外野は人工芝。' }),
  v('新潟県', '柏崎市佐藤池野球場', 98, 122, 'CLAY', { cap: [6000, 9000], l: 0, seats: [C.blue, C.white], backdrop: ['TREES', 'HILLS'] }),
  v('新潟県', '高田城址公園野球場', 95, 120, 'CLAY', { cap: [4000, 3000], l: 6, fence: 3, seats: [C.sky], outDepth: 8, scenery: [water(-75, 20, 4, 46), { k: 'CASTLE', deg: -95, dist: 70 }], backdrop: ['TREES', 'MOUNTAINS'], note: '高田城の堀に面する。スタンドの下に本部室・記者室。' }),
  v('新潟県', '村上市神林球場', 95, 120, 'CLAY', { cap: [1000, 2000], l: 0, est: true, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], source: 'NONE' }),
  v('新潟県', '水原野球場', 93, 120, 'CLAY', { cap: [1000, 2000], l: 0, est: true, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], source: 'NONE' }),
  v('新潟県', '見附運動公園野球場', 95, 120, 'CLAY', { cap: [1000, 2000], l: 6, est: true, seats: [C.sky], backdrop: ['TREES', 'HILLS'], source: 'NONE' }),
  v('新潟県', '十日町市笹山野球場', 95, 120, 'CLAY', { cap: [1000, 2000], l: 0, est: true, seats: [C.sky], backdrop: ['TREES', 'HILLS'], source: 'NONE' }),
  v('新潟県', '糸魚川市美山球場', 95, 120, 'CLAY', { cap: [1000, 2000], l: 0, est: true, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], source: 'NONE' }),
  // --- 長野 ---
  v('長野県', '長野県営上田野球場', 95, 120, 'CLAY', { cap: [8000, 10000], l: 6, seats: [C.green], wall: C.white, backdrop: ['CITY', 'MOUNTAINS'], backstop: { h: 2.8, windows: 'SLIT', color: 0xcdcec6, pad: false, seen: true }, note: '記録員室・放送室・本部がある。' }),
  v('長野県', 'しんきん諏訪湖スタジアム', 98, 122, 'CLAY', { cap: [3000, 4000], l: 6, lights: { ...lights(6, 'POLE', C.white), round: true }, seats: [C.sky], facade: 'GLASS', scenery: [water(-120, -20, 40)], backdrop: ['MOUNTAINS', 'TREES'] }),
  // --- 静岡 ---
  v('静岡県', '愛鷹球場', 98, 122, 'CLAY', { cap: [7300, 6000], l: 6, lights: { ...lights(6, 'POLE', C.white), round: true }, seats: [C.green], board: board('DOMED', C.boardGreen, 24), backdrop: ['TREES', 'FUJI'], note: '台地を掘り下げて造られている。' }),
  v('静岡県', 'ちゅ〜るスタジアム清水', 100, 122, 'CLAY', { cap: [4000, 6000], l: 6, seats: [C.teal, C.green], backdrop: ['TREES', 'HILLS'] }),
  v('静岡県', '島田球場', 91, 118, 'BLACK', { cap: [6800, 9200], l: 6, seats: [C.blue], scenery: [water(60, 120, 60, 130)], backdrop: ['TREES', 'HILLS'], note: '大井川の河川敷に近い。' }),
  v('静岡県', '焼津球場', 91, 115, 'CLAY', { cap: [4000, 6000], l: 4, seats: [C.sky], backdrop: ['CITY'] }),
  v('静岡県', '富士球場', 91, 120, 'CLAY', { cap: [6000, 7000], l: 6, est: true, seats: [C.sky], wall: C.white, facade: 'ARCH', backdrop: ['TREES', 'FUJI'], source: 'OUTSIDE' }),
  v('静岡県', '掛川いこいの広場野球場', 92, 120, 'CLAY', { cap: [5000, 7000], l: 6, seats: [C.green, C.yellow], backdrop: ['TREES', 'HILLS'] }),
  v('静岡県', '裾野市運動公園野球場', 95, 120, 'CLAY', { cap: [2000, 3000], l: 6, est: true, seats: [C.sky], backdrop: ['TREES', 'FUJI'], source: 'NONE' }),
  v('静岡県', '磐田城山球場', 91, 120, 'CLAY', { cap: [3000, 4000], l: 6, est: true, seats: [C.sky], source: 'NONE' }),
  v('静岡県', '浜岡球場', 95, 120, 'CLAY', { cap: [2000, 3000], l: 0, est: true, seats: [C.sky], source: 'NONE' }),
  // --- 愛知 ---
  v('愛知県', 'パロマ瑞穂野球場', 99.1, 122, 'TURF', { cap: [10000, 8600], l: 6, seats: [C.blue], board: board('SLAB', C.boardBlack, 24), backdrop: ['TREES', 'CITY'], crowd: 0.35 }),
  v('愛知県', '小牧市民球場', 92, 120, 'CLAY', { cap: [5000, 7000], l: 6, ls: 'FAN', seats: [C.sky], backdrop: ['TREES', 'CITY'], note: '外野は人工芝。' }),
  v('愛知県', '一宮市平島公園野球場', 91.4, 118, 'CLAY', { cap: [1000, 1492], l: 4, seats: [C.sky], outDepth: 7, backdrop: ['TREES', 'CITY'] }),
  v('愛知県', '阿久比球場', 98, 122, 'CLAY', { cap: [2000, 4000], l: 0, seats: [C.sky], board: board('SPLIT', 0xe4e6e2, 17), scenery: [woods(-110, 110, 4)], note: 'バックスクリーンの隣に、白い得点板が別に立つ。' }),
  v('愛知県', '豊橋市民球場', 93, 115, 'CLAY', { cap: [7895, 8000], l: 6, fence: 3, seats: [C.blue, C.pink], wall: 0xb9c46a, backdrop: ['TREES', 'CITY'], note: 'スタンド1階に放送席。' }),
  v('愛知県', '豊田市運動公園野球場', 94, 118, 'BLACK', { cap: [3900, 4000], l: 6, seats: [C.blue, C.pink], board: board('SLAB', C.boardBlack, 20), scenery: [woods()], backdrop: ['HILLS'] }),
  v('愛知県', '刈谷球場', 95, 122, 'CLAY', { cap: [5000, 5000], l: 6, seats: [C.sky], backdrop: ['TREES', 'CITY'] }),
  v('愛知県', '春日井市民球場', 97, 121, 'CLAY', { cap: [3000, 3000], l: 0, seats: [C.sky], board: board('SLAB', C.boardGreen, 15), scenery: [{ k: 'BIG_TREES', from: -38, to: 38, dist: 13, n: 9, r: 3.8 }], backdrop: ['TREES', 'CITY'], note: '外野の芝生席に木が並ぶ。' }),
  v('愛知県', 'バンテリンドーム ナゴヤ', 100, 122, 'TURF', DOME(C.blue, 0xc9a93a, 52, 0x565b64, 'LATTICE', 36370, { outerSeats: C.blue, board: { ...board('WIDE', C.boardBlack, 52), back: 20, up: 13 }, fence: 3.6, fenceSolid: 2.6, fenceColor: 0x23408f, bs: 18.3, curve: [[-33, 105], [-22.5, 110], [-13, 117], [13, 117], [22.5, 110], [33, 105]], note: '2026年の愛知大会で使用。同年にホームランウイングを新設し、左右中間は110m。' })),
  // --- 岐阜 ---
  v('岐阜県', '大野町レインボースタジアム', 98, 122, 'CLAY', { cap: [2000, 3000], l: 6, est: true, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], source: 'NONE' }),
  v('岐阜県', 'プリニーの野球場', 92, 122, 'CLAY', { cap: [2100, 3000], l: 0, seats: [C.sky], board: board('SLAB', C.boardGreen, 18), backdrop: ['TREES', 'HILLS'], note: '各務原市民球場。本部席あり。' }),
  v('岐阜県', '関市民球場', 98, 122, 'CLAY', { cap: [1196, 1000], l: 0, seats: [C.sky], outDepth: 6, backdrop: ['TREES', 'HILLS'], note: '外野は人工芝。' }),
  v('岐阜県', 'カヤバスタジアム', 99.2, 122, 'TURF', { cap: [3200, 3000], l: 6, lights: lights(6, 'POLE', C.blue), seats: [C.sky], outDepth: 9, backdrop: ['TREES', 'HILLS'] }),
  v('岐阜県', '土岐市総合公園野球場', 93, 120, 'CLAY', { cap: [3000, 4000], l: 6, seats: [C.pink], backdrop: ['TREES', 'HILLS'] }),
  v('岐阜県', '夜明け前スタジアム', 100, 122, 'CLAY', { cap: [3500, 4000], l: 6, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], note: '中津川公園野球場。' }),
  // --- 三重 ---
  v('三重県', '松阪球場', 92.8, 120, 'CLAY', { cap: [3600, 11000], l: 0, seats: [C.sky], scenery: [woods()] }),
  v('三重県', 'ダイムスタジアム伊勢', 97.5, 122, 'RED', { cap: [5122, 5000], l: 4, fence: 3, seats: [C.orange, C.gray], roof: roof('TRUSS', C.white, 18), scenery: [woods()], note: '倉田山公園野球場。' }),
  v('三重県', 'くまのスタジアム', 98, 122, 'TURF', { cap: [1500, 4000], l: 6, est: true, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'] }),
  // --- 富山 ---
  v('富山県', 'ボールパーク高岡', 100, 122, 'BLACK', { cap: [4000, 6000], l: 6, seats: [C.blue], roof: roof('WAVE', C.white, 20), scenery: [{ k: 'RAIL', deg: 100, dist: 40, color: 0xc8503c, deck: 1.2 }], backdrop: ['MOUNTAINS'], note: '一塁側のすぐ外を線路が通る。' }),
  v('富山県', '富山県営富山野球場', 98, 122, 'CLAY', { cap: [8000, 12000], l: 0, seats: [C.teal], backdrop: ['TREES', 'CITY', 'MOUNTAINS'] }),
  v('富山県', '黒部市宮野運動公園野球場', 90, 115, 'CLAY', { cap: [2000, 4000], l: 6, seats: [C.sky], board: board('CLOCK_TOWER', C.boardBlack, 22), backdrop: ['TREES', 'MOUNTAINS'], note: 'ポールと得点板は甲子園で使われていたもの。寸法は完成時の値。' }),
  v('富山県', '魚津市桃山野球場', 92, 122, 'CLAY', { cap: [3246, 5000], l: 6, seats: [C.sky], roof: roof('ARC', 0x9c7a55, 14), scenery: [woods(-110, 110, 4)], backdrop: ['MOUNTAINS'] }),
  v('富山県', '砺波市野球場', 95, 120, 'CLAY', { cap: [2000, 3000], l: 6, est: true, seats: [C.sky], backdrop: ['TREES', 'MOUNTAINS'], source: 'NONE' }),
  // --- 石川・福井 ---
  v('石川県', '金沢市民野球場', 99, 122, 'CLAY', { cap: [7000, 3000], l: 6, seats: [C.sky], outDepth: 8, backdrop: ['CITY', 'TREES'] }),
  v('福井県', '福井フェニックススタジアム', 100, 122, 'CLAY', { cap: [5000, 5000], l: 6, seats: [C.blue], board: board('SLAB', C.boardGreen, 22), scenery: [woods()], backdrop: ['HILLS'] }),
  // --- 近畿 ---
  v('京都府', 'あやべ球場', 101, 123, 'CLAY', { cap: [1800, 4000], l: 6, seats: [C.sky], scenery: [woods(-120, 120)], backdrop: ['HILLS'] }),
  v('大阪府', '万博記念公園野球場', 90, 120, 'MIX', { cap: [2700, 5000], l: 0, seats: [C.concrete], scenery: [woods(-130, 130)], backdrop: ['CITY'] }),
  v('大阪府', 'くら寿司スタジアム堺', 100, 122, 'CLAY', { cap: [3000, 2000], l: 6, seats: [C.blue], roof: roof('FLAT', C.white, 18), outDepth: 8, backstop: PAD_BAND, backdrop: ['TREES', 'CITY'] }),
  v('大阪府', '住之江公園野球場', 90, 110, 'MIX', { cap: [2500, 0], l: 6, seats: [C.sky], scenery: [net(-60, 60, 14), woods(-80, 80, 5)], backdrop: ['CITY'] }),
  v('大阪府', '豊中ローズ球場', 95, 115, 'CLAY', { cap: [1188, 0], l: 6, seats: [C.pink], roof: roof('ARC', C.steel, 14), scenery: [net(-55, 55, 14), houses()], backdrop: ['CITY'], backstop: PAD_BAND }),
  v('大阪府', '久宝寺緑地野球場', 91.4, 120, 'MIX', { cap: [2500, 0], l: 0, seats: [C.concrete], scenery: [woods(-120, 120, 4)], backdrop: ['CITY'] }),
  v('大阪府', '花園セントラルスタジアム', 97, 120, 'CLAY', { cap: [1600, 0], l: 6, seats: [C.green], board: board('SLAB', C.boardGreen, 20), scenery: [net(-50, 50, 12)], backdrop: ['TREES', 'MOUNTAINS'], note: '2023年まで使用。生駒山が見える。' }),
  v('大阪府', '京セラドーム大阪', 100, 122, 'TURF', DOME(0x436aa8, 0x4c76b4, 50, 0x7b8289, 'RINGS', 36220, { board: { ...board('WIDE', C.boardBlack, 50), up: 5 }, fence: 4.2, fenceColor: 0x274a8c, bs: 18.3, curve: [[-22.5, 116], [22.5, 116]], note: '大阪大会の開幕戦などで使用。' })),
  v('兵庫県', 'ウインク球場', 100, 120, 'CLAY', { cap: [8000, 6000], l: 6, seats: [C.green], roof: roof('WAVE', C.white, 26), board: board('WIDE', C.boardBlack, 26), backdrop: ['CITY', 'HILLS'], crowd: 0.35, note: '姫路球場。' }),
  v('兵庫県', '高砂市野球場', 91.2, 120, 'CLAY', { cap: [8000, 12000], l: 0, seats: [C.sky], backdrop: ['TREES', 'CITY'] }),
  v('兵庫県', 'ベイコム野球場', 91, 119, 'BLACK', { cap: [5000, 5000], l: 4, seats: [C.blue], backdrop: ['TREES', 'CITY'], note: '尼崎市記念公園。' }),
  v('兵庫県', '淡路佐野運動公園第1野球場', 100, 122, 'BLACK', { cap: [2500, 3500], l: 6, seats: [C.sky], scenery: [water(30, 150, 50)], backdrop: ['HILLS'], note: '大阪湾のすぐそば。' }),
  v('兵庫県', 'アメニスキッピースタジアム', 95, 120, 'TURF', { cap: [1250, 0], l: 6, seats: [C.sky], wall: 0x8a5442, facade: 'BRICK', scenery: [woods(-70, 70, 6)], backdrop: ['HILLS'], note: '三田市城山公園野球場。' }),
  v('兵庫県', 'こうのとりスタジアム', 90, 120, 'TURF', { cap: [1500, 1500], l: 0, seats: [C.sky], scenery: [woods(-120, 120)], backdrop: ['HILLS'] }),
  v('兵庫県', 'G7スタジアム神戸', 98, 122, 'CLAY', { cap: [3000, 0], l: 6, est: true, seats: [C.green], board: board('SLAB', C.boardBlack, 20), scenery: [woods()], backdrop: ['HILLS'] }),
  // --- 中国 ---
  v('岡山県', '倉敷市営球場', 93, 121, 'CLAY', { cap: [5550, 5000], l: 6, fence: 3.1, seats: [C.orange, C.green, C.gray], backdrop: ['TREES', 'CITY'] }),
  v('広島県', 'Balcom BMWスタジアム', 92, 113, 'MIX', { cap: [6250, 7000], l: 6, seats: [C.sky], backdrop: ['CITY', 'HILLS'], note: '広島県総合グランド野球場。' }),
  v('広島県', '鶴岡一人記念球場', 97.5, 122, 'CLAY', { cap: [8000, 7000], l: 6, seats: [C.pink, C.white], scenery: [{ k: 'RAIL', deg: -80, dist: 55, color: 0xd9c8a0, deck: 9 }], backdrop: ['CITY', 'HILLS'], note: '呉市二河野球場。' }),
  v('広島県', 'やまみ三原市民球場', 93, 120, 'CLAY', { cap: [2890, 3000], l: 6, seats: [C.sky], outDepth: 9, backdrop: ['TREES', 'HILLS'] }),
  v('広島県', '三次きんさいスタジアム', 100, 122, 'RED', { cap: [7000, 9000], l: 4, seats: [C.concrete, C.blue], outDepth: [15, 24], backdrop: ['TREES', 'MOUNTAINS'], note: '右翼側の芝生席のほうが広い。' }),
  v('広島県', 'エブリイ福山市民球場', 90, 120, 'CLAY', { cap: [9453, 6000], l: 6, seats: [C.red, C.orange, C.green], tier: { d: 9, step: 1.8 }, scenery: [water(-130, -60, 40, 110)], backdrop: ['CITY', 'HILLS'], note: '一・三塁側は2段のスタンド。芦田川のそば。' }),
  v('広島県', '東広島アクアスタジアム', 100, 122, 'CLAY', { cap: [1800, 2000], l: 6, seats: [C.blue], roof: roof('WAVE', C.white, 18), outDepth: 8, fenceColor: FENCE.blue, backdrop: ['TREES', 'HILLS'] }),
  v('山口県', 'ビジコム柳井スタジアム', 98, 122, 'CLAY', { cap: [3000, 5000], l: 0, seats: [C.sky], backdrop: ['TREES', 'HILLS'] }),
  v('山口県', '津田恒実メモリアルスタジアム', 100, 122, 'MIX', { cap: [7000, 8000], l: 6, seats: [C.sky], outfield: 'BENCH', outerSeats: 0xc85a3a, backdrop: ['TREES', 'CITY', 'HILLS'], note: '周南市野球場。' }),
  v('山口県', 'オーヴィジョンスタジアム下関', 100, 122, 'CLAY', { cap: [14000, 11000], l: 6, seats: [C.orange, C.yellow, C.blue], outerSeats: C.green, board: board('WIDE', 0x18223a, 28), roof: roof('FLAT', C.white, 18), backdrop: ['TREES', 'HILLS'] }),
  v('山口県', '絆スタジアム', 100, 122, 'CLAY', { cap: [3000, 5000], l: 6, seats: [C.white], wall: C.white, roof: roof('FLAT', C.white, 20), board: board('WIDE', C.boardBlack, 26), backstop: PAD_BAND, backdrop: ['HILLS'], note: '岩国市愛宕スポーツコンプレックス。' }),
  // --- 四国 ---
  v('愛媛県', '今治市営球場', 100, 122, 'CLAY', { cap: [3593, 4000], l: 6, seats: [C.sky], roof: roof('ARC', C.green, 14), backdrop: ['TREES', 'HILLS'] }),
  v('愛媛県', '西条市ひうち球場', 98, 122, 'MIX', { cap: [4840, 6000], l: 6, seats: [C.pink, C.blue, C.green], backdrop: ['TREES', 'MOUNTAINS'] }),
  v('愛媛県', '宇和島市営丸山球場', 100, 122, 'CLAY', { cap: [2500, 1500], l: 6, fence: 3, seats: [C.sky], outDepth: 6, scenery: [woods(-60, 60, 2)], backdrop: ['HILLS'], note: '外野のすぐ後ろが丘。' }),
  // --- 九州・沖縄 ---
  v('福岡県', '桃園球場', 100, 125, 'MIX', { cap: [4500, 6000], l: 0, seats: [C.sky], backdrop: ['CITY', 'HILLS'] }),
  v('福岡県', '的場池球場', 91, 115, 'CLAY', { cap: [2500, 3500], l: 4, seats: [C.sky], scenery: [water(-60, 10, 30, 80)], backdrop: ['TREES', 'CITY'] }),
  v('福岡県', '中間市営野球場', 92, 120, 'BLACK', { cap: [5000, 8000], l: 4, seats: [C.sky], backdrop: ['TREES', 'CITY'] }),
  v('福岡県', '筑豊緑地野球場', 91, 116, 'TURF', { cap: [1470, 1500], l: 4, seats: [C.sky], roof: roof('FLAT', C.white, 14), outDepth: 8, scenery: [woods()], backdrop: ['HILLS'] }),
  v('福岡県', '光陵グリーンスタジアム', 97.5, 121.9, 'CLAY', { cap: [2000, 3000], l: 0, seats: [C.sky], scenery: [woods()], backdrop: ['HILLS'] }),
  v('福岡県', '桧原運動公園野球場', 95, 120, 'CLAY', { cap: [1200, 1800], l: 6, est: true, seats: [C.sky], scenery: [woods()], backdrop: ['CITY'], source: 'NONE' }),
  v('福岡県', '小郡市野球場', 98, 122, 'BLACK', { cap: [5000, 8000], l: 6, seats: [C.blue], backdrop: ['TREES', 'HILLS'] }),
  v('福岡県', '久留米市野球場', 98, 122, 'BLACK', { cap: [10000, 5000], l: 4, seats: [C.sky, C.blue], outDepth: 7, scenery: [houses(-60, 60)], backdrop: ['CITY', 'MOUNTAINS'], note: '外野席は狭くて平ら。後ろに高良山。' }),
  v('福岡県', '大牟田延命球場', 95, 120, 'MIX', { cap: [3102, 3000], l: 0, seats: [C.concrete], outDepth: 9, scenery: [woods(-120, 120, 4)], backdrop: ['CITY'] }),
  v('佐賀県', '佐賀市立野球場', 93, 120, 'CLAY', { cap: [1200, 1200], l: 0, seats: [C.sky], outDepth: 7, backdrop: ['TREES', 'CITY'], note: '2023年まで使用。' }),
  v('長崎県', '諫早市第1野球場', 100, 122, 'CLAY', { cap: [3200, 4000], l: 0, seats: [C.blue], roof: roof('FLAT', C.white, 18), outDepth: 20, backdrop: ['TREES', 'HILLS'], note: '外野は人工芝。' }),
  v('熊本県', '山鹿市民球場', 95, 120, 'CLAY', { cap: [1500, 3000], l: 6, est: true, seats: [C.sky], backdrop: ['TREES', 'HILLS'], source: 'NONE' }),
  v('宮崎県', '清武SOKKENスタジアム', 100, 122, 'CLAY', { cap: [2840, 2660], l: 0, seats: [C.sky], scenery: [net(-60, 60, 16)], backstop: PAD_BAND, backdrop: ['TREES', 'HILLS'] }),
  v('沖縄県', 'Agreスタジアム北谷', 98, 122, 'CLAY', { cap: [4000, 7000], l: 0, seats: [C.orange], scenery: [water(-150, -40, 70), { k: 'PALMS', from: -60, to: 60, dist: 24, n: 22 }], backdrop: ['CITY'], note: '東シナ海のそば。' }),
  v('沖縄県', '西崎球場', 97.6, 122, 'CLAY', { cap: [5000, 7000], l: 6, seats: [C.sky], scenery: [water(-140, -40, 110), { k: 'PALMS', from: -60, to: 60, dist: 24, n: 16 }], backdrop: ['TREES', 'CITY'] }),
  v('沖縄県', 'ANA BALL PARK浦添', 98, 122, 'BLACK', { cap: [6499, 8000], l: 6, seats: [C.sky, C.blue], scenery: [woods()], backdrop: ['CITY'] }),
  v('沖縄県', 'アトムホームスタジアム宜野湾', 100, 122, 'CLAY', { cap: [5800, 6000], l: 6, seats: [C.blue, C.sky], scenery: [water(95, 180, 60), { k: 'PALMS', from: -60, to: 60, dist: 22, n: 20 }], backdrop: ['CITY'], note: '一塁側の後ろが海。' }),
];
