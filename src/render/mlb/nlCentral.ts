import type { P3 } from '../meshKit';
import { deck, measured, mow, park, tier, type MlbPark } from './kit';

/** ミルウォーキーの外野から内野へ続く中段。屋根が開いていた時の測量で見えた所。92〜106度は屋根の下なので、両端をつないだ推定 */
const MIL_LOGE_RIGHT = [
  [30, 7.5, 13, 8, 10], [35, 6.7, 15, 8.1, 11.6], [40, 5.4, 15.9, 8.2, 12.2], [45, 5.8, 15.9, 8.2, 12.4], [50, 6.4, 16, 8.2, 12.1], [55, 7.2, 16.7, 8.1, 12.1],
  [62, 7.8, 17.7, 8, 12.2], [68, 7, 16.5, 8.1, 11.8], [74, 3.5, 13, 8.2, 11.8], [80, 0.6, 9, 8.3, 11.5], [87, 1.5, 11.2, 8, 11], [92, 5.7, 15, 7.8, 11.5], [99, 15.5, 26, 8.6, 12.9], [106, 26, 37, 9.6, 14.2],
];
const MIL_LOGE_LEFT = [[-73, 5.2, 13, 7.8, 10.6], [-67, 8.6, 17.2, 7.8, 10.9], [-58, 8.7, 18.2, 7.8, 11.1], [-52, 8.3, 17.7, 7.7, 10.8], [-45, 6.5, 14.5, 7.7, 10.2], [-40, 9, 14, 9, 10.8], [-34, 8.2, 12.2, 9.1, 10.5]];

export const NL_CENTRAL: MlbPark[] = [
  park({
    id: 'wri', wallUp: 0.3, league: 'NL', name: 'リグレー・フィールド', capacity: 41649,
    note: 'Wrigley Field（シカゴ・カブス）。1914年開場。つたのからまるれんがの塀と、手動の得点板、外の家の屋上席。',
    fence: [[-45, 355], [-31, 357.6], [-29, 351.7], [-8, 381.9], [-2.5, 393.4], [3, 399.6], [8.5, 397], [14, 387.5], [29.5, 346.5], [31, 348.1], [32.5, 361.5], [45, 353]],
    tops: [[-45, 15], [-40, 15], [-38, 11.5], [38, 11.5], [40, 15], [45, 15]],
    backstop: 55, wallColor: 0x7a4a38,
    marks: [[-43, '355'], [-15, '368'], [1.5, '400'], [20.5, '368'], [43, '353']],
    look: {
      seats: [0x2c5a45], wall: 0xd9d6ca, facade: 'DECKS', ground: 0x83827c, crowd: 0.7,
      backstop: { h: 1.25, windows: 'NONE', pad: false, color: 0x8a4b3a, seen: true },
      plan: {
        stands: [
          ...deck([[80, 13], [92, 21], [106, 26], [150, 27], [180, 26], [210, 27], [254, 26], [268, 21], [280, 13]], { d0: 0, slope: 0.21, colors: [0x2c5a45] }),
          // 柱の並ぶ1階の奥の席
          ...tier([[92, 24, 33], [106, 28, 40], [150, 28, 40], [210, 28, 40], [254, 28, 40], [268, 24, 33]], { y0: 7.4, slope: 0.3, colors: [0x2c5a45], fascia: 0x3a6a54 }),
          // 2階席
          ...tier([[95, 25, 41], [112, 24, 46], [150, 24, 47], [210, 24, 47], [248, 24, 46], [265, 25, 41]], { y0: 14.6, slope: 0.44, colors: [0x2c5a45], fascia: 0x2c5a45, open: true, skirt: 14 }),
          // 外野の長いす席
          ...deck([[-72, 9], [-55, 15], [-35, 19], [-13, 22]], { d0: 0, slope: 0.4, colors: [0x35664f], bench: true }),
          ...deck([[13, 22], [35, 19], [55, 14], [70, 9]], { d0: 0, slope: 0.4, colors: [0x35664f], bench: true }),
          { from: -13, to: 13, d0: 8, d1: 33, y0: 7.4, slope: 0.42, colors: [0x35664f], bench: true },
          { from: -13, to: 13, d0: 0.5, d1: 8, slope: 0.3, colors: [0x2b4c33], dark: true },
        ],
        roofs: [{ from: 88, to: 266, d0: [22.5, 20.5], d1: [34, 31], y0: 26.5, y1: 28.8, color: 0x5d6468, frame: 0x35664f, post: 15 }, { from: 88, to: 266, d0: [34, 31], d1: [43.5, 40], y0: 28.8, y1: 26.5, color: 0x5d6468, frame: 0x35664f }],
        bands: [{ from: 96, to: 264, d: 23.7, y: 14.4, h: 0.8, colors: [0x15305c, 0x1c4276], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1f4a38, width: 22.9, h: 8.2, deg: 7.5, back: 23.1, y: 18.9, foot: { w: 13, color: 0x2c5a45 } },
      scenery: [{ k: 'TOWN', r: 430, yaw: 53, tall: 0.3, near: 185 }],
    },
    face: 'WRIGLEY',
    ground: {
      dirt: 0xb58a63, turf: 0x4f8a3a, mow: mow('CHECKER', 6, 0.07), foul: { wide: 10.6, pole: 2, bend: 22 }, rail: 0x35664f, dugout: 0x2c5a45,
      track: { out: 4.4, side: 2.6, back: 3.6, color: 0xb08c68 },
    },
    net: { reach: 55 },
    build(b) {
      // れんがの塀と、その上をおおうつた。塀の上に張り出す網かご
      b.face(-45, 45, 0, 'TOP', 0xa05a45, 'BRICK', -0.06);
      for (const [a, c] of [[-44, -30.6], [-29.8, -13], [-12.2, 9], [9.8, 27], [27.8, 44]]) b.face(a, c, 0.25, 'TOP', 0x5f8f45, 'IVY', -0.16);
      for (const d of [-30.2, -12.6, 9.4, 27.4]) b.face(d - 0.45, d + 0.45, 0, 2.7, 0x2c5a45, 'PLAIN', -0.12);
      b.backFace(180, 0, 1.25, 0xa05a45, 'BRICK');
      for (const s of [-1, 1] as const) b.sideFace(s, 11, 70, 0, 1.3, 0xa05a45, 'BRICK');
      b.along(-66, 66, 0.1, 90, (p, q) => {
        const top = 3.6;
        const o = (v: P3, k: number): P3 => [v[0] - (v[0] / Math.hypot(v[0], v[2])) * k, top + k * 0.7, v[2] - (v[2] / Math.hypot(v[0], v[2])) * k];
        b.beam(o(p, 0), o(p, 1.1), 0.05, 0x7a8a80);
        b.beam(o(p, 1.1), o(q, 1.1), 0.06, 0x7a8a80);
        b.beam(o(p, 0.55), o(q, 0.55), 0.04, 0x7a8a80);
      });
      // 得点板の上の時計と、旗のならぶ柱
      const [cx, , cz] = b.at(7.5, 143.4);
      b.box(7.5, 143.4, 4.4, 4.2, 1.4, 0x1f4a38, { y: 27.6 });
      b.livePlane([cx, 27.9, cz + 0.9], -0.13, 3.6, 3.6, (c, H) => {
        c.fillStyle = '#1f4a38'; c.fillRect(0, 0, 1024, H);
        c.fillStyle = '#f3f2e6'; c.beginPath(); c.arc(512, H / 2, 480, 0, 7); c.fill();
        c.strokeStyle = '#1d2321';
        for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; c.lineWidth = 34; c.beginPath(); c.moveTo(512 + Math.sin(a) * 380, H / 2 - Math.cos(a) * 380); c.lineTo(512 + Math.sin(a) * 450, H / 2 - Math.cos(a) * 450); c.stroke(); }
        for (const [a, l, w] of [[0.65, 260, 50], [1.25, 380, 34]]) { c.lineWidth = w; c.beginPath(); c.moveTo(512, H / 2); c.lineTo(512 + Math.sin(a) * l, H / 2 - Math.cos(a) * l); c.stroke(); }
      });
      b.beam([cx, 31.6, cz], [cx, 42, cz], 0.3, 0xdfe2e0);
      for (const y of [33.6, 36, 38.4]) { b.beam([cx - 6, y, cz], [cx + 6, y, cz], 0.12, 0xdfe2e0); for (const x of [-5, -3, 2, 4]) b.wall([cx + x, cz], [cx + x + 1.7, cz], y + 0.1, y + 1.1, [0x2a5cad, 0xb03038, 0xe6e6e2][(x + y + 20) % 3]); }
      // 2枚の映像装置
      b.screen(-20, 124, 15.8, 29, 12.8, { frame: 0x2c5a45, colors: [0x15305c, 0x1c4d92, 0x15305c] });
      b.screen(31, 124, 15.8, 17.4, 12.8, { frame: 0x2c5a45, colors: [0x1c4d92, 0x15305c] });
      for (const [d, r, w] of [[-20, 124.6, 26], [31, 124.6, 14]] as const) for (const k of [-0.4, 0, 0.4]) { const a = d + ((w * k) / r) * 57.3; b.beam(b.at(a, r), b.at(a, r, 16), 0.8, 0x2c5a45); }
      // 屋根の上の照明（両側に3つずつ）
      b.banks([[-113, 48, 18, 33.8, 39.9], [-80, 68, 30, 33.8, 39.9], [-62, 100, 30, 33.8, 39.9], [68, 93, 30, 33.8, 39.9], [91, 64, 27, 33.8, 39.9], [118, 52, 18, 33.8, 39.9]], { color: 0xc9d2cc, foot: 28, posts: 6, thick: 0.4 });
      // 湖ぞいの高層住宅
      for (const [d, r, w, h, c] of [[4, 1500, 60, 120, 0xb7b9b6], [11, 1350, 56, 118, 0xc9c5bb], [16, 1380, 56, 122, 0xa9adae], [22, 1300, 60, 112, 0xb7a994], [28, 1350, 60, 110, 0xc4c6c3], [36, 1250, 50, 96, 0x9a8f84], [44, 1300, 54, 104, 0xb9bcbc], [-9, 1700, 56, 116, 0xb0a596]] as const) b.far(d, r, w, h, 40, c, { skin: 'GRID' });
      // 通りの向こうの3〜4階建ての家と、その屋上のひな壇の席
      const row = (x0: number, n0: number, x1: number, n1: number, count: number) => {
        const yaw = Math.atan2(n1 - n0, x1 - x0);
        for (let i = 0; i < count; i++) {
          const t = (i + 0.5) / count;
          const [x, n] = [x0 + (x1 - x0) * t, n0 + (n1 - n0) * t];
          const w = Math.hypot(x1 - x0, n1 - n0) / count - 0.8;
          const h = 11.5 + b.rnd() * 3;
          b.boxAt(x, -n, w, h, 20, yaw, [0x9a5a45, 0xb58a6a, 0x8a4f40, 0xc9b79a, 0x7b5a4c, 0xa9a197][Math.floor(b.rnd() * 6)], { skin: 'MASONRY' });
          const side = n0 + x0 > 0 ? 1 : 1;
          const [ox, on] = [-Math.sin(yaw) * side, Math.cos(yaw) * side];
          if (i % 5 !== 4) for (let k = 0; k < 6; k++) b.boxAt(x + ox * (k * 1.3 - 5), -(n + on * (k * 1.3 - 5)), w * 0.86, 0.5, 1.2, yaw, [0x35664f, 0x2a4f8e, 0x8d9296][i % 3], { y: h + 0.8 + k * 0.85 });
        }
      };
      row(-128, 107, -26, 172, 9);
      row(38, 172, 128, 96, 9);
      // 右翼の裏の高架鉄道
      b.path([[70, 330], [250, 60]], 11, 0x77736b, 7.2);
      for (let t = 0; t <= 1; t += 0.06) b.beam([70 + 180 * t, 0, -(330 - 270 * t)], [70 + 180 * t, 7.2, -(330 - 270 * t)], 1.1, 0x6a6e70);
      for (let i = 0; i < 6; i++) { const t = 0.3 + i * 0.05; b.boxAt(70 + 180 * t, -(330 - 270 * t), 14.4, 3.5, 3, Math.atan2(-270, 180), 0xc3c9cc, { y: 7.6 }); }
      // 正面の角：赤い看板（文字なし）、三塁側の公園と白いホテル
      const [gx, , gz] = b.ring(180, 52);
      b.boxAt(gx, gz, 13, 5.5, 1, 0, 0xb3262b, { y: 7 });
      b.boxAt(gx, gz + 0.6, 10.5, 2.6, 0.3, 0, 0xf1ede2, { y: 8.4 });
      b.box(-128, 128, 50, 26, 40, 0xe0ddd4, { skin: 'GRID', turn: 10 });
      b.ground([[-150, -20], [-118, -62], [-84, -36], [-118, 12]], 0x5f9148);
      b.grove(-135, -60, 125, 185, 16, [7, 11]);
      b.grove(-60, 60, 178, 330, 60, [8, 14]);
      b.grove(80, 180, 120, 330, 50, [8, 13]);
      // 南の都心（本塁の後ろ遠く）
      b.far(118, 8600, 70, 442, 70, 0x2e3337, { top: 'STEP' });
      b.far(113, 7700, 50, 344, 40, 0x3a4045, { skin: 'GRID' });
      b.far(116, 8300, 60, 423, 50, 0x8fa9b8, { skin: 'GLASS', top: 'STEP' });
      b.far(111, 8000, 60, 346, 60, 0xd9d9d3);
    },
  }),
  park({
    id: 'cin', league: 'NL', name: 'グレートアメリカン・ボールパーク', capacity: 43500,
    note: 'Great American Ball Park（シンシナティ・レッズ）。2003年開場。右中間の外輪船の2本の煙突と、オハイオ川。',
    fence: [[-45, 328], [-42, 336.9], [-15, 386.2], [0, 403.5], [5.5, 394], [10.5, 384.5], [16, 374], [22, 362.9], [34, 342.8], [43, 330.4], [45, 325]],
    tops: [[-45, 12], [-22, 12], [-20, 8], [45, 8]],
    backstop: 52, wallColor: 0x23272b,
    marks: [[-42.5, '328'], [-17.5, '379'], [0, '404'], [19, '370'], [42.5, '325']],
    look: {
      seats: [0xa62b30], wall: 0xb9a68e, facade: 'FRAME', ground: 0x868a88, crowd: 0.52,
      plan: {
        stands: [
          ...deck([[80, 26], [100, 28], [135, 31], [180, 28], [225, 31], [262, 29], [280, 24]], { d0: 0, slope: 0.26, colors: [0xa62b30] }),
          ...tier([[92, 28, 36], [135, 32, 40], [180, 29, 37], [214, 32, 40]], { y0: 11.4, slope: 0.4, colors: [0xa62b30], fascia: 0xe6e6e2 }),
          ...tier([[86, 31, 50], [110, 34, 54], [180, 33, 54], [213, 36, 57]], { y0: 18.8, slope: 0.6, colors: [0xa62b30], fascia: 0xe6e6e2, open: true, skirt: 18 }),
          // 三塁側の上段は、幅10mの切れ目の向こうに続く
          ...tier([[223, 34, 56], [250, 33, 55], [272, 30, 49]], { y0: 15.4, slope: 0.6, colors: [0xa62b30], fascia: 0xe6e6e2, open: true, skirt: 15 }),
          { from: -74, to: -40, d0: 0.4, d1: [17, 18], slope: 0.34, colors: [0xa62b30] },
          { from: 34, to: 76, d0: 0.4, d1: [27, 28], slope: 0.32, colors: [0xa62b30] },
        ],
        roofs: [
          { from: 90, to: 214, d0: [44, 47], d1: [56, 60], y0: 34.4, y1: 33.4, color: 0xf0f1ef, frame: 0xe6e8e8, post: 30 },
          { from: 223, to: 270, d0: [46, 41], d1: [59, 54], y0: 31.4, y1: 30.4, color: 0xf0f1ef, frame: 0xe6e8e8, post: 27 },
          { from: 40, to: 72, d0: 27, d1: 34, y0: 16.6, y1: 16, color: 0xf0f1ef, frame: 0xe6e8e8 },
        ],
        bands: [{ from: 90, to: 212, d: 33.6, y: 16.8, h: 1, colors: [0xa62b30, 0x1d2023, 0xa62b30], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1d2023, lineups: 0xa3222a, width: 65.5, h: 12.2, deg: -32, back: 24.4, y: 28, truss: 0x9aa0a2 },
      scenery: [{ k: 'TOWN', r: 420, yaw: 33, tall: 0.6, near: 230, skip: [[-45, 150]] }],
    },
    ground: {
      dirt: 0xb07c5e, turf: 0x4f8a48, mow: mow('CHECKER', 6, 0.08), foul: { wide: 11.8, pole: 1.7, bend: 24 }, rail: 0x23272b, dugout: 0x9c2028,
      track: { out: 5, side: 3.8, back: 4.4, color: 0xa86f58 },
    },
    build(b) {
      const W = 0xeceeed;
      // 得点板の上の、赤い屋根と時計
      const [cx, , cz] = b.at(-32, 131.6); b.boxAt(cx, cz, 60, 1.2, 4, 0.559, 0xa62b30, { y: 41 });
      const c0 = b.at(-32, 131, 42); b.boxAt(c0[0], c0[2], 8, 8, 2, 0.559, W, { y: 42.2 }); b.livePlane([c0[0] + 0.62, 42.8, c0[2] + 1], 0.559, 6.4, 6.4, (c, H) => { c.fillStyle = '#eceeed'; c.fillRect(0, 0, 1024, H); c.fillStyle = '#1d2023'; c.beginPath(); c.arc(512, H / 2, 490, 0, 7); c.fill(); c.strokeStyle = '#fff'; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; c.lineWidth = 30; c.beginPath(); c.moveTo(512 + Math.sin(a) * 390, H / 2 - Math.cos(a) * 390); c.lineTo(512 + Math.sin(a) * 455, H / 2 - Math.cos(a) * 455); c.stroke(); } for (const [a, l, w] of [[0.65, 250, 52], [1.35, 380, 34]]) { c.lineWidth = w; c.beginPath(); c.moveTo(512, H / 2); c.lineTo(512 + Math.sin(a) * l, H / 2 - Math.cos(a) * l); c.stroke(); } });
      // 中堅：暗い背景と、外輪船の甲板。2本の煙突（7本ずつのバットの飾り、上から火と煙）
      b.box(1, 126, 30, 9.6, 3, 0x1c2622); b.box(1, 134, 32, 10, 12, 0x2f3438, { skin: 'GLASS' });
      const [sx, , sz] = b.at(17, 141);
      b.boxAt(sx, sz, 30, 5, 13, -0.3, W, { skin: 'GRID' }); b.boxAt(sx, sz, 32, 0.8, 15, -0.3, 0xa62b30, { y: 5 }); b.boxAt(sx, sz, 22, 4, 9, -0.3, W, { y: 5.8, skin: 'GRID' }); b.boxAt(sx, sz, 24, 0.7, 11, -0.3, 0xa62b30, { y: 9.8 });
      for (const s of [-1, 1]) { const [x, z] = [sx + s * 7.6 * Math.cos(0.3), sz + s * 7.6 * Math.sin(0.3)]; b.drum(x, z, 2.1, 2.1, 5, 21, W, 18); for (let y = 8; y < 18; y += 1.6) b.drum(x, z, 2.2, 2.2, y, y + 0.5, 0x24282b, 18); b.drum(x, z, 2.5, 2.8, 17.6, 21, 0xa62b30, 18); for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; b.beam([x + Math.cos(a) * 2, 21, z + Math.sin(a) * 2], [x + Math.cos(a) * 3, 23.6, z + Math.sin(a) * 3], 0.5, 0xc99a5b); } }
      // 外輪
      const [wx, , wz] = b.at(25, 138); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; const a2 = ((i + 1) / 12) * Math.PI * 2; b.beam([wx, 5.5, wz], [wx + Math.cos(a) * 5, 5.5 + Math.sin(a) * 5, wz], 0.3, 0xa62b30); b.beam([wx + Math.cos(a) * 5, 5.5 + Math.sin(a) * 5, wz], [wx + Math.cos(a2) * 5, 5.5 + Math.sin(a2) * 5, wz], 0.8, 0xa62b30); }
      // 照明塔：白い三角の骨組み
      const mast = (x: number, z: number, h: number) => { const yaw = Math.atan2(-x, -45 - z); const [c, s] = [Math.cos(yaw), Math.sin(yaw)]; for (const k of [-2, 2]) b.beam([x + k * c, 0, z - k * s], [x + k * 0.8 * c, h, z - k * 0.8 * s], 0.6, W); for (let y = 6; y < h - 18; y += 6) b.beam([x - 1.8 * c, y, z + 1.8 * s], [x + 1.8 * c, y + 5, z - 1.8 * s], 0.3, W); b.lampAt([x + s * 0.7, h - 17, z + c * 0.7], 7.4, 16, yaw, W); };
      for (const [d, r] of [[-120, 76], [-111, 78], [-80, 98], [-74, 105], [88, 94], [95, 89], [112, 79], [120, 79], [-29, 139], [-21, 139], [30, 137], [36, 137]] as const) { const p = b.at(d, r); mast(p[0], p[2], 70); }
      // 左翼の外の体育館、川ぞいの公園、広い川
      const [ax, , az] = b.at(-39, 218); b.drum(ax, az, 58, 58, 0, 24, 0xc9cbc8, 34, 'GRID'); b.drum(ax, az, 58, 22, 24, 31, 0xe4e6e6, 34);
      const R = 0x6f7f74;
      b.ground([[-330, 330], [-60, 250], [60, 206], [130, 140], [210, 20], [260, -120], [440, -60], [440, 180], [330, 330], [80, 440], [-120, 450]], R, 0.04);
      b.path([[-120, 262], [58, 200], [130, 130], [210, 0]], 22, 0x7f9a6a, 0.05); b.grove(-14, 90, 196, 222, 44, [6, 10]);
      // 黄色いアーチの橋（左奥）と、青いつり橋（右）
      const arch = (x: number, n: number) => { for (let i = 0; i < 16; i++) { const [t, u] = [i / 16, (i + 1) / 16]; const e = (k: number): P3 => [x + (k - 0.5) * 60, 14 + 34 * (1 - (2 * k - 1) ** 2), -(n + (k - 0.5) * 150)]; b.beam(e(t), e(u), 2.6, 0xe3b52c); b.beam([e(t)[0], 14, e(t)[2]], e(t), 0.5, 0xe3b52c); b.beam([e(t)[0], 13, e(t)[2]], [e(u)[0], 13, e(u)[2]], 3, 0xe3b52c); } };
      arch(-130, 330);
      const br = (t: number): [number, number] => [250 + 130 * t, -30 + 210 * t];
      for (const t of [0.24, 0.76]) { const [x, n] = br(t); b.boxAt(x, -n, 15, 52, 8, 1.02, 0xb3946e, { skin: 'STONE' }); b.boxAt(x, -n, 7, 8, 7, 1.02, 0xd9b35a, { y: 52 }); }
      for (let i = 0; i < 20; i++) { const [t, u] = [i / 20, (i + 1) / 20]; const [p, q] = [br(t), br(u)]; const s = (k: number) => 13 + 36 * Math.min(1, Math.abs(k < 0.24 ? k / 0.24 : k > 0.76 ? (1 - k) / 0.24 : (2 * (k - 0.5)) / 0.52) ** 1.8); b.beam([p[0], 12, -p[1]], [q[0], 12, -q[1]], 3, 0x4d86b8); b.beam([p[0], s(t), -p[1]], [q[0], s(u), -q[1]], 0.8, 0x4d86b8); b.beam([p[0], 12, -p[1]], [p[0], s(t), -p[1]], 0.25, 0x4d86b8); }
      // 川向こうの町と丘。本塁の後ろ・三塁側の高層ビル
      b.range(-60, 80, 430, 40, 0x6f8a62); b.downtown(-24, 76, 410, 430, 24, [10, 26], [0xa35a45, 0xb7aa94, 0xc9c1ae]); b.tower(40, 424, 34, 66, 28, 0xd9d6cc, { top: 'STEP' }); b.tower(47, 424, 30, 52, 28, 0x9fb1ba, { skin: 'GLASS' });
      b.far(-128, 620, 44, 203, 44, 0x9fb4c0, { skin: 'GLASS', top: 'CROWN' }); b.far(-137, 700, 44, 175, 44, 0xc9b592, { top: 'SPIRE' }); b.far(-118, 600, 44, 138, 44, 0xb7aa94, { top: 'STEP' }); b.far(-147, 720, 44, 144, 40, 0x7f8f98, { skin: 'GLASS' });
      b.downtown(-165, -95, 210, 390, 34, [26, 70], [0xb7aa94, 0x9fb1ba, 0xa35a45, 0xc9c1ae]);
      for (const s of [-1, 1]) { const p = b.ring(180 + s * 26, 66); b.boxAt(p[0], p[2], 15, 24, 9, b.yawOf(p), 0xd3cdc0, { skin: 'STONE' }); }
    },
  }),
  park({
    id: 'mil', airView: [2, 58], apron: { lots: true }, league: 'NL', name: 'アメリカンファミリー・フィールド', capacity: 41900,
    note: 'American Family Field（ミルウォーキー・ブルワーズ）。2001年開場、旧ミラー・パーク。扇のように開く屋根。',
    fence: [[-45, 342], [-40.5, 358.9], [-29.5, 370.7], [-12, 378.6], [-7.5, 402.9], [-6.5, 402.2], [8, 403.5], [10.5, 388.1], [23, 376.3], [29, 365.8], [30, 353], [45, 345]],
    tops: [[-45, 8], [45, 8]],
    backstop: 56, wallColor: 0x1c3f38,
    marks: [[-42.5, '342'], [-22, '371'], [0, '400'], [22, '374'], [42.5, '345']],
    look: {
      seats: [0x24483c], wall: 0x8f4a3a, facade: 'ROMAN', ground: 0x8b8a84, crowd: 0.58,
      plan: {
        stands: [
          ...deck([[76, 22], [96, 27], [135, 30], [180, 27], [225, 30], [262, 28], [284, 24]], { d0: 0, slope: 0.27, colors: [0x24483c] }),
          ...tier([[106, 26, 37], [135, 31, 42], [180, 28, 39], [225, 31, 42], [284, 24, 36]], { y0: 9.6, slope: 0.42, colors: [0x24483c], fascia: 0x1b2c50 }),
          ...tier([[84, 33, 38], [180, 36, 41], [276, 33, 38]], { y0: 17.6, slope: 0.4, colors: [0x24483c], fascia: 0x2b3036 }),
          ...tier([[74, 30, 50], [100, 36, 58], [180, 36, 58], [260, 36, 58], [286, 32, 52]], { y0: 23, slope: 0.62, colors: [0x24483c], fascia: 0x1b2c50, open: true, skirt: 23 }),
          // 外野は、塀ぎわの低い席の上に中段がかぶさる。中段と両翼の上の段は測量の断面
          { from: 20, to: 72, d0: 0.4, d1: [13, 14], slope: 0.3, colors: [0x24483c] },
          measured(MIL_LOGE_RIGHT, { colors: [0x24483c], fascia: 0x1b2c50, open: true, skirt: 2 }),
          measured(MIL_LOGE_LEFT, { colors: [0x24483c], fascia: 0x1b2c50, open: true, skirt: 2 }),
          measured([[52, 17, 21.5, 16.9, 18.9], [58, 17.7, 24.5, 17, 20], [65, 17.7, 26.5, 17.1, 20.8]], { colors: [0x24483c], fascia: 0x2b3036, open: true, skirt: 2 }),
          measured([[66, 13.7, 25, 23, 30.2], [71, 9.2, 23.2, 22.9, 30.8], [76, 6, 18, 22.9, 29.6], [81, 7.7, 17, 22.9, 28.4]], { colors: [0x24483c], fascia: 0x1b2c50, open: true, skirt: 2 }),
          measured([[-69, 17.2, 23, 21.6, 25.2], [-63, 19, 25.7, 21.6, 25.2], [-58, 18.7, 23.5, 21.5, 24.3]], { colors: [0x24483c], fascia: 0x1b2c50, open: true, skirt: 2 }),
          { from: -72, to: -42, d0: 0.4, d1: [13, 12], slope: 0.3, colors: [0x24483c] },
          { from: -33, to: -18, d0: [7, 6], d1: [17, 16], y0: 3.4, slope: 0.36, colors: [0x24483c] },
        ],
        bands: [{ from: 78, to: 282, d: 35.6, y: 16.4, h: 1, colors: [0x1b2c50, 0xc9962f, 0x1b2c50], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1b2027, lineups: 0x1b2c50, width: 50, h: 22, deg: -1, back: 27, y: 14.5, foot: { w: 48, color: 0x2b3036 } },
      scenery: [{ k: 'WOODS', from: -180, to: 180, near: 320 }],
    },
    ground: {
      dirt: 0xa9704f, turf: 0x4a803f, mow: mow('CHECKER', 6, 0.08), foul: { wide: 12.6, pole: 1.8, bend: 26 }, rail: 0x1c3f38, dugout: 0x1b2c50,
      track: { out: 4.8, side: 3.8, back: 4.2, color: 0xa86a52 },
    },
    build(b) {
      const B = 0x8f4a3a;
      // 外野を囲む、れんがの柱と大きなガラス窓。上に屋根の走る緑の鉄骨の弧
      const arc = b.circle(-14, -30, 192, -50, 82, 34);
      b.shell(arc, 0, 9, B, 'BRICK', false); b.shell(arc, 9, 31, 0xa9c3cf, 'GLASS', false);
      arc.forEach(([x, n], i) => { if (i % 2 === 0) b.boxAt(x, -n, 4, 33, 4, 0, B, { skin: 'BRICK' }); if (i) { const [px, pn] = arc[i - 1]; for (const y of [31, 36]) b.beam([px, y, -pn], [x, y, -n], 1.5, 0x4f7a72); b.beam([px, 31, -pn], [x, 36, -n], 0.6, 0x4f7a72); } });
      // 画面の上の山なりの飾り、両わきの縦の板、左右の壁の横長の照明、窓の格子
      { const o = b.onBoard(); for (let i = 0; i < 24; i++) { const e = (k: number): P3 => { const u = (k / 24) * 2 - 1; return o.at(u * 14, 39 + 7 * Math.sqrt(Math.max(0, 1 - u * u)) * (0.8 + 0.2 * Math.cos(u * 9)), 0.4); }; const [p, q] = [e(i), e(i + 1)]; b.beam(p, q, 0.9, 0xd2a23a); const u = ((i + 0.5) / 24) * 2 - 1; const m = o.at(u * 14, 38, 0); b.boxAt(m[0], m[2], 1.3, Math.max(0.4, (p[1] + q[1]) / 2 - 38.4), 0.6, o.yaw, 0x20304f, { y: 38 }); }
        for (const s of [-1, 1]) { const p = o.at(s * 30, 0); b.boxAt(p[0], p[2], 7.6, 11.6, 0.9, o.yaw, s < 0 ? 0xb8c2c6 : 0xd6d3c8, { y: 25.4 }); b.boxAt(p[0], p[2], 7.6, 11, 0.9, o.yaw, s < 0 ? 0x8d2f2b : 0x2c4f86, { y: 13.6 }); } }
      for (const g of [-21, 21]) for (let i = 0; i < 5; i++) { const p = b.at(g + (i - 2) * 2.1, 159); b.lampAt([p[0], 38, p[2]], 5.4, 2.2, (-g * Math.PI) / 180, 0x3a4046); }
      for (let i = 0; i + 1 < arc.length; i++) { const [p, q] = [arc[i], arc[i + 1]]; for (const y of [14.5, 20, 25.5]) b.beam([p[0], y, -p[1]], [q[0], y, -q[1]], 0.4, 0x3f5f59); const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; b.beam([m[0], 9, -m[1]], [m[0], 31, -m[1]], 0.4, 0x3f5f59); }
      // 打者の背景、2つ目の画面、左中間の店
      b.box(0, 127, 42, 8, 2, 0x1c2f28); b.grove(-8, 8, 128, 133, 10, [4, 6]);
      b.screen(33, 158, 20.5, 24, 11, { colors: [0x1b2c50, 0x2c4f86, 0x1b2c50] }); for (const k of [-9, 9]) { const p = b.at(33 + k * 0.36, 158.6); b.beam(p, [p[0], 21, p[2]], 1, 0x2b3036); }
      b.box(-26, 150, 44, 12, 9, 0x5b6167, { skin: 'GLASS' }); b.prism([[-43, 114], [-24, 122], [-27, 129], [-48, 121]], 0, 0.05, 0x4a803f); b.prism([[24, 122], [44, 113], [49, 120], [28, 129]], 0, 0.05, 0x4a803f);
      // 左翼の上のおうちから黄色い滑り台で台へ下りる
      const [sx, , sz] = b.at(-37, 150); b.boxAt(sx, sz, 8, 6, 6, 0.6, 0xf0ede2, { y: 21, skin: 'GRID' }); b.boxAt(sx, sz, 9, 1, 7, 0.6, 0xb03a34, { y: 27 }); for (const k of [-3, 3]) b.beam([sx + k, 0, sz], [sx + k, 21, sz], 0.8, 0x4f7a72);
      let q: P3 = [sx + 3, 21.6, sz + 2]; for (let i = 1; i < 16; i++) { const p: P3 = [sx + 3 + i * 0.95, 21.6 - i * 0.72, sz + 2 + Math.sin(i * 0.8) * 1.8]; b.beam(q, p, 1.5, 0xf0c22e); q = p; } b.boxAt(q[0] + 1.6, q[2], 5, 1, 5, 0, 0x2c4f86, { y: q[1] - 1.6 });
      // 扇のように開いた屋根：本塁の後ろの軸から、左右に重なってたたまれている
      const P: [number, number] = [-6, -72];
      const ray = (deg: number, r: number): [number, number] => [P[0] + r * Math.sin((deg * Math.PI) / 180), P[1] + r * Math.cos((deg * Math.PI) / 180)];
      for (const [d0, d1, y] of [[30, 58, 66], [43, 71, 61], [56, 86, 56]] as const) b.roofPanel([ray(d0 + 26, 9), ray(d1 + 2, 9), ray(d1, 226), ray(d0, 226)], [47, 47, y - 18, y - 6], 9, 0xb9c8c2, { solid: 0xcddad4, bays: 6, thick: 1.6 });
      for (const [d0, d1, y] of [[-58, -30, 66], [-71, -43, 61], [-86, -56, 56]] as const) b.roofPanel([ray(d0 - 2, 9), ray(d1 - 26, 9), ray(d1, 226), ray(d0, 226)], [47, 47, y - 6, y - 18], 9, 0xb9c8c2, { solid: 0xcddad4, bays: 6, thick: 1.6 });
      for (const d of [30, 43, 56, -30, -43, -56]) { const [p, e] = [ray(d, 8), ray(d, 226)]; let last: P3 = [p[0], 46, -p[1]]; for (let i = 1; i <= 12; i++) { const t = i / 12; const v: P3 = [p[0] + (e[0] - p[0]) * t, 46 + 26 * Math.sin(Math.PI * t * 0.86), -(p[1] + (e[1] - p[1]) * t)]; b.beam(last, v, 1.5, 0x4f7a72); if (i % 2) b.beam([v[0], Math.max(40, v[1] - 9), v[2]], v, 0.6, 0x4f7a72); last = v; } }
      b.drum(P[0], -P[1] + 7, 3.2, 4.4, 0, 46, 0x5f7d76, 18); b.drum(P[0], -P[1] + 2, 9, 9, 46, 49, 0x4f7a72, 22);
      b.ceilingLamps([[60, 20], [76, 44], [90, 70], [-70, 4], [-88, 28], [-104, 52]], 44, 14, 3.4);
      // 正面のれんがの時計塔と、広い駐車場
      const g = b.against(222, 11); b.boxAt(g[0], g[2], 11, 38, 11, b.yawOf(g), B, { skin: 'MASONRY' }); b.boxAt(g[0], g[2], 12.4, 1.2, 12.4, b.yawOf(g), 0xcfc4ae, { y: 38 }); b.drum(g[0], g[2], 6.4, 0.6, 39.2, 46, 0x4f7a72, 4);
      for (let k = 0; k < 6; k++) { const v = [b.at(k * 60 + 8, 215), b.at(k * 60 + 8, 330), b.at(k * 60 + 30, 345), b.at(k * 60 + 54, 330), b.at(k * 60 + 54, 215), b.at(k * 60 + 30, 210)]; b.ground(v.map((w) => [w[0], -w[2]] as [number, number]), 0x77797a, 0.04); }
      for (let i = 0; i < 220; i++) { const [x, , z] = b.at(i * 1.64, 220 + 100 * b.rnd()); if (((i * 1.64) % 60) > 10 && ((i * 1.64) % 60) < 52) b.boxAt(x, z, 1.9, 1.4, 4.4, 0.6, [0xd9dbdc, 0x8d1f24, 0x2b4468, 0x33373a, 0xa8adb0][i % 5]); }
      b.path([[-360, 180], [0, 372], [360, 250]], 34, 0x9a9b98, 0.05); b.grove(0, 360, 330, 400, 160, [9, 15]);
    },
  }),
  park({
    id: 'pit', apron: { from: 124 }, league: 'NL', name: 'PNCパーク', capacity: 38747,
    note: 'PNC Park（ピッツバーグ・パイレーツ）。2001年開場。川の向こうの高層ビル街と、黄色いつり橋。',
    fence: [[-45, 325], [-37, 370.7], [-15, 409.4], [-13.5, 394.4], [0, 398.6], [10.5, 390.1], [22.5, 374.7], [45, 320]],
    tops: [[-45, 6], [-16, 6], [-13, 10], [15, 10], [16, 21], [45, 21]],
    backstop: 51, wallColor: 0x1c4335,
    marks: [[-42.5, '325'], [-24, '383'], [-15, '410'], [0, '399'], [20, '375'], [42.5, '320']],
    look: {
      seats: [0x26375c], wall: 0xd9c7a0, facade: 'ROMAN', ground: 0x8f8d86, crowd: 0.55,
      plan: {
        stands: [
          ...deck([[84, 23], [100, 27], [135, 29], [180, 26], [225, 29], [262, 29], [282, 26]], { d0: 0, slope: 0.26, colors: [0x26375c] }),
          ...tier([[92, 25, 47], [115, 30, 52], [135, 32, 54], [180, 29, 50], [225, 32, 54], [280, 28, 50]], { y0: 14.4, slope: 0.58, colors: [0x26375c], fascia: 0x2f5a58, open: true, skirt: 14 }),
          { from: -68, to: -24, d0: 0.4, d1: [32, 40], slope: 0.31, colors: [0x26375c] },
          { from: 38, to: 78, d0: 0.4, d1: [12, 14], slope: 0.42, colors: [0x26375c] },
        ],
        roofs: [{ from: 98, to: 276, d0: [44, 43], d1: [59, 59], y0: 29.6, y1: 28.4, color: 0x9aa7aa, frame: 0x2f5a58, post: 25 }],
        bands: [{ from: 94, to: 280, d: 29.6, y: 12.6, h: 1, colors: [0x1c1f22, 0xe0ae2c, 0x1c1f22], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1f3f3e, lineups: 0x2a2620, width: 52, h: 13.4, deg: -23, back: 29.3, y: 22.5, truss: 0x2f5a58 },
      scenery: [{ k: 'TOWN', r: 420, yaw: 25, tall: 0.5, near: 230, skip: [[-52, 100]] }],
    },
    ground: {
      dirt: 0xa9634a, turf: 0x4a7f3c, mow: mow('CHECKER', 6, 0.09), foul: { wide: 12.2, pole: 1.7, bend: 25 }, rail: 0x1c4335, dugout: 0x1f3f3e,
      track: { out: 5, side: 3.8, back: 4.2, color: 0xa3533f },
    },
    build(b) {
      const S = 0xd9c7a0;
      const T = 0x2f5a58;
      // 右翼の21フィートの塀：れんが色でなく緑の緩衝材と、経過を出す長い画面
      b.face(21, 41, 2.8, 5.6, 0x14181c, 'PLAIN', -0.1); for (let i = 0; i < 12; i++) b.face(21.4 + i * 1.62, 22.8 + i * 1.62, 3.1, 5.3, [0x2a3038, 0x35404a, 0x6a5420][i % 3], 'PLAIN', -0.13);
      // 中堅：投球練習場（縦に2つ）、つげの生け垣
      b.prism([[-32, 126], [-6, 125], [-6, 132], [-32, 133]], 0, 0.05, 0x5b8a4a); b.prism([[-32, 133], [-6, 132], [-6, 139], [-32, 140]], 0, 1.8, 0x5b8a4a);
      b.prism([[-3, 123.5], [18, 120.5], [20, 134], [-3, 137]], 0, 3.2, 0x3b6b35, { skin: 'IVY', top: 0x3b6b35 });
      for (let i = 0; i < 8; i++) b.tree(-1 + i * 2.6, -(127 + (i % 2) * 5), 6.4, 2, { cone: true }); b.box(3, 144, 40, 7, 4, S, { skin: 'STONE' });
      // 照明：緑がかった鉄骨の塔
      b.banks([[-114, 68, 8.6, 48, 62.4], [-88, 87, 8.6, 48, 62.4], [67, 122, 8.6, 48, 62.4], [91, 88, 8.6, 48, 62.4], [116, 69, 8.6, 48, 62.4], [-32, 142, 8.6, 45.3, 55.3], [-15, 154, 8.6, 45.3, 55.3]], { color: T, style: 'LATTICE' });
      // 左翼と本塁の後ろの、鉄骨のらせん通路の塔
      for (const [x, n, r] of [[-96, 101, 13], [-2, -86, 15]] as const) { for (let y = 0; y < 27; y += 4.4) { b.drum(x, -n, r, r, y, y + 1.3, 0xc9c6b8, 22); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.beam([x + Math.cos(a) * r, y, -n + Math.sin(a) * r], [x + Math.cos(a) * r, y + 4.4, -n + Math.sin(a) * r], 0.8, T); } } b.drum(x, -n, r + 1, r * 0.4, 28, 33, T, 22); }
      // 正面の石灰岩の門
      for (const s of [-1, 1]) { const p = b.against(180 + s * 30, 9); b.boxAt(p[0], p[2], 32, 17, 9, b.yawOf(p), S, { skin: 'MASONRY' }); }
      // すぐ外の川と、岸の遊歩道
      const near: [number, number][] = [[-330, 480], [-60, 288], [54, 164], [112, 99], [230, -40], [330, -190]];
      b.ground([...near, [440, -100], [440, 80], [340, 220], [240, 330], [120, 420], [40, 470]], 0x55705f, 0.04);
      b.path(near.map(([x, n]) => [x - 6, n - 5] as [number, number]), 9, 0xb9b3a2, 0.06); b.grove(-10, 26, 170, 184, 20, [6, 9]);
      for (const [x, n] of [[110, 160], [150, 120], [90, 200]]) { b.boxAt(x, -n, 16, 2.4, 5, 0.85, 0xeef0ef); b.boxAt(x, -n, 11, 2, 4, 0.85, 0xb03a34, { y: 2.4 }); }
      // 黄色いつり橋（左中間から対岸の街へ）と、その右奥の同じ形の橋
      const Y = 0xe8b52f;
      const span = (x0: number, n0: number, x1: number, n1: number) => {
        const at = (t: number): [number, number] => [x0 + (x1 - x0) * t, n0 + (n1 - n0) * t];
        const yaw = Math.atan2(n1 - n0, x1 - x0);
        for (const t of [0.24, 0.76]) { const [x, n] = at(t); for (const s of [-1, 1]) b.beam([x - Math.sin(yaw) * 5 * s, 0, -(n + Math.cos(yaw) * 5 * s)], [x - Math.sin(yaw) * 5 * s, 36, -(n + Math.cos(yaw) * 5 * s)], 2.2, Y); b.boxAt(x, -n, 3, 3, 13, yaw, Y, { y: 32 }); b.boxAt(x, -n, 7, 10, 15, yaw, 0xc9bfa6); }
        const s = (k: number) => 13.5 + 21 * Math.min(1, Math.abs(k < 0.24 ? k / 0.24 : k > 0.76 ? (1 - k) / 0.24 : (2 * (k - 0.5)) / 0.52) ** 1.8);
        for (let i = 0; i < 26; i++) { const [t, u] = [i / 26, (i + 1) / 26]; const [p, q] = [at(t), at(u)]; b.beam([p[0], 11.4, -p[1]], [q[0], 11.4, -q[1]], 3.4, Y); b.beam([p[0], s(t), -p[1]], [q[0], s(u), -q[1]], 1.1, Y); b.beam([p[0], 12, -p[1]], [p[0], s(t), -p[1]], 0.35, Y); }
      };
      span(-86, 212, 128, 418); span(-190, 300, -30, 460);
      // 対岸の高層ビル群
      b.far(7.4, 1450, 62, 256, 62, 0x5b4a40, { skin: 'GRID' }); b.far(12, 1400, 50, 221, 50, 0xb9bfc0, { skin: 'GRID', top: 'STEP' }); b.far(2, 1030, 44, 177, 44, 0xc4b08e, { top: 'STEP' }); b.far(-3, 1040, 40, 145, 40, 0xb59a78, { top: 'STEP' });
      b.far(46, 828, 44, 194, 44, 0x7f98a4, { skin: 'GLASS', top: 'CROWN' }); b.far(42, 800, 30, 90, 30, 0x7f98a4, { skin: 'GLASS', top: 'CROWN' }); b.far(51, 660, 42, 188, 42, 0x6d7f8c, { skin: 'GLASS', top: 'SPIRE' }); b.far(29, 900, 46, 166, 46, 0x8f9aa0, { skin: 'GLASS' });
      b.far(21, 900, 50, 140, 40, 0x3f4a52, { skin: 'GLASS' }); b.far(34, 880, 46, 187, 46, 0xc9c4b8, { skin: 'GRID' }); b.far(25, 800, 40, 100, 40, 0xb7aa94, { top: 'STEP' }); b.far(17, 950, 44, 130, 40, 0xc9b592); b.far(38, 760, 40, 110, 36, 0xa98f76);
      b.downtown(4, 62, 408, 428, 30, [22, 58], [0xb7aa94, 0x9fb1ba, 0xa98f76, 0xc9c1ae]); b.range(20, 100, 445, 44, 0x5f7f56); b.range(-40, 0, 450, 40, 0x6a8a60);
      b.downtown(-90, -48, 190, 380, 18, [12, 28], [0xa35a45, 0xb7aa94, 0xc9c1ae]);
    },
  }),
  park({
    id: 'stl', wallUp: 0.55, league: 'NL', name: 'ブッシュ・スタジアム', capacity: 44383,
    note: 'Busch Stadium（セントルイス・カージナルス）。2006年開場（3代目）。中堅の後ろに街並みとゲートウェイ・アーチ。',
    fence: [[-45, 336], [-43.5, 350.7], [-43, 351.4], [-19, 393], [-5.5, 401.6], [4, 400.6], [6, 401.2], [19, 393], [41.5, 352], [45, 335]],
    tops: [[-45, 8], [45, 8]],
    backstop: 52, wallColor: 0x1d4a36,
    marks: [[-42.5, '336'], [-24.5, '375'], [0, '400'], [24.5, '375'], [42.5, '335']],
    look: {
      seats: [0xa62b30], wall: 0x9a4c3c, facade: 'ROMAN', ground: 0x85837e, crowd: 0.66,
      plan: {
        stands: [
          ...deck([[62, 24], [80, 26], [100, 28], [135, 31], [180, 28], [225, 31], [260, 29], [284, 24]], { d0: 0, slope: 0.26, colors: [0xa62b30] }),
          ...tier([[90, 28, 37], [135, 32, 41], [180, 29, 38], [225, 32, 41], [274, 28, 37]], { y0: 10.8, slope: 0.4, colors: [0xa62b30], fascia: 0x2c5a48 }),
          ...tier([[74, 28, 49], [100, 34, 55], [135, 37, 59], [180, 35, 56], [225, 37, 59], [282, 30, 51]], { y0: 18.6, slope: 0.58, colors: [0xa62b30], fascia: 0x2c5a48, open: true, skirt: 18 }),
          { from: -76, to: -48, d0: 0.4, d1: [24, 22], slope: 0.34, colors: [0xa62b30] },
          { from: -30, to: -9, d0: [2, 1], d1: [26, 27], slope: 0.34, colors: [0xa62b30], bench: true },
          { from: 11, to: 40, d0: 1, d1: [27, 25], slope: 0.34, colors: [0xa62b30], bench: true },
          { from: 48, to: 62, d0: 0.4, d1: 24, slope: 0.32, colors: [0xa62b30] },
          { from: -9, to: 11, d0: 0.8, d1: 24, y0: 0.6, slope: 0.2, colors: [0x4f7f3f], turf: 0x4a7f3f, crowd: 0 },
        ],
        roofs: [{ from: 78, to: 280, d0: [44, 45], d1: [62, 62], y0: 34.4, y1: 33, color: 0x5b5f66, frame: 0x2c5a48, post: 30 }],
        bands: [{ from: 80, to: 278, d: 33.8, y: 16.6, h: 1, colors: [0xa3222a, 0x1b2c50, 0xa3222a], led: true }],
      },
      board: { shape: 'WIDE', color: 0x24302c, lineups: 0xa3222a, width: 42, h: 15, deg: 20.5, back: 31.3, y: 20, foot: { w: 44, color: 0x8f4a3a } },
      scenery: [{ k: 'TOWN', r: 420, yaw: 28, tall: 0.6, near: 240 }],
    },
    ground: {
      dirt: 0xc08a6a, turf: 0x4d7f42, mow: mow('CHECKER', 6, 0.08), foul: { wide: 11.8, pole: 1.8, bend: 24 }, rail: 0x1d4a36, dugout: 0x1d4a36,
      track: { out: 5, side: 3.8, back: 4.4, color: 0xb05a4a },
    },
    build(b) {
      const G = 0x2c5a48;
      // 両翼の投球練習場
      for (const s of [-1, 1]) { b.prism(([[60, 98], [41, 113], [47, 122], [68, 106]] as [number, number][]).map(([x, n]) => [s * x, n] as [number, number]), 0, 0.05, 0x5b8a4a); b.boxAt(s * 57, -114, 20, 3.2, 4, -s * 0.7, 0x1d4a36, { y: 0.4 }); }
      // 左翼の画面、得点板の上の時計と飾り
      b.screen(-36, 162, 15, 26, 11, { colors: [0xa3222a, 0x1b2c50, 0xa3222a] }); for (const k of [-10, 10]) { const p = b.at(-36 + k * 0.36, 162.6); b.beam(p, [p[0], 15, p[2]], 1, G); }
      const [kx, , kz] = b.at(20.5, 146.6); b.boxAt(kx, kz, 9, 6, 2, -0.358, 0x24302c, { y: 35.4 }); b.drum(kx, kz, 0.4, 0.2, 41, 47, 0xe4e6e4, 8);
      // 照明塔
      b.banks([[-116, 68, 16, 50, 59.7], [-92, 88, 16, 50, 59.7], [95, 87, 16, 50, 59.7], [120, 70, 16, 50, 59.7], [-33, 130, 15, 50, 59.7], [38, 143, 16, 50, 59.7]], { color: 0x23302c, posts: 2, thick: 1.4 });
      // 左中間の外の商業ビル（れんがとガラス）と、外野の通り
      b.box(-33, 204, 78, 22, 34, 0x8f4a3a, { skin: 'MASONRY', turn: -8 }); b.box(-46, 226, 46, 58, 30, 0x9fb1ba, { skin: 'GLASS', turn: -4 }); b.box(-15, 236, 34, 96, 26, 0x5f8db4, { skin: 'GLASS', turn: 8 }); b.box(-15, 234, 46, 16, 32, 0x3f4a52, { skin: 'GLASS', turn: 8 });
      b.box(24, 214, 80, 22, 40, 0xb9b3a4, { skin: 'GRID', turn: 14 }); b.box(48, 208, 70, 22, 40, 0xb9b3a4, { skin: 'GRID', turn: 8 }); b.path([[-200, 250], [200, 168]], 18, 0x77797a);
      // 川岸の大きなステンレスの弧（高さ・幅とも192m）
      const [ax, , az] = b.at(9, 405);
      const k = 405 / 789;
      let prev: P3 | null = null;
      for (let i = 0; i <= 36; i++) { const t = (i / 36) * 2 - 1; const u = Math.cosh(3.0022) - 1; const y = 192 * k * (1 - (Math.cosh(3.0022 * t) - 1) / u); const p: P3 = [ax + t * 96 * k * 0.96, y, az + t * 14]; if (prev) b.beam(prev, p, (3.4 + 3 * Math.abs(t)) * 1.0, i % 2 ? 0xdde4e8 : 0xd2dadf); prev = p; }
      // 緑の円屋根の古い裁判所
      const [cx, , cz] = b.at(-13, 350); b.boxAt(cx, cz, 54, 15, 34, 0.23, 0xd9d3c2, { skin: 'GRID' }); b.drum(cx, cz, 9, 9, 15, 26, 0xd9d3c2, 20, 'GRID'); b.drum(cx, cz, 9.4, 3, 26, 34, 0x5f8f7f, 20); b.drum(cx, cz, 2, 1.4, 34, 40, 0x5f8f7f, 10);
      // 高層ビル
      b.far(-23, 730, 48, 181, 48, 0xa98068, { top: 'STEP' }); b.far(-29, 800, 48, 179, 40, 0xb7c3c9, { skin: 'GLASS', top: 'STEP' }); b.far(-17, 640, 44, 137, 44, 0x4f5a60, { skin: 'GLASS' }); b.far(-6, 560, 42, 96, 40, 0xc9c1ae); b.far(-36, 700, 44, 148, 40, 0xb0a08a, { top: 'CROWN' });
      b.far(1, 620, 40, 86, 36, 0x7f8f98, { skin: 'GLASS' }); b.far(19, 520, 34, 95, 60, 0xd3cfc4); b.far(24, 560, 34, 95, 60, 0xd3cfc4); b.far(-42, 760, 40, 120, 40, 0x9fb1ba, { skin: 'GLASS' });
      b.downtown(-72, -4, 290, 400, 30, [24, 62], [0xb7aa94, 0x9a6a56, 0x9fb1ba, 0xc9c1ae]);
      // 一塁側の後ろの高架の高速道路
      b.path([[-120, -330], [60, -160], [330, 90]], 28, 0xb9b9b3, 11); for (let i = 0; i < 12; i++) { const t = i / 11; const [x, n] = t < 0.5 ? [-120 + 360 * t, -330 + 340 * t] : [60 + 540 * (t - 0.5), -160 + 500 * (t - 0.5)]; b.boxAt(x, -n, 18, 11, 2.4, 0.75, 0xa9a9a3); }
      b.grove(-140, -90, 130, 190, 20, [7, 11]);
    },
  }),
];
