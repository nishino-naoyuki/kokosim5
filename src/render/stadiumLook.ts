import type { StadiumSpec } from './stadium';
import {
  BASE, board, C, lights, look, LOW_WALL, PAD_BAND, PRO_PAD, roof, type StadiumLook,
} from './stadiumLookKit';
import { backstopFor } from './stadiumBackstops';
import { VENUES } from './stadiumVenues';

/**
 * 球場ごとの外観（席の色・屋根・照明・スコアボード・外野席・ネット裏・周りの景色）。
 *
 * 公開されている写真と航空写真を見て特徴だけを読み取り、手で書き起こしたデータ。写真そのものはゲームに含めない。
 * 寸法・フェンス・地面の種類は StadiumSpec を使う。打球の判定に関わるのは、客席の斜面とネット裏の壁の高さだけで、
 * どちらも描画と同じ値を判定が読む（standShape.ts）。
 */
const MAIN_LOOKS: Record<string, StadiumLook> = {
  // --- 全国 ---
  阪神甲子園球場: look({
    reach: 200, outfield: 'STAND', lights: lights(6, 'LATTICE', 0xe6e8e6), backdrop: ['MOUNTAINS', 'CITY'], seats: [0x16302c, 0x1c3b35, 0x24443d],
    outerSeats: 0x4f6f66, depth: 32, rake: [0.5, 0.74, 14], alps: { from: 57, slope: 0.62, color: 0x3d6b60 }, outDepth: 27,
    roof: { kind: 'FLAT', color: 0xc6ccd0, reach: 38, frame: 0x2f5a48, solar: true, inner: 0.24 },
    board: { shape: 'KOSHIEN', color: C.boardBlack, width: 36, back: 12 }, backstop: { h: 1.2, windows: 'NONE', pad: true, seen: true }, facade: 'IVY',
    wall: 0x8a5a48, crowd: 0.95,
  }),
  明治神宮野球場: look({
    reach: 200, outfield: 'STAND', lights: lights(6, 'LATTICE', C.white), backdrop: ['TREES', 'CITY'], crowd: 0.5, seats: [C.blue, 0x4a86cf],
    outerSeats: 0x3a74c2, depth: 25, tier: { d: 15, step: 2.6 }, outDepth: 24, roof: { kind: 'FLAT', color: C.white, reach: 0, inner: 0.62 },
    board: { shape: 'JINGU', color: 0x14171a, width: 30, back: 12 }, backstop: { h: 1.7, windows: 'NONE', color: 0x1d468c, pad: true }, facade: 'ARCH',
    wall: 0xa5765f, scenery: [{ k: 'WOODS', from: -100, to: 100 }],
  }),
  旭川スタルヒン球場: look({
    depth: 18, reach: 62, roof: roof('ARC', C.gray, 14), lights: lights(6, 'POLE', C.gray), board: board('SLAB', C.boardBlack, 20),
    backdrop: ['TREES', 'MOUNTAINS'], seats: [C.gray, C.pink], outDepth: 23,
  }),
  // --- 北海道・東北 ---
  エスコンフィールドHOKKAIDO: look({
    seats: [0x23272c, 0x30363c], depth: 26, reach: 200, outfield: 'STAND', roof: roof('FLAT', 0x24282d, 80), lights: undefined,
    board: { ...board('WIDE', C.boardBlack, 48), twin: { deg: 50, dist: 118, y: 21 } }, backdrop: ['GLASS_HALL', 'TREES'], crowd: 0.55, wall: 0x6a4a3e, backstop: PRO_PAD, tier: { d: 14, step: 3 },
    facade: 'BRICK',
  }),
  札幌市円山球場: look({
    depth: 15, reach: 60, roof: roof('FLAT', C.dark, 12), lights: undefined, backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: 0xd9cfae,
    seats: [0x7f9183], outDepth: 6, board: board('SLAB', C.boardBlack, 22), scenery: [{ k: 'WOODS', from: -140, to: 140, near: 3 }],
  }),
  弘前市運動公園はるか夢球場: look({
    depth: 20, reach: 62, roof: roof('TRUSS', 0x6b7278, 24), lights: lights(6, 'POLE', C.gray), board: board('WIDE', C.boardBlack, 28),
    backdrop: ['TREES', 'MOUNTAINS'], wall: 0x6b3f3a, seats: [0x9c2f35, C.green], facade: 'BRICK', outDepth: 16, source: 'INSIDE',
  }),
  青森県営野球場: look({
    depth: 12, reach: 62, lights: lights(4, 'POLE', C.dark), board: board('SLAB', C.boardGreen, 18), backdrop: ['TREES'], crowd: 0.22,
    seats: [C.concrete, C.green], outDepth: 22,
  }),
  きたぎんボールパーク: look({
    seats: [C.navy, 0x3b4a6b], depth: 20, reach: 62, berm: C.dryGrass, roof: roof('TRUSS', C.white, 22), lights: lights(6, 'POLE', C.dark),
    board: board('TOP_HEAVY', C.boardNavy, 26), backdrop: ['MOUNTAINS'], crowd: 0.45, wall: 0x5a4250, backstop: PAD_BAND,
  }),
  花巻球場: look({
    seats: [C.green], depth: 15, reach: 60, lights: lights(6, 'LATTICE', C.gray), backdrop: ['TREES', 'MOUNTAINS'], source: 'OUTSIDE', wall: 0xa5573f,
    facade: 'BRICK',
  }),
  こまちスタジアム: look({
    seats: [C.blue, C.blue, C.red], depth: 22, reach: 70, board: board('TOP_HEAVY', C.boardBlack, 26), backdrop: ['TREES'], wall: C.white,
    roof: { kind: 'ARC', color: 0xf1f3f3, reach: 44, inner: 0.18 }, lights: lights(4, 'TWIN', C.white), outDepth: 20,
  }),
  さきがけ八橋球場: look({
    seats: [C.aqua], depth: 11, reach: 58, lights: undefined, board: board('SLAB', C.boardGreen, 18), backdrop: ['TREES'], wall: C.white, outDepth: 17,
  }),
  ヤマリョースタジアム山形: look({
    seats: [C.aqua, C.sky], depth: 17, reach: 72, lights: lights(6, 'POLE', C.redPole), board: board('SLAB', C.boardGreen, 24),
    backdrop: ['TREES', 'MOUNTAINS'], crowd: 0.4, outDepth: 22,
  }),
  鶴岡ドリームスタジアム: look({
    seats: [C.white], depth: 11, reach: 40, lights: undefined, board: board('SLAB', C.boardBlue, 18), backdrop: ['TREES', 'MOUNTAINS'], crowd: 0.2,
    roof: roof('FLAT', C.white, 34),
  }),
  楽天モバイルパーク宮城: look({
    depth: 24, reach: 200, outfield: 'STAND', roof: roof('FLAT', C.white, 16), lights: lights(6, 'LATTICE', C.gray),
    board: board('TOWER', C.boardBlack, 20), backdrop: ['TREES', 'CITY'], crowd: 0.5, seats: [0x7a1f2b, 0x9c2f3c, C.pink], backstop: PRO_PAD,
    tier: { d: 14, step: 2.6 }, outDepth: [14, 20], scenery: [{ k: 'WHEEL', deg: -32, dist: 34 }],
  }),
  仙台市民球場: look({ seats: [C.yellow, C.gray], depth: 14, reach: 56, backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.concrete }),
  ヨークいわきスタジアム: look({
    depth: 17, reach: 62, lights: lights(6, 'TWIN', C.gray), board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES', 'HILLS'],
    seats: [C.blue, C.orange], outDepth: 26,
  }),
  福島県営あづま球場: look({
    depth: 20, reach: 66, roof: roof('ARC', C.concrete, 18), lights: lights(6, 'POLE', C.gray), board: board('TOP_HEAVY', 0x5a8f9c, 28),
    backdrop: ['TREES', 'MOUNTAINS'], wall: C.concrete, seats: [C.sky, C.blue], outDepth: 26,
    scenery: [{ k: 'WOODS', from: -100, to: 100 }],
  }),
  // --- 関東・東京 ---
  ノーブルホームスタジアム水戸: look({
    seats: [C.coral, C.coral, C.sky], depth: 20, reach: 72, roof: roof('ARC', 0x6e6660, 30), lights: lights(6, 'POLE', C.redPole),
    board: board('SLAB', C.boardBlue, 24), backdrop: ['TREES'], wall: C.dark,
  }),
  'J:COMスタジアム土浦': look({
    seats: [0x4a5666, C.dark], outerSeats: C.sky, depth: 16, reach: 66, lights: lights(6, 'POLE', C.brown), board: board('WIDE', C.boardBlack, 28),
    backdrop: ['TREES', 'CITY'], wall: C.concrete, scenery: [{ k: 'WATER', from: -100, to: 10, near: 70 }],
  }),
  エイジェックスタジアム: look({
    seats: [C.blue, C.green, C.orange], depth: 18, reach: 66, roof: roof('FLAT', C.dark, 14), lights: lights(6, 'POLE', C.gray),
    board: board('SLAB', C.boardGreen, 24), backdrop: ['TREES'], wall: C.beige,
  }),
  清原球場: look({
    depth: 18, reach: 74, roof: roof('ARC', C.dark, 12), lights: lights(6, 'POLE', C.redPole), backdrop: ['TREES'], source: 'AERIAL', wall: C.concrete,
    seats: [0x6f8296], facade: 'ARCH', outDepth: 26,
  }),
  上毛新聞敷島球場: look({
    seats: [C.navy, C.mint], depth: 19, reach: 74, lights: lights(6, 'POLE', C.white), board: board('SLAB', C.boardNavy, 22), backdrop: ['TREES', 'MOUNTAINS'],
  }),
  高崎市城南球場: look({
    seats: [C.gray], depth: 11, reach: 48, lights: lights(6, 'POLE', C.redPole), backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.concrete,
    outDepth: 18,
  }),
  埼玉県営大宮公園野球場: look({
    depth: 20, reach: 200, outfield: 'STAND', lights: lights(6, 'TWIN', C.dark), board: board('WIDE', C.boardBlack, 26), backdrop: ['TREES', 'CITY'],
    crowd: 0.35, seats: [0x9cc3d8, C.sky], outDepth: [14, 19], scenery: [{ k: 'WOODS', from: -100, to: 100 }],
  }),
  上尾市民球場: look({
    seats: [C.sky], depth: 13, reach: 54, lights: lights(6, 'POLE', C.brown), board: board('TRAPEZOID', C.boardGreen, 24), backdrop: ['TREES'],
    crowd: 0.22, outDepth: 9,
  }),
  ZOZOマリンスタジアム: look({
    seats: [0x2c5f9e, 0x24497c, 0x3b6ea8], depth: 26, reach: 200, outfield: 'STAND', lights: lights(8, 'POLE', C.white), board: board('WIDE', C.boardBlack, 34),
    backdrop: ['CITY'], crowd: 0.45, backstop: PRO_PAD, tier: { d: 14, step: 3 }, facade: 'ARCH', wall: 0xe3e6e6, outDepth: 19,
    scenery: [{ k: 'WATER', from: 60, to: 180, near: 90 }, { k: 'PALMS', from: -70, to: 70, dist: 40, n: 16 }],
  }),
  ゼットエーボールパーク: look({
    seats: [C.sky], depth: 16, reach: 60, roof: roof('WAVE', C.white, 24), lights: lights(6, 'POLE', C.brown), board: board('TRAPEZOID', C.boardBlue, 24), backdrop: ['TREES'],
  }),
  スリーボンドスタジアム八王子: look({
    seats: [C.green], depth: 13, reach: 56, lights: lights(6, 'POLE', C.brown), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.concrete,
    outDepth: 21, scenery: [{ k: 'WOODS', from: -110, to: 110 }],
  }),
  横浜スタジアム: look({
    seats: [C.blue, 0x1f57b0], depth: 26, reach: 200, outfield: 'STAND', lights: lights(6, 'FAN', C.white), board: board('WIDE', C.boardBlack, 34),
    backdrop: ['TREES', 'CITY'], crowd: 0.55, tier: { d: 15, step: 4.2 }, backstop: PRO_PAD, outDepth: 20, facade: 'ARCH', wall: 0xd8d5cc,
    scenery: [{ k: 'WOODS', from: -180, to: 180 }],
  }),
  'サーティーフォー保土ケ谷球場': look({
    seats: [C.blue, 0x356a9e], depth: 18, reach: 64, roof: roof('FLAT', 0x4b5f62, 20), lights: lights(6, 'TWIN', C.gray),
    board: board('STEPPED', C.boardGreen, 26), backdrop: ['TREES'], wall: C.concrete, outDepth: 14, scenery: [{ k: 'WOODS', from: -100, to: 100 }],
  }),
  山日YBS球場: look({
    seats: [C.orange, C.gray], depth: 18, reach: 66, berm: C.dryGrass, lights: lights(6, 'POLE', C.brown), board: board('TRAPEZOID', 0x2a2422, 32),
    backdrop: ['TREES', 'MOUNTAINS'], wall: C.concrete,
  }),
  富士北麓公園野球場: look({
    seats: [C.white], depth: 11, reach: 42, lights: undefined, board: board('SLAB', C.boardGreen, 18), backdrop: ['TREES', 'FUJI'], source: 'AERIAL',
    crowd: 0.2, scenery: [{ k: 'WOODS', from: -100, to: 100 }],
  }),
  // --- 北信越・東海 ---
  'HARD OFF ECOスタジアム新潟': look({
    seats: [C.navy, 0x33507f], depth: 25, reach: 90, roof: roof('ARC', C.white, 46), lights: lights(6, 'POLE', C.dark),
    board: board('TOP_HEAVY', C.boardBlack, 30), backdrop: ['TREES'], crowd: 0.35, wall: C.white, backstop: PAD_BAND,
    tier: { d: 13, step: 2.2 }, scenery: [{ k: 'WATER', from: -60, to: 40, near: 90, far: 260 }],
  }),
  三条パール金属スタジアム: look({
    seats: [C.orange], depth: 16, reach: 60, lights: lights(6, 'POLE', C.dark), board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES', 'HILLS'],
  }),
  セキスイハイム松本スタジアム: look({
    seats: [C.green, C.sky], depth: 19, reach: 66, roof: roof('ARC', C.white, 22), lights: lights(6, 'POLE', C.gray), backdrop: ['TREES', 'MOUNTAINS'], source: 'OUTSIDE', wall: C.white,
  }),
  長野オリンピックスタジアム: look({
    depth: 25, reach: 92, berm: C.dryGrass, lights: lights(6, 'POLE', C.gray), board: board('TOP_HEAVY', 0x2c4238, 36),
    backdrop: ['TREES', 'MOUNTAINS'], seats: [C.white, 0xe7dfe4], backstop: PAD_BAND, wall: 0xe8dfe2,
  }),
  '富山市民球場アルペンスタジアム': look({
    depth: 22, reach: 82, lights: lights(6, 'TWIN', C.dark), board: board('TOP_HEAVY', 0x35304a, 26), backdrop: ['TREES', 'MOUNTAINS'],
    crowd: 0.4, wall: C.white, seats: [C.coral, C.white], outfield: 'BENCH', outerSeats: C.gray, outDepth: 20, backstop: PAD_BAND,
  }),
  高岡市営城光寺野球場: look({
    seats: [C.sky], depth: 12, reach: 52, lights: undefined, backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.beige, outDepth: 11,
  }),
  石川県立野球場: look({
    seats: [C.sky, C.orange], depth: 17, reach: 72, lights: lights(6, 'FAN', C.dark), board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES'], crowd: 0.25,
  }),
  弁慶スタジアム: look({
    seats: [C.blue], depth: 16, reach: 58, roof: roof('TRUSS', C.white, 24), backdrop: ['TREES'], source: 'OUTSIDE', wall: C.concrete, outfield: 'NONE',
    berm: 0x5f9148,
  }),
  'セーレン・ドリームスタジアム': look({
    depth: 20, reach: 70, lights: lights(6, 'TWIN', C.dark), board: board('STEPPED', C.boardNavy, 24), backdrop: ['TREES', 'HILLS'],
    seats: [C.sky, C.mint], outDepth: 22,
  }),
  敦賀市総合運動公園野球場: look({
    seats: [C.blue], depth: 12, reach: 48, lights: lights(6, 'POLE', C.dark), board: board('SLAB', 0x33291f, 18), backdrop: ['TREES', 'MOUNTAINS'], crowd: 0.2, wall: C.white,
  }),
  静岡草薙球場: look({
    depth: 21, roof: roof('FLAT', C.dark, 16), lights: lights(6, 'POLE', C.gray), board: board('WIDE', C.boardBlack, 28), backdrop: ['CITY', 'FUJI'],
    crowd: 0.6, seats: [C.orange, 0x9cc3d8], outfield: 'BENCH', outerSeats: 0x9b9384, outDepth: 18, reach: 200, backstop: PAD_BAND,
  }),
  浜松球場: look({
    seats: [C.blue], depth: 19, lights: lights(6, 'LATTICE', C.white), board: board('SLAB', 0x33211d, 24), backdrop: ['TREES'], crowd: 0.55,
    outfield: 'BERM', reach: 84, outDepth: 26,
  }),
  岡崎レッドダイヤモンドスタジアム: look({
    seats: [C.aqua, C.sky], depth: 18, reach: 64, roof: roof('FLAT', C.white, 26), lights: lights(6, 'FAN', C.redPole),
    board: board('SLAB', C.boardNavy, 20), backdrop: ['TREES'], wall: C.white, outDepth: 20,
  }),
  熱田愛知時計120スタジアム: look({
    seats: [C.blue], depth: 12, reach: 52, lights: lights(4, 'POLE', C.white), backdrop: ['TREES', 'CITY'], crowd: 0.18,
  }),
  ぎふしん長良川球場: look({
    depth: 21, reach: 200, lights: lights(6, 'TWIN', C.brown), board: board('WIDE', C.boardBlack, 28), backdrop: ['CITY', 'HILLS'], wall: C.concrete,
    seats: [0x2f8f86, C.orange], outfield: 'BENCH', outerSeats: 0xcfcdc4, outDepth: 18,
  }),
  大垣市営北公園野球場: look({ seats: [C.sky], depth: 14, reach: 56, lights: lights(6, 'POLE', C.dark), backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.concrete }),
  津球場公園内野球場: look({
    seats: [C.gray], depth: 13, lights: lights(6, 'LATTICE', C.steel), board: board('STEPPED', 0x215a3e, 22), backdrop: ['TREES', 'CITY'], crowd: 0.2,
    outfield: 'BENCH', outerSeats: C.gray, outDepth: 7, reach: 200,
  }),
  四日市市営霞ヶ浦第一野球場: look({ seats: [C.green], depth: 14, reach: 56, backdrop: ['TREES'], source: 'NONE' }),
  // --- 近畿 ---
  マイネットスタジアム皇子山: look({
    seats: [C.deepGreen, C.green], depth: 20, reach: 74, roof: roof('WAVE', C.white, 24), lights: lights(6, 'LATTICE', C.gray),
    board: board('SLAB', C.boardBlack, 22), backdrop: ['TREES', 'HILLS'], outDepth: 8, scenery: [{ k: 'WATER', from: 60, to: 150, near: 120 }],
  }),
  オセアンBC彦根球場: look({
    seats: [C.blue], depth: 16, reach: 58, lights: lights(6, 'POLE', C.dark), backdrop: ['TREES', 'MOUNTAINS'], source: 'OUTSIDE', wall: C.concrete,
  }),
  わかさスタジアム京都: look({
    outerSeats: C.orange, depth: 21, lights: lights(6, 'LATTICE', C.steel), board: board('WIDE', 0x20483a, 32), backdrop: ['TREES', 'HILLS'],
    crowd: 0.4, seats: [C.pink, C.brown], outfield: 'BERM', reach: 84, outDepth: 17,
    scenery: [{ k: 'BIG_TREES', from: -34, to: 34, dist: 15, n: 8, r: 4 }],
  }),
  太陽が丘球場: look({ seats: [C.green], depth: 13, reach: 54, backdrop: ['TREES', 'HILLS'], source: 'NONE' }),
  大阪シティ信用金庫スタジアム: look({
    seats: [C.navy, C.sky], depth: 19, reach: 78, lights: lights(6, 'FAN', C.white), board: board('WIDE', C.boardBlack, 28), backdrop: ['TREES'],
    crowd: 0.4, roof: roof('ARC', C.yellow, 24), outDepth: 6, scenery: [{ k: 'WATER', from: -120, to: 60, near: 130 }],
  }),
  南港中央野球場: look({
    seats: [C.orange, C.red], depth: 16, reach: 62, roof: roof('FLAT', C.dark, 14), lights: lights(6, 'POLE', C.dark),
    board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES', 'CITY'], scenery: [{ k: 'RAIL', deg: 90, dist: 45, color: 0x3aa06a, deck: 11 }],
  }),
  ほっともっとフィールド神戸: look({
    seats: [C.green, C.deepGreen], depth: 25, reach: 200, outfield: 'STAND', roof: roof('FLAT', C.white, 18), lights: lights(6, 'TWIN', C.dark),
    board: board('WIDE', C.boardBlack, 34), backdrop: ['TREES', 'HILLS'], crowd: 0.45, outerSeats: C.green, outDepth: 21, backstop: PRO_PAD,
    tier: { d: 15, step: 2.4 }, scenery: [{ k: 'WOODS', from: -100, to: 100 }],
  }),
  明石トーカロ球場: look({
    seats: [C.orange, C.blue], depth: 17, reach: 74, lights: undefined, board: board('SLAB', C.boardNavy, 24), backdrop: ['TREES', 'CITY'], crowd: 0.45,
    scenery: [{ k: 'CASTLE', deg: -58, dist: 62 }, { k: 'CASTLE', deg: -28, dist: 82 }, { k: 'WATER', from: -80, to: -40, near: 26, far: 52 }, { k: 'WOODS', from: -100, to: 100, near: 12 }],
  }),
  さとやくスタジアム: look({
    seats: [C.blue], depth: 16, reach: 60, roof: roof('FLAT', C.white, 12), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.white,
    outDepth: 12,
  }),
  大和郡山市営球場: look({
    seats: [C.gray], depth: 11, reach: 46, lights: lights(4, 'POLE', C.gray), backdrop: ['TREES', 'CITY'], source: 'AERIAL', crowd: 0.2,
    backstop: LOW_WALL,
  }),
  紀三井寺公園野球場: look({
    seats: [C.white, C.sky], depth: 17, reach: 70, lights: lights(6, 'POLE', C.gray), board: board('SLAB', C.boardBlack, 18), backdrop: ['TREES', 'HILLS'], wall: C.white,
  }),
  上富田スポーツセンター野球場: look({
    seats: [C.green], depth: 11, reach: 44, backdrop: ['TREES', 'HILLS'], source: 'NONE', crowd: 0.18, backstop: LOW_WALL,
  }),
  // --- 中国・四国 ---
  ヤマタスポーツパーク野球場: look({ seats: [C.green], depth: 14, reach: 56, backdrop: ['TREES', 'HILLS'], source: 'AERIAL' }),
  'どらドラパーク米子市民球場': look({
    outerSeats: C.coral, depth: 17, reach: 72, berm: 0xb09a55, lights: lights(6, 'POLE', C.brown), board: board('SLAB', C.boardBlack, 20),
    backdrop: ['TREES', 'HILLS'], wall: C.concrete, seats: [C.blue, C.green],
  }),
  島根県立浜山公園野球場: look({ seats: [C.green], depth: 14, reach: 56, backdrop: ['TREES'], source: 'NONE' }),
  松江市営野球場: look({ seats: [C.green], depth: 13, reach: 52, backdrop: ['TREES', 'HILLS'], source: 'NONE' }),
  倉敷マスカットスタジアム: look({
    depth: 25, reach: 96, roof: roof('ARC', 0x5a7280, 44), lights: lights(6, 'TWIN', C.gray), board: board('WIDE', 0x1d3f4a, 34),
    backdrop: ['TREES', 'HILLS'], crowd: 0.45, seats: [0x5c9db3, 0x86b9c9], outfield: 'BENCH', outerSeats: 0xcac7bd, outDepth: 24, backstop: PAD_BAND,
  }),
  エイコンスタジアム: look({
    seats: [C.mint, C.white], depth: 14, reach: 60, berm: C.dryGrass, lights: lights(6, 'LATTICE', C.steel), board: board('SLAB', C.boardGreen, 20), backdrop: ['TREES', 'CITY'], crowd: 0.2,
  }),
  'MAZDA Zoom-Zoom スタジアム': look({
    reach: 200, outfield: 'STAND', backdrop: ['CITY', 'HILLS'], crowd: 0.55, seats: [C.red, 0xa5302c, 0x8f2c2a], outerSeats: 0xa5302c, depth: 30,
    rake: [0.42, 0.62, 13], tier: { d: 17, step: 4.4 }, outDepth: [9, 22], roof: { kind: 'FLAT', color: 0xeceeee, reach: 52, inner: 0.72, solar: true },
    lights: lights(6, 'POLE', C.white), board: { shape: 'WIDE', color: C.boardBlack, width: 33, deg: 5, back: 9 },
    backstop: { h: 1.2, windows: 'NONE', color: 0x1f3a30, pad: true, seen: true }, wall: 0xb9b2a6,
    scenery: [{ k: 'RAIL', deg: -42, dist: 34, color: 0xf2f4f5, deck: 7 }],
  }),
  ぶんちゃんしまなみ球場: look({
    depth: 18, lights: lights(6, 'POLE', C.brown), board: board('SLAB', C.boardGreen, 22), backdrop: ['TREES', 'HILLS'], crowd: 0.45, wall: C.concrete,
    seats: [C.deepGreen, C.green], outfield: 'BENCH', outerSeats: 0x4f8a63, outDepth: 12, reach: 200, scenery: [{ k: 'WOODS', from: -100, to: 100 }],
  }),
  山口マツダ西京きずなスタジアム: look({
    seats: [C.sky], depth: 17, reach: 62, roof: roof('ARC', C.concrete, 16), lights: lights(6, 'POLE', C.dark), backdrop: ['TREES', 'HILLS'],
    source: 'OUTSIDE', wall: C.concrete, outDepth: 21,
  }),
  ユーピーアールスタジアム: look({
    depth: 17, reach: 62, roof: roof('ARC', C.white, 20), lights: lights(6, 'POLE', C.gray), backdrop: ['TREES'], source: 'OUTSIDE', wall: C.white,
    seats: [C.blue, C.white],
  }),
  むつみスタジアム: look({
    seats: [C.green, C.mint], depth: 15, reach: 60, lights: lights(6, 'TWIN', C.gray), board: board('SLAB', C.boardGreen, 22),
    backdrop: ['TREES', 'HILLS'], outDepth: 26,
  }),
  オロナミンC球場: look({
    seats: [C.orange, C.green], depth: 18, reach: 66, lights: lights(6, 'LATTICE', C.dark), board: board('SLAB', 0x2f6f66, 24),
    backdrop: ['TREES', 'HILLS'], crowd: 0.35, tier: { d: 10, step: 1.6 },
  }),
  レクザムスタジアム: look({
    outerSeats: C.orange, depth: 22, reach: 88, roof: roof('TRUSS', C.dark, 46), lights: lights(6, 'TWIN', C.redPole),
    board: board('SLAB', C.boardBlack, 24), backdrop: ['TREES', 'HILLS'], crowd: 0.35, wall: C.brown, seats: [C.deepGreen, C.green, C.orange],
    outDepth: 26, backstop: PAD_BAND,
  }),
  レクザムボールパーク丸亀: look({
    seats: [C.sky], depth: 16, reach: 58, roof: roof('WAVE', C.white, 26), lights: lights(6, 'POLE', C.white), board: board('SLAB', C.boardBlack, 20),
    backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', outfield: 'BENCH', outerSeats: C.gray, outDepth: 13,
    scenery: [{ k: 'WATER', from: -80, to: -20, near: 40, far: 120 }],
  }),
  坊っちゃんスタジアム: look({
    seats: [C.sky, C.blue], depth: 25, reach: 200, outfield: 'STAND', roof: roof('FLAT', C.white, 30), lights: lights(6, 'POLE', C.gray),
    board: board('WIDE', C.boardNavy, 34), backdrop: ['CITY', 'MOUNTAINS'], crowd: 0.4, backstop: PAD_BAND, tier: { d: 14, step: 2.4 },
  }),
  マドンナスタジアム: look({
    seats: [C.sky], depth: 12, reach: 44, roof: roof('ARC', C.white, 10), lights: lights(6, 'POLE', C.brown), board: board('SLAB', C.boardNavy, 20), backdrop: ['TREES', 'HILLS'], crowd: 0.2, wall: C.white,
  }),
  高知県立春野運動公園野球場: look({
    seats: [C.green, 0x4c9a5c], depth: 21, reach: 74, lights: undefined, board: board('SLAB', C.boardBlack, 22), backdrop: ['TREES', 'HILLS'],
    roof: roof('FLAT', C.white, 40), scenery: [{ k: 'WOODS', from: -100, to: 100 }],
  }),
  高知市野球場: look({
    seats: [C.mint], depth: 12, reach: 54, lights: lights(4, 'POLE', C.green), board: board('SLAB', C.boardBlack, 22), backdrop: ['HILLS', 'CITY'],
  }),
  // --- 九州・沖縄 ---
  北九州市民球場: look({
    seats: [C.coral, C.gray], outerSeats: 0x5d6468, depth: 20, reach: 200, lights: lights(6, 'LATTICE', C.steel),
    board: board('CLOCK_TOWER', C.boardBlack, 22), backdrop: ['CITY', 'HILLS'], crowd: 0.35, wall: C.sky, outfield: 'BENCH', outDepth: 13,
  }),
  春日公園野球場: look({
    seats: [C.sky], depth: 16, reach: 60, lights: lights(6, 'POLE', C.redPole), backdrop: ['TREES'], source: 'OUTSIDE', wall: C.concrete,
  }),
  さがみどりの森球場: look({
    seats: [C.green], depth: 19, reach: 66, roof: roof('TRUSS', 0x35523f, 28), lights: lights(6, 'POLE', C.dark), backdrop: ['TREES'], source: 'OUTSIDE', wall: C.beige,
  }),
  鳥栖市民球場: look({
    seats: [C.blue], depth: 12, reach: 48, lights: lights(6, 'POLE', C.gray), board: board('SLAB', C.boardGreen, 18), backdrop: ['TREES', 'HILLS'],
    crowd: 0.2, wall: C.white, outDepth: 9,
  }),
  '長崎ビッグNスタジアム': look({
    seats: [C.sky, C.blue], depth: 22, reach: 86, roof: roof('TRUSS', C.white, 24), lights: lights(6, 'LATTICE', C.steel),
    board: board('WIDE', C.boardBlack, 28), backdrop: ['CITY', 'HILLS'], crowd: 0.4, wall: 0xa9705a,
    scenery: [{ k: 'WATER', from: -110, to: -60, near: 26, far: 60 }, { k: 'RAIL', deg: -85, dist: 72, color: 0xdfe4e8, deck: 9 }], backstop: PAD_BAND,
  }),
  佐世保市総合グラウンド野球場: look({ seats: [C.blue], depth: 15, reach: 56, lights: lights(6, 'POLE', C.dark), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.white }),
  リブワーク藤崎台球場: look({
    depth: 20, reach: 72, lights: lights(6, 'LATTICE', C.white), backdrop: ['TREES'], crowd: 0.45, wall: C.gray, seats: [C.blue, C.green, C.orange],
    outDepth: 19, board: { shape: 'WIDE', color: 0x2f3b3f, width: 27, deg: 7 }, roof: roof('FLAT', 0x5d7a6a, 14),
    scenery: [{ k: 'BIG_TREES', from: -32, to: 3, dist: 25, n: 6, r: 14 }, { k: 'WOODS', from: -100, to: 100 }], facade: 'PANEL',
  }),
  県南運動公園野球場: look({ seats: [C.sky], depth: 13, reach: 54, backdrop: ['TREES'], source: 'AERIAL' }),
  別大興産スタジアム: look({
    seats: [C.blue], depth: 17, reach: 62, roof: roof('FLAT', C.concrete, 16), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.concrete,
  }),
  臼杵市民球場: look({
    seats: [C.gray], depth: 11, reach: 44, backdrop: ['TREES', 'HILLS'], source: 'NONE', crowd: 0.18, backstop: LOW_WALL,
  }),
  ひなたサンマリンスタジアム宮崎: look({
    seats: [C.sky, C.blue], depth: 24, roof: roof('ARC', 0x8fa3b3, 48), lights: lights(6, 'FAN', C.white), board: board('TOP_HEAVY', 0x1f3a34, 32),
    backdrop: ['TREES', 'MOUNTAINS'], crowd: 0.45, reach: 200, outfield: 'STAND', outDepth: 20, backstop: PAD_BAND,
    scenery: [{ k: 'PALMS', from: -100, to: 100, dist: 30, n: 34 }, { k: 'WATER', from: 60, to: 130, near: 160 }],
  }),
  ひなたアイビースタジアム: look({
    seats: [C.orange, C.red], depth: 16, reach: 60, lights: lights(6, 'POLE', C.white), board: board('SLAB', C.boardNavy, 22),
    backdrop: ['TREES', 'HILLS'], facade: 'IVY', wall: 0xa9a294, scenery: [{ k: 'PALMS', from: -80, to: 80, dist: 28, n: 16 }],
  }),
  平和リース球場: look({
    seats: [C.coral, C.pink], depth: 20, reach: 78, lights: lights(6, 'LATTICE', C.dark), board: board('SLAB', 0x2f4a4a, 26), source: 'OUTSIDE',
    outDepth: 14, backdrop: ['TREES', 'CITY', 'MOUNTAINS'],
  }),
  鴨池市民球場: look({ seats: [C.sky], depth: 12, reach: 48, roof: roof('FLAT', C.dark, 10), lights: undefined, backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.beige }),
  沖縄セルラースタジアム那覇: look({
    seats: [C.sky, C.blue], depth: 23, reach: 82, roof: roof('ARC', C.white, 36), lights: lights(6, 'LATTICE', C.white),
    board: board('TOP_HEAVY', 0xb9c2c6, 26), backdrop: ['TREES', 'CITY'], crowd: 0.4, wall: C.white, backstop: PAD_BAND,
    scenery: [{ k: 'PALMS', from: -80, to: 80, dist: 28, n: 18 }],
  }),
  コザしんきんスタジアム: look({
    seats: [C.orange, C.sky], depth: 20, reach: 74, lights: lights(6, 'POLE', C.white), backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.white,
    roof: roof('ARC', C.white, 30), scenery: [{ k: 'PALMS', from: -80, to: 80, dist: 28, n: 14 }],
  }),
};

const withBackstop = (name: string, l: StadiumLook, fence: number): StadiumLook => ({ ...l, backstop: backstopFor(name, l.backstop, fence) });

export const STADIUM_LOOKS: Record<string, StadiumLook> = {
  ...Object.fromEntries(Object.entries(MAIN_LOOKS).map(([name, l]) => [name, withBackstop(name, l, 0)])),
  ...Object.fromEntries(VENUES.map((v) => [v.spec.name, withBackstop(v.spec.name, v.look, v.spec.fenceColor ?? 0)])),
};

const PRACTICE_A = withBackstop('練習A', look({ seats: [C.sky], depth: 12, reach: 48, lights: lights(4, 'POLE', C.gray), backdrop: ['TREES', 'HILLS'], crowd: 0.12, source: 'NONE' }), 0);
const PRACTICE_B = withBackstop('練習B', look({ seats: [C.green], depth: 11, reach: 42, lights: undefined, board: board('SLAB', C.boardGreen, 16), backdrop: ['TREES', 'CITY'], crowd: 0.1, source: 'NONE' }), 0);

/** 外観データ。学校の球場とレア球場は従来の作りのままなので null */
export function getStadiumLook(spec: StadiumSpec): StadiumLook | null {
  if (spec.isSchoolGround || spec.kind === 'RARE') return null;
  const own = STADIUM_LOOKS[spec.name];
  if (own) return own;
  if (spec.kind === 'PRACTICE') return spec.foulLine < 88 ? PRACTICE_B : PRACTICE_A;
  return BASE;
}
