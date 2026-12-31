import type { P3 } from '../meshKit';
import { deck, K, mow, park, tier, type MlbPark } from './kit';

export const NL_WEST: MlbPark[] = [
  park({
    id: 'ari', apron: { palms: true }, league: 'NL', name: 'チェイス・フィールド', capacity: 48330,
    note: 'Chase Field（アリゾナ・ダイヤモンドバックス）。1998年開場。右中間の外のプールと、箱形の開閉式屋根。',
    fence: [[-45, 330], [-39.5, 362], [-11.5, 414], [12, 415.7], [40, 361], [45, 334]],
    tops: [[-45, 7.5], [-22, 7.5], [-14, 7.5], [-13, 25], [13, 25], [14, 7.5], [45, 7.5]],
    backstop: 55, wallColor: 0x1f4a3e, surface: 'ARTIFICIAL_TURF',
    marks: [[-42.5, '330'], [-23.5, '374'], [-10.3, '413'], [0, '407'], [10.3, '413'], [25, '374'], [42.5, '334']],
    look: {
      seats: [0x23554f], wall: 0x9a5240, facade: 'SHED', ground: 0x97928a, crowd: 0.45,
      plan: {
        stands: [
          ...deck([[70, 23], [92, 26], [112, 29], [180, 28], [248, 29], [268, 26], [290, 23]], { d0: 0, slope: 0.26, colors: [0x23554f] }),
          ...tier([[78, 25, 35], [112, 30, 40], [180, 29, 39], [248, 30, 40], [282, 25, 35]], { y0: 10.4, slope: 0.42, colors: [0x23554f], fascia: 0x5b3f6b }),
          ...tier([[80, 33, 55], [112, 38, 62], [180, 37, 62], [248, 38, 62], [280, 33, 55]], { y0: 20.6, slope: 0.62, colors: [0x23554f], fascia: 0xd3cfc4, open: true, skirt: 20 }),
          { from: -70, to: -18, d0: 0.4, d1: [19, 20], slope: 0.36, colors: [0x23554f], bench: true },
          { from: 34, to: 70, d0: 0.4, d1: [20, 19], slope: 0.36, colors: [0x23554f], bench: true },
        ],
        bands: [{ from: 80, to: 280, d: 36.6, y: 17.8, h: 1.1, colors: [0x8f2a34, 0x2a8f8f, 0x8f2a34], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1f2526, lineups: 0x8f2a34, width: 46.3, h: 19.2, deg: 0, back: 28, y: 18, foot: { w: 50, color: 0x1f3f3a } },
      scenery: [{ k: 'TOWN', r: 420, yaw: 0, tall: 0.6, near: 250 }],
    },
    ground: {
      infield: { k: 'SKIN', radius: 28.96, apron: 1.5, path: 1.35, home: 3.96 },
      dirt: 0xa8653f, turf: 0x4c8a48, mow: mow('CHECKER', 6, 0.03), foul: { wide: 13, pole: 2, bend: 25 }, rail: 0x1f4a3e, dugout: 0x1f4a3e,
      track: { out: 4.6, side: 3.8, back: 4.2, color: 0x9a5c3f },
    },
    build(b) {
      b.avenue(-44, 28, 206, { palms: true });
      const H = 62;
      // 右中間の塀のすぐ後ろのプールと小さな噴水
      b.prism([[44, 111], [59, 102], [65, 111], [50, 121]], 0, 2.5, 0x9a5240, { skin: 'BRICK', top: 0x4fb6cc }); b.prism([[52, 117], [60, 112], [63, 116], [55, 121]], 2.5, 3, 0xd9d3c4, { top: 0x7fd0de });
      for (const [x, n] of [[50, 116], [56, 112], [61, 109]]) b.jet([x, 2.6, -n], 3); for (let i = 0; i < 6; i++) { b.beam([66 + i * 0.6, 0, -(108 - i * 3)], [66 + i * 0.6, 5.6, -(108 - i * 3)], 0.2, 0x7a5a3a); }
      // 中堅の高い塀の上の黒い背景
      b.box(0, 130, 48, 15, 3, 0x16221f); for (const s of [-1, 1]) { b.box(s * 28, 150, 46, 15, 8, 0x2a302f, { skin: 'GRID' }); for (const y of [7.6, 14.6]) b.box(s * 28, 145.6, 46, 1, 0.6, y > 9 ? 0x8f2a34 : 0x3a4a5c, { y }); }
      // 外野の壁の6枚の大きな扉。中央に四角い幕、あいだは細長い窓。上に鉄骨の大ばりと横長の照明
      [-88, -67, -46, 46, 67, 88].forEach((x, i) => { b.boxAt(x, -169.4, 17, 25, 1.2, 0, 0x343b3a, { y: 30 }); b.boxAt(x, -168.6, 9.4, 11, 0.5, 0, [0xe2e0d8, 0x2b3540, 0x3f8fc0, 0x3a6fa8, 0x6f2530, 0xe9e8e2][i], { y: 36 }); });
      b.boxAt(0, -168, 232, 1.4, 3, 0, 0x2c3331, { y: 55.4 }); b.boxAt(0, -168, 232, 1.4, 3, 0, 0x2c3331, { y: 60.4 }); for (let i = 0; i < 32; i++) b.beam([-114 + i * 7.1, i % 2 ? 56 : 61, -166.6], [-106.9 + i * 7.1, i % 2 ? 61 : 56, -166.6], 0.6, 0x39423f);
      for (const s of [-1, 1]) for (const [x, w] of [[50, 6], [62, 6], [74, 6], [90, 15], [104, 6]] as const) b.lampAt([s * x, 53, -165], w, 3, -s * 0.2, 0x3a4046);
      // 画面の上の、弓形の飾り板と時計（文字なし）
      { const o = b.onBoard(); for (let i = 0; i < 20; i++) { const x = -19 + i * 2; const p = o.at(x, 0, 0.2); const h = 5.4 + 2.6 * (1 - (x / 20) ** 2); b.boxAt(p[0], p[2], 2.02, h, 0.8, o.yaw, 0x1d2a2c, { y: 38 }); b.boxAt(p[0], p[2] + 0.1, 2.02, 0.5, 0.9, o.yaw, 0xb9793a, { y: 38 + h }); } const c = o.at(0, 0, 1); b.boxAt(c[0], c[2], 7, 7, 0.8, o.yaw, 0xc6ced2, { y: 40.4 }); b.boxAt(c[0], c[2] + 0.3, 5, 5, 0.8, o.yaw, 0x35617f, { y: 41.4 }); const k = o.at(0, 51.6, 0.6); b.ball(k[0], k[1], k[2], 2, 0xf2ecc8); }
      // 建物：外野側の大きな開き窓（両わき）と、れんがと鉄骨の壁
      const box: [number, number][] = [[-116, 172], [116, 172], [116, -92], [-116, -92]];
      b.shell(box, 0, 24, 0x4a3b34, 'BRICK'); b.shell([box[1], box[2], box[3], box[0]], 24, H, 0x3b4240, 'PLAIN', false); b.shell([[-34, 172], [34, 172]], 24, H, 0x2b3130, 'PLAIN', false);
      for (let i = 0; i <= 14; i++) { const x = -114 + i * 16.3; b.beam([x, 22, -171], [x, H, -171], 1.6, 0x2c3a38); } for (const y of [24, 36.6, 49.3]) b.beam([-115, y, -171], [115, y, -171], 1.1, 0x2c3a38);
      for (const s of [-1, 1]) for (let i = 0; i <= 12; i++) b.beam([s * 115, 22, 90 - i * 21.8], [s * 115, H, 90 - i * 21.8], 1.6, 0x2c3a38);
      // 画面の左右の、横長の画面（文字なし）
      for (const s of [-1, 1]) { b.screen(s * 16.6, 158, 22.6, 24, 7.4, { colors: s < 0 ? [0x2a6f8f, 0x23554f] : [0x8f2a34, 0xb97a3a] }); b.screen(s * 27.4, 164, 22.6, 24, 7.4, { colors: [0x3a4a5c, 0x5b3f6b] }); }
      // 屋根：左右に3枚ずつ重なって動く白い屋根（閉じた形）
      for (const [x0, x1, y] of [[-118, -72, H], [-78, -34, H + 3], [-40, 40, H + 6], [34, 78, H + 3], [72, 118, H]] as const) b.roofPanel([[x0, -94], [x1, -94], [x1, 174], [x0, 174]], [y, y, y, y], 1.5, 0x4a504f, { truss: 0x7d8583, bays: 9 });
      b.ceilingLamps([-84, -52, 52, 84].flatMap((x) => [[x, -46], [x, 4], [x, 54], [x, 104]] as [number, number][]), 55, 13, 3.6);
      // 外：都心の高層ビル、砂色の岩山、やし
      b.downtown(-120, 30, 240, 400, 44, [26, 88], [0xc9b592, 0xb7aa94, 0x9fb1ba, 0xa98f76]); b.far(-32, 900, 50, 147, 45, 0x4a4f54, { skin: 'GRID' }); b.far(-24, 850, 48, 124, 45, 0xc4a890); b.range(-60, 90, 445, 46, 0xb08a74); b.range(130, 230, 445, 60, 0xa07c68);
      for (let i = 0; i < 40; i++) { const [x, , z] = b.at(i * 9, 205 + (i % 3) * 16); b.palm(x, z, 12 + b.rnd() * 5); } b.path([[-420, -136], [420, -136]], 24, 0x6d655c);
    },
  }),
  park({
    id: 'col', league: 'NL', name: 'クアーズ・フィールド', capacity: 46897,
    note: 'Coors Field（コロラド・ロッキーズ）。1995年開場。標高1600m。上段の1列だけ紫の席と、中堅の木立と噴水。',
    fence: [[-45, 347], [-15.5, 419.9], [7.5, 422.9], [43.5, 357], [45, 350]],
    tops: [[-45, 13], [-34, 13], [-33, 8], [4, 8], [5, 16.5], [45, 16.5]],
    backstop: 56, wallColor: 0x1c4636,
    marks: [[-42.5, '347'], [-22, '390'], [0, '415'], [22, '375'], [42.5, '350']],
    look: {
      seats: [0x24483c], wall: 0xa35a45, facade: 'BAYS', ground: 0x8c8980, crowd: 0.58,
      plan: {
        stands: [
          ...deck([[70, 24], [90, 26], [112, 29], [135, 31], [180, 28], [225, 31], [260, 29], [284, 24]], { d0: 0, slope: 0.26, colors: [0x24483c] }),
          ...tier([[92, 27, 34], [135, 32, 38], [180, 29, 35], [225, 32, 38], [270, 28, 35]], { y0: 11, slope: 0.4, colors: [0x24483c], fascia: 0x2c5a48 }),
          ...tier([[82, 30, 41.4], [112, 34, 45.4], [135, 37, 48.6], [180, 35, 46.4], [225, 37, 48.6], [268, 32, 43.4]], { y0: 18.4, slope: 0.6, colors: [0x24483c], fascia: 0x2c5a48, open: true, skirt: 18 }),
          // 海抜1マイルを示す、紫の1列
          ...tier([[82, 41.4, 42.6], [112, 45.4, 46.6], [135, 48.6, 49.8], [180, 46.4, 47.6], [225, 48.6, 49.8], [268, 43.4, 44.6]], { y0: 25.4, slope: 0.6, colors: [0x5b3f96], open: true, skirt: 18 }),
          ...tier([[82, 42.6, 52], [112, 46.6, 57], [135, 49.8, 61], [180, 47.6, 58], [225, 49.8, 61], [268, 44.6, 54]], { y0: 26.1, slope: 0.6, colors: [0x24483c], open: true, skirt: 18 }),
          { from: -74, to: -18, d0: 0.4, d1: [28, 30], slope: 0.32, colors: [0x24483c] },
          // 中堅の奥の、離れた長いす席
          { from: -10, to: 7, d0: 24, d1: 58, y0: 9, slope: 0.36, colors: [0x5f6f66], bench: true },
          // 右翼の3段
          { from: 34, to: 72, d0: [2, 0.4], d1: 17, slope: 0.36, colors: [0x24483c] },
          { from: 22, to: 74, d0: 16, d1: [29, 30], y0: 12, slope: 0.46, colors: [0x24483c], fascia: 0x2c5a48, open: true, skirt: 12 },
          { from: 22, to: 76, d0: 28, d1: [44, 46], y0: 19.4, slope: 0.5, colors: [0x24483c], fascia: 0x2c5a48, open: true, skirt: 18 },
        ],
        roofs: [{ from: 88, to: 266, d0: [49, 49], d1: [64, 64], y0: 35.4, y1: 34, color: 0xb0b7ba, frame: 0x2c5a48, post: 31 }],
        bands: [{ from: 84, to: 268, d: 33.8, y: 16.8, h: 1, colors: [0x3d2c70, 0x1c1f22, 0x3d2c70], led: true }],
      },
      board: { shape: 'WIDE', color: 0x26342f, lineups: 0x4a3488, width: 37, h: 19.5, deg: -27, back: 32.9, y: 19, truss: 0x23282b },
      scenery: [{ k: 'TOWN', r: 420, yaw: 49, tall: 0.5, near: 260 }],
    },
    ground: {
      dirt: 0xb5703c, turf: 0x4a7a40, mow: mow('COLUMNS', 6, 0.08), foul: { wide: 12.8, pole: 1.8, bend: 26 }, rail: 0x1c4636, dugout: 0x24302b,
      track: { out: 4.8, side: 3.8, back: 4.2, color: 0x9c6a52 },
    },
    build(b) {
      b.avenue(-14, 44, 222);
      const G = 0x2c5a48;
      // 得点板の上の、山の形のふち
      const [bx, , bz] = b.at(-27, 147.4);
      const c = Math.cos(0.471); const s = Math.sin(0.471);
      const peak = [[-19, 0], [-13, 3.2], [-9.4, 1.8], [-2.4, 7.4], [2.6, 3.8], [7, 5.6], [12.6, 1.6], [19, 0]];
      for (let i = 0; i < 7; i++) { const [p, q] = [peak[i], peak[i + 1]]; const at = (x: number, y: number): P3 => [bx + x * c, y, bz - x * s]; b.mesh().quad(at(p[0], 38.4), at(q[0], 38.4), at(q[0], 38.4 + q[1]), at(p[0], 38.4 + p[1]), 0x5b4a86); b.beam(at(p[0], 38.5 + p[1]), at(q[0], 38.5 + q[1]), 0.7, 0xe6e6ea); }
      // 右中間から右翼：経過の画面が入った高い塀
      b.face(9, 41, 1.8, 4.6, 0x14181c, 'PLAIN', -0.1); for (let i = 0; i < 15; i++) b.face(9.5 + i * 2.1, 11.2 + i * 2.1, 2.1, 4.3, [0x2c2350, 0x26364f, 0x3b3f44][i % 3], 'PLAIN', -0.13);
      // 中堅の後ろ：岩、滝、噴水と、山の松の木立
      for (let i = 0; i < 44; i++) { const t = b.rnd(); const [x, , z] = b.at(-5 + 16 * b.rnd(), 129 + 15 * t); b.drum(x, z, 1.7 + 2 * b.rnd(), 1.1 + b.rnd(), 0, 1.6 + 6.4 * t, [0xa08a72, 0x8c7a66, 0xb09a80][i % 3], 7); }
      for (const d of [-2, 2.6, 7.4]) { b.cascade(b.at(d, 128.4, 1.4), b.at(d, 141, 7.6), 1.5, 6); const p = b.at(d + 2, 131, 2.4); b.jet(p, 10); }
      b.grove(-7, 13, 131, 149, 34, [9, 16], { cone: true });
      // 右中間の投球練習場（前後に2つ）
      b.prism([[26, 122], [58, 98], [64, 106], [30, 131]], 0, 0.05, 0x5b8a4a); b.boxAt(48, -119, 34, 3, 4, -0.64, G, { y: 0.4 });
      // 右翼の最上段の屋上テラス
      const p0 = b.ring(48, 47); b.boxAt(p0[0], p0[2], 64, 3, 14, -0.92, 0x8a7a64, { y: 25 }); b.boxAt(p0[0] + 2, p0[2] - 2, 40, 5, 6, -0.92, 0x5b6167, { y: 28, skin: 'GLASS' });
      b.lampRail(205, 227, 51, 50.4, 53.4, { color: G, foot: 38 }); b.lampRail(121, 143, 53, 50.4, 53.4, { color: G, foot: 38 }); b.lampRail(25, 46, 33, 50.4, 53.4, { color: G, foot: 38 }); b.banks([[-92, 81, 14, 50.4, 53.4], [128, 67, 18, 50.4, 53.4]], { color: G, foot: 38, posts: 4 }); b.banks([[-26, 149.4, 11, 47.6, 55]], { color: G, style: 'LATTICE' });
      // 正面の時計塔
      const g = b.against(180, 11); b.boxAt(g[0], g[2], 15, 31, 11, 0, 0xa35a45, { skin: 'MASONRY' }); b.mesh().box([g[0], 31, g[2]], 17, 6, 13, 0, G, 1); b.drum(g[0], g[2] + 6, 2.8, 2.8, 24, 24.1, 0xf4f2e6);
      for (const k of [-1, 1]) { const p = b.against(180 + k * 34, 9); b.boxAt(p[0], p[2], 60, 17, 9, -k * 0.6, 0xa35a45, { skin: 'MASONRY' }); }
      // 線路と、れんがの倉庫街。左奥にロッキー山脈、本塁の後ろに都心
      b.path([[-260, 330], [-120, 170], [-190, -40]], 26, 0x6d655c); b.downtown(-30, 80, 230, 390, 30, [10, 22], [0xa35a45, 0x8f5a48, 0xb7aa94, 0xc9b592]); b.downtown(110, 170, 160, 260, 16, [12, 22], [0xa35a45, 0x8f5a48, 0xb7aa94]);
      b.range(-138, -34, 452, 58, 0x6f86a0, 0xe6edf3); b.range(-142, -30, 436, 26, 0x5f7a74);
      b.far(166, 1500, 46, 218, 46, 0x8f7a68, { skin: 'GRID' }); b.far(172, 1650, 46, 217, 46, 0x7f98a8, { skin: 'GLASS' }); b.far(159, 1600, 44, 212, 44, 0x9a4c3c, { top: 'CROWN' }); b.far(178, 1450, 40, 166, 40, 0xb7c3c9, { skin: 'GLASS' }); b.far(-176, 1200, 38, 99, 38, 0xd3c6a6, { top: 'SPIRE' });
      b.downtown(140, 215, 280, 400, 26, [24, 60], [0xb7aa94, 0x9fb1ba, 0xa98f76]);
    },
  }),
  park({
    id: 'lad', apron: { palms: true, lots: true }, wallUp: 0.2, league: 'NL', name: 'ドジャー・スタジアム', capacity: 56000,
    note: 'Dodger Stadium（ロサンゼルス・ドジャース）。1962年開場。波形の屋根の外野席と、6角形の画面、丘とやしの木。',
    fence: [[-45, 330], [-42, 346.5], [-39, 356], [-35.5, 361.9], [-31.5, 363.2], [-22.5, 367.8], [-11.5, 379.6], [-4.5, 390.7], [0, 394.7], [4.5, 390.7], [11.5, 379.6], [22.5, 367.8], [31.5, 363.2], [35.5, 361.9], [39, 356], [41.5, 348.4], [45, 330]],
    tops: [[-45, 4], [-43, 4], [-42, 8], [42, 8], [43, 4], [45, 4]],
    backstop: 55, wallColor: 0x20468c,
    marks: [[-43.2, '330'], [-16.5, '375'], [0, '395'], [16.5, '375'], [43.2, '330']],
    look: {
      seats: [0xe0b94a], wall: 0xd9d2bd, facade: 'PANEL', ground: 0x87857e, crowd: 0.6,
      ridge: undefined,
      plan: {
        stands: [
          // 1階：黄色
          ...deck([[74, 7], [84, 18], [100, 21], [135, 24], [180, 21], [225, 24], [260, 21], [276, 18], [286, 7]], { d0: 0, slope: 0.22, colors: [0xe3c060] }),
          // ロッジ：薄いだいだい
          ...tier([[76, 14, 27], [100, 21, 35], [135, 24, 38], [180, 21, 35], [225, 24, 38], [260, 21, 35], [284, 14, 27]], { y0: 7.4, slope: 0.4, colors: [0xe2a868], fascia: 0xe9ebea }),
          // リザーブ：青緑
          ...tier([[78, 28, 50], [100, 34, 57], [135, 37, 61], [180, 34, 57], [225, 37, 61], [260, 34, 57], [282, 28, 50]], { y0: 15.4, slope: 0.56, colors: [0x6fb0b4], fascia: 0xe9ebea, open: true, skirt: 8 }),
          // 最上段：空色（本塁の後ろだけ）
          ...tier([[140, 53, 68], [180, 50, 66], [220, 53, 68]], { y0: 29, slope: 0.62, colors: [0x86b4d4], fascia: 0xe9ebea, open: true, skirt: 8 }),
          // 外野の波屋根の下の長いす席
          { from: -58, to: -12, d0: [3, 6], d1: [28, 27], y0: 3.4, slope: 0.36, colors: [0xe3c060] },
          { from: 12, to: 58, d0: [6, 3], d1: [27, 28], y0: 3.4, slope: 0.36, colors: [0xe3c060] },
          { from: -11, to: 11, d0: 3, d1: 18, y0: 0.6, slope: 0.1, colors: [0x2f5f3c], turf: 0x3f6f3c, crowd: 0 },
        ],
        roofs: [{ from: 69, to: 294, d0: 48, d1: 59, y0: 36.6, y1: 34.8, color: 0xf0f1ef, frame: 0xe2e5e4, post: 28 }, { from: -58, to: 58, d0: 17, d1: 25, y0: 12.5, y1: 11.3, color: 0xf0f1ef, frame: 0xe2e5e4, post: 6 }],
        bands: [{ from: 80, to: 280, d: 33.6, y: 13.6, h: 1, colors: [0x20468c, 0x2f62b4, 0x20468c], led: true }],
      },
      board: { shape: 'WIDE', color: 0x20468c, lineups: 0x20468c, width: 22, h: 7, deg: -20.8, back: 26.5, y: 20.5 },
      scenery: [{ k: 'WOODS', from: -180, to: 180, near: 360 }],
    },
    ground: {
      dirt: 0xb0703f, turf: 0x4a7a3a, mow: mow('ARCS', 6, 0.05), foul: { wide: 13, pole: 1.8, bend: 26 }, rail: 0x20468c, dugout: 0x20468c,
      track: { out: 5, side: 3.8, back: 4.4, color: 0xa65a48 },
    },
    build(b) {
      const W = 0xf0f1ef;
      // 外野席の波形（ジグザグ）の屋根
      for (const s of [-1, 1]) {
        const n = 11;
        for (let i = 0; i < n; i++) {
          const [a0, a1] = [12 + ((58 - 12) * i) / n, 12 + ((58 - 12) * (i + 1)) / n];
          const am = (a0 + a1) / 2;
          const e = (a: number, d: number, y: number): P3 => b.ring(s * a, d, y);
          for (const [p, q, yp, yq] of [[a0, am, 12.2, 14], [am, a1, 14, 12.2]] as const) {
            const f = [e(p, 15.6, yp), e(q, 15.6, yq), e(q, 26, yq - 1.4), e(p, 26, yp - 1.4)];
            b.mesh().quad(f[0], f[1], f[2], f[3], W); b.mesh().quad(f[3], f[2], f[1], f[0], 0xdcdedc);
          }
          b.beam(e(a0, 22, 8), e(a0, 22, 11.4), 0.6, W);
        }
      }
      // 六角形の画面の両わきのとがり（左が得点、右が映像）
      // 上下の辺の中央が高く、左右の端が低い縦の辺になる六角形（幅23.7m、中央の高さ11.6m、端7.3m）
      const hex = (deg: number, r: number) => {
        const yaw = (-deg * Math.PI) / 180; const p = b.at(deg, r);
        const at = (x: number, y: number, z = 0): P3 => [p[0] + x * Math.cos(yaw) + z * Math.sin(yaw), y, p[2] - x * Math.sin(yaw) + z * Math.cos(yaw)];
        const fan = (g: number, z: number, color: number) => { const [w, m, e] = [11.85 + g, 5.8 + g, 3.65 + g]; const y = 24; for (const k of [0, 1]) { const [a, c] = k ? [0, w] : [-w, 0]; const [ha, hc] = k ? [m, e] : [e, m]; const q = [at(a, y - ha, z), at(c, y - hc, z), at(c, y + hc, z), at(a, y + ha, z)]; if (z >= 0) b.mesh().quad(q[0], q[1], q[2], q[3], color); else b.mesh().quad(q[1], q[0], q[3], q[2], color); } };
        fan(0.7, 0.25, 0xe9ebea); fan(0.7, -0.6, 0xd4d8d6); fan(0, 0.35, 0x173a7c);
        for (const x of [-7.5, 7.5]) b.beam(at(x, 0, -0.4), at(x, 20, -0.4), 1, W);
        for (const k of [-1, 1]) b.beam(at(k * 12.5, 20, -0.5), at(k * 12.5, 28, -0.5), 0.9, 0xb9bdbb);
        b.screen(deg, r - 0.6, 15.2, 18.6, 1.8, { frame: W, colors: [0x173a7c, 0x2f62b4] });
        // 画面の上の、橙色の丸い看板（図柄なし）
        const o = at(0, 32, 0); b.ball(o[0], 32, o[2], 2, 0xe8742a);
      };
      hex(-20.8, 141.2); hex(21.6, 141.6); b.screen(21.6, 141, 20.5, 22, 7, { frame: 0x173a7c, colors: [0x20468c, 0x2f62b4, 0x20468c] });
      // 投球練習場（両翼）と、中堅の広場
      for (const s of [-1, 1]) { b.prism(([[80, 82], [69, 97], [76, 103], [88, 87]] as [number, number][]).map(([x, n]) => [s * x, n] as [number, number]), 0, 0.05, 0x5b8a4a); }
      b.box(0, 142, 38, 8, 2, 0x1c3a30); b.box(0, 158, 40, 6, 12, 0xd9d2bd, { skin: 'GLASS' }); b.grove(-9, 9, 146, 152, 12, [7, 10]);
      // 最上段の折れ板の屋根と、横長の照明
      b.banks([[-132, 75, 20, 48.8, 52.8], [-94, 84, 25, 48.8, 53.1], [-61, 131, 25, 48.8, 53.1], [63, 133, 25, 48.8, 53.1], [95, 87, 25, 48.8, 53.1], [132, 77, 20, 48.8, 52.8]], { color: W, foot: 34, posts: 4, thick: 0.7 });
      b.banks([[-20.5, 142.5, 27, 48.8, 52.8], [21.5, 143, 27, 48.8, 52.8]], { color: W, posts: 4, thick: 0.6 });
      // やしの木：外野の後ろ、両翼、正面
      for (let i = 0; i < 46; i++) { const p = b.at(-52 + (104 * i) / 45, 172 + (i % 3) * 7); b.palm(p[0], p[2], 17 + b.rnd() * 7); }
      for (let i = 0; i < 40; i++) { const p = b.ring(84 + i * 4.9, 78 + (i % 3) * 7); b.palm(p[0], p[2], 14 + b.rnd() * 6); }
      // すりばちの丘を削った、段々の駐車場
      for (let i = 0; i < 6; i++) { const [f, t] = [i * 60 + 4, i * 60 + 56]; b.ground([b.at(f, 200), b.at(f, 330), b.at((f + t) / 2, 345), b.at(t, 330), b.at(t, 200), b.at((f + t) / 2, 194)].map((v) => [v[0], -v[2]] as [number, number]), 0x77797a, 0.04); }
      for (let i = 0; i < 240; i++) { const a = i * 1.5; if (a % 60 < 6 || a % 60 > 54) continue; const [x, , z] = b.at(a, 208 + 110 * b.rnd()); b.boxAt(x, z, 1.9, 1.4, 4.4, 0.4, [0xd9dbdc, 0x8d1f24, 0x2b4468, 0x33373a, 0xa8adb0][i % 5]); }
      b.grove(-70, 70, 340, 400, 120, [9, 15]); b.grove(90, 270, 340, 400, 90, [9, 15]);
      // 外野の奥の山なみ（手前の丘と、遠いサンガブリエル山地）
      b.range(-74, 80, 420, 30, 0x7a8a5c); b.range(-66, 72, 450, 62, 0x8d8f98, undefined); 
      // 本塁の後ろ遠く：都心の高層ビル
      b.far(172, 2700, 60, 335, 60, 0x9fb4c0, { skin: 'GLASS', top: 'SPIRE' }); b.far(176, 2600, 60, 310, 60, 0xd3cbb8, { top: 'CROWN' }); b.far(-177, 2500, 55, 262, 55, 0x7f8f98, { skin: 'GLASS', top: 'STEP' }); b.far(167, 2500, 55, 224, 55, 0x55646c, { skin: 'GLASS' }); b.far(-172, 2400, 55, 228, 55, 0xb7aa94);
    },
  }),
  park({
    id: 'sd', apron: { palms: true }, wallUp: 0.45, league: 'NL', name: 'ペトコ・パーク', capacity: 39860,
    note: 'Petco Park（サンディエゴ・パドレス）。2004年開場。左翼ポールの代わりになる古いれんがの倉庫と、砂色の外壁。',
    fence: [[-45, 336], [-43, 324.8], [-40, 341.9], [-17, 383.2], [-12, 393.7], [-10.5, 396.3], [-3.5, 390.4], [-2.5, 396], [7.5, 399], [13, 399.6], [17.5, 390.7], [38, 348.4], [41.5, 324.1], [45, 322]],
    tops: [[-45, 4], [-43, 4], [-42, 8], [45, 8]],
    backstop: 52, wallColor: 0x1e3a5c,
    marks: [[-43, '336'], [-16.5, '386'], [0, '396'], [18, '391'], [20.5, '382'], [43, '322']],
    look: {
      seats: [0x26375c], wall: 0xd6c09a, facade: 'PANEL', ground: 0x8f8a7e, crowd: 0.62,
      plan: {
        stands: [
          ...deck([[72, 24], [90, 25], [112, 28], [135, 30], [180, 27], [225, 30], [260, 28], [277, 22]], { d0: 0, slope: 0.26, colors: [0x26375c] }),
          ...tier([[90, 27, 36], [135, 31, 40], [180, 28, 37], [225, 31, 40], [270, 26, 35]], { y0: 10.6, slope: 0.4, colors: [0x26375c], fascia: 0xe9ebea }),
          ...tier([[86, 30, 50], [112, 35, 55], [140, 38, 60], [180, 36, 57], [218, 38, 60]], { y0: 18.6, slope: 0.6, colors: [0x26375c], fascia: 0xe9ebea, open: true, skirt: 18 }),
          ...tier([[226, 37, 58], [250, 35, 55], [272, 27, 46]], { y0: 18.6, slope: 0.6, colors: [0x26375c], fascia: 0xe9ebea, open: true, skirt: 18 }),
          { from: -60, to: -34, d0: 0.4, d1: [22, 22], slope: 0.36, colors: [0x26375c] },
          { from: 28, to: 72, d0: 0.4, d1: [18, 20], slope: 0.34, colors: [0x26375c] },
          { from: 34, to: 74, d0: 17, d1: [33, 35], y0: 11.6, slope: 0.52, colors: [0x26375c], fascia: 0xe9ebea, open: true, skirt: 11 },
        ],
        roofs: [
          { from: 98, to: 216, d0: [48, 51], d1: [60, 63], y0: 35, y1: 34, color: 0xe6e8e8, frame: 0xf0f1ef, post: 30, solar: true },
          { from: 228, to: 262, d0: [49, 44], d1: [61, 56], y0: 35, y1: 34, color: 0xe6e8e8, frame: 0xf0f1ef, post: 30, solar: true },
        ],
        bands: [{ from: 88, to: 270, d: 34.4, y: 16.6, h: 1, colors: [0x4a3524, 0xd9a82e, 0x4a3524], led: true }],
      },
      board: { shape: 'WIDE', color: 0x2a2420, lineups: 0x4a3524, width: 37.7, h: 18.7, deg: -29, back: 20.7, y: 22.7, truss: 0xe4e2d8 },
      scenery: [{ k: 'TOWN', r: 420, yaw: 0, tall: 0.9, near: 250, skip: [[120, 260]] }],
    },
    ground: {
      dirt: 0xb07a58, turf: 0x557f3c, mow: mow('CHECKER', 6, 0.07), foul: { wide: 12.6, pole: 2, bend: 25 }, rail: 0x1e3a5c, dugout: 0x4a3524,
      track: { out: 5, side: 3.8, back: 4.4, color: 0xa06048 },
    },
    net: { top: 7.3 },
    build(b) {
      const S = 0xd6c09a;
      const W = 0xf0f1ef;
      // 左翼の角：4階建ての古いれんがの倉庫。角がそのまま左翼ポール（黄色い縁）
      const [x0, n0] = [-73.2, 71.6];
      const pts: [number, number][] = [[x0, n0], [x0 - 26, n0 + 2], [x0 - 25, n0 + 29], [x0 + 3.6, n0 + 27]];
      b.prism(pts, 0, 24.4, 0xa2583f, { skin: 'MASONRY', top: 0x8f8a7e });
      b.beam([x0, 0, -n0], [x0, 25.4, -n0], 0.7, 0xf2c21c);
      b.beam([x0, 24.8, -n0], [x0 + 3.6, 24.8, -(n0 + 27)], 1.1, 0xc9b592); b.beam([x0 - 26, 24.8, -(n0 + 2)], [x0, 24.8, -n0], 1.1, 0xc9b592);
      for (const y of [8, 14, 20]) b.beam([x0 + 0.7, y, -(n0 + 4)], [x0 + 4, y, -(n0 + 26)], 1.4, 0x3f4a44); 
      for (let i = 0; i < 3; i++) for (let k = 0; k < 8; k++) b.beam([x0 - 24 + k * 3.2, 24.4 + i, -(n0 + 5 + i * 2)], [x0 - 22 + k * 3.2, 24.4 + i, -(n0 + 5 + i * 2)], 0.8, 0x26375c);
      // 中堅：投球練習場（ホーム、ビジター）と、奥の芝の丘の公園
      b.prism([[-38, 118], [-8, 121], [-8, 129], [-41, 127]], 0, 0.05, 0x5b8a4a); b.boxAt(-24, -130, 34, 3.4, 4, 0, S, { y: 0.4 });
      b.box(1, 130, 24, 8.6, 2, 0x24402f); b.box(1, 145, 24, 10, 20, 0x3f4a8a, { skin: 'GLASS' });
      b.prism([[-6, 152], [60, 146], [70, 226], [-10, 232]], 0, 1.4, 0x5f9148); b.grove(-3, 20, 160, 226, 22, [6, 10]);
      b.box(14, 136, 34, 5, 12, 0xb08a6a, { skin: 'GRID' }); b.boxAt(52, -141, 22, 9, 10, -0.4, S, { skin: 'STONE' });
      // 右翼の席の上の画面
      b.screen(33, 149, 28.5, 22, 9, { colors: [0x4a3524, 0xd9a82e, 0x4a3524] });
      // 白い鉄骨の照明塔と、砂色の石の塔
      b.banks([[-123, 63, 12, 48.9, 54], [-103, 67, 15, 54.5, 61.8], [-63, 110, 24, 49, 54], [63, 113, 24, 49, 54], [101, 69, 15, 54.5, 61.8], [123, 64, 12, 48.9, 54]], { color: W, foot: 20, posts: 4, thick: 0.7 });
      b.banks([[-26, 130, 12, 52, 60.4], [37, 147, 15, 49.4, 56.4]], { color: W, style: 'LATTICE' });
      for (const d of [86, 122, 222, 238]) { const p = b.ring(d, 64); b.boxAt(p[0], p[2], 13, 33, 13, Math.atan2(-p[0], -45 - p[2]), S, { skin: 'STONE' }); }
      for (const s of [-1, 1]) { const p = b.against(180 + s * 30, 12); b.boxAt(p[0], p[2], 60, 18, 12, b.yawOf(p), S, { skin: 'STONE' }); }
      // やしとジャカランダ
      for (let i = 0; i < 34; i++) { const p = b.ring(100 + i * 5, 84 + (i % 2) * 8); b.palm(p[0], p[2], 13 + b.rnd() * 5); } for (let i = 0; i < 12; i++) { const p = b.at(-16 + i * 3.4, 152 + (i % 2) * 5); b.palm(p[0], p[2], 13); }
      // まわりの高層の集合住宅とホテル（左と正面が都心）
      b.box(-34, 196, 40, 44, 34, 0xc9b592, { skin: 'GRID' }); b.box(-22, 214, 34, 72, 30, 0xb7c3c9, { skin: 'GLASS' }); b.box(-47, 206, 38, 60, 34, 0xd3cfc4, { skin: 'GRID' }); b.box(26, 220, 40, 66, 32, 0xc4a890, { skin: 'GRID' }); b.box(39, 226, 36, 74, 30, 0x9fb1ba, { skin: 'GLASS' }); b.box(4, 262, 44, 52, 30, 0xd6c09a, { skin: 'GRID' }); b.box(-9, 270, 36, 80, 30, 0xa9b9c2, { skin: 'GLASS' });
      b.downtown(-88, 64, 270, 400, 54, [30, 92], [0xc9b592, 0xb7c3c9, 0xd3cfc4, 0xa35a45, 0x9fb1ba]);
      b.far(-66, 1200, 46, 152, 46, 0xb7a58c, { top: 'SPIRE' }); b.far(-74, 1300, 46, 150, 46, 0x5b6f7c, { skin: 'GLASS', top: 'STEP' }); b.far(-58, 1100, 44, 145, 44, 0x8fa4b0, { skin: 'GLASS' });
      b.box(-112, 235, 34, 118, 30, 0xb7c3c9, { skin: 'GLASS', turn: 30 }); b.box(-124, 240, 34, 118, 30, 0xb7c3c9, { skin: 'GLASS', turn: 30 });
      // 本塁の後ろ：線路と会議場、湾
      b.path([[-330, -20], [-100, -130], [60, -160], [330, -260]], 14, 0x6d655c); b.boxAt(-60, 235, 190, 20, 50, 0.35, 0xe4e6e4, { skin: 'GRID' });
      b.ground([[-430, -160], [-160, -270], [160, -330], [420, -330], [300, -440], [-260, -440]], 0x4f7f96, 0.04);
    },
  }),
  park({
    id: 'ora', apron: { from: 128, to: 262, palms: true }, league: 'NL', name: 'オラクル・パーク', capacity: 41331,
    note: 'Oracle Park（サンフランシスコ・ジャイアンツ）。2000年開場。右翼の高いれんがの塀のすぐ外がマッコビー湾。',
    fence: [[-45, 339], [-41, 350.7], [-9.5, 396.8], [18.5, 412.7], [19, 414], [26.5, 366.5], [29.5, 365.5], [45, 309]],
    tops: [[-45, 8], [-15, 8], [-14, 7], [8, 7], [9, 10], [14, 10], [15, 20], [24, 20], [25, 24], [45, 24]],
    backstop: 48, wallColor: 0x1d4035,
    marks: [[-42.5, '339'], [-23, '364'], [-9.5, '399'], [0, '391'], [19, '415'], [27, '365'], [43, '309']],
    look: {
      seats: [0x2a5044], wall: K.brick, facade: 'ROMAN', ground: 0x8b8c88, crowd: 0.66,
      backstop: { h: 1.2, windows: 'NONE', pad: false, color: 0x8a4b3a, seen: true },
      ridge: { from: -50, to: 70, h: [9, 24] },
      plan: {
        stands: [
          ...deck([[84, 15], [98, 25], [130, 27], [180, 27], [230, 27], [262, 26], [284, 22]], { d0: 0, slope: 0.27, colors: [0x2a5044] }),
          // 中2階（クラブ席）
          ...tier([[100, 28, 34], [130, 29, 35], [230, 29, 35], [262, 28, 34], [286, 25, 31]], { y0: 12.4, slope: 0.42, colors: [0x2a5044], fascia: 0x2f3b3b }),
          // 上段
          ...tier([[102, 31, 45], [130, 32, 49], [230, 32, 50], [262, 31, 48], [284, 28, 43]], { y0: 18.6, slope: 0.6, colors: [0x2a5044], fascia: 0xcfd3d0, open: true, skirt: 18 }),
          // 左翼の外野席
          ...deck([[-76, 20], [-60, 27], [-45, 33], [-28, 37]], { d0: 0, slope: 0.26, colors: [0x2a5044] }),
          // 中堅：投球練習場の上の段々のテラス
          { from: -28, to: -17, d0: 7, d1: 27, y0: 3.6, slope: 0.32, colors: [0x2a5044] },
          { from: -17, to: 4, d0: 9, d1: 20, y0: 2.6, slope: 0.21, colors: [0x1f3d34], dark: true },
          { from: 4, to: 22, d0: 8, d1: 26, y0: 3.4, slope: 0.32, colors: [0x2a5044] },
          // 右翼の塀の上の通路の3列
          { from: 36, to: 80, d0: 0.4, d1: 4.2, slope: 0.5, colors: [0x2a5044] },
        ],
        roofs: [{ from: 106, to: 280, d0: [41, 40], d1: [49, 47], y0: 32, y1: 31, color: 0x5f7f7c, frame: 0x8c9a98, post: 27 }],
        bands: [{ from: 100, to: 284, d: 28.6, y: 11, h: 0.9, colors: [0x15305c, 0x1a3a30], led: true }],
      },
      board: { shape: 'WIDE', color: 0x23282b, lineups: 0x8a4a1c, width: 46.7, h: 21.6, deg: -1, back: 32.9, y: 20, foot: { w: 50, color: 0x34403d } },
      scenery: [{ k: 'TOWN', r: 420, yaw: 40, tall: 0.6, near: 210, skip: [[-60, 150]] }],
    },
    ground: {
      dirt: 0xa8694a, turf: 0x4d8a48, mow: mow('CHECKER', 6, 0.07), foul: { wide: 11.6, pole: 2.2, bend: 24 }, rail: 0x1d4035, dugout: 0x24302b,
      track: { out: 5.2, side: 3.8, back: 4, color: 0xa96148 }, pole: 0xe06a28,
    },
    net: { reach: 60 },
    build(b) {
      b.backFace(180, 0, 1.2, 0xa05a45, 'BRICK');
      // 右翼：れんがの高い塀と、緑の緩衝材、手動の得点板、のぞき窓のアーチ
      b.face(15.2, 45, 0, 'TOP', 0xb06a50, 'BRICK', -0.06);
      b.face(15.2, 45, 0, 2.4, 0x1d4035, 'PLAIN', -0.1);
      b.face(28, 41, 2.7, 6.2, 0x1b3a31, 'PLAIN', -0.12);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) b.face(28.4 + i * 1.04, 29.2 + i * 1.04, 3 + r * 1.05, 3.8 + r * 1.05, 0x2f5a4c, 'PLAIN', -0.16);
      for (const d of [17.5, 20, 22.5, 25]) b.face(d, d + 1.2, 0, 2.6, 0x3f4a4a, 'PLAIN', -0.14);
      // 塀の上の4本の噴水の柱
      for (const d of [17, 20.3, 23.6, 27]) { const [x, , z] = b.at(d, 129.5); b.boxAt(x, z, 1.6, 4.4, 1.6, 0, 0xb06a50, { y: 6, skin: 'BRICK' }); b.ball(x, 11.2, z, 0.6, 0xdfe4e4); }
      // 中堅と右中間の、塀の外の投球練習場
      b.prism([[-34, 122], [48, 122], [44, 130], [-31, 130]], 0, 0.05, 0x5b8a4a);
      for (const x of [-24, -18, 24, 30]) b.prism([[x, 122.5], [x + 2.4, 122.5], [x + 2.4, 129], [x, 129]], 0.05, 0.1, 0xa8694a);
      // 大きな画面の両わきの塔と、上の輪郭
      for (const s of [-1, 1]) b.box(s * 10, 154, 8, 46, 5, 0x55615f, { skin: 'TRUSS' });
      b.box(-1, 153, 50, 1.4, 4, 0xdfe3e2, { y: 43.4 });
      // 塔の前の面（文字なし）、画面の上の時計と丸い看板
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.box(-0.2 + s * 9.9, 151.2, 6.4, 5, 0.4, [0x24507e, 0xb8402c, 0x2a3034, 0xd8d5c8][(i + (s > 0 ? 2 : 0)) % 4], { y: 20 + i * 5.6 });
      { const { at } = b.onBoard(); for (const [x, r, c] of [[0, 3, 0xf2f0e4], [-10, 1.9, 0x2f6fb0], [10, 1.9, 0xe07a34]] as const) for (let i = 0; i < 24; i++) { const [u, v] = [(i / 24) * Math.PI * 2, ((i + 1) / 24) * Math.PI * 2]; const o = at(x, 47, 1); b.mesh().quad(o, at(x + Math.cos(u) * r, 47 + Math.sin(u) * r, 1), at(x + Math.cos(v) * r, 47 + Math.sin(v) * r, 1), o, c); b.beam(at(x + Math.cos(u) * r, 47 + Math.sin(u) * r, 0.8), at(x + Math.cos(v) * r, 47 + Math.sin(v) * r, 0.8), 0.4, 0x23282b); } b.beam(at(0, 47, 1.2), at(0, 49.3, 1.2), 0.3, 0x20282a); b.beam(at(0, 47, 1.2), at(1.5, 47.7, 1.2), 0.3, 0x20282a); for (let i = 0; i < 9; i++) { const x = (i - 4) * 5; b.beam(at(x, 45, -1), at(x, 52, -1), 0.15, 0xdfe3e2); } }
      // 左翼席の奥：滑り台の入った大きなびんと、4本指の古いグラブ
      const [bx, , bz] = b.at(-34, 158);
      b.prism([[-92, 108], [-58, 160], [-46, 152], [-78, 98]], 0, 3, 0xb0423a);
      // びんは底を左に、口を右上へ向けて斜めに寝ている
      const TILT = (34 * Math.PI) / 180;
      const spin = (s: number, r: number, k: number): P3 => { const a = (k / 14) * Math.PI * 2; const h = r * Math.cos(a); return [bx + s * Math.cos(TILT) - h * Math.sin(TILT), 15 + s * Math.sin(TILT) + h * Math.cos(TILT), bz + r * Math.sin(a)]; };
      // 緑の鋼の骨組みの筒で、まん中に赤い帯が巻いてある（文字なし）
      const neck: [number, number][] = [[-10, 4.2], [-6, 4.5], [-2.6, 4.1], [1, 4.1], [6.4, 3.5], [10, 2.2], [13, 1.5], [15.6, 1.4], [16.4, 1.75]];
      for (let i = 1; i < neck.length; i++) {
        const [[s0, r0], [s1, r1]] = [neck[i - 1], neck[i]];
        const band = i === 4;
        for (let k = 0; k < 14; k++) {
          b.mesh().quad(spin(s0, r0 * (band ? 1.03 : 0.8), k), spin(s1, r1 * (band ? 1.03 : 0.8), k), spin(s1, r1 * (band ? 1.03 : 0.8), k + 1), spin(s0, r0 * (band ? 1.03 : 0.8), k + 1), band ? 0xc2392f : 0x1f4d3a);
          if (!band) b.beam(spin(s0, r0, k), spin(s1, r1, k), 0.34, 0x3f8f69);
          b.beam(spin(s1, r1, k), spin(s1, r1, k + 1), 0.42, 0x357a5a); if (!band && i < 6) { const m = (r0 + r1) / 2; b.beam(spin((s0 + s1) / 2, m, k), spin((s0 + s1) / 2, m, k + 1), 0.24, 0x3f8f69); }
        }
      }
      for (let k = 0; k < 14; k++) b.mesh().quad(spin(-10, 0, k), spin(-10, 4.2, k), spin(-10, 4.2, k + 1), spin(-10, 0, k), 0x2f6b50);
      for (const [d, r] of [[-41, 166], [-38.5, 170], [-31, 171], [-28.5, 169], [-22, 167], [-20, 170], [-18, 166]] as const) { const p = b.at(d, r); b.palm(p[0], p[2], 19 + 3 * b.rnd()); }
      for (const k of [-4, 5]) b.beam([bx + k, 2, bz], [bx + k, 13 + k * 0.6, bz], 1.2, 0x8b9294);
      b.beam([bx - 6, 11, bz + 3], [bx - 13, 3, bz + 9], 1.6, 0xdadedc);
      const [gx, , gz] = b.at(-25.5, 158);
      // 指どうしはほとんどくっつき、先が少し内へ曲がる。親指とのあいだに網の革
      b.ball(gx, 14.4, gz, 5, 0x9a6238, 0.95); b.ball(gx - 0.6, 14.6, gz + 2.6, 3.2, 0x7a4a2a, 0.95);
      for (const [k, top] of [[-3, 20.6], [-0.8, 21.8], [1.5, 21.4], [3.7, 20]] as const) { b.beam([gx + k, 15, gz], [gx + k * 1.12, top, gz + 0.9], 2.5, 0x9a6238); b.ball(gx + k * 1.12, top, gz + 0.9, 1.3, 0x9a6238); }
      b.beam([gx - 5.6, 16.4, gz + 0.4], [gx - 3.2, 18, gz + 0.4], 2.2, 0x7a4a2a);
      b.beam([gx - 3.6, 13, gz], [gx - 6.8, 18, gz + 0.8], 2.8, 0x9a6238); b.ball(gx - 6.8, 18, gz + 0.8, 1.45, 0x9a6238);
      b.boxAt(gx, gz, 8, 10.5, 5, 0, 0x5b5f60);
      // 照明塔：細い白い柱に横長の灯
      b.lampRail(209, 229, 53, 51.7, 56.4, { color: 0xc9cfce, foot: 37, thick: 0.7 }); b.lampRail(242, 268, 53, 51.7, 56.4, { color: 0xc9cfce, foot: 37, thick: 0.7 }); b.lampRail(121, 146, 54, 51.7, 56.4, { color: 0xc9cfce, foot: 37, thick: 0.7 }); b.banks([[-11, 153, 9, 47, 55.4], [9, 154, 9, 47, 55.4]], { color: 0xc9cfce, posts: 2 });
      // 海：右翼のすぐ外の入り江から、中堅の奥の湾まで
      const W = 0x3c6f7f;
      b.ground([[38, 196], [66, 130], [111, 24], [150, -66], [330, -20], [420, 60], [410, 170], [330, 300], [190, 400], [20, 430], [-60, 420], [-40, 260], [22, 246]], W, 0.04);
      b.ground([[150, -66], [168, -104], [330, -70], [330, -20]], W, 0.04);
      b.path([[36, 197], [109, 25], [150, -70]], 5, 0xb9b7ae, 0.08);
      for (let t = 0; t < 1; t += 0.07) b.beam([38 + 73 * t, 0, -(196 - 172 * t)], [38 + 73 * t, 1.4, -(196 - 172 * t)], 0.35, 0x8b8f8d);
      // 小舟とカヤック、渡し船の桟橋
      for (const [x, n] of [[96, 88], [104, 70], [116, 60], [120, 84], [92, 112], [138, 40]]) b.boxAt(x, -n, 5.5, 0.8, 1.5, b.rnd() * 3, [0xe9ecea, 0xd9742e, 0xd9b03a][Math.floor(b.rnd() * 3)]);
      b.boxAt(88, -170, 40, 0.8, 6, 0.9, 0x9a9b94); b.boxAt(100, -200, 34, 5, 9, 0.9, 0xeef0ef); b.boxAt(100, -200, 22, 3, 7, 0.9, 0x2f6f8f, { y: 5 });
      // ヨットの並ぶ港
      for (let i = 0; i < 44; i++) { const [x, n] = [-58 + (i % 11) * 9, 262 + Math.floor(i / 11) * 20]; b.boxAt(x, -n, 2.4, 1.2, 8, 0, 0xf0f2f1); b.beam([x, 1, -n], [x, 13, -n], 0.16, 0xe6e9e8); }
      // 対岸の新しい街
      for (const [d, r, w, h, c] of [[62, 330, 46, 46, 0xb9bfc0], [70, 300, 40, 66, 0x9fb3bd], [79, 290, 52, 40, 0xc7b79f], [88, 300, 48, 52, 0xa9adb0], [54, 400, 50, 34, 0xb4a48f]] as const) b.tower(d, r, w, h, 34, c, { skin: r % 20 ? 'GLASS' : 'GRID' });
      // 湾にかかる2段のつり橋（左翼の向こう）
      const br = (t: number): [number, number] => [-330 + 330 * t, 280 + 130 * t];
      for (const t of [0.25, 0.5, 0.75]) { const [x, n] = br(t); b.boxAt(x, -n, 3, 62, 6, -0.37, 0x9aa5ab); }
      for (let i = 0; i < 20; i++) {
        const [[x0, n0], [x1, n1]] = [br(i / 20), br((i + 1) / 20)];
        b.beam([x0, 22, -n0], [x1, 22, -n1], 2.6, 0x8d989e); b.beam([x0, 26, -n0], [x1, 26, -n1], 1.4, 0x8d989e);
        const sag = (t: number) => 28 + 32 * (2 * Math.abs(((t * 4) % 1) - 0.5)) ** 2;
        b.beam([x0, sag(i / 20), -n0], [x1, sag((i + 1) / 20), -n1], 0.6, 0x9aa5ab);
        b.beam([x0, 26, -n0], [x0, sag(i / 20), -n0], 0.16, 0x9aa5ab);
      }
      // 三塁側の後ろ：都心の高層ビル
      b.far(-117, 1420, 55, 326, 55, 0xb4c3cb, { skin: 'GLASS', top: 'SPIRE' });
      b.far(-110, 1500, 45, 245, 45, 0x93a7b3, { skin: 'GLASS' });
      b.far(-124, 1500, 45, 197, 45, 0xb7a99a);
      b.far(-104, 1300, 40, 200, 40, 0x8596a1, { skin: 'GLASS', top: 'STEP' });
      b.far(-122, 2100, 50, 260, 50, 0xe2e2dc, { top: 'SPIRE' });
      b.downtown(-150, -84, 190, 385, 34, [18, 60], [0xb9a690, 0xa7b2b8, 0xc9c5bb, 0x9b7462, 0x8fa0aa]);
      b.downtown(110, 200, 190, 380, 26, [14, 34], [0xb9a690, 0xa77b66, 0xc9c5bb]);
      // 正面の広場の時計塔とやしの木、れんがの角塔
      for (const s of [-1, 1]) { const p = b.against(180 + s * 9, 11); b.boxAt(p[0], p[2], 11, 27, 11, 0, 0xa35a45, { skin: 'BRICK' }); b.mesh().box([p[0], 27, p[2]], 12.5, 7, 12.5, 0, 0x3f6e63, 1); }
      for (let i = 0; i < 24; i++) { const p = b.ring(150 + i * 2.6, 68 + (i % 2) * 9); b.palm(p[0], p[2], 12 + b.rnd() * 3); }
      for (let i = 0; i < 20; i++) b.palm(-60 + (i % 10) * 9, -(188 + Math.floor(i / 10) * 14 + b.rnd() * 5), 11);
      b.path([[-190, 210], [-140, 40], [-80, -70], [20, -130]], 26, 0x74777a);
    },
  }),
];
