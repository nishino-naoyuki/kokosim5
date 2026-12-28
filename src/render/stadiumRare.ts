import type { GroundProfile } from './groundProfile';
import { C, look, type StadiumLook } from './stadiumLookKit';

/**
 * レア球場（架空）4つの外観とグラウンド。実在しないので写真はなく、設定に合う実物の建物の作りを手本にしている。
 * 牢獄＝海に浮かぶ監獄島、縦長＝一周する客席と白い屋根の楕円競技場、ヘンテコ＝倉庫街に押し込まれた継ぎはぎの球場、
 * 長細＝運河と高層ビルにはさまれた細長い敷地と、中堅の先の針の塔。
 *
 * 寸法・フェンスの高さ・側壁の位置は球場データ（stadium.ts）のまま。ここでは変えない。
 * 監視塔・倉庫・針の塔など、レア球場だけの建物は stadiumRareParts.ts。
 */
type Pt = [number, number];
const ring = (r: number, z: number, n = 36): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => [r * Math.sin((i / n) * Math.PI * 2), z + r * Math.cos((i / n) * Math.PI * 2)]);

const [STONE, IRON] = [0x77766f, 0x24282b];
const [NAVY, SKY, PALE] = [0x24478a, 0x4f8cc6, 0xd3dbe0];
const [GLASS, STEEL] = [0x8fb0c2, 0xdfe5e8];

export const RARE_LOOKS: Record<string, StadiumLook> = {
  '牢獄球場（監獄スタジアム）': look({
    seats: [0x6e6f6c], source: 'NONE', wall: STONE, crowd: 0.3, ground: 0x77756a, backdrop: [],
    plan: {
      stands: [
        // 囚人の席は、コンクリートの段だけ。獄舎の壁を背にする
        { from: 117, to: 243, d0: 0, d1: 17, slope: 0.6, colors: [0x7d7d78, 0x73736f], bench: true },
        { from: 100, to: 117, d0: 0, d1: [9, 17], y0: 1.6, slope: 0.6, colors: [0x73736f], bench: true, crowd: 0.4 },
        { from: 243, to: 260, d0: 0, d1: [17, 9], y0: 1.6, slope: 0.6, colors: [0x73736f], bench: true, crowd: 0.4 },
        // 高さ20mの壁の上の歩廊。見学できる段が数列だけある
        { from: 16, to: 100, d0: 0, d1: 9, slope: 0.5, colors: [0x656864], bench: true, crowd: 0.6 },
        { from: -100, to: -16, d0: 0, d1: 9, slope: 0.5, colors: [0x656864], bench: true, crowd: 0.6 },
      ],
    },
    lights: { count: 6, style: 'LATTICE', color: 0x3a4044, h: 42, panel: [9, 5] },
    board: { shape: 'CLOCK_TOWER', color: 0x2b2f31, width: 21, back: 4, y: 22.5, h: 8.4 },
    backstop: { h: 3.4, windows: 'SLIT', pad: false, color: 0x6a6a64, low: { h: 0.9, color: IRON }, frame: 0x15181a },
    scenery: [
      { k: 'WATER', from: -180, to: 180, near: 92 },
      // 島の岩山と、桟橋へ続く道
      { k: 'HILL', deg: -62, dist: 78, r: 26, h: 15, color: 0x7b776b }, { k: 'HILL', deg: 48, dist: 80, r: 22, h: 11, color: 0x837e71 },
      { k: 'HILL', deg: 150, dist: 78, r: 24, h: 13, color: 0x7b776b }, { k: 'HILL', deg: -128, dist: 80, r: 20, h: 9, color: 0x837e71 },
      { k: 'ROAD', pts: [[0, -64], [0, -150]], w: 9 },
      { k: 'NET', from: -180, to: 180, h: 7, color: 0x6d7376 },
    ],
  }),

  '縦長球場（オーバルスタジアム）': look({
    seats: [NAVY, SKY, PALE], source: 'NONE', wall: 0xe2e5e5, facade: 'RIBS', crowd: 0.55, ground: 0x8b9086, backdrop: ['CITY'],
    plan: {
      stands: [
        // 1階は一周する浅い客席、2階は中堅だけが切れている
        { from: 14, to: 80, d0: 0, d1: 21, slope: [0.3, 0.42, 9], colors: [NAVY, SKY] },
        { from: 80, to: 135, d0: 0, d1: 21, slope: [0.36, 0.46, 9], colors: [NAVY, SKY] },
        { from: 135, to: 225, d0: 0, d1: 21, slope: [0.42, 0.5, 9], colors: [NAVY, SKY] },
        { from: 225, to: 280, d0: 0, d1: 21, slope: [0.36, 0.46, 9], colors: [NAVY, SKY] },
        { from: -80, to: -14, d0: 0, d1: 21, slope: [0.3, 0.42, 9], colors: [NAVY, SKY] },
        { from: -14, to: 14, d0: 0, d1: 10, slope: 0.1, colors: [0x16345c], dark: true },
        { from: 30, to: 105, d0: 18, d1: 38, y0: 14, slope: 0.56, colors: [SKY, PALE], fascia: 0xf0f2f2 },
        { from: 105, to: 180, d0: 18, d1: 40, y0: 14, slope: 0.56, colors: [SKY, PALE], fascia: 0xf0f2f2 },
        { from: 180, to: 255, d0: 18, d1: 40, y0: 14, slope: 0.56, colors: [SKY, PALE], fascia: 0xf0f2f2 },
        { from: 255, to: 330, d0: 18, d1: 38, y0: 14, slope: 0.56, colors: [SKY, PALE], fascia: 0xf0f2f2 },
      ],
      roofs: [
        { from: 32, to: 180, d0: 15, d1: 42, y0: 36, y1: 29, color: 0xf3f5f5, frame: 0xaab4ba, lamps: true, post: 24 },
        { from: 180, to: 328, d0: 15, d1: 42, y0: 36, y1: 29, color: 0xf3f5f5, frame: 0xaab4ba, lamps: true, post: 24 },
      ],
      bands: [
        { from: 32, to: 180, d: 17.6, y: 13.2, h: 1.3, colors: [0x16305e, 0x1b3b72], led: true },
        { from: 180, to: 328, d: 17.6, y: 13.2, h: 1.3, colors: [0x16305e, 0x1b3b72], led: true },
      ],
    },
    lights: { count: 4, style: 'FAN', color: 0xe3e7e9, h: 46, panel: [15, 9], at: [[-27, 192], [27, 192], [-140, 104], [140, 104]] },
    board: { shape: 'WIDE', color: C.boardBlack, width: 44, back: 13, y: 11, h: 12.5, lineups: 0x101a2c },
    backstop: { h: 3.4, windows: 'WIDE', pad: true, color: 0x1b3a78, low: { h: 1, color: 0x1e3a8a }, frame: 0xd5dcdf },
    scenery: [
      // 競技場を囲む石畳の広場、補助トラック、駐車場、公園の池と並木
      { k: 'ROAD', pts: ring(166, 52), w: 34, kind: 'PLAZA', color: 0xa39c8d },
      { k: 'ROAD', pts: [[-300, 40], [-300, 140]], w: 74, kind: 'TRACK', color: 0xa5583f },
      { k: 'ROAD', pts: [[215, -60], [215, 120]], w: 70, kind: 'LOT' },
      { k: 'ROAD', pts: [[-400, -170], [400, -140]], w: 22, trees: true },
      { k: 'WATER', from: -26, to: 30, near: 95, far: 175 },
      { k: 'WOODS', from: -70, to: -30, near: 34 }, { k: 'WOODS', from: 34, to: 62, near: 34 }, { k: 'WOODS', from: 150, to: 210, near: 34 },
      { k: 'BUILDING', deg: -100, dist: 0, r: 250, w: 74, d: 40, h: 16, color: 0xd7dbdc, top: 'ARCH' },
    ],
  }),

  'ヘンテコ球場（極端左右非対称）': look({
    seats: [0x3f7d5b], source: 'NONE', wall: 0x9a5c42, facade: 'BRICK', crowd: 0.5, backdrop: ['CITY'],
    plan: {
      stands: [
        // 建て増しのたびに色も高さも変わった内野席
        { from: 152, to: 208, d0: 0, d1: 21, slope: 0.58, colors: [0x2f6b4c, 0x3f7d5b] },
        { from: 128, to: 152, d0: 0, d1: 18, slope: 0.5, colors: [0xb8493a] },
        { from: 106, to: 128, d0: 0, d1: 18, slope: 0.5, colors: [0x2c5f9e] },
        { from: 106, to: 152, d0: 15, d1: 30, y0: 13, slope: 0.62, colors: [0xd29a35, 0xc27f2c], fascia: 0xe8dfca, facade: 'GRID' },
        { from: 208, to: 236, d0: 0, d1: [21, 17], slope: 0.46, colors: [0xd29a35], facade: 'SIDING', wall: 0x6d8f8b },
        { from: 236, to: 262, d0: 0, d1: 17, slope: 0.46, colors: [0x5a3f7e], facade: 'SIDING', wall: 0xb9a37c },
        // 左翼は木の長いすと、だだっ広い芝の丘
        { from: -98, to: -66, d0: 0, d1: 12, slope: 0.45, colors: [0x9a7347], bench: true, facade: 'SIDING', wall: 0x8a6a48 },
        { from: -66, to: -14, d0: 0, d1: [27, 22], slope: 0.24, colors: [], turf: 0x5f8f49 },
        // 右翼は倉庫の壁ぎわにへばりついた、急な2段のせまい席
        { from: 14, to: 60, d0: 0, d1: 10, slope: 0.52, colors: [0xb8493a] },
        { from: 60, to: 106, d0: 0, d1: 10, slope: 0.52, colors: [0x2c5f9e] },
        { from: 30, to: 104, d0: 8.6, d1: 15.5, y0: 13.5, slope: 0.7, colors: [0x3f7d5b], fascia: 0x2c3a35 },
      ],
      roofs: [
        { from: 107, to: 151, d0: 17, d1: 32, y0: 29.5, y1: 26, color: 0x3f6f66, frame: 0x34433f, post: 21 },
        { from: 156, to: 204, d0: 9, d1: 23, y0: 22, y1: 19, color: 0xb4583a, frame: 0x4d3a30, post: 12 },
      ],
    },
    lights: { count: 6, style: 'LATTICE', color: 0x6b4a3a, h: 36, at: [[-118, 62], [-68, 122], [-34, 158], [118, 78], [76, 112], [32, 128]] },
    board: { shape: 'STEPPED', color: C.boardGreen, width: 24, deg: -18.5, back: 5, y: 9, h: 9 },
    screen: { w: 19, h: 10, color: 0x22433a, deg: 0 },
    backstop: { h: 3.4, windows: 'SASH', pad: false, color: 0x9a5c42, low: { h: 0.8, color: 0x7a3f22 }, frame: 0xe8dfca },
    scenery: [
      // 左翼の丘の大木、倉庫の裏の高架鉄道、運河、小さな遊園地
      { k: 'BIG_TREES', from: -56, to: -26, dist: 32, n: 5, r: 8 },
      { k: 'VIADUCT', pts: [[172, -170], [150, 20], [96, 170], [40, 330]], w: 11, deck: 11, rail: true },
      { k: 'ROAD', pts: [[-190, -330], [-172, -60], [-190, 140], [-120, 360]], w: 26, kind: 'RIVER' },
      { k: 'WHEEL', deg: -14, dist: 62 },
      { k: 'BUILDING', deg: 20, dist: 52, w: 40, h: 15, d: 18, color: 0xb0653f, top: 'GABLE' },
      { k: 'BUILDING', deg: 5, dist: 70, w: 26, h: 24, d: 18, color: 0xc7a35c },
      { k: 'BUILDING', deg: -100, dist: 34, w: 34, h: 11, d: 16, color: 0xa9b7a2, top: 'GABLE' },
      { k: 'BUILDING', deg: 178, dist: 38, w: 46, h: 14, d: 20, color: 0xc98a5a, top: 'ARCH' },
      { k: 'TOWN', r: 330, yaw: 17, tall: 0.18, near: 150 },
    ],
  }),

  '長細球場（ニードルスタジアム）': look({
    seats: [GLASS], source: 'NONE', wall: 0xcfd6da, facade: 'GLASS', crowd: 0.5, ground: 0x81878a, backdrop: [],
    plan: {
      stands: [
        { from: 150, to: 210, d0: 0, d1: 19, slope: 0.56, colors: [0x2c4f7c, 0x3b6596] },
        { from: 98, to: 150, d0: 0, d1: [16, 19], slope: 0.5, colors: [0x2c4f7c, 0x3b6596] },
        { from: 210, to: 262, d0: 0, d1: [19, 16], slope: 0.5, colors: [0x2c4f7c, 0x3b6596] },
        { from: 104, to: 256, d0: 16.5, d1: 27, y0: 14, slope: 0.68, colors: [0x7fa3bd], fascia: STEEL },
        // 外野席は、中堅の針先へ向けてすぼまる
        { from: 12, to: 98, d0: 0, d1: [8, 16], slope: 0.46, colors: [0x3b6596, 0x7fa3bd] },
        { from: -98, to: -12, d0: 0, d1: [16, 8], slope: 0.46, colors: [0x3b6596, 0x7fa3bd] },
      ],
      roofs: [
        { from: 106, to: 254, d0: 13, d1: 29, y0: 30, y1: 25.5, color: 0xe9eef0, frame: 0x8b979f, lamps: true, post: 21 },
        // 両翼から中堅へ細くなる、刃のような屋根
        { from: 22, to: 100, d0: [9, 9], d1: [11, 21], y0: 19, y1: 16.5, color: 0xe9eef0, frame: 0x8b979f, lamps: true, post: 6 },
        { from: -100, to: -22, d0: [9, 9], d1: [21, 11], y0: 19, y1: 16.5, color: 0xe9eef0, frame: 0x8b979f, lamps: true, post: 6 },
      ],
    },
    lights: { count: 6, style: 'TWIN', color: 0xd5dce0, h: 38, panel: [6, 9] },
    board: { shape: 'TOWER', color: C.boardNavy, width: 19, back: 5, y: 9.5, h: 11 },
    backstop: { h: 3.4, windows: 'WIDE', pad: true, color: 0x23406f, low: { h: 1, color: 0x1e3a8a }, frame: 0xdfe5e8 },
    scenery: [
      // 両側の運河と、細長い敷地にそった並木道。向こう岸に高層ビルが壁のように並ぶ
      { k: 'ROAD', pts: [[118, -330], [118, 380]], w: 22, kind: 'RIVER' }, { k: 'ROAD', pts: [[-118, -330], [-118, 380]], w: 22, kind: 'RIVER' },
      { k: 'ROAD', pts: [[0, 206], [0, 400]], w: 24, trees: true },
      { k: 'ROAD', pts: [[-105, -80], [105, -80]], w: 16 },
      ...([[-1, 0x9fb3bf], [1, 0xb3bcc0]] as const).flatMap(([side, tone]) => [-210, -130, -52, 26, 104, 182, 260, 338].map((y, i) => ({
        k: 'BUILDING' as const, deg: (Math.atan2(side * (168 + (i % 3) * 12), y) * 180) / Math.PI, dist: 0, r: Math.hypot(168 + (i % 3) * 12, y),
        w: 40 + ((i * 7 + side * 3) % 4) * 6, d: 34, h: 48 + ((i * 37 + side * 11 + 40) % 9) * 9, color: i % 3 === 1 ? 0xc9c2b4 : tone,
        turn: -(Math.atan2(side * (168 + (i % 3) * 12), y) * 180) / Math.PI + side * 90,
      }))),
      { k: 'BUILDING', deg: 180, dist: 88, w: 60, h: 70, d: 30, color: 0xaebac2 },
    ],
  }),
};

/** 壁ぎわの帯は、はね方を芝のままに保つため、土でなく色つきの人工芝として扱う */
const ground = (o: Pick<GroundProfile, 'dirt' | 'turf' | 'mow' | 'rail' | 'pole' | 'dugout'> & { band: [number, number] }): GroundProfile => {
  const { band: [w, color], ...rest } = o;
  return { ...rest, infield: { k: 'OVAL' }, track: { out: w, side: w, back: w, color, turf: true } };
};

export const RARE_GROUNDS: Record<string, GroundProfile> = {
  '牢獄球場（監獄スタジアム）': ground({ dirt: 0x4a423d, turf: 0x6c7d45, mow: { k: 'NONE', w: 6, amp: 0 }, band: [3, 0x59554d], rail: 0x3b4043, pole: 0xd8b02a, dugout: 0x4b4f50 }),
  '縦長球場（オーバルスタジアム）': ground({ dirt: 0x7a573d, turf: 0x5a9546, mow: { k: 'CHECKER', w: 9, amp: 0.07 }, band: [5, 0xa5583f], rail: 0xf0f2f2, pole: 0xf2c21c, dugout: 0x24478a }),
  'ヘンテコ球場（極端左右非対称）': ground({ dirt: 0x845b3c, turf: 0x5e9147, mow: { k: 'DIAGONAL', w: 7, amp: 0.07 }, band: [4, 0x8c6240], rail: 0xe8dfca, pole: 0xf2c21c, dugout: 0x2f6b4c }),
  '長細球場（ニードルスタジアム）': ground({ dirt: 0x765540, turf: 0x568f4d, mow: { k: 'ROWS', w: 5, amp: 0.08 }, band: [3.6, 0x3c6a86], rail: 0xdfe5e8, pole: 0xf2c21c, dugout: 0x5d7484 }),
};
