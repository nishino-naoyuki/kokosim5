import { C, type PlanRoof, type PlanSpan, type PlanStand, type StadiumLook } from './stadiumLookKit';

/**
 * 都道府県のメイン・サブなど、地方球場の客席を1区画ずつ実測した図面。
 *
 * 範囲と奥行きは、国土地理院の航空写真に「壁から10mごとの線」と「グラウンドの中心から10°ごとの線」を重ねて読んだ値。
 * 席の色・屋根・得点板は公開されている写真と航空写真の色、高さと傾きは写真からの見立て。
 * stadiumLook.ts の外観データの、書いた項目だけを上書きする（board と lights は、書いた値だけを差し替える）。
 */
export interface RegionalPlan extends Omit<Partial<StadiumLook>, 'board' | 'lights' | 'backstop'> {
  board?: Partial<StadiumLook['board']>;
  /** null は照明なし */
  lights?: Partial<NonNullable<StadiumLook['lights']>> | null;
}

type StandExtra = Partial<PlanStand>;
/** 内野などの客席1区画。colors は下段から上段へ */
const seat = (from: number, to: number, d1: PlanSpan, colors: number | number[], o: StandExtra = {}): PlanStand =>
  ({ from, to, d0: 0, d1, slope: 0.46, colors: [colors].flat(), ...o });
/** 外野の芝生席 */
const turf = (from: number, to: number, d1: PlanSpan, o: StandExtra = {}): PlanStand =>
  ({ from, to, d0: 0, d1, slope: 0.24, colors: [GRASS], turf: GRASS, ...o });
/** 得点板の前だけ人のいない、ひと続きの芝生席 */
const berm = (from: number, to: number, d1: number | [number, number], o: StandExtra = {}, mid: [number, number] = [-9, 9]): PlanStand[] => {
  const [a, b] = [d1].flat() as number[];
  const at = (deg: number) => (b === undefined ? a : a + ((b - a) * (deg - from)) / (to - from));
  return [turf(from, mid[0], [at(from), at(mid[0])], o), turf(mid[0], mid[1], [at(mid[0]), at(mid[1])], { ...o, crowd: 0 }), turf(mid[1], to, [at(mid[1]), at(to)], o)];
};
/** 屋根。y＝内側の端の高さ */
const cover = (from: number, to: number, d0: PlanSpan, d1: PlanSpan, y: number, color: number, o: Partial<PlanRoof> = {}): PlanRoof =>
  ({ from, to, d0, d1, y0: y, y1: y - 1.4, color, ...o });

const GRASS = 0x5f9148;
/** 枯れ芝。まぶしく見えないように、共通の色より暗くする */
const DRY = 0x8f8b58;
const WHITE = 0xe4e6e3;
/** 長野の2階席。柱で支え、下は回廊 */
const UPPER: StandExtra = { d0: 19, y0: 11, slope: 0.56, fascia: 0xc6c4be, open: true, skirt: 4.5, pillar: 0xb3b1ab };
/** はるか夢球場のネット裏。下の4分の1が青、上が赤 */
const PEAK: StandExtra = { slope: 0.5, steps: 8, open: true, fascia: 0xe6e8e8, pillar: 0xe6e8e8 };
const APPLE = [0x4a7fb8, 0xc04b54, 0xc04b54, 0xc04b54];

export const REGIONAL_PLANS: Record<string, RegionalPlan> = {
  // --- 1周目：北海道・東北 ---
  札幌市円山球場: {
    ground: 0x6f7d62, facade: 'RIBS', wall: 0xd9cfae,
    plan: { stands: [
      // 一塁側はポールまで、三塁側もポールの手前まで、ひと続きのU字形
      seat(82, 148, [19, 22], [0x7f9183, 0x8a9a8c]), seat(148, 212, 23.5, [0x7f9183, 0x8a9a8c]), seat(212, 271, [22, 17], [0x7f9183, 0x8a9a8c]),
      ...berm(-87, 80, 11),
    ] },
    board: { back: 15, y: 6.5, h: 8, width: 26, deg: -1, foot: { w: 24, color: 0x1f3a30 } },
    scenery: [{ k: 'WOODS', from: -175, to: 62, near: 5 }, { k: 'WOODS', from: -175, to: -30, near: 34 }, { k: 'ROAD', pts: [[110, -90], [150, 20]], w: 60, kind: 'TRACK', color: 0xa8644f }],
  },
  弘前市運動公園はるか夢球場: {
    ground: 0x7d8c66,
    plan: { stands: [
      // ネット裏は、岩木山をかたどった三角形。真後ろがいちばん奥深く高い。下段が青、上段が赤。白い鉄骨で支え、足もとはれんが
      seat(158, 180, [12, 44], APPLE, PEAK), seat(180, 202, [44, 12], APPLE, PEAK),
      // 一・三塁側は、本塁寄りから青、赤い小さな区画、灰青
      seat(144, 153, 12, 0x5b86b4), seat(136, 144, [14, 18], 0xbf4a50), seat(112, 136, 13, [0x7f93ad, 0x9aa6b0]), seat(207, 216, 12, 0x5b86b4), seat(216, 224, [18, 14], 0xbf4a50), seat(224, 248, 13, [0x7f93ad, 0x9aa6b0]),
      turf(84, 110, 7), turf(250, 276, 7), ...berm(-84, 82, 22, { slope: 0.16 }),
    ], walls: [{ from: 159, to: 180, d: [10, 40], y1: 8.5, color: 0x8a5446, facade: 'BRICK' }, { from: 180, to: 201, d: [40, 10], y1: 8.5, color: 0x8a5446, facade: 'BRICK' }] },
    board: { back: 19, y: 8, h: 9 },
    scenery: [{ k: 'ROAD', pts: [[-108, 40], [-82, 122], [0, 158], [82, 122], [112, 40]], w: 8, kind: 'PLAZA', color: 0xc9a48e }, { k: 'BIG_TREES', from: -80, to: 80, dist: 44, n: 26, r: 3.4 }, { k: 'ROAD', pts: [[-150, -60], [-60, -130]], w: 70, kind: 'FIELD', color: 0x4d7a58 }],
  },
  青森県営野球場: {
    ground: 0x7a8468, wall: 0xb9b8ae,
    plan: { stands: [
      // 低い緑の長椅子が一・三塁側に細く続き、ネット裏だけベージュの高いスタンド
      seat(164, 197, [21, 21], [C.beige, 0xd4c8ae]), seat(100, 152, [11, 13], [0x5fa081, 0x4f9074], { bench: true, slope: 0.4 }), seat(207, 258, [14, 12], [0x5fa081, 0x4f9074], { bench: true, slope: 0.4 }),
      ...berm(-85, 80, [18, 13], {}, [-14, 14]), turf(82, 98, 11), turf(260, 273, 11),
    ] },
    board: { back: 13, y: 6.5, h: 7.5 }, facade: 'PANEL',
    scenery: [{ k: 'ROAD', pts: [[128, 60], [96, -90]], w: 70, kind: 'TRACK', color: 0xa8644f }, { k: 'ROAD', pts: [[-110, -70], [-70, -190]], w: 74, kind: 'TRACK', color: 0xa8644f }, { k: 'TOWN', r: 420, yaw: 20, near: 158, skip: [[60, 260]] }],
  },
  花巻球場: {
    seats: [WHITE], wall: 0x9c4a38, facade: 'BRICK', ground: 0x76806a,
    plan: { stands: [
      // 五角形に折れた、白い長椅子のスタンド
      seat(156, 204, [25, 25], [WHITE, 0xd8d9d3], { bench: true }), seat(99, 156, [15, 23], [WHITE, 0xd8d9d3], { bench: true }), seat(204, 254, [23, 14], [WHITE, 0xd8d9d3], { bench: true }),
      ...berm(-84, 80, 9), turf(82, 98, 9), turf(255, 274, 9),
    ] },
    board: { back: 7, y: 6, h: 7 },
    scenery: [{ k: 'WOODS', from: -20, to: 95, near: 8 }, { k: 'WOODS', from: -20, to: 95, near: 26 }, { k: 'WOODS', from: 130, to: 220, near: 12 }, { k: 'ROAD', pts: [[132, 40], [118, -20]], w: 54, kind: 'FIELD', color: 0xc99a78 }, { k: 'ROAD', pts: [[-130, 60], [-130, 160]], w: 60, kind: 'LOT' }],
  },
  さきがけ八橋球場: {
    wall: 0xdfe1df, ground: 0x7e8870,
    plan: { stands: [
      seat(163, 197, [23, 23], [0xc9d3da, WHITE], { slope: 0.5 }), seat(106, 157, [15, 19], [0x7fa3b4, 0x6f9a86], { bench: true }), seat(203, 252, [19, 15], [0x7fa3b4, 0x6f9a86], { bench: true }),
      ...berm(-84, 84, 8), turf(86, 104, 8), turf(254, 274, 8),
    ] },
    board: { back: 9, y: 4.6, h: 6.6, width: 21, color: 0x20332c, foot: { w: 20, color: 0x20332c } },
    scenery: [{ k: 'BUILDING', deg: 128, dist: 36, w: 46, d: 26, h: 15, color: 0xd9d9d4 }, { k: 'ROAD', pts: [[-190, -150], [40, -90], [190, -110]], w: 18 }, { k: 'WOODS', from: 40, to: 80, near: 18 }, { k: 'BIG_TREES', from: -80, to: 30, dist: 24, n: 18, r: 3.6 }],
  },
  ヤマリョースタジアム山形: {
    wall: 0xb9b8ae, ground: 0x7a8a62,
    plan: { stands: [
      seat(84, 128, [23, 27], [0x9fc3cf, 0x7fb3b8]), seat(128, 232, 29, [0x5f9a94, 0x86bcc0]), seat(232, 276, [27, 23], [0x9fc3cf, 0x7fb3b8]),
      ...berm(-83, 83, 17),
    ] },
    board: { back: 18, y: 9, h: 9, width: 22, foot: { w: 20, color: 0x1f3a30 } },
    scenery: [{ k: 'WOODS', from: -130, to: -20, near: 10 }, { k: 'ROAD', pts: [[150, 40], [140, -70]], w: 86, kind: 'FIELD', color: 0x93a560 }, { k: 'BIG_TREES', from: 20, to: 80, dist: 34, n: 12, r: 3.6 }, { k: 'ROAD', pts: [[-60, -86], [60, -86]], w: 30, kind: 'PLAZA', color: 0xa9a7a0 }],
  },
  // --- 2周目：東北・茨城 ---
  鶴岡ドリームスタジアム: {
    ground: 0x8a8672,
    plan: { stands: [
      // 灰色の長椅子。一・三塁側は、いちばん上の段に白い屋根が1枚ずつ載る
      seat(163, 197, 19, [0x9aa1a6, 0x8b9298], { bench: true }), seat(104, 160, [18, 23], [0xa2a8ab, 0x90979b], { bench: true }), seat(200, 256, [23, 18], [0xa2a8ab, 0x90979b], { bench: true }),
      ...berm(-84, 84, 12, { slope: 0.2 }, [-12, 12]), turf(86, 102, 9), turf(258, 274, 9),
    ], roofs: [cover(112, 144, 15, 26, 15.5, WHITE, { frame: 0x9aa1a6, post: 9 }), cover(216, 248, 15, 26, 15.5, WHITE, { frame: 0x9aa1a6, post: 9 })] },
    lights: { color: 0x3a3f46 },
    board: { color: C.boardNavy, back: 11, y: 6.5, h: 9.5, width: 26, foot: { w: 26, color: 0x203a66 } },
    scenery: [{ k: 'BUILDING', deg: 16, dist: 66, w: 60, d: 40, h: 14, color: 0xb9c3cb, top: 'ARCH' }, { k: 'ROAD', pts: [[-90, -78], [90, -84]], w: 34, kind: 'LOT' }, { k: 'WOODS', from: -60, to: -20, near: 34 }],
  },
  仙台市民球場: {
    ground: 0x6f7a62, wall: 0xaeaca4, facade: 'PANEL',
    plan: { stands: [
      // 太い柱で持ち上がった、打放しコンクリートのひと続きのスタンド。端へ行くほど浅い
      seat(98, 142, [10, 21], [0xc5c8c9, 0xb3b7b8], { open: true, skirt: 4 }), seat(142, 218, 26, [0xc5c8c9, 0xb3b7b8], { open: true, skirt: 4 }), seat(218, 262, [21, 10], [0xc5c8c9, 0xb3b7b8], { open: true, skirt: 4 }),
      ...berm(-85, 84, 14), turf(86, 96, 10), turf(264, 274, 10),
    ] },
    board: { back: 16, y: 8, h: 9, width: 26 },
    scenery: [{ k: 'WOODS', from: -80, to: 80, near: 6 }, { k: 'ROAD', pts: [[128, 60], [96, -20], [60, -110]], w: 20 }, { k: 'ROAD', pts: [[-104, -10], [-84, -62]], w: 26, kind: 'LOT' }],
  },
  ヨークいわきスタジアム: {
    ground: 0x77886a, wall: 0xc9ccca, facade: 'DECKS',
    plan: { stands: [
      // 下段がオレンジ、上段が水色。三塁側はポールまで、一塁側はポールの手前で終わる
      seat(101, 142, [29, 28], [0xc9694a, 0x7fb8d8, 0x7fb8d8]), seat(142, 218, 28, [0xc9694a, 0x3f9fc4, 0x3f9fc4]), seat(218, 283, [28, 21], [0xc9694a, 0x7fb8d8, 0x7fb8d8]),
      ...berm(-75, 84, 25, { slope: 0.2 }, [2, 30]), turf(86, 99, [18, 14]),
    ] },
    board: { back: 11, y: 5.5, h: 8, width: 36, deg: 10, foot: { w: 34, color: 0x2a4f3f } },
    scenery: [{ k: 'WOODS', from: -80, to: 84, near: 8 }, { k: 'WOODS', from: -70, to: 80, near: 26 }, { k: 'ROAD', pts: [[-50, -92], [60, -92]], w: 26, kind: 'PLAZA', color: 0xb9b3a6 }],
  },
  ヨーク開成山スタジアム: {
    ground: 0x74806a, wall: 0xd3cec1, facade: 'PANEL', roof: undefined, sideSeats: undefined,
    plan: { stands: [
      // 2010年に建て直したスタンド。1階は濃い緑の席がポールまで続き、ネット裏だけ、扇のように反り上がった2階席がのる
      seat(82, 142, [13, 17], [0x3d5f52, 0x4a6e60]), seat(142, 218, 17, [0x3d5f52, 0x4a6e60]), seat(218, 278, [17, 13], [0x3d5f52, 0x4a6e60]),
      seat(161, 199, 32, 0x5c7d70, { d0: 16, y0: 14, slope: 0.52, steps: 8, stripe: 0x4a4744, fascia: 0xe6e7e3, open: true, skirt: 7, pillar: 0xe6e7e3 }),
      ...berm(-80, 80, 9),
    ], roofs: [cover(136, 224, 10, 19, 12.6, 0xe8e9e5, { frame: 0xc3bfb4, post: 8 })] },
    scenery: [{ k: 'WOODS', from: -30, to: 85, near: 10 }, { k: 'WOODS', from: 150, to: 215, near: 46 }],
  },
  福島県営あづま球場: {
    ground: 0x5f7552, facade: 'RIBS', wall: 0xb5b0a4,
    plan: { stands: [
      // ポールまで続く水色の席。ネット裏だけ下段が橙色
      seat(76, 158, [19, 29], [0x86b0cf, 0x86b0cf]), seat(158, 202, 30, [0xd07a5c, 0xd07a5c, 0x86b0cf]), seat(202, 272, [29, 21], [0x86b0cf, 0x86b0cf]),
      ...berm(-86, 74, 17, {}, [-24, 12]),
    ], roofs: [cover(133, 214, 15, 33, 20, 0xd6cfc0, { frame: 0xb5b0a4, post: 14, crown: 2.5 })] },
    board: { back: 9, y: 8, h: 8.5, width: 42, deg: -4.5, foot: { w: 40, color: 0x2a4f3f } },
    scenery: [{ k: 'WOODS', from: -180, to: 180, near: 14 }, { k: 'WOODS', from: -110, to: 110, near: 30 }],
  },
  ノーブルホームスタジアム水戸: {
    ground: 0x7f8766, wall: 0x70757c, facade: 'RIBS',
    plan: { stands: [
      // 朱色の長椅子が一・三塁側に長く続き、大屋根の下だけ水色の個席
      seat(84, 140, [13, 23], [0xd2704f, 0xc96649], { bench: true }), seat(140, 156, 28, [0xd2704f, 0x9fb9c8]), seat(156, 204, 29, [0x5a93b4, 0x86b5c9]), seat(204, 220, 28, [0xd2704f, 0x9fb9c8]), seat(220, 276, [23, 13], [0xd2704f, 0xc96649], { bench: true }),
      ...berm(-84, 82, 17, {}, [-20, 6]),
    ], roofs: [cover(131, 218, 13, 32, 19, 0xd9dcdd, { frame: 0x6e6660, post: 13, crown: 2 })] },
    lights: { style: 'FAN' },
    board: { color: 0x202c3c, back: 6, y: 7, h: 7, width: 27, deg: -5.4, foot: { w: 27, color: 0x2a5da0 } },
    scenery: [{ k: 'WOODS', from: 40, to: 120, near: 22 }, { k: 'ROAD', pts: [[-104, 30], [-92, -40], [-50, -104]], w: 12 }, { k: 'BIG_TREES', from: 176, to: 215, dist: 34, n: 12, r: 4 }],
  },
  // --- 3周目：栃木・群馬・埼玉 ---
  エイジェックスタジアム: {
    ground: 0x74815f, facade: 'ARCH', wall: 0xcdb999,
    plan: { stands: [
      // 一・三塁側は薄い緑灰色。ネット裏は少し浅く、下の中央だけ橙色
      seat(87, 146, [11, 26], [0xa9bab0, 0x9fb2ab]), seat(146, 168, 21, [0xb3b1a8, 0xa9a89f]), seat(168, 192, 21, [C.coral, 0xb3b1a8]), seat(192, 214, 21, [0xb3b1a8, 0xa9a89f]), seat(214, 274, [26, 10], [0xa9bab0, 0x9fb2ab]),
      seat(-86, -14, 9, [C.concrete], { bench: true, slope: 0.3 }), turf(-14, 20, 8, { crowd: 0 }), seat(20, 85, 9, [C.concrete], { bench: true, slope: 0.3 }),
    ] },
    board: { back: 13, y: 7, h: 8, width: 32, deg: 5, foot: { w: 28, color: 0x2c4a38 } },
    scenery: [{ k: 'WOODS', from: 80, to: 160, near: 8 }, { k: 'WOODS', from: -80, to: 60, near: 16 }, { k: 'ROAD', pts: [[-50, -84], [50, -88]], w: 26, kind: 'PLAZA', color: 0xa39c90 }],
  },
  清原球場: {
    ground: 0x6d765f,
    plan: { stands: [
      // 円に近い外壁いっぱいまで席が続く。ネット裏の中央だけ橙色の帯
      seat(80, 132, [17, 30], [0x8f9bb0, 0x8f9bb0]), seat(132, 170, [30, 24], [0x8f9bb0, 0x8f9bb0]), seat(170, 190, 24, [0xc08a6c, 0xc08a6c]), seat(190, 228, [24, 30], [0x8f9bb0, 0x8f9bb0]), seat(228, 280, [30, 17], [0x8f9bb0, 0x8f9bb0]),
      ...berm(-78, 78, 10),
    ] },
    board: { back: 6, y: 6.5, h: 7.5, width: 26, deg: -1.5, foot: { w: 24, color: 0x25352c } },
    scenery: [{ k: 'WOODS', from: -80, to: 60, near: 14 }, { k: 'ROAD', pts: [[118, 40], [118, -90]], w: 34, kind: 'FIELD', color: 0x7ba05a }, { k: 'ROAD', pts: [[-150, 170], [-120, -170]], w: 18, trees: true }],
  },
  上毛新聞敷島球場: {
    ground: 0x6b745f, wall: 0xc4c5c2,
    plan: { stands: [
      // ネット裏は紺の席に白い屋根、一・三塁側の外野寄りは若草色の席
      seat(87, 142, [18, 25], [0x9db9a6, 0x8fb09b]), seat(142, 218, 27, [0x3b4766, 0x3b4766]), seat(218, 273, [25, 18], [0x9db9a6, 0x8fb09b]),
      seat(-83, -9, 18, [0x5a5f73, 0x676c7e], { bench: true, slope: 0.32 }), turf(-9, 13, 10, { crowd: 0 }), seat(13, 83, 18, [0x5a5f73, 0x676c7e], { bench: true, slope: 0.32 }),
    ], roofs: [cover(150, 206, 9, 23, 15, WHITE, { frame: 0x8a9096, post: 9, crown: 1.2 })] },
    lights: { color: 0x7d838a },
    board: { back: 13, y: 8, h: 8, width: 27, deg: 2.2, foot: { w: 24, color: 0x223a66 } },
    scenery: [{ k: 'ROAD', pts: [[-112, -20], [-70, -84]], w: 40, kind: 'TRACK', color: 0xa8644f }, { k: 'BIG_TREES', from: 100, to: 170, dist: 26, n: 20, r: 4.2 }, { k: 'ROAD', pts: [[120, -20], [96, -70]], w: 30, kind: 'RIVER' }],
  },
  高崎市城南球場: {
    ground: 0x77786f,
    plan: { stands: [
      // ネット裏だけが高く、赤い鉄骨の柱が立つ。一塁側は青い席、三塁側は細い席が線路ぎわに沿う
      seat(166, 200, 20, [C.coral, 0xb0604f]), seat(128, 163, [17, 19], [0x7f93b5, 0x8c9dba]), seat(203, 252, [17, 9], [0x7f9aa8, 0x8aa3ae]),
      turf(84, 126, [9, 14], { slope: 0.12 }),
    ], roofs: [cover(168, 198, 12, 22, 15.5, 0x8f4238, { frame: 0x7a3a32, post: 9 })] },
    board: { back: 6, y: 5.5, h: 6.5, width: 22, deg: 19 },
    scenery: [{ k: 'NET', from: -60, to: 60, h: 12, color: C.green }, { k: 'ROAD', pts: [[-118, 150], [-92, 20], [-34, -90], [10, -190]], w: 22 }, { k: 'TOWN', r: 330, yaw: 25, near: 150, tall: 0.12, skip: [[200, 330]] }],
  },
  埼玉県営大宮公園野球場: {
    ground: 0x6d7a5f, wall: 0xc9c8c1,
    plan: { stands: [
      // 三塁側は白いコンクリートの長椅子、ネット裏は橙色の個席、一塁側の上段は水色
      seat(84, 154, [21, 24], [0xd9dcd9, 0x9fc0cf], { bench: true }), seat(154, 206, 20, [0xc8674a, 0xd7d5cd]), seat(206, 277, [24, 14], [0xe3e5e2, 0xd5d8d5], { bench: true }),
      ...berm(-81, 82, [11, 15]),
    ] },
    board: { back: 4, y: 7.5, h: 7.5, width: 33, deg: 1.3, foot: { w: 24, color: 0x2f5a44 } },
    scenery: [{ k: 'BUILDING', deg: 34, dist: 26, w: 118, d: 16, h: 11, color: 0xd99b7d, plain: true }, { k: 'WOODS', from: -100, to: 0, near: 8 }, { k: 'WOODS', from: 80, to: 180, near: 10 }, { k: 'BUILDING', deg: -140, dist: 26, w: 60, d: 30, h: 9, color: 0xc4d2d6 }],
  },
  川越初雁球場: {
    ground: 0x6a7758, wall: C.concrete, facade: 'PANEL',
    plan: { stands: [
      // 航空写真で、三塁側はポールまで続き、一塁側は途中で終わって木立になる。どちらも奥行きは8mほど
      seat(163, 194, 10, [0xa9bac6, 0xb4c1ca], { bench: true }), seat(114, 163, 8, [0xa9bac6, 0xb4c1ca], { bench: true }), seat(194, 277, 8.5, [0xa9bac6, 0xb4c1ca], { bench: true }),
      ...berm(-81, 84, 6), turf(84, 112, 6),
    ] },
    // 左翼の後ろから中堅の奥へ新河岸川が流れ、右翼から一塁側は城跡の木立
    scenery: [{ k: 'ROAD', pts: [[-112, 30], [-78, 94], [-30, 140], [34, 186], [75, 214]], w: 8, kind: 'RIVER' }, { k: 'WOODS', from: 15, to: 175, near: 4 }, { k: 'WOODS', from: 40, to: 130, near: 20 }, { k: 'WOODS', from: -60, to: 15, near: 3 }],
  },
  上尾市民球場: {
    ground: 0x65745a, wall: 0xc4c6c4,
    plan: { stands: [
      // 三塁側は白い長椅子が細く続き、一塁側は水色の席が一段深い
      seat(84, 152, [17, 17], [0x9ab6cc, 0x8aa9c2]), seat(152, 208, 11, [0xdfe2e2, 0xd2d6d7]), seat(208, 279, [11, 11], [0xd9dddd, 0xc9cfd1], { bench: true }),
      ...berm(-80, 82, 9),
    ] },
    board: { back: 11, y: 7, h: 9, width: 30, deg: 4.5, foot: { w: 22, color: 0x2f6a4c } },
    scenery: [{ k: 'WOODS', from: -180, to: 180, near: 8 }, { k: 'WOODS', from: -120, to: 20, near: 24 }],
  },
  // --- 4周目：千葉・東京・神奈川・山梨・新潟 ---
  ゼットエーボールパーク: {
    ground: 0x7a7d72, wall: 0xd6d5ce, facade: 'DECKS',
    plan: { stands: [
      seat(126, 164, [19, 21], [0x9fc3d4, 0xc9ced0]), seat(164, 200, 21, [0x7fb4cc, 0x9fc3d4]), seat(200, 248, [21, 15], [0x9fc3d4, 0xc9ced0]),
      ...berm(-85, 85, 13, {}, [-14, 18]), turf(87, 124, [13, 16]), turf(250, 273, 12),
    ], roofs: [cover(165, 199, 9, 23, 16, WHITE, { frame: 0x4a4742, post: 10, crown: 2.4 })] },
    // 濃い青の板。上が弓なりに広がり、下の壁も同じ青
    board: { shape: 'TRAPEZOID', color: 0x274a68, back: 5, y: 7.5, h: 9.5, width: 38, deg: 2, foot: { w: 31, color: 0x2c5478 } },
    scenery: [{ k: 'WOODS', from: -80, to: 95, near: 8 }, { k: 'BUILDING', deg: -150, dist: 34, w: 70, d: 34, h: 16, color: 0xc4c1b8 }, { k: 'ROAD', pts: [[118, -50], [160, -110]], w: 60, kind: 'FIELD', color: 0x5f9a62 }],
  },
  スリーボンドスタジアム八王子: {
    ground: 0x6d7d5d, wall: 0xb2aca3,
    plan: { stands: [
      // ネット裏の奥に2階建ての本部棟。一・三塁側は低い長椅子で、一塁側のほうが短い
      seat(160, 202, 22, [0xb98078, 0xa9a49c]), seat(114, 156, [13, 16], [0xb7bfc4, 0xa7b3bb], { bench: true }), seat(206, 260, [17, 13], [0xb7bfc4, 0xa7b3bb], { bench: true }),
      ...berm(-85, 84, 12, {}, [-14, 10]), turf(86, 112, 12), turf(262, 273, 12),
    ], roofs: [cover(168, 197, 15, 25, 15.5, 0xcfd1ce, { frame: 0x9a968e, post: 10 })] },
    lights: { style: 'FAN', color: 0xb7ab98 },
    board: { back: 8, y: 6, h: 7.5, width: 22, deg: -2 },
    scenery: [{ k: 'WOODS', from: -70, to: 165, near: 8 }, { k: 'TOWN', r: 300, yaw: 15, near: 118, skip: [[-60, 170]] }],
  },
  サーティーフォー保土ケ谷球場: {
    ground: 0x5f6f55, wall: 0xc9b9ae,
    plan: { stands: [
      // 屋根のかかるネット裏〜内野と、少し離れた一・三塁側の席
      seat(122, 160, [21, 22], [0x3f7a5c, 0x4a74ad]), seat(160, 200, 22, [0x3f7a5c, 0x3f7a5c]), seat(200, 238, [22, 21], [0x3f7a5c, 0x4a74ad]),
      seat(90, 119, [19, 20], [0x9fb0bd, 0x8fa3b3]), seat(241, 270, [20, 17], [0x9fb0bd, 0x8fa3b3]), ...berm(-85, 83, 14, {}, [-12, 16]),
    ], roofs: [cover(124, 236, 13, 24, 14.8, 0x767a77, { frame: 0x4fae97, post: 9 })] },
    lights: { round: true },
    board: { back: 12, y: 6.5, h: 10, width: 30, deg: 1.5, foot: { w: 28, color: 0x23332b } },
    scenery: [{ k: 'WOODS', from: -100, to: 170, near: 8 }, { k: 'WOODS', from: -60, to: 60, near: 26 }, { k: 'ROAD', pts: [[-112, 10], [-86, -56]], w: 30, kind: 'LOT' }],
  },
  山日YBS球場: {
    ground: 0x7a7a5e, wall: 0x98968f,
    plan: { stands: [
      // 灰色のスタンドは一・三塁側がいちばん深く、ネット裏は浅い
      seat(96, 150, [22, 24], [0xb3b6bb, 0xc3c6c9]), seat(150, 168, [22, 13], [0xc39a8a, 0xb9babd]), seat(168, 192, 13, [0xc39a8a, 0xb9babd]), seat(192, 210, [13, 22], [0xc39a8a, 0xb9babd]), seat(210, 264, [24, 22], [0xb3b6bb, 0xc3c6c9]),
      ...berm(-84, 83, 21, { colors: [DRY], turf: DRY }, [-20, 20]), turf(85, 94, 16, { colors: [DRY], turf: DRY }), turf(266, 274, 16, { colors: [DRY], turf: DRY }),
    ] },
    lights: { style: 'FAN', color: 0xb5ada0 },
    board: { back: 13, y: 11, h: 8.5, width: 34, foot: { w: 25, color: 0x1a1a1b } },
    scenery: [{ k: 'WOODS', from: -80, to: 80, near: 8 }, { k: 'BIG_TREES', from: 130, to: 230, dist: 30, n: 18, r: 4 }],
  },
  富士北麓公園野球場: {
    ground: 0x6b6a4e, wall: 0xb9bcba,
    plan: { stands: [
      // 芝の土手はなく、林がすぐ外まで来る。スタンドは三塁側が長い
      seat(166, 206, 23, [0x8fa6b8, 0x9fb4c2]), seat(138, 164, [12, 14], [0x9cc0b4, 0x8fb3a8], { bench: true }), seat(206, 240, [22, 16], [0x8fa6b8, 0x9cc0b4]),
      ...berm(-84, 82, 7.5, { slope: 0.1 }, [-14, 12]), turf(84, 136, 7, { slope: 0.1 }), turf(242, 274, 8, { slope: 0.1 }),
    ] },
    board: { back: 9, y: 5.5, h: 6.5, width: 20, deg: -2 },
    scenery: [{ k: 'WOODS', from: -120, to: 140, near: 6 }, { k: 'WOODS', from: -100, to: 100, near: 24 }, { k: 'ROAD', pts: [[-70, -96], [24, -88]], w: 26, kind: 'LOT' }],
  },
  三条パール金属スタジアム: {
    ground: 0x84896c, wall: 0xb3ab9f, facade: 'DECKS',
    plan: { stands: [
      // ネット裏は青緑の個席に白い屋根、一・三塁側は橙色の長椅子
      seat(161, 205, 18, [0x5f9f98, 0x74aaa4]), seat(101, 158, [20, 21], [0xd98a63, 0xdd9770], { bench: true }), seat(208, 266, [21, 19], [0xd98a63, 0xdd9770], { bench: true }),
      ...berm(-84, 84, 17, {}, [-8, 20]), turf(86, 99, 14), turf(268, 274, 14),
    ], roofs: [cover(163, 206, 9, 20, 15.5, WHITE, { frame: 0x9aa1a6, post: 9, crown: 1.2 })] },
    lights: { style: 'FAN' },
    board: { back: 18, y: 8, h: 9, width: 25, deg: 5 },
    scenery: [{ k: 'WOODS', from: -60, to: 85, near: 14 }, { k: 'ROAD', pts: [[-116, 120], [-70, 172]], w: 50, kind: 'LOT' }, { k: 'ROAD', pts: [[60, -70], [104, -10]], w: 26, kind: 'PLAZA', color: 0xcfc6b2 }],
  },
  // --- 5周目：長野・富山・石川・福井 ---
  セキスイハイム松本スタジアム: {
    ground: 0x80866e, wall: 0xdfe1df, facade: 'PANEL',
    plan: { stands: [
      // ポールを越えるまで続くスタンド。下段が橙色、上段が灰色で、ネット裏は灰色だけ
      seat(76, 158, [20, 30], [0xcf8259, 0xa9a7a6, 0xa9a7a6]), seat(158, 202, 30, [0xa3a2a2, 0xb0afae]), seat(202, 292, [30, 22], [0xcf8259, 0xa9a7a6, 0xa9a7a6]),
      ...berm(-66, 74, 20, {}, [-16, 16]),
    ], roofs: [cover(100, 262, 25, 31.5, 19, 0xeef0ef, { frame: 0xc9cccc, post: 14 })] },
    board: { back: 21, y: 9, h: 8, width: 33 },
    scenery: [{ k: 'WOODS', from: 80, to: 130, near: 10 }, { k: 'BIG_TREES', from: -60, to: 70, dist: 22, n: 26, r: 3.4 }, { k: 'ROAD', pts: [[-50, -96], [50, -96]], w: 36, kind: 'LOT' }],
  },
  長野オリンピックスタジアム: {
    ground: 0x7f8a66, wall: 0xb5afa8, facade: 'RIBS',
    plan: { stands: [
      // 2階建て。1階はネット裏から内野が白、外野寄りが薄紫。2階は両翼ともポールの先まで続き、外側を桜の花びらの形の板が囲む
      seat(76, 128, [15, 17], [0xc9c4d0, 0xbdb8c6], { slope: 0.4 }), seat(128, 232, 17, [0xe9e8e6, 0xdfdedd], { slope: 0.4 }), seat(232, 279, [17, 15], [0xc9c4d0, 0xbdb8c6], { slope: 0.4 }),
      seat(76, 142, [31, 38], 0xbdb8c6, UPPER), seat(142, 218, 38, 0xbdb8c6, UPPER), seat(218, 279, [38, 34], 0xbdb8c6, UPPER),
      ...berm(-79, 74, 25, { slope: 0.22 }, [-24, 18]),
    ], petals: { from: 78, to: 278, n: 14, d0: 33, d1: 41.5, y0: 7.5, y1: 26, color: 0xb3b1ab, towers: 33 } },
    board: { back: 26.5, y: 12, h: 8, width: 46, deg: -3.3, foot: { w: 27, color: 0x3a5a4a } },
    scenery: [{ k: 'ROAD', pts: [[-90, -110], [90, -110]], w: 60, kind: 'PLAZA', color: 0xb5b4b0 }, { k: 'WOODS', from: -60, to: 60, near: 12 }],
  },
  富山市民球場アルペンスタジアム: {
    ground: 0x6c7766, wall: 0xe3e2dc, facade: 'ARCH',
    plan: { stands: [
      // 橙色の下段と青灰色の上段。ネット裏は白と橙色のしま
      seat(74, 130, [18, 35], [0xc8765a, 0x8b9fb4, 0x8b9fb4]), seat(130, 160, [35, 37], [0xdedbd4, 0xc8765a, 0xdedbd4]), seat(160, 200, 37, [0xdedbd4, 0xc8765a, 0xdedbd4]), seat(200, 230, [37, 35], [0xdedbd4, 0xc8765a, 0xdedbd4]), seat(230, 273, [35, 18], [0xc8765a, 0x8b9fb4, 0x8b9fb4]),
      ...berm(-85, 72, 20, {}, [-20, 12]),
    ] },
    board: { back: 21, y: 9, h: 10, width: 27, deg: -4, foot: { w: 22, color: 0x2a6a52 } },
    scenery: [{ k: 'WOODS', from: -75, to: 75, near: 12 }, { k: 'ROAD', pts: [[-60, -106], [60, -106]], w: 30, kind: 'PLAZA', color: 0xc2bfb6 }, { k: 'ROAD', pts: [[-150, 20], [-128, -60]], w: 50, kind: 'LOT' }],
  },
  高岡市営城光寺野球場: {
    ground: 0x84856f, wall: 0xcfc3a8,
    plan: { stands: [
      // ネット裏の中央だけ橙色で、まわりは若草色。一・三塁側は低い席が細く続く
      seat(158, 170, 20, [0x8fc4ae, 0x7fb7a2]), seat(170, 196, 20, [0xe0874f, 0xe0874f, 0xc9c4b4]), seat(196, 212, 20, [0x8fc4ae, 0x7fb7a2]),
      seat(94, 152, [11, 11], [0x93bfae, 0x86b3a2], { bench: true, slope: 0.36 }), seat(216, 268, [13, 11], [0x93bfae, 0x86b3a2], { bench: true, slope: 0.36 }),
      ...berm(-85, 84, 8, { slope: 0.16 }, [-18, 22]), turf(86, 92, 8), turf(269, 274, 8),
    ] },
    scenery: [{ k: 'WOODS', from: -80, to: 30, near: 24 }, { k: 'BIG_TREES', from: 30, to: 130, dist: 14, n: 16, r: 3.2 }, { k: 'ROAD', pts: [[-60, -178], [-60, -110]], w: 84, kind: 'TRACK', color: 0xa8644f }, { k: 'ROAD', pts: [[10, 220], [90, 220]], w: 60, kind: 'LOT' }],
  },
  島田球場: {
    ground: 0x7c866c, sideSeats: undefined,
    plan: { stands: [
      // ネット裏は薄い緑の席、一・三塁側は青い長椅子。ポールの手前で終わり、その先は細い芝の土手
      seat(152, 208, 18, [0x8fc4ac, 0x9dccb6]), seat(103, 152, [16, 18], [0x5f86b4, 0x7f9fc4], { bench: true }), seat(208, 257, [18, 16], [0x5f86b4, 0x7f9fc4], { bench: true }),
      ...berm(-82, 82, 12), turf(84, 101, 12), turf(259, 276, 12),
    ] },
  },
  小牧市民球場: {
    ground: 0x7b7c74, sideSeats: undefined,
    plan: { stands: [
      // 同じ奥行きのU字形のスタンドがポールまで続く。ネット裏は橙色、一塁側は水色の長椅子、三塁側は灰色
      seat(150, 210, 18, [0xc4694a, 0xcd7a58]), seat(85, 150, [19, 19], [0x8fbccb, 0x9cc5d2], { bench: true }), seat(210, 275, [19, 19], [0xa3a8ab, 0xafb3b5], { bench: true }),
      ...berm(-83, 83, 13),
    ] },
  },
  石川県立野球場: {
    ground: 0x6f7864, wall: 0xaaa9a3, facade: 'RIBS',
    plan: { stands: [
      // 折れ線の形のスタンド。ネット裏は水色、その両わきは薄い赤茶、外野寄りは青
      seat(162, 200, 17, [0x86bac4, 0x86bac4]), seat(125, 162, 17, [0xc4a69a, 0xb99a8e], { bench: true }), seat(92, 125, [12, 17], [0x6f97c0, 0x7ea3c8], { bench: true }), seat(200, 237, 17, [0xc4a69a, 0xb99a8e], { bench: true }), seat(237, 268, [17, 12], [0x6f97c0, 0x7ea3c8], { bench: true }),
      seat(-86, -16, 10, [0x8f8c88], { bench: true, slope: 0.3 }), turf(-16, 14, 7, { crowd: 0 }), seat(14, 86, 10, [0x8f8c88], { bench: true, slope: 0.3 }),
    ] },
    board: { back: 8, y: 6.5, h: 8, width: 31, deg: -1.5 },
    scenery: [{ k: 'WOODS', from: -180, to: 180, near: 10 }, { k: 'ROAD', pts: [[30, 170], [120, 150]], w: 56, kind: 'SAND' }],
  },
  弁慶スタジアム: {
    ground: 0x7d806f, wall: 0xc4b18f, facade: 'DECKS',
    plan: { stands: [
      // ネット裏の白い骨組みの屋根が目印。一・三塁側は青い長椅子
      seat(161, 199, 19, [0xc79a8c, 0xc79a8c, 0xa9aeb4]), seat(106, 157, [17, 19], [0x7fa6cb, 0x6f98c2], { bench: true }), seat(203, 256, [19, 17], [0x7fa6cb, 0x6f98c2], { bench: true }),
      ...berm(-84, 84, 11, {}, [-14, 12]), turf(86, 104, 11), turf(258, 274, 11),
    ], roofs: [cover(161, 199, 10, 22, 16.5, 0xf0eee6, { frame: 0xf0eee6, post: 10, crown: 3 })] },
    board: { back: 12, y: 6, h: 7.5, width: 27, deg: -1.5 },
    scenery: [{ k: 'ROAD', pts: [[-104, -20], [-60, -88]], w: 40, kind: 'LOT' }, { k: 'ROAD', pts: [[122, -60], [96, -140]], w: 60, kind: 'TRACK', color: 0xa8644f }, { k: 'ROAD', pts: [[118, 150], [140, 60]], w: 40, kind: 'LOT' }],
  },
  // --- 6周目：福井・東海 ---
  'セーレン・ドリームスタジアム': {
    ground: 0x7a7a68, wall: 0xc6c8c4,
    plan: { stands: [
      // 青い席の区画がネット裏の両わきにあり、その外側は低く浅い席になる
      seat(163, 201, 16, [0x8fb0c0, 0xb7bdbd]), seat(128, 161, 19, [0x5f88a8, 0x6f97b4]), seat(203, 230, 19, [0x5f88a8, 0x6f97b4]), seat(102, 126, [12, 13], [0xc2937c, 0xb9bcbb]), seat(233, 262, [13, 10], [0xc2937c, 0xb9bcbb]),
      ...berm(-85, 84, 20, { slope: 0.2 }, [-10, 18]), turf(86, 100, 12), turf(264, 274, 12),
    ], roofs: [cover(164, 200, 7, 18, 14.6, 0xdfe2e0, { frame: 0x8f979b, post: 8 })] },
    board: { back: 21, y: 8.5, h: 8, width: 28, deg: 2.6, foot: { w: 20, color: 0x41605f } },
    scenery: [{ k: 'WOODS', from: 215, to: 262, near: 30 }, { k: 'BIG_TREES', from: -70, to: 80, dist: 16, n: 26, r: 3.2 }, { k: 'ROAD', pts: [[-40, -88], [50, -88]], w: 30, kind: 'PLAZA', color: 0xa79f94 }],
  },
  敦賀市総合運動公園野球場: {
    ground: 0x85877b, wall: 0xdcdcd6,
    plan: { stands: [
      // 一・三塁側はクリーム色の細い長椅子、ネット裏の両わきに薄い藤色の席
      seat(163, 197, 16, [0x7ba7b8, 0x8fbcae]), seat(139, 161, 18, [0xb9bccb, 0xc7c9d3]), seat(199, 221, 18, [0xb9bccb, 0xc7c9d3]), seat(99, 137, [11, 12], [0xd9c08a, 0xcfb67f], { bench: true }), seat(223, 261, [12, 11], [0xd9c08a, 0xcfb67f], { bench: true }),
      ...berm(-86, 86, 14, { slope: 0.2 }, [-10, 14]), turf(88, 97, 12), turf(263, 273, 12),
    ] },
    board: { back: 15, y: 6.5, h: 7.5, width: 25, deg: 1, foot: { w: 24, color: 0x2a3a34 } },
    scenery: [{ k: 'ROAD', pts: [[112, -10], [70, -76]], w: 40, kind: 'LOT' }, { k: 'WOODS', from: -50, to: 40, near: 12 }, { k: 'BIG_TREES', from: 150, to: 215, dist: 26, n: 18, r: 3.6 }],
  },
  浜松球場: {
    ground: 0x68755a, wall: 0xb9b6aa,
    plan: { stands: [
      // ネット裏は緑、一・三塁側は橙色。境目は通路で分かれる
      seat(102, 146, [23, 29], [0xc9694a, 0xc06344]), seat(146, 214, 27, [0x6aa884, 0x4f8a6a]), seat(214, 258, [29, 23], [0xc9694a, 0xc06344]),
      ...berm(-84, 84, 22, {}, [-16, 26]), turf(86, 100, 18), turf(260, 274, 18),
    ] },
    // 中堅の正面に黒い壁、その右隣に得点板
    screen: { w: 18, h: 10, color: 0x1a1c1e, deg: -3 }, board: { deg: 7.4, width: 22, low: 3 },
    scenery: [{ k: 'WOODS', from: -80, to: 90, near: 6 }, { k: 'WOODS', from: -60, to: 60, near: 22 }, { k: 'ROAD', pts: [[-124, -20], [-84, -90]], w: 50, kind: 'LOT' }, { k: 'ROAD', pts: [[140, 20], [118, -80]], w: 60, kind: 'TRACK', color: 0xa8644f }],
  },
  岡崎レッドダイヤモンドスタジアム: {
    ground: 0x7b7d6c, wall: 0xe0e2e0,
    plan: { stands: [
      seat(98, 142, [21, 25], [0x8fb9c4, 0xa3c4cc]), seat(142, 218, 23, [0x6fa9b8, 0x8fb9c4]), seat(218, 262, [25, 21], [0x8fb9c4, 0xa3c4cc]),
      ...berm(-84, 84, 14, {}, [-15, 17]), turf(86, 96, 14), turf(264, 274, 14),
    ], roofs: [cover(140, 220, 10, 25.5, 17, 0xb5d0dc, { frame: 0x6f8f9f, post: 11, crown: 1.6 })] },
    board: { back: 16, y: 8, h: 9, width: 28, deg: 1.5, foot: { w: 26, color: 0x22324c } },
    scenery: [{ k: 'WOODS', from: -100, to: 100, near: 8 }, { k: 'WOODS', from: -80, to: 80, near: 26 }, { k: 'ROAD', pts: [[-120, -60], [-60, -130]], w: 50, kind: 'LOT' }],
  },
  熱田愛知時計120スタジアム: {
    ground: 0x74786a, wall: 0xb6b3a8,
    plan: { stands: [
      // 前のほうが青い長椅子、奥が橙色。スタンドの後ろに高い緑の網が続く
      seat(110, 150, [14, 18], [0x5f86c0, 0x9aa1a6], { bench: true }), seat(150, 214, 17, [0x8a9fc0, 0xd07f55]), seat(214, 262, [17, 11], [0x5f86c0, 0xd07f55], { bench: true }),
      ...berm(-85, 84, 7.5, { slope: 0.16 }, [-8, 14]), turf(86, 108, 8), turf(264, 273, 8),
    ] },
    board: { back: 9, y: 5.5, h: 6.5, width: 18, deg: 1.5 },
    scenery: [{ k: 'NET', from: 195, to: 262, h: 17, color: 0x3f7f5f }, { k: 'WOODS', from: -80, to: 60, near: 5 }, { k: 'TOWN', r: 300, yaw: 35, near: 112, tall: 0.15, skip: [[-60, 60]] }, { k: 'ROAD', pts: [[112, 70], [96, -30]], w: 34, kind: 'LOT' }, { k: 'ROAD', pts: [[0, 262], [90, 142], [156, 50]], w: 34, kind: 'RIVER' }],
  },
  ぎふしん長良川球場: {
    ground: 0x7a7a6a, wall: 0xb9b2a2, facade: 'RIBS',
    plan: { stands: [
      // 青緑の席が半円の外壁いっぱいまで広がり、外周の上だけ白い屋根がかぶさる。ネット裏の中央は橙色
      seat(84, 140, [15, 30], [0x3f9f9c, 0x5fb4b0]), seat(140, 169, [30, 23], [0x3f9f9c, 0x5fb4b0]), seat(169, 191, 23, [0xd98a4f, 0x5fb4b0]), seat(191, 220, [23, 30], [0x3f9f9c, 0x5fb4b0]), seat(220, 276, [30, 15], [0x3f9f9c, 0x5fb4b0]),
      seat(-84, -27, 18, [0xcfcdc4], { bench: true, slope: 0.34 }), turf(-27, 1, 8, { crowd: 0 }), seat(1, 82, 18, [0xcfcdc4], { bench: true, slope: 0.34 }),
    ], roofs: [
      cover(138, 180, [20, 13], [32.5, 25.5], 19, 0xe9ebea, { frame: 0xb9b2a2, post: 13 }), cover(180, 224, [13, 20], [25.5, 32.5], 19, 0xe9ebea, { frame: 0xb9b2a2, post: 13 }),
      cover(-84, -28, 11, 19.5, 12.5, 0xe9ebea, { frame: 0xb9bcbc, post: 7 }), cover(2, 82, 11, 19.5, 12.5, 0xe9ebea, { frame: 0xb9bcbc, post: 7 }),
    ] },
    board: { back: 10, y: 6.5, h: 8.5, width: 28, deg: -7.5, foot: { w: 26, color: 0x24302b } },
    scenery: [{ k: 'WOODS', from: 85, to: 160, near: 6 }, { k: 'BUILDING', deg: 146, dist: 84, w: 80, d: 80, h: 16, color: 0xc3c8c8, top: 'ARCH' }, { k: 'ROAD', pts: [[126, 80], [126, 0]], w: 34, kind: 'FIELD', color: 0x4f8f82 }],
  },
  // --- 7周目：岐阜・三重・滋賀・京都 ---
  大垣市営北公園野球場: {
    ground: 0x6b7560, wall: 0xc9c7bf,
    plan: { stands: [
      // 橙色と青の席が区画ごとに入れかわる
      seat(158, 210, 15, [0x7fa3c0, 0xc75f42]), seat(127, 155, [13, 14], [0x6f97b8, 0x7fa3c0]), seat(213, 242, [14, 13], [0x6f97b8, 0x7fa3c0]), seat(82, 125, [12, 13], [0xc75f42, 0xb9573d]), seat(244, 279, [13, 12], [0xc75f42, 0xb9573d]),
      ...berm(-79, 80, 7, { slope: 0.16 }, [-12, 12]),
    ] },
    board: { back: 9, y: 5.5, h: 7, width: 21 },
    scenery: [{ k: 'ROAD', pts: [[-150, 170], [-96, 70]], w: 44, kind: 'TRACK', color: 0xa8644f }, { k: 'WOODS', from: 225, to: 290, near: 6 }, { k: 'WOODS', from: 20, to: 70, near: 10 }, { k: 'TOWN', r: 300, yaw: 30, near: 130, tall: 0.08, skip: [[-90, 40]] }],
  },
  津球場公園内野球場: {
    ground: 0x7a7e78, wall: 0xcfcdc6,
    plan: { stands: [
      // 低く細いスタンドが、外野までほぼ一周する
      seat(158, 202, 15, [0x9fc0cf, 0xb9c3c6]), seat(90, 155, [11, 13], [0xe0dccf, 0xd3cfc2], { bench: true, slope: 0.4 }), seat(205, 270, [13, 11], [0xe0dccf, 0xd3cfc2], { bench: true, slope: 0.4 }),
      seat(-86, -13, 11, [0x9a9b9a], { bench: true, slope: 0.32 }), turf(-13, 14, 8, { crowd: 0 }), seat(14, 86, 11, [0x9a9b9a], { bench: true, slope: 0.32 }),
    ] },
    lights: { color: 0x8fbfa8 },
    board: { back: 9, y: 5.5, h: 8, width: 24, deg: 0.5 },
    scenery: [{ k: 'ROAD', pts: [[106, 170], [112, -120]], w: 14 }, { k: 'TOWN', r: 320, yaw: 5, near: 122, tall: 0.12, skip: [[20, 60]] }, { k: 'BIG_TREES', from: 15, to: 80, dist: 9, n: 12, r: 2.8 }, { k: 'ROAD', pts: [[-50, -100], [80, -100]], w: 34, kind: 'LOT' }],
  },
  四日市市営霞ヶ浦第一野球場: {
    ground: 0x76785f, wall: 0xc4c1b6, source: 'INSIDE',
    plan: { stands: [
      // 三塁側は白と水色、ネット裏は薄い赤茶、一塁側は灰青色
      seat(154, 210, 16, [0xc9a194, 0xbf978a]), seat(108, 151, [13, 15], [0x8fa3b3, 0x9fb0bc], { bench: true }), seat(213, 263, [15, 11], [0xd7e0e4, 0x9fc3d4], { bench: true }),
      ...berm(-85, 85, 7.5, { slope: 0.2, crowd: 1.6 }, [-9, 18]), turf(87, 106, 8), turf(265, 273, 8),
    ] },
    lights: { color: C.brown },
    board: { shape: 'STEPPED', color: 0x2c5a48, back: 9, y: 5.5, h: 7.5, width: 28, deg: 4 },
    scenery: [{ k: 'WATER', from: -62, to: 12, near: 44 }, { k: 'BIG_TREES', from: -80, to: 20, dist: 12, n: 20, r: 3.4 }, { k: 'PYLON', deg: 22, dist: 95, h: 46 }, { k: 'ROAD', pts: [[-128, 60], [-112, -60]], w: 70, kind: 'FIELD', color: 0x4f6f5c }, { k: 'WOODS', from: 90, to: 200, near: 12 }],
  },
  マイネットスタジアム皇子山: {
    ground: 0x74806a, wall: 0x7d858b, facade: 'RIBS',
    plan: { stands: [
      // 三塁側は白っぽい水色、一塁側は青みの強い水色。ネット裏を折れ板の白い屋根がおおう
      seat(152, 207, 28, [0x4f7f78, 0x9fbfcb, 0x9fbfcb]), seat(92, 150, [20, 26], [0x86b6cf, 0x9fc6d8]), seat(209, 268, [25, 17], [0xcfe0e8, 0xb9d3df]),
      ...berm(-85, 84, 9.5, { slope: 0.2 }, [-8, 18]), turf(86, 92, 11), turf(268, 274, 11),
    ], roofs: [[153, 162], [162, 171], [171, 180], [180, 189], [189, 198], [198, 207]].map(([a, b]) => cover(a, b, 8, 30, 18.4, 0xe4e7e6, { frame: 0x9aa1a6, post: 13, crown: 2.2 })) },
    board: { back: 11, y: 7, h: 8, width: 27, deg: 3, foot: { w: 22, color: 0x23292b } },
    scenery: [{ k: 'WATER', from: 60, to: 150, near: 120 }, { k: 'WOODS', from: 120, to: 240, near: 8 }, { k: 'ROAD', pts: [[-110, 190], [-90, 100]], w: 60, kind: 'SAND', color: 0xcfc9b8 }, { k: 'BUILDING', deg: -10, dist: 120, w: 60, h: 18, color: 0xc9cac6 }],
  },
  オセアンBC彦根球場: {
    ground: 0x7d8070, wall: 0x8d8678,
    plan: { stands: [
      // 灰白色の長椅子が一・三塁側をポールの手前まで埋める。ネット裏は薄い青緑
      seat(150, 210, 18, [0xa9bfc4, 0xb9c6c6]), seat(84, 148, [12, 16], [0xc6c9c6, 0xb9bdbb], { bench: true }), seat(212, 277, [16, 12], [0xc6c9c6, 0xb9bdbb], { bench: true }),
      ...berm(-81, 82, 12, {}, [-12, 28]),
    ] },
    scenery: [{ k: 'HILL', deg: 40, dist: 120, r: 110, h: 34, color: 0x5f7f50, trees: true }, { k: 'BIG_TREES', from: -60, to: 70, dist: 16, n: 26, r: 3.2 }, { k: 'ROAD', pts: [[-112, -40], [-88, -120]], w: 60, kind: 'TRACK', color: 0xa8604c }, { k: 'ROAD', pts: [[60, -80], [120, -10]], w: 50, kind: 'LOT' }],
  },
  わかさスタジアム京都: {
    ground: 0x67745c, wall: 0xb3aea2,
    plan: { stands: [
      // 外野寄りから黄土色、赤茶、ネット裏は灰紫と、区画ごとに色が変わる
      seat(154, 206, 29, [0x8a83a0, 0x8f8f98]), seat(120, 152, [29, 31], [0xb0786c, 0xa96f68]), seat(98, 118, [22, 28], [0xc9b98a, 0xc2b07e]), seat(208, 240, [31, 29], [0xb0786c, 0xa96f68]), seat(242, 262, [28, 22], [0xc9b98a, 0xc2b07e]),
      ...berm(-85, 84, 15, {}, [-14, 30]), turf(86, 96, 14), turf(264, 274, 14),
    ], roofs: [cover(163, 197, 19, 30, 19.4, 0x9a9da0, { frame: 0x7d8286, post: 15 })] },
    // 正面は深緑の壁で、画面はその右翼寄りの隣に立つ
    screen: { w: 20, h: 9.5, color: 0x2a5243, deg: 0 }, board: { deg: 11.6, width: 28, low: 3.2 },
    scenery: [{ k: 'WOODS', from: -95, to: 60, near: 6 }, { k: 'BIG_TREES', from: -60, to: 60, dist: 20, n: 20, r: 4.6 }, { k: 'WOODS', from: 200, to: 262, near: 8 }, { k: 'ROAD', pts: [[142, 190], [150, 60]], w: 60, kind: 'TRACK', color: 0xa8644f }, { k: 'ROAD', pts: [[124, -10], [78, -110]], w: 40, kind: 'FIELD', color: 0xb5a98a }],
  },
  // --- 8周目：京都・大阪・兵庫・奈良 ---
  太陽が丘球場: {
    ground: 0x7d8a66,
    plan: { stands: [
      // スタンドというより、ネット裏と一・三塁側に低い席が置かれた球場
      seat(162, 198, 12, [0x6f9a80, 0x9aa79c]), seat(112, 152, [8, 9], [0x9fc0cb], { bench: true, slope: 0.34 }), seat(208, 252, [9, 8], [0x9fc0cb], { bench: true, slope: 0.34 }),
      ...berm(-85, 85, 7, { slope: 0.12 }, [-26, 12]), turf(87, 110, 6, { slope: 0.12 }), turf(254, 273, 6, { slope: 0.12 }),
    ] },
  },
  大阪シティ信用金庫スタジアム: {
    ground: 0x767a6c, wall: 0xb3b3ae,
    plan: { stands: [
      // 紺から水色へ。スタンドのふちに薄い白い屋根がまわり、ネット裏の上を黄色い大アーチがまたぐ
      seat(98, 140, [12, 23], [0x7f98b8, 0x8fa9c2]), seat(140, 220, 25, [0x43598a, 0x7f98b8]), seat(220, 265, [23, 12], [0x7f98b8, 0x8fa9c2]),
      ...berm(-85, 84, 9, {}, [-18, 16]), turf(86, 96, 10), turf(267, 274, 10),
    ], roofs: [cover(112, 248, 20, 27.5, 17.5, 0xd9dddd, { frame: 0x9aa1a6, post: 12 })] },
    board: { back: 10.5, y: 8, h: 8, width: 40, foot: { w: 24, color: 0x1b1d20 } },
    scenery: [{ k: 'BIG_ARCH', a: [-78, -2], b: [71, -8], mid: [0, -24], h: 27, r: 1.5, color: 0xd9b45a }, { k: 'WATER', from: -120, to: 60, near: 130 }, { k: 'BIG_TREES', from: -80, to: 90, dist: 18, n: 30, r: 3.2 }, { k: 'ROAD', pts: [[-60, -96], [60, -96]], w: 26, kind: 'PLAZA', color: 0xb0a896 }, { k: 'ROAD', pts: [[-124, 110], [-124, 0]], w: 46, kind: 'LOT' }],
  },
  南港中央野球場: {
    ground: 0x72745f, wall: 0xb9b8b0,
    plan: { stands: [
      // ネット裏は赤い個席、一・三塁側は灰青色の長椅子
      seat(155, 206, 20, [0xcf5a44, 0xc7523d]), seat(108, 152, [14, 17], [0x8d9dab, 0x9aa8b3], { bench: true }), seat(209, 254, [17, 14], [0x8d9dab, 0x9aa8b3], { bench: true }),
      ...berm(-85, 85, 11, {}, [-14, 11]), turf(87, 106, 11), turf(256, 273, 11),
    ] },
    board: { back: 12, y: 6.5, h: 8, width: 25, deg: -1.2 },
    scenery: [{ k: 'RAIL', deg: -38, dist: 44, color: 0x3aa06a, deck: 11 }, { k: 'WOODS', from: -80, to: 90, near: 4 }, { k: 'BIG_TREES', from: 100, to: 250, dist: 16, n: 24, r: 3.4 }],
  },
  明石トーカロ球場: {
    wall: 0xcfc8b8,
    plan: { stands: [
      // 三塁側は橙色の浅い席、ネット裏は水色、一塁側は橙色と灰色のしまの深い席
      seat(157, 206, 23, [0x7fb3c4, 0x9cc4cf]), seat(113, 154, [22, 24], [0xc9785a, 0x9a9c9c, 0xc9785a]), seat(208, 248, [13, 11], [0xd0906f, 0xcdb79a], { bench: true }),
      ...berm(-86, 84, 9, {}, [-10, 18]), turf(86, 111, 11), turf(250, 272, 9),
    ] },
    board: { back: 10.5, y: 7, h: 8.5, width: 27, deg: 3, foot: { w: 24, color: 0x1f3a30 } },
  },
  さとやくスタジアム: {
    ground: 0x6b7560, wall: 0xd6d5cf,
    plan: { stands: [
      // 座席はネット裏が中心で、内野の外野寄りから外野まで芝の土手が続く
      seat(158, 206, 21, [0x9a7350, 0xa98360], { bench: true }), seat(134, 158, [18, 21], [0x5f86b0, 0x86a3bd]), seat(206, 236, [21, 14], [0x5f86b0, 0x86a3bd]),
      turf(84, 132, 14), turf(238, 275, 13), ...berm(-83, 82, 14, {}, [-16, 10]),
    ], roofs: [cover(159, 206, 8, 23, 16, 0xcdd2d0, { frame: 0x4a4f55, post: 10, crown: 1.6 })] },
    board: { back: 15, y: 7, h: 8, width: 27, deg: -4 },
    scenery: [{ k: 'WOODS', from: -80, to: 110, near: 6 }, { k: 'WOODS', from: 215, to: 275, near: 8 }, { k: 'ROAD', pts: [[-70, -120], [0, -100]], w: 40, kind: 'LOT' }],
  },
  大和郡山市営球場: {
    ground: 0x84896c,
    plan: { stands: [
      // 低い長椅子が細く続くだけの、見通しのよい球場
      seat(160, 200, 11, [0xc3a596, 0xb99a8b]), seat(108, 154, [8, 9], [0xc9ab9b], { bench: true, slope: 0.36 }), seat(206, 262, [9, 8], [0xd6cbb9], { bench: true, slope: 0.36 }),
      ...berm(-84, 84, 10, { slope: 0.2 }, [-10, 32]), turf(86, 106, 8, { slope: 0.16 }), turf(264, 274, 8, { slope: 0.16 }),
    ] },
    screen: { w: 16, h: 8.6, color: 0x24352c, deg: 1.5 }, board: { deg: 13, width: 18, low: 2 },
    scenery: [{ k: 'ROAD', pts: [[-140, 160], [-126, 40]], w: 80, kind: 'FIELD', color: 0x6f8f55 }, { k: 'BUILDING', deg: 122, dist: 40, w: 62, d: 50, h: 15, color: 0x7f8ea0 }, { k: 'ROAD', pts: [[-110, -30], [-20, -100]], w: 60, kind: 'FIELD', color: 0xb9b59e }, { k: 'TOWN', r: 380, yaw: 10, near: 190, skip: [[-100, 40]] }],
  },
  // --- 9周目：和歌山・鳥取・島根 ---
  紀三井寺公園野球場: {
    ground: 0x7b7f6e,
    plan: { stands: [
      // ネット裏は若草色、一・三塁側は白い長椅子
      seat(152, 208, 16, [0xa9cbb4, 0xb9d3c2]), seat(98, 150, [17, 17], [0xdedbd0, 0xd3cdc0], { bench: true }), seat(210, 247, [15, 14], [0xdedbd0, 0xd3cdc0], { bench: true }), seat(252, 275, [13, 12], [0xa9cbb4], { bench: true }),
      ...berm(-83, 84, 12, {}, [-14, 24]), turf(86, 96, 12),
    ] },
    scenery: [{ k: 'HILL', deg: -34, dist: 190, r: 100, h: 46, color: 0x47703c, trees: true }, { k: 'TOWN', r: 235, yaw: 35, near: 165, tall: 0.1, skip: [[60, 300]] }, { k: 'ROAD', pts: [[-122, 60], [-110, -10]], w: 56, kind: 'LOT' }, { k: 'ROAD', pts: [[-116, -50], [-82, -200]], w: 104, kind: 'TRACK', color: 0xa8644f }, { k: 'ROAD', pts: [[60, -150], [160, -125]], w: 84, kind: 'TRACK', color: 0xa8644f }, { k: 'BIG_TREES', from: 100, to: 160, dist: 22, n: 18, r: 4 }],
  },
  上富田スポーツセンター野球場: {
    ground: 0x7a8060, source: 'AERIAL',
    plan: { stands: [
      // ネット裏と一塁側に、低い席の区画があるだけ。三塁側と外野は土手
      seat(158, 200, 14, [0x8a8f82, 0x9a7f72]), seat(130, 156, [11, 12], [0xa8776a, 0x8a8f82], { bench: true, slope: 0.4 }),
      ...berm(-85, 85, 8, { slope: 0.2 }, [-24, 8]), turf(87, 128, 9, { slope: 0.2 }), turf(202, 273, 9, { slope: 0.2 }),
    ] },
    board: { back: 10, y: 5.5, h: 6.5, width: 20, deg: -7.5 },
    scenery: [{ k: 'BIG_TREES', from: 20, to: 130, dist: 12, n: 26, r: 3.6 }, { k: 'WOODS', from: 140, to: 185, near: 16 }, { k: 'ROAD', pts: [[-70, 232], [45, 232]], w: 75, kind: 'FIELD', color: 0x55704c }, { k: 'BUILDING', deg: -19, dist: 32, w: 36, d: 22, h: 9, color: 0x6b737a }, { k: 'ROAD', pts: [[-100, 80], [-70, 130]], w: 26, kind: 'LOT' }],
  },
  ヤマタスポーツパーク野球場: {
    ground: 0x74795f,
    plan: { stands: [
      // 白い屋根のネット裏、その両わきの橙色の個席、外野寄りの青い長椅子
      seat(162, 197, 22, [0xd9d5c9, 0xc9c7bf]), seat(135, 160, [19, 21], [0xdb9a5c, 0xcf8d52]), seat(199, 229, [21, 19], [0xdb9a5c, 0xcf8d52]), seat(94, 133, [11, 14], [0x5f8fd0, 0x6f97cf], { bench: true }), seat(231, 268, [14, 12], [0x5f8fd0, 0x6f97cf], { bench: true }),
      ...berm(-85, 84, 8, { slope: 0.16 }, [-13, 9]), turf(86, 92, 9), turf(270, 274, 9),
    ], roofs: [cover(161, 198, 9, 24, 16.5, 0xd9dedf, { frame: 0x9aa1a6, post: 10, crown: 1.4 })] },
    board: { back: 10, y: 5.5, h: 6.5, width: 23, deg: -1.4 },
    scenery: [{ k: 'WOODS', from: -20, to: 100, near: 12 }, { k: 'WOODS', from: -10, to: 90, near: 28 }, { k: 'ROAD', pts: [[-118, 120], [-122, 230]], w: 70, kind: 'TRACK', color: 0xb5806c }, { k: 'ROAD', pts: [[20, -120], [24, -210]], w: 80, kind: 'FIELD', color: 0x55704c }],
  },
  どらドラパーク米子市民球場: {
    ground: 0x7f8568, wall: 0xc1bdb2, facade: 'RIBS',
    plan: { stands: [
      // 改修後の写真から：ネット裏は緑の個席に白い屋根、一・三塁側は赤茶色の席
      seat(156, 204, 25, [0x2f6a4c, 0x3a7558]), seat(82, 154, [9, 26], [0x9c5f4f, 0x935646]), seat(206, 252, [26, 18], [0x9c5f4f, 0x935646]), seat(252, 275, [18, 13], [0x6f8fb5, 0x7f9abb]),
      ...berm(-83, 80, 14, { colors: [DRY], turf: DRY }, [-20, 8]),
    ], roofs: [cover(157, 203, 10, 27, 18, 0xcfd3d3, { frame: 0x4a4f55, post: 12, crown: 1.4 })] },
    lights: { style: 'FAN' },
    board: { back: 16.5, y: 6.5, h: 7.5, width: 22, deg: -5.5 },
    scenery: [{ k: 'BIG_TREES', from: -80, to: 70, dist: 12, n: 34, r: 3.6 }, { k: 'ROAD', pts: [[122, 60], [122, -60]], w: 44, kind: 'SAND' }, { k: 'BUILDING', deg: -112, dist: 34, w: 40, d: 18, h: 9, color: 0xd3d5d2 }],
  },
  島根県立浜山公園野球場: {
    ground: 0x79806a, source: 'AERIAL',
    plan: { stands: [
      // ネット裏から内野の角までを、1枚の白い大屋根がおおう
      seat(147, 225, 26, [0xa9adb0, 0xbabdbf]), seat(96, 145, [12, 16], [0xd8d0bd, 0xcdc4b0], { bench: true }), seat(227, 268, [16, 13], [0xd8d0bd, 0xcdc4b0], { bench: true }),
      ...berm(-85, 85, 8, { slope: 0.2 }, [-9, 14]), turf(87, 94, 10), turf(270, 274, 10),
    ], roofs: [cover(148, 224, 9, 29, 17.5, 0xd3d8d9, { frame: 0x8f979b, post: 12, crown: 3 })] },
    board: { back: 10, y: 6, h: 7.5, width: 23, deg: 1.5 },
    scenery: [{ k: 'WOODS', from: -80, to: 90, near: 5 }, { k: 'WOODS', from: -50, to: 80, near: 22 }, { k: 'ROAD', pts: [[118, -40], [80, -110]], w: 44, kind: 'LOT' }, { k: 'BUILDING', deg: -132, dist: 34, w: 34, d: 24, h: 9, color: 0xc4c0b4 }],
  },
  松江市営野球場: {
    ground: 0x656c50, source: 'AERIAL',
    plan: { stands: [
      // 屋根のあるネット裏は浅く、その両わきに水色の席、外野寄りはコンクリートの段
      seat(161, 203, 18, [0xb9bcbc, 0xa9acac]), seat(148, 159, 15, [0x86bcd0, 0x86bcd0]), seat(205, 215, 15, [0x86bcd0, 0x86bcd0]), seat(100, 146, [12, 14], [0xa8a498, 0x9a978c], { bench: true }), seat(217, 262, [14, 12], [0xa8a498, 0x9a978c], { bench: true }),
      ...berm(-84, 84, 20, {}, [-14, 17]), turf(86, 98, 14), turf(264, 274, 14),
    ], roofs: [cover(160, 204, 7, 20, 15.5, 0xd0d6d6, { frame: 0x8f979b, post: 9, crown: 1.2 })] },
    board: { back: 21.5, y: 8.5, h: 7.5, width: 23, deg: 1 },
    scenery: [{ k: 'WOODS', from: -100, to: 110, near: 6 }, { k: 'WOODS', from: -60, to: 60, near: 22 }, { k: 'WOODS', from: 120, to: 235, near: 10 }, { k: 'ROAD', pts: [[-112, -30], [-86, -80]], w: 36, kind: 'LOT' }],
  },
  // --- 10周目：岡山・広島・山口・徳島（オロナミンC球場は航空写真が工事中のため、写真で決めた前の値のまま） ---
  エイコンスタジアム: {
    ground: 0x6f745c, wall: 0x7f8a80, backdrop: ['TREES', 'HILLS'],
    plan: { stands: [
      // 若草色の細い席が一・三塁側に続く、山あいの球場。ネット裏は緑の小屋に白い屋根
      seat(163, 198, 12, [0x3f7a62, 0x8fc4ae]), seat(88, 150, [8, 9], [0x8fc4ae, 0x9fccb8], { bench: true, slope: 0.4 }), seat(210, 274, [9, 8], [0x8fc4ae, 0x9fccb8], { bench: true, slope: 0.4 }),
      ...berm(-85, 85, 7, { colors: [DRY], turf: DRY, slope: 0.2 }, [-14, 10]),
    ], roofs: [cover(166, 194, 7, 14, 13.4, 0xd9dcd9, { frame: 0x3f7a62, post: 7 })] },
    board: { color: 0x15181b, back: 9, y: 6, h: 8.5, width: 23, deg: -2, foot: { w: 22, color: 0x15181b } },
    scenery: [{ k: 'NET', from: 92, to: 128, h: 11, color: 0x4f8f78 }, { k: 'WOODS', from: -100, to: -20, near: 8 }, { k: 'WOODS', from: 120, to: 240, near: 8 }, { k: 'HILL', deg: -40, dist: 60, r: 80, h: 26, color: 0x5a7a48, trees: true }, { k: 'ROAD', pts: [[20, 158], [104, 116]], w: 24, kind: 'LOT' }],
  },
  ぶんちゃんしまなみ球場: {
    ground: 0x7f8c66, wall: 0xb5b8b4,
    plan: { stands: [
      // 緑の席が両ポールまで続く。外野は芝の土手の上に、コンクリートの通路と席が輪になる
      // ポール寄りは、壁のすぐ外に芝の区画があり、席はその後ろへ下がる
      seat(114, 150, [20, 22], [0x7fa890, 0x8fb39c]), seat(150, 210, 20, [0x4f8a63, 0x7fa890]), seat(210, 246, [22, 20], [0x7fa890, 0x8fb39c]),
      turf(83, 114, [5, 8.5], { crowd: 0, slope: 0.04 }), turf(246, 277, [8.5, 5], { crowd: 0, slope: 0.04 }),
      seat(83, 114, [15, 20], [0x7fa890, 0x8fb39c], { d0: [5, 8.5], y0: 5.6 }), seat(246, 277, [20, 15], [0x7fa890, 0x8fb39c], { d0: [8.5, 5], y0: 5.6 }),
      ...berm(-82, 82, 12.8, {}, [-13, 13]), seat(-82, -13, 17.4, [0x4f8a63], { d0: 12.8, y0: 5.8, bench: true, slope: 0.4 }), seat(13, 82, 17.4, [0x4f8a63], { d0: 12.8, y0: 5.8, bench: true, slope: 0.4 }),
    ] },
    lights: { style: 'TWIN' },
    board: { back: 18, y: 7.5, h: 8, width: 26, deg: 0 },
    scenery: [{ k: 'WOODS', from: -100, to: 100, near: 16 }, { k: 'WOODS', from: -80, to: 80, near: 32 }, { k: 'ROAD', pts: [[104, 40], [98, -20], [60, -78]], w: 14 }, { k: 'ROAD', pts: [[-20, -84], [20, -84]], w: 20, kind: 'PLAZA', color: 0xb5b3aa }],
  },
  山口マツダ西京きずなスタジアム: {
    ground: 0x7b7566, wall: 0xa9a59b, facade: 'DECKS',
    plan: { stands: [
      seat(100, 150, [20, 23], [0xc4bba9, 0xb5ada0], { bench: true }), seat(150, 210, 27, [0xb5ada0, 0x9f988c]), seat(210, 260, [23, 20], [0xc4bba9, 0xb5ada0], { bench: true }),
      ...berm(-84, 84, 20, {}, [-10, 20]), turf(86, 98, 17), turf(262, 274, 17),
    ], roofs: [cover(148, 212, 11, 30, 18, 0x6c6a70, { frame: 0x55565c, post: 12, crown: 1.2 })] },
    board: { back: 21.5, y: 9, h: 8, width: 26, deg: 3.2 },
    scenery: [{ k: 'BIG_TREES', from: -80, to: 80, dist: 14, n: 30, r: 3.4 }, { k: 'ROAD', pts: [[-122, 10], [-96, -60]], w: 36, kind: 'LOT' }, { k: 'WOODS', from: 90, to: 130, near: 14 }, { k: 'ROAD', pts: [[-40, -98], [50, -98]], w: 26, kind: 'PLAZA', color: 0x9f7a6c }],
  },
  ユーピーアールスタジアム: {
    ground: 0x6f745e, wall: 0xdcdedd,
    plan: { stands: [
      // 白と薄い紅色のしまの長椅子。ネット裏の屋根は一塁側の角まで回り込む
      seat(158, 208, 21, [0xb9bcc0, 0xa9acb0]), seat(97, 156, [21, 22], [0xd9c3bf, 0xdfe0de, 0xd9c3bf], { bench: true }), seat(210, 266, [19, 17], [0xd9c3bf, 0xdfe0de, 0xd9c3bf], { bench: true }),
      ...berm(-84, 84, 12, {}, [-14, 13]), turf(86, 95, 14), turf(268, 274, 13),
    ], roofs: [cover(151, 204, 9, 23.5, 16.5, 0xd9dcdb, { frame: 0x3f454c, post: 10, crown: 2 })] },
    board: { back: 14, y: 7, h: 8, width: 26, deg: 0 },
    scenery: [{ k: 'TOWN', r: 330, yaw: 12, near: 170, tall: 0.1 }, { k: 'WOODS', from: 20, to: 120, near: 8 }, { k: 'ROAD', pts: [[104, -20], [74, -84]], w: 34, kind: 'LOT' }, { k: 'BUILDING', deg: -140, dist: 44, w: 54, d: 44, h: 13, color: 0xaeb9b4 }, { k: 'ROAD', pts: [[-120, 130], [-100, 90]], w: 60, kind: 'LOT' }],
  },
  むつみスタジアム: {
    ground: 0x747a6a, wall: 0xb5b4ac,
    plan: { stands: [
      // ネット裏の中央は青緑、その両わきは灰青色、外野寄りは赤茶色の長椅子
      seat(162, 198, 27, [0x5fa598, 0x8fa3b3]), seat(127, 162, [26, 27], [0x8fa3b3, 0x9aacb9]), seat(198, 233, [27, 26], [0x8fa3b3, 0x9aacb9]), seat(97, 125, [16, 22], [0xb9715f, 0xad6755], { bench: true }), seat(235, 263, [22, 18], [0xb9715f, 0xad6755], { bench: true }),
      ...berm(-85, 85, 13, {}, [-12, 14]), turf(87, 95, 13), turf(265, 273, 13),
    ] },
    board: { back: 15, y: 7.5, h: 8, width: 26, deg: 1, foot: { w: 22, color: 0x2f4a40 } },
    scenery: [{ k: 'BIG_TREES', from: -80, to: 90, dist: 12, n: 30, r: 3.4 }, { k: 'ROAD', pts: [[104, 180], [104, -140]], w: 20 }, { k: 'BUILDING', deg: -92, dist: 26, w: 70, d: 20, h: 14, color: 0xdadcda }, { k: 'TOWN', r: 330, yaw: 0, near: 165, tall: 0.12 }],
  },
  レクザムスタジアム: {
    ground: 0x6b7a55, wall: 0x5a4a40, facade: 'RIBS',
    plan: { stands: [
      // 中央の緑の個席を黒い骨組みの大屋根がおおい、外野寄りは橙色の長椅子
      seat(134, 232, 33, [0x4f9070, 0x5f9f7f, 0x47806a]), seat(94, 132, [21, 29], [0xc8694a, 0xbb5f42], { bench: true }), seat(234, 266, [29, 22], [0xc8694a, 0xbb5f42], { bench: true }),
      ...berm(-84, 84, 24, {}, [-12, 14]), turf(86, 92, 20), turf(268, 274, 20),
    ], roofs: [cover(140, 224, 14, 35.5, 20, 0x3f3a36, { frame: 0x2c2a28, post: 15, crown: 1.6 })] },
    board: { back: 26.5, y: 9, h: 8.5, width: 26 },
    scenery: [{ k: 'WOODS', from: -100, to: 110, near: 10 }, { k: 'HILL', deg: 12, dist: 130, r: 120, h: 48, color: 0x5b7f4a, trees: true }, { k: 'HILL', deg: -38, dist: 140, r: 110, h: 40, color: 0x5b7f4a, trees: true }, { k: 'ROAD', pts: [[-60, -104], [18, -104]], w: 30, kind: 'PLAZA', color: 0xa08a7a }, { k: 'ROAD', pts: [[82, -92], [82, -180]], w: 96, kind: 'FIELD', color: 0x7c9360 }],
  },
  // --- 11周目：香川・愛媛・高知・福岡 ---
  レクザムボールパーク丸亀: {
    ground: 0x83806a, wall: 0xc3c5c4,
    plan: { stands: [
      // 灰色の席が深く続き、ネット裏に折れ板の白い屋根。一塁側の外野寄りだけ白い長椅子
      seat(119, 158, [33, 34], [0x9a9f9a, 0xb5b8b5, 0xa9aca9]), seat(158, 210, 34, [0x8f9a90, 0xb5b8b5, 0xa9aca9]), seat(210, 236, [34, 32], [0x9a9f9a, 0xb5b8b5, 0xa9aca9]), seat(97, 117, [28, 32], [0xdfe1de, 0xd3d6d3], { bench: true }),
      ...berm(-84, 84, 22, { colors: [DRY], turf: DRY }, [-12, 14]), turf(86, 95, 20), turf(238, 274, 20),
    ], roofs: [[159, 167], [167, 175], [175, 184], [184, 192], [192, 200], [200, 208]].map(([a, b]) => cover(a, b, 13, 34.5, 20.6, 0xdde1e2, { frame: 0x8f979b, post: 16, crown: 2 })) },
    board: { back: 23.5, y: 9.5, h: 8, width: 26, deg: 0.5 },
    scenery: [{ k: 'WATER', from: -80, to: -20, near: 40, far: 120 }, { k: 'WATER', from: -20, to: 8, near: 64, far: 150 }, { k: 'ROAD', pts: [[-50, -110], [50, -110]], w: 30, kind: 'PLAZA', color: 0xb5b3ab }, { k: 'ROAD', pts: [[60, 170], [130, 100]], w: 30, kind: 'LOT' }],
  },
  マドンナスタジアム: {
    ground: 0x6b7868,
    plan: { stands: [
      // ネット裏と三塁側に低い席があるだけ。外野の外はすぐ広場
      seat(160, 204, 14, [0x7fb3cc, 0x9fb9c4]), seat(111, 158, [9, 11], [0x9fa9a4], { bench: true, slope: 0.4 }), seat(206, 249, [11, 9], [0x9fa9a4], { bench: true, slope: 0.4 }),
    ], roofs: [cover(168, 196, 7, 15.5, 14, 0xdde1e2, { frame: 0x8f979b, post: 8, crown: 1.2 })] },
    board: { back: 6, y: 5, h: 7, width: 20 },
    scenery: [{ k: 'ROAD', pts: [[-108, 10], [-70, -70]], w: 46, kind: 'LOT' }, { k: 'ROAD', pts: [[-70, 160], [70, 160]], w: 44, kind: 'FIELD', color: 0x6f8f5c }, { k: 'BIG_TREES', from: -80, to: 80, dist: 20, n: 20, r: 3 }],
  },
  高知県立春野運動公園野球場: {
    ground: 0x5f7350, wall: 0xc3bcb0,
    plan: { stands: [
      // ネット裏は緑の個席に淡い紅色の屋根。両わきは緑、その外は水色の長椅子
      seat(156, 207, 23, [0x4f9060, 0x5f9f6c]), seat(125, 154, [18, 19], [0x4f9a74, 0x5fa582]), seat(209, 230, [19, 18], [0x4f9a74, 0x5fa582]), seat(101, 123, [16, 18], [0x8fb9dc, 0xb5cfe2], { bench: true }), seat(232, 260, [18, 16], [0x8fb9dc, 0xb5cfe2], { bench: true }),
      ...berm(-85, 85, 11, {}, [-15, 12]), turf(87, 99, 11), turf(262, 273, 11),
    ], roofs: [cover(156, 207, 8, 24.5, 17.5, 0xd9c2c0, { frame: 0x3f6f58, post: 11, crown: 1.4 })] },
    board: { back: 14, y: 7, h: 8, width: 28, deg: -1.3 },
    scenery: [{ k: 'WOODS', from: -180, to: 100, near: 10 }, { k: 'WOODS', from: 100, to: 170, near: 8 }, { k: 'ROAD', pts: [[60, 200], [140, 150]], w: 50, kind: 'LOT' }, { k: 'HILL', deg: 20, dist: 130, r: 110, h: 42, color: 0x4f7340, trees: true }],
  },
  高知市野球場: {
    ground: 0x7d8078,
    plan: { stands: [
      // 若草色のスタンドの両わきに、橙色の区画が1つずつ
      seat(158, 230, [20, 17], [0x9fc3b0, 0x8fb5a2]), seat(135, 156, [15, 18], [0xd09a74, 0xc48c66]), seat(232, 252, [15, 12], [0xd09a74, 0xc48c66]), seat(108, 133, [9, 13], [0xa9c4b5], { bench: true, slope: 0.4 }),
    ] },
    scenery: [{ k: 'HILL', deg: -16, dist: 90, r: 74, h: 34, color: 0x55773f, trees: true }, { k: 'HILL', deg: 18, dist: 96, r: 80, h: 32, color: 0x55773f, trees: true }, { k: 'BUILDING', deg: 13, dist: 40, w: 16, h: 15, color: 0xe6e6e0 }, { k: 'NET', from: -60, to: 60, h: 14, color: 0x6fa3a8 }, { k: 'ROAD', pts: [[20, 152], [42, 245]], w: 40, kind: 'FIELD', color: 0x5f8a54 }, { k: 'ROAD', pts: [[-100, 132], [-34, 168]], w: 58, kind: 'FIELD', color: 0xaa9e84 }],
  },
  三次きんさいスタジアム: {
    ground: 0x7d8a64, wall: 0xa9a59b, facade: 'RIBS', roof: undefined, sideSeats: undefined,
    plan: { stands: [
      // ネット裏は緑の席で、後ろに本部棟と3枚の平らな屋根。両わきは青い席がポールまで続く。芝生席は右翼側のほうが広い
      seat(155, 205, 19, [0x3f8a6c, 0x4c9a7b]), seat(84, 155, [18, 19], [0x6fa0d0, 0x7cabd8]), seat(205, 276, [19, 18], [0x6fa0d0, 0x7cabd8]),
      ...berm(-82, 82, [15, 24]),
    ], roofs: [cover(162, 198, 7, 25, 15.5, 0xd9dcdb, { frame: 0x8b9090, post: 9 }), cover(144, 161.4, 7, 21, 14.3, 0xd9dcdb, { frame: 0x8b9090, post: 8 }), cover(198.6, 216, 7, 21, 14.3, 0xd9dcdb, { frame: 0x8b9090, post: 8 })],
    walls: [{ from: 161, to: 199, d: 19.4, y1: 14, color: 0x9a9b98 }] },
  },
  北九州市民球場: {
    ground: 0x74786e, wall: 0xc2cbcf, facade: 'BLOCK',
    plan: { stands: [
      // 外野まで一周する古い大きなスタンド。ネット裏は橙色と灰色、ポールぎわに緑の区画
      seat(84, 97, [14, 20], [0x5fa58a, 0x559a80]), seat(97, 138, [20, 31], [0x8c8f93, 0x9a9da0]), seat(138, 222, 33, [0xc0705a, 0x9a9da0, 0x8c8f93]), seat(222, 263, [31, 20], [0x8c8f93, 0x9a9da0]), seat(263, 276, [20, 14], [0x5fa58a, 0x559a80]),
      seat(-83, -11, 16, [0x5d6468, 0x6a7276], { bench: true, slope: 0.36 }), seat(-11, 11, 9, [0x2b3436], { dark: true, slope: 0.3 }), seat(11, 83, 16, [0x5d6468, 0x6a7276], { bench: true, slope: 0.36 }),
    ] },
    board: { back: 12 },
  },
  春日公園野球場: {
    ground: 0x7a7a66,
    plan: { stands: [
      // 一塁側だけが深い、左右でちがう形のスタンド。ネット裏は水色
      seat(158, 208, 15, [0x5f9fd0, 0x9fb9c4]), seat(100, 156, [17, 19], [0xb9b9ae, 0xadada2], { bench: true }), seat(210, 262, [14, 12], [0xb9b9ae, 0xadada2], { bench: true }), seat(263, 274, 11, [0x5f9fd0], { bench: true }),
      ...berm(-85, 85, 7.5, { slope: 0.2 }, [-12, 26]), turf(87, 98, 9),
    ] },
    // 右翼の後ろの灰色の塔と、その前の林（写真で確かめた目印。消さない）
    scenery: [{ k: 'BUILDING', deg: 20, dist: 44, w: 10, h: 38, d: 10, color: 0xa8a69c, plain: true }, { k: 'WOODS', from: -20, to: 62, near: 5 }, { k: 'BIG_TREES', from: -80, to: -22, dist: 12, n: 11, r: 3.4 }, { k: 'BIG_TREES', from: 64, to: 90, dist: 12, n: 5, r: 3.4 }, { k: 'ROAD', pts: [[-72, 236], [-28, 166]], w: 62, kind: 'FIELD', color: 0x4f7350 }],
  },
  // --- 12周目：佐賀・長崎・熊本・大分 ---
  さがみどりの森球場: {
    ground: 0x767c69, wall: 0xd0bfa5, facade: 'DECKS',
    plan: { stands: [
      // 青い席が円い外壁いっぱいまで広がり、ネット裏を淡い青の大屋根がおおう
      seat(82, 130, [14, 33], [0x6f8fb5, 0x7f9abb, 0x7f9abb]), seat(130, 230, 32, [0x5f7f96, 0x6f8fb5, 0x7f9abb]), seat(230, 277, [33, 18], [0x6f8fb5, 0x7f9abb, 0x7f9abb]),
      ...berm(-80, 80, 20, {}, [-13, 13]),
    ], roofs: [cover(148, 213, 9, 31, 20, 0x9fb2cc, { frame: 0x5fa08c, post: 14, crown: 1.6 })] },
    board: { back: 21.5, y: 9, h: 8, width: 26 },
    scenery: [{ k: 'WOODS', from: -80, to: 80, near: 12 }, { k: 'ROAD', pts: [[-50, -106], [60, -106]], w: 34, kind: 'PLAZA', color: 0x8f8b86 }, { k: 'BIG_TREES', from: 100, to: 150, dist: 14, n: 14, r: 3.6 }],
  },
  唐津市野球場: {
    ground: 0x7d8276, wall: 0xc9ccca, facade: 'PANEL',
    plan: {
      // 奥行きは、測り直した壁から。客席は本塁の後ろからダグアウトの端（ライン沿い27m）までで、その先は低い手すりと細い芝
      onWall: true,
      stands: [
        seat(146.6, 163, [13, 14.5], [0x4d72c4, 0x4d72c4, 0x8f979d, 0x4d72c4], { bench: true, endWall: 0xd3d6d6 }),
        seat(163, 197, [15.5, 15.5], [0x3f8fc6, 0x3f8fc6]),
        seat(197, 213.4, [14.5, 13], [0x4d72c4, 0x4d72c4, 0x8f979d, 0x4d72c4], { bench: true, endWall: 0xd3d6d6 }),
        ...berm(-84, 84, 7, { slope: 0.12 }, [-10, 10]), turf(84, 108, 4, { slope: 0.1, crowd: 0 }), turf(252, 276, 4, { slope: 0.1, crowd: 0 }),
      ],
      // 白い膜の大屋根。骨組みは紺の鉄骨、柱は太いコンクリート
      roofs: [cover(167.3, 192.7, 4.2, 16.8, 13.4, 0xe9ecec, { frame: 0x2f4d8e, ribs: 0.95, post: 6 })],
    },
    scenery: [
      // 両側の、屋根つきの投球練習場（壁の外）
      { k: 'BUILDING', deg: -68, dist: 0, r: 58, w: 7, d: 12, h: 3, color: 0xcdd6d3, plain: true, turn: -23 },
      { k: 'BUILDING', deg: 68, dist: 0, r: 58, w: 7, d: 12, h: 3, color: 0xcdd6d3, plain: true, turn: 23 },
      { k: 'NET', from: 62, to: 118, h: 20, color: 0x5d7f70 }, { k: 'NET', from: -118, to: -62, h: 20, color: 0x5d7f70 },
      // 三塁側に文化体育館、その奥に松浦川。本塁の後ろに陸上競技場の青い走路
      { k: 'BUILDING', deg: -94, dist: 0, r: 110, w: 58, d: 54, h: 15, color: 0xa9c9bd, top: 'HIP', turn: 45 },
      { k: 'BUILDING', deg: -79, dist: 0, r: 158, w: 38, d: 36, h: 12, color: 0xa9c9bd, top: 'HIP', turn: 30 },
      { k: 'ROAD', pts: [[-225, 40], [-165, -80], [-120, -190]], w: 62, kind: 'RIVER' },
      { k: 'ROAD', pts: [[10, -104], [84, -168]], w: 58, kind: 'FIELD', color: 0x7f9a63 },
      { k: 'ROAD', pts: [[120, -146], [40, -77], [10, -65], [-20, -71], [-37, -93], [-34, -120], [30, -200]], w: 11, kind: 'TRACK', color: 0x5f86bd },
      { k: 'ROAD', pts: [[-120, 62], [-88, 108]], w: 38, kind: 'LOT' }, { k: 'ROAD', pts: [[56, -34], [88, 4]], w: 30, kind: 'LOT' },
      { k: 'ROAD', pts: [[80, 14], [112, 54]], w: 32, kind: 'FIELD', color: 0xb9a68c },
      { k: 'ROAD', pts: [[-60, 206], [-20, 176], [168, 36], [230, -40]], w: 12 },
      { k: 'BIG_TREES', from: -16, to: 17, dist: 13, n: 16, r: 3.8 }, { k: 'BIG_TREES', from: 62, to: 78, dist: 14, n: 7, r: 3.6 },
      { k: 'TOWN', r: 420, yaw: 37, near: 150, skip: [[-180, -55], [130, 180]] },
      { k: 'HILL', deg: -4, dist: 360, r: 210, h: 82, color: 0x5f7d5a, trees: false }, { k: 'HILL', deg: 22, dist: 380, r: 190, h: 66, color: 0x64825f, trees: false },
    ],
  },
  鳥栖市民球場: {
    ground: 0x7d8172,
    plan: { stands: [
      // 白い折れ線のスタンドが、一塁側だけ外野の手前まで伸びる。得点板は左中間
      seat(156, 206, 16, [0xc9cccb, 0xbabdbd]), seat(110, 154, [12, 14], [0xd9dbd8, 0xc9cccb], { bench: true }), seat(206, 233, [15, 13], [0xd9dbd8, 0xc9cccb], { bench: true }),
      ...berm(-85, 85, 7.5, { slope: 0.16 }, [-38, -4]), turf(87, 108, 8), turf(235, 273, 8),
    ] },
    board: { back: 9, y: 5.5, h: 7, width: 22, deg: -12.5 },
    scenery: [{ k: 'NET', from: 95, to: 150, h: 18, color: 0x44505a }, { k: 'NET', from: 20, to: 70, h: 14, color: 0x44505a }, { k: 'BIG_TREES', from: -80, to: 80, dist: 12, n: 24, r: 3 }, { k: 'BUILDING', deg: -140, dist: 26, w: 50, d: 36, h: 12, color: 0xb9bfc2 }, { k: 'ROAD', pts: [[-60, 172], [80, 150]], w: 14 }],
  },
  佐世保市総合グラウンド野球場: {
    ground: 0x6b7562,
    plan: { stands: [
      // ネット裏は水色、一・三塁側は薄い紅色
      seat(141, 213, 17, [0x8fb3cc, 0x9fc0d4]), seat(93, 139, [10, 14], [0xc9a59f, 0xbd9891], { bench: true }), seat(215, 264, [16, 14], [0xc98c80, 0xbd8074], { bench: true }),
      ...berm(-85, 85, 8, { slope: 0.2 }, [-12, 12]), turf(87, 94, 9), turf(266, 273, 9),
    ] },
    board: { back: 10, y: 5.5, h: 7, width: 22 },
    scenery: [{ k: 'ROAD', pts: [[-20, 188], [60, 178]], w: 42, kind: 'PLAZA', color: 0x86b4bd }, { k: 'ROAD', pts: [[-110, 142], [-56, 180]], w: 40, kind: 'LOT' }, { k: 'WOODS', from: 110, to: 170, near: 12 }, { k: 'BIG_TREES', from: -80, to: 90, dist: 12, n: 26, r: 3 }, { k: 'ROAD', pts: [[-130, 20], [-70, -100]], w: 16 }],
  },
  リブワーク藤崎台球場: {
    ground: 0x6c7558,
    plan: { stands: [
      // 白みのある若草色のネット裏に大屋根、その両わきは青、外野寄りは赤茶色
      seat(154, 206, 29, [0x5fa98a, 0x6db596]), seat(121, 152, [24, 22], [0x5f86b8, 0x6f94c0]), seat(208, 238, [22, 24], [0x5f86b8, 0x6f94c0]), seat(83, 119, [13, 24], [0xc9907f, 0xbd8472], { bench: true }), seat(240, 277, [24, 15], [0xc9907f, 0xbd8472], { bench: true }),
      ...berm(-81, 81, 16, {}, [-4, 28]),
    ], roofs: [cover(156, 204, 12, 31, 19, 0xc4d4da, { frame: 0xa8975a, post: 14, crown: 2.6 })] },
    // 国の天然記念物の大クスノキ7本。位置は航空写真で測った。左中間の2本は芝生席の中に立ち、枝が席の上にかぶさる。正面の広場にも大木が1本ある（写真）
    scenery: [...([[-7, 14.5, 11.5], [-15, 16.5, 13], [-11, 40, 12], [-1, 29, 12], [4, 42, 13], [15, 40, 13], [22, 43, 12]] as const).map(([deg, dist, r]) => ({ k: 'BIG_TREES' as const, from: deg, to: deg, dist, n: 1, r, tall: 1.12 })), { k: 'WOODS', from: -100, to: 100 }, { k: 'BIG_TREES', from: 168, to: 172, dist: 46, n: 1, r: 9 }],
    board: { back: 17.5, deg: 9.5, y: 6.5, h: 9 },
  },
  県南運動公園野球場: {
    ground: 0x7d8464,
    plan: { stands: [
      // ネット裏は橙色と灰色に小さな白い屋根。一・三塁側はコンクリートの段で、途中から芝に変わる
      seat(163, 198, 19, [0xd99a4f, 0xb9bcba]), seat(126, 161, [19, 20], [0xc9cbc6, 0xb9bcba], { bench: true }), seat(200, 234, [20, 19], [0xc9cbc6, 0xb9bcba], { bench: true }),
      ...berm(-85, 85, 12, {}, [-11, 12]), turf(87, 124, [12, 15]), turf(236, 273, [15, 12]),
    ], roofs: [cover(165, 197, 12, 20.5, 15.6, 0xd9dcd9, { frame: 0x8f979b, post: 10 })] },
    board: { back: 13.5, y: 6.5, h: 7.5, width: 24, deg: 0.5 },
    scenery: [{ k: 'ROAD', pts: [[-230, 60], [-43, 245], [140, 420]], w: 104, kind: 'RIVER' }, { k: 'BIG_TREES', from: -70, to: 0, dist: 10, n: 18, r: 3 }, { k: 'WOODS', from: 5, to: 80, near: 14 }, { k: 'ROAD', pts: [[126, 45], [120, -140]], w: 96, kind: 'TRACK', color: 0xa8644f }, { k: 'ROAD', pts: [[0, -100], [0, -210]], w: 116, kind: 'FIELD', color: 0x8f945c }, { k: 'BIG_TREES', from: 210, to: 270, dist: 14, n: 14, r: 3.4 }],
  },
  別大興産スタジアム: {
    ground: 0x6c7760, wall: 0xaaa79c,
    plan: { stands: [
      // 緑の席と、ネット裏の赤茶色の屋根
      seat(158, 213, 22, [0x5f9f7c, 0x6faa88]), seat(107, 156, [20, 18], [0x6faa88, 0x7fb596]), seat(215, 274, [19, 11], [0x7f9f8a, 0x8fae9a], { bench: true }),
      ...berm(-83, 83, 12, {}, [-8, 24]), turf(85, 105, 14),
    ], roofs: [cover(160, 213, 7, 24, 16.8, 0x94614f, { frame: 0x7a5244, post: 10 })] },
    board: { back: 14.5, y: 7, h: 7.5, width: 23, deg: 7 },
    scenery: [{ k: 'WOODS', from: -100, to: 40, near: 10 }, { k: 'WOODS', from: 120, to: 165, near: 10 }, { k: 'ROAD', pts: [[60, 170], [120, 110]], w: 36, kind: 'LOT' }, { k: 'ROAD', pts: [[0, -88], [0, -165]], w: 78, kind: 'FIELD', color: 0xa09378 }],
  },
  // --- 13周目：大分・宮崎・鹿児島・沖縄 ---
  臼杵市民球場: {
    ground: 0x7f8060, source: 'AERIAL',
    plan: { stands: [
      // 一塁側からネット裏へ、薄い水色と灰色の席が続く。三塁側はベンチだけで、得点板は左中間
      seat(122, 160, [14, 17], [0x9fb5bf, 0xb5bdbf], { bench: true }), seat(160, 206, [17, 10], [0x9fb5bf, 0xb5bdbf]),
      ...berm(-85, 85, 9, { colors: [DRY], turf: DRY, slope: 0.18 }, [-36, -2]), turf(87, 120, 9, { slope: 0.18 }), turf(208, 273, 9, { slope: 0.18 }),
    ] },
    board: { back: 10.5, y: 5.5, h: 7, width: 25, deg: -11 },
    scenery: [{ k: 'WOODS', from: -180, to: -60, near: 10 }, { k: 'WOODS', from: -170, to: -80, near: 28 }, { k: 'ROAD', pts: [[-25, 160], [60, 160]], w: 44, kind: 'LOT' }, { k: 'BUILDING', deg: -6, dist: 104, w: 46, d: 40, h: 14, color: 0xc4c8c8, top: 'HIP' }, { k: 'ROAD', pts: [[52, -66], [92, -134]], w: 78, kind: 'FIELD', color: 0xb0a184 }],
  },
  ひなたサンマリンスタジアム宮崎: {
    ground: 0x767a70, wall: 0xb9b3a8, facade: 'ARCH',
    plan: { stands: [
      // 青い内野席は40mを超える奥行き。ネット裏の下段だけ赤茶色で、最上段を帆のような屋根がふちどる
      seat(79, 132, [20, 43], [0x8fa0bf, 0x7f93b8, 0x7f93b8]), seat(132, 152, [43, 45], [0x8a5f5a, 0x7f93b8, 0x7f93b8]), seat(152, 208, 46, [0x8a5f5a, 0x5f78a8, 0x5f78a8]), seat(208, 228, [45, 43], [0x8a5f5a, 0x7f93b8, 0x7f93b8]), seat(228, 275, [43, 18], [0x7f93b8, 0x6f86b0, 0x6f86b0]),
      seat(-82, -21, 26, [0xb9bcbc, 0xc6c9c9], { slope: 0.4 }), seat(-21, 6, 10, [0x20332c], { dark: true, slope: 0.3 }), seat(6, 77, 26, [0xb9bcbc, 0xc6c9c9], { slope: 0.4 }),
    ], roofs: [[133, 145], [145, 157], [157, 169], [169, 181], [181, 193], [193, 205], [205, 217], [217, 229]].map(([a, b]) => cover(a, b, 30, 47.5, 27, 0xd3b594, { frame: 0x9a9184, post: 21, crown: 1.8 })) },
    board: { back: 12, y: 10, h: 9, width: 34, deg: -4, foot: { w: 28, color: 0x1f3a34 } },
  },
  ひなたアイビースタジアム: {
    ground: 0x6f7f64,
    plan: { stands: [
      // ネット裏は橙色の個席に弓なりの白い屋根。一塁側は白っぽい灰色、三塁側は青みの灰色
      seat(154, 208, 23, [0xc8744f, 0xa9a7ad]), seat(103, 152, [21, 24], [0xc3c2c6, 0xb5b4ba], { bench: true }), seat(210, 258, [24, 21], [0x8f94a8, 0x9a9eb0], { bench: true }),
      ...berm(-80, 80, 17, {}, [-14, 13]), turf(82, 101, [13, 18]), turf(260, 278, [18, 13]),
    ], roofs: [cover(152, 222, 13, 25, 17.5, 0xdde1e0, { frame: 0xb9bcbc, post: 12, crown: 2.6 })] },
    board: { back: 18.5, y: 8, h: 8, width: 28 },
  },
  オロナミンC球場: {
    wall: 0x33507f, facade: 'BLOCK', roof: undefined, tier: undefined, sideSeats: undefined,
    plan: { stands: [
      // 2023年からの改築で内野が2層になった。席の色は改築前のまま（新しい席の色は確かめられていない）
      seat(84, 140, [15, 19], [0x47805c, 0x528c67]), seat(140, 220, 20, [0xc8774f, 0xc8774f]), seat(220, 276, [19, 15], [0x47805c, 0x528c67]),
      seat(98, 262, 30, 0x528c67, { d0: 17.5, y0: 12.5, slope: 0.54, fascia: 0xdcdedb, open: true, skirt: 11, pillar: 0xc9cbc8 }),
      ...berm(-82, 82, 12),
    // 阿波おどりの編み笠が連なる形の屋根。ネット裏の2階席の上だけ（枚数と色は推定）
    ], roofs: Array.from({ length: 8 }, (_, i) => cover(140 + i * 10, 150 + i * 10, 18, 33, 24, 0xe2dfd4, { frame: 0x9d9a90, post: 18, crown: 2.4 })) },
  },
  平和リース球場: {
    ground: 0x6b665c, wall: 0xa9a498, facade: 'RIBS',
    plan: { stands: [
      // 外へ張り出した深いスタンド。両わきは緑がかった灰色、外野寄りは赤茶色、ネット裏は橙色が帯になる
      seat(160, 200, 28, [0xc0745c, 0x9aa5a2]), seat(121, 160, [33, 30], [0x7f9f94, 0x93aba2, 0x93aba2]), seat(200, 239, [30, 33], [0x7f9f94, 0x93aba2, 0x93aba2]), seat(89, 119, [25, 32], [0xb5705c, 0xa9654f], { bench: true }), seat(241, 271, [32, 25], [0xb5705c, 0xa9654f], { bench: true }),
      ...berm(-84, 84, 8.4, {}, [-12, 26]), seat(-84, -12, 15.4, [0x9ea6a6], { d0: 8.4, y0: 5, bench: true, slope: 0.4 }), seat(26, 84, 15.4, [0x9ea6a6], { d0: 8.4, y0: 5, bench: true, slope: 0.4 }),
    ] },
    // 三塁側の後ろに、噴煙を上げる桜島が見える。方角と見える大きさは、地図の位置と標高から計算した
    scenery: [{ k: 'VOLCANO', deg: -101, dist: 130, r: 190, h: 46 }],
  },
  鴨池市民球場: {
    ground: 0x66695a,
    plan: { stands: [
      // 低い席の後ろに、塗り壁の細長い本部棟がある
      seat(159, 211, 14, [0x9fb5a4, 0xb5b9aa]), seat(122, 157, [14, 15], [0xb9a08a, 0xad947e], { bench: true }), seat(213, 250, [14, 12], [0xb9a99a, 0xad9d8e], { bench: true }),
      ...berm(-85, 84, 7.5, { slope: 0.18 }, [-8, 20]), turf(86, 120, 9), turf(252, 273, 9),
    ], roofs: [cover(168, 194, 9.5, 15.5, 14.2, 0x9aa39f, { frame: 0x6f7a76, post: 8 })] },
    board: { back: 9, y: 5.5, h: 7, width: 22, deg: 3.6 },
    scenery: [{ k: 'ROAD', pts: [[-130, 170], [130, 150]], w: 20, trees: true }, { k: 'BIG_TREES', from: 60, to: 130, dist: 12, n: 16, r: 3.6 }, { k: 'TOWN', r: 330, yaw: 20, near: 175, tall: 0.2 }],
  },
  コザしんきんスタジアム: {
    ground: 0x7f8078,
    plan: { stands: [
      // 青緑の席と、ネット裏の丸みのある白い屋根
      seat(149, 214, 31, [0x7fc0b8, 0x6faaa4]), seat(105, 147, [17, 26], [0x8fb0ac, 0x7f9f9c]), seat(216, 256, [25, 14], [0x7f9f9c, 0x6f8f8c]),
      ...berm(-85, 85, 11, {}, [-10, 11]), turf(87, 103, [11, 13]), turf(258, 273, [13, 11]),
    ], roofs: [cover(149, 217, 12, 34, 20.5, 0xd9dfde, { frame: 0xdfe3e2, post: 15, crown: 3 })] },
    board: { back: 12.5, y: 6.5, h: 7.5, width: 24 },
    scenery: [{ k: 'PALMS', from: -80, to: 80, dist: 28, n: 14 }, { k: 'TOWN', r: 330, yaw: 38, near: 150, tall: 0.2, skip: [[120, 230]] }, { k: 'BUILDING', deg: 172, dist: 66, w: 62, d: 62, h: 17, color: 0x9fc4c0, top: 'HIP', turn: 45 }],
  },
  // 空撮が建設前なので、形は同じ規模の球場からの推定。色と屋根、枯れ芝の外野は写真から
  きたぎんボールパーク: {
    ground: 0x7f8262, facade: 'SIDING',
    plan: { stands: [
      seat(150, 210, 27, [0x3b4a6b, 0x43598a]), seat(97, 148, [18, 26], [0x43598a, 0x3b4a6b]), seat(212, 263, [26, 18], [0x43598a, 0x3b4a6b]),
      ...berm(-84, 84, 17, { colors: [DRY], turf: DRY }, [-14, 14]), turf(86, 95, 15, { colors: [DRY], turf: DRY }), turf(265, 274, 15, { colors: [DRY], turf: DRY }),
    ], roofs: [cover(140, 220, 11, 29.5, 18.5, 0xdadddf, { frame: 0xb5bbc0, post: 13, crown: 1.2 })] },
    board: { back: 18.5, y: 9, h: 9, width: 30, foot: { w: 24, color: 0x1f2c48 } },
    scenery: [{ k: 'ROAD', pts: [[-60, -98], [60, -98]], w: 34, kind: 'PLAZA', color: 0xa9a7a2 }, { k: 'ROAD', pts: [[126, 60], [118, -60]], w: 46, kind: 'LOT' }],
  },
};

/** 航空写真で、ネット裏と一・三塁側の間に通路のすき間が見える球場。すき間の幅（度） */
const REAL_AISLES: Record<string, number> = { 弘前市運動公園はるか夢球場: 2, さきがけ八橋球場: 2 };
/** これより狭い空きは、つながっている客席を図面で分けて書いただけのもの（度） */
const SEAM_DEG = 6.5;
/** ポールのまわりの空きは、これより広ければ、実際に客席が切れている所（度） */
const POLE_SEAM_DEG = 3;

/** となり合う区画の間の空きをなくして、ひと続きの客席にする。空きが残ると、スタンドに切れ込みが見える */
function joinSections(stands: PlanStand[], aisle: number): void {
  const around = (d: number) => ((d % 360) + 360) % 360;
  for (const a of stands) for (const b of stands) {
    if (a === b || typeof a.d0 !== 'number' || a.d0 !== b.d0) continue;
    const gap = around(b.from - a.to);
    if (gap < 0.01 || gap > SEAM_DEG) continue;
    const mid = around(a.to + gap / 2);
    const nearPole = Math.min(Math.abs(mid - 82), Math.abs(mid - 278)) < 14;
    if (nearPole && gap > POLE_SEAM_DEG) continue;
    if (stands.some((c) => c !== a && c !== b && c.d0 === a.d0 && around(mid - c.from) < c.to - c.from)) continue;
    const keep = !nearPole && gap > 3 ? Math.min(aisle, gap) : 0;
    a.to += (gap - keep) / 2;
    b.from -= (gap - keep) / 2;
  }
}
for (const [name, p] of Object.entries(REGIONAL_PLANS)) if (p.plan) joinSections(p.plan.stands, REAL_AISLES[name] ?? 0);
