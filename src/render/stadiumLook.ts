import { isParkKind, parkOf } from './mlb';
import { RARE_LOOKS } from './stadiumRare';
import type { StadiumSpec } from './stadium';
import { closeSlits, 
  BASE, beside, board, C, lights, look, LOW_WALL, PAD_BAND, PRO_PAD, roof, type StadiumLook,
} from './stadiumLookKit';
import { backstopFor } from './stadiumBackstops';
import { lightsFor } from './stadiumLights';
import { withBoard } from './stadiumBoards';
import { PLANS } from './stadiumPlans';
import { REGIONAL_PLANS } from './stadiumPlansRegional';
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
    reach: 200, outfield: 'STAND', lights: lights(6, 'LATTICE', 0xe6e8e6), backdrop: [], seats: [0x1a5143, 0x1c5647, 0x1f5b4c],
    // 寸法は航空写真の実測。外野席は奥行き40mで、ほかの球場の約2倍。アルプスはポールを少し越えた所まで続く
    outerSeats: 0x37665a, depth: 46, rake: [0.32, 0.42, 20], alps: { from: 65, slope: 0.36, color: 0x3a5c52, wrap: 0.055 }, outDepth: 40, outSlope: 0.35,
    // 銀傘・看板の列・照明塔・得点板のまわりは、stadiumKoshien.ts が作る
    outline: [
      [0, 160], [15, 160], [30, 159], [38, 156], [45, 148], [50, 141], [53, 137], [55.8, 139.7], [77.2, 99.3], [95, 86], [109.5, 78], [125, 69], [140, 65], [155, 61], [168, 59.5], [180, 59],
      [192, 59.5], [205, 61], [220, 65], [235, 69], [250.5, 78], [265, 86], [282.8, 99.3], [304.2, 139.7], [307, 137], [310, 141], [315, 148], [322, 156], [330, 159], [345, 160],
    ],
    ridge: { from: 95, to: 212, h: [16, 42] },
    scenery: [
      // 本塁の後ろをかすめる阪神高速と国道43号、その向こうの阪神電車
      { k: 'VIADUCT', pts: [[-435, 135], [-7, -100], [295, -343]], w: 32, deck: 11, stripes: [0x3f6fae, 0x35a39a] },
      { k: 'VIADUCT', pts: [[-445, -4], [-237, -179], [-142, -247], [-39, -301], [60, -345]], w: 11, deck: 7, rail: true },
      // 三塁側の甲子園筋と、外野席の後ろの通り
      { k: 'ROAD', pts: [[-20, 330], [-71, 199], [-136, 104], [-159, 22], [-174, -62], [-190, -200]], w: 26, trees: true },
      { k: 'ROAD', pts: [[-74, 190], [-40, 180], [0, 180], [45, 174], [88, 158], [190, 118]], w: 11 },
      // 高速をくぐって駅前広場へ続くれんがの道と、一塁側の広場
      { k: 'ROAD', pts: [[-72, -118], [-94, -146], [-106, -178], [-124, -206]], w: 30, kind: 'PLAZA', color: 0xc08c7b },
      { k: 'ROAD', pts: [[113, 22], [114, -34]], w: 32, kind: 'PLAZA', color: 0xc08c7b },
      { k: 'BIG_TREES', from: -15, to: 40, dist: 50, n: 20, r: 3.6 },
      { k: 'BIG_TREES', from: 47, to: 60, dist: 58, n: 12, r: 5 },
      { k: 'BIG_TREES', from: 118, to: 140, dist: 66, n: 14, r: 4.6 },
      // 甲子園プラス、ららぽーと、マンション
      { k: 'BUILDING', deg: -5, dist: 0, r: 226, w: 36, d: 56, h: 15, color: 0x8d8f8c },
      { k: 'BUILDING', deg: -28, dist: 0, r: 356, w: 110, d: 130, h: 20, color: 0xd9d3c6 },
      { k: 'BUILDING', deg: 18, dist: 0, r: 215, w: 90, d: 14, h: 17, color: 0xcfc7b8 },
      { k: 'BUILDING', deg: 8, dist: 0, r: 268, w: 15, d: 15, h: 40, color: 0xcdb898 },
      { k: 'BUILDING', deg: -52, dist: 0, r: 330, w: 40, d: 14, h: 32, color: 0xd8d4ca },
      { k: 'BUILDING', deg: 41, dist: 0, r: 320, w: 60, d: 14, h: 26, color: 0xd6d0c2 },
      // 三塁側の白い建物、一塁側の室内練習場とクラブハウス
      { k: 'BUILDING', deg: -84, dist: 0, r: 130, w: 60, d: 26, h: 9, color: 0xeeeeea, plain: true },
      { k: 'BUILDING', deg: 95, dist: 0, r: 164, w: 72, d: 74, h: 12, color: 0xb9bab6, top: 'HIP', plain: true },
      { k: 'BUILDING', deg: 76, dist: 0, r: 168, w: 34, d: 42, h: 10, color: 0xc9c4ba },
      // 駅前：コロワ甲子園と甲子園駅
      { k: 'BUILDING', deg: -176, dist: 0, r: 222, w: 95, d: 80, h: 24, color: 0xcfcabd },
      { k: 'BUILDING', deg: -145, dist: 0, r: 280, w: 62, d: 30, h: 13, color: 0xdfe3e4, top: 'ARCH', plain: true },
      { k: 'BUILDING', deg: -119, dist: 0, r: 256, w: 40, d: 22, h: 24, color: 0xc7c4bc },
      { k: 'TOWN', r: 430, yaw: 26 },
    ],
    board: { shape: 'KOSHIEN', color: C.boardBlack, width: 31, back: 34 }, backstop: { h: 1.2, windows: 'SPEAKER', pad: true, seen: true }, facade: 'IVY',
    wall: 0xb8926a, crowd: 0.95,
  }),
  明治神宮野球場: look({
    reach: 200, outfield: 'STAND', lights: lights(6, 'LATTICE', C.white), backdrop: ['TREES', 'CITY'], crowd: 0.5, seats: [C.blue, 0x4a86cf],
    outerSeats: 0x3a74c2, depth: 25, tier: { d: 15, step: 2.6 }, outDepth: 24, roof: { kind: 'FLAT', color: C.white, reach: 0, inner: 0.62 },
    board: { shape: 'JINGU', color: 0x14171a, width: 30, back: 12 }, backstop: { h: 2.2, windows: 'LONG', color: 0x2350a0, low: { h: 0.82, color: 0x1f4c9c }, frame: 0x1b3f80, pad: true, seen: true }, facade: 'ARCH',
    wall: 0xa5765f, scenery: [{ k: 'WOODS', from: -100, to: 100 }],
  }),
  旭川スタルヒン球場: look({
    depth: 18, reach: 62, lights: lights(6, 'POLE', C.gray), board: board('SLAB', C.boardBlack, 20),
    backdrop: ['TREES', 'MOUNTAINS'], seats: [C.gray, C.pink], outDepth: 23,
  }),
  // --- 北海道・東北 ---
  エスコンフィールドHOKKAIDO: look({
    seats: [0x23272c, 0x30363c], depth: 26, reach: 200, outfield: 'STAND', roof: roof('FLAT', 0x24282d, 80), lights: undefined,
    board: { ...board('WIDE', C.boardBlack, 48), twin: { deg: 50, dist: 118, y: 21 } }, outDepth: 13, outTiers: [
      { from: 13, to: 40, d: 13, up: 3, depth: 5, slope: 0.6, color: 0x2b3137, fascia: 0x4a4f54 }, { from: 13, to: 40, d: 18, up: 3.2, depth: 8, slope: 0.68, color: 0x2b3137, fascia: 0x4a4f54 },
    ], backdrop: ['GLASS_HALL', 'TREES'], crowd: 0.55, wall: 0x6a4a3e, backstop: PRO_PAD, tier: { d: 14, step: 3 },
    facade: 'BRICK',
  }),
  札幌市円山球場: look({
    depth: 15, reach: 74, lights: undefined, backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: 0xd9cfae,
    seats: [0x7f9183], outDepth: 6, board: board('SLAB', C.boardBlack, 22), scenery: [{ k: 'WOODS', from: -140, to: 140, near: 3 }],
  }),
  弘前市運動公園はるか夢球場: look({
    depth: 20, reach: 62, roof: roof('TRUSS', 0x6b7278, 24), lights: lights(6, 'POLE', C.gray), board: board('WIDE', C.boardBlack, 28),
    backdrop: ['TREES', 'MOUNTAINS'], wall: 0x6b3f3a, seats: [0x9c2f35, C.green], facade: 'BRICK', outDepth: 16, source: 'INSIDE',
  }),
  青森県営野球場: look({
    depth: 12, reach: 62, lights: lights(4, 'POLE', C.dark), backdrop: ['TREES'], crowd: 0.22,
    seats: [C.beige], outDepth: 14, sideSeats: { left: [C.green] }, ...beside(1, [18, 10.6, 0x2f7d74], [C.boardGreen, 24], { gap: 4 }),
  }),
  きたぎんボールパーク: look({
    seats: [C.navy, 0x3b4a6b], depth: 20, reach: 62, berm: C.dryGrass, roof: roof('TRUSS', C.white, 22), lights: lights(6, 'POLE', C.dark),
    board: board('TOP_HEAVY', C.boardNavy, 26), backdrop: ['MOUNTAINS'], crowd: 0.45, wall: 0x5a4250, backstop: PAD_BAND,
  }),
  花巻球場: look({
    seats: [C.white, C.beige], depth: 15, reach: 60, lights: lights(6, 'LATTICE', C.gray), backdrop: ['TREES', 'MOUNTAINS'], source: 'OUTSIDE', wall: 0xa5573f,
    facade: 'BRICK', outDepth: 14,
  }),
  こまちスタジアム: look({
    seats: [C.white, C.blue], depth: 22, reach: 80, board: board('TOP_HEAVY', C.boardBlack, 26), backdrop: ['TREES'], wall: C.white,
    roof: { kind: 'ARC', color: 0xf1f3f3, reach: 44, inner: 0.18 }, lights: lights(4, 'TWIN', C.white), outDepth: 24, sideSeats: { left: [C.yellow, C.white], right: [C.coral, C.white] },
  }),
  さきがけ八橋球場: look({
    seats: [C.white], depth: 11, reach: 58, lights: undefined, board: board('SLAB', C.boardGreen, 18), backdrop: ['TREES'], wall: C.white, outDepth: 10, sideSeats: { left: [C.aqua] },
  }),
  ヤマリョースタジアム山形: look({
    seats: [0x6fa59a], depth: 17, reach: 80, lights: lights(6, 'POLE', C.redPole), board: board('SLAB', C.boardGreen, 24),
    backdrop: ['TREES', 'MOUNTAINS'], crowd: 0.4, outDepth: 20, sideSeats: { left: [C.sky] },
  }),
  鶴岡ドリームスタジアム: look({
    seats: [C.gray], depth: 11, reach: 40, lights: undefined, board: board('SLAB', C.boardBlue, 18), backdrop: ['TREES', 'MOUNTAINS'], crowd: 0.2,
    roof: roof('FLAT', C.white, 34), sideSeats: { left: [C.gray, C.white] },
  }),
  楽天モバイルパーク宮城: look({
    depth: 24, reach: 200, outfield: 'STAND', roof: roof('FLAT', C.white, 16), lights: lights(6, 'LATTICE', C.gray),
    board: board('TOWER', C.boardBlack, 20), backdrop: ['TREES', 'CITY'], crowd: 0.5, seats: [0x7a1f2b, 0x9c2f3c, C.pink], backstop: PRO_PAD,
    tier: { d: 14, step: 2.6 }, outDepth: [14, 20], scenery: [{ k: 'WHEEL', deg: -32, dist: 34 }],
  }),
  仙台市民球場: look({ seats: [C.white, C.gray], depth: 14, reach: 56, backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.concrete, outDepth: 14 }),
  ヨークいわきスタジアム: look({
    depth: 17, reach: 62, lights: lights(6, 'TWIN', C.gray), board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES', 'HILLS'],
    seats: [C.blue, C.orange], outDepth: 26,
  }),
  福島県営あづま球場: look({
    depth: 20, reach: 66, roof: roof('ARC', C.concrete, 18), lights: lights(6, 'POLE', C.gray), board: board('TOP_HEAVY', 0x5a8f9c, 28),
    backdrop: ['TREES', 'MOUNTAINS'], wall: C.concrete, seats: [C.coral], outDepth: 19,
    scenery: [{ k: 'WOODS', from: -100, to: 100 }], sideSeats: { left: [C.sky] },
  }),
  // --- 関東・東京 ---
  ノーブルホームスタジアム水戸: look({
    seats: [C.coral, C.coral, C.sky], depth: 20, reach: 72, roof: roof('ARC', 0x6e6660, 30), lights: lights(6, 'POLE', C.redPole),
    board: board('SLAB', C.boardBlue, 24), backdrop: ['TREES'], wall: C.dark,
  }),
  'J:COMスタジアム土浦': look({
    seats: [0x4a5666, C.dark], outerSeats: C.sky, depth: 16, reach: 66, lights: lights(6, 'POLE', C.brown),
    backdrop: ['TREES', 'CITY'], wall: C.concrete, scenery: [{ k: 'WATER', from: -100, to: 10, near: 70 }], outDepth: 8, ...beside(-1, [18, 10.1, 0x25503f], [C.boardBlack, 24], { gap: 5, low: 1.4 }),
  }),
  エイジェックスタジアム: look({
    seats: [C.coral, C.gray], depth: 18, reach: 200, lights: lights(6, 'POLE', C.gray),
    board: board('SLAB', C.boardGreen, 24), backdrop: ['TREES'], wall: C.beige, outfield: 'BENCH', outDepth: 7, sideSeats: { left: [C.gray] }, outerSeats: C.concrete,
  }),
  清原球場: look({
    depth: 18, reach: 84, lights: lights(6, 'POLE', C.redPole), backdrop: ['TREES'], source: 'AERIAL', wall: C.concrete,
    seats: [0xb58f8a, 0x7f8fa8], facade: 'ARCH', outDepth: 10, sideSeats: { left: [0x7f8fb0] }, outBand: { to: 36, up: 1.2, h: 2.2 },
  }),
  上毛新聞敷島球場: look({
    seats: [C.navy], depth: 19, reach: 200, lights: lights(6, 'POLE', C.white), board: board('SLAB', C.boardNavy, 22), backdrop: ['TREES', 'MOUNTAINS'], outfield: 'BENCH', outDepth: 18, sideSeats: { left: [C.navy, C.mint] }, outerSeats: 0x5a5f66, roof: roof('FLAT', C.white, 34),
  }),
  高崎市城南球場: look({
    seats: [C.coral], depth: 11, reach: 48, lights: lights(6, 'POLE', C.redPole), backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.concrete,
    outfield: 'NONE', sideSeats: { left: [C.sky] }, scenery: [{ k: 'NET', from: -60, to: 60, h: 12, color: C.green }],
  }),
  埼玉県営大宮公園野球場: look({
    depth: 20, reach: 84, lights: lights(6, 'TWIN', C.dark), board: board('WIDE', C.boardBlack, 26), backdrop: ['TREES', 'CITY'],
    crowd: 0.35, seats: [C.coral, C.white], outDepth: [11, 9], scenery: [{ k: 'WOODS', from: -100, to: 100 }], sideSeats: { left: [C.white], right: [C.sky] },
  }),
  上尾市民球場: look({
    seats: [C.sky], depth: 13, reach: 72, lights: lights(6, 'POLE', C.brown), board: board('TRAPEZOID', C.boardGreen, 24), backdrop: ['TREES'],
    crowd: 0.22, outDepth: 9,
  }),
  ZOZOマリンスタジアム: look({
    seats: [0x2c5f9e, 0x24497c, 0x3b6ea8], depth: 26, reach: 200, outfield: 'STAND', lights: lights(8, 'POLE', C.white), roof: { kind: 'FLAT', color: 0xeef1f1, reach: 92, inner: 0.72 }, outRoof: { color: 0xeef1f1 }, board: board('WIDE', C.boardBlack, 34),
    backdrop: ['CITY'], crowd: 0.45, backstop: PRO_PAD, tier: { d: 14, step: 3 }, facade: 'ARCH', wall: 0xe3e6e6, outDepth: 19,
    scenery: [{ k: 'WATER', from: 60, to: 180, near: 90 }, { k: 'PALMS', from: -70, to: 70, dist: 40, n: 16 }],
  }),
  ゼットエーボールパーク: look({
    seats: [C.sky], depth: 16, reach: 60, roof: roof('WAVE', C.white, 24), lights: lights(6, 'POLE', C.brown), board: board('TRAPEZOID', C.boardBlue, 24), backdrop: ['TREES'],
  }),
  スリーボンドスタジアム八王子: look({
    seats: [C.coral], depth: 13, reach: 56, lights: lights(6, 'POLE', C.brown), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.concrete,
    outDepth: 16, scenery: [{ k: 'WOODS', from: -110, to: 110 }], sideSeats: { left: [C.gray, C.sky] },
  }),
  横浜スタジアム: look({
    seats: [C.blue, 0x1f57b0], depth: 26, reach: 200, outfield: 'STAND', lights: lights(6, 'FAN', C.white), board: board('WIDE', C.boardBlack, 34),
    backdrop: ['TREES', 'CITY'], crowd: 0.55, tier: { d: 15, step: 4.2 }, backstop: PRO_PAD, outDepth: 20,
    // 両ポールの上にまたがる、急な増設席（ウィング席）
    outTiers: [{ from: 27, to: 45, d: 20, up: 3.4, depth: 12, slope: 0.82, color: 0x2a62b5, fascia: 0xd6dade }], facade: 'ARCH', wall: 0xd8d5cc,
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
    seats: [0x59606b, 0x4f5663], outerSeats: 0x4a4f57, depth: 25, reach: 200, outfield: 'STAND', outDepth: 26, roof: roof('ARC', C.white, 46), lights: lights(6, 'POLE', C.dark),
    board: board('TOP_HEAVY', C.boardBlack, 30), backdrop: ['TREES'], crowd: 0.35, wall: C.white, backstop: PAD_BAND,
    tier: { d: 13, step: 2.2 }, scenery: [{ k: 'WATER', from: -60, to: 40, near: 90, far: 260 }],
  }),
  三条パール金属スタジアム: look({
    seats: [C.teal], depth: 16, reach: 60, lights: lights(6, 'POLE', C.dark), board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES', 'HILLS'], sideSeats: { left: [C.orange] },
  }),
  セキスイハイム松本スタジアム: look({
    seats: [C.coral, C.gray], depth: 19, reach: 80, roof: roof('ARC', C.white, 4), lights: lights(6, 'POLE', C.gray), backdrop: ['TREES', 'MOUNTAINS'], source: 'OUTSIDE', wall: C.white, outDepth: 20,
  }),
  長野オリンピックスタジアム: look({
    depth: 25, reach: 92, berm: C.dryGrass, lights: lights(6, 'POLE', C.gray), board: board('TOP_HEAVY', 0x2c4238, 36),
    backdrop: ['TREES', 'MOUNTAINS'], seats: [C.white, 0xe7dfe4], backstop: PAD_BAND, wall: 0xe8dfe2,
  }),
  '富山市民球場アルペンスタジアム': look({
    depth: 22, reach: 84, lights: lights(6, 'TWIN', C.dark), board: board('TOP_HEAVY', 0x35304a, 26), backdrop: ['TREES', 'MOUNTAINS'],
    crowd: 0.4, wall: C.white, seats: [C.coral, 0x8b97a6], outDepth: 20, backstop: PAD_BAND,
  }),
  高岡市営城光寺野球場: look({
    seats: [C.orange], depth: 12, reach: 52, lights: undefined, backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.beige, outDepth: 11, sideSeats: { left: [C.aqua] }, ...beside(1, [20, 9.6, 0x26513f], [C.boardGreen, 18], { gap: 2 }),
  }),
  石川県立野球場: look({
    seats: [C.aqua], depth: 17, reach: 200, lights: lights(6, 'FAN', C.dark), board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES'], crowd: 0.25, outfield: 'BENCH', outDepth: 11, sideSeats: { left: [C.coral, C.blue] }, outerSeats: 0x8f8c88,
  }),
  弁慶スタジアム: look({
    seats: [C.blue], depth: 16, reach: 58, roof: roof('TRUSS', C.white, 24), backdrop: ['TREES'], source: 'OUTSIDE', wall: C.concrete,
    berm: 0x5f9148, outDepth: 12,
  }),
  'セーレン・ドリームスタジアム': look({
    depth: 20, reach: 70, lights: lights(6, 'TWIN', C.dark), board: board('STEPPED', C.boardNavy, 24), backdrop: ['TREES', 'HILLS'],
    seats: [C.sky, C.mint], outDepth: 22,
  }),
  敦賀市総合運動公園野球場: look({
    seats: [C.blue], depth: 12, reach: 48, lights: lights(6, 'POLE', C.dark), board: board('SLAB', 0x33291f, 18), backdrop: ['TREES', 'MOUNTAINS'], crowd: 0.2, wall: C.white,
  }),
  静岡草薙球場: look({
    depth: 21, roof: roof('FLAT', 0xa9c3d2, 6), lights: lights(6, 'POLE', C.gray), board: board('WIDE', C.boardBlack, 28), backdrop: ['CITY', 'FUJI'],
    crowd: 0.6, seats: [C.orange], outfield: 'BENCH', outerSeats: 0x9b9384, outDepth: 24, reach: 200, backstop: PAD_BAND, sideSeats: { left: [C.sky] },
  }),
  浜松球場: look({
    seats: [C.green], depth: 19, lights: lights(6, 'LATTICE', C.white), board: board('SLAB', 0x33211d, 24), backdrop: ['TREES'], crowd: 0.55,
    outfield: 'BERM', reach: 84, outDepth: 26, sideSeats: { left: [C.orange] },
  }),
  岡崎レッドダイヤモンドスタジアム: look({
    seats: [C.aqua, C.sky], depth: 18, reach: 64, roof: roof('FLAT', 0xb5d0dc, 10), lights: lights(6, 'FAN', C.redPole),
    board: board('SLAB', C.boardNavy, 20), backdrop: ['TREES'], wall: C.white, outDepth: 15,
  }),
  熱田愛知時計120スタジアム: look({
    seats: [C.sky], depth: 12, reach: 52, lights: lights(4, 'POLE', C.white), backdrop: ['TREES', 'CITY'], crowd: 0.18, outDepth: 8, sideSeats: { left: [C.orange] },
  }),
  ぎふしん長良川球場: look({
    depth: 21, reach: 200, lights: lights(6, 'TWIN', C.brown), board: board('WIDE', C.boardBlack, 28), backdrop: ['CITY', 'HILLS'], wall: C.concrete,
    seats: [0x2f8f86, C.orange], outfield: 'BENCH', outerSeats: 0xcfcdc4, outDepth: 18, outRoof: { color: 0xe9ebea }, roof: { kind: 'FLAT', color: 0xe9ebea, reach: 80, inner: 0.74 }, sideSeats: { left: [0x63b5ae] },
  }),
  大垣市営北公園野球場: look({ seats: [C.coral, C.blue], depth: 14, reach: 78, lights: lights(6, 'POLE', C.dark), backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.concrete, outDepth: 6, sideSeats: { left: [C.coral] } }),
  津球場公園内野球場: look({
    seats: [C.sky], depth: 13, lights: lights(6, 'LATTICE', C.steel), board: board('STEPPED', 0x215a3e, 22), backdrop: ['TREES', 'CITY'], crowd: 0.2,
    outfield: 'BENCH', outerSeats: C.gray, outDepth: 7, reach: 200, sideSeats: { left: [C.white] },
  }),
  四日市市営霞ヶ浦第一野球場: look({ seats: [C.coral], depth: 14, reach: 56, backdrop: ['TREES'], source: 'NONE', outDepth: 8, sideSeats: { left: [C.sky] } }),
  // --- 近畿 ---
  マイネットスタジアム皇子山: look({
    seats: [C.sky], depth: 20, reach: 74, roof: roof('WAVE', C.white, 24), lights: lights(6, 'LATTICE', C.gray),
    board: board('SLAB', C.boardBlack, 22), backdrop: ['TREES', 'HILLS'], outDepth: 8, scenery: [{ k: 'WATER', from: 60, to: 150, near: 120 }],
  }),
  オセアンBC彦根球場: look({
    seats: [C.sky, C.gray], depth: 16, reach: 58, lights: lights(6, 'POLE', C.dark), backdrop: ['TREES', 'MOUNTAINS'], source: 'OUTSIDE', wall: C.concrete, outDepth: 11, sideSeats: { left: [C.gray] }, ...beside(1, [18, 10.1, 0x2f6d63], [C.boardGreen, 22], { gap: 3 }),
  }),
  わかさスタジアム京都: look({
    outerSeats: C.orange, depth: 21, lights: lights(6, 'LATTICE', C.steel), board: board('WIDE', 0x20483a, 32), backdrop: ['TREES', 'HILLS'],
    crowd: 0.4, seats: [0x8a83a0], outfield: 'BERM', reach: 84, outDepth: 17,
    scenery: [{ k: 'BIG_TREES', from: -34, to: 34, dist: 15, n: 8, r: 4 }], sideSeats: { left: [0xa96f68, 0xc9b98a] },
  }),
  太陽が丘球場: look({ seats: [C.green], depth: 13, reach: 54, backdrop: ['TREES', 'HILLS'], source: 'INSIDE', scenery: [{ k: 'HILL', deg: -44, dist: 24, r: 52, h: 14, color: 0xa3a05c }, { k: 'WOODS', from: -40, to: 60, near: 6 }, { k: 'PYLON', deg: -4, dist: 90, h: 40 }], ...beside(-1, [18, 9.6, 0x1b1f21], [C.boardBlack, 19], { gap: 1.4, low: 1.2 }) }),
  大阪シティ信用金庫スタジアム: look({
    seats: [C.navy, C.sky], depth: 19, reach: 78, lights: lights(6, 'FAN', C.white), board: board('WIDE', C.boardBlack, 28), backdrop: ['TREES'],
    crowd: 0.4, outDepth: 8, scenery: [{ k: 'WATER', from: -120, to: 60, near: 130 }],
  }),
  南港中央野球場: look({
    seats: [C.red], depth: 16, reach: 62, lights: lights(6, 'POLE', C.dark),
    board: board('SLAB', C.boardBlack, 20), backdrop: ['TREES', 'CITY'], scenery: [{ k: 'RAIL', deg: 90, dist: 45, color: 0x3aa06a, deck: 11 }], outDepth: 12, sideSeats: { left: [C.gray] },
  }),
  ほっともっとフィールド神戸: look({
    seats: [C.green, C.deepGreen], depth: 25, reach: 200, outfield: 'STAND', roof: roof('FLAT', C.white, 18), lights: lights(6, 'TWIN', C.dark),
    board: board('WIDE', C.boardBlack, 34), backdrop: ['TREES', 'HILLS'], crowd: 0.45, outerSeats: C.green, outDepth: 21, backstop: PRO_PAD,
    tier: { d: 15, step: 2.4 }, scenery: [{ k: 'WOODS', from: -100, to: 100 }],
  }),
  明石トーカロ球場: look({
    seats: [C.sky], depth: 17, reach: 74, lights: undefined, board: board('SLAB', C.boardNavy, 24), backdrop: ['TREES', 'CITY'], crowd: 0.45,
    scenery: [{ k: 'BUILDING', deg: -9, dist: 90, w: 26, h: 24, color: 0x8a5a4c }, { k: 'BUILDING', deg: 2, dist: 100, w: 40, h: 22, color: 0xcfd2d2 }, { k: 'BUILDING', deg: 17, dist: 95, w: 46, h: 19, color: 0xe2e2dc }, { k: 'CASTLE', deg: -58, dist: 62 }, { k: 'CASTLE', deg: -28, dist: 82 }, { k: 'WATER', from: -80, to: -40, near: 26, far: 52 }, { k: 'WOODS', from: -100, to: 100, near: 12 }], outDepth: 8, sideSeats: { left: [C.coral] },
  }),
  さとやくスタジアム: look({
    seats: [C.blue], depth: 16, reach: 60, roof: roof('FLAT', C.white, 12), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.white,
    outDepth: 8,
  }),
  大和郡山市営球場: look({
    seats: [0xa87f70], depth: 11, reach: 46, lights: lights(4, 'POLE', C.gray), backdrop: ['TREES', 'CITY'], source: 'AERIAL', crowd: 0.2,
    backstop: LOW_WALL, outDepth: 9,
  }),
  紀三井寺公園野球場: look({
    seats: [C.mint, C.white], depth: 17, reach: 70, lights: lights(6, 'POLE', C.gray), backdrop: ['TREES', 'HILLS'], wall: C.white, outDepth: 12, sideSeats: { left: [C.mint, C.white] }, scenery: [{ k: 'HILL', deg: -34, dist: 60, r: 84, h: 34, color: 0x47703c, trees: true }], ...beside(1, [20, 10.1, 0x1f5f45], [C.boardBlack, 18], { gap: 0.6, low: 0.6 }),
  }),
  上富田スポーツセンター野球場: look({
    seats: [C.green], depth: 11, reach: 44, backdrop: ['TREES', 'HILLS'], source: 'NONE', crowd: 0.18, backstop: LOW_WALL,
  }),
  // --- 中国・四国 ---
  ヤマタスポーツパーク野球場: look({ seats: [C.orange], depth: 14, reach: 56, backdrop: ['TREES', 'HILLS'], source: 'AERIAL', outDepth: 12, sideSeats: { left: [C.orange, C.blue] }, roof: roof('WAVE', C.white, 8) }),
  'どらドラパーク米子市民球場': look({
    outerSeats: C.coral, depth: 17, reach: 72, berm: 0xb09a55, lights: lights(6, 'POLE', C.brown), board: board('SLAB', C.boardBlack, 20),
    backdrop: ['TREES', 'HILLS'], wall: C.concrete, seats: [C.sky], sideSeats: { left: [C.brown] },
  }),
  島根県立浜山公園野球場: look({ seats: [C.gray], depth: 14, reach: 56, backdrop: ['TREES'], source: 'NONE', sideSeats: { left: [C.beige] }, roof: roof('ARC', 0xdfe2e2, 14) }),
  松江市営野球場: look({ seats: [C.sky], depth: 13, reach: 52, backdrop: ['TREES', 'HILLS'], source: 'NONE', outDepth: 20, sideSeats: { left: [C.concrete, C.gray] }, roof: roof('ARC', 0xdfe4e4, 6) }),
  倉敷マスカットスタジアム: look({
    depth: 25, reach: 96, roof: roof('ARC', 0x5a7280, 44), lights: lights(6, 'TWIN', C.gray), board: board('WIDE', 0x1d3f4a, 34),
    backdrop: ['TREES', 'HILLS'], crowd: 0.45, seats: [0x86a3b3, C.gray], outfield: 'STAND', outerSeats: 0x6b7a84, outDepth: 26, backstop: PAD_BAND,
  }),
  エイコンスタジアム: look({
    seats: [C.mint, C.white], depth: 14, reach: 76, berm: C.dryGrass, lights: lights(6, 'LATTICE', C.steel), board: board('SLAB', C.boardGreen, 20), backdrop: ['TREES', 'CITY'], crowd: 0.2, outDepth: 7,
  }),
  'MAZDA Zoom-Zoom スタジアム': look({
    reach: 200, outfield: 'STAND', backdrop: ['CITY', 'HILLS'], crowd: 0.55, seats: [C.red, 0xa5302c, 0x8f2c2a], outerSeats: 0xa5302c, depth: 30,
    rake: [0.42, 0.62, 13], tier: { d: 17, step: 4.4 }, outDepth: [9, 22],
    // ライトのポール寄りに、独立した急な2階席。レフトは薄い客席の後ろに、低いテラス席
    outTiers: [{ side: 1, from: 24, to: 42, d: 22, up: 5.5, depth: 12, slope: 0.78, color: 0xb23a33, fascia: 0xa5302c, canopy: 0xa5302c }, { side: -1, from: 10, to: 40, d: 9, up: 1.8, depth: 5, slope: 0.5, color: 0x8f2c2a }],
    roof: { kind: 'FLAT', color: 0xeceeee, reach: 52, inner: 0.72, solar: true },
    lights: lights(6, 'POLE', C.white), board: { shape: 'WIDE', color: C.boardBlack, width: 33, deg: 5, back: 9 },
    backstop: { h: 1.2, windows: 'NONE', color: 0x1f3a30, pad: true, seen: true }, wall: 0xb9b2a6,
    scenery: [{ k: 'RAIL', deg: -42, dist: 34, color: 0xf2f4f5, deck: 7 }],
  }),
  ぶんちゃんしまなみ球場: look({
    depth: 18, lights: lights(6, 'POLE', C.brown), board: board('SLAB', C.boardGreen, 22), backdrop: ['TREES', 'HILLS'], crowd: 0.45, wall: C.concrete,
    seats: [C.deepGreen, C.green], outDepth: 17, reach: 84, scenery: [{ k: 'WOODS', from: -100, to: 100 }], outUpper: { d: 13.4, kind: 'STAND', color: 0x4f8a63 },
  }),
  山口マツダ西京きずなスタジアム: look({
    seats: [0xb5ada0], depth: 17, reach: 62, roof: roof('ARC', 0x6c6a70, 4), lights: lights(6, 'POLE', C.dark), backdrop: ['TREES', 'HILLS'],
    source: 'OUTSIDE', wall: C.concrete, outDepth: 21, sideSeats: { left: [0xb5ada0] },
  }),
  ユーピーアールスタジアム: look({
    depth: 17, reach: 62, roof: roof('ARC', C.white, 20), lights: lights(6, 'POLE', C.gray), backdrop: ['TREES'], source: 'OUTSIDE', wall: C.white,
    seats: [C.gray], sideSeats: { left: [C.sky, C.pink] },
  }),
  むつみスタジアム: look({
    seats: [C.aqua], depth: 15, reach: 60, lights: lights(6, 'TWIN', C.gray), board: board('SLAB', C.boardGreen, 22),
    backdrop: ['TREES', 'HILLS'], outDepth: 11, sideSeats: { left: [C.gray, C.coral] },
  }),
  オロナミンC球場: look({
    seats: [C.orange, C.green], depth: 18, reach: 66, lights: lights(6, 'LATTICE', C.dark), board: board('SLAB', 0x2f6f66, 24),
    backdrop: ['TREES', 'HILLS'], crowd: 0.35, tier: { d: 10, step: 1.6 }, roof: roof('FLAT', 0xd5d8d6, 6),
  }),
  レクザムスタジアム: look({
    outerSeats: C.orange, depth: 22, reach: 88, roof: roof('TRUSS', C.dark, 46), lights: lights(6, 'TWIN', C.redPole),
    board: board('SLAB', C.boardBlack, 24), backdrop: ['TREES', 'HILLS'], crowd: 0.35, wall: C.brown, seats: [C.green],
    outDepth: 26, backstop: PAD_BAND, sideSeats: { left: [C.green, C.orange] },
  }),
  レクザムボールパーク丸亀: look({
    seats: [0x8f9a90, C.white], depth: 16, reach: 74, roof: roof('WAVE', C.white, 26), lights: lights(6, 'POLE', C.white), board: board('SLAB', C.boardBlack, 20),
    backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', outDepth: 13,
    scenery: [{ k: 'WATER', from: -80, to: -20, near: 40, far: 120 }],
  }),
  坊っちゃんスタジアム: look({
    seats: [C.sky, C.blue], depth: 25, reach: 200, outfield: 'STAND', roof: roof('FLAT', C.white, 30), lights: lights(6, 'POLE', C.gray),
    board: board('WIDE', C.boardNavy, 34), backdrop: ['CITY', 'MOUNTAINS'], crowd: 0.4, backstop: PAD_BAND, tier: { d: 14, step: 2.4 },
  }),
  マドンナスタジアム: look({
    seats: [C.sky], depth: 12, reach: 44, roof: roof('ARC', C.white, 10), lights: lights(6, 'POLE', C.brown), board: board('SLAB', C.boardNavy, 20), backdrop: ['TREES', 'HILLS'], crowd: 0.2, wall: C.white, outfield: 'NONE',
  }),
  高知県立春野運動公園野球場: look({
    seats: [C.pink], depth: 21, reach: 74, lights: undefined, board: board('SLAB', C.boardBlack, 22), backdrop: ['TREES', 'HILLS'],
    roof: roof('ARC', 0xd9b7b5, 4), scenery: [{ k: 'WOODS', from: -100, to: 100 }], sideSeats: { left: [C.green, C.sky] },
  }),
  高知市野球場: look({
    seats: [C.mint], depth: 12, reach: 74, lights: lights(4, 'POLE', C.green), board: board('SLAB', C.boardBlack, 22), backdrop: ['HILLS', 'CITY'], outfield: 'NONE', sideSeats: { left: [C.aqua, C.coral] }, scenery: [{ k: 'HILL', deg: -16, dist: 90, r: 74, h: 34, color: 0x55773f, trees: true }, { k: 'HILL', deg: 18, dist: 96, r: 80, h: 32, color: 0x55773f, trees: true }, { k: 'BUILDING', deg: 13, dist: 40, w: 16, h: 15, color: 0xe6e6e0 }, { k: 'NET', from: -60, to: 60, h: 14, color: 0x6fa3a8 }],
  }),
  // --- 九州・沖縄 ---
  北九州市民球場: look({
    seats: [C.coral, C.gray], outerSeats: 0x5d6468, depth: 20, reach: 200, lights: lights(6, 'LATTICE', C.steel),
    board: board('CLOCK_TOWER', C.boardBlack, 22), backdrop: ['CITY', 'HILLS'], crowd: 0.35, wall: C.sky, outfield: 'BENCH', outDepth: 16, scenery: [{ k: 'BUILDING', deg: -32, dist: 60, w: 56, h: 26, color: 0xe8e8e4 }, { k: 'BUILDING', deg: 30, dist: 64, w: 34, h: 28, color: 0xdcdedd }],
  }),
  春日公園野球場: look({
    seats: [C.sky], depth: 16, reach: 60, lights: lights(6, 'POLE', C.redPole), backdrop: ['TREES', 'HILLS'], source: 'INSIDE', wall: C.concrete, scenery: [{ k: 'WOODS', from: -20, to: 62, near: 5 }, { k: 'BUILDING', deg: 20, dist: 44, w: 10, h: 38, d: 10, color: 0xa8a69c, plain: true }], ...beside(1, [16, 11.2, 0x1d2732], [C.boardBlack, 20], { gap: 6, low: 0.4 }),
  }),
  さがみどりの森球場: look({
    seats: [C.mint], depth: 19, reach: 78, roof: roof('FLAT', 0x9fb2cc, 6), lights: lights(6, 'POLE', C.dark), backdrop: ['TREES'], source: 'OUTSIDE', wall: C.beige, outDepth: 20, sideSeats: { left: [0x5f7f96] },
  }),
  鳥栖市民球場: look({
    seats: [C.blue], depth: 12, reach: 48, lights: lights(6, 'POLE', C.gray), board: board('SLAB', C.boardGreen, 18), backdrop: ['TREES', 'HILLS'],
    crowd: 0.2, wall: C.white, outDepth: 9,
  }),
  '長崎ビッグNスタジアム': look({
    seats: [C.gray, 0x8fa0ab], depth: 22, reach: 200, outfield: 'STAND', roof: roof('ARC', 0xa9d3d0, 14), lights: lights(6, 'LATTICE', C.steel),
    board: board('WIDE', C.boardBlack, 28), backdrop: ['CITY', 'HILLS'], crowd: 0.4, wall: 0xa9705a,
    scenery: [{ k: 'WATER', from: -110, to: -60, near: 26, far: 60 }, { k: 'RAIL', deg: -85, dist: 72, color: 0xdfe4e8, deck: 9 }], backstop: PAD_BAND, outDepth: 18, sideSeats: { left: [C.gray, C.gray, C.sky] }, outerSeats: 0x6f8fae,
  }),
  佐世保市総合グラウンド野球場: look({ seats: [C.sky], depth: 15, reach: 56, lights: lights(6, 'POLE', C.dark), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.white, sideSeats: { left: [C.pink] } }),
  リブワーク藤崎台球場: look({
    depth: 20, reach: 72, lights: lights(6, 'LATTICE', C.white), backdrop: ['TREES'], crowd: 0.45, wall: C.gray, seats: [C.mint],
    outDepth: 19, board: { shape: 'WIDE', color: 0x2f3b3f, width: 27, deg: 7 }, roof: roof('ARC', 0xc4d4da, 4),
    scenery: [{ k: 'BIG_TREES', from: -32, to: 3, dist: 25, n: 6, r: 14 }, { k: 'WOODS', from: -100, to: 100 }], facade: 'PANEL', sideSeats: { left: [C.blue, C.coral] },
  }),
  県南運動公園野球場: look({ seats: [C.orange], depth: 13, reach: 54, backdrop: ['TREES'], source: 'AERIAL', sideSeats: { left: [C.gray] } }),
  別大興産スタジアム: look({
    seats: [C.green], depth: 17, reach: 62, roof: roof('FLAT', 0xa9705a, 14), backdrop: ['TREES', 'HILLS'], source: 'OUTSIDE', wall: C.concrete,
  }),
  臼杵市民球場: look({
    seats: [0x8b97a6], depth: 11, reach: 44, backdrop: ['TREES', 'HILLS'], source: 'NONE', crowd: 0.18, backstop: LOW_WALL, outDepth: 8,
  }),
  ひなたサンマリンスタジアム宮崎: look({
    seats: [C.sky, C.blue], depth: 24, roof: roof('ARC', 0x8fa3b3, 48), lights: lights(6, 'FAN', C.white), board: board('TOP_HEAVY', 0x1f3a34, 32),
    backdrop: ['TREES', 'MOUNTAINS'], crowd: 0.45, reach: 200, outfield: 'STAND', outDepth: 20, backstop: PAD_BAND,
    scenery: [{ k: 'PALMS', from: -100, to: 100, dist: 30, n: 34 }, { k: 'WATER', from: 60, to: 130, near: 160 }],
  }),
  ひなたアイビースタジアム: look({
    seats: [C.orange], depth: 16, reach: 60, lights: lights(6, 'POLE', C.white), board: board('SLAB', C.boardNavy, 22),
    backdrop: ['TREES', 'HILLS'], facade: 'IVY', wall: 0xa9a294, scenery: [{ k: 'PALMS', from: -80, to: 80, dist: 28, n: 16 }], sideSeats: { left: [0x6b6480] },
  }),
  平和リース球場: look({
    seats: [C.coral], depth: 20, reach: 78, lights: lights(6, 'LATTICE', C.dark), source: 'OUTSIDE',
    outDepth: 16, backdrop: ['TREES', 'CITY', 'MOUNTAINS'], sideSeats: { left: [C.aqua, C.coral] }, outUpper: { d: 8, kind: 'BENCH', color: 0x9ea6a6 }, ...beside(1, [17, 10.6, 0x2f4a4a], [0x2f4a4a, 25], { gap: 5 }),
  }),
  鴨池市民球場: look({ seats: [C.aqua], depth: 12, reach: 48, lights: undefined, backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.beige, outDepth: 6, sideSeats: { left: [C.coral] } }),
  沖縄セルラースタジアム那覇: look({
    seats: [C.sky, C.blue], depth: 23, reach: 82, roof: roof('ARC', C.white, 36), lights: lights(6, 'LATTICE', C.white),
    board: board('TOP_HEAVY', 0xb9c2c6, 26), backdrop: ['TREES', 'CITY'], crowd: 0.4, wall: C.white, backstop: PAD_BAND,
    scenery: [{ k: 'PALMS', from: -80, to: 80, dist: 28, n: 18 }],
  }),
  コザしんきんスタジアム: look({
    seats: [C.aqua], depth: 20, reach: 74, lights: lights(6, 'POLE', C.white), backdrop: ['TREES', 'CITY'], source: 'OUTSIDE', wall: C.white,
    roof: roof('ARC', C.white, 30), scenery: [{ k: 'PALMS', from: -80, to: 80, dist: 28, n: 14 }], outDepth: 12, sideSeats: { left: [C.teal] },
  }),
};

const withBackstop = (name: string, l: StadiumLook, fence: number): StadiumLook => {
  const near = REGIONAL_PLANS[name];
  if (near) {
    const { board: at, lights: towers, ...rest } = near;
    const base = lightsFor(name, l.lights);
    return {
      ...l, ...rest, board: { ...l.board, ...at }, backstop: backstopFor(name, l.backstop, fence),
      lights: towers === undefined ? base : towers === null ? undefined : { count: 6, style: 'POLE', color: C.gray, ...base, ...towers },
    };
  }
  const plan = PLANS[name];
  return { ...l, ...plan, backstop: backstopFor(name, plan?.backstop ?? l.backstop, fence), lights: plan && 'lights' in plan ? plan.lights : lightsFor(name, l.lights) };
};

/** 図面を重ねる前の外観データ。図面で目印が消えていないかをテストで確かめる */
export const BASE_LOOKS: Record<string, StadiumLook> = { ...MAIN_LOOKS, ...Object.fromEntries(VENUES.map((v) => [v.spec.name, v.look])) };

export const STADIUM_LOOKS: Record<string, StadiumLook> = {
  ...Object.fromEntries(Object.entries(MAIN_LOOKS).map(([name, l]) => [name, withBoard(name, withBackstop(name, l, 0))])),
  ...Object.fromEntries(VENUES.map((v) => [v.spec.name, withBoard(v.spec.name, withBackstop(v.spec.name, v.look, v.spec.fenceColor ?? 0))])),
};

// 地方球場は、通路の有無まで見て stadiumPlansRegional.ts でつないである
for (const [name, l] of [...Object.entries(STADIUM_LOOKS), ...Object.entries(RARE_LOOKS)]) if (l.plan && !REGIONAL_PLANS[name]) closeSlits(l.plan.stands);

const PRACTICE_A = withBoard('練習A', withBackstop('練習A', look({ seats: [C.sky], depth: 12, reach: 48, lights: lights(4, 'POLE', C.gray), backdrop: ['TREES', 'HILLS'], crowd: 0.12, source: 'NONE' }), 0));
const PRACTICE_B = withBoard('練習B', withBackstop('練習B', look({ seats: [C.green], depth: 11, reach: 42, lights: undefined, board: board('SLAB', C.boardGreen, 16), backdrop: ['TREES', 'CITY'], crowd: 0.1, source: 'NONE' }), 0));

/** 外観データ。学校の球場は別の作り（schoolGround.ts）なので null */
export function getStadiumLook(spec: StadiumSpec): StadiumLook | null {
  if (spec.isSchoolGround) return null;
  if (spec.kind === 'RARE') return RARE_LOOKS[spec.name] ?? BASE;
  if (isParkKind(spec)) return parkOf(spec)?.look ?? BASE;
  const own = STADIUM_LOOKS[spec.name];
  if (own) return own;
  if (spec.kind === 'PRACTICE') return spec.foulLine < 88 ? PRACTICE_B : PRACTICE_A;
  return BASE;
}
