import type { P3 } from '../meshKit';
import { deck, K, mow, park, tier, type MlbPark } from './kit';

export const AL_EAST: MlbPark[] = [
  park({
    id: 'cam', apron: { from: 116 }, wallUp: 0.35, league: 'AL', name: 'オリオールパーク・アット・カムデンヤーズ', capacity: 42455,
    note: 'Oriole Park at Camden Yards（ボルティモア・オリオールズ）。1992年開場。右翼の後ろに長いれんが造りの倉庫。',
    fence: [[-45, 333], [-36, 363], [-27, 373], [-15.5, 376], [-4.5, 409.4], [19.5, 386.5], [45, 318]],
    tops: [[-45, 8], [-28, 8], [-27.5, 7], [25, 7], [33, 7], [33.3, 21], [45, 21]],
    backstop: 55, wallColor: K.darkGreen,
    marks: [[-42, '333'], [-15, '376'], [-5, '410'], [23, '373'], [43.4, '318']],
    look: {
      seats: [0x24523f], wall: K.brick, facade: 'ROMAN', ground: 0x8a8a83, crowd: 0.6,
      plan: {
        stands: [
          ...deck([[80, 17], [90, 25], [100, 27], [180, 27], [260, 27], [285, 26]], { d0: 0, slope: 0.27, colors: [0x24523f] }),
          ...tier([[100, 29, 35], [180, 29, 35], [262, 29, 35], [288, 27, 33]], { y0: 12, slope: 0.4, colors: [0x24523f], fascia: 0x2a4a3e }),
          ...tier([[96, 36, 52], [130, 36, 57], [180, 34, 54], [230, 36, 57], [270, 36, 56], [292, 31, 52]], { y0: 18.2, slope: 0.58, colors: [0x24523f], fascia: 0x24523f, open: true, skirt: 18 }),
          // 左翼：1階と上段
          ...deck([[-75, 26], [-60, 26], [-38, 25]], { d0: 0, slope: 0.27, colors: [0x24523f] }),
          ...tier([[-68, 31, 50], [-55, 30, 49], [-39, 28, 47]], { y0: 13.6, slope: 0.56, colors: [0x24523f], fascia: 0x24523f, open: true, skirt: 13 }),
          // 右中間の長いす席と、打者の背景の緑の壁
          { from: 11, to: 28, d0: 0, d1: [20, 22], slope: 0.32, colors: [0x24523f] },
          { from: 28, to: 44, d0: 0, d1: [22, 15], slope: 0.32, colors: [0x24523f] },
          { from: -9, to: 11, d0: 1.5, d1: 20, y0: 0.4, slope: 0.02, colors: [0x2f5a35], turf: 0x4a7a3c, crowd: 0 },
        ],
        roofs: [{ from: 98, to: 290, d0: [44, 42], d1: [56, 55], y0: 31.6, y1: 30.6, color: 0x3f6459, frame: 0x35564c, post: 29 }],
        bands: [{ from: 100, to: 286, d: 28.7, y: 11, h: 0.9, colors: [0xd86a26, 0x15305c, 0x23282d], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1f3d33, lineups: 0xb8501c, width: 37.5, h: 18.6, deg: 12, back: 15.8, y: 17.4, foot: { w: 37, color: 0x7c4a3a } },
      scenery: [{ k: 'TOWN', r: 420, yaw: 20, tall: 0.5, near: 235 }],
    },
    ground: {
      dirt: 0x9c5b45, turf: 0x4c7c3d, mow: mow('CHECKER', 6, 0.05), foul: { wide: 13.4, pole: 1.8, bend: 26 }, rail: 0xc9762f, dugout: 0x1f3d33,
      track: { out: 4.8, side: 3.8, back: 4.4, color: 0xa2604a },
    },
    build(b) {
      const G = 0x1f3d33;
      // 打者の背景の緑の壁と、その上の屋上席
      b.box(1.5, 146, 34, 11, 2, G); b.box(3, 153, 38, 3.4, 13, 0x4a5a54, { y: 11, skin: 'GLASS' }); b.box(3, 153, 40, 0.8, 15, 0x3f6459, { y: 16.5 });
      // 左中間の2段の投球練習場
      b.prism([[-33, 112], [-12, 126], [-20, 140], [-42, 126]], 0, 0.06, 0x5c8a48);
      b.prism([[-42, 126], [-20, 140], [-26, 150], [-49, 136]], 0, 2.2, 0x5c8a48);
      for (const [x, n] of [[-26, 121], [-34, 135]]) b.boxAt(x, -n, 12, 3, 4, -0.58, 0xdfe2de, { y: 2 });
      b.grove(-19, -7, 152, 178, 12, [8, 12]);
      // 右翼の高い塀の下の、よその球場の経過を出す画面
      b.face(33.8, 41.6, 2.4, 5.6, 0x15181b, 'PLAIN', -0.1);
      for (let i = 0; i < 9; i++) b.face(34.1 + i * 0.83, 34.75 + i * 0.83, 2.8, 5.2, 0x24303c, 'PLAIN', -0.14);
      // 右翼の外の旗の広場
      b.along(48, 78, 13, 10, (p) => { b.beam(p, [p[0], 14, p[2]], 0.16, 0xe4e6e4); b.wall([p[0], p[2]], [p[0] + 2.4, p[2]], 12, 13.6, 0xd0672a); });
      // 右翼の後ろを300m続く、赤れんがの倉庫
      b.prism([[30, 188], [219, -57], [232, -47], [43, 198]], 0, 27, 0xa85c48, { skin: 'MASONRY', top: 0x5c5f62 });
      for (const t of [0.12, 0.3, 0.5, 0.7]) b.boxAt(36.5 + 189 * t, -(193 - 245 * t), 9, 5, 9, 0.9, 0x9a5240, { y: 27, skin: 'BRICK' });
      b.path([[22, 182], [208, -60]], 12, 0xa9836f, 0.05);
      // 得点板（2026年に、面積およそ700㎡の横長の画面へ替わった）の上の時計と照明塔
      const [cx, , cz] = b.at(15.5, 141.5);
      b.boxAt(cx, cz, 5, 5, 2, -0.27, G, { y: 28.8 });
      b.livePlane(b.at(12, 132.2, 37.4), -0.209, 3.8, 3.8, (c, H) => { c.fillStyle = '#1f3d33'; c.fillRect(0, 0, 1024, H); c.fillStyle = '#f4f2e6'; c.beginPath(); c.arc(512, H / 2, 470, 0, 7); c.fill(); c.strokeStyle = '#20282a'; for (const [a, l, w] of [[0.65, 250, 60], [1.4, 390, 40]]) { c.lineWidth = w; c.beginPath(); c.moveTo(512, H / 2); c.lineTo(512 + Math.sin(a) * l, H / 2 - Math.cos(a) * l); c.stroke(); } });
      b.lampRail(115, 155, 49.5, 48.8, 52, { color: 0x3f6459, foot: 35, every: 2 }); b.lampRail(209, 247, 49, 48.8, 52, { color: 0x3f6459, foot: 35, every: 2 }); b.lampRail(302, 329, 42, 48.8, 51.4, { color: 0x3f6459, foot: 34, every: 2 });
      b.banks([[34, 146, 40, 41.6, 43.4]], { color: 0x3f6459, foot: 31, posts: 7 });
      // 左中間の外の大きな白いホテルと、都心のビル
      b.box(-22, 235, 96, 44, 26, 0xd9d6cc, { skin: 'GRID', turn: -12 }); b.box(-6, 262, 40, 62, 26, 0xcfd2d0, { skin: 'GLASS' });
      b.tower(4, 300, 34, 70, 30, 0xb7a58e, { top: 'STEP' }); b.tower(13, 330, 32, 92, 30, 0x8c97a0, { skin: 'GLASS' }); b.tower(20, 345, 30, 84, 30, 0xb38468, { top: 'SPIRE' }); b.tower(-34, 330, 34, 52, 30, 0xb0a596);
      b.downtown(-20, 62, 270, 400, 30, [18, 60], [0xb7a58e, 0xa9b0b4, 0x9a6a56, 0xc9c5bb]);
      b.downtown(-90, -40, 260, 400, 14, [12, 30], [0x9a6a56, 0xb7a58e]);
      for (const s of [-1, 1]) { const p = b.against(180 + s * 33, 11); b.boxAt(p[0], p[2], 12, 22, 12, b.yawOf(p), 0x9a5240, { skin: 'BRICK' }); b.mesh().box([p[0], 22, p[2]], 13.5, 5, 13.5, s * 0.6, 0x3f6459, 1); }
      b.grove(140, 230, 95, 130, 40, [7, 11]);
    },
  }),
  park({
    id: 'fen', league: 'AL', name: 'フェンウェイ・パーク', capacity: 37755,
    note: 'Fenway Park（ボストン・レッドソックス）。1912年開場の現役最古の球場。高さ11.3mの緑の塀「グリーンモンスター」。',
    fence: [[-45, 310], [-9, 378.3], [-6, 379.3], [10, 418.3], [10.5, 417.7], [13.5, 380.9], [35, 380.2], [38.5, 378.6], [40.5, 370.7], [42, 357.9], [45, 302]],
    tops: [[-45, 37.2], [-14.5, 37.2], [-14.3, 17], [11.6, 17], [12.2, 5], [34, 5], [38, 4], [45, 3]],
    backstop: 60, wallColor: 0x2c6650,
    marks: [[-42.5, '310'], [-9, '379'], [1, '390'], [10.5, '420'], [16, '380'], [43.8, '302']],
    look: {
      seats: [0xa8443a], wall: K.brick, facade: 'BRICK', ground: 0x7d7f7c, crowd: 0.62,
      backstop: { h: 1.2, windows: 'NONE', pad: true, color: 0x1e4d3a, seen: true },
      plan: {
        stands: [
          // 内野：赤い箱席の奥に、木の青い席。屋根の下まで1続き
          ...deck([[-84, 9], [-98, 13]].reverse() as [number, number][], { d0: 0, slope: 0.2, colors: [0xa8443a] }),
          ...deck([[98, 26], [120, 27], [150, 28], [180, 27], [210, 30], [235, 24], [262, 13]], { d0: 0, slope: 0.2, colors: [0xa8443a, 0xa8443a, 0xa8443a, 0x2c4a7c] }),
          ...deck([[62, 17], [80, 20], [98, 26]], { d0: 0, slope: 0.2, colors: [0xa8443a, 0xa8443a, 0x2c4a7c] }),
          // 屋根の下のグランドスタンド（青い木の席）
          ...tier([[88, 24, 33], [120, 28, 40], [150, 29, 42], [166, 29, 42]], { y0: 6.6, slope: 0.3, colors: [0x2c4a7c], fascia: 0x1e4d3a }),
          ...tier([[194, 31, 43], [215, 29, 42], [240, 23, 34], [266, 12, 24]], { y0: 6.6, slope: 0.3, colors: [0x2c4a7c], fascia: 0x1e4d3a }),
          // 屋根の上の席（緑）
          ...tier([[92, 27, 34], [120, 31, 39], [152, 33, 41]], { y0: 15.4, slope: 0.5, colors: [0x24523f], fascia: 0x1e4d3a, open: true, pillar: 0x2b5a45 }),
          ...tier([[208, 34, 42], [235, 26, 34], [262, 14, 22]], { y0: 15.4, slope: 0.5, colors: [0x24523f], fascia: 0x1e4d3a, open: true, pillar: 0x2b5a45 }),
          // 右翼の屋上席
          { from: 66, to: 90, d0: 27, d1: [38, 40], y0: 13.6, slope: 0.4, colors: [0x24523f, 0xa8443a], fascia: 0x1e4d3a, open: true, pillar: 0x2b5a45 },
          // 左翼の塀の上の3列
          { from: -76, to: -29, d0: 0.4, d1: 4.6, y0: 12.4, slope: 0.62, colors: [0x24523f], fascia: 0x1e4d3a, facade: 'BRICK' },
          // 外野席：中堅から右中間へ、緑の長いす
          { from: -14, to: 20, d0: [1, 2], d1: [22, 46], y0: 5.6, slope: 0.3, colors: [0x24523f] },
          { from: 20, to: 58, d0: [15, 7.5], d1: [47, 38], y0: 2.6, slope: 0.29, colors: [0x24523f, 0x24523f, 0x24523f, 0x2a5a45] },
        ],
        roofs: [
          { from: 88, to: 152, d0: [29, 31], d1: [43, 46], y0: 14.6, y1: 13.6, color: 0xa9bcbe, frame: 0x2b5a45 },
          { from: 208, to: 268, d0: [32, 13], d1: [46, 27], y0: 14.6, y1: 13.6, color: 0xa9bcbe, frame: 0x2b5a45 },
          { from: 160, to: 200, d0: 28.5, d1: 40.5, y0: 26, y1: 26, color: 0xb9c6c4, frame: 0x2b5a45 },
        ],
        walls: [
          // ネット裏の上：ガラス張りの部屋と放送席
          { from: 160, to: 200, d: 29.5, y0: 11, y1: 26, color: 0x223b36 },
          { from: 160, to: 200, d: 42, y1: 16, color: 0x9a5240, facade: 'BRICK' },
          { from: 160, to: 200, d: 40, y0: 15, y1: 26, color: 0x2b5a45 },
        ],
        bands: [
          { from: 161, to: 199, d: 29.2, y: 12, h: 4.4, colors: [0x7f98a2, 0x8ba4ad] }, { from: 161, to: 199, d: 29.2, y: 18, h: 3, colors: [0x93abb3, 0x7d959e] },
        ],
      },
      board: { shape: 'WIDE', color: 0x1e4d3a, lineups: 0x8c2b30, width: 30.5, h: 11.6, deg: 10, back: 28.8, y: 25, legs: true },
      scenery: [{ k: 'ROAD', pts: [[-230, 20], [-82, 86], [-28, 142], [70, 235], [150, 330]], w: 14 }, { k: 'TOWN', r: 420, yaw: 12, tall: 0.5, near: 215 }],
    },
    ground: {
      dirt: 0xa8623f, turf: 0x5c8a3f, mow: mow('CHECKER', 6, 0.06), foul: { wide: 12.6, pole: 1.3, bend: 24 }, rail: 0x1e4d3a, dugout: 0x1e4d3a,
      track: { out: 5.2, side: 3.6, back: 4.4, color: 0xa8633f },
    },
    net: { top: 3.9, reach: 60 },
    build(b) {
      const G = 0x1e4d3a;
      // 緑の塀：細い目地、手動の得点板、はしご
      for (let d = -44; d < -15; d += 1.75) b.face(d, d + 0.06, 0.3, 11.2, 0x22503f, 'PLAIN', -0.09);
      for (const y of [2.4, 7.2, 9.2]) b.line(-45, -14.6, y, 0x22503f, 0.07);
      b.wallBoard(-30.5, 0.9, 33, 5.2);
      b.face(-21.3, -20.9, 4.2, 11.3, 0xdfe3df, 'PLAIN', -0.16);
      // 右翼の投球練習場の屋根つきのベンチ
      b.screen(29, 167, 17, 30, 5.2, { colors: [0x15305c, 0x7c2328, 0x15305c] });
      b.screen(-11, 143, 14.5, 9.5, 5.2, { colors: [0x7c2328] });
      b.hoop(-14, 60, 45, 8, 14.5, G);
      // 屋根席の奥をふさぐ深緑の壁と、席の中に立つ細い緑の鉄柱
      b.strip(92, 163, [40.6, 6], [40.6, 16.8], 0x1d3a30); b.strip(197, 262, [40.6, 6], [40.6, 16.8], 0x1d3a30);
      for (const [f, e] of [[96, 160], [200, 252]] as const) for (let g = f; g <= e; g += 8) { b.beam(b.ring(g, 21.4, 3.4), b.ring(g, 21.4, 16), 0.32, 0x2b5a45); b.beam(b.ring(g, 32, 7), b.ring(g, 32, 16.4), 0.32, 0x2b5a45); }
      // 本塁の後ろの上：ガラス張りの席と放送席。緑の窓わくと、上の深緑の帯
      for (const [y0, y1] of [[10.8, 14.8], [21.8, 26]] as const) { b.strip(163.5, 196.5, [15.6, y0], [15.6, y1], (i) => (i % 2 ? 0x7f979f : 0x90a8af), 1.4); for (let g = 163.5; g <= 196.6; g += 2.75) b.beam(b.ring(g, 15.4, y0), b.ring(g, 15.4, y1), 0.3, 0x1e4d3a); for (const y of [y0, y1]) b.strip(163.5, 196.5, [15.3, y - 0.5], [15.3, y + 0.4], 0x1e4d3a); }
      // 照明塔：緑の鉄骨
      b.banks([[-116, 48, 11, 35.7, 39.8], [-63, 79, 13, 35.7, 41.2], [-37, 98, 12, 35.7, 40.4], [-12, 118, 11, 35.8, 41.2], [36, 142, 14, 36.4, 41.2], [67, 84, 14, 35.7, 41.2], [116, 47, 12, 35.7, 39.8]], { color: 0x2b5a45, style: 'LATTICE' });
      // 左翼の外：ランズダウン通りの向こうの、れんがの店と立体駐車場
      for (const [x, n, w, d, h, c] of [[-104, 124, 62, 30, 13, 0x8c4f3f], [-58, 178, 66, 34, 14, 0x7d7a74], [-2, 236, 60, 34, 17, 0x94604a], [62, 306, 70, 34, 18, 0x9b8a78]] as const) {
        const [deg, r] = [(Math.atan2(x, n) * 180) / Math.PI, Math.hypot(x, n)];
        b.box(deg, r, w, h, d, c, { turn: deg + 45, skin: 'MASONRY' });
      }
      // 高速道路と線路
      b.path([[-330, 60], [-150, 190], [30, 372]], 46, 0x8a8c8b);
      b.path([[-330, 35], [-146, 166], [44, 356]], 9, 0x6d655c, 0.05);
      // 右翼と一塁側の外の街：れんがの低い建物
      b.box(47, 190, 70, 20, 40, 0x9a6a55, { skin: 'MASONRY', turn: 2 });
      b.box(76, 178, 60, 17, 44, 0xb5aca0, { skin: 'GRID', turn: 31 });
      b.box(104, 150, 80, 15, 34, 0x9a6f5c, { skin: 'MASONRY', turn: 59 });
      b.box(-118, 135, 60, 14, 40, 0x8e5a48, { skin: 'MASONRY', turn: -28 });
      b.box(-152, 128, 70, 18, 46, 0xa89c8e, { skin: 'GRID', turn: 40 });
      // 左中間の向こうの屋上に立つ白い看板（図柄は架空の色面）
      b.box(-19, 372, 34, 26, 24, 0xb08a6e, { skin: 'MASONRY' });
      b.box(-19, 372, 17, 17, 1, 0xeef0ee, { y: 29 });
      b.box(-19, 371.2, 13, 7, 0.4, 0xd9582e, { y: 32 });
      // バックベイの高層ビル
      b.far(41, 1250, 52, 229, 52, 0x8f9498, { skin: 'GRID' });
      b.far(36, 1870, 95, 241, 32, 0x7fa3b8, { skin: 'GLASS' });
      b.far(38.5, 1900, 40, 150, 40, 0xb09a84, { top: 'SPIRE' });
      b.far(43.5, 1300, 45, 160, 40, 0xc9c4ba, { top: 'CROWN' });
      b.far(47, 1000, 30, 226, 30, 0xa9c0cc, { skin: 'GLASS' });
      b.downtown(26, 58, 300, 390, 16, [16, 44], [0xb08a72, 0xc4b8a6, 0x9c6a56, 0xb9bcbc]);
      b.downtown(-60, -4, 390, 430, 16, [10, 28], [0xa77b66, 0xc4b8a6, 0x9c6a56]);
    },
  }),
  park({
    id: 'nyy', wallUp: 0.95, league: 'AL', name: 'ヤンキー・スタジアム', capacity: 46537,
    note: 'Yankee Stadium（ニューヨーク・ヤンキース）。2009年開場。最上段を一周する白い飾り格子。',
    fence: [[-45, 318], [-40, 341.9], [-36.5, 353.7], [-18.5, 390.7], [-14.5, 399.6], [-10.5, 405.2], [-6.5, 408.1], [-2, 408.5], [1, 407.2], [4.5, 402.9], [9, 393.7], [12.5, 383.5], [40, 325.5], [45, 314]],
    tops: [[-45, 8.5], [-20, 8.5], [0, 8.5], [45, 8]],
    backstop: 52.3, wallColor: 0x20345c,
    marks: [[-42.5, '318'], [-15.5, '399'], [0, '408'], [12.5, '385'], [42.5, '314']],
    look: {
      seats: [0x26375c], wall: 0xd8cdb6, facade: 'ARCADE', ground: 0x8f8f8a, crowd: 0.66,
      plan: {
        stands: [
          ...deck([[70, 21], [90, 24], [110, 28], [180, 28], [250, 28], [270, 24], [290, 21]], { d0: 0, slope: 0.23, colors: [0x26375c] }),
          ...tier([[62, 22, 34], [90, 26, 39], [110, 30, 43], [180, 30, 43], [250, 30, 43], [270, 26, 39], [298, 22, 34]], { y0: 9.6, slope: 0.4, colors: [0x26375c], fascia: 0xc9ccd0 }),
          ...tier([[84, 32, 54], [110, 37, 59], [180, 38, 58], [250, 37, 59], [276, 32, 54]], { y0: 18, slope: 0.56, colors: [0x26375c], fascia: 0xc9ccd0, open: true, skirt: 18 }),
          // 外野の青い長いす席
          { from: -50, to: -36, d0: 0, d1: [18, 14], slope: 0.36, colors: [0x26375c] },
          { from: -24, to: -13, d0: [10, 9], d1: 33, y0: 3.4, slope: 0.36, colors: [0x2b4f8e], bench: true },
          { from: 13, to: 44, d0: [1, 13], d1: [33, 36], y0: 3.4, slope: 0.36, colors: [0x2b4f8e], bench: true },
          { from: 44, to: 70, d0: 0, d1: [20, 21], slope: 0.3, colors: [0x26375c] },
        ],
        roofs: [
          { from: 78, to: 282, d0: [47, 47], d1: [62, 62], y0: 34.5, y1: 33, color: 0xdfe0dd, frame: 0xe4e6e6, post: 30 },
          { from: -62, to: 62, d0: 36, d1: 43, y0: 20, y1: 19.4, color: 0xdfe0dd, frame: 0xe4e6e6, post: 0 },
        ],
        walls: [{ from: -62, to: 62, d: 37, y1: 12, color: 0x9aa0a6, facade: 'ARCADE' }],
        bands: [{ from: 84, to: 276, d: 36.6, y: 16.4, h: 1, colors: [0x15305c, 0x24447c, 0x15305c], led: true }, { from: 70, to: 290, d: 25.6, y: 8.4, h: 0.9, colors: [0x24447c, 0x15305c], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1c2738, lineups: 0x24447c, width: 30.8, h: 18, deg: 1, back: 26, y: 16, foot: { w: 33, color: 0x2b3340 } },
      scenery: [{ k: 'TOWN', r: 420, yaw: 15, tall: 0.6, near: 220, skip: [[100, 170]] }],
    },
    ground: {
      dirt: 0xb08663, turf: 0x5b8f3f, mow: mow('CHECKER', 6, 0.08), foul: { wide: 11.6, pole: 2, bend: 24 }, rail: 0x20345c, dugout: 0x20345c,
      track: { out: 5, side: 3.8, back: 4.2, color: 0xa46a49 },
    },
    net: { top: 5, reach: 60 },
    build(b) {
      // 最上段を一周する白い飾り格子（銅板の「フリーズ」）。弓なりの縁と、たての細い桟
      const frieze = (from: number, to: number, d: number, top: number, h: number) => {
        const n = Math.round((to - from) / 1.1);
        b.along(from, to, d, n, (p, q, i) => {
          const u = (i % 4) / 4;
          const v = ((i % 4) + 1) / 4;
          const drop = (t: number) => h * (0.45 + 0.55 * (2 * t - 1) ** 2);
          b.mesh().quad([p[0], top - 1.1, p[2]], [q[0], top - 1.1, q[2]], [q[0], top, q[2]], [p[0], top, p[2]], 0xf2f2ee);
          b.mesh().quad([q[0], top - 1.1, q[2]], [p[0], top - 1.1, p[2]], [p[0], top, p[2]], [q[0], top, q[2]], 0xf2f2ee);
          b.beam([p[0], top - drop(u), p[2]], [q[0], top - drop(v), q[2]], 0.42, 0xf2f2ee);
          b.beam([p[0], top, p[2]], [p[0], top - drop(u), p[2]], u === 0 ? 0.6 : 0.22, 0xf2f2ee);
          b.beam([p[0], top - 1.9, p[2]], [q[0], top - 1.9, q[2]], 0.2, 0xf2f2ee);
        });
      };
      frieze(78, 282, 46.9, 34.6, 4.4);
      frieze(-62, 62, 35.9, 20.2, 3.6);
      b.eaves(1.9, 1.1, 0xe9ebea, -0.2);
      // 中堅：黒いガラスの店（打者の背景）と、その前の記念碑の庭
      b.box(0, 142, 46, 9.5, 9, 0x14181d, { skin: 'GLASS' });
      b.box(-1, 131, 40, 3.2, 3, 0x26463a);
      b.grove(-9, 8, 127, 131, 14, [2.6, 3.4]);
      // 投球練習場：左中間（ビジター）と右中間（ホーム）
      b.prism([[-72, 97], [-48, 111], [-53, 122], [-78, 108]], 0, 0.05, 0x5b8a4a);
      b.prism([[44, 113], [70, 96], [78, 107], [50, 125]], 0, 0.05, 0x5b8a4a);
      b.boxAt(-68, -108, 15, 3.4, 4, 0.52, 0xe6e6e2, { y: 0.4 });
      // 中央の画面の左右の、小さめの画面
      for (const s of [-1, 1]) { b.screen(1 + s * 15.5, 152, 16, 17, 10, { colors: [0x15305c, 0x24447c, 0x15305c] }); b.screen(s * 32, 152, 13.6, 24, 6, { colors: [0x2c4f86, 0x15305c, 0x2c4f86, 0x15305c] }); }
      // 旗の並ぶ屋根のふち
      b.along(-58, 58, 42, 26, (p) => { b.beam(p, [p[0], 25, p[2]], 0.16, 0xe4e6e6); b.wall([p[0], p[2]], [p[0] + 2, p[2]], 23.6, 24.9, 0x20345c); });
      // 正面：石灰岩の高い壁
      const [gx, , gz] = b.ring(180, 69);
      b.boxAt(gx, gz, 60, 33, 9, 0, 0xd8cdb6, { skin: 'STONE' });
      for (let i = -3; i <= 3; i++) b.boxAt(gx + i * 7.6, gz + 4.7, 4.4, 22, 0.5, 0, 0x4a5058, { y: 3 });
      // 右中間のすぐ外を走る高架の地下鉄と、その下の通り
      const el = [[-6, 204], [118, 102], [230, 6]] as [number, number][];
      b.path(el, 12, 0x5c625f, 8.6);
      b.path(el, 24, 0x77797a, 0.05);
      for (let i = 0; i < 2; i++) for (let t = 0; t < 1; t += 0.09) { const [x, n] = [el[i][0] + (el[i + 1][0] - el[i][0]) * t, el[i][1] + (el[i + 1][1] - el[i][1]) * t]; b.boxAt(x, -n, 9, 0.9, 1, 0.69, 0x4a6a5e, { y: 7.7 }); for (const s of [-4, 4]) b.beam([x + s * 0.63, 0, -(n + s * 0.77)], [x + s * 0.63, 8, -(n + s * 0.77)], 0.7, 0x4a6a5e); }
      for (let i = 0; i < 7; i++) { const t = 0.24 + i * 0.085; b.boxAt(-6 + 124 * t, -(204 - 102 * t), 12.6, 3.4, 3, -0.69 + Math.PI, 0xb9c0c4, { y: 9 }); }
      // まわりの6階建ての集合住宅と、裁判所
      b.downtown(-40, 66, 230, 390, 44, [16, 26], [0x9a6a52, 0xb08a68, 0xc4ad8a, 0x8a5a48]);
      b.downtown(-100, -44, 210, 390, 26, [16, 28], [0x9a6a52, 0xc4ad8a, 0xb7aa94]);
      b.box(36, 330, 60, 38, 50, 0xd9d2be, { skin: 'MASONRY' });
      // 三塁側の外：公園（もとの球場の跡）
      b.ground([[-210, 60], [-116, 40], [-70, -80], [-160, -190], [-260, -100]], 0x5f8f48);
      b.grove(-150, -95, 125, 260, 60, [9, 15]);
      b.box(112, 200, 60, 16, 70, 0xb5b2a8, { skin: 'GRID', turn: 60 });
    },
  }),
  park({
    id: 'tb', apron: { palms: true, lots: true }, wallUp: 0.95, league: 'AL', name: 'トロピカーナ・フィールド', capacity: 25025,
    note: 'Tropicana Field（タンパベイ・レイズ）。1990年開場。大リーグでただ1つの固定屋根のドーム。',
    fence: [[-45, 315], [-42.5, 329.7], [-38.5, 332.7], [-12, 394.7], [-8.5, 399], [-6, 409.4], [10, 402.9], [43, 332], [45, 322]],
    tops: [[-45, 11], [-31, 11], [-30.6, 9], [30.6, 9], [31, 11], [45, 11]],
    backstop: 50, wallColor: 0x1f4d7a, surface: 'ARTIFICIAL_TURF',
    marks: [[-42.5, '315'], [-19, '370'], [0, '404'], [19, '370'], [42.5, '322']],
    look: {
      seats: [0x2b4f8e], wall: 0xc9c6bb, facade: 'PANEL', ground: 0x74845c, crowd: 0.5,
      plan: {
        stands: [
          ...deck([[78, 20], [94, 24], [112, 28], [180, 27], [248, 28], [266, 24], [282, 20]], { d0: 0, slope: 0.26, colors: [0x2b4f8e] }),
          ...tier([[96, 26, 33], [180, 29, 36], [264, 26, 33]], { y0: 9.8, slope: 0.4, colors: [0x2b4f8e], fascia: 0xd9dcdc }),
          ...tier([[92, 30, 44], [112, 32, 50], [180, 33, 50], [248, 32, 50], [268, 30, 44]], { y0: 15.6, slope: 0.6, colors: [0x2b4f8e], fascia: 0xd9dcdc, open: true, skirt: 15 }),
          { from: -72, to: -18, d0: 0.4, d1: [22, 19], slope: 0.38, colors: [0x2b4f8e] },
          { from: 36, to: 72, d0: 0.4, d1: [18, 22], slope: 0.38, colors: [0x2b4f8e] },
          { from: 72, to: 78, d0: 0.4, d1: 20, slope: 0.32, colors: [0x2b4f8e] },
          { from: 282, to: 288, d0: 0.4, d1: 20, slope: 0.32, colors: [0x2b4f8e] },
        ],
        walls: [{ from: -74, to: 74, d: 27, y1: 23.5, color: 0x1d2a3c }],
        bands: [{ from: 94, to: 266, d: 29.6, y: 13.8, h: 0.9, colors: [0x1b2c50, 0x6fa8dc, 0x1b2c50], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1b2430, lineups: 0x1f4d7a, width: 36.6, h: 10.7, deg: -9, back: 23, y: 12.6 },
      scenery: [{ k: 'DOME', color: 0xe9e0c8, style: 'CABLE', fit: { r: 104, z: -56, y: 27, h: 40 } }],
    },
    ground: {
      dirt: 0xa5683f, turf: 0x4c8a4c, mow: mow('NONE', 6, 0), foul: { wide: 14.6, pole: 3.2, bend: 27 }, rail: 0x1f4d7a, dugout: 0x1b2c50,
      track: { out: 4.6, side: 3.6, back: 4.2, color: 0x8f5a3a },
    },
    build(b) {
      // 4つの輪の通路（A〜D）：外へ行くほど低く、本塁側が高い
      const C: [number, number] = [0, 52];
      for (const [r, y] of [[26, 57], [44, 53], [63, 46], [82, 37]] as const) {
        const pts = b.circle(C[0], C[1] - (57 - y) * 0.3, r, 0, 360, 44);
        const h = (n: number) => y - (n - C[1]) * 0.075;
        pts.forEach(([x, n], i) => { const [px, pn] = pts[(i + 43) % 44]; b.beam([px, h(pn), -pn], [x, h(n), -n], 0.8, 0x7f8a92); b.beam([px, h(pn) + 1.6, -pn], [x, h(n) + 1.6, -n], 0.3, 0x7f8a92); if (i % 4 === 0) { b.beam([x, h(n), -n], [x * 1.04, h(n) + 9, -(C[1] + (n - C[1]) * 1.04)], 0.24, 0x9aa4aa); if (r > 40) b.lampAt([x, h(n) - 2.6, -n], 7, 2, Math.atan2(-x, n - 45), 0x7f8a92); } });
      }
      // もう1枚の画面と、右中間の後ろのエイの水槽、中堅のガラスの店
      // 外野の席の上に、切れ目なく並ぶ看板（文字なし）
      { let k = 0; for (const [g, w, y, h] of [[-52, 11, 13, 8], [-44, 13, 14.4, 6], [-36, 14, 12.6, 9], [-28, 12, 13, 7.6], [7, 12, 12.6, 10.4], [15, 14, 12.6, 10.4], [23.5, 15, 12.6, 10.4], [32, 13, 12.6, 9.6], [41, 14, 14, 6.4], [50, 12, 14, 6.4]] as const) { const p = b.ring(g * 1.32, 25.6); b.boxAt(p[0], p[2], w, h, 0.8, b.yawOf(p), [0x2f6a4a, 0x8d2f2b, 0xdedcd2, 0x2b3f5c, 0x23282e, 0x23282e, 0x2f8f4a, 0x9aa4a8, 0x2b5f86, 0x3b4f6a][k++], { y }); } }
      // 中堅右の、だいだいの大きな玉
      { const p = b.ring(20, 24.4); b.ball(p[0], 20, p[2], 2.6, 0xf0a52c); }
      b.prism([[27, 125], [41, 118], [44, 124], [30, 131]], 0, 3.6, 0x4fb0c0, { top: 0x5fc6d2 }); for (const [x, n] of [[32, 126], [38, 122]]) b.boxAt(x, -n, 1.6, 0.2, 1.2, 0.4, 0x5b4a3a, { y: 3.7 });
      b.box(0, 135, 40, 8, 10, 0x1f2a30, { skin: 'GLASS' }); b.box(0, 128, 30, 6.4, 1.2, 0x18242a);
      // ファウル線ぞいの投球練習場（グラウンドの中）
      for (const s of [-1, 1]) for (const k of [0, 2.2]) { const [x, n] = [s * (57 + k * 0.7), 49 - k * 0.7]; b.drum(x, -n, 1.5, 1.2, 0.02, 0.26, 0xa5683f, 14); }
      // 外：円い入口の棟、円い斜路の塔4つ、広い駐車場とやし
      for (const d of [-52, -98, 152, 196]) { const a = (d * Math.PI) / 180; const [cx, cz] = [Math.sin(a) * 122, -52 - Math.cos(a) * 122]; for (let y = 0; y < 20; y += 4) b.drum(cx, cz, 14, 14, y, y + 1.4, 0xd3cfc4, 24); b.drum(cx, cz, 7, 7, 0, 19, 0x7c7a74, 18); }
      for (let i = 0; i < 60; i++) { const [x, , z] = b.at(i * 6, 235 + (i % 3) * 30); b.palm(x, z, 11 + b.rnd() * 4); }
      for (let i = 0; i < 160; i++) { const [x, , z] = b.at(i * 2.25, 225 + 110 * b.rnd()); b.boxAt(x, z, 1.9, 1.4, 4.4, 0.77, [0xd9dbdc, 0x8d1f24, 0x2b4468, 0x33373a, 0xa8adb0][i % 5]); }
      b.downtown(0, 80, 340, 420, 16, [14, 50], [0xd3cbb8, 0x9fb1ba, 0xc9b592]); b.grove(90, 330, 340, 420, 80, [9, 14]);
    },
  }),
  park({
    id: 'tor', wallUp: 0.95, league: 'AL', name: 'ロジャース・センター', capacity: 39150,
    note: 'Rogers Centre（トロント・ブルージェイズ）。1989年開場、旧スカイドーム。開閉式の屋根と、外野を見下ろすホテル。',
    fence: [[-45, 328], [-33, 368], [-22, 381], [-12, 398], [0, 400], [14, 396], [22, 372], [33, 359], [45, 328]],
    tops: [[-45, 14.3], [-36, 14.3], [-35, 11.2], [-17, 11.2], [-16, 8], [14, 8], [15, 10.8], [30, 10.8], [33, 12.6], [45, 12.6]],
    backstop: 60, wallColor: 0x1d3f73, surface: 'ARTIFICIAL_TURF',
    marks: [[-42.5, '328'], [-33, '368'], [-22, '381'], [0, '400'], [22, '372'], [33, '359'], [42.5, '328']],
    look: {
      seats: [0x2f66b4], wall: 0xc9c7bf, facade: 'RIBS', ground: 0x86878a, crowd: 0.6,
      plan: {
        stands: [
          ...deck([[70, 20], [90, 24], [112, 29], [180, 29], [248, 29], [270, 24], [290, 20]], { d0: 0, slope: 0.25, colors: [0x2458a6] }),
          ...tier([[66, 21, 33], [112, 30, 42], [180, 30, 42], [248, 30, 42], [294, 21, 33]], { y0: 9.4, slope: 0.42, colors: [0x2458a6], fascia: 0x1f3f78 }),
          ...tier([[62, 34, 50], [90, 38, 58], [112, 41, 63], [180, 40, 62], [248, 41, 63], [270, 38, 58], [298, 34, 50]], { y0: 23, slope: 0.68, colors: [0x2458a6], fascia: 0xd9dcdc, open: true, skirt: 23 }),
          // 外野：塀のすぐ後ろの高い席と、2階・3階
          { from: -62, to: -46, d0: 0.4, d1: 20, slope: 0.34, colors: [0x2458a6] },
          { from: 46, to: 70, d0: 0.4, d1: 20, slope: 0.34, colors: [0x2458a6] },
          { from: -46, to: -16, d0: 9, d1: 19, y0: 4.6, slope: 0.36, colors: [0x2458a6] },
          { from: 16, to: 46, d0: 9, d1: 19, y0: 4.6, slope: 0.36, colors: [0x2458a6] },
          { from: -66, to: -22, d0: [21, 19], d1: [33, 31], y0: 10.6, slope: 0.44, colors: [0x2458a6], fascia: 0x1f3f78, open: true, skirt: 10 },
          { from: 22, to: 66, d0: [19, 21], d1: [31, 33], y0: 10.6, slope: 0.44, colors: [0x2458a6], fascia: 0x1f3f78, open: true, skirt: 10 },
          { from: -62, to: -30, d0: [34, 33], d1: [50, 44], y0: 23, slope: 0.6, colors: [0x2458a6], fascia: 0xd9dcdc, open: true, skirt: 22 },
          { from: 30, to: 62, d0: [33, 34], d1: [44, 50], y0: 23, slope: 0.6, colors: [0x2458a6], fascia: 0xd9dcdc, open: true, skirt: 22 },
        ],
        bands: [{ from: 66, to: 294, d: 37, y: 18, h: 1.1, colors: [0x15305c, 0x2458a6, 0x15305c], led: true }],
      },
      board: { shape: 'WIDE', color: 0x14202e, lineups: 0x1f4f96, width: 45, h: 18.6, deg: 0, back: 26, y: 14 },
      scenery: [{ k: 'TOWN', r: 420, yaw: 17, tall: 0.9, near: 250, skip: [[110, 250]] }],
    },
    ground: {
      dirt: 0xa9603f, turf: 0x4a8a4a, mow: mow('COLUMNS', 6, 0.05), foul: { wide: 14, pole: 3, bend: 27 }, rail: 0x1d3f73, dugout: 0x1d3f73,
      track: { out: 4.6, side: 3.6, back: 4.2, color: 0x8f5238 },
    },
    net: { top: 9.1 },
    build(b) {
      const W = 0xe9ecec;
      // 中堅の後ろ：画面の両わきと上に客室の窓が並ぶホテル
      const HW = 0xdfe3e2;
      b.boxAt(0, -164, 104, 7, 14, 0, 0x2a333c, { y: 6 }); b.boxAt(0, -164, 46, 5.4, 12, 0, HW, { y: 33.4 });
      const room = (x: number, y: number, z: number, yaw: number, w = 4.4) => { const [c, s] = [Math.cos(yaw), Math.sin(yaw)]; b.boxAt(x, z, w, 3, 0.4, yaw, 0x3f4d58, { y }); for (const k of [-1 / 6, 1 / 6]) b.boxAt(x + k * w * c + 0.24 * s, z - k * w * s + 0.24 * c, 0.24, 3, 0.2, yaw, 0xf1f3f2, { y }); b.boxAt(x + 0.24 * s, z + 0.24 * c, w, 0.24, 0.2, yaw, 0xf1f3f2, { y: y + 1.9 }); };
      for (let i = 0; i < 8; i++) room((i - 3.5) * 5.5, 34.6, -157.8, 0);
      for (const s of [-1, 1]) {
        b.boxAt(s * 37.6, -164, 29.6, 25.6, 12, 0, HW, { y: 13 });
        for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) room(s * 37.6 + (i - 2) * 5.6, 24 + r * 4.6, -157.8, 0);
        // 画面の両わきの下の、横長の画面
        b.boxAt(s * 37.6, -157.4, 29.6, 8.6, 1, 0, 0x14202e, { y: 13.4 }); b.livePlane([s * 37.6, 14, -156.8], 0, 28.6, 7.4, (c, H) => { c.fillStyle = '#143a72'; c.fillRect(0, 0, 1024, H); c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 5; for (let i = 0; i < 5; i++) { const x = 110 + i * 201; c.beginPath(); c.moveTo(x, H * 0.24); c.lineTo(x + 62, H * 0.5); c.lineTo(x, H * 0.76); c.lineTo(x - 62, H * 0.5); c.closePath(); c.stroke(); } });
        // 客席の上へ、弧を描いて続く客室の窓
        for (let i = 0; i < 13; i++) { const a = ((25 + i * 3.1) * Math.PI) / 180; const [x, n] = [s * 119 * Math.sin(a), 58 + 119 * Math.cos(a)]; const yaw = -s * a; b.boxAt(x, -n, 6.8, 6.6, 1, yaw, HW, { y: 32 }); room(x - 0.6 * Math.sin(a) * s, 33.6, -n + 0.6 * Math.cos(a), yaw, 4.8); }
      }
      b.box(0, 127, 34, 9.6, 1.6, 0x101c18); b.box(0, 135, 40, 10, 9, 0x26303a, { skin: 'GLASS' });
      // 塀の後ろの、高くした投球練習場
      for (const s of [-1, 1]) b.prism(([[34, 114], [64, 93], [68, 99], [37, 121]] as [number, number][]).map(([x, n]) => [s * x, n] as [number, number]), 0, 2.6, 0x4a8a4a);
      // まるい外壁の内側（コンクリート）
      b.shell(b.circle(0, 58, 122, 42, 318, 44), 0, 38, 0xb9b8b1, 'PLAIN', false); b.shell(b.circle(0, 58, 122, -42, 42, 14), 0, 40, 0xb9b8b1, 'PLAIN', false);
      b.circle(0, 58, 121, 0, 360, 60).forEach(([x, n], i, a) => { const [px, pn] = a[(i + 59) % 60]; b.beam([px, 39, -pn], [x, 39, -n], 1.8, W); });
      // 開いた屋根：外野の奥へ3枚が重なる。半円の筒形の白い板と、奥の4分の1の円い屋根
      for (const [n0, n1, y, r] of [[112, 158, 40, 119], [122, 170, 37, 112]] as const) b.roofPanel([[-r, n0], [r, n0], [r, n1], [-r, n1]], [y, y, y, y], 47, 0x59605c, { solid: 0xf2f4f4, truss: 0x9aa39f, bays: 5, thick: 1.6 });
      for (let i = 0; i <= 14; i++) { const u = (i / 14) * 2 - 1; const y = 40 + 47 * (1 - u * u); if (i) { const v = ((i - 1) / 14) * 2 - 1; const y2 = 40 + 47 * (1 - v * v); b.beam([v * 119, y2 - 1.6, -112], [u * 119, y - 1.6, -112], 2.2, 0xc4cbce); b.beam([v * 119, y2 - 6, -114], [u * 119, y - 6, -114], 0.9, 0xc4cbce); b.beam([v * 119, y2 - 6, -114], [u * 119, y - 1.6, -112], 0.5, 0xc4cbce); } }
      const q = b.circle(0, 108, 112, -90, 90, 22); for (let i = 0; i < 22; i++) { const [p, r] = [q[i], q[i + 1]]; const m = (v: [number, number], k: number): P3 => [v[0] * k, 36 + 44 * Math.sqrt(1 - k * k), -(108 + (v[1] - 108) * k)]; for (let j = 0; j < 5; j++) { const [k0, k1] = [1 - j * 0.2, 1 - (j + 1) * 0.2]; b.oneSided(m(p, k0), m(r, k0), m(r, k1), m(p, k1), 0x4f5652); b.oneSided(m(r, k0), m(p, k0), m(p, k1), m(r, k1), 0xf2f4f4); if (i % 2 === 0) { const t = (v: P3): P3 => [v[0] * 0.97, v[1] - 1.6, v[2] + 2]; b.beam(t(m(p, k0)), t(m(p, k1)), 0.6, 0x9aa39f); b.beam(t(m(p, k0)), t(m(r, k1)), 0.4, 0x8a938f); b.beam(t(m(p, k1)), t(m(q[i + 2] ?? r, k1)), 0.5, 0x9aa39f); } } }
      // 屋根のふちの横長の照明
      b.circle(0, 58, 117, 62, 298, 22).forEach(([x, n], i) => { if (i % 2 === 0) b.lampAt([x, 40.6, -n], 13, 4.4, Math.atan2(-x, n - 45), 0x4a5056); });
      // 右奥にそびえる塔：3本足のコンクリートの柱、円い展望室、先の細いアンテナ
      const [tx, , tz] = b.at(55, 212); const T = 0xb7b4ab;
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; b.beam([tx + Math.cos(a) * 15, 0, tz + Math.sin(a) * 15], [tx, 190, tz], 7, T); } b.drum(tx, tz, 9, 5.4, 0, 296, T, 12);
      b.drum(tx, tz, 7, 16, 288, 296, 0xe6e6e2, 26); b.drum(tx, tz, 17.5, 17.5, 296, 305, 0x3d4d58, 26); b.drum(tx, tz, 17.5, 9, 305, 312, 0xe6e6e2, 26); b.drum(tx, tz, 5, 4, 312, 384, T, 12); b.drum(tx, tz, 7.4, 7.4, 384, 390, 0x3d4d58, 18); b.drum(tx, tz, 2.4, 0.5, 390, 470, 0xe6e8e8, 8);
      // 都心の高層ビルと湖
      b.far(62, 900, 50, 298, 45, 0xe9ebe9, { skin: 'GRID' }); b.far(66, 950, 50, 275, 45, 0xa5523f, { skin: 'GRID', top: 'STEP' }); b.far(70, 850, 50, 261, 45, 0x9fb1ba, { skin: 'GLASS', top: 'STEP' }); b.far(75, 850, 48, 223, 45, 0x20262b, { skin: 'GLASS' }); b.far(58, 1000, 48, 239, 45, 0xc9b070, { skin: 'GLASS' });
      b.downtown(-78, 92, 260, 410, 60, [44, 118], [0x9fb1ba, 0xb7c3c9, 0x7f98a8, 0xc9c5bb]);
      b.ground([[-420, -190], [-160, -240], [180, -240], [420, -120], [420, -440], [-420, -440]], 0x4f7f96, 0.04); b.path([[-420, -140], [0, -150], [420, -60]], 30, 0x8d8f8e, 10);
    },
  }),
];
