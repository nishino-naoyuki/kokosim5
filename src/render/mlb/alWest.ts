import type { P3 } from '../meshKit';
import { deck, K, mow, park, tier, type MlbPark } from './kit';

export const AL_WEST: MlbPark[] = [
  park({
    id: 'hou', league: 'AL', name: 'ダイキン・パーク', capacity: 41168,
    note: 'Daikin Park（ヒューストン・アストロズ）。2000年開場、旧ミニッツメイド・パーク。左翼の上を走る蒸気機関車。',
    fence: [[-45, 315], [-32, 322.8], [-23, 333.3], [-21, 359.6], [-5.9, 411.4], [10.8, 416.7], [13, 405.2], [21, 365.8], [22.5, 369.1], [23, 367.8], [45, 326]],
    tops: [[-45, 19], [-28.5, 19], [-28, 21], [-20, 21], [-19.6, 10], [-14, 10], [0, 9], [14, 10], [30, 8], [45, 7]],
    backstop: 49, wallColor: 0x1f3b34,
    marks: [[-44, '315'], [-19, '366'], [-9, '399'], [0, '409'], [12.5, '408'], [23, '370'], [42.5, '326']],
    look: {
      seats: [0x23483c], wall: 0xb9906c, facade: 'ROMAN', ground: 0x86867f, crowd: 0.62,
      plan: {
        stands: [
          ...deck([[68, 22], [90, 26], [112, 28], [180, 27], [230, 28], [260, 25], [278, 18]], { d0: 0, slope: 0.18, colors: [0x23483c] }),
          ...tier([[72, 22, 35], [112, 28, 41], [180, 27, 40], [250, 27, 40], [276, 19, 32]], { y0: 10.4, slope: 0.24, colors: [0x23483c], fascia: 0xb03a34 }),
          ...tier([[74, 25, 45], [112, 31, 53], [180, 30, 52], [250, 30, 52], [272, 24, 43]], { y0: 20.3, slope: 0.61, colors: [0x23483c], fascia: 0xd9cdb4, open: true, skirt: 20 }),
          // 左翼：高い塀の上のクロフォード側の席
          { from: -72, to: -42, d0: 0.3, d1: [10.5, 9], slope: 0.52, colors: [0x23483c] },
          { from: -8, to: 12, d0: 1, d1: 12, y0: 3.6, slope: 0.34, colors: [0x23483c] },
          // 右翼
          { from: 22, to: 68, d0: [9, 0.4], d1: [26, 22], y0: 3.2, slope: 0.34, colors: [0x23483c] },
          { from: 30, to: 70, d0: 22, d1: [38, 38], y0: 13.6, slope: 0.54, colors: [0x23483c], fascia: 0xb03a34, open: true, skirt: 13 },
        ],
        bands: [{ from: 74, to: 274, d: 29.6, y: 17.8, h: 1.1, colors: [0x1b2c50, 0xd0702c, 0x1b2c50], led: true }],
      },
      board: { shape: 'WIDE', color: 0x1f2a2c, lineups: 0x1b2c50, width: 37.8, h: 16.5, deg: 25, back: 41, y: 25 },
      scenery: [{ k: 'TOWN', r: 420, yaw: 45, tall: 0.7, near: 250 }],
    },
    ground: {
      dirt: 0xb0744f, turf: 0x4c8240, mow: mow('CHECKER', 6, 0.06), foul: { wide: 11.6, pole: 1.7, bend: 23 }, rail: 0x1f3b34, dugout: 0x1f3b34,
      track: { out: 4.6, side: 3.8, back: 4, color: 0xa8704e },
    },
    build(b) {
      b.avenue(-20, 44, 226);
      const S = 0xd9c4a0;
      // 左翼の高い塀：手動の経過の板
      b.face(-45, -29, 0, 'TOP', 0x1f3b34, 'PLAIN', -0.05); b.face(-42.2, -30.1, 0.9, 5.2, 0x173029, 'PLAIN', -0.09); for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) b.face(-41.7 + i * 1.27, -40.7 + i * 1.27, 1.3 + r * 1.25, 2.2 + r * 1.25, (r + i) % 4 ? 0xe4e6da : 0xe8c25c, 'PLAIN', -0.13);
      // 外野：石のアーチの並ぶ回廊と、その上を走る線路。左翼の角に、だいだいの荷を積んだ蒸気機関車
      const rail = b.circle(0, 0, 134, -45, 14, 16).map(([x, n], i): [number, number] => { const k = i < 4 ? 0.87 + i * 0.03 : 1; return [x * k, n * k]; });
      for (let i = 0; i + 1 < rail.length; i++) {
        const [p, q] = [rail[i], rail[i + 1]]; const yaw = Math.atan2(q[1] - p[1], q[0] - p[0]); const mid: [number, number] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        b.boxAt(p[0], -p[1], 2.6, 18, 2.6, yaw, S, { skin: 'STONE' }); b.boxAt(mid[0], -mid[1], L, 2.4, 6, yaw, S, { y: 16.4 });
        for (let j = 0; j < 6; j++) { const [t, u] = [(j / 6) * Math.PI, ((j + 1) / 6) * Math.PI]; const e = (a: number): P3 => [mid[0] - Math.cos(a) * (L / 2 - 1) * Math.cos(yaw), 12 + Math.sin(a) * 4, -(mid[1] - Math.cos(a) * (L / 2 - 1) * Math.sin(yaw))]; b.beam(e(t), e(u), 1.1, S); }
        for (const o of [-0.8, 0.8]) b.beam([p[0] - Math.sin(yaw) * o, 19, -(p[1] + Math.cos(yaw) * o)], [q[0] - Math.sin(yaw) * o, 19, -(q[1] + Math.cos(yaw) * o)], 0.3, 0x5b5f62);
      }
      const eng = rail[2]; const ey = Math.atan2(rail[3][1] - rail[2][1], rail[3][0] - rail[2][0]);
      const L = (x: number, y: number): P3 => [eng[0] + x * Math.cos(ey), y, -(eng[1] + x * Math.sin(ey))];
      b.beam(L(-2, 21.6), L(6, 21.6), 2.4, 0x1d2023); b.boxAt(L(-4, 0)[0], L(-4, 0)[2], 3.6, 4.4, 3, ey, 0x1d2023, { y: 19.6 }); b.boxAt(L(-4, 0)[0], L(-4, 0)[2], 4.4, 0.5, 3.8, ey, 0xb03a34, { y: 24 }); b.beam(L(5, 22), L(5, 25.4), 0.9, 0x1d2023); b.ball(L(2, 0)[0], 23.2, L(2, 0)[2], 0.8, 0xe8c25c);
      for (const x of [-2, 1, 4]) b.beam([L(x, 0)[0], 20, L(x, 0)[2] + 1.4], [L(x, 0)[0], 20.1, L(x, 0)[2] - 1.4], 1.7, 0xb03a34);
      b.boxAt(L(-10, 0)[0], L(-10, 0)[2], 7, 2.6, 3, ey, 0x1d2023, { y: 19.6 }); for (let i = 0; i < 16; i++) { const p = L(-13 + (i % 6) * 1.2, 22.6 + (i > 9 ? 0.7 : 0)); b.ball(p[0], p[1], p[2] + ((i % 3) - 1) * 0.8, 0.75, 0xe8782a); }
      // 建物：左翼側は大きなガラスの壁、ほかは壁。屋根は白い3枚を閉じた形
      const P = (u: number, v: number): [number, number] => [0.7071 * (u - v), 0.7071 * (u + v)];
      const H = 58;
      b.shell([P(-78, 122), P(120, 122)], 0, 20, 0xb9a48c, 'STONE', false);
      for (let i = 0; i <= 12; i++) { const p = P(-78 + i * 16.5, 121); b.beam([p[0], 18, -p[1]], [p[0], H, -p[1]], 1.3, 0x4f7a72); }
      for (const y of [20, 33, 46]) { const [p, q] = [P(-78, 121), P(120, 121)]; b.beam([p[0], y, -p[1]], [q[0], y, -q[1]], 0.9, 0x4f7a72); }
      b.shell([P(120, 122), P(196, 122), P(196, -84), P(-78, -84), P(-78, 122)], 0, H, 0x59605c, 'PLAIN', false);
      for (const [u0, u1, y] of [[-80, 22, 60], [14, 114, 66], [106, 198, 60]] as const) b.roofPanel([P(u0, 124), P(u0, -86), P(u1, -86), P(u1, 124)].map((p) => p) as [[number, number], [number, number], [number, number], [number, number]], [y, y, y, y], 8, 0x6b7375, { truss: 0x9fb0ae, bays: 5 });
      b.ceilingLamps([-60, -30, 0, 30, 60, 90].flatMap((u) => [P(u, 92), P(u, -58)]), 50, 12, 3.4);
      // 右翼の画面の両わきの板と、上の横長の照明
      { const o = b.onBoard(); for (const [x, y, w, h, c] of [[-24.5, 26, 9, 6.6, 0x2b5f86], [-24.5, 34, 9, 6, 0x8d2f2b], [24.5, 26, 9, 14, 0xd9d6cc], [-35, 30, 9, 8, 0xe2dfd4], [35, 32, 9, 7, 0x2f4f7a]] as const) { const p = o.at(x, y); b.boxAt(p[0], p[2], w, h, 0.8, o.yaw, c, { y }); } b.lampAt(o.at(0, 51, 14), 30, 2.6, o.yaw, 0x3a4046); }
      // 右翼・中堅の黒い背景
      b.box(9, 137, 26, 13, 2, 0x18221f); b.screen(-6, 150, 22, 24, 9, { colors: [0x1b2c50, 0xd0702c, 0x1b2c50] });
      // 外の街：左翼のガラス越しに見える駅舎と高層ビル
      b.box(-58, 175, 74, 24, 24, 0xa35a45, { skin: 'MASONRY', turn: 13 }); b.downtown(-120, -20, 235, 400, 40, [30, 96], [0xb7aa94, 0x9fb1ba, 0x7f98a8, 0xc9c1ae]);
      b.far(-82, 1000, 50, 305, 50, 0x8a9298, { skin: 'GRID' }); b.far(-88, 1050, 50, 302, 50, 0x7fa3a0, { skin: 'GLASS', top: 'STEP' }); b.far(-76, 950, 50, 238, 50, 0x9b7462, { top: 'STEP' });
    },
  }),
  park({
    id: 'laa', apron: { palms: true, lots: true }, league: 'AL', name: 'エンゼル・スタジアム', capacity: 45517,
    note: 'Angel Stadium（ロサンゼルス・エンゼルス）。1966年開場。左中間の岩山と噴水、駐車場にそびえる「A」の塔。',
    fence: [[-45, 330], [-42.5, 349.1], [-38.5, 361.9], [-23.5, 390.7], [2.5, 404.9], [35, 365.2], [38, 362.9], [40.5, 357], [42.5, 349.1], [45, 330]],
    tops: [[-45, 5], [-30, 5], [-29, 8], [18, 8], [19, 18], [45, 18]],
    backstop: 60.5, wallColor: 0x1f4a38,
    marks: [[-42.5, '347'], [-20, '390'], [-1, '396'], [20, '370'], [42.5, '350']],
    look: {
      seats: [0x245a45], wall: 0xc9b18e, facade: 'PANEL', ground: 0x76787a, crowd: 0.52,
      plan: {
        stands: [
          ...deck([[66, 25], [90, 28], [135, 29], [180, 26], [225, 29], [270, 28], [294, 25]], { d0: 0, slope: 0.26, colors: [0x245a45] }),
          ...tier([[72, 28, 38], [135, 31, 40], [180, 28, 37], [225, 31, 40], [288, 28, 38]], { y0: 10.4, slope: 0.4, colors: [0x245a45], fascia: 0x9f3038 }),
          ...tier([[78, 34, 54], [100, 38, 59], [180, 35, 56], [260, 38, 59], [282, 34, 54]], { y0: 18.4, slope: 0.58, colors: [0x245a45], fascia: 0xd9cdb4, open: true, skirt: 14 }),
          // 左翼：投球練習場の奥の2段
          { from: -58, to: -36, d0: [16, 14], d1: [34, 32], y0: 4.6, slope: 0.36, colors: [0x245a45] },
          // 右翼の高い席
          { from: 22, to: 66, d0: [1, 0], d1: [38, 36], y0: 5.8, slope: 0.36, colors: [0x245a45] },
          // 中堅の芝の斜面（打者の背景）
          { from: -8, to: 21, d0: 2, d1: 34, y0: 0.6, slope: 0.16, colors: [0x4f7f3f], turf: 0x4f7f3f, crowd: 0 },
        ],
        roofs: [{ from: 72, to: 288, d0: [50, 51], d1: [66, 67], y0: 35.8, y1: 34, color: 0xdcd6c6, frame: 0xcfc6b2, post: 31 }],
        bands: [{ from: 78, to: 284, d: 34.6, y: 16.6, h: 1, colors: [0x9f3038, 0x1a2c50, 0x9f3038], led: true }],
      },
      board: { shape: 'WIDE', color: 0x2a2422, lineups: 0x9f2a32, width: 44, h: 20, deg: 24, back: 39.4, y: 16, foot: { w: 46, color: 0x7a6b5a } },
      scenery: [{ k: 'TOWN', r: 420, yaw: 10, tall: 0.3, near: 330 }],
    },
    ground: {
      dirt: 0xb06a48, turf: 0x4f7f3f, mow: mow('CHECKER', 6, 0.07), foul: { wide: 12.8, pole: 1.7, bend: 26 }, rail: 0x1f4a38, dugout: 0x8f2a30,
      track: { out: 5.2, side: 4, back: 4.4, color: 0xa25a42 },
    },
    build(b) {
      // 左翼の画面と、左中間の投球練習場
      b.screen(-34, 155, 11, 30, 14, { colors: [0x9f2a32, 0x1a2c50, 0x9f2a32] }); for (const k of [-12, 0, 12]) { const [x, , z] = b.at(-34 + k * 0.36, 156); b.beam([x, 0, z], [x, 11, z], 1, 0x7a6b5a); }
      b.prism([[-70, 100], [-46, 119], [-54, 131], [-79, 110]], 0, 0.05, 0x4f7f3f); b.boxAt(-66, -121, 26, 3.4, 4, -0.66, 0x2f7f70, { y: 0.2 });
      // 左中間：赤茶の岩山と、流れ落ちる水、ふき上がる噴水、松の木
      // 奥へ高くなる斜面に、丸みのある砂色の大岩が積み重なり、左の斜面はつたがおおう
      const slope = (d: number, r: number) => Math.max(0, (r - 121) * 0.34) * (1 - 0.35 * Math.abs((d + 19) / 10));
      for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { const [d, r] = [-29 + i * 2.2, 122 + j * 4.6]; const q = [b.at(d, r, slope(d, r)), b.at(d + 2.2, r, slope(d + 2.2, r)), b.at(d + 2.2, r + 4.6, slope(d + 2.2, r + 4.6)), b.at(d, r + 4.6, slope(d, r + 4.6))]; b.mesh().quad(q[0], q[1], q[2], q[3], d < -24 || (i + j) % 5 === 0 ? 0x4a6b34 : 0x8f7a5e); }
      for (let i = 0; i < 92; i++) { const [d, r] = [-26 + 16.5 * b.rnd(), 122.5 + 27 * Math.sqrt(b.rnd())]; const p = b.at(d, r); const w = 1.4 + 2.6 * b.rnd(); b.boulder(p[0], slope(d, r) - 0.6, p[2], w, w * (0.8 + 0.5 * b.rnd()), [0xc4a988, 0xb39877, 0xd0b896, 0xa88c6c][i % 4]); }
      for (const [d, r, w] of [[-21, 150, 4.6], [-19, 152, 5.4], [-16.6, 150, 4]] as const) { const p = b.at(d, r); b.boulder(p[0], slope(d, r) - 0.8, p[2], w, w * 1.25, 0xb79c7a); }
      // 岩のあいだを細く流れ落ちる水と、手前の噴水
      for (const [d, w] of [[-20.6, 1.7], [-17.2, 1.4], [-14, 1.1]] as const) { let q = b.at(d, 147, slope(d, 147) + 1.6); for (let k = 1; k <= 6; k++) { const [d2, r2] = [d + Math.sin(k * 1.7) * 0.7, 147 - k * 4]; const p = b.at(d2, r2, slope(d2, r2) + 1.5 - k * 0.1); b.beam(q, p, w, k % 2 ? 0xdfeaec : 0xc4d8dd); q = p; } }
      for (const d of [-23, -19, -15.4]) b.jet(b.at(d, 124, 1.6), 9);
      for (let i = 0; i < 34; i++) { const [d, r] = [-29 + 6.5 * b.rnd(), 123 + 26 * b.rnd()]; const p = b.at(d, r); b.tree(p[0], p[2], 2.4 + 1.4 * b.rnd(), 1.9 + b.rnd(), { y: slope(d, r) - 0.8, light: 0.24 }); }
      b.grove(-30, -10, 150, 164, 14, [9, 14], { cone: true });
      b.box(6, 158, 60, 7, 8, 0xc9b18e, { skin: 'STONE' }); b.grove(-6, 18, 148, 156, 16, [6, 9]);
      // 照明
      b.lampRail(95, 118, 36, 42, 43.8, { color: 0xd8d2c2, foot: 37 }); b.lampRail(242, 266, 34, 42, 43.8, { color: 0xd8d2c2, foot: 37 }); b.banks([[117, 56, 19, 42.2, 43.9], [-117, 56, 19, 42.2, 43.9]], { color: 0xd8d2c2, foot: 37, posts: 4 });
      b.banks([[-27, 164, 10, 44, 52], [23, 153, 15, 44, 51.5]], { color: 0xd8d2c2, posts: 2, thick: 0.9 });
      // 正面：2つの大きな赤い帽子（図柄なし）と、バットの柱の屋根
      for (const s of [-1, 1]) {
        b.ball(s * 29, 5.2, 116, 9, 0xa52a32, 0.86); b.drum(s * 29, 116, 9.1, 9.1, 3.6, 5.2, 0xa52a32, 20); b.boxAt(s * 29, 107, 13, 0.8, 8, 0, 0xa52a32, { y: 4 });
        for (let i = 0; i < 4; i++) b.beam([s * (74 + i * 5), 0, 34 + i * 12], [s * (74 + i * 5), 14, 34 + i * 12], 1.3, 0xd8b98a);
      }
      const [gx, , gz] = b.against(180, 12); b.boxAt(gx, gz, 58, 15, 12, 0, 0xc9b18e, { skin: 'STONE' });
      // 駐車場の一角に立つ、2本足を合わせた鉄骨の塔（輪などの図柄は省く）
      const [tx, , tz] = b.at(37, 330);
      for (const s of [-1, 1]) { b.beam([tx + s * 14, 0, tz], [tx, 66, tz], 3, 0xb03a40); for (let y = 6; y < 60; y += 8) b.beam([tx + s * 14 * (1 - y / 66), y, tz], [tx - s * 14 * (1 - (y + 8) / 66), y + 8, tz], 0.6, 0xb03a40); }
      b.beam([tx - 8.6, 25, tz], [tx + 8.6, 25, tz], 2.4, 0xb03a40);
      // 四方の広い駐車場、やしの木、高速道路、遠くの山
      for (let i = 0; i < 260; i++) { const [x, , z] = b.at(i * 1.385, 215 + 160 * b.rnd()); b.boxAt(x, z, 1.9, 1.4, 4.4, 0.77, [0xd9dbdc, 0x8d1f24, 0x2b4468, 0x33373a, 0xa8adb0][i % 5]); }
      for (let i = 0; i < 64; i++) { const [x, , z] = b.at(i * 5.6, 196 + (i % 3) * 58); b.palm(x, z, 13 + b.rnd() * 5); }
      b.range(-70, 80, 448, 26, 0x9b8f7c); b.path([[40, 400], [300, 260], [400, 60]], 34, 0x9a9b98, 0.06);
      b.tower(20, 395, 40, 38, 30, 0xb9ad98); b.tower(10, 400, 36, 46, 30, 0x9fb1ba, { skin: 'GLASS' }); b.tower(-20, 400, 50, 34, 30, 0xc9c1ae);
    },
  }),
  park({
    id: 'ath', apron: { from: 118, to: 262, lots: true }, league: 'AL', name: 'サターヘルス・パーク', capacity: 14014,
    note: 'Sutter Health Park（アスレチックス）。2000年開場のマイナーの球場。ラスベガスの新球場ができるまでの本拠地。右翼は芝生席。',
    fence: [[-45, 330], [-22, 380], [0, 403], [22, 380], [45, 325]],
    tops: [[-45, 8], [45, 8]],
    backstop: 58, wallColor: 0x1f4a3a,
    marks: [[-42.5, '330'], [-22, '380'], [0, '403'], [22, '380'], [42.5, '325']],
    look: {
      seats: [0x1f4f3b], wall: 0xb98f72, facade: 'BAYS', ground: 0x8d8a7c, crowd: 0.62,
      plan: {
        stands: [
          ...deck([[106, 12], [116, 24], [130, 27], [180, 26], [235, 27], [256, 25], [270, 22]], { d0: 0, slope: 0.32, colors: [0x1f4f3b] }),
          ...tier([[118, 28, 34], [180, 28, 34], [262, 28, 34]], { y0: 10.4, slope: 0.3, colors: [0x1f4f3b], fascia: 0xc9c5b6 }),
          // 右翼：芝の土手
          { from: 22, to: 104, d0: [0.4, 0.4], d1: [22, 20], y0: 2.2, slope: 0.18, colors: [0x5f9148], turf: 0x5f9148, crowd: 0.6 },
          // 左翼の小さな席と店
          { from: -56, to: -40, d0: 7, d1: 17, y0: 2.8, slope: 0.36, colors: [0x1f4f3b] },
        ],
        roofs: [{ from: 122, to: 260, d0: [27, 27], d1: [38, 38], y0: 17.4, y1: 16.4, color: 0xd9d3c2, frame: 0x2a5a48, post: 12 }],
        walls: [{ from: 120, to: 262, d: 38.5, y1: 15, color: 0xcfc7b2, facade: 'BRICK' }],
      },
      board: { shape: 'WIDE', color: 0x1f3a31, lineups: 0x1f5a44, width: 27.4, h: 11, deg: 13, back: 14, y: 9, legs: true },
      scenery: [{ k: 'WOODS', from: -180, to: 180, near: 300 }],
    },
    ground: {
      dirt: 0xb0744f, turf: 0x4a7f3b, mow: mow('CHECKER', 6, 0.06), foul: { wide: 13.4, pole: 2, bend: 26 }, rail: 0x1f4a3a, dugout: 0x1f3a31,
      track: { out: 4.8, side: 4, back: 4.4, color: 0xa56a4b },
    },
    build(b) {
      // 打者の背景の壁と、外野の木立・日よけ
      b.box(0, 127, 24, 9, 1.4, 0x1c3d30); b.grove(-12, 34, 146, 175, 40, [9, 16]); b.grove(34, 78, 132, 165, 34, [8, 14]);
      b.box(-9, 152, 11, 6, 24, 0x55606a, { y: 4 }); b.box(-32, 156, 32, 8, 22, 0xc9c1ae, { skin: 'GRID', turn: -8 });
      for (const [x, n] of [[-70, 116], [-60, 124]]) b.boxAt(x, -n, 9, 4, 6, 0.7, 0x2f7f60);
      b.box(28, 138, 12, 3.4, 5, 0x3f8f9a, { y: 1.6 }); b.box(42, 124, 11, 3.4, 5, 0x3f8f9a, { y: 1.6 });
      // 正面：窓の並ぶ低い壁の前に、緑の屋根の入口
      const e = b.against(180, 9); b.boxAt(e[0], e[2], 62, 7, 8, 0, 0xcfc8b4, { skin: 'GRID' }); b.boxAt(e[0], e[2], 64, 0.9, 9, 0, 0x3a4744, { y: 7 });
      b.boxAt(e[0], e[2] + 7, 17, 5, 8, 0, 0xe2dcc6, { skin: 'GRID' }); b.drum(e[0], e[2] + 7, 12.4, 3, 5, 8.6, 0x2f6a56, 4);
      // 三塁側の白い帆の屋根
      const p = b.ring(-84, 12); b.drum(p[0], p[2], 9, 1, 8, 14, 0xf0f1ef, 6); b.beam([p[0], 0, p[2]], [p[0], 15, p[2]], 0.5, 0xd9dcdc);
      // 照明柱
      b.banks([[-18, 140, 7, 30.6, 37.2], [19, 141, 7, 30.6, 36.6]], { color: 0x9aa1a4, style: 'MAST', thick: 0.9 });
      b.banks([[-129, 67, 7, 39, 45], [-64, 97, 7, 38.4, 44.4], [64, 101, 7, 37.6, 43.6], [128, 72, 7, 41.8, 47.8]], { color: 0x9aa1a4, style: 'MAST', thick: 0.9 });
      // 大きな駐車場、土手の道
      b.ground([[90, -40], [70, -160], [230, -240], [330, -60]], 0x7b7c7b, 0.04);
      for (let i = 0; i < 90; i++) b.boxAt(95 + 170 * b.rnd(), 60 + 120 * b.rnd(), 1.9, 1.4, 4.4, 0.3, [0xd9dbdc, 0x8d1f24, 0x2b4468, 0x33373a, 0xa8adb0][i % 5]);
      // 北を回る道路と、外野の奥を流れる川。その向こうに州都の街
      b.path([[-300, 40], [-130, 175], [-40, 235], [60, 330]], 18, 0x85868a);
      const W = 0x5a7a72;
      b.ground([[-10, 400], [60, 250], [140, 130], [180, 0], [190, -300], [260, -330], [246, 0], [205, 150], [130, 280], [70, 420]], W, 0.05);
      // 川にかかる金色の橋：2本の塔と、つり上がる橋げた
      const [bx, bz] = [128, -192];
      for (const s of [-1, 1]) { const [x, z] = [bx + s * 13 * 0.7, bz - s * 13 * 0.3]; b.boxAt(x, z, 4, 25, 4, -0.4, 0xd9aa3c); b.boxAt(x, z, 5, 1.6, 5, -0.4, 0xe8c25c, { y: 25 }); }
      b.path([[60, 158], [215, 240]], 13, 0xc99a34, 9);
      b.boxAt(bx, bz, 20, 2, 3, -0.49, 0xd9aa3c, { y: 18 });
      // 正面から右：都心の高層ビル
      b.far(33, 900, 46, 129, 42, 0x8fa9b2, { skin: 'GLASS', top: 'STEP' }); b.far(39, 950, 44, 128, 40, 0xc9b592, { top: 'CROWN' }); b.far(28, 1050, 42, 113, 40, 0xb7a58c, { top: 'STEP' }); b.far(45, 820, 42, 109, 38, 0x6f8894, { skin: 'GLASS' });
      b.far(24, 800, 40, 90, 40, 0xc4b49c, { top: 'SPIRE' }); b.far(50, 1000, 40, 116, 40, 0x9fb1ba, { skin: 'GLASS' }); b.far(18, 900, 70, 45, 40, 0xc9a46a, { skin: 'GRID' });
      b.downtown(8, 66, 300, 400, 20, [14, 34], [0xc4b49c, 0xb7a58c, 0x9fb1ba]);
      b.grove(-120, 200, 112, 190, 80, [8, 14]);
    },
  }),
  park({
    id: 'sea', league: 'AL', name: 'T-モバイル・パーク', capacity: 47368,
    note: 'T-Mobile Park（シアトル・マリナーズ）。1999年開場、旧セーフコ・フィールド。右翼の外の線路の上へ開く大屋根。',
    fence: [[-45, 331], [-44, 336.6], [-43, 337.3], [-22, 372.7], [-14.5, 385.5], [-2, 405.2], [20, 379.6], [45, 326]],
    tops: [[-45, 8], [45, 8]],
    backstop: 69, wallColor: 0x1d4740,
    marks: [[-42.5, '331'], [-20, '378'], [0, '401'], [20, '381'], [42.5, '326']],
    look: {
      seats: [0x24523f], wall: K.brick, facade: 'BAYS', ground: 0x808486, crowd: 0.52,
      plan: {
        stands: [
          ...deck([[24, 24], [48, 25], [78, 24], [98, 28], [135, 29], [180, 24], [225, 29], [258, 28], [278, 22]], { d0: 0, slope: 0.26, colors: [0x24523f] }),
          ...tier([[96, 29, 38], [135, 31, 41], [180, 27, 37], [225, 31, 41], [266, 29, 38]], { y0: 10.8, slope: 0.4, colors: [0x24523f], fascia: 0x1f5f5c }),
          ...tier([[84, 32, 53], [110, 36, 58], [180, 33, 54], [250, 36, 58], [272, 32, 52]], { y0: 19.2, slope: 0.6, colors: [0x24523f], fascia: 0xd3d6d2, open: true, skirt: 19 }),
          ...tier([[26, 26, 44], [50, 27, 47], [80, 28, 48]], { y0: 12.8, slope: 0.52, colors: [0x24523f], fascia: 0xd3d6d2, open: true, skirt: 12 }),
          { from: -33, to: -21, d0: [15, 9], d1: 24, y0: 4.4, slope: 0.34, colors: [0x24523f] },
          { from: 8, to: 22, d0: 1, d1: [18, 24], slope: 0.34, colors: [0x24523f], bench: true },
        ],
        roofs: [
          { from: 88, to: 270, d0: [45, 45], d1: [61, 61], y0: 36.6, y1: 35.2, color: 0xe3e6e4, frame: 0x3f7a74, post: 32 },
          { from: 28, to: 78, d0: [38, 41], d1: [51, 53], y0: 27, y1: 26, color: 0xe3e6e4, frame: 0x3f7a74, post: 22 },
        ],
        bands: [{ from: 88, to: 268, d: 32.4, y: 17.4, h: 1, colors: [0x0f3a4a, 0x12605c, 0x0f3a4a], led: true }],
      },
      board: { shape: 'WIDE', color: 0x182a32, lineups: 0x12605c, width: 61.4, h: 17.3, deg: 5, back: 29, y: 15.5, foot: { w: 60, color: 0x2a4a48 } },
      scenery: [{ k: 'TOWN', r: 420, yaw: 49, tall: 0.5, near: 260 }],
    },
    ground: {
      dirt: 0xb4703f, turf: 0x3f7a3c, mow: mow('CHECKER', 6, 0.08), foul: { wide: 14.8, pole: 1.8, bend: 27 }, rail: 0x1d4740, dugout: 0x182a32,
      track: { out: 4.8, side: 3.8, back: 4.4, color: 0x9c5540 },
    },
    net: { top: 4.1 },
    build(b) {
      const T = 0x3f7a74;
      // 左翼：投球練習場、手動の経過の板、赤い鉄骨の通路
      b.prism([[-68, 98], [-34, 121], [-41, 133], [-77, 107]], 0, 0.05, 0x4f8a44); b.boxAt(-60, -119, 40, 3, 4, -0.6, 0x24423c, { y: 0.4 });
      b.boxAt(-69, -128, 60, 9, 7, -0.62, 0xb0a48e, { skin: 'GRID' }); b.boxAt(-66, -124, 34, 6, 0.6, -0.62, 0x1d3a36, { y: 9.4 });
      for (let r = 0; r < 3; r++) for (let i = 0; i < 8; i++) b.boxAt(-66 + (i - 3.5) * 3.2, -(123.4 + (i - 3.5) * 2.3), 2.6, 1.1, 0.4, -0.62, 0xdfe2d6, { y: 10.2 + r * 1.7 });
      // 打者の背景の、暗い緑の斜面と木
      b.prism([[-20, 124], [15, 124], [17, 138], [-22, 138]], 0, 3, 0x2f5f3c); b.grove(-9, 6, 127, 137, 18, [5, 7], { cone: true });
      // 照明
      b.eaves(0.9, 2, T, 1.6);
      // 右翼の外へ開いた大屋根：緑がかった鉄骨の骨組みに白い屋根。線路の上にかかる
      const [ux, un] = [0.764, -0.646];
      const [vx, vn] = [0.646, 0.764];
      const P = (u: number, v: number): [number, number] => [54 + ux * u + vx * v, 132 + un * u + vn * v];
      for (const [v0, v1, y] of [[4, 66, 58], [50, 118, 65], [104, 172, 58]] as const) {
        b.roofPanel([P(-118, v0), P(118, v0), P(118, v1), P(-118, v1)], [y, y, y, y], 9, 0x868a86, { truss: 0x53807c, solid: 0xdfe4e2, bays: 3, thick: 1.4 });
        for (const v of [v0 + 2, v1 - 2]) for (const s of [-1, 1]) { const [x, n] = P(s * 116, v); b.beam([x, 0, -n], [x, y, -n], 3.2, T); const [x2, n2] = P(s * 104, v); b.beam([x, y * 0.55, -n], [x2, y + 1, -n2], 1.4, T); }
      }
      for (const s of [-1, 1]) { const [p, q] = [P(s * 116, 0), P(s * 116, 176)]; b.beam([p[0], 32, -p[1]], [q[0], 32, -q[1]], 3, T); }
      // いちばん手前の屋根の上に立つ、弓なりの大きな骨組み
      for (const v of [4, 66]) for (let i = 0; i < 16; i++) { const e = (k: number, up: number): P3 => { const [x, n] = P(-116 + (k / 16) * 232, v); const c = 1 - (k / 8 - 1) ** 2; return [x, 58 + 9 * c + up * (2 + 13 * c), -n]; }; b.beam(e(i, 1), e(i + 1, 1), 1.5, 0x5b6f6d); b.beam(e(i, 0), e(i + 1, 1), 0.6, 0x5b6f6d); b.beam(e(i + 1, 0), e(i + 1, 1), 0.6, 0x5b6f6d); }
      // 屋根の正面をふさぐ灰色の板（下のふちは水平、上は弓なり）と、その上半分の三角の骨組み
      { const e = (k: number, t: number): P3 => { const [x, n] = P(-114 + (k / 24) * 228, 2.4); const c = 1 - (k / 12 - 1) ** 2; const [lo, hi] = [56 - 9 * Math.sqrt(Math.max(0, c)), 57.6 + 9 * c]; return [x, lo + (hi - lo) * t, -n]; };
        for (let k = 0; k < 24; k++) { b.mesh().quad(e(k, 0), e(k + 1, 0), e(k + 1, 0.52), e(k, 0.52), 0x9a9d9b); b.mesh().quad(e(k, 0.52), e(k + 1, 0.52), e(k + 1, 1), e(k, 1), 0xaeb0ac); b.beam(e(k, 0.52), e(k + 1, 0.52), 0.5, 0x6d7371); b.beam(e(k, 0.52), e(k + 0.5, 1), 0.45, 0x4f5856); b.beam(e(k + 0.5, 1), e(k + 1, 0.52), 0.45, 0x4f5856); b.beam(e(k, 1), e(k + 1, 1), 1.3, 0x3d4544); b.beam(e(k, 0), e(k + 1, 0), 0.8, 0x59615f); } }
      // 屋根の下の、横長の照明
      { const [x, n] = P(-2, 3); b.lampAt([x, 43.6, -n], 34, 3, -0.702, 0x3a4046); }
      b.path([P(-300, 30), P(300, 30)], 26, 0x6d655c, 0.05);
      for (let i = 0; i < 9; i++) { const [x, n] = P(-150 + i * 22, 24); b.boxAt(x, -n, 20, 3.8, 3.2, 0.702, [0x8a4a3a, 0x3f6a4a, 0xc08a3a, 0x5a6a78][i % 4], { y: 0.6 }); }
      // 正面の円い入口と、れんがの外壁
      const g = b.against(180, 26); b.drum(g[0], g[2], 17, 17, 0, 21, 0xa35a45, 26, 'ARCHES'); b.drum(g[0], g[2], 18, 18, 21, 22.4, T, 26);
      const q = b.against(220, 10); b.boxAt(q[0], q[2], 96, 26, 10, -0.86, 0xb9afa0, { skin: 'GRID' });
      // 左翼の向こう：隣の競技場（2枚の弓なりの屋根）と、都心の高層ビル、円い塔
      const [fx, , fz] = b.at(-49, 330);
      for (const s of [-1, 1]) { const c = Math.cos(0.855); const d = Math.sin(0.855); const [ox, oz] = [s * 62 * c, -s * 62 * d]; b.boxAt(fx + ox, fz + oz, 40, 26, 120, -0.855 + Math.PI, 0xb0a89c, { skin: 'GRID' }); for (let i = 0; i < 12; i++) { const t = (i / 12) * 2 - 1; const t2 = ((i + 1) / 12) * 2 - 1; const e = (k: number): P3 => [fx + ox + k * 86 * -d * -1 * -1, 27 + 21 * (1 - k * k), fz + oz - k * 86 * c]; b.beam(e(t), e(t2), 3.4, 0xe6e9e8); const f = (k: number): P3 => { const q = e(k); return [q[0] + s * 34 * c, 27, q[2] - s * 34 * d]; }; b.mesh().quad(e(t), e(t2), f(t2), f(t), 0xcfd4d4); } }
      // 通りの向かい（左翼の外）の、低くて長い展示場
      b.box(-46, 206, 150, 13, 44, 0xc9c5ba, { skin: 'GRID' }); b.box(-46, 206, 152, 2.2, 46, 0xe9ebe8, { y: 13 });
      b.avenue(-62, -16, 172, { w: 14 });
      b.far(-57, 1500, 48, 284, 48, 0x20262b, { skin: 'GLASS', top: 'STEP' }); b.far(-61, 1700, 45, 235, 45, 0xb7c3c9, { skin: 'GLASS', top: 'STEP' }); b.far(-54, 1600, 40, 224, 40, 0x7f98a8, { skin: 'GLASS' }); b.far(-65, 1650, 45, 220, 45, 0xc9b9a0, { top: 'SPIRE' });
      b.far(-68, 1250, 36, 141, 30, 0xe4dfd0, { top: 'SPIRE' }); b.far(-51, 1450, 40, 177, 40, 0x9fb1ba, { skin: 'GLASS' }); b.far(-71, 1500, 45, 160, 40, 0x8c979d, { skin: 'GLASS' });
      b.downtown(-84, -36, 340, 420, 26, [20, 56], [0xb7c3c9, 0xc9b9a0, 0x7f98a8, 0xa98f76]);
      b.downtown(-30, 6, 280, 400, 18, [10, 26], [0xb0a89c, 0xa35a45, 0xc9c1ae]);
      b.path([[-300, -20], [-60, -190]], 22, 0x797b7d); b.grove(-170, -110, 125, 150, 34, [8, 12]);
    },
  }),
  park({
    id: 'tex', apron: { lots: true }, league: 'AL', name: 'グローブライフ・フィールド', capacity: 40300,
    note: 'Globe Life Field（テキサス・レンジャーズ）。2020年開場。れんがのアーチと、ガラスの入った開閉式の大屋根。',
    fence: [[-45, 329], [-38, 334], [-22, 372], [-7, 410], [0, 407], [7, 410], [22, 374], [45, 326]],
    tops: [[-45, 8], [45, 8]],
    backstop: 42, wallColor: 0x1f4238, surface: 'ARTIFICIAL_TURF',
    marks: [[-42.5, '329'], [-22, '372'], [0, '407'], [22, '374'], [42.5, '326']],
    look: {
      seats: [0x2f4a40], wall: 0xb06a50, facade: 'ROMAN', ground: 0x8a8984, crowd: 0.6,
      plan: {
        stands: [
          ...deck([[74, 20], [92, 23], [112, 26], [180, 26], [248, 26], [268, 23], [286, 20]], { d0: 0, slope: 0.25, colors: [0x2f4a40] }),
          ...tier([[74, 18, 31], [112, 24, 37], [180, 24, 37], [248, 24, 37], [286, 18, 31]], { y0: 9.5, slope: 0.25, colors: [0x2f4a40], fascia: 0x3b4140 }),
          ...tier([[78, 27, 40], [112, 33, 46], [180, 33, 46], [248, 33, 46], [282, 27, 40]], { y0: 24, slope: 0.39, colors: [0x2f4a40], fascia: 0x3b4140, open: true, skirt: 23 }),
          ...tier([[82, 36, 50], [112, 42, 57], [180, 42, 57], [248, 42, 57], [278, 36, 50]], { y0: 32.3, slope: 0.64, colors: [0x2f4a40], fascia: 0x3b4140, open: true, skirt: 31 }),
          { from: -72, to: -20, d0: [0.4, 6], d1: [20, 21], slope: 0.36, colors: [0x2f4a40] },
          { from: -72, to: -16, d0: 14, d1: 24, y0: 10.4, slope: 0.42, colors: [0x2f4a40], fascia: 0x3b4140, open: true, skirt: 10 },
          { from: -70, to: -10, d0: 27, d1: 34, y0: 21, slope: 0.55, colors: [0x2f4a40], fascia: 0x3b4140, open: true, skirt: 20 },
          { from: 20, to: 72, d0: [6, 0.4], d1: [21, 20], slope: 0.36, colors: [0x2f4a40] },
          { from: 26, to: 74, d0: 22, d1: [42, 44], y0: 14.8, slope: 0.56, colors: [0x2f4a40], fascia: 0x3b4140, open: true, skirt: 12 },
          { from: -14, to: 14, d0: 1, d1: 12, y0: 0.6, slope: 0.24, colors: [0x4c8240], turf: 0x4c8240, crowd: 0 },
        ],
        bands: [{ from: 78, to: 282, d: 32.6, y: 21.6, h: 1.2, colors: [0x1b2c50, 0xa3222a, 0x1b2c50], led: true }, { from: 82, to: 278, d: 41.6, y: 30.6, h: 1, colors: [0x1b2c50, 0xa3222a], led: true }],
      },
      board: { shape: 'WIDE', color: 0x20262e, lineups: 0x1b3a78, width: 45.7, h: 17.7, deg: 26, back: 30, y: 36.5 },
      scenery: [{ k: 'TOWN', r: 420, yaw: 20, tall: 0.25, near: 330 }],
    },
    ground: {
      dirt: 0xa8623f, turf: 0x5f9450, mow: mow('NONE', 6, 0), foul: { wide: 11, pole: 1.7, bend: 21 }, rail: 0x1f4238, dugout: 0x1c2f52,
      track: { out: 4.6, side: 3.6, back: 3.8, color: 0x9c4a34 },
    },
    net: { reach: 58 },
    build(b) {
      b.avenue(-44, 44, 262);
      const B = 0xb06a50;
      const H = 60;
      // 中堅の左の、細く高い縦の画面
      b.screen(-6.5, 154, 14, 6.4, 26, { colors: [0x1b3a78] });
      b.box(0, 135, 50, 11.6, 2, 0x24493c); b.box(0, 134, 24, 5, 1, 0x14211d, { y: 6 }); b.box(0, 143, 58, 13, 12, 0x33443d);
      // 投球練習場
      b.prism([[-60, 106], [-40, 117], [-43, 122], [-63, 111]], 0, 0.05, 0x4c8a48); b.prism([[40, 117], [60, 106], [63, 111], [43, 122]], 0, 0.05, 0x4c8a48);
      // 建物：れんがの下段、奥と右はガラスの上段。白い鉄骨の大屋根（閉じた形）
      const box: [number, number][] = [[-118, 178], [118, 178], [118, -88], [-118, -88]];
      b.shell(box, 0, 22, B, 'BRICK'); b.shell([box[2], box[3]], 22, H, 0xc3d9e4, 'GLASS', false);
      for (let i = 0; i <= 14; i++) { const x = -116 + i * 16.6; b.beam([x, 20, -177], [x, H, -177], 1.3, 0x3c4348); } for (let i = 0; i <= 14; i++) for (const s of [-1, 1]) b.beam([s * 117, 20, 86 - i * 18.6], [s * 117, H, 86 - i * 18.6], 1.3, 0x3c4348);
      for (const y of [22, 41]) { b.beam([-117, y, -177], [117, y, -177], 1, 0x3c4348); for (const s of [-1, 1]) b.beam([s * 117, y, -177], [s * 117, y, 87], 1, 0x3c4348); }
      // 屋根：動く大きな1枚（白い膜の筋）と、固定の部分
      b.roofPanel([[-119, -90], [119, -90], [119, 50], [-119, 50]], [H, H, H, H], 15, 0x7b8387, { truss: 0xc9d0d2, bays: 6 }); b.roofPanel([[-119, 44], [119, 44], [119, 180], [-119, 180]], [H + 5, H + 5, H + 5, H + 5], 15, 0x9fb4c0, { truss: 0xd3dadc, bays: 6 });
      b.ceilingLamps([-96, -58, 58, 96].flatMap((x) => [[x, -34], [x, 14], [x, 66], [x, 118]] as [number, number][]), 55, 13, 3.6);
      // 左翼から中堅へ、窓の前に立つ太いれんがの柱と、上でつながるアーチ
      const post = (deg: number, r: number) => { const p = b.at(deg, r); const yaw = Math.atan2(-p[0], -45 - p[2]); b.boxAt(p[0], p[2], 5.4, 50, 4.4, yaw, 0x6a4337, { skin: 'BRICK' }); b.boxAt(p[0], p[2], 6.4, 15, 5.4, yaw, 0x9c8468, { skin: 'STONE' }); return p; };
      const ps = [-47, -38.5, -30, -21.5, -13, 6, 14, 22].map((g) => post(g, 163 - Math.abs(g + 6) * 0.42));
      for (let i = 0; i + 1 < ps.length; i++) { if (i === 4) continue; const [p, q] = [ps[i], ps[i + 1]]; const yaw = Math.atan2(-(q[2] - p[2]), q[0] - p[0]); const w = Math.hypot(q[0] - p[0], q[2] - p[2]); b.boxAt((p[0] + q[0]) / 2, (p[2] + q[2]) / 2, w, 4, 3, yaw, 0x6a4337, { y: 46, skin: 'BRICK' }); for (let j = 0; j < 8; j++) { const e = (k: number): P3 => { const a = (k / 8) * Math.PI; const t = 0.5 - 0.42 * Math.cos(a); return [p[0] + (q[0] - p[0]) * t, 40 + 6 * Math.sin(a), p[2] + (q[2] - p[2]) * t]; }; b.beam(e(j), e(j + 1), 2, 0x6a4337); } }
      // 大きな画面を屋根からつる鉄骨と、画面の後ろの枠
      const o = b.onBoard(); for (const x of [-19, -6.5, 6.5, 19]) b.beam(o.at(x, 53, -1.4), o.at(x, 70, -1.4), 0.8, 0x3c4348); for (const y of [36.6, 45, 54]) b.beam(o.at(-22.6, y, -1.6), o.at(22.6, y, -1.6), 0.8, 0x3c4348);
      // 外：駐車場、となりの大きな競技場（銀の卵形）と、もとの球場
      const [ax, , az] = b.at(-140, 380); b.drum(ax, az, 96, 104, 0, 34, 0xc3cbd0, 40, 'GLASS'); b.drum(ax, az, 104, 40, 34, 62, 0xe9ecec, 40);
      const [ox, , oz] = b.at(80, 330); b.boxAt(ox, oz, 150, 30, 170, 0.4, B, { skin: 'MASONRY' });
      for (let i = 0; i < 200; i++) { const [x, , z] = b.at(i * 1.8, 235 + 90 * b.rnd()); b.boxAt(x, z, 1.9, 1.4, 4.4, 0.5, [0xd9dbdc, 0x8d1f24, 0x2b4468, 0x33373a, 0xa8adb0][i % 5]); } b.grove(0, 360, 210, 400, 120, [6, 10]);
    },
  }),
];
