import type { StadiumLook } from './stadiumLookKit';

const C_BLACK = 0x15181b;
/** 神宮の外野席の色（前の列から） */
const OUT_SEATS = [0x2a5296, 0x3a74c2, 0x3a74c2, 0x3a74c2];

/** 本塁から中堅へ z m の所を中心に、半径 r m でぐるりと一周する道や広場の通り道 */
const ring = (r: number, z: number, n = 36): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => [Math.round(r * Math.sin((i / n) * Math.PI * 2) * 10) / 10, Math.round((z + r * Math.cos((i / n) * Math.PI * 2)) * 10) / 10]);

/**
 * プロ野球の本拠地など、客席を1区画ずつ実測で置く球場。
 *
 * 国土地理院の航空写真に、壁から10mごとの等距離線と、グラウンドの中心から10°ごとの線を重ねて読み取り、
 * 高さと色は公開されている写真から推定した。外観データの、書いた項目だけを上書きする。
 */
export const PLANS: Record<string, Partial<StadiumLook>> = {
  'MAZDA Zoom-Zoom スタジアム': {
    seats: [0xa8322c], wall: 0x9c4038, facade: 'SIDING', crowd: 0.6, backdrop: [],
    plan: {
      stands: [
        // 1階：フィールドを一周する、なだらかな赤い席。左翼だけがとても薄い
        { from: 83, to: 125, d0: 0, d1: [17, 26], slope: 0.3, colors: [0xa8322c] },
        { from: 125, to: 235, d0: 0, d1: 27, slope: 0.3, colors: [0xa8322c] },
        { from: 235, to: 278, d0: 0, d1: [31, 26], slope: 0.29, colors: [0xa8322c] },
        { from: -78, to: -40, d0: 0, d1: [6, 9], slope: 0.3, colors: [0xa8322c] },
        { from: -40, to: -9, d0: 0, d1: [9, 23], slope: 0.3, colors: [0xa8322c] },
        { from: 9, to: 32, d0: 0, d1: 23, slope: 0.3, colors: [0xa8322c] },
        { from: 32, to: 83, d0: 0, d1: [20, 26], slope: 0.28, colors: [0xa8322c] },
        // 内野の中二階（砂かぶりの上のテラス・パーティー席）
        { from: 118, to: 222, d0: 28.5, d1: 32.5, y0: 11, slope: 0.42, colors: [0xa8322c], fascia: 0x2a3034 },
        // 内野2階：三塁側は内野の途中で終わり、一塁側はポールの手前まで続く
        { from: 97, to: 125, d0: [18, 30], d1: [36, 45], y0: 13.4, slope: 0.6, colors: [0x8d9294, 0x9da2a4], fascia: 0x3a3f43, open: true, skirt: 13 },
        { from: 125, to: 217, d0: 33, d1: 47, y0: 14.6, slope: 0.62, colors: [0x8d9294, 0x9da2a4], fascia: 0x3a3f43, open: true, skirt: 13 },
        // 三塁側の奥に独立して立つビジター応援席と、右翼の急な応援席。赤い鉄骨で宙に浮く
        { from: 249, to: 276, d0: 25, d1: [42, 40], y0: 13.6, slope: 0.52, colors: [0xa4a8a8], fascia: 0xa8452f, open: true },
        { from: 33, to: 61, d0: 19, d1: 40, y0: 12.4, slope: 0.6, colors: [0xa8322c], fascia: 0x9c3a30, open: true },
        // 左翼席の上に張り出す細いテラス
        { from: -76, to: -42, d0: 8, d1: 14, y0: 8.6, slope: 0.35, colors: [0x5d8577, 0xa8322c], fascia: 0xe2e0d8, open: true },
      ],
      roofs: [
        { from: 104, to: 140, d0: [33, 46], d1: [43, 57], y0: 29.5, y1: 28, color: 0xeef0ef, frame: 0x8c9294, solar: true, post: 14, ribs: 1.5 },
        { from: 140, to: 217, d0: 46.5, d1: 57, y0: 29.5, y1: 28, color: 0xeef0ef, frame: 0x8c9294, solar: true, post: 14, ribs: 1.5 },
        { from: 249, to: 276, d0: 34, d1: 41, y0: 27.5, y1: 25, color: 0xc9cdcc, frame: 0xb7bbbb },
      ],
      // 2階席の奥の回廊を囲む、赤い金属板の外壁
      walls: [{ from: 122, to: 219, d: 55, y1: 14.5, color: 0x6b6f72, facade: 'SIDING' }],
      bands: [
        { from: 34, to: 60, d: 40.5, y: 26, h: 4, colors: [0xd8dcdd, 0xb23a33, 0x2f56a0, 0xe6e2d4] },
        { from: 126, to: 216, d: 32.7, y: 13.2, h: 0.9, colors: [0xd8dcdd, 0x3f6fa8, 0xe6e2d4, 0xb5534b, 0x2a3034] },
      ],
    },
    lights: { count: 6, style: 'TWIN', color: 0xbfc4c6, h: 42, panel: [9, 8.5], at: [[-125, 73], [-47, 130], [-19, 128], [20.5, 150], [56, 112], [123, 72]] },
    board: { shape: 'WIDE', color: 0x1c2024, lineups: 0x23292e, signs: { side: [0x5d666e], top: [0x5d666e, 0x68717a, 0x5d666e, 0x68717a], under: [0x68717a, 0x5d666e, 0x68717a] }, width: 38, deg: 0.5, back: 11.5, y: 11, h: 9.5, foot: { w: 27, color: 0x1f4a3e } },
    ridge: { from: 180, to: 540, h: [26, 64] },
    scenery: [
      // 左翼のすぐ外を通る線路：手前から、道路・貨物の操車場・新幹線の高架
      { k: 'VIADUCT', pts: [[-215, 330], [-262, 170], [-345, -60], [-425, -290]], w: 12, deck: 10, rail: true },
      { k: 'ROAD', pts: [[-92, 330], [-140, 190], [-255, -41], [-340, -269]], w: 104, kind: 'YARD' },
      { k: 'ROAD', pts: [[0, 320], [-23, 234], [-72, 145], [-116, 92], [-127, 28], [-108, -22], [-72, -86], [-3, -112], [84, -140]], w: 13 },
      { k: 'ROAD', pts: [[260, 200], [225, 76], [94, -152], [25, -296]], w: 20, trees: true },
      { k: 'ROAD', pts: [[-90, -240], [94, -152], [330, -250]], w: 18 },
      { k: 'ROAD', pts: [[470, 180], [418, 14], [328, -138], [232, -296]], w: 72, kind: 'RIVER' },
      { k: 'ROAD', pts: [[-60, -86], [0, -101], [66, -79]], w: 44, kind: 'PLAZA' },
      { k: 'BIG_TREES', from: 150, to: 215, dist: 72, n: 16, r: 3.6 },
      // 右中間の後ろの大きな倉庫型の店（屋上が駐車場）、右翼ポール横の屋内練習場
      { k: 'BUILDING', deg: 26, dist: 0, r: 222, w: 150, d: 95, h: 15, color: 0x9c9d9b, turn: 23, plain: true },
      { k: 'BUILDING', deg: 54.6, dist: 0, r: 156, w: 42, d: 40, h: 13, color: 0xdcdedd, turn: 28, plain: true },
      { k: 'BUILDING', deg: -111, dist: 0, r: 196, w: 62, d: 74, h: 13, color: 0xb3b5b3, turn: 60, plain: true },
      { k: 'BUILDING', deg: -128, dist: 0, r: 150, w: 58, d: 40, h: 18, color: 0xe6e6e2 },
      { k: 'BUILDING', deg: -1, dist: 0, r: 166, w: 26, d: 18, h: 12, color: 0xa65f50, plain: true },
      // 操車場の向こうの、板のように長い高層住宅
      { k: 'BUILDING', deg: -82, dist: 0, r: 345, w: 88, d: 16, h: 42, color: 0xdedcd4 },
      { k: 'BUILDING', deg: -62, dist: 0, r: 385, w: 84, d: 16, h: 44, color: 0xe4e2da },
      { k: 'BUILDING', deg: -30, dist: 0, r: 380, w: 30, d: 20, h: 58, color: 0xc9ccd0 },
      { k: 'BUILDING', deg: -140, dist: 0, r: 330, w: 32, d: 26, h: 70, color: 0xb9c4cc },
      { k: 'TOWN', r: 430, yaw: 28, tall: 0.16 },
    ],
  },

  明治神宮野球場: {
    // 得点板とまわりの建物、客席の上の網、国立競技場などは stadiumJingu.ts
    wall: 0xc07762, facade: 'ARCADE', crowd: 0.6, backdrop: [], ground: 0x787c7a,
    plan: {
      dugoutGap: [6, 32.4],
      stands: [
        // 内野は、外野席とのあいだに切れ目がある。中ほどに、赤い特別席の区画が左右1つずつ
        { from: 103, to: 122, d0: 0, endWall: 0x8b939c, d1: [33, 36.2], slope: 0.3, colors: [0x2f66b4, 0x3a74c2] },
        { from: 122, to: 130, d0: 0, endWall: 0x8b939c, d1: [36.2, 37.6], slope: 0.3, colors: [0x2f66b4, 0x3a74c2, 0x3a74c2, 0xb8494a, 0x3a74c2] },
        { from: 130, to: 150, d0: 0, endWall: 0x8b939c, d1: [37.6, 41], slope: 0.3, colors: [0x2f66b4, 0x3a74c2] },
        { from: 150, to: 210, d0: 0, endWall: 0x8b939c, d1: [41, 41], slope: 0.3, colors: [0x2f66b4, 0x3a74c2], facade: 'GRID', wall: 0x95503e },
        { from: 210, to: 230, d0: 0, endWall: 0x8b939c, d1: [41, 37.6], slope: 0.3, colors: [0x2f66b4, 0x3a74c2] },
        { from: 230, to: 238, d0: 0, endWall: 0x8b939c, d1: [37.6, 36.2], slope: 0.3, colors: [0x2f66b4, 0x3a74c2, 0x3a74c2, 0xb8494a, 0x3a74c2] },
        { from: 238, to: 257, d0: 0, endWall: 0x8b939c, d1: [36.2, 33], slope: 0.3, colors: [0x2f66b4, 0x3a74c2] },
        // ネット裏の2階席
        { from: 164, to: 196, d0: 24, d1: 43, y0: 12.6, slope: 0.52, colors: [0x2f66b4], fascia: 0xdfe3e6, facade: 'GRID', wall: 0x95503e },
        // 外野は、前の列だけ濃い青。右中間の奥に、だいだい色の卓の席
        { from: -101, to: -80, d0: 0, endWall: 0x8b939c, d1: [33, 38], slope: 0.25, colors: OUT_SEATS },
        { from: -80, to: -45, d0: 0, endWall: 0x8b939c, d1: [38, 31], slope: 0.25, colors: OUT_SEATS },
        { from: -45, to: -12, d0: 0, endWall: 0x8b939c, d1: [31, 28], slope: 0.25, colors: OUT_SEATS },
        { from: 12, to: 22, d0: 0, endWall: 0x8b939c, d1: [28, 29], slope: 0.25, colors: [0x2a5296, 0x3a74c2, 0x3a74c2, 0xc06a45] },
        { from: 22, to: 45, d0: 0, endWall: 0x8b939c, d1: [29, 31], slope: 0.25, colors: OUT_SEATS },
        { from: 45, to: 80, d0: 0, endWall: 0x8b939c, d1: [31, 38], slope: 0.25, colors: OUT_SEATS },
        { from: 80, to: 101, d0: 0, endWall: 0x8b939c, d1: [38, 33], slope: 0.25, colors: OUT_SEATS },
      ],
      roofs: [{ from: 163, to: 197, d0: 25, d1: 45, y0: 28.5, y1: 26.5, color: 0xf1f3f3, frame: 0xc9ced1, lamps: true, post: 22 }],
    },
    lights: { count: 6, style: 'ARM', color: 0xf1f3f3, h: 33.5, panel: [11.5, 6.4], at: [[-115, 66], [-75, 99], [-21.4, 153], [25, 160], [76, 99], [115, 67]] },
    board: { shape: 'JINGU', color: 0x14171a, width: 29, back: 29, y: 15, h: 12 },
    scenery: [
      { k: 'WOODS', from: 8, to: 62, near: 14 }, { k: 'WOODS', from: 132, to: 160, near: 22 },
      { k: 'BIG_TREES', from: -9, to: 7, dist: 52, n: 4, r: 4.6 }, { k: 'BIG_TREES', from: -8, to: 34, dist: 128, n: 16, r: 7.5 },
      { k: 'BIG_TREES', from: -34, to: 40, dist: 185, n: 28, r: 8 }, { k: 'BIG_TREES', from: 34, to: 72, dist: 150, n: 16, r: 7 },
      // 外苑の中の道、いちょう並木、青山通り、外苑西通り
      { k: 'ROAD', pts: [[-52, 246], [8, 188], [64, 163], [116, 126], [158, 205]], w: 11 },
      { k: 'ROAD', pts: [[150, 205], [395, -141]], w: 26, trees: true },
      { k: 'ROAD', pts: [[-400, -90], [-250, 40], [-205, 110], [-215, 260]], w: 16 },
      { k: 'ROAD', pts: [[-190, -330], [120, -270], [390, -150]], w: 20 },
      // 右翼の外と、中堅の裏の駐車場
      { k: 'ROAD', pts: [[34, 176], [60, 152]], w: 12, kind: 'LOT' },
      // 正面の左前の三角の土のグラウンド、右翼の外の土のグラウンド、テニスコート、軟式球場、ラグビー場
      { k: 'ROAD', pts: [[-85, -112], [-12, -150]], w: 66, kind: 'FIELD', color: 0xb99a7c },
      { k: 'ROAD', pts: [[136, 126], [212, 28]], w: 78, kind: 'FIELD', color: 0xb99a7c },
      { k: 'ROAD', pts: [[84, -24], [150, 38]], w: 44, kind: 'FIELD', color: 0x6da078 },
      { k: 'ROAD', pts: [[-62, 296], [0, 296]], w: 74, kind: 'FIELD', color: 0x6b8a52 },
      { k: 'ROAD', pts: [[64, 300], [150, 268]], w: 92, kind: 'FIELD', color: 0x7d9a5c }, { k: 'ROAD', pts: [[122, 292], [150, 268]], w: 34, kind: 'FIELD', color: 0xb97a5c },
      { k: 'ROAD', pts: [[143, -45], [237, -123]], w: 72, kind: 'FIELD', color: 0x7ea56a },
      // 青山の中層・高層の建物
      { k: 'BUILDING', deg: -152, dist: 0, r: 300, w: 60, d: 26, h: 34, color: 0xcfcac0 },
      { k: 'BUILDING', deg: 176, dist: 0, r: 250, w: 70, d: 24, h: 26, color: 0xd9d6cc },
      { k: 'BUILDING', deg: 156, dist: 0, r: 330, w: 44, d: 34, h: 74, color: 0xa9b7bd },
      { k: 'BUILDING', deg: 141, dist: 0, r: 320, w: 40, d: 30, h: 60, color: 0x5f8a80 },
      { k: 'BUILDING', deg: 128, dist: 0, r: 350, w: 46, d: 34, h: 48, color: 0xc7c2b6 },
      { k: 'BUILDING', deg: 108, dist: 0, r: 345, w: 52, d: 30, h: 38, color: 0xbfc4c4 },
      { k: 'BUILDING', deg: 116, dist: 0, r: 372, w: 36, d: 28, h: 54, color: 0x9fb0b8 },
      { k: 'BUILDING', deg: 13, dist: 0, r: 440, w: 15, d: 15, h: 58, color: 0x7f95a6 },
      { k: 'BUILDING', deg: 64, dist: 0, r: 390, w: 90, d: 18, h: 26, color: 0xc9c4b8 },
      { k: 'BUILDING', deg: 52, dist: 0, r: 420, w: 80, d: 18, h: 30, color: 0xd2cdc3 },
      { k: 'TOWN', r: 430, yaw: 24, tall: 0.42, near: 165, skip: [[-104, 146]] },
      // 青山通りの向こうの街並み
      { k: 'TOWN', r: 430, yaw: 38, tall: 0.5, near: 300, skip: [[-181, 76], [138, 181]] },
    ],
  },
  横浜スタジアム: {
    wall: 0xe4e6e4, facade: 'RIBS', crowd: 0.6, backdrop: [],
    plan: {
      stands: [
        // すり鉢形の1階席。右翼と左翼のポールの上に、急な増設席（ウィング席）がまたがる
        { from: 100, to: 260, d0: 0, d1: [27, 27], slope: [0.42, 0.62, 13], colors: [0x2560b8, 0x1f57b0] },
        { from: -100, to: -55, d0: 0, d1: [27, 21], slope: [0.42, 0.6, 12], colors: [0x2560b8, 0x1f57b0] },
        { from: -55, to: -10, d0: 0, d1: [21, 13], slope: [0.42, 0.6, 12], colors: [0x2560b8, 0x1f57b0] },
        { from: -10, to: 10, d0: 0, d1: 7, slope: 0.1, colors: [0x1d4d9c], dark: true },
        { from: 10, to: 55, d0: 0, d1: [13, 22], slope: [0.42, 0.6, 12], colors: [0x2560b8, 0x1f57b0] },
        { from: 55, to: 100, d0: 0, d1: [22, 27], slope: [0.42, 0.6, 12], colors: [0x2560b8, 0x1f57b0] },
        { from: 51, to: 107, d0: [20, 26], d1: [44, 45], y0: 17.5, slope: 0.72, colors: [0x2560b8], fascia: 0xe4e6e4, open: true, skirt: 9 },
        { from: 253, to: 292, d0: [26, 23], d1: [45, 45], y0: 17.5, slope: 0.72, colors: [0x2560b8], fascia: 0xe4e6e4, open: true, skirt: 9 },
        // ネット裏の上の、個室と屋上テラス
        { from: 152, to: 208, d0: 27.5, d1: 36, y0: 18.5, slope: 0.3, colors: [0x2560b8], fascia: 0xd9b98c },
      ],
      bands: [
        { from: 51, to: 107, d: 45, y: 35.4, h: 2.4, colors: [0xdfe3e4, 0x2560b8, 0xe6e2d4, 0x5fa3cf] },
        { from: 253, to: 292, d: 45.5, y: 33.5, h: 2.4, colors: [0xdfe3e4, 0x2560b8, 0xe6e2d4, 0x5fa3cf] },
      ],
    },
    lights: { count: 6, style: 'FAN', color: 0xf0f2f2, h: 36, panel: [13, 8], at: [[-124, 65], [-80, 128], [-21.5, 137], [24, 146], [84, 126], [124.5, 65]] },
    // 利用者の写真から。フェンスの5mを物差しにして、枠は幅26.4m・高さ17.4m
    board: { shape: 'YOKOHAMA', color: 0x0e1319, lineups: 0x1a2532, width: 25, back: 9, y: 12.4, h: 11.6, foot: { w: 16, color: 0x2058b4 } },
    scenery: [
      { k: 'WOODS', from: -60, to: 128, near: 10 }, { k: 'WOODS', from: 128, to: 210, near: 6 },
      { k: 'BIG_TREES', from: -12, to: 80, dist: 60, n: 20, r: 5 },
      { k: 'VIADUCT', pts: [[-379, 282], [-200, 38], [-62, -92], [60, -210], [110, -330]], w: 15, deck: 8, rail: true },
      { k: 'ROAD', pts: [[-350, 310], [-170, 62], [-48, -72], [86, -196], [140, -320]], w: 18 },
      { k: 'BUILDING', deg: -51, dist: 0, r: 226, w: 74, d: 42, h: 34, color: 0xa8806a },
      { k: 'BUILDING', deg: -20, dist: 0, r: 320, w: 40, d: 30, h: 66, color: 0xc4c9cc },
      { k: 'BUILDING', deg: -9, dist: 0, r: 345, w: 28, d: 26, h: 84, color: 0xaab7c0 },
      { k: 'BUILDING', deg: 27, dist: 0, r: 330, w: 48, d: 24, h: 46, color: 0xb78c74 },
      { k: 'BUILDING', deg: 70, dist: 0, r: 260, w: 60, d: 34, h: 40, color: 0xd3cec4 },
      { k: 'BUILDING', deg: -33, dist: 0, r: 300, w: 46, d: 26, h: 44, color: 0xd6d2c8 }, { k: 'BUILDING', deg: 3, dist: 0, r: 330, w: 44, d: 24, h: 40, color: 0xc9c4b8 },
      { k: 'BUILDING', deg: 14, dist: 0, r: 340, w: 34, d: 24, h: 52, color: 0xbfc6ca }, { k: 'BUILDING', deg: 42, dist: 0, r: 320, w: 40, d: 28, h: 58, color: 0xcdc8be },
      { k: 'ROAD', pts: [[-40, 172], [60, 172]], w: 52, kind: 'PLAZA', color: 0xb9b3a7 },
      { k: 'BIG_TREES', from: 80, to: 165, dist: 64, n: 16, r: 4.5 }, { k: 'BIG_TREES', from: -45, to: -14, dist: 62, n: 12, r: 5 },
      { k: 'TOWN', r: 430, yaw: 44, tall: 0.62, near: 172 },
    ],
  },
  ZOZOマリンスタジアム: {
    wall: 0x3a6ba8, facade: 'DECKS', crowd: 0.5, backdrop: [],
    plan: {
      // 真上から見ると、ほぼ真円の屋根がフィールドを一周する
      stands: [
        { from: 78, to: 282, d0: 0, d1: { r: 86, z: -46 }, slope: 0.42, colors: [0x2c4a78, 0x24497c] },
        { from: -78, to: -11, d0: 0, d1: { r: 90, z: -46 }, slope: 0.42, colors: [0x2c4a78, 0x24497c] },
        { from: -11, to: 11, d0: 0, d1: 9, slope: 0.3, colors: [0x5c6168], dark: true },
        { from: 11, to: 78, d0: 0, d1: { r: 90, z: -46 }, slope: 0.42, colors: [0x2c4a78, 0x24497c] },
        { from: 80, to: 280, d0: { r: 84, z: -46 }, d1: { r: 100, z: -43 }, y0: 14.5, slope: 0.5, colors: [0x24497c, 0x3b6ea8], fascia: 0xd9dede },
      ],
      roofs: [
        { from: -180, to: 180, d0: { r: 83, z: -49 }, d1: { r: 103, z: -42 }, y0: 25.5, y1: 26.8, color: 0xf0f2f1, frame: 0x9da4a8, lamps: true, post: 22 },
      ],
      // 外野席の後ろも、屋根の下まで壁が立ち上がる
      walls: [
        { from: -84, to: 84, d: { r: 91.6, z: -46 }, y1: 25.8, color: 0xc3c7c6 },
        { from: -86, to: 86, d: { r: 99.5, z: -43 }, y1: 25.8, color: 0xc3c7c6, facade: 'DECKS' },
      ],
      // 外野席の後ろの壁に並ぶ看板
      bands: [
        { from: -76, to: -13, d: { r: 91, z: -46 }, y: 15.5, h: 4.4, colors: [0xdfe3e4, 0x3f6fa8, 0xe6e2d4, 0xb5534b, 0x4f8a63] },
        { from: 13, to: 76, d: { r: 91, z: -46 }, y: 15.5, h: 4.4, colors: [0xdfe3e4, 0x3f6fa8, 0xe6e2d4, 0xb5534b, 0x4f8a63] },
      ],
    },
    lights: undefined,
    board: { shape: 'WIDE', color: 0x1d2126, lineups: 0x2b3036, signs: { side: [0x2b3036], under: [0x2f56a0] }, width: 38, back: 9.5, y: 16.5, h: 10.5, foot: { w: 27, color: 0x5c6168 } },
    scenery: [
      // 中堅の向こうは砂浜と東京湾。右翼側に川、本塁の後ろに大きな展示場
      { k: 'ROAD', pts: [[-440, 230], [60, 230]], w: 88, kind: 'SAND' },
      { k: 'ROAD', pts: [[-440, 356], [440, 356]], w: 166, kind: 'RIVER' },
      { k: 'ROAD', pts: [[60, 246], [330, 246]], w: 74, kind: 'RIVER' },
      { k: 'ROAD', pts: [[190, 215], [215, 60], [218, -150], [230, -330]], w: 40, kind: 'RIVER' },
      { k: 'WOODS', from: -92, to: 34, near: 39 }, { k: 'WOODS', from: 40, to: 104, near: 41 },
      { k: 'ROAD', pts: [[-440, -176], [440, -180]], w: 34, trees: true },
      { k: 'PALMS', from: -140, to: -60, dist: 70, n: 14 },
      { k: 'ROAD', pts: [[-350, -24], [-150, -30]], w: 150, kind: 'LOT' }, { k: 'ROAD', pts: [[-300, -240], [120, -236]], w: 62, kind: 'LOT' },
      // 屋根のすぐ外を、舗装された広場がまるく一周し、本塁の後ろから大通りへ出る
      { k: 'ROAD', pts: ring(124, 42), w: 38, kind: 'PLAZA', color: 0xb7b3a8 }, { k: 'ROAD', pts: [[0, -98], [0, -156]], w: 22, kind: 'PLAZA', color: 0xb7b3a8 },
      { k: 'BUILDING', deg: 182, dist: 0, r: 320, w: 330, d: 110, h: 26, color: 0xc3c8ca, plain: true },
      { k: 'BUILDING', deg: 111, dist: 0, r: 176, w: 46, d: 42, h: 13, color: 0xe6e8e6, top: 'HIP', plain: true },
      { k: 'BUILDING', deg: -150, dist: 0, r: 390, w: 40, d: 34, h: 96, color: 0xb4c2cb }, { k: 'BUILDING', deg: 160, dist: 0, r: 410, w: 36, d: 34, h: 82, color: 0xc7ccd0 },
      { k: 'BUILDING', deg: -166, dist: 0, r: 420, w: 34, d: 34, h: 110, color: 0xa9b8c2 },
    ],
  },
  楽天モバイルパーク宮城: {
    wall: 0x8e2438, facade: 'ARCH', crowd: 0.55, backdrop: [],
    plan: {
      stands: [
        { from: 78, to: 140, d0: 0, d1: [14, 20], slope: 0.34, colors: [0x8e2438, 0xc98d96] },
        { from: 140, to: 220, d0: 0, d1: 25, slope: 0.36, colors: [0x6b1c2a, 0x8e2438] },
        { from: 220, to: 284, d0: 0, d1: [22, 14], slope: 0.34, colors: [0x8e2438, 0xc98d96] },
        // ネット裏の2階
        { from: 150, to: 210, d0: 25.5, d1: 38, y0: 15, slope: 0.5, colors: [0x6b1c2a], fascia: 0xe2e4e2, facade: 'ROUND' },
        // 一・三塁側に、少しずつ向きを変えて増設された上段席
        { from: 118, to: 141, d0: [17, 19], d1: 31, y0: 11.5, slope: 0.55, colors: [0x8d9294], fascia: 0x8e2438, open: true },
        { from: 213, to: 233, d0: 21, d1: [38, 41], y0: 12, slope: 0.55, colors: [0xc98d96, 0x8e2438], fascia: 0x8e2438, open: true },
        { from: 235, to: 254, d0: 24, d1: [49, 46], y0: 12, slope: 0.5, colors: [0x7a4038, 0x8e2438], fascia: 0x8e2438, open: true },
        { from: 256, to: 284, d0: [20, 18], d1: [45, 43], y0: 12, slope: 0.5, colors: [0x5e2a30, 0x8e2438], fascia: 0x8e2438, open: true },
        // 左翼席は奥へ大きく張り出し、中堅寄りは芝の遊び場
        { from: -68, to: -36, d0: 0, d1: 22, slope: 0.34, colors: [0xc98d96, 0x8e2438] },
        { from: -67, to: -40, d0: 22.5, d1: [41, 39], y0: 12.5, slope: 0.45, colors: [0x4a2a38, 0x3a2430], fascia: 0x8e2438 },
        { from: -10, to: 10, d0: 0, d1: 20, slope: 0.12, colors: [0x173326], dark: true },
        { from: 10, to: 46, d0: 5, d1: 17, slope: 0.34, colors: [0x8e2438] },
        { from: 46, to: 71, d0: 0, d1: 18, slope: 0.34, colors: [0xc98d96, 0x8e2438] },
        { from: 47, to: 70, d0: 18.5, d1: 38, y0: 10.5, slope: 0.52, colors: [0xc98d96, 0x8e2438], fascia: 0x8e2438 },
      ],
      roofs: [{ from: 149, to: 211, d0: 26, d1: 41, y0: 27, y1: 26, color: 0xd5d9da, frame: 0x8f979c, crown: 1.5, post: 20 }],
      bands: [
        { from: 48, to: 69, d: 38.5, y: 21.6, h: 3.4, colors: [0xdfe3e4, 0xb5534b, 0x3f6fa8] },
        { from: -66, to: -41, d: 41, y: 21.8, h: 3, colors: [0xdfe3e4, 0xb5534b, 0xe0c878] },
      ],
    },
    lights: { count: 6, style: 'LATTICE', color: 0xaab0b4, h: 33, panel: [9.5, 7], at: [[-125, 72], [-62, 128], [-27, 142], [33, 140], [66, 120], [125, 66]] },
    board: { shape: 'WIDE', color: 0x1a1d21, lineups: 0x7a2340, signs: { side: [0x2f4f96, 0xb5415e, 0xe6e2d4], top: [0xb5415e, 0xe6e2d4, 0xb5415e] }, width: 29, deg: -3, back: 21, y: 11.5, h: 11.5, foot: { w: 26, color: 0x1f3d33 } },
    scenery: [
      { k: 'WHEEL', deg: -19, dist: 36 },
      { k: 'BUILDING', deg: 13.5, dist: 0, r: 140, w: 23, d: 2, h: 20, color: 0x2b3a58, plain: true },
      { k: 'BUILDING', deg: -46.5, dist: 0, r: 113, w: 8, d: 8, h: 29, color: 0x5a2f34 },
      // 左翼の外は貨物駅の操車場、三塁側の後ろに陸上競技場、一塁側に屋内練習場
      { k: 'ROAD', pts: [[-440, -120], [-225, 60], [-150, 190], [-120, 340]], w: 120, kind: 'YARD' },
      { k: 'ROAD', pts: [[-98, -120], [-126, -268]], w: 104, kind: 'TRACK' },
      { k: 'BUILDING', deg: 79, dist: 0, r: 142, w: 46, d: 62, h: 16, color: 0xf1f3f3, plain: true },
      { k: 'BUILDING', deg: 114, dist: 0, r: 104, w: 58, d: 28, h: 11, color: 0xf1f3f3, plain: true },
      { k: 'WOODS', from: 150, to: 215, near: 30 }, { k: 'BIG_TREES', from: -40, to: -14, dist: 58, n: 10, r: 4 },
      { k: 'BUILDING', deg: 8, dist: 0, r: 330, w: 70, d: 16, h: 42, color: 0xd6d3ca }, { k: 'BUILDING', deg: 28, dist: 0, r: 320, w: 50, d: 16, h: 36, color: 0xcbc6ba },
      { k: 'ROAD', pts: [[-60, 232], [140, 200]], w: 100, kind: 'LOT' }, { k: 'ROAD', pts: [[-40, -80], [60, -88]], w: 52, kind: 'PLAZA', color: 0xa9a49b },
      { k: 'TOWN', r: 430, yaw: -24, tall: 0.12, near: 185, skip: [[-150, -20], [190, 235]] },
    ],
  },
  ほっともっとフィールド神戸: {
    ground: 0x7f8d68, seats: [0x2f5f4c, 0x3a6f58], wall: 0xb4b6b0, facade: 'PANEL', crowd: 0.5, backdrop: [],
    plan: {
      stands: [
        { from: 74, to: 130, d0: 0, d1: [18, 24], slope: 0.3, colors: [0x2f5f4c, 0x3a6f58] },
        { from: 130, to: 230, d0: 0, d1: [24, 24], slope: 0.34, colors: [0x2f5f4c, 0x3a6f58] },
        { from: 230, to: 286, d0: 0, d1: [24, 18], slope: 0.3, colors: [0x2f5f4c, 0x3a6f58] },
        // 2階席は両ポールの先まで一続きで、端へ行くほど薄い
        { from: 72, to: 125, d0: [17, 25], d1: [36, 46], y0: 12.5, slope: 0.5, colors: [0x2f5f4c, 0x35664f], fascia: 0x2a5545, open: true, skirt: 10 },
        { from: 125, to: 235, d0: 25, d1: 47, y0: 12.5, slope: 0.5, colors: [0x2f5f4c, 0x35664f], fascia: 0x2a5545, open: true, skirt: 10 },
        { from: 235, to: 289, d0: [25, 17], d1: [46, 36], y0: 12.5, slope: 0.5, colors: [0x2f5f4c, 0x35664f], fascia: 0x2a5545, open: true, skirt: 10 },
        // 外野は低い1段だけで、後ろに木立と丘が見える
        { from: -74, to: -13, d0: 0, d1: [19, 17], slope: 0.44, colors: [0x3f7f62] },
        { from: -13, to: 13, d0: 0, d1: 17, slope: 0.36, colors: [0x1f4a3c], dark: true },
        { from: 13, to: 74, d0: 0, d1: [17, 19], slope: 0.44, colors: [0x3f7f62] },
      ],
      roofs: [
        { from: 129, to: 152, d0: [46, 34], d1: [48, 50], y0: 30, y1: 28.5, color: 0xf0f2f2, frame: 0x8b9498, lamps: true, post: 22 },
        { from: 152, to: 208, d0: 33, d1: 50, y0: 30, y1: 28.5, color: 0xf0f2f2, frame: 0x8b9498, lamps: true, post: 22 },
        { from: 208, to: 231, d0: [34, 46], d1: [50, 48], y0: 30, y1: 28.5, color: 0xf0f2f2, frame: 0x8b9498, lamps: true, post: 22 },
      ],
    },
    lights: { count: 2, style: 'TWIN', color: 0x4a3f3a, h: 36, panel: [13, 5], at: [[-22, 146], [22, 146]] },
    board: { shape: 'WIDE', color: 0x1a2622, lineups: 0x202b28, signs: { side: [0xc9c4b0] }, width: 42, back: 22, y: 12.5, h: 8.5, foot: { w: 24, color: 0x24564a } },
    ridge: { from: -100, to: 100, h: [18, 40] },
    scenery: [
      { k: 'WOODS', from: -100, to: 30, near: 14 }, { k: 'WOODS', from: -80, to: 20, near: 50 }, { k: 'WOODS', from: 190, to: 260, near: 18 },
      { k: 'HILL', deg: -58, dist: 36, r: 120, h: 44, color: 0x3f6b3a, trees: true }, { k: 'HILL', deg: -20, dist: 36, r: 120, h: 40, color: 0x3f6b3a, trees: true }, { k: 'HILL', deg: 16, dist: 40, r: 110, h: 38, color: 0x3f6b3a, trees: true },
      { k: 'ROAD', pts: [[141, 110], [141, -120]], w: 70, kind: 'LOT' }, { k: 'ROAD', pts: [[-150, -96], [80, -110]], w: 50, kind: 'PLAZA' },
      { k: 'BIG_TREES', from: -150, to: -84, dist: 66, n: 18, r: 3.6 },
      { k: 'TOWN', r: 430, yaw: 12, tall: 0.12, near: 230, skip: [[-110, 35]] },
    ],
  },
  エスコンフィールドHOKKAIDO: {
    seats: [0x3f6b66], wall: 0x2c3034, facade: 'PANEL', crowd: 0.55, backdrop: [],
    plan: {
      stands: [
        // 黒い鉄骨に深緑の席。内野は3層
        { from: 86, to: 274, d0: 0, d1: 24, slope: 0.36, colors: [0x3f6b66] },
        { from: 86, to: 274, d0: 22, d1: 32, y0: 12.6, slope: 0.5, colors: [0x3f6b66], fascia: 0x23272b },
        { from: 96, to: 264, d0: 30, d1: 45, y0: 20.4, slope: 0.64, colors: [0x3f6b66], fascia: 0x23272b },
        { from: -84, to: -12, d0: 0, d1: 12, slope: 0.42, colors: [0x3f6b66] },
        { from: 12, to: 84, d0: 0, d1: 13, slope: 0.42, colors: [0x3f6b66] },
        { from: -12, to: 12, d0: 0, d1: 10, slope: 0.1, colors: [0x1a2622], dark: true },
        // 左右のポールぎわと右翼の、張り出した小さな上段
        { from: 14, to: 78, d0: 11, d1: 18, y0: 9.6, slope: 0.5, colors: [0x3f6b66], fascia: 0x23272b },
        { from: 14, to: 78, d0: 18, d1: 27, y0: 16.4, slope: 0.6, colors: [0x3f6b66], fascia: 0x23272b },
        { from: -82, to: -60, d0: 11, d1: 18, y0: 9.6, slope: 0.5, colors: [0x3f6b66], fascia: 0x23272b },
        { from: -82, to: -60, d0: 18, d1: 27, y0: 16.4, slope: 0.6, colors: [0x3f6b66], fascia: 0x23272b },
      ],
    },
    lights: undefined,
    board: { shape: 'WIDE', color: C_BLACK, lineups: 0x1d3f78, width: 76, h: 14, twin: { deg: 59, dist: 101, y: 32 } },
    scenery: [
      { k: 'GABLE', w: 112, eave: 42, ridge: 72, front: -158, back: 72 },
      // 左翼席の後ろに建つ、宿泊施設と飲食店の入る塔
      { k: 'BUILDING', deg: -27.5, dist: 0, r: 137, w: 52, d: 20, h: 17, color: 0x5a4a40 },
      { k: 'BUILDING', deg: -31, dist: 0, r: 139, w: 34, d: 18, h: 25, color: 0xb08d6a },
      { k: 'BUILDING', deg: 0, dist: 0, r: 140, w: 30, d: 3, h: 15, color: 0x23272c, plain: true },
    ],
  },
  東京ドーム: {
    seats: [0x46689f, 0x4d72ac], crowd: 0.6, outBand: undefined, outTiers: undefined,
    plan: {
      stands: [
        { from: 80, to: 280, d0: 0, d1: { r: 92, z: -52 }, slope: 0.36, colors: [0x35568c, 0x46689f] },
        // 2階のバルコニー席と、3階席
        { from: 84, to: 276, d0: { r: 90, z: -52 }, d1: { r: 94.5, z: -52 }, y0: 12.2, slope: 0.5, colors: [0x6b3a34], fascia: 0xd5d0c2 },
        { from: 84, to: 276, d0: { r: 93.5, z: -52 }, d1: { r: 107, z: -52 }, y0: 17.4, slope: 0.62, colors: [0x46689f, 0x4d72ac], fascia: 0xd5d0c2 },
        { from: -80, to: -11, d0: 0, d1: { r: 97, z: -52 }, slope: [0.4, 0.52, 12], colors: [0x4d72ac] },
        { from: -11, to: 11, d0: 0, d1: { r: 90, z: -52 }, slope: 0.3, colors: [0x1f3a30], dark: true },
        { from: 11, to: 80, d0: 0, d1: { r: 97, z: -52 }, slope: [0.4, 0.52, 12], colors: [0x4d72ac] },
        // 外野席の後ろの上の、立ち見と小さな席
        { from: -80, to: -22, d0: { r: 97.5, z: -52 }, d1: { r: 103, z: -52 }, y0: 17.8, slope: 0.4, colors: [0x35568c], fascia: 0x2a3f6a },
        { from: 22, to: 80, d0: { r: 97.5, z: -52 }, d1: { r: 103, z: -52 }, y0: 17.8, slope: 0.4, colors: [0x35568c], fascia: 0x2a3f6a },
      ],
      bands: [
        { from: -80, to: -22, d: { r: 103.5, z: -52 }, y: 22.4, h: 4.4, colors: [0xdfe3e4, 0xb5534b, 0xe6e2d4, 0x3f6fa8, 0xd9a24a] },
        { from: 22, to: 80, d: { r: 103.5, z: -52 }, y: 22.4, h: 4.4, colors: [0xdfe3e4, 0xb5534b, 0xe6e2d4, 0x3f6fa8, 0xd9a24a] },
      ],
    },
    board: { shape: 'WIDE', color: C_BLACK, lineups: 0x22272c, width: 48, back: 21, y: 14.5, h: 11.5, foot: { w: 34, color: 0x1f3a30 } },
    scenery: [{ k: 'DOME', color: 0xece9e0, style: 'MEMBRANE', fit: { r: 110, z: -52, y: 27, h: 33 } }],
  },
  'バンテリンドーム ナゴヤ': {
    seats: [0x4a74ad, 0xd8cfab], crowd: 0.55, outBand: undefined, outTiers: undefined,
    plan: {
      stands: [
        // 内外野とも3層。1階は青、中段は2人がけの細い帯、上段はクリーム色
        { from: 80, to: 280, d0: 0, d1: { r: 91, z: -50 }, slope: 0.36, colors: [0x3d62a0, 0x4a74ad] },
        { from: -80, to: -9, d0: 0, d1: { r: 91, z: -50 }, slope: 0.4, colors: [0x3d62a0, 0x4a74ad] },
        { from: -9, to: 9, d0: 0, d1: { r: 91, z: -50 }, slope: 0.4, colors: [0x1b2c50], dark: true },
        { from: 9, to: 80, d0: 0, d1: { r: 91, z: -50 }, slope: 0.4, colors: [0x3d62a0, 0x4a74ad] },
        { from: -180, to: 180, d0: { r: 90, z: -50 }, d1: { r: 95, z: -50 }, y0: 13.6, slope: 0.4, colors: [0x5fa9a4], fascia: 0xcfcabb },
        { from: 30, to: 330, d0: { r: 94.5, z: -50 }, d1: { r: 108, z: -50 }, y0: 18.6, slope: 0.6, colors: [0xd8cfab], fascia: 0xcfcabb },
      ],
      bands: [
        { from: -92, to: -31, d: { r: 108.5, z: -50 }, y: 28, h: 4, colors: [0xdfe3e4, 0x3f6fa8, 0xe0c878, 0xb5534b, 0xe6e2d4] },
        { from: 31, to: 92, d: { r: 108.5, z: -50 }, y: 28, h: 4, colors: [0xdfe3e4, 0x3f6fa8, 0xe0c878, 0xb5534b, 0xe6e2d4] },
      ],
    },
    board: { shape: 'WIDE', color: C_BLACK, lineups: 0x1f4fae, width: 104, back: 24.5, y: 19, h: 9.5, foot: { w: 0, color: 0x23272c } },
    scenery: [{ k: 'DOME', color: 0x565b64, style: 'LATTICE', fit: { r: 113, z: -50, y: 29, h: 36 } }],
  },
  京セラドーム大阪: {
    seats: [0x436aa8, 0x4c76b4], crowd: 0.55, outTiers: undefined,
    plan: {
      stands: [
        { from: 80, to: 280, d0: 0, d1: { r: 89, z: -50 }, slope: 0.4, colors: [0x35568c, 0x436aa8] },
        { from: -80, to: -10, d0: 0, d1: { r: 86, z: -50 }, slope: 0.42, colors: [0x436aa8] },
        { from: -10, to: 10, d0: 0, d1: { r: 86, z: -50 }, slope: 0.42, colors: [0x1b2c50], dark: true },
        { from: 10, to: 80, d0: 0, d1: { r: 86, z: -50 }, slope: 0.42, colors: [0x436aa8] },
        // 水色の手すり壁の上に、上段がぐるりと一周する。個室の階をはさむ内野は、少し高い
        { from: 84, to: 276, d0: { r: 88, z: -50 }, d1: { r: 93, z: -50 }, y0: 13.4, slope: 0.4, colors: [0x5a6a80], fascia: 0xd5d8d8 },
        { from: 84, to: 276, d0: { r: 92, z: -50 }, d1: { r: 107, z: -50 }, y0: 18.6, slope: 0.62, colors: [0x3a5f9c, 0x4c76b4], fascia: 0x3f83bd },
        { from: -84, to: 84, d0: { r: 86, z: -50 }, d1: { r: 104, z: -50 }, y0: 14.6, slope: 0.56, colors: [0x3a5f9c, 0x4c76b4], fascia: 0x3f9fd0 },
      ],
      bands: [
        { from: -84, to: -26, d: { r: 105, z: -50 }, y: 27, h: 3.4, colors: [0xdfe3e4, 0x3f6fa8, 0xe6e2d4, 0xe0c878] },
        { from: 26, to: 84, d: { r: 105, z: -50 }, y: 27, h: 3.4, colors: [0xdfe3e4, 0x3f6fa8, 0xe6e2d4, 0xe0c878] },
      ],
    },
    board: { shape: 'WIDE', color: C_BLACK, lineups: 0x22272c, width: 50, back: 33.5, y: 26, h: 8.5, foot: { w: 0, color: 0x23272c } },
    scenery: [{ k: 'DOME', color: 0x7b8289, style: 'RINGS', fit: { r: 112, z: -50, y: 30, h: 36 } }],
  },
  ベルーナドーム: {
    seats: [0x477a66, 0x528570], crowd: 0.55,
    plan: {
      stands: [
        // 丘をけずった、2階のないなだらかな一段の客席。屋根とのあいだが開いて、外の林が見える
        { from: 78, to: 282, d0: 0, d1: { r: 106, z: -50 }, slope: [0.3, 0.4, 16], colors: [0x3b6b58, 0x477a66, 0x528570] },
        { from: -78, to: -11, d0: 0, d1: { r: 94, z: -50 }, slope: 0.32, colors: [0x3f9a5c] },
        { from: -11, to: 11, d0: 0, d1: { r: 92, z: -50 }, slope: 0.3, colors: [0x1f3a30], dark: true },
        { from: 11, to: 78, d0: 0, d1: { r: 94, z: -50 }, slope: 0.32, colors: [0x3f9a5c] },
      ],
      // 屋根のすそに並ぶ看板
      bands: [
        { from: -84, to: -15, d: { r: 103, z: -50 }, y: 18.5, h: 7.5, colors: [0x2a3f6a, 0xdfe3e4, 0x3f6fa8, 0xb98a5a, 0x2a3f6a, 0xe6e2d4] },
        { from: 15, to: 84, d: { r: 103, z: -50 }, y: 18.5, h: 7.5, colors: [0x2a3f6a, 0xdfe3e4, 0x3f6fa8, 0xb98a5a, 0x2a3f6a, 0xe6e2d4] },
      ],
    },
    board: { shape: 'WIDE', color: C_BLACK, lineups: 0x25345c, signs: { side: [0xe6e2d4, 0x3f6fa8] }, width: 46, back: 19, y: 12.5, h: 12.5, foot: { w: 34, color: 0x1f3a30 } },
    scenery: [{ k: 'DOME', color: 0xe6dfce, style: 'RIBS', open: true, fit: { r: 110, z: -50, y: 20, h: 36 } }, { k: 'WOODS', from: -180, to: 180, near: 6 }, { k: 'WOODS', from: -110, to: 110, near: 26 }],
  },
  // ここから、プロ野球の公式戦がよく開かれる地方の球場
  'HARD OFF ECOスタジアム新潟': {
    ground: 0x8f9a7a, seats: [0x3a5480], wall: 0xc9cccb, facade: 'RIBS', crowd: 0.45, backdrop: [], outerSeats: undefined, tier: undefined,
    plan: {
      stands: [
        { from: 86, to: 274, d0: 0, d1: 23, slope: 0.34, colors: [0x33507c, 0x3f5f8e] },
        { from: 90, to: 270, d0: 23.5, d1: 40, y0: 12.6, slope: 0.52, colors: [0x6a7076], fascia: 0xdadddb },
        // 外野は、県産のスギで作った長椅子
        { from: -82, to: -15, d0: 0, d1: 25, slope: 0.24, colors: [0xa08d70], bench: true },
        { from: -15, to: 15, d0: 0, d1: 25, slope: 0.24, colors: [0x1a2a3f], dark: true },
        { from: 15, to: 82, d0: 0, d1: 25, slope: 0.24, colors: [0xa08d70], bench: true },
      ],
      roofs: [{ from: 94, to: 266, d0: 24, d1: 43, y0: 27.5, y1: 26, color: 0xf3f5f5, frame: 0xaab0b3, lamps: true, post: 20 }],
    },
    lights: { count: 2, style: 'POLE', color: C_BLACK, round: true, h: 36, at: [[-24, 152], [24, 152]] },
    board: { shape: 'WIDE', color: 0x1a1d21, lineups: 0x23292e, width: 40, back: 27, y: 12, h: 7, foot: { w: 20, color: 0x1a2a3f } },
    scenery: [
      { k: 'ROAD', pts: [[-190, 245], [190, 245]], w: 150, kind: 'LOT' }, { k: 'ROAD', pts: [[230, 190], [230, 0]], w: 90, kind: 'LOT' }, { k: 'ROAD', pts: [[-150, -130], [40, -130]], w: 80, kind: 'LOT' },
      { k: 'ROAD', pts: [[-400, 160], [400, 160]], w: 16 }, { k: 'ROAD', pts: [[-190, 420], [-190, -80], [-110, -420]], w: 14 },
      { k: 'ROAD', pts: [[-310, 420], [-310, -300]], w: 210, kind: 'FIELD', color: 0x55704a },
      { k: 'BIG_TREES', from: -75, to: 75, dist: 44, n: 26, r: 3.4 }, { k: 'BIG_TREES', from: 120, to: 240, dist: 72, n: 24, r: 3.6 },
      // 本塁の後ろの奥に、白い大屋根の競技場
      { k: 'BUILDING', deg: 143, dist: 0, r: 440, w: 190, d: 150, h: 30, color: 0xeef1f2, top: 'ARCH', plain: true },
    ],
  },
  倉敷マスカットスタジアム: {
    ground: 0x93a07a, seats: [0x2f7a58], wall: 0xb0aca2, facade: 'RIBS', crowd: 0.5, backdrop: ['HILLS'], outerSeats: undefined, tier: undefined,
    plan: {
      stands: [
        // 1階は、まん中が赤、その両わきが青、ポール寄りが緑
        { from: 84, to: 116, d0: 0, d1: 22, slope: 0.33, colors: [0x2f7a58] },
        { from: 116, to: 150, d0: 0, d1: 22, slope: 0.33, colors: [0x3f62a8] },
        { from: 150, to: 210, d0: 0, d1: 23, slope: 0.33, colors: [0xb5533c] },
        { from: 210, to: 244, d0: 0, d1: 22, slope: 0.33, colors: [0x3f62a8] },
        { from: 244, to: 276, d0: 0, d1: 22, slope: 0.33, colors: [0x2f7a58] },
        { from: 84, to: 276, d0: 22.5, d1: 41, y0: 13.2, slope: 0.5, colors: [0x2c6a50], fascia: 0xd3d6d2 },
        { from: -82, to: -13, d0: 0, d1: 26, slope: 0.36, colors: [0x5f6f8a, 0x6b7a92] },
        { from: -13, to: 13, d0: 0, d1: 26, slope: 0.36, colors: [0x24384a], dark: true },
        { from: 13, to: 82, d0: 0, d1: 26, slope: 0.36, colors: [0x5f6f8a, 0x6b7a92] },
      ],
      roofs: [{ from: 84, to: 276, d0: 26, d1: 44, y0: 29.5, y1: 27.5, color: 0x7fa3c4, frame: 0x8f979c, lamps: true, post: 22 }],
    },
    lights: { count: 2, style: 'TWIN', color: 0x6a4f45, h: 38, panel: [13, 5], at: [[-22, 138], [22, 138]] },
    board: { shape: 'WIDE', color: 0x1d2a3a, lineups: 0x24405c, width: 34, back: 27.5, y: 15.5, h: 7.5, foot: { w: 24, color: 0x24384a } },
    ridge: { from: -110, to: 110, h: [26, 52] },
    scenery: [
      { k: 'VIADUCT', pts: [[70, 465], [323, -63], [390, -200]], w: 22, deck: 8 },
      { k: 'ROAD', pts: [[-80, 178], [70, 178]], w: 58, kind: 'FIELD', color: 0xb9bd86 }, { k: 'ROAD', pts: [[-140, 300], [40, 300]], w: 90, kind: 'FIELD', color: 0xc9b58f },
      { k: 'ROAD', pts: [[120, 20], [210, 20]], w: 110, kind: 'FIELD', color: 0x8fa86a }, { k: 'ROAD', pts: [[-125, 40], [-115, -42], [-73, -88]], w: 16, kind: 'RIVER' },
      { k: 'BIG_TREES', from: -90, to: 90, dist: 42, n: 34, r: 3.6 }, { k: 'BIG_TREES', from: 100, to: 260, dist: 66, n: 30, r: 3.6 },
      { k: 'ROAD', pts: [[-420, -118], [420, -118]], w: 14 },
      { k: 'TOWN', r: 430, yaw: 8, tall: 0.05, near: 150, skip: [[-30, 80]] },
    ],
  },
  こまちスタジアム: {
    ground: 0x7f8f62, wall: 0xd5d8d5, facade: 'RIBS', crowd: 0.5, backdrop: [], outerSeats: undefined, tier: undefined, sideSeats: undefined, seats: [0x2f62b8],
    plan: {
      stands: [
        { from: 84, to: 128, d0: 0, d1: [13, 24], slope: 0.4, colors: [0xb4bcc6] },
        { from: 128, to: 150, d0: 0, d1: [24, 27], slope: 0.4, colors: [0xc2543f] },
        { from: 150, to: 210, d0: 0, d1: 27, slope: 0.4, colors: [0x2f62b8, 0x2a57a6] },
        { from: 210, to: 232, d0: 0, d1: [27, 24], slope: 0.4, colors: [0xd9b13a] },
        { from: 232, to: 276, d0: 0, d1: [24, 13], slope: 0.4, colors: [0xb4bcc6] },
        // 外野は芝生の土手
        { from: -78, to: -9, d0: 0, d1: 20, slope: 0.16, colors: [0x7fa35a], turf: 0x6f8f4c },
        { from: -9, to: 9, d0: 0, d1: 17, slope: 0.16, colors: [0x24486a], dark: true },
        { from: 9, to: 78, d0: 0, d1: 20, slope: 0.16, colors: [0x7fa35a], turf: 0x6f8f4c },
      ],
      // ネット裏にかかる、白い帆のような大屋根
      roofs: [{ from: 147, to: 213, d0: 3, d1: 29, y0: 25, y1: 18, color: 0xf4f6f6, frame: 0xc3c8cb, crown: 5, post: 14 }],
    },
    board: { shape: 'WIDE', color: 0x1f2a33, lineups: 0x24343f, width: 28, back: 20, y: 9, h: 7, foot: { w: 18, color: 0x24486a } },
    scenery: [
      { k: 'WOODS', from: -180, to: -60, near: 20 }, { k: 'WOODS', from: 40, to: 180, near: 26 }, { k: 'WOODS', from: -60, to: 60, near: 60 },
      { k: 'ROAD', pts: [[-90, 225], [40, 260]], w: 84, kind: 'LOT' }, { k: 'ROAD', pts: [[60, -60], [250, 110]], w: 14 }, { k: 'ROAD', pts: [[-420, -300], [-60, -180], [300, 60], [420, 190]], w: 16 },
      { k: 'BUILDING', deg: -12, dist: 0, r: 330, w: 80, d: 50, h: 16, color: 0xe9ecec, top: 'ARCH', plain: true }, { k: 'BUILDING', deg: 27, dist: 0, r: 400, w: 90, d: 50, h: 14, color: 0xd9dcdc, plain: true },
      { k: 'BUILDING', deg: 158, dist: 0, r: 330, w: 170, d: 90, h: 14, color: 0xd5d9da, plain: true },
    ],
  },
  静岡草薙球場: {
    ground: 0x86946c, wall: 0xc4c1b6, facade: 'PANEL', crowd: 0.6, backdrop: ['FUJI'], outerSeats: undefined, sideSeats: undefined, seats: [0x7296b4],
    plan: {
      stands: [
        { from: 86, to: 154, d0: 0, d1: [19, 22], slope: 0.4, colors: [0x6f93b2, 0x84a6c0] },
        { from: 154, to: 206, d0: 0, d1: 22, slope: 0.42, colors: [0xc97a4c] },
        { from: 206, to: 274, d0: 0, d1: [22, 19], slope: 0.4, colors: [0x6f93b2, 0x84a6c0] },
        { from: -80, to: -12, d0: 0, d1: 21, slope: 0.3, colors: [0x9b978a], bench: true },
        { from: -12, to: 12, d0: 0, d1: 21, slope: 0.3, colors: [0x24403a], dark: true },
        { from: 12, to: 80, d0: 0, d1: 21, slope: 0.3, colors: [0x9b978a], bench: true },
      ],
      roofs: [{ from: 156, to: 204, d0: 11, d1: 24, y0: 19.5, y1: 17.5, color: 0xb5cedb, frame: 0x9aa4aa, post: 12 }],
    },
    board: { shape: 'WIDE', color: C_BLACK, lineups: 0x22272c, width: 30, back: 23, y: 11, h: 8, foot: { w: 20, color: 0x24403a } },
    scenery: [
      { k: 'WOODS', from: 95, to: 265, near: 6 }, { k: 'BIG_TREES', from: -85, to: 85, dist: 32, n: 30, r: 4 },
      { k: 'ROAD', pts: [[-172, 185], [-150, 320]], w: 92, kind: 'TRACK' }, { k: 'ROAD', pts: [[50, 210], [130, 330]], w: 90, kind: 'FIELD', color: 0x7f9f5a },
      { k: 'BUILDING', deg: 22, dist: 0, r: 390, w: 90, d: 70, h: 14, color: 0xc3ced4, top: 'ARCH', plain: true },
      { k: 'ROAD', pts: [[430, 60], [230, -130], [60, -330]], w: 20, kind: 'YARD' },
      { k: 'TOWN', r: 430, yaw: 38, tall: 0.12, near: 118, skip: [[-60, 40]] },
    ],
  },
  坊っちゃんスタジアム: {
    wall: 0xbfc3c2, facade: 'RIBS', crowd: 0.5, backdrop: ['MOUNTAINS'], outerSeats: undefined, tier: undefined, seats: [0x4f79ad],
    plan: {
      stands: [
        { from: 86, to: 274, d0: 0, d1: 22, slope: 0.36, colors: [0x4a74aa, 0x5a83b4] },
        { from: 90, to: 270, d0: 22.5, d1: 38, y0: 13, slope: 0.56, colors: [0x5a83b4], fascia: 0xd3d7d7 },
        { from: -82, to: -12, d0: 0, d1: 20, slope: 0.26, colors: [0x7d92ab] },
        { from: -12, to: 12, d0: 0, d1: 20, slope: 0.26, colors: [0x26303c], dark: true },
        { from: 12, to: 82, d0: 0, d1: 20, slope: 0.26, colors: [0x7d92ab] },
      ],
      roofs: [{ from: 96, to: 264, d0: 26, d1: 42, y0: 28, y1: 26.5, color: 0xe3e7e8, frame: 0x99a1a5, lamps: true, post: 21 }],
    },
    // 鉄塔は外野に4基（松山市の資料と観戦記。外側の2基の位置は推定）
    lights: { count: 4, style: 'POLE', color: 0x4a4f54, h: 38, panel: [10, 5.5], at: [[-16, 150], [16, 150], [-39, 136], [39, 136]] },
    board: { shape: 'WIDE', color: 0x20262c, lineups: 0x26303c, width: 38, back: 22, y: 12, h: 7, foot: { w: 24, color: 0x4a5058 } },
    scenery: [
      { k: 'ROAD', pts: [[-150, 200], [120, 200]], w: 70, kind: 'LOT' }, { k: 'ROAD', pts: [[-430, 255], [430, 262]], w: 12 }, { k: 'ROAD', pts: [[-430, 330], [430, 342]], w: 78, kind: 'RIVER' },
      { k: 'ROAD', pts: [[190, 80], [330, 80]], w: 120, kind: 'FIELD', color: 0xb3a07c },
      { k: 'BUILDING', deg: -145, dist: 0, r: 158, w: 48, d: 40, h: 15, color: 0xf1f3f3, plain: true }, { k: 'BUILDING', deg: 168, dist: 0, r: 215, w: 76, d: 60, h: 18, color: 0xdfe3e6, plain: true },
      { k: 'BIG_TREES', from: 100, to: 260, dist: 72, n: 36, r: 3 }, { k: 'BIG_TREES', from: -80, to: 80, dist: 36, n: 26, r: 3 },
      { k: 'TOWN', r: 430, yaw: 4, tall: 0.04, near: 230, skip: [[-75, 130]] },
    ],
  },
  '長崎ビッグNスタジアム': {
    wall: 0xd3a596, facade: 'CLOISTER', crowd: 0.5, backdrop: ['HILLS'], outerSeats: undefined, sideSeats: undefined, seats: [0x5f8fbc],
    plan: {
      stands: [
        { from: 84, to: 140, d0: 0, d1: [17, 27], slope: [0.34, 0.5, 13], colors: [0x5b8ab8, 0x6e9ac2] },
        { from: 140, to: 220, d0: 0, d1: 30, slope: [0.34, 0.5, 13], colors: [0x5b8ab8, 0x6e9ac2] },
        { from: 220, to: 276, d0: 0, d1: [27, 14], slope: [0.34, 0.5, 13], colors: [0x5b8ab8, 0x6e9ac2] },
        { from: -80, to: -12, d0: 0, d1: 15, slope: 0.36, colors: [0x6f8fae] },
        { from: -12, to: 12, d0: 0, d1: 13, slope: 0.36, colors: [0x22303a], dark: true },
        { from: 12, to: 80, d0: 0, d1: 15, slope: 0.36, colors: [0x6f8fae] },
      ],
      roofs: [{ from: 146, to: 222, d0: 16, d1: 33, y0: 24.5, y1: 22, color: 0xb4dccf, frame: 0xe3e6e4, post: 15 }],
    },
    board: { shape: 'WIDE', color: C_BLACK, lineups: 0x22303a, width: 31, back: 14.5, y: 10, h: 8, foot: { w: 22, color: 0x22303a } },
    ridge: { from: -180, to: 180, h: [40, 90] },
    scenery: [
      // 三塁側のすぐ外を鉄道が走り、一塁側から本塁の後ろを川が回りこむ
      { k: 'VIADUCT', pts: [[-190, 465], [-129, 209], [-22, -239], [10, -420]], w: 11, deck: 6.5, rail: true },
      { k: 'ROAD', pts: [[160, 420], [128, 250], [118, 70], [92, -40], [40, -76], [-60, -130], [-150, -260]], w: 22, kind: 'RIVER' },
      { k: 'ROAD', pts: [[-76, 172], [-88, 300]], w: 84, kind: 'FIELD', color: 0x5f8f55 }, { k: 'ROAD', pts: [[34, 172], [98, 160]], w: 44, kind: 'FIELD', color: 0x6fc0d8 },
      { k: 'BUILDING', deg: 6, dist: 0, r: 236, w: 56, d: 70, h: 13, color: 0xb9b2a4, plain: true }, { k: 'BUILDING', deg: 142, dist: 0, r: 172, w: 52, d: 78, h: 13, color: 0xcfd2d0, plain: true },
      { k: 'BIG_TREES', from: 100, to: 170, dist: 40, n: 12, r: 3.4 },
      { k: 'TOWN', r: 430, yaw: 14, tall: 0.24, near: 120, skip: [[-22, 28]] },
    ],
  },
  沖縄セルラースタジアム那覇: {
    ground: 0x93a07a, wall: 0xe3e5e2, facade: 'COLUMNS', crowd: 0.5, backdrop: [], outerSeats: undefined, sideSeats: undefined, seats: [0x4f86b0],
    plan: {
      stands: [
        { from: 86, to: 128, d0: 0, d1: [14, 26], slope: 0.4, colors: [0x4f86b0, 0x5f9ab8] },
        { from: 128, to: 232, d0: 0, d1: 28, slope: 0.42, colors: [0x4f86b0, 0x5f9ab8] },
        { from: 232, to: 274, d0: 0, d1: [26, 14], slope: 0.4, colors: [0x4f86b0, 0x5f9ab8] },
        { from: -78, to: -9, d0: 0, d1: 18, slope: 0.12, colors: [0x7fa35a], turf: 0x6b8c4c },
        { from: -9, to: 9, d0: 0, d1: 16, slope: 0.12, colors: [0x24384a], dark: true },
        { from: 9, to: 78, d0: 0, d1: 18, slope: 0.12, colors: [0x7fa35a], turf: 0x6b8c4c },
      ],
      // 琉球の笠のような、まん中が高い大屋根
      roofs: [
        { from: 112, to: 142, d0: [22, 7], d1: [27, 31], y0: 23, y1: 17.5, color: 0xf0f3f3, frame: 0x8f989c, post: 13 },
        { from: 142, to: 218, d0: 5, d1: 31, y0: 23, y1: 17.5, color: 0xf0f3f3, frame: 0x8f989c, crown: 5, post: 14 },
        { from: 218, to: 256, d0: [7, 22], d1: [31, 26], y0: 23, y1: 17.5, color: 0xf0f3f3, frame: 0x8f989c, post: 13 },
      ],
    },
    board: { shape: 'WIDE', color: 0xc3c9cc, width: 25, back: 21, y: 7.5, h: 9.5, foot: { w: 23, color: 0xe3e6e6 } },
    scenery: [
      { k: 'PALMS', from: -80, to: 80, dist: 28, n: 22 }, { k: 'WOODS', from: -120, to: -60, near: 22 },
      { k: 'BUILDING', deg: 114, dist: 0, r: 112, w: 40, d: 40, h: 13, color: 0xf4f6f6, top: 'ARCH', plain: true }, { k: 'BUILDING', deg: -131, dist: 0, r: 128, w: 62, d: 60, h: 17, color: 0xb0aaa0, top: 'HIP', plain: true },
      { k: 'ROAD', pts: [[-90, 210], [60, 190]], w: 60, kind: 'LOT' }, { k: 'ROAD', pts: [[-330, 420], [-40, 235], [120, 130], [160, 20], [210, -160]], w: 20, trees: true },
      { k: 'ROAD', pts: [[-420, -190], [-120, -120], [120, -110], [420, -190]], w: 24, trees: true }, { k: 'ROAD', pts: [[-420, -320], [420, -320]], w: 200, kind: 'RIVER' },
      { k: 'TOWN', r: 430, yaw: 30, tall: 0.35, near: 190, skip: [[-90, -20], [110, 250]] },
    ],
  },
};
