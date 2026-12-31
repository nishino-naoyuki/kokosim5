import type { P3 } from '../meshKit';
import { deck, mow, park, tier, type MlbPark } from './kit';

export const NL_EAST: MlbPark[] = [
  park({
    id: 'atl', airView: [26, 43], league: 'NL', name: 'トゥルーイスト・パーク', capacity: 41108,
    note: 'Truist Park（アトランタ・ブレーブス）。2017年開場。大きな白い日よけと、中堅の岩と滝。',
    fence: [[-45, 335], [-22, 385], [0, 400], [22, 375], [45, 325]],
    tops: [[-45, 11], [-33, 11], [-32, 6], [-22, 6], [0, 8.7], [20, 8.7], [21, 16], [45, 16]],
    backstop: 54, wallColor: 0x1e4236,
    marks: [[-42.5, '335'], [-22, '385'], [0, '400'], [22, '375'], [42.5, '325']],
    look: {
      seats: [0x26375c], wall: 0x9f5a44, facade: 'BAYS', ground: 0x8b8a84, crowd: 0.6,
      plan: {
        stands: [
          ...deck([[82, 22], [100, 28], [135, 30], [180, 27], [225, 30], [262, 28], [280, 23]], { d0: 0, slope: 0.25, colors: [0x26375c] }),
          ...tier([[90, 27, 37], [135, 32, 42], [180, 29, 39], [225, 32, 42], [284, 25, 36]], { y0: 10.4, slope: 0.4, colors: [0x26375c], fascia: 0x8d2a33 }),
          ...tier([[88, 34, 54], [115, 40, 61], [180, 38, 60], [245, 40, 61], [282, 33, 53]], { y0: 18.6, slope: 0.6, colors: [0x26375c], fascia: 0x2a2f38, open: true, skirt: 18 }),
          // 左翼の3段
          { from: -76, to: -42, d0: 0.4, d1: [21, 20], slope: 0.32, colors: [0x26375c] },
          { from: -76, to: -46, d0: 19, d1: [36, 34], y0: 12.6, slope: 0.5, colors: [0x26375c], fascia: 0x2a2f38, open: true, skirt: 12 },
          { from: -39, to: -12, d0: [8, 3], d1: [22, 21], y0: 3.4, slope: 0.36, colors: [0x26375c] },
          // 右翼：れんがの壁の上の2段
          { from: 40, to: 76, d0: 0.4, d1: [17, 18], slope: 0.4, colors: [0x26375c] },
          { from: 40, to: 76, d0: 15, d1: [31, 32], y0: 14.4, slope: 0.5, colors: [0x26375c], fascia: 0x2a2f38, open: true, skirt: 14 },
        ],
        roofs: [
          { from: 88, to: 292, d0: [40, 36], d1: [76, 68], y0: 39.5, y1: 43.5, color: 0xaeb4b8, frame: 0x3a4450, post: 34 },
          { from: -68, to: -48, d0: [32, 32], d1: [62, 54], y0: 38.6, y1: 41.6, color: 0xaeb4b8, frame: 0x3a4450, post: 22 },
        ],
        bands: [{ from: 90, to: 282, d: 37.6, y: 16.6, h: 1, colors: [0x16264a, 0x9c2532, 0x16264a], led: true }, { from: 40, to: 76, d: 14.6, y: 12.8, h: 1, colors: [0x16264a, 0x9c2532], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1c232d, lineups: 0x16264a, width: 37, h: 19.5, deg: 0, back: 16.1, y: 24.5, truss: 0x23292f },
      scenery: [{ k: 'WOODS', from: -180, to: 180, near: 330 }, { k: 'TOWN', r: 410, yaw: 22, tall: 0.6, near: 300 }],
    },
    ground: {
      dirt: 0xb5764c, turf: 0x5f9150, mow: mow('COLUMNS', 9, 0.07), foul: { wide: 12.8, pole: 1.8, bend: 26 }, rail: 0x1e4236, dugout: 0x1c232d,
      track: { out: 4.8, side: 3.8, back: 4.2, color: 0xb5835f },
    },
    build(b) {
      // 右翼のれんがの壁
      b.face(21.5, 45, 2.6, 'TOP', 0xa35a45, 'BRICK', -0.06); b.face(26, 40, 2.8, 4.7, 0x14181c, 'PLAIN', -0.1);
      for (let i = 0; i < 8; i++) b.face(26.4 + i * 1.7, 27.8 + i * 1.7, 3, 4.5, [0x16264a, 0x26364f, 0x7a2028][i % 3], 'PLAIN', -0.13);
      // 中堅やや右：岩と滝、噴水、松の木
      b.box(8, 137, 34, 11.4, 1.4, 0x3d5c4c); b.box(8, 136, 16, 5.4, 0.8, 0x7d9a94, { y: 1.4 });
      for (let i = 0; i < 44; i++) { const t = b.rnd(); const [x, , z] = b.at(2 + 12 * b.rnd(), 122 + 12 * t); const w = 1.3 + 1.7 * b.rnd(); b.boulder(x, 3.6 * t - 0.3, z, w, w * 1.1, [0xa89a80, 0x8f8a80, 0xb7a98e][i % 3]); }
      for (const d of [5.4, 8, 10.6]) b.cascade(b.at(d, 122.4, 1), b.at(d, 134.6, 6.6), 2, 6);
      for (const d of [2.8, 6, 9.4, 12.4]) { const p = b.at(d, 124.4, 2.4); b.jet(p, 9.5); }
      b.grove(0, 15, 132, 140, 16, [9, 14], { cone: true }); b.box(-6, 126, 26, 6, 1.4, 0x1c2f28);
      // 左翼：2026年からの大きな画面（27m×8.5m）と、その下の6つの部屋席・細い画面
      b.screen(-23, 142, 23.4, 27.4, 8.5, { colors: [0x16264a, 0x26406e, 0x7a2028] }); b.box(-23, 142.6, 27, 4.2, 4, 0x2a2f38, { y: 16.6 }); for (const k of [-5, -1.7, 1.7, 5]) b.beam(b.at(-23 + k, 142.8), b.at(-23 + k, 142.8, 24), 0.8, 0x3a4450); b.screen(-23, 140, 21.2, 20.1, 1.2, { colors: [0x9c2532, 0x16264a] });
      for (let i = 0; i < 6; i++) { const [x, , z] = b.at(-23 + (i - 2.5) * 1.72, 139.9); b.boxAt(x, z, 3.4, 2.4, 0.3, 23 * (Math.PI / 180), 0x8fa0a8, { y: 17.2 }); }
      // 投球練習場
      b.prism([[44, 111], [73, 82], [80, 88], [50, 118]], 0, 0.06, 0x5b8a4a); b.prism([[-66, 97], [-46, 112], [-51, 119], [-72, 104]], 0, 0.06, 0x5b8a4a);
      // 照明：日よけの先と外野の塔
      b.eaves(1, 1.7, 0x3a4450, -0.6); b.banks([[-32, 144, 4.6, 49, 62.4], [-23, 147, 4.6, 49, 63], [21, 140, 4.6, 49, 63], [31, 134, 4.6, 49, 63]], { color: 0x3a4450, style: 'MAST', thick: 1 });
      // 外野の外の商店街：れんがとガラスの建物、大きなホテル
      b.box(38, 188, 26, 58, 64, 0xb9c3c8, { skin: 'GLASS', turn: 4 }); b.box(29, 206, 40, 48, 22, 0xd3cfc4, { skin: 'GRID', turn: 10 });
      b.box(-45, 202, 44, 42, 54, 0x8c5a48, { skin: 'GLASS', turn: -6 }); b.box(-20, 186, 58, 15, 26, 0xa35a45, { skin: 'MASONRY', turn: -14 }); b.box(3, 190, 52, 13, 24, 0xc9b592, { skin: 'MASONRY' }); b.box(19, 186, 34, 17, 22, 0x9a5240, { skin: 'MASONRY', turn: 14 });
      b.box(57, 178, 48, 22, 30, 0xa35a45, { skin: 'MASONRY', turn: 6 }); b.box(-66, 190, 40, 24, 30, 0xb0a48e, { skin: 'GRID' });
      b.tower(8, 330, 34, 76, 30, 0x7f98a8, { skin: 'GLASS' }); b.tower(-12, 370, 34, 60, 30, 0xb7aa94); b.tower(48, 340, 34, 66, 30, 0x9fb1ba, { skin: 'GLASS' }); b.tower(-34, 360, 36, 54, 30, 0x8fa4b0, { skin: 'GLASS' });
      b.path([[-330, 230], [-60, 262], [330, 250]], 40, 0x8b8d8c); b.path([[-300, -100], [-60, -165], [90, -150], [220, 40]], 14, 0x7c7e80);
      b.grove(-60, 60, 270, 390, 120, [11, 18]); b.grove(70, 290, 135, 390, 200, [11, 18]);
    },
  }),
  park({
    id: 'mia', apron: { palms: true }, league: 'NL', name: 'ローンデポ・パーク', capacity: 36742,
    note: 'loanDepot park（マイアミ・マーリンズ）。2012年開場。白い曲面の開閉式屋根と、左翼の向こうに街が見えるガラスの壁。',
    fence: [[-45, 344], [-22, 386], [0, 400], [22, 387], [45, 335]],
    tops: [[-45, 10], [-30, 10], [-28, 7], [28, 7], [30, 10], [45, 12]],
    backstop: 47, wallColor: 0x243f74, surface: 'ARTIFICIAL_TURF',
    marks: [[-42.5, '344'], [-22, '386'], [0, '400'], [22, '387'], [42.5, '335']],
    look: {
      seats: [0x24509c], wall: 0xeef0ef, facade: 'ROUND', ground: 0x8c8f8c, crowd: 0.45,
      plan: {
        stands: [
          ...deck([[70, 22], [92, 25], [112, 28], [180, 27], [248, 28], [270, 24], [284, 19]], { d0: 0, slope: 0.26, colors: [0x24509c] }),
          ...tier([[74, 22, 32], [112, 29, 39], [180, 28, 38], [248, 29, 39], [282, 20, 30]], { y0: 9.6, slope: 0.42, colors: [0x24509c], fascia: 0xeef0ef }),
          ...tier([[78, 30, 48], [112, 35, 56], [180, 34, 55], [248, 35, 56], [274, 29, 46]], { y0: 18.4, slope: 0.62, colors: [0x24509c], fascia: 0xeef0ef, open: true, skirt: 18 }),
          { from: -72, to: -44, d0: 0.4, d1: [15, 13], slope: 0.36, colors: [0x24509c] },
          { from: 24, to: 70, d0: [2, 0.4], d1: [20, 22], slope: 0.34, colors: [0x24509c] },
          { from: 34, to: 72, d0: 20, d1: [34, 36], y0: 12.4, slope: 0.54, colors: [0x24509c], fascia: 0xeef0ef, open: true, skirt: 12 },
        ],
        bands: [{ from: 78, to: 278, d: 33.4, y: 16, h: 1.1, colors: [0x14242c, 0x2aa3c4, 0xd8456a], led: true }],
      },
      board: { shape: 'WIDE', color: 0x14242c, lineups: 0x1f7fa0, width: 31, h: 15.6, deg: 14, back: 27, y: 21.5 },
      scenery: [{ k: 'TOWN', r: 420, yaw: 38, tall: 0.35, near: 260 }],
    },
    ground: {
      dirt: 0xb5673a, turf: 0x4a8a48, mow: mow('DIAGONAL', 6, 0.05), foul: { wide: 12, pole: 2, bend: 23 }, rail: 0x243f74, dugout: 0x14242c,
      track: { out: 4.6, side: 3.6, back: 4, color: 0xb0633a },
    },
    build(b) {
      b.avenue(-20, 44, 226, { palms: true });
      const W = 0xe9ecec;
      const H = 54;
      // 曲面の白い外壁の内側。左翼は6枚の大きなガラスの引き戸、その向こうに街
      const C: [number, number] = [6, 52];
      const pt = (d: number, r = 126): [number, number] => { const a = (d * Math.PI) / 180; return [C[0] + r * Math.sin(a), C[1] + r * Math.cos(a)]; };
      const [g0, g1] = [pt(-74), pt(-10)];
      b.shell(b.circle(C[0], C[1], 126, -10, 286, 44), 0, H, 0xd3d8d9, 'PLAIN', false);
      b.shell([g0, g1], 0, 7, 0xd3d8d9, 'PLAIN', false); b.shell([g0, g1], 45, H, 0xd3d8d9, 'PLAIN', false);
      for (let i = 0; i <= 12; i++) { const t = i / 12; const [x, n] = [g0[0] + (g1[0] - g0[0]) * t, g0[1] + (g1[1] - g0[1]) * t]; b.beam([x, 7, -n], [x, 45, -n], i % 2 ? 0.4 : 2.2, 0xe4e8e8); } for (const y of [7, 19.6, 32.3, 45]) b.beam([g0[0], y, -g0[1]], [g1[0], y, -g1[1]], y === 7 || y === 45 ? 1.6 : 0.6, 0xc4ccd0);
      // 白い屋根（閉じた形）：3枚
      for (const [x0, x1, y] of [[-122, -36, H + 1], [-44, 56, H + 6], [48, 134, H + 1]] as const) b.roofPanel([[x0, -78], [x1, -78], [x1, 182], [x0, 182]], [y, y, y, y], 3, 0x646c70, { truss: 0xaab3b7, bays: 9 });
      b.ceilingLamps([[-88, 0], [-96, 40], [96, 0], [104, 40], [-60, -40], [66, -40], [92, 96], [40, 150]], 48, 13, 3.6);
      // 画面の両わきの、折れた灰色の翼（縦の細いすじ）と、後ろの白い大ばりと丸柱
      { const o = b.onBoard(); const wing = (q: [number, number, number][]) => { const [a, c, d, e] = q.map(([x, y, z]) => o.at(x, y, z)); b.mesh().quad(a, c, d, e, 0xaeb4b6); b.mesh().quad(c, a, e, d, 0x8f9698); for (let i = 1; i < 12; i++) { const t = i / 12; const m = (u: P3, v: P3): P3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t]; b.beam(m(a, c), m(e, d), 0.22, 0xc9cecf); } };
        wing([[-31, 27, -4], [-15.6, 20.6, 1], [-15.6, 38, 1], [-33, 33, -4]]); wing([[15.6, 20.6, 1], [23, 22.6, -3], [28, 38.6, -4], [15.6, 38, 1]]);
        b.beam(o.at(-15.6, 38.4, 0.6), o.at(0, 39.6, 0.6), 0.9, 0xaeb4b6); b.beam(o.at(0, 39.6, 0.6), o.at(15.6, 38.4, 0.6), 0.9, 0xaeb4b6);
        const [p, q] = [b.ring(28, 40), b.ring(78, 36)]; b.beam([p[0], 40, p[2]], [q[0], 40, q[2]], 5, W); for (let i = 0; i < 9; i++) { const t = (i + 0.5) / 9; const v: P3 = [p[0] + (q[0] - p[0]) * t, 36, p[2] + (q[2] - p[2]) * t]; b.lampAt([v[0] - 2, v[1], v[2] + 2], 6, 1.8, Math.atan2(-v[0], -45 - v[2]), 0x3a4046); } for (const t of [0.12, 0.5, 0.88]) b.drum(p[0] + (q[0] - p[0]) * t, p[2] + (q[2] - p[2]) * t, 1.5, 1.5, 0, 38, W, 16); }
      // 中堅左の、白い段々の店
      for (let k = 0; k < 3; k++) { const p = b.ring(-19, 9 + k * 1.4); b.boxAt(p[0], p[2], 22 - k * 3, 0.9, 9, b.yawOf(p), W, { y: 4.4 + k * 4.2 }); if (k < 2) b.boxAt(p[0], p[2], 20 - k * 3, 3.3, 7, b.yawOf(p), 0x4a5358, { y: 5.3 + k * 4.2, skin: 'GLASS' }); }
      // 中堅の芝の斜面
      b.strip(-44, 26, [1, 2.6], [8, 7.4], 0x4c6f3a);
      // 中堅：黒い背景と、右の画面のほかの横長の画面
      b.box(0, 134, 40, 13, 2, 0x14201e);
      b.screen(35, 160, 24, 24, 9, { colors: [0x1f7fa0, 0xd8456a, 0x1f7fa0] });
      // 左翼の投球練習場と店
      b.prism([[-72, 92], [-56, 105], [-61, 112], [-77, 99]], 0, 0.05, 0x4a8a48); b.prism([[60, 104], [76, 90], [81, 96], [65, 111]], 0, 0.05, 0x4a8a48);
      // 外：開いた屋根が乗る線路の柱、やしの木、低い住宅、湾の手前の高層ビル
      for (const n of [150, -40]) { b.boxAt(200, -n, 170, 3, 6, 0, W, { y: 46 }); for (const x of [150, 185, 220, 255, 280]) b.boxAt(x, -n, 4, 46, 6, 0, W); }
      for (let i = 0; i < 60; i++) { const [x, , z] = b.at(i * 6, 205 + (i % 3) * 16); b.palm(x, z, 11 + b.rnd() * 5); }
      b.downtown(-72, -10, 300, 410, 46, [50, 128], [0x9fb8c4, 0xd9dcdc, 0x7f9fb0, 0xc9d3d6]); b.far(-42, 2900, 60, 265, 60, 0x9fb8c4, { skin: 'GLASS', top: 'STEP' }); b.far(-36, 2900, 60, 240, 60, 0xd9dcdc, { skin: 'GLASS' });
    },
  }),
  park({
    id: 'nym', apron: { lots: true }, wallUp: 0.6, league: 'NL', name: 'シティ・フィールド', capacity: 41922,
    note: 'Citi Field（ニューヨーク・メッツ）。2009年開場。れんがの円形の入口と、本塁打でせり上がる赤いりんご。',
    fence: [[-45, 335], [-36.5, 359.6], [-5.5, 403.9], [-4, 408.5], [4.5, 408.8], [6, 406.8], [16, 385.8], [22, 372], [26.5, 375.7], [38.5, 345.5], [40.5, 333.7], [45, 330]],
    tops: [[-45, 8], [45, 8]],
    backstop: 52, wallColor: 0x1c3560,
    marks: [[-42.5, '335'], [-30, '358'], [-12.5, '385'], [0, '408'], [10.5, '398'], [25, '375'], [42.5, '330']],
    look: {
      seats: [0x24483c], wall: 0xa9674c, facade: 'ROMAN', ground: 0x8b8a84, crowd: 0.56,
      plan: {
        stands: [
          ...deck([[50, 20], [76, 22], [94, 25], [110, 28], [180, 27], [250, 28], [276, 25], [292, 21], [342, 19]], { d0: 0, slope: 0.27, colors: [0x24483c] }),
          ...tier([[100, 27, 37], [180, 28, 38], [260, 27, 37], [284, 25, 36]], { y0: 10.8, slope: 0.42, colors: [0x24483c], fascia: 0x2f3437 }),
          ...tier([[92, 32, 51], [110, 37, 56], [180, 36, 55], [250, 37, 56], [276, 33, 53]], { y0: 19.2, slope: 0.62, colors: [0x24483c], fascia: 0x2f3437, open: true, skirt: 19 }),
          // 左翼の2階・3階
          ...tier([[284, 22, 40], [310, 22, 42], [340, 21, 39]], { y0: 12.4, slope: 0.56, colors: [0x24483c], fascia: 0x2f3437, open: true, skirt: 12 }),
          // 右翼の張り出した2階席
          { from: 52, to: 80, d0: [3, -1.6], d1: [22, 24], y0: 9.4, slope: 0.46, colors: [0x24483c], fascia: 0x2f3437, open: true, skirt: 9 },
          // 中堅の後ろの席
          { from: 13, to: 26, d0: [6, 12], d1: [27, 28], y0: 3.6, slope: 0.34, colors: [0x24483c] },
          { from: -18, to: -12, d0: 1, d1: 19, slope: 0.34, colors: [0x24483c] },
        ],
        roofs: [
          { from: 98, to: 272, d0: [45, 45], d1: [58, 58], y0: 35, y1: 33.6, color: 0x23303c, frame: 0x2b3a48, post: 31 },
          { from: -72, to: -22, d0: [34, 34], d1: [46, 45], y0: 27.4, y1: 26.4, color: 0x23303c, frame: 0x2b3a48, post: 22 },
        ],
        bands: [{ from: 96, to: 272, d: 35.4, y: 17.2, h: 1, colors: [0x15305c, 0xd8622a, 0x15305c], led: true }, { from: -70, to: -20, d: 20.6, y: 10.8, h: 1.1, colors: [0x15305c, 0xd8622a, 0x15305c], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1a2430, lineups: 0x1a3f78, width: 53, h: 26, deg: 5, back: 23.6, y: 26.5, truss: 0x1d2730 },
      scenery: [{ k: 'TOWN', r: 420, yaw: 30, tall: 0.3, near: 260, skip: [[-120, -20]] }],
    },
    ground: {
      dirt: 0xc0a07a, turf: 0x5a8c48, mow: mow('CHECKER', 6, 0.08), foul: { wide: 12, pole: 2, bend: 25 }, rail: 0x1c3560, dugout: 0x1c3560, pole: 0xe8661f,
      track: { out: 5, side: 3.8, back: 4.4, color: 0xa86a50 },
    },
    net: { reach: 58 },
    build(b) {
      b.avenue(2, 44, 222);
      // 塀の上端の橙の線（本塁打の線）
      b.line(-45, 45, 2.44, 0xe8661f, 0.16);
      // 中堅：黒い背景と、本塁打でせり上がる赤い大きなりんご
      b.box(-0.5, 129, 38, 7.4, 1.4, 0x151c1a); b.box(0, 138, 42, 6.4, 15, 0x1a2430);
      const [ax, , az] = b.at(3.5, 130.5); b.drum(ax, az, 3.6, 3.6, 6, 8.2, 0x151c1a, 18); b.ball(ax, 11, az, 2.9, 0xc4262c, 0.96); b.beam([ax, 13.4, az], [ax + 0.5, 15, az], 0.3, 0x5b4a3a); b.boxAt(ax + 1.1, az, 1.5, 0.35, 0.8, 0.3, 0x3f8f46, { y: 14.2 });
      // 両わきの画面と、昔の街並みの輪かく
      b.screen(-23, 143, 38, 24, 10.5, { colors: [0x1a3f78, 0xd8622a, 0x1a3f78] }); b.screen(27.5, 153, 36, 34, 12, { colors: [0x1a3f78, 0x2c5a9a, 0x1a3f78] });
      for (const [d, r, w] of [[-23, 143.6, 18], [27.5, 153.6, 24]] as const) for (const k of [-0.4, 0.4]) { const a = d + ((w * k) / r) * 57.3; b.beam(b.at(a, r), b.at(a, r, 38), 0.9, 0x2b3a48); }
      for (let i = 0; i < 11; i++) b.boxAt(ax + 16 + i * 2, az - 20, 2, [4, 6, 3.6, 8, 5, 9.4, 6, 4, 7, 5, 3.4][i], 1, 0, 0x2c4f86, { y: 9 });
      // 右中間：投球練習場と、鉄骨の橋
      b.prism([[44, 113], [73, 84], [84, 93], [54, 124]], 0, 0.05, 0x5b8a4a); b.prism([[54, 124], [84, 93], [92, 100], [62, 132]], 0, 1.8, 0x5b8a4a);
      const [s0, s1] = [b.at(19, 152, 8), b.at(36, 146, 8)];
      b.beam(s0, s1, 2.4, 0x3a4650);
      for (let i = 0; i <= 10; i++) { const t = i / 10; const p: P3 = [s0[0] + (s1[0] - s0[0]) * t, 8 + 6 * (1 - (2 * t - 1) ** 2), s0[2] + (s1[2] - s0[2]) * t]; b.beam([p[0], 8, p[2]], p, 0.4, 0x3a4650); if (i < 10) { const u = (i + 1) / 10; b.beam(p, [s0[0] + (s1[0] - s0[0]) * u, 8 + 6 * (1 - (2 * u - 1) ** 2), s0[2] + (s1[2] - s0[2]) * u], 0.7, 0x3a4650); } }
      // 右翼の席の奥のれんがの棟
      const q = b.ring(62, 38); b.boxAt(q[0], q[2], 62, 21, 22, -1, 0xa9674c, { skin: 'MASONRY' });
      // 照明塔：屋根から立つ、三角の骨組み
      b.banks([[-107, 76, 18, 50.6, 57], [-94, 80, 18, 50.6, 57], [96, 83, 18, 50.6, 57], [108, 79, 18, 50.6, 57]], { color: 0x2b3a48, foot: 38, posts: 5 });
      b.banks([[-23, 144, 26, 50.6, 56.6], [21, 154, 19, 50.6, 56.6], [35, 150, 19, 50.6, 56.6]], { color: 0x2b3a48, posts: 5 });
      // 正面のれんがの円形の入口（アーチの窓が2段）
      const g = b.against(180, 38); b.drum(g[0], g[2], 24, 24, 0, 29, 0x3a4249, 40, 'GLASS'); b.drum(g[0], g[2], 24.7, 24.7, 7.6, 9, 0xcdbda2, 40); b.drum(g[0], g[2], 24.6, 24.6, 24, 29.6, 0xa9674c, 40); b.drum(g[0], g[2], 25, 25, 29.6, 30.6, 0x7a4a38, 40);
      // 円い正面：れんがの細い柱のあいだに、上まで届く縦長のアーチ。足もとは小さなアーチ
      for (let i = 0; i < 28; i++) { const a = ((i - 13.5) / 28) * 4.6; const P0 = (t: number, y: number, r = 24.6): P3 => [g[0] + r * Math.sin(t), y, g[2] + r * Math.cos(t)]; const w = 4.6 / 28; b.beam(P0(a, 0), P0(a, 25), 1.25, 0xa9674c); b.beam(P0(a, 8, 25), P0(a, 9.4, 25), 1.6, 0xcdbda2); for (const [y, rise] of [[21.4, 2.6], [4.6, 1.8]] as const) for (let j = 0; j < 5; j++) { const f = (k: number) => P0(a + w * (0.5 - 0.44 * Math.cos((k / 5) * Math.PI)), y + rise * Math.sin((k / 5) * Math.PI)); b.beam(f(j), f(j + 1), 0.7, 0xc08a6a); } }
      // 周りの大きな駐車場、本塁の後ろの高架の地下鉄、左翼の奥の入り江
      for (const [f, t] of [[-108, -60], [128, 232], [-52, -12]] as const) b.ground([b.at(f, 150), b.at(f, 330), b.at((f + t) / 2, 350), b.at(t, 330), b.at(t, 150)].map((v) => [v[0], -v[2]] as [number, number]), 0x737577, 0.04);
      for (let i = 0; i < 160; i++) { const [f, t] = [[-106, -62], [130, 160], [200, 230], [-50, -14]][i % 4]; const [x, , z] = b.at(f + (t - f) * b.rnd(), 165 + 150 * b.rnd()); b.boxAt(x, z, 1.9, 1.4, 4.4, 0.23, [0xd9dbdc, 0x8d1f24, 0x2b4468, 0x33373a, 0xa8adb0][i % 5]); }
      const el = [[-330, -60], [330, -240]] as [number, number][]; b.path(el, 12, 0x5a6a60, 8.6);
      for (let t = 0.05; t < 1; t += 0.045) { const [x, n] = [-330 + 660 * t, -60 - 180 * t]; b.beam([x, 0, -n], [x, 8.6, -n], 1.4, 0x5a6a60); }
      for (let i = 0; i < 8; i++) { const t = 0.42 + i * 0.023; b.boxAt(-330 + 660 * t, 60 + 180 * t, 14.6, 3.4, 3, -0.266, 0xb9c0c4, { y: 9 }); }
      b.ground([[-360, 60], [-250, 170], [-120, 290], [-40, 420], [-200, 440], [-420, 300]], 0x55727c, 0.04);
      b.grove(150, 210, 118, 150, 30, [6, 9]); b.path([[-260, -60], [-170, 200], [60, 330]], 18, 0x8a8b8a, 0.06);
      b.downtown(20, 90, 230, 330, 36, [4, 9], [0x8c8f90, 0xa98f76, 0x6f7a80, 0xb0452f]);
      b.downtown(50, 80, 360, 430, 12, [20, 44], [0xb7aa94, 0x9a6a52, 0x9fb1ba]);
    },
  }),
  park({
    id: 'phi', apron: { lots: true }, league: 'NL', name: 'シチズンズバンク・パーク', capacity: 42901,
    note: 'Citizens Bank Park（フィラデルフィア・フィリーズ）。2004年開場。赤れんがの塔と、左右に揺れる自由の鐘。',
    fence: [[-45, 329], [-44, 332.7], [-14.5, 385.8], [-11, 381.6], [-5.5, 408.1], [11.5, 395.3], [45, 330]],
    tops: [[-45, 10.5], [-12, 10.5], [-11, 19], [-5, 12.7], [0, 6], [10, 6], [11, 13.3], [45, 13.3]],
    backstop: 50, wallColor: 0x1c4335,
    marks: [[-42.5, '329'], [-18.5, '374'], [-5.5, '409'], [0, '401'], [19, '369'], [42.5, '330']],
    look: {
      seats: [0x2b4f8e], wall: 0xa35a45, facade: 'BAYS', ground: 0x8c8b86, crowd: 0.62,
      plan: {
        stands: [
          ...deck([[80, 24], [100, 29], [135, 31], [180, 28], [225, 31], [262, 29], [280, 26]], { d0: 0, slope: 0.25, colors: [0x2b4f8e] }),
          ...tier([[94, 31, 40], [135, 33, 42], [180, 30, 39], [225, 33, 42], [262, 31, 40]], { y0: 11, slope: 0.4, colors: [0x2b4f8e], fascia: 0xa2323a }),
          ...tier([[88, 34, 54], [110, 38, 58], [180, 36, 56], [250, 38, 58], [268, 34, 52]], { y0: 19, slope: 0.62, colors: [0x2b4f8e], fascia: 0xc9d3cc, open: true, skirt: 19 }),
          // 左翼
          { from: -70, to: -24, d0: 0.4, d1: [21, 28], slope: 0.32, colors: [0x2b4f8e] },
          // 右翼の3段
          { from: 32, to: 78, d0: 0.4, d1: [17, 18], slope: 0.34, colors: [0x2b4f8e] },
          { from: 34, to: 78, d0: 16, d1: [31, 33], y0: 11.4, slope: 0.46, colors: [0x2b4f8e], fascia: 0xa2323a, open: true, skirt: 11 },
          { from: 36, to: 80, d0: [29, 31], d1: [46, 49], y0: 19.6, slope: 0.6, colors: [0x2b4f8e], fascia: 0xc9d3cc, open: true, skirt: 18 },
        ],
        roofs: [{ from: 92, to: 264, d0: [48, 48], d1: [62, 62], y0: 34.6, y1: 33, color: 0xb7cdc3, frame: 0x55756c, post: 30 }, { from: 38, to: 78, d0: [41, 43], d1: [52, 55], y0: 33, y1: 32, color: 0xb7cdc3, frame: 0x55756c, post: 28 }],
        bands: [{ from: 90, to: 266, d: 36.4, y: 17, h: 1, colors: [0x9c2532, 0x1f3f7a, 0x9c2532], led: true }, { from: 34, to: 78, d: 15.6, y: 9.8, h: 1, colors: [0x9c2532, 0x1f3f7a], led: true }],
      },
      board: { shape: 'WIDE', color: 0x20272d, lineups: 0x9c2532, width: 46.3, h: 26.2, deg: -33.5, back: 30.4, y: 29.5, truss: 0x2a2f33 },
      scenery: [{ k: 'TOWN', r: 420, yaw: 8, tall: 0.3, near: 330 }],
    },
    ground: {
      dirt: 0xb98c68, turf: 0x4a7a3c, mow: mow('CHECKER', 6, 0.08), foul: { wide: 12.4, pole: 1.7, bend: 25 }, rail: 0x1c4335, dugout: 0x9c2532,
      track: { out: 5, side: 3.8, back: 4.4, color: 0x9c4a3c },
    },
    net: { reach: 58 },
    build(b) {
      // 中堅：れんがの壁とつた。左中間の折れ（アングル）の上の花壇
      b.box(1, 128, 46, 6.6, 3, 0xa35a45, { skin: 'BRICK' }); b.box(1, 126.2, 45, 5.8, 0.5, 0x4f8040, { skin: 'IVY' });
      b.box(-3, 151, 80, 7, 8, 0xa35a45, { skin: 'MASONRY' });
      // 右中間：上下2段のれんがの投球練習場
      b.prism([[24, 125], [50, 113], [55, 122], [29, 134]], 0, 0.05, 0x5b8a4a); b.prism([[29, 134], [55, 122], [60, 131], [34, 143]], 0, 3.6, 0x5b8a4a, { skin: 'PLAIN' });
      b.wall([28, -133], [54, -121.6], 0, 4.4, 0xa35a45, 'BRICK', 0); b.wall([54, -121.6], [28, -133], 0, 4.4, 0xa35a45, 'BRICK', 0);
      // 大きな鐘：右中間の塔の上。本塁打で左右に揺れる（ひびの線だけ描く）
      const [lx, , lz] = b.at(15, 160);
      for (const s of [-1, 1]) b.beam([lx + s * 7.4, 0, lz], [lx + s * 7.4, 34, lz], 1.4, 0x8f3a34);
      b.beam([lx - 8, 34, lz], [lx + 8, 34, lz], 1.8, 0x8f3a34); b.beam([lx - 8, 17.4, lz], [lx + 8, 17.4, lz], 1, 0x8f3a34);
      b.drum(lx, lz, 5.4, 4.2, 19, 21, 0x6b5a48, 22); b.drum(lx, lz, 4.2, 3.2, 21, 27, 0x7a6852, 22); b.drum(lx, lz, 3.2, 1.6, 27, 30, 0x7a6852, 22); b.boxAt(lx, lz, 9, 2, 1.6, 0, 0x5b4632, { y: 30.4 });
      b.beam([lx + 0.8, 19.4, lz + 4.9], [lx + 0.3, 25, lz + 3.7], 0.3, 0x1d1a18);
      // 得点板の上の弓形の飾り枠（文字はなし）と、板の右どなりの門形の照明塔
      { const { at } = b.onBoard(); for (let i = 0; i < 12; i++) { const e = (k: number, g: number) => { const x = (k / 12 - 0.5) * 38 - 3; return at(x, 57.4 + g + 4.2 * (1 - ((x + 3) / 19) ** 2), 0); }; b.beam(e(i, 0), e(i + 1, 0), 0.7, 0xa62b30); b.beam(e(i, 3), e(i + 1, 3), 0.7, 0xa62b30); b.beam(e(i, 0), e(i + 1, 3), 0.35, 0xa62b30); } }
      b.banks([[-21.6, 141, 13, 62, 71]], { color: 0x2a2f33, posts: 2, thick: 1.3 });
      // 照明塔：れんがの足と鉄骨
      b.banks([[-120, 68, 19, 47, 56.7], [-95, 85, 21, 47, 56.7], [96, 87, 18, 47, 56.7], [121, 69, 19, 47, 56.7], [33, 135, 15, 47, 56.7]], { color: 0x2f2a2a, posts: 2, thick: 1.3 });
      // 四隅のれんがの塔（青緑の灯）
      for (const d of [118, 152, 208, 242]) { const p = b.against(d, 11); const y = Math.atan2(-p[0], -45 - p[2]); b.boxAt(p[0], p[2], 15, 26, 11, y, 0xa35a45, { skin: 'MASONRY' }); b.boxAt(p[0], p[2], 11, 5, 8, y, 0x9fc3bd, { y: 26, skin: 'GLASS' }); }
      const g = b.against(180, 10); b.boxAt(g[0], g[2], 44, 17, 10, 0, 0xa35a45, { skin: 'MASONRY' });
      // 外を囲む大通りと駐車場、隣の体育館とフットボール場
      b.path([[-330, 196], [330, 190]], 26, 0x797b7d); b.path([[-330, -122], [330, -128]], 26, 0x797b7d); b.path([[150, -330], [168, 330]], 20, 0x797b7d); b.path([[-170, -330], [-160, 330]], 18, 0x797b7d);
      b.ground([[-150, 210], [-150, 330], [150, 330], [150, 210]], 0x737577, 0.04); b.ground([[186, -110], [186, 180], [340, 180], [340, -110]], 0x737577, 0.04);
      for (let i = 0; i < 150; i++) i % 2 ? b.boxAt(-145 + 290 * b.rnd(), -(216 + 108 * b.rnd()), 1.9, 1.4, 4.4, 0, [0xd9dbdc, 0x8d1f24, 0x2b4468, 0x33373a, 0xa8adb0][i % 5]) : b.boxAt(190 + 140 * b.rnd(), 100 - 270 * b.rnd(), 1.9, 1.4, 4.4, 0, [0xd9dbdc, 0x8d1f24, 0x2b4468, 0x33373a, 0xa8adb0][i % 5]);
      b.drum(-250, 90, 62, 66, 0, 26, 0xb7b9b6, 30, 'GRID'); b.drum(-250, 90, 66, 40, 26, 32, 0xd9dcdc, 30);
      b.boxAt(20, 310, 170, 44, 130, 0.1, 0xb0b8ba, { skin: 'GRID' });
      b.grove(150, 212, 108, 122, 40, [6, 9]); b.grove(-60, 60, 178, 186, 30, [6, 9]);
      // 北の遠くに都心の高層ビル
      b.far(-8, 5300, 45, 342, 45, 0x8fa9b8, { skin: 'GLASS', top: 'STEP' }); b.far(-9.4, 5300, 45, 297, 45, 0x9fb4c0, { skin: 'GLASS' }); b.far(-6.2, 5100, 48, 288, 48, 0x4f6f88, { skin: 'GLASS', top: 'SPIRE' }); b.far(-4.8, 5100, 45, 258, 45, 0x5b7a90, { skin: 'GLASS', top: 'STEP' });
      b.far(-3, 5000, 48, 241, 48, 0x6d8494, { skin: 'GLASS' }); b.far(-11, 5200, 45, 220, 45, 0xc9b59a, { top: 'STEP' }); b.far(-1.4, 4900, 50, 167, 40, 0xd3cbb8, { top: 'SPIRE' }); b.far(-13, 5200, 45, 180, 45, 0x9aa4aa); b.far(1, 4900, 45, 150, 45, 0xb7a58c);
    },
  }),
  park({
    id: 'was', wallUp: 0.95, league: 'NL', name: 'ナショナルズ・パーク', capacity: 41373,
    note: 'Nationals Park（ワシントン・ナショナルズ）。2008年開場。左翼の外の桜と、上段から見える国会議事堂。',
    fence: [[-45, 337], [-32, 366.8], [-29.5, 368.4], [-14.5, 379.9], [-13, 375.3], [-1.5, 406.5], [31.5, 367.1], [45, 335]],
    tops: [[-45, 8], [-22, 8], [12, 8], [13, 14], [45, 14]],
    backstop: 55, wallColor: 0x1d3d34,
    marks: [[-42.5, '337'], [-18, '377'], [0.5, '402'], [17.5, '370'], [42.5, '335']],
    look: {
      seats: [0x26375c], wall: 0xd9d6cc, facade: 'PANEL', ground: 0x8f8d87, crowd: 0.55,
      plan: {
        stands: [
          ...deck([[78, 13], [94, 24], [112, 29], [135, 31], [180, 28], [225, 32], [262, 30], [280, 28]], { d0: 0, slope: 0.25, colors: [0x26375c] }),
          ...tier([[90, 22, 33], [135, 33, 43], [180, 30, 40], [225, 34, 44], [270, 30, 40]], { y0: 10.6, slope: 0.4, colors: [0x26375c], fascia: 0xd9d6cc }),
          ...tier([[84, 26, 44], [112, 35, 54], [140, 40, 60], [180, 38, 59], [225, 41, 63], [266, 38, 60], [276, 36, 56]], { y0: 18.8, slope: 0.54, colors: [0x26375c, 0x26375c, 0x26375c], fascia: 0xd9d6cc, open: true, skirt: 18 }),
          // 左翼
          { from: -76, to: -46, d0: [0.4, 6], d1: [30, 32], slope: 0.3, colors: [0x26375c] },
          // 右翼の3段
          { from: 40, to: 80, d0: 0.4, d1: [14, 15], slope: 0.36, colors: [0x26375c] },
          { from: 40, to: 82, d0: 12, d1: [25, 26], y0: 11.6, slope: 0.46, colors: [0x26375c], fascia: 0xd9d6cc, open: true, skirt: 11 },
          { from: 42, to: 84, d0: 23, d1: [38, 42], y0: 19.4, slope: 0.58, colors: [0x26375c], fascia: 0xd9d6cc, open: true, skirt: 18 },
          // 中堅やや左の赤い張り出し席
          { from: -26, to: -10, d0: 12, d1: 24, y0: 4.6, slope: 0.4, colors: [0xa62b30] },
        ],
        roofs: [
          { from: 96, to: 266, d0: [48, 50], d1: [66, 72], y0: 35.6, y1: 35, color: 0xe6e6e2, frame: 0xcfd3d4, post: 31 },
          { from: 44, to: 84, d0: [33, 35], d1: [46, 49], y0: 32.6, y1: 32, color: 0xe6e6e2, frame: 0xcfd3d4, post: 28 },
        ],
        bands: [{ from: 86, to: 272, d: 36.8, y: 16.8, h: 1, colors: [0x9c2532, 0x16264a, 0x9c2532], led: true }, { from: 40, to: 82, d: 11.6, y: 10, h: 1, colors: [0x16264a, 0x9c2532], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1f252b, lineups: 0x9c2532, width: 31, h: 14.4, deg: 14, back: 12.4, y: 22.5, truss: 0xaab0b4 },
      scenery: [{ k: 'TOWN', r: 420, yaw: 28, tall: 0.6, near: 230, skip: [[95, 200]] }],
    },
    ground: {
      dirt: 0xb98a5c, turf: 0x4a7c40, mow: mow('CHECKER', 6, 0.09), foul: { wide: 12.4, pole: 1.9, bend: 25 }, rail: 0x1d3d34, dugout: 0x9c2532,
      track: { out: 5, side: 3.8, back: 4.4, color: 0x9c5a4c },
    },
    build(b) {
      // 右翼の塀の横長の経過の画面
      b.face(24, 42, 1.4, 4, 0x14181c, 'PLAIN', -0.1); for (let i = 0; i < 9; i++) b.face(24.4 + i * 1.95, 26 + i * 1.95, 1.7, 3.7, [0x16264a, 0x26364f, 0x7a2028][i % 3], 'PLAIN', -0.13);
      // 投球練習場（左翼と右中間）、打者の背景の緑
      b.prism([[-68, 97], [-46, 111], [-51, 120], [-75, 105]], 0, 0.05, 0x5b8a4a);
      b.box(-1, 127, 40, 5.4, 4, 0x2a5a3c, { skin: 'IVY' }); b.box(-3, 133, 44, 9, 2, 0x1c3a30);
      // 円い赤い店の塔と、その横の広場。左翼の外の桜並木
      const [rx, , rz] = b.at(-17.5, 144); b.drum(rx, rz, 11, 11, 0, 9.4, 0xb9bcbc, 26, 'GLASS'); b.drum(rx, rz, 12, 12, 9.4, 10.6, 0xa62b30, 26); b.drum(rx, rz, 8, 8, 10.6, 14.4, 0xd9dcdc, 26, 'GLASS');
      for (let i = 0; i < 13; i++) { const [x, , z] = b.at(-33 + i * 1.5, 146 + (i % 3) * 5); b.tree(x, z, 7.5, 3.4, { hue: 0.95, light: 0.78 }); }
      // 得点板の左右の面（文字はなし）と、上の横長の灯
      { const { at, yaw } = b.onBoard(); for (const [x, y, w, h, c] of [[-22, 22, 11.6, 7, 0x1c3055], [-22, 29.6, 11.6, 7.6, 0x7a2028], [22, 22, 11.6, 9, 0x26364f], [22, 31.6, 11.6, 9.4, 0xa62b30], [0, 38.2, 31, 4, 0x20272d]] as const) { const p = at(x, 0, 0); b.boxAt(p[0], p[2], w, h, 1.4, yaw, c, { y }); } for (const x of [-26, -14, 0, 14, 26]) b.beam(at(x, 22, -1.4), at(x, 46, -1.4), 0.6, 0xaab0b4); }
      b.banks([[14, 130, 44, 43.8, 47.3]], { color: 0xaab0b4, foot: 40, posts: 6 });
      // 照明：屋根の先に並ぶ灯と、外野の塔
      b.eaves(0.9, 1.6, 0xcfd3d4, 0.6); b.banks([[-55, 128, 15, 42.6, 47.6], [32, 131, 15, 42.6, 47.6]], { color: 0xcfd3d4, posts: 2, thick: 0.8 });
      // 左翼の外の2棟の駐車場ビル、右翼のガラスの建物
      b.box(-34, 200, 62, 22, 44, 0xc9c5b8, { skin: 'GRID', turn: 8 }); b.box(-2, 214, 60, 26, 40, 0x9fb1ba, { skin: 'GLASS' });
      b.box(31, 196, 60, 44, 28, 0x9fb1ba, { skin: 'GLASS', turn: 58 }); b.box(-58, 188, 60, 40, 34, 0xb7aa94, { skin: 'GRID', turn: 12 }); b.box(16, 240, 50, 40, 34, 0xc9b592, { skin: 'GRID' });
      b.downtown(-86, 60, 240, 390, 40, [28, 42], [0xb7aa94, 0x9fb1ba, 0xc9c1ae, 0xa98f76]);
      // 左翼の遠くに見える白い議事堂
      const [cx, , cz] = b.at(-31, 420); const C = 0xf0efe9;
      b.boxAt(cx, cz, 60, 40, 14, 0.54, C, { skin: 'GRID' }); b.drum(cx, cz, 8, 8, 40, 48, C, 20, 'GRID'); b.drum(cx, cz, 9, 9, 48, 49, C, 20); b.drum(cx, cz, 7, 6, 49, 54, C, 20); b.drum(cx, cz, 6, 2, 54, 59, C, 20); b.drum(cx, cz, 1.6, 1.2, 59, 63, C, 10);
      // 一塁側の後ろを流れる川
      b.ground([[150, 60], [130, -60], [60, -170], [-60, -240], [-60, -420], [200, -420], [400, -200], [400, 60]], 0x5f7a78, 0.04);
      b.path([[-330, 60], [-120, -60], [-60, -330]], 26, 0x797b7d);
      b.grove(110, 150, 130, 150, 24, [6, 9]);
    },
  }),
];
