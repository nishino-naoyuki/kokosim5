import type { P3 } from '../meshKit';
import { deck, K, mow, park, tier, type MlbPark } from './kit';

export const AL_CENTRAL: MlbPark[] = [
  park({
    id: 'cws', apron: { lots: true }, wallUp: 0.8, league: 'AL', name: 'レート・フィールド', capacity: 40615,
    note: 'Rate Field（シカゴ・ホワイトソックス）。1991年開場、旧コミスキー・パーク（2代目）。花火の上がる得点板の風車。',
    fence: [[-45, 330], [-33.5, 348.1], [-19.5, 376.3], [-13.5, 387.5], [-6, 401.2], [-4.5, 400.9], [6, 401.2], [17, 384.2], [24, 368.8], [45, 335]],
    tops: [[-45, 8], [45, 8]],
    backstop: 60, wallColor: 0x1b2a24,
    marks: [[-42.5, '330'], [-20.5, '375'], [0, '400'], [22, '375'], [42.5, '335']],
    look: {
      seats: [0x24483c], wall: 0xc0a58c, facade: 'ROMAN', ground: 0x87888a, crowd: 0.5,
      plan: {
        stands: [
          ...deck([[62, 26], [80, 27], [100, 28], [180, 29], [260, 28], [280, 27], [298, 24]], { d0: 0, slope: 0.27, colors: [0x24483c] }),
          ...tier([[88, 29, 35], [180, 30, 36], [272, 29, 35]], { y0: 11.4, slope: 0.4, colors: [0x24483c], fascia: 0x2b2f33 }),
          ...tier([[82, 31, 52], [100, 34, 57], [180, 36, 58], [260, 34, 57], [278, 31, 52]], { y0: 19, slope: 0.64, colors: [0x24483c], fascia: 0xc9c9c4, open: true, skirt: 19 }),
          { from: -60, to: -13, d0: [4, 0], d1: [26, 27], slope: 0.33, colors: [0x24483c] },
          { from: 13, to: 40, d0: 0, d1: 27, slope: 0.33, colors: [0x24483c] },
          { from: 40, to: 60, d0: [7, 7], d1: 27, y0: 4.4, slope: 0.33, colors: [0x24483c] },
        ],
        roofs: [
          { from: 82, to: 278, d0: [42, 43], d1: [58, 60], y0: 35.6, y1: 34.6, color: 0x24282c, frame: 0x24282c, post: 31 },
          { from: -56, to: -14, d0: 31, d1: 40, y0: 15, y1: 14.6, color: 0x2f3438, frame: 0x24282c },
          { from: 14, to: 56, d0: 31, d1: 40, y0: 15, y1: 14.6, color: 0x2f3438, frame: 0x24282c },
        ],
        walls: [{ from: -60, to: 60, d: 42, y1: 13, color: 0x6d6a66, facade: 'ARCADE' }],
        bands: [{ from: 82, to: 278, d: 33.6, y: 17.2, h: 1, colors: [0x1c1f22, 0x4a4f54, 0x1c1f22], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1b1e21, lineups: 0x3a3f45, width: 40.8, h: 18.3, deg: 0, back: 33, y: 17, foot: { w: 43, color: 0x202427 } },
      scenery: [{ k: 'TOWN', r: 420, yaw: 37, tall: 0.35, near: 240 }],
    },
    ground: {
      dirt: 0xb58e70, turf: 0x4f8a3e, mow: mow('CHECKER', 6, 0.07), foul: { wide: 13.4, pole: 2, bend: 27 }, rail: 0x1b2a24, dugout: 0x1b1e21,
      track: { out: 4.8, side: 3.8, back: 4.2, color: 0xb0866e },
    },
    build(b) {
      b.avenue(-44, 44, 226);
      // 打者の背景：つたのからむ暗い壁と、その上の段々の店
      b.box(0, 127, 27, 7.5, 4, 0x20382c, { skin: 'IVY' });
      b.box(0, 136, 31, 9.8, 12, 0x3b4045, { skin: 'GLASS' });
      b.box(0, 146, 34, 13, 8, 0x26292d);
      // 得点板の上の、ぐるぐる回る色とりどりの風車と花火の筒
      const [, , cz] = b.at(0, 155);
      for (let i = 0; i < 7; i++) {
        const x = (i - 3) * 6.6;
        const y = 40 + (i % 2 ? 0 : 1.6);
        b.beam([x, 35.5, cz], [x, y, cz], 0.4, 0xd7dadb);
        for (let j = 0; j < 8; j++) { const a = (j / 8) * Math.PI * 2; b.beam([x, y, cz + 0.4], [x + Math.cos(a) * 2.5, y + Math.sin(a) * 2.5, cz + 0.4], 1.1, [0xd43a34, 0xf1c232, 0x3a6fb8, 0x4a9a54][(i + j) % 4]); b.ball(x + Math.cos(a) * 2.5, y + Math.sin(a) * 2.5, cz + 0.4, 0.42, 0xf4f1e4); }
        b.ball(x, y, cz + 0.6, 0.7, 0xf4f1e4);
      }
      for (const s of [-1, 1]) { b.screen(s * 26, 158, 22, 23, 10.5, { colors: [0x1c1f22, 0x5b6167, 0x1c1f22] }); for (const k of [-7, 7]) { const [x, , z] = b.at(s * 26, 161); b.beam([x + k, 0, z], [x + k, 22, z], 0.9, 0x2b2f33); } }
      // 照明：屋根の上の横長の灯と、外野の2本
      b.banks([[-116, 58, 17, 44.5, 51.8], [-75, 92, 18, 44.5, 51.8], [75, 92, 18, 44.5, 51.8], [115, 58, 17, 44.5, 51.8]], { color: 0x2b2f33, foot: 39, posts: 4 });
      b.banks([[-31, 150, 7, 44, 51], [-20, 157, 7, 44, 51], [20, 157, 7, 44, 51], [30, 150, 7, 44, 51]], { color: 0x2b2f33, style: 'LATTICE' });
      // 左翼の円い広場
      const [px, , pz] = b.at(-41.5, 143); b.drum(px, pz, 10, 10, 0, 7, 0x5d7f86, 20, 'GLASS'); b.drum(px, pz, 11, 11, 7, 7.7, 0x2b2f33, 20);
      // 斜路の棟と、本塁の後ろの入口の橋
      for (const s of [-1, 1]) { const p = b.against(180 + s * 40, 13); b.boxAt(p[0], p[2], 30, 25, 13, b.yawOf(p), 0xc9b49c, { skin: 'GRID' }); }
      const [gx, , gz] = b.against(180, 12); b.boxAt(gx, gz, 26, 25, 12, 0, 0xc0a58c, { skin: 'MASONRY' });
      // 駐車場、線路と高速道路（三塁側の外）、北の都心
      for (const [f, t] of [[130, 230], [-120, -70]] as const) { const p = [b.at(f, 150), b.at(f, 330), b.at((f + t) / 2, 350), b.at(t, 330), b.at(t, 150)]; b.ground(p.map((v) => [v[0], -v[2]] as [number, number]), 0x6f7173, 0.04); }
      for (let i = 0; i < 90; i++) { const [x, , z] = b.at(i % 3 ? 132 + 96 * b.rnd() : -118 + 46 * b.rnd(), 165 + 150 * b.rnd()); b.boxAt(x, z, 1.9, 1.4, 4.4, 0.6, [0xd9dbdc, 0x8d1f24, 0x2b4468, 0x33373a, 0xa8adb0][i % 5]); }
      b.path([[340, 190], [150, 20], [40, -150], [-10, -330]], 44, 0x8b8d8c);
      b.far(-130, 5800, 70, 442, 70, 0x2b3034, { top: 'STEP' });
      b.far(-119, 6200, 60, 346, 60, 0xd9d9d3);
      b.far(-124, 6400, 60, 423, 50, 0x8fa9b8, { skin: 'GLASS', top: 'STEP' });
      b.far(-137, 5500, 60, 290, 50, 0x6d7b85, { skin: 'GLASS' });
      b.downtown(-150, -112, 350, 420, 18, [18, 40], [0x9aa4aa, 0xb7a994, 0x7b868d]);
      b.grove(-60, 70, 200, 330, 90, [7, 12]);
    },
  }),
  park({
    id: 'cle', league: 'AL', name: 'プログレッシブ・フィールド', capacity: 33530,
    note: 'Progressive Field（クリーブランド・ガーディアンズ）。1994年開場、旧ジェイコブス・フィールド。歯ブラシ形の白い照明塔。',
    fence: [[-45, 325], [-33.5, 353.7], [-3.5, 410.1], [24, 378], [45, 325]],
    tops: [[-45, 19], [-20, 19], [-19.6, 9], [45, 9]],
    backstop: 60, wallColor: 0x1f4a38,
    marks: [[-42.5, '325'], [-18, '370'], [-4, '410'], [0, '400'], [22, '375'], [42.5, '325']],
    look: {
      seats: [0x24523f], wall: 0xcfc7b2, facade: 'RIBS', ground: 0x8b8a86, crowd: 0.5,
      plan: {
        stands: [
          ...deck([[40, 26], [56, 26], [78, 26], [100, 28], [135, 29], [180, 26], [225, 29], [262, 28], [276, 24]], { d0: 0, slope: 0.27, colors: [0x24523f] }),
          ...tier([[92, 29, 34], [135, 31, 36], [180, 28, 33], [225, 31, 36], [262, 29, 34]], { y0: 11.6, slope: 0.4, colors: [0x24523f], fascia: 0xd9dad6 }),
          ...tier([[82, 33, 55], [110, 36, 60], [180, 34, 56], [250, 36, 60], [270, 33, 54]], { y0: 20.4, slope: 0.6, colors: [0x24523f], fascia: 0xe2e3e0, open: true, skirt: 16 }),
          // 右翼の2階席
          ...tier([[42, 29, 50], [60, 30, 54], [80, 32, 55]], { y0: 13.6, slope: 0.55, colors: [0x24523f], fascia: 0xe2e3e0, open: true, skirt: 12 }),
          // 左翼の塀の上の長いす席
          { from: -66, to: -18, d0: 0.4, d1: [16, 18], slope: 0.46, colors: [0x24523f], bench: true },
          // 右中間：段違いの投球練習場の奥の席
          { from: 24, to: 39, d0: [16, 10], d1: 34, y0: 4.4, slope: 0.34, colors: [0x24523f] },
        ],
        roofs: [
          { from: 100, to: 262, d0: [50, 50], d1: [66, 66], y0: 38, y1: 36.6, color: 0xb9c2c0, frame: 0xeceeed, post: 34 },
          { from: 44, to: 78, d0: [44, 47], d1: [57, 60], y0: 28.6, y1: 27.6, color: 0xb9c2c0, frame: 0xeceeed, post: 24 },
        ],
        bands: [{ from: 84, to: 268, d: 33, y: 18.8, h: 1, colors: [0x15284a, 0x8d1f2b, 0x15284a], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1b2430, lineups: 0x8d1f2b, width: 67, h: 18, deg: -25, back: 20, y: 21.5, truss: 0xeceeed },
      scenery: [{ k: 'TOWN', r: 420, yaw: 25, tall: 0.6, near: 240 }],
    },
    ground: {
      dirt: 0xa2674c, turf: 0x4f8142, mow: mow('COLUMNS', 7, 0.08), foul: { wide: 12.6, pole: 1.6, bend: 26 }, rail: 0x1f4a38, dugout: 0x1b2430,
      track: { out: 5, side: 3.8, back: 4.4, color: 0x9a5742 },
    },
    build(b) {
      const W = 0xf0f1ef;
      // 歯ブラシ形の白い照明塔：1本の柱と、縦長の灯
      const brush = (x: number, z: number, h: number) => {
        const yaw = Math.atan2(-x, -40 - z);
        b.beam([x, 0, z], [x, h - 15, z], 1.5, W);
        b.lampAt([x, h - 15, z], 5.2, 15, yaw, W);
        const [bx, bz] = [x - Math.sin(yaw) * 3.4, z - Math.cos(yaw) * 3.4];
        b.beam([bx, h * 0.45, bz], [bx, h - 2, bz], 0.6, W);
        for (let y = h * 0.45; y < h; y += 5) b.beam([x, y, z], [bx, Math.min(h - 2, y + 2.5), bz], 0.35, W);
      };
      for (const d of [100, 113, 126, 139, 152, 164, 196, 208, 221, 234, 247, 260]) { const p = b.ring(d, 66); brush(p[0], p[2], 60); }
      for (const d of [46, 56, 66, 76]) { const p = b.ring(d, 58); brush(p[0], p[2], 58); }
      for (const [d, r] of [[-41, 145], [-27, 152], [-14, 158]] as const) { const [x, , z] = b.at(d, r); brush(x, z, 62); }
      // 左翼の19フィートの塀に入った、横長の経過の画面
      b.face(-43, -22, 0.4, 4.9, 0x14181c, 'PLAIN', -0.1);
      for (let i = 0; i < 12; i++) b.face(-42.5 + i * 1.7, -41.1 + i * 1.7, 1, 4.3, [0x1d2c46, 0x26364f, 0x1d2c46, 0x5c1a24][i % 4], 'PLAIN', -0.14);
      // 得点板を支える白い骨組み
      for (let i = 0; i < 9; i++) { const [x, , z] = b.at(-38 + i * 3.3, 131 + i * 0.4); b.beam([x, 0, z], [x, 22, z], 0.8, W); b.beam([x, 21, z], [x + 4, 6, z - 3], 0.4, W); }
      // 中堅の後ろの木々、記念公園と、段違いの投球練習場
      b.prism([[3, 127], [30, 123], [36, 134], [4, 139]], 0, 1.2, 0x5b8a4a); b.prism([[4, 139], [38, 134], [42, 143], [6, 149]], 0, 3.4, 0x5b8a4a);
      b.grove(-9, 3, 132, 150, 20, [8, 13]); b.box(-4, 134, 24, 6.5, 2, 0x1f4a38); b.box(12, 155, 34, 7, 10, 0x9a7d62, { skin: 'BRICK' });
      // 左中間の外：広場と、低い体育館、中心街の高層ビル
      b.box(-30, 215, 70, 34, 90, 0xb9ad98, { skin: 'GRID', turn: -10 });
      b.box(-57, 190, 90, 26, 80, 0xd6d5cf, { skin: 'GRID', turn: -30 });
      b.far(-14, 900, 48, 289, 48, 0xc4b49c, { top: 'SPIRE' });
      b.far(-20, 760, 36, 216, 36, 0xcfc3aa, { top: 'STEP' });
      b.far(-9, 850, 50, 200, 45, 0xa9907c, { skin: 'GRID' });
      b.far(2, 700, 45, 138, 40, 0x8f9ba3, { skin: 'GLASS' });
      b.far(8, 620, 50, 110, 40, 0xb7a994); b.far(-27, 700, 40, 120, 40, 0x9ea6a8, { skin: 'GLASS' });
      b.downtown(-42, 36, 250, 390, 26, [22, 56], [0xb9ad98, 0x9a7d6a, 0xa9b0b2, 0xc9c1ae]);
      b.downtown(36, 90, 230, 390, 14, [10, 24], [0xb9ad98, 0x9a7d6a]);
      b.path([[-300, -40], [-60, -130], [120, -110], [320, 60]], 30, 0x797b7d);
      b.grove(95, 175, 118, 160, 40, [7, 10]);
    },
  }),
  park({
    id: 'det', wallUp: 0.35, league: 'AL', name: 'コメリカ・パーク', capacity: 41083,
    note: 'Comerica Park（デトロイト・タイガース）。2000年開場。得点板の上の2頭の虎と、本塁の形をした土。',
    fence: [[-45, 342], [-9, 417.2], [10.5, 419.1], [11, 419.8], [20, 391.1], [22.5, 365.5], [43.5, 337.3], [45, 330]],
    tops: [[-45, 7], [-20, 7], [45, 7]],
    backstop: 55, wallColor: 0x1d4436,
    marks: [[-42.5, '342'], [-22, '370'], [0, '412'], [22.5, '365'], [42.5, '330']],
    look: {
      seats: [0x24483c], wall: K.brick, facade: 'ROMAN', ground: 0x8a8883, crowd: 0.52,
      plan: {
        stands: [
          ...deck([[82, 28], [100, 31], [135, 33], [180, 30], [225, 33], [262, 32], [280, 25]], { d0: 0, slope: 0.24, colors: [0x24483c] }),
          ...tier([[94, 33, 40], [135, 35, 42], [180, 32, 39], [225, 35, 42], [264, 33, 40]], { y0: 12, slope: 0.36, colors: [0x24483c], fascia: 0x2f3f39 }),
          ...tier([[84, 32, 54], [105, 39, 60], [180, 38, 58], [225, 39, 61], [268, 34, 52]], { y0: 18, slope: 0.52, colors: [0x24483c], fascia: 0xd6d6cf, open: true, skirt: 16 }),
          { from: 24, to: 72, d0: [2, 0], d1: [30, 30], slope: 0.28, colors: [0x24483c] },
          { from: -72, to: -52, d0: 0.4, d1: [16, 14], slope: 0.36, colors: [0x24483c], bench: true },
        ],
        roofs: [{ from: 96, to: 264, d0: [49, 50], d1: [62, 63], y0: 32.6, y1: 31.4, color: 0x5d8078, frame: 0x55756c, post: 28 }],
        bands: [{ from: 92, to: 264, d: 38, y: 16.6, h: 0.9, colors: [0x14284c, 0xc25a22, 0x14284c], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1c2f2b, lineups: 0x14284c, width: 62, h: 23.4, deg: -37, back: 36.9, y: 24, truss: 0x2f5a4c },
      scenery: [{ k: 'TOWN', r: 420, yaw: 9, tall: 0.6, near: 240 }],
    },
    ground: {
      dirt: 0xc79a78, turf: 0x568c44, mow: mow('CHECKER', 6, 0.08), foul: { wide: 12.4, pole: 1.6, bend: 25 }, rail: 0x1d4436, dugout: 0x1c2f2b,
      track: { out: 4.8, side: 3.8, back: 4.2, color: 0xc08c70 },
    },
    build(b) {
      // 得点板の上：2頭の虎（中に向かって吠える）と時計
      const [cx, , cz] = b.at(-37, 141);
      const U = 14.3;
      const yaw = 0.646;
      const L = (x: number, y: number, z = 0): P3 => [cx + x * Math.cos(yaw) + z * Math.sin(yaw), y + U, cz - x * Math.sin(yaw) + z * Math.cos(yaw)];
      for (const s of [-1, 1]) {
        const c = 0xd98a3c;
        b.beam(L(s * 22.6, 37.4), L(s * 14, 38.6), 3, c); b.beam(L(s * 14.4, 38.6), L(s * 12, 40.4), 2.6, c);
        for (let i = 0; i < 5; i++) b.beam(L(s * (21.4 - i * 1.7), 38.6 + i * 0.24, 0.2), L(s * (21.7 - i * 1.7), 36.4 + i * 0.24, 1.6), 0.45, 0x2c2018);
        const h = L(s * 11, 41, 0.4); b.ball(h[0], h[1], h[2], 1.8, c); const j = L(s * 9.4, 40.4, 0.7); b.ball(j[0], j[1], j[2], 1.05, 0xf0e2cc); const o = L(s * 8.7, 40, 0.9); b.ball(o[0], o[1], o[2], 0.55, 0x7a2018);
        for (const e of [-0.9, 0.9]) { const q = L(s * 11.4, 42.6, 0.4 + e); b.ball(q[0], q[1], q[2], 0.5, c); }
        b.beam(L(s * 14.4, 38), L(s * 11.4, 34.4), 1.2, c); b.beam(L(s * 14.8, 38), L(s * 14, 34), 1.2, c); b.beam(L(s * 21.6, 37), L(s * 20, 34), 1.4, c); b.beam(L(s * 22.4, 37), L(s * 23.4, 34), 1.4, c);
        b.beam(L(s * 23.6, 38), L(s * 26.4, 41), 0.7, c); b.beam(L(s * 26.4, 41), L(s * 26, 43), 0.7, 0x2c2018);
      }
      const k = L(0, 34); b.boxAt(k[0], k[2], 9, 6.4, 1.6, yaw, 0x1c2f2b, { y: 33.6 + U, skin: 'PLAIN' });
      b.boxAt(...([L(0, 0, 0.9)[0], L(0, 0, 0.9)[2]] as [number, number]), 6.4, 4.4, 0.2, yaw, 0xe9e4d2, { y: 34.6 + U });
      // 得点板の上の、弓なりの骨組み（文字はなし）
      for (let i = 0; i < 12; i++) { const [t, u] = [Math.PI * (1 - i / 12), Math.PI * (1 - (i + 1) / 12)]; const e = (a: number, r: number): P3 => L(Math.cos(a) * r, 35 + Math.sin(a) * r * 0.95, -0.6); for (const r of [8.2, 11.4]) b.beam(e(t, r), e(u, r), 0.6, 0x2f5a4c); b.beam(e(t, 8.2), e(u, 11.4), 0.3, 0x2f5a4c); if (i % 2 === 0) b.beam(e((t + u) / 2, 8.4), e((t + u) / 2, 11.2), 1.3, 0xe07a34); }
      // 得点板の上に立つ2基の照明
      b.banks([[-43.4, 141, 6, 57, 64], [-29.4, 143, 6, 57, 64]], { color: 0x2f5a4c, foot: 46, style: 'LATTICE' });
      // 左翼の塀の外の投球練習場
      b.prism([[-59, 98], [-24, 121], [-30, 131], [-66, 108]], 0, 0.05, 0x5b8a4a);
      // 中堅：つたの壁と、水と光の噴水
      b.box(0, 131, 46, 7.2, 5, 0x3f6b3c, { skin: 'IVY' });
      b.box(1, 140, 46, 7.6, 12, 0x9b9a8f, { skin: 'MASONRY' });
      b.prism([[-22, 136], [24, 136], [24, 145], [-22, 145]], 7.6, 7.8, 0x4f8ea0);
      for (let i = 0; i < 13; i++) { const x = -20 + i * 3.5; b.jet([x, 7.8, -140], 4.2 + 3 * Math.sin(i * 1.3) ** 2); }
      // 左中間のグラウンドの角に立つ旗ざお
      const [fx, , fz] = b.at(-13.5, 125); b.beam([fx, 0, fz], [fx, 38, fz], 0.5, 0xe8eae8); b.wall([fx, fz], [fx + 7, fz], 32, 36, 0xb9444a);
      // 左中間のれんがの壁と英雄たちの像
      for (let i = 0; i < 6; i++) { const [x, , z] = b.at(-26 + i * 2.6, 134); b.beam([x, 2.4, z], [x, 6, z], 0.9, 0xb5bcc0); b.beam([x, 5, z], [x + 1.6, 6.6, z], 0.35, 0xb5bcc0); }
      // 照明塔：緑の鉄骨
      b.banks([[16, 158, 16, 47, 53], [36, 152, 16, 47, 53]], { color: 0x4f7067, style: 'LATTICE' });
      b.banks([[-118, 70, 27, 48.3, 53.4], [-85, 93, 29, 48.3, 53.4], [86, 94, 28, 48.3, 53.4], [121, 71, 27, 48.3, 53.4]], { color: 0x4f7067, foot: 22, posts: 6 });
      // 一塁側の外の観覧車（野球のボールのかご）と、正面の大きな虎
      const [wx, , wz] = b.ring(118, 78);
      b.boxAt(wx, wz, 10, 2, 6, 0.6, 0x8a3a34);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; const a2 = ((i + 1) / 12) * Math.PI * 2; b.beam([wx, 11, wz], [wx + Math.cos(a) * 8, 11 + Math.sin(a) * 8, wz], 0.25, 0xe8eae8); b.beam([wx + Math.cos(a) * 8, 11 + Math.sin(a) * 8, wz], [wx + Math.cos(a2) * 8, 11 + Math.sin(a2) * 8, wz], 0.35, 0xe8eae8); b.ball(wx + Math.cos(a) * 8, 10.4 + Math.sin(a) * 8, wz, 1.1, 0xf6f4ec); }
      const [gx, , gz] = b.against(180, 6); b.boxAt(gx, gz, 34, 16, 6, 0, K.brick, { skin: 'BRICK' });
      // 街：左に隣のドーム型競技場、正面から右に高層ビル
      b.box(-60, 265, 150, 32, 170, 0xb9a48c, { skin: 'MASONRY', turn: -60 }); b.box(-60, 265, 138, 9, 150, 0xe9ebe9, { turn: -60, y: 32 });
      b.box(-22, 205, 60, 30, 34, 0xb7a58c, { skin: 'GRID' });
      b.tower(27, 262, 26, 86, 26, 0xc7b89c, { top: 'CROWN' }); b.tower(33, 285, 34, 66, 26, 0xa98f78);
      b.far(9, 1150, 50, 173, 45, 0xc9bda6, { top: 'STEP' }); b.far(14, 1200, 45, 151, 40, 0xb3643f, { top: 'STEP' });
      b.far(4, 1450, 50, 189, 45, 0xb7b1a4, { top: 'SPIRE' }); b.far(-10, 1600, 38, 221, 38, 0x4f6572, { skin: 'GLASS' });
      for (const s of [-1, 1]) b.far(-10 + s * 2.4, 1620, 34, 159, 34, 0x5b7380, { skin: 'GLASS' });
      b.far(21, 1000, 45, 170, 45, 0x9aa9b2, { skin: 'GLASS' }); b.far(28, 900, 50, 144, 40, 0xa88f76, { top: 'STEP' });
      b.downtown(-14, 56, 270, 400, 26, [22, 60], [0xb7a58c, 0x9a7560, 0xa9adae, 0xc9bda6]);
      b.downtown(70, 150, 200, 390, 20, [12, 30], [0xb7a58c, 0x9a7560]);
      b.path([[-300, 160], [300, 160]], 20, 0x797b7d);
    },
  }),
  park({
    id: 'kc', apron: { lots: true }, league: 'AL', name: 'カウフマン・スタジアム', capacity: 38053,
    note: 'Kauffman Stadium（カンザスシティ・ロイヤルズ）。1973年開場。外野の噴水と、王冠をのせた得点板。2026年に塀を手前へ移した。',
    fence: [[-45, 330], [-39, 347], [-24, 379], [-12, 403], [0, 410], [12, 403], [24, 379], [39, 344], [45, 330]],
    tops: [[-45, 8.5], [45, 8.5]],
    backstop: 60, wallColor: 0x1e4a3b,
    marks: [[-42.5, '330'], [-24, '379'], [0, '410'], [24, '379'], [42.5, '330']],
    look: {
      seats: [0x253a66], wall: 0xc9c5ba, facade: 'RIBS', ground: 0x74885c, crowd: 0.5,
      plan: {
        stands: [
          ...deck([[74, 8], [84, 20], [100, 27], [125, 29], [180, 26], [235, 29], [260, 27], [276, 20], [286, 8]], { d0: 0, slope: 0.27, colors: [0x253a66] }),
          ...tier([[96, 28, 38], [125, 31, 41], [180, 28, 38], [235, 31, 41], [264, 28, 38]], { y0: 10.6, slope: 0.38, colors: [0x253a66], fascia: 0xd6d6d0 }),
          ...tier([[98, 33, 46], [112, 34, 53], [130, 35, 59], [180, 32, 56], [230, 35, 59], [248, 34, 53], [262, 33, 46]], { y0: 17.4, slope: 0.62, colors: [0x253a66], fascia: 0xe4e4de, open: true, skirt: 12 }),
          // 外野の小さな席
          { from: 56, to: 68, d0: 2, d1: 13, y0: 2.2, slope: 0.19, colors: [0x253a66] },
          { from: -68, to: -54, d0: 2, d1: 16, slope: 0.4, colors: [0x253a66] },
          // 噴水の土手（芝）
          { from: -7, to: 7, d0: 0.6, d1: 15, y0: 1.6, slope: 0.3, colors: [0x35694c], turf: 0x35694c, crowd: 0 },
          // 塀のすぐ後ろの低い席と、左翼の奥の一段高い席
          { from: -46, to: -11, d0: 1.2, d1: 5.6, y0: 2, slope: 0.5, colors: [0x253a66], fascia: 0x2f4a40, open: true, skirt: 2 },
          { from: 12, to: 46, d0: 1.2, d1: 4.6, y0: 2.4, slope: 0.55, colors: [0x253a66], fascia: 0x2f4a40, open: true, skirt: 2 },
          { from: -47, to: -25, d0: 12, d1: 23, y0: 7, slope: 0.32, colors: [0x253a66], fascia: 0x4a4842, open: true, skirt: 7 },
        ],
        roofs: [{ from: 116, to: 244, d0: [44, 44], d1: [57, 57], y0: 35.4, y1: 33.6, color: 0xe6e6e1, frame: 0xdcdcd6, post: 31 }],
        bands: [{ from: 100, to: 260, d: 32.4, y: 15.9, h: 0.9, colors: [0x24508e, 0x1a3a6e], led: true }],
      },
      board: { shape: 'SLAB', color: 0x1a2234, lineups: 0x24508e, width: 25.6, h: 32, deg: 0, back: 19, y: 9, foot: { w: 27, color: 0x3f6b48 } },
      scenery: [{ k: 'WOODS', from: -180, to: 180, near: 330 }],
    },
    ground: {
      dirt: 0xa9714f, turf: 0x4f8c46, mow: mow('CHECKER', 6, 0.07), foul: { wide: 13.6, pole: 1.8, bend: 27 }, rail: 0x1e4a3b, dugout: 0x223a66,
      track: { out: 5.4, side: 4, back: 4.4, color: 0x9c5a45 },
    },
    build(b) {
      // 外野の後ろは測量の断面どおり。低い席→立ち見の床→暗い岩の壁→噴水の池→滝の岩壁→広場→平たい屋根の店→芝の丘
      const STONE = (i: number) => [0x4a463e, 0x3f3c35, 0x545046, 0x443f38][(i * 7) % 4];
      for (const [f, t] of [[-46, -11], [11, 46]] as const) {
        b.strip(f, t, [4.4, 4.3], [11, 4.3], 0x9b978c);
        b.strip(f, t, [11, 4.3], [11, 6.9], (i) => (i % 3 === 1 ? 0x1f2022 : STONE(i)), 1.4);
        b.strip(f, t, [11, 6.9], [11.8, 6.9], 0xb8b3a6);
      }
      for (const [f, t, n] of [[12, 46, 34], [-24, -11, 5]] as const) {
        b.strip(f, t, [11.8, 6.5], [22.6, 6.5], 0x4c7f8c);
        b.strip(f, t, [22.6, 6.4], [22.6, 10.6], STONE, 1.1);
        // 岩壁を流れ落ちる白い水と、池から上がる水
        b.strip(f, t, [22.4, 6.5], [22.4, 9.9], (i) => (i % 3 === 0 ? 0xe6eef0 : STONE(i + 1)), 0.6);
        for (let i = 0; i < n; i++) b.jet(b.ring(f + ((t - f) * (i + 0.5)) / n, 17 + (i % 2) * 2.4, 6.5), 3.4 + 2.2 * Math.sin(i * 0.9) ** 2);
      }
      // 得点板の足もとの、緑の台（2段に湾曲する）
      b.strip(-11, 11, [15, 5.6], [22, 6], 0x2d5b44); b.strip(-11, 11, [22, 6], [22, 10.4], 0x35694c);
      for (const s of [-1, 1]) b.strip(s < 0 ? -11 : 7, s < 0 ? -7 : 11, [3, 2.4], [15, 5.6], 0x3c7353);
      // 広場の床、平たい屋根の店、その外の芝と丘
      b.strip(-52, 52, [22.6, 10.4], [38, 10.4], 0xbab4a7);
      b.strip(-52, 52, [38, 10.4], [38, 15], (i) => [0x3b4348, 0x8d8a80, 0x4a5459][i % 3], 1.8);
      b.strip(-52, 52, [37, 15.8], [48.4, 14.6], 0xb4babb); b.strip(-52, 52, [37, 15.1], [37, 15.8], 0xd9dbd8);
      b.strip(-52, 52, [48.4, 10.5], [92, 10.2], 0x6d9150); b.strip(-52, 52, [92, 10.2], [150, 20], 0x64894a); b.strip(-52, 52, [150, 20], [190, 0], 0x5f8446);
      for (const g of [-52, 52]) for (const [p, q, y, z] of [[0.6, 22.6, 2.4, 10.4], [22.6, 48.4, 10.4, 10.4], [48.4, 92, 10.5, 10.2], [92, 150, 10.2, 20], [150, 190, 20, 0]] as const) { const v: P3[] = [b.ring(g, p, 0), b.ring(g, q, 0), b.ring(g, q, z), b.ring(g, p, y)]; b.mesh().quad(v[0], v[1], v[2], v[3], 0x6b8a50); b.mesh().quad(v[1], v[0], v[3], v[2], 0x6b8a50); }
      for (const [g, d, w, c] of [[-51, 31, 30, 0xe9e8e2], [50, 29, 24, 0xe4e2da]] as const) { const p = b.ring(g, d); b.boxAt(p[0], p[2], w, 5.2, 12, b.yawOf(p), c, { y: 10.2, skin: 'GRID' }); }
      for (let i = 0; i < 90; i++) { const g = -50 + 100 * b.rnd(); const d = 100 + 62 * b.rnd(); const y = d < 150 ? 10 + ((d - 92) / 58) * 10 : 20 - (d - 150) * 0.5; const p = b.ring(g, d); b.tree(p[0], p[2], y + 5 + 5 * b.rnd(), 4.4 + 2 * b.rnd()); }
      // 得点板の上の王冠
      const [cx, , cz] = b.at(0, 145);
      // 上のふちが半円に3つえぐれた、金色の1枚板。4つのとがりの先に玉
      const crown = (z: number, grow: number, color: number, front: boolean) => {
        const half = 13.4 + grow;
        const top = (x: number) => { const u = Math.max(0, Math.min(2.9999, ((x + 13.4) / 26.8) * 3)); const t = u - Math.floor(u); return 43.8 + grow * 0.6 + 5.6 * (1 - Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2))); };
        const N = 72;
        for (let k = 0; k < N; k++) {
          const [a, c] = [-half + (2 * half * k) / N, -half + (2 * half * (k + 1)) / N];
          const q: P3[] = [[cx + a, 40.6 - grow, z], [cx + c, 40.6 - grow, z], [cx + c, top(c), z], [cx + a, top(a), z]];
          if (front) b.mesh().quad(q[0], q[1], q[2], q[3], color); else b.mesh().quad(q[1], q[0], q[3], q[2], color);
          b.mesh().quad([cx + a, top(a), z], [cx + c, top(c), z], [cx + c, top(c), z - 0.7], [cx + a, top(a), z - 0.7], 0x8a7a44);
        }
      };
      crown(cz + 1.7, 0, 0x6b6038, true); crown(cz + 1.55, 0.35, 0x968449, true); crown(cz + 0.6, 0.35, 0x5d5432, false);
      for (const k of [-1, -1 / 3, 1 / 3, 1]) { b.ball(cx + k * 13.3, 50.4, cz + 1.2, 1.05, 0x4f4a34); }
      // 画面のまわりの濃い枠と、中央がとがった下べり
      b.boxAt(cx, cz + 0.4, 28.6, 33.4, 1.8, 0, 0x1a2234, { y: 8.2 });
      b.mesh().quad([cx - 14.3, 8.3, cz + 1.35], [cx, 4.6, cz + 1.35], [cx, 4.6, cz + 1.35], [cx + 14.3, 8.3, cz + 1.35], 0x1a2234);
      // 外野の後ろの広場の店と、白い照明柱
      for (const s of [-1, 1]) b.banks([[s * 12.5, 148, 39, 52.4, 55]], { color: 0xeceeed, posts: 3, thick: 1.1 });
      b.lampRail(107, 157, 43.4, 47.4, 48.9, { color: 0xdfe1e0, foot: 33, every: 3, thick: 0.7 }); b.lampRail(203, 254, 42.4, 47.4, 48.9, { color: 0xdfe1e0, foot: 33, every: 3, thick: 0.7 });
      // 両わきの、円いらせんの斜路
      for (const s of [-1, 1]) { b.drum(s * 63, 63, 13.4, 13.4, 0, 18.4, 0x4c4a45, 24); for (let y = 0; y < 19; y += 4.6) b.drum(s * 63, 63, 14.6, 14.6, y, y + 1.6, 0xbdb6a6, 28); b.drum(s * 63, 63, 8.4, 8.4, 18.4, 20.1, 0x35332f, 24); b.drum(s * 63, 63, 7.4, 7.4, 20.1, 20.3, 0x1f1e1c, 24); }
      // 広い駐車場、隣のフットボール場、高速道路
      for (const [f, t] of [[-100, -58], [60, 100], [118, 160], [200, 242]] as const) { const p = [b.at(f, 130), b.at(f, 330), b.at(t, 330), b.at(t, 130)]; b.ground(p.map((v) => [v[0], -v[2]] as [number, number]), 0x77797a, 0.04); }
      for (let i = 0; i < 150; i++) { const [f, t] = [[-98, -60], [62, 98], [120, 158], [202, 240]][i % 4]; const [x, , z] = b.at(f + (t - f) * b.rnd(), 150 + 170 * b.rnd()); b.boxAt(x, z, 1.9, 1.4, 4.4, 0.4, [0xd9dbdc, 0x8d1f24, 0x2b4468, 0x33373a, 0xa8adb0][i % 5]); }
      const [ax, , az] = b.at(133, 330);
      b.drum(ax, az, 88, 96, 0, 22, 0xc7c3b7, 40); b.drum(ax, az, 96, 90, 22, 32, 0xa9282f, 40);
      for (const s of [-1, 1]) for (const q of [-1, 1]) { b.drum(ax + s * 78, az + q * 62, 15, 15, 0, 38, 0xd3cfc3, 18); }
      b.path([[-340, 250], [0, 300], [340, 260]], 30, 0x8d8f8e);
      b.grove(150, 210, 105, 150, 30, [6, 9]);
    },
  }),
  park({
    id: 'min', league: 'AL', name: 'ターゲット・フィールド', capacity: 38544,
    note: 'Target Field（ミネソタ・ツインズ）。2010年開場。はちみつ色の石灰岩の外壁と、握手する2人の看板。',
    fence: [[-45, 339], [-22, 378], [-6.5, 409.8], [7, 401.9], [24.5, 364.8], [45, 328]],
    tops: [[-45, 8], [8, 8], [9, 8], [16, 8], [16.3, 23], [45, 23]],
    backstop: 60, wallColor: 0x1f3d33,
    marks: [[-42.5, '339'], [-22, '377'], [-6.5, '411'], [7, '403'], [22, '367'], [42.5, '328']],
    look: {
      seats: [0x24483c], wall: 0xd6bd8c, facade: 'PANEL', ground: 0x8c8b87, crowd: 0.52,
      plan: {
        stands: [
          ...deck([[84, 14], [94, 26], [115, 29], [140, 30], [180, 27], [220, 30], [250, 29], [276, 25]], { d0: 0, slope: 0.25, colors: [0x24483c] }),
          ...tier([[94, 28, 38], [140, 32, 42], [180, 29, 39], [220, 32, 42], [270, 28, 38]], { y0: 10.6, slope: 0.38, colors: [0x24483c], fascia: 0xd6bd8c }),
          ...tier([[88, 33, 50], [115, 38, 57], [180, 36, 55], [250, 38, 57], [272, 33, 50]], { y0: 18.6, slope: 0.56, colors: [0x24483c], fascia: 0xd9cdb0, open: true, skirt: 18 }),
          // 左翼の3段
          { from: -74, to: -38, d0: 0.4, d1: [15, 13], slope: 0.36, colors: [0x24483c] },
          { from: -74, to: -38, d0: 11, d1: [27, 25], y0: 10.4, slope: 0.46, colors: [0x24483c], fascia: 0xd6bd8c, open: true, skirt: 10 },
          // 右翼：塀の上に張り出した2段の席
          { from: 32, to: 78, d0: [-2.2, -2.2], d1: [11, 12], y0: 7.9, slope: 0.44, colors: [0x24483c], fascia: 0xd6bd8c, open: true, skirt: 7 },
          { from: 32, to: 78, d0: 10, d1: [22, 24], y0: 16, slope: 0.5, colors: [0x24483c], fascia: 0xd6bd8c, open: true, skirt: 14 },
        ],
        roofs: [
          { from: 84, to: 276, d0: [50, 50], d1: [70, 70], y0: 38.4, y1: 40, color: 0xeef0ef, frame: 0xd3d8da, post: 32 },
        ],
        bands: [{ from: 90, to: 272, d: 36.4, y: 16.8, h: 1, colors: [0x14284c, 0x9b2430, 0x14284c], led: true }, { from: 32, to: 78, d: 9.6, y: 14.6, h: 1, colors: [0x14284c, 0x1d3a68], led: true }],
      },
      board: { shape: 'WIDE', color: 0x20262c, lineups: 0x14284c, width: 54.3, h: 17.4, deg: -19, back: 21.4, y: 30, truss: 0xc9cfd2 },
      scenery: [{ k: 'TOWN', r: 420, yaw: 40, tall: 0.6, near: 240 }],
    },
    ground: {
      dirt: 0xb38a66, turf: 0x4a7f3f, mow: mow('CHECKER', 6, 0.07), foul: { wide: 12.8, pole: 1.7, bend: 26 }, rail: 0x1f3d33, dugout: 0x20262c,
      track: { out: 4.8, side: 3.8, back: 4.2, color: 0xb08664 },
    },
    net: { top: 4.9 },
    build(b) {
      const S = 0xd6bd8c;
      // 右翼の高い壁：石灰岩と、木の板、経過を出す画面
      b.face(17, 45, 2.6, 'TOP', S, 'STONE', -0.07); b.face(17, 45, 0, 2.6, 0x1f3d33, 'PLAIN', -0.09);
      b.face(24.2, 40.4, 3, 5.6, 0x14181c, 'PLAIN', -0.12);
      for (let i = 0; i < 9; i++) b.face(24.6 + i * 1.75, 26 + i * 1.75, 3.3, 5.3, [0x1d3a68, 0x26364f, 0x7a2028][i % 3], 'PLAIN', -0.15);
      // 中堅：黒い背景の壁と、唐ひの木立
      b.box(1, 131, 44, 9.6, 2, 0x17211d); b.box(1, 140, 46, 9, 14, S, { skin: 'STONE' });
      for (let i = 0; i < 14; i++) { const [x, , z] = b.at(-8.6 + i * 1.35, 127.6 + (i % 2)); b.tree(x, z, 4.6, 1.25, { cone: true }); }
      b.box(1, 148, 40, 3.6, 14, 0x3b4550, { y: 9, skin: 'GLASS' });
      // 握手する2人の大きな看板（州の形の板の前で、川をはさんで握手）
      const [mx, , mz] = b.at(8, 153);
      b.boxAt(mx, mz, 14, 13, 0.8, -0.14, 0xf1efe6, { y: 14 }); b.boxAt(mx - 1.6, mz, 10, 5, 0.8, -0.14, 0xf1efe6, { y: 27 });
      b.boxAt(mx, mz + 0.5, 14.6, 1.2, 0.5, -0.14, 0x3f7fb0, { y: 15.4 });
      for (const s of [-1, 1]) {
        const [x, z, c] = [mx + s * 3.6, mz + 1.2, s < 0 ? 0x1c315c : 0xb53038];
        for (const k of [-0.7, 0.7]) b.beam([x + k, 15.6, z], [x + k * 0.8, 20.4, z], 1, 0xe9e6da);
        b.beam([x, 20.2, z], [x, 25, z], 2.5, 0xf6f4ec); b.beam([x - 1.1, 22.4, z + 1.1], [x + 1.1, 22.4, z + 1.1], 0.5, c);
        b.ball(x, 26.5, z, 1.3, 0xe7b48c); b.ball(x, 27.2, z, 1.4, c, 0.6); b.boxAt(x - s * 1.4, z, 1.6, 0.3, 1.4, 0, c, { y: 26.8 });
        b.beam([x - s, 24, z + 0.4], [mx, 22.6, z + 0.6], 0.8, 0xf6f4ec); b.beam([x + s * 1.1, 24.4, z], [x + s * 2.4, 27, z], 0.8, 0xf6f4ec);
      }
      for (const k of [-5, 5]) b.beam([mx + k, 0, mz], [mx + k, 14, mz], 0.9, 0x6b7074);
      // 左中間：上下2段の投球練習場
      b.prism([[-52, 107], [-24, 124], [-29, 133], [-58, 116]], 0, 0.05, 0x5b8a4a); b.prism([[-58, 116], [-29, 133], [-34, 141], [-64, 124]], 0, 2.6, 0x5b8a4a);
      // 右中間の細い石の塔
      const [tx, , tz] = b.at(24.5, 137); b.boxAt(tx, tz, 6, 30.5, 4, -0.43, S, { skin: 'STONE' }); b.boxAt(tx - 1.2, tz + 2.3, 3.2, 24, 0.4, -0.43, 0x20262c, { y: 4.5 });
      // 得点板の上の、白い鉄骨の大きな枠と飾り板（文字はなし）、枠の上の灯
      { const { at, yaw } = b.onBoard(); const N = 8; const X = (i: number) => (i / N - 0.5) * 33; for (let i = 0; i <= N; i++) { b.beam(at(X(i), 47, -1), at(X(i), 58.6, -1), 0.4, 0xeceeed); if (i < N) for (const [u, v] of [[48, 53], [53, 58]]) { b.beam(at(X(i), u, -1), at(X(i + 1), v, -1), 0.25, 0xeceeed); b.beam(at(X(i), v, -1), at(X(i + 1), v, -1), 0.3, 0xeceeed); } } for (let i = 0; i < 14; i++) { const x = (i - 6.5) * 1.55; const t = 1 - (x / 11.4) ** 2; const p = at(x, 0, -0.4); b.boxAt(p[0], p[2], 1.58, 6.4 * Math.sqrt(t) + 0.6, 0.6, yaw, 0xb53038, { y: 53 - 3.2 * Math.sqrt(t) }); } b.banks([[-19, 139.6, 33, 58.8, 61.6]], { color: 0xeceeed, foot: 58, posts: 2 }); }
      // 細長い灯を屋根のふちにかけた照明と、外野の塔
      b.eaves(-1.7, 1.5, 0xc9cfd2);
      // 右翼席のいちばん上：ポール寄りに2つ目の画面、その左に低い看板の列
      { const q = b.ring(64, 26); const d = (Math.atan2(q[0], -q[2]) * 180) / Math.PI; const r = Math.hypot(q[0], q[2]); b.screen(d, r, 24, 15, 9); for (const k of [-5, 5]) { const c = b.at(d + k * 0.42, r + 0.8); b.beam([c[0], 0, c[2]], [c[0], 25, c[2]], 0.8, 0x2b3036); } }
      for (let i = 0; i < 4; i++) { const q = b.ring(38 + i * 5.2, 26); const d = (Math.atan2(q[0], -q[2]) * 180) / Math.PI; b.box(d, Math.hypot(q[0], q[2]), 9.4, 3, 0.8, [0x1c2f55, 0x23282d][i % 2], { y: 23.5 }); }
      // 右翼のすぐ外の広場、体育館、大きな駐車場ビル
      b.box(24, 235, 110, 30, 90, 0xb9ad9c, { skin: 'GRID', turn: 40 }); b.box(-4, 262, 120, 24, 80, 0xb5b3ab, { skin: 'GRID', turn: 8 }); b.box(61, 190, 60, 26, 40, 0xa35a45, { skin: 'MASONRY', turn: 44 });
      // 右前方の都心の高層ビル
      b.far(51, 1150, 45, 241, 45, 0x7f98a8, { skin: 'GLASS', top: 'STEP' }); b.far(44, 1200, 45, 236, 45, 0xcfc2a4, { top: 'STEP' }); b.far(47.5, 1080, 42, 236, 42, 0xc9b592, { top: 'CROWN' });
      b.far(40, 1000, 40, 176, 40, 0x9fb1ba, { skin: 'GLASS' }); b.far(56, 950, 40, 140, 40, 0xa98f76, { top: 'STEP' }); b.far(37, 900, 40, 130, 40, 0x8c8f90); b.far(60, 1000, 40, 153, 40, 0x55646c, { skin: 'GLASS' }); b.far(33, 1100, 40, 136, 40, 0xb7aa94, { top: 'SPIRE' });
      b.downtown(24, 78, 280, 400, 30, [24, 66], [0xb9ad98, 0x9a7560, 0x9fb1ba, 0xc9c1ae]);
      b.downtown(-90, -14, 240, 390, 30, [10, 26], [0xa35a45, 0xb9ad98, 0xc9c1ae]);
      b.path([[-190, 60], [-80, 160], [20, 250]], 12, 0x6d655c); b.path([[-160, -120], [-60, -150], [120, -60], [210, 120]], 16, 0x797b7d);
    },
  }),
];
