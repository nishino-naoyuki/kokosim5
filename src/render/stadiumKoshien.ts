import { stadiumName } from './stadiumName';
import { CPU_CANVAS } from './cpuCanvas';
import * as THREE from 'three';
import { canvasTexture, Mesher, seeded, type P3 } from './meshKit';
import { backWallLength, computeStadiumBoundaryMetrics, fenceDistance, foulWallAt, foulWallNormal, type StadiumBoundaryMetrics, type StadiumSpec } from './stadium';
import type { ScoreboardData, ScoreboardPainter } from './stadiumParts';
import type { StadiumLook } from './stadiumLookKit';
import { towerSpots, type WallSegment } from './stadiumScenery';
import { KOSHIEN_SCREEN as SCREEN, backStandY, outEnds, outlineRadius, outStandY, outSurfaceY, ringPoint, sideStandY } from './standShape';
import { dugoutOf, lineToField } from './openingPlan';
import { SignSheet, type SignStyle } from './signSheet';

/**
 * 阪神甲子園球場だけの作り込み（得点板・バックスクリーン・銀傘・ネット裏の部屋・看板・照明塔・外観・周辺）。
 *
 * 寸法の物差しは、得点板の映像の面（公表の画素数 3720×1040、間隔 8mm ＝ 29.76×8.32m）。本塁の後ろから撮った写真で、
 * この幅に当てて、板・時計塔・背景の壁・看板の位置と大きさを測った。照明塔の高さは公称の44m。
 * 銀傘は 2009年の改修後の形（中段の柱がない片持ち）。看板は位置・大きさ・色だけを実物に合わせ、社名はすべて架空。
 */
export const KOSHIEN = '阪神甲子園球場';

const BODY = 0x605f5e;
const GREEN = 0x2f8b74;
const DEEP = 0x173c33;
const PALE = 0xb9beb9;
const FRAME = 0x24473c;
const [SERIF, SANS] = ['"Yu Mincho", "Hiragino Mincho ProN", "MS Mincho", serif', '"Yu Gothic", "Hiragino Sans", "Meiryo", sans-serif'];

/** 映像の面と、それを囲む本体 m。z は前の面 */
const BOARD = { w: 29.76, h: 8.32, y: 14.7, body: { w: 31, bottom: 13.35, top: 24.1, depth: 5 } };
const DOTS = 86;

const KANJI = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const UMPIRES = ['山下', '大西', '北村', '松尾', '石原', '岡本', '森田', '吉川', '中谷', '西尾', '上田', '宮本', '野口', '堀江', '井上', '長野'];

const shortName = (name: string) => name.replace(/(高等学校|高校|高)$/, '') || name;

/** 映像の面。左に両校の打順（左から一番）、中ほどに審判、右に得点と大会名 */
function paintFace(c: CanvasRenderingContext2D, W: number, H: number, d: ScoreboardData | null, stadium: string) {
  c.fillStyle = '#0a0b0c';
  c.fillRect(0, 0, W, H);
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.fillStyle = '#f6f4ec';
  const text = (str: string, x: number, y: number, size: number, max?: number, weight = 600) => {
    c.font = `${weight} ${Math.round(size * H)}px ${SERIF}`;
    c.fillText(str, x * W, y * H, max && max * W);
  };
  /** 幅いっぱいに字を割り付ける（2文字は両端へ離す） */
  const spread = (str: string, x0: number, x1: number, y: number, size: number) => {
    const chars = [...str];
    if (chars.length === 1) return text(str, (x0 + x1) / 2, y, size);
    const step = (x1 - x0) / (chars.length - 1);
    // 入りきらない字は、高さを保って細くする
    chars.forEach((ch, i) => text(ch, x0 + step * i, y, size, step * 0.97));
  };
  const down = (str: string, x: number, y0: number, y1: number, size: number) => {
    const chars = [...str];
    if (chars.length === 1) return text(str, x, (y0 + y1) / 2, size);
    const step = (y1 - y0) / (chars.length - 1);
    const squash = Math.min(1, step / size);
    chars.forEach((ch, i) => {
      c.save();
      c.translate(0, (y0 + step * i) * H);
      c.scale(1, squash);
      text(ch === 'ー' ? '｜' : ch, x, 0, size);
      c.restore();
    });
  };
  /** メンバー表の、攻撃側の校名といまの打者の下に引く赤い線（得点の欄には引かない） */
  const red = (x0: number, x1: number, y: number) => {
    c.fillStyle = '#e2231a';
    c.fillRect(x0 * W, (y - 0.009) * H, (x1 - x0) * W, 0.018 * H);
    c.fillStyle = '#f6f4ec';
  };
  // 打順。上の段は名前の下に守備番号、下の段は守備番号の下に名前
  const col = (i: number) => 0.175 + i * 0.0304;
  for (let i = 0; i < 9; i++) text(KANJI[i], col(i), 0.085, 0.078);
  ([[d?.nameA, d?.lineupA, 'A'], [d?.nameB, d?.lineupB, 'B']] as const).forEach(([name, lineup, side], r) => {
    if (!name) return;
    const y = r === 0 ? 0.29 : 0.83;
    const short = shortName(name);
    const n = [...short].length;
    spread(short, n <= 2 ? 0.078 : n === 3 ? 0.066 : 0.05, n <= 2 ? 0.115 : n === 3 ? 0.122 : 0.13, y, 0.09);
    lineup?.batters.forEach((b, i) => {
      down(b.name, col(i), r === 0 ? 0.2 : 0.735, r === 0 ? 0.39 : 0.92, 0.088);
      text(b.pos, col(i), r === 0 ? 0.505 : 0.617, 0.092);
      // いまの打者は、名前の下に赤い線
      if (d?.batting === side && lineup.current === i) red(col(i) - 0.0125, col(i) + 0.0125, r === 0 ? 0.438 : 0.972);
    });
    if (d?.batting === side) red(0.046, 0.134, r === 0 ? 0.352 : 0.892);
  });
  // 審判
  c.strokeStyle = '#f6f4ec';
  c.lineWidth = H * 0.006;
  c.strokeRect(0.45 * W, 0.46 * H, 0.098 * W, 0.084 * H);
  c.font = `700 ${Math.round(0.07 * H)}px "Times New Roman", ${SERIF}`;
  c.fillText('UMPIRES', 0.499 * W, 0.505 * H, 0.088 * W);
  const rnd = seeded(`${d?.nameA}${d?.nameB}`);
  const pool = [...UMPIRES];
  ['PL', '1B', '2B', '3B'].forEach((base, i) => {
    const x = 0.4625 + i * 0.0245;
    c.font = `700 ${Math.round(0.07 * H)}px "Times New Roman", ${SERIF}`;
    c.fillText(base, x * W, 0.617 * H, 0.022 * W);
    if (d) down(pool.splice(Math.floor(rnd() * pool.length), 1)[0], x, 0.73, 0.86, 0.082);
  });
  // 回ごとの得点。延長に入ったら、右へ送る
  const innings = Math.max(10, d?.lineA.length ?? 0, d?.lineB.length ?? 0);
  const from = innings - 10;
  const cell = (i: number) => 0.672 + i * 0.0233;
  for (let i = 0; i < 10; i++) text(KANJI[from + i] ?? String(from + i + 1), cell(i), 0.085, 0.076);
  ['計', 'H', 'E'].forEach((s, i) => text(s, cell(10.05 + i * 1.22), 0.085, 0.074));
  ([[d?.nameA, d?.lineA, d?.totalA, d?.hitsA, d?.errorsA], [d?.nameB, d?.lineB, d?.totalB, d?.hitsB, d?.errorsB]] as const).forEach(([name, line, ...sums], r) => {
    if (name === undefined) return;
    const y = r === 0 ? 0.2 : 0.31;
    const short = shortName(name);
    const n = [...short].length;
    spread(short, n <= 2 ? 0.588 : 0.574, n <= 2 ? 0.638 : 0.646, y, 0.086);
    for (let i = 0; i < 10; i++) if (line?.[from + i]) text(line[from + i]!, cell(i), y, 0.105);
    sums.forEach((v, i) => text(String(v), cell(10.05 + i * 1.22), y, 0.105, 0.024));
  });
  // 大会名と、対戦の案内
  const lines = d ? [d.title ?? stadium, d.sub ?? '', `${shortName(d.nameA)} 対 ${shortName(d.nameB)}`] : ['', stadium, ''];
  text(lines[0], 0.79, 0.505, 0.092, 0.38);
  text(lines[1], 0.79, 0.665, 0.12, 0.38);
  text(lines[2], 0.79, 0.83, 0.1, 0.38);
}

/** 時計塔の面（幅4.0×高さ5.75m）。時計・時計の名・小さなカウントの灯 */
function paintTower(c: CanvasRenderingContext2D, k: number, d: ScoreboardData | null) {
  const [W, H] = [4 * k, 5.75 * k];
  c.fillStyle = '#25282c';
  c.fillRect(0, 0, W, H);
  c.save();
  c.translate(W / 2, 1.62 * k);
  const R = 1.24 * k;
  c.strokeStyle = c.fillStyle = '#f3f2ea';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    if (i % 3 === 0) {
      c.font = `${Math.round(0.52 * k)}px "Century Gothic", ${SANS}`;
      c.fillText(String(i || 12), Math.sin(a) * R * 0.95, -Math.cos(a) * R * 0.95);
    } else {
      c.lineWidth = 0.07 * k;
      c.beginPath();
      c.moveTo(Math.sin(a) * R * 0.86, -Math.cos(a) * R * 0.86);
      c.lineTo(Math.sin(a) * R * 1.08, -Math.cos(a) * R * 1.08);
      c.stroke();
    }
  }
  for (const [a, len, w] of [[(1 + 24 / 60) * (Math.PI / 6), 0.56, 0.17], [(24 / 60) * Math.PI * 2, 0.9, 0.12]] as const) {
    c.lineWidth = w * k;
    c.beginPath();
    c.moveTo(-Math.sin(a) * R * 0.14, Math.cos(a) * R * 0.14);
    c.lineTo(Math.sin(a) * R * len, -Math.cos(a) * R * len);
    c.stroke();
  }
  c.restore();
  c.fillStyle = '#dfe2e0';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `700 ${Math.round(0.5 * k)}px "Times New Roman", ${SERIF}`;
  c.fillText('TOKIWA', W / 2, 3.36 * k, 2.9 * k);
  const rows: [string, number, number, string, string][] = [
    ['B', d?.balls ?? 0, 3, '#57f08a', '#17301f'], ['S', d?.strikes ?? 0, 2, '#ffd84a', '#352d14'], ['O', d?.outs ?? 0, 2, '#ff5b4c', '#351917'],
  ];
  rows.forEach(([label, on, max, lit, off], r) => {
    const y = (4.08 + r * 0.62) * k;
    c.fillStyle = '#f3f2ea';
    c.font = `700 ${Math.round(0.56 * k)}px ${SANS}`;
    c.fillText(label, 0.95 * k, y);
    for (let i = 0; i < max; i++) {
      const x = (1.72 + i * 0.72) * k;
      // ひさしの付いた信号灯
      c.fillStyle = '#050606';
      c.beginPath();
      c.arc(x, y - 0.03 * k, 0.28 * k, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = i < on ? lit : off;
      c.beginPath();
      c.arc(x, y + 0.02 * k, 0.215 * k, 0, Math.PI * 2);
      c.fill();
    }
  });
}

const plane = (g: THREE.Group, w: number, h: number, at: P3, map: THREE.Texture, yaw = 0, transparent = false) => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent, depthWrite: !transparent }));
  mesh.position.set(...at);
  mesh.rotation.y = yaw;
  g.add(mesh);
  return mesh;
};

export function buildKoshienBoard(parent: THREE.Group, spec: StadiumSpec, look: StadiumLook, faceName: string): ScoreboardPainter {
  const g = new THREE.Group();
  parent.add(g);
  const m = new Mesher();
  const front = -(spec.center + (look.board.back ?? 34));
  const { w: bw, bottom, top, depth } = BOARD.body;
  const mid = front - depth / 2;
  const EDGE = 0x747372;
  // 本体。上の縁は少し張り出し、側面には縦の筋が並ぶ
  m.box([0, bottom, mid], bw, top - bottom, depth, 0, BODY);
  m.box([0, top - 0.42, mid], bw + 0.9, 0.42, depth + 0.9, 0, EDGE);
  m.box([0, top - 0.72, mid], bw + 0.4, 0.3, depth + 0.4, 0, BODY);
  m.box([0, bottom, mid + 0.1], bw + 0.3, 0.26, depth + 0.3, 0, EDGE);
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) m.box([s * (bw / 2 + 0.05), bottom + 0.4, mid - depth / 2 + 0.3 + i * 0.55], 0.12, top - bottom - 1.2, 0.22, 0, EDGE);
  // 映像の面を囲む、ひと回り深い枠
  const rim = (BOARD.y - 0.1);
  for (const y of [rim, BOARD.y + BOARD.h]) m.box([0, y, front + 0.03], BOARD.w + 0.3, 0.12, 0.14, 0, EDGE);
  // 時計塔。両肩に一段低い部分がつく
  m.box([0, top, mid], 6.4, 2.75, depth, 0, BODY);
  m.box([0, top + 2.75, mid], 7.1, 0.36, depth + 0.6, 0, EDGE);
  m.box([0, top - 1.35, mid + 0.35], 4.2, 5.85, depth + 0.7, 0, BODY);
  m.box([0, top + 4.5, mid + 0.35], 4.95, 0.4, depth + 1.4, 0, EDGE);
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) m.box([s * 3.24, top + 0.1, mid - depth / 2 + 0.4 + i * 0.6], 0.1, 2.5, 0.22, 0, EDGE);
  // 旗ざお。中央がいちばん高い
  const FLAGS: [number, number, number | null][] = [[-14.2, 28.4, 0xe8463c], [-7.1, 32, 0x3bb06a], [7.1, 32, 0xffffff], [14.2, 28.4, 0x3d74dc]];
  for (const [x, y, flag] of FLAGS) {
    m.beam([x, top, mid], [x, y, mid], 0.13, 0xd4d8d8);
    if (flag !== null) for (let i = 0; i < 4; i++) {
      const q = (k: number, h: number): P3 => [x + 0.08 + k * 0.5, y - 0.25 - h - k * 0.07, mid + Math.sin(k * 1.5) * 0.16];
      m.quad(q(i, 1.3), q(i + 1, 1.3), q(i + 1, 0), q(i, 0), flag);
    }
  }
  m.beam([0, top + 4.9, mid], [0, 36, mid], 0.15, 0xd4d8d8);
  const hinomaru = plane(g, 2.6, 1.75, [1.4, 34.95, mid], canvasTexture(192, 128, (c) => {
    c.fillStyle = '#f4f5f2';
    c.fillRect(0, 0, 192, 128);
    c.fillStyle = '#cf2b34';
    c.beginPath();
    c.arc(96, 64, 38, 0, 7);
    c.fill();
  }), 0.25);
  hinomaru.material.side = THREE.DoubleSide;
  // 板の下の緑の壁。前は、見物の通れる広い通路
  m.box([0, 0, mid - 0.2], 29.4, bottom, depth - 0.6, 0, GREEN);
  m.box([0, SCREEN.deck, front - 0.42], 29.4, 0.3, 0.5, 0, DEEP);
  g.add(m.build());

  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.round(BOARD.w * DOTS), Math.round(BOARD.h * DOTS)];
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  plane(g, BOARD.w, BOARD.h, [0, BOARD.y + BOARD.h / 2, front + 0.06], tex).name = faceName;
  const K = 96;
  const clock = canvasTexture(4 * K, Math.round(5.75 * K), (c) => paintTower(c, K, null), true);
  plane(g, 4, 5.75, [0, 28.55 - 5.75 / 2, front + 0.73], clock);

  // 板の右下の名と、緑の壁の大きな文字
  plane(g, 5, 0.86, [11.7, bottom + 0.72, front + 0.05], canvasTexture(640, 110, (c) => {
    c.fillStyle = '#d9dcd8';
    c.font = `600 82px ${SERIF}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('つたの葉銀行', 320, 58, 620);
  }), 0, true);
  plane(g, 19, 2.9, [-1.1, 11.15, front - 0.14], canvasTexture(1900, 290, (c) => {
    // 赤い丸に白波の印、2段の英字、斜めの飾り文字
    c.fillStyle = '#d63238';
    c.beginPath();
    c.arc(160, 145, 122, 0, 7);
    c.fill();
    c.strokeStyle = '#f2f3ee';
    c.lineWidth = 17;
    for (const y of [128, 176]) {
      c.beginPath();
      for (let x = 44; x <= 276; x += 4) {
        const wy = y + Math.sin((x - 44) / 18.5) * 15;
        if (Math.hypot(x - 160, wy - 145) < 112) c.lineTo(x, wy);
      }
      c.stroke();
    }
    c.fillStyle = '#c3cbca';
    c.textBaseline = 'middle';
    c.font = `700 104px Arial, ${SANS}`;
    c.fillText('SHIRANAMI', 330, 92, 520);
    c.fillText('ELECTRIC', 330, 200, 520);
    c.transform(1, 0, -0.28, 1, 70, 0);
    c.font = `900 172px ${SANS}`;
    c.lineWidth = 9;
    c.strokeStyle = '#c9d1cf';
    c.strokeText('アルプスビジョン', 900, 152, 900);
    c.fillStyle = '#7f918e';
    c.fillText('アルプスビジョン', 900, 152, 900);
  }), 0, true);

  const paint: ScoreboardPainter = (d) => {
    paintFace(canvas.getContext('2d', CPU_CANVAS)!, canvas.width, canvas.height, d, stadiumName(spec));
    tex.needsUpdate = true;
    paintTower((clock.image as HTMLCanvasElement).getContext('2d', CPU_CANVAS)!, K, d);
    clock.needsUpdate = true;
  };
  paint(null);
  return paint;
}

// ---------------------------------------------------------------------------
// 架空の看板。[地の色, 字の色, 文字]
// ---------------------------------------------------------------------------
type Ad = [string, string, string];
const WHITE = '#eef0ea';
const FENCE_ADS = ['大空ペイント', 'YAMABIKO', '白球スポーツ', 'まつかぜ醤油', 'KOTORI', 'はやぶさ運輸', '日の出シャッター', 'MINAMO', 'いろは薬局', 'つたの葉銀行', '北斗ハム', '朝つゆ茶', 'SHIRANAMI', 'こだま電機', '若草製パン', 'アオゾラ学院', 'みさき水産', '銀傘アルミ', 'HAMAKAZE', '山吹工業'];
const BOARD_ADS: Ad[] = [
  ['#e9ebe6', '#1f4d96', '日の出シャッター'], ['#c9d63a', '#1c2a20', '大空ペイント'], ['#f1f1ec', '#c22c33', 'KOTORI'], ['#244f9f', '#f4f4ef', 'アオゾラ学院'], ['#eef0ea', '#1d6b4c', 'つたの葉銀行'],
  ['#1f8a6b', '#f4f4ef', '銀傘アルミ'], ['#e7e9e4', '#23272b', 'YAMABIKO'], ['#2b3f8f', '#ffe15a', '北斗ハム'], ['#e47a28', '#ffffff', 'こだま電機'], ['#f0efe6', '#b02a30', 'みさき水産'],
  ['#20262b', '#e9d34a', '山吹工業'], ['#e9ebe6', '#274b8c', 'HAMAKAZE'],
];
const ALPS_ADS: Ad[] = [
  ['#1f8a6b', '#f4f4ef', '明日葉生命'], ['#2453a6', '#ffffff', 'エスペラ不動産'], ['#e9ebe6', '#1f8a6b', '大日化工'], ['#27408c', '#ffffff', 'みなと労金'], ['#e8c93a', '#23272b', '関屋外装'],
  ['#e9ebe6', '#b5262d', '松風酒造'], ['#f0efe6', '#1f4d96', 'ホテル白鷺'], ['#e9ebe6', '#23272b', 'TSUBAME'], ['#3a3f8c', '#ffffff', 'さざなみ生花'], ['#1d2328', '#e8d13f', 'ZEFYR'],
];
const HUNG_ADS: Ad[] = [['#eceeea', '#244b96', '銀傘アルミ'], ['#cfdc2f', '#1b2b22', '白波化学'], ['#d2343a', '#ffffff', 'ABE'], ['#eceeea', '#1c7a52', 'わかば共済'], ['#d9dd3a', '#1b2b22', '港南大学'], ['#e6e9ea', '#2c4d84', 'いずみ造船']];
const ROOM_ADS = ['千草商会', '夕凪建設', '千鳥製薬', 'ROCKBOLT', '森川組', '北浜建設', '梶本工業', 'ヤマトキ'];
const TOWER_STACK: Ad[] = [['#e8eaeb', '#2b5ea8', 'MARUYA'], ['#2f69b5', '#f4f5f2', '川辺塗料'], ['#e8eaeb', '#c23238', '木の葉ハム'], ['#2a9c7a', '#f4f5f2', '日輪火災'], ['#ef8a2b', '#3a1d12', '黄桜堂']];

/** ベンチの先に続くカメラ席の、外野側の端（ラインに沿って m） */
export const CAMERA_BAY_END = 36;

const at3 = (p: { x: number; z: number }, y: number): P3 => [p.x, y, p.z];
const mix = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** 銀傘のかかる内野席。三塁側の端 → ネット裏 → 一塁側の端を、0〜1 の1本の帯として扱う */
interface Infield {
  total: number;
  at: (t: number, d: number) => { x: number; z: number };
  floor: (t: number, d: number) => number;
}

const REACH = 55;

function infieldOf(spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook): Infield {
  const len = { L: bm.leftSideWallEndS - bm.sideWallStartS, R: bm.rightSideWallEndS - bm.sideWallStartS };
  const arc = bm.back ? backWallLength(bm) + 16 * bm.backstopHalfArc : 2 * (bm.backstopRadius + 8) * backHalf(bm, 8);
  const total = arc + REACH * 2;
  const pick = (t: number): ['LEFT' | 'RIGHT' | 'BACK', number] => {
    const s = t * total;
    if (s < REACH) return ['LEFT', Math.max(0, (REACH - s) / len.L)];
    if (s > REACH + arc) return ['RIGHT', (s - REACH - arc) / len.R];
    return ['BACK', (s - REACH) / arc];
  };
  return {
    total,
    at: (t, d) => ringPoint(spec, bm, look, ...pick(t), d),
    floor: (t, d) => {
      const [zone, u] = pick(t);
      return zone === 'BACK' ? backStandY(bm, look, d) : sideStandY(spec, bm, look, zone === 'LEFT' ? -1 : 1, u, d);
    },
  };
}

function backHalf(bm: StadiumBoundaryMetrics, d: number): number {
  const [r, p] = [bm.backstopRadius + d, bm.foulWallOffset + d];
  const s = Math.sqrt(Math.max(0, r * r - p * p));
  return Math.atan2(s + p, -s + p);
}

// ---------------------------------------------------------------------------
// 銀傘
// ---------------------------------------------------------------------------
/** 屋根の先は、ネット裏のまっすぐな1辺と、両翼のまっすぐな2辺。奥は外周に沿う */
const ROOF = { frontY: 28.4, rearY: 26.9, chordZ: 31, wing: 24, edge: 1.05 };

function addGinsan(g: THREE.Group, m: Mesher, signs: SignSheet, f: Infield, depth: number) {
  const n = Math.round(f.total / 3.2);
  const end = f.at(1, ROOF.wing);
  const wingP = Math.abs(end.x) + end.z;
  const C = -55;
  const rear = (t: number) => f.at(t, depth + 1.6);
  const front = (t: number) => {
    const r = rear(t);
    const [dx, dz] = [r.x, r.z - C];
    const chord = dz > 0 ? (ROOF.chordZ - C) / dz : Infinity;
    const k = Math.min(chord, (wingP - C) / (Math.abs(dx) + dz));
    return { x: dx * k, z: C + dz * k, center: k === chord };
  };
  const p = (t: number, k: number, dy = 0): P3 => {
    const [a, b] = [front(t), rear(t)];
    return [a.x + (b.x - a.x) * k, ROOF.frontY + (ROOF.rearY - ROOF.frontY) * k + dy, a.z + (b.z - a.z) * k];
  };
  // 上の面は、筋の入った金属の板
  const top = new Mesher();
  for (let i = 0; i < n; i++) {
    const [a, b] = [i / n, (i + 1) / n];
    const width = Math.hypot(rear(b).x - rear(a).x, rear(b).z - rear(a).z);
    top.quad(p(a, 0, 1), p(b, 0, 1), p(b, 1, 0.7), p(a, 1, 0.7), 0xffffff, [0, 0, width / 4, 1]);
    // 下の面と、先の白い縁
    m.quad(p(a, 0), p(a, 1), p(b, 1), p(b, 0), 0x37494a);
    m.quad(p(a, 0, -0.12), p(b, 0, -0.12), p(b, 0, ROOF.edge), p(a, 0, ROOF.edge), 0xd3d6d4);
    m.quad(p(a, 0.02, -0.12), p(b, 0.02, -0.12), p(b, 0, -0.12), p(a, 0, -0.12), 0x8b918f);
    m.quad(p(a, 1), p(b, 1), p(b, 1, 0.75), p(a, 1, 0.75), 0xb9bfc0);
    // 梁。先へ向かって細くなり、奥は部屋の屋根に乗る
    if (i % 2 === 0) {
      const foot = p(a, 0.93, -4);
      m.beam(p(a, 0.97, -3.1), p(a, 0.04, -0.5), 0.3, FRAME);
      m.beam(p(a, 0.97, 0), p(a, 0.97, -7), 0.42, FRAME);
      for (let k = 0; k < 4; k++) {
        const [u, v] = [0.12 + k * 0.21, 0.225 + k * 0.21];
        const low = (x: number): P3 => mix(p(a, 0.04, -0.5), p(a, 0.97, -3.1), (x - 0.04) / 0.93);
        m.beam(low(u), p(a, v, -0.1), 0.14, FRAME);
        m.beam(p(a, v, -0.1), low(u + 0.21), 0.14, FRAME);
      }
      m.beam(foot, p(a, 0.62, -0.4), 0.22, FRAME);
    }
    for (const k of [0.16, 0.38, 0.6, 0.82]) m.beam(p(a, k, -0.25), p(b, k, -0.25), 0.2, FRAME);
    m.beam(p(a, 0.72, -2.4), p(b, 0.72, -2.4), 0.2, FRAME);
    // 太陽光パネル。奥半分に、梁3つごとのまとまりで
    if (i % 4 !== 3) for (const k of [0.5, 0.585, 0.67, 0.755, 0.84]) {
      if (front(a).center && k < 0.6) continue;
      top.quad(p(a, k, 1.12), p(b, k, 1.12), p(b, k + 0.066, 1.4), p(a, k + 0.066, 1.4), 0x5d6670, [0.1, 0.1, 0.1, 0.1]);
    }
    // 屋根の上の、点検用の通路の手すり
    m.beam(p(a, 0.05, 1.9), p(b, 0.05, 1.9), 0.06, 0xc9cecd);
    m.beam(p(a, 0.05, 1), p(a, 0.05, 1.9), 0.06, 0xc9cecd);
    // 照明は、両翼の先の上だけに2段
    if (!front(a).center && !front(b).center) {
      const [q, r] = [p(a, 0), p(b, 0)];
      const yaw = Math.atan2(-(r[2] - q[2]), r[0] - q[0]);
      m.beam(p(a, 0.012, 1), p(a, 0.012, 3.05), 0.12, 0xb9bfbe);
      for (const y of [1.75, 2.85]) {
        m.beam(p(a, 0.012, y), p(b, 0.012, y), 0.09, 0xb9bfbe);
        for (const k of [0.17, 0.5, 0.83]) {
          const at = mix(p(a, 0.002, y - 0.32), p(b, 0.002, y - 0.32), k);
          m.box(at, 0.62, 0.62, 0.5, yaw, 0x8d9596);
          m.box([at[0] - Math.sin(yaw) * -0.02, at[1] + 0.05, at[2]], 0.52, 0.5, 0.56, yaw, 0xf8faf4);
        }
      }
    }
  }
  for (const t of [0, 1]) {
    m.quad(p(t, 0, -0.12), p(t, 1, -0.12), p(t, 1, 0.8), p(t, 0, 1.05), 0xd3d6d4);
    for (let k = 0; k < 5; k++) m.beam(mix(p(t, 0.04, -0.5), p(t, 0.97, -3.1), k / 5), p(t, (k + 0.5) / 5, 0), 0.2, FRAME);
  }
  g.add(top.build(canvasTexture(256, 64, (c) => {
    for (let x = 0; x < 256; x += 16) {
      const s = c.createLinearGradient(x, 0, x + 16, 0);
      s.addColorStop(0, '#6f7f8e');
      s.addColorStop(0.3, '#a5b3c0');
      s.addColorStop(1, '#8e9dac');
      c.fillStyle = s;
      c.fillRect(x, 0, 16, 64);
    }
  })));
  (g.children[g.children.length - 1] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>).material.map!.wrapS = THREE.RepeatWrapping;
  // 両翼の下に吊った看板。三塁側・一塁側に6枚ずつ
  for (const side of [0, 1]) HUNG_ADS.forEach(([paper, ink, str], i) => {
    const s = 4 + i * 8.4;
    const mid = side ? 1 - s / f.total : s / f.total;
    const half = 3 / f.total;
    const [l, r] = [mid + half, mid - half];
    signs.quad(p(l, 0.13, -4), p(r, 0.13, -4), p(r, 0.13, -1.1), p(l, 0.13, -1.1), { text: str, paper, ink, w: 6, h: 2.9 }, 0.9);
    for (const t of [l, r]) m.beam(p(t, 0.13, -1.1), p(t, 0.13, 0), 0.08, FRAME);
  });
}

// ---------------------------------------------------------------------------
// ネット裏から両翼へ続く、ガラス張りの部屋（ロイヤルスイート・記者席・放送席）
// ---------------------------------------------------------------------------
function addSuites(g: THREE.Group, m: Mesher, signs: SignSheet, f: Infield, depth: number) {
  const d0 = 36.6;
  const n = Math.round(f.total / 3.2);
  const q = (t: number, d: number, y: number) => at3(f.at(t, d), y);
  const [y0, y1, y2, y3, y4] = [17.1, 18.2, 19, 21.1, 23.1];
  const glass = new Mesher();
  for (let i = 0; i < n; i++) {
    const [a, b] = [i / n, (i + 1) / n];
    const out = i / n < 0.5 ? a : b;
    // 下の黒い帯（横長の映像の面）と、その裏
    m.quad(q(a, d0 - 1, y0 - 0.1), q(b, d0 - 1, y0 - 0.1), q(b, d0 - 1, y1), q(a, d0 - 1, y1), 0x0d0f10);
    m.quad(q(a, d0 - 1, y0 - 0.1), q(b, d0 - 1, y0 - 0.1), q(b, depth, y0 + 0.4), q(a, depth, y0 + 0.4), 0x39413f);
    m.quad(q(a, d0 - 1, y1), q(b, d0 - 1, y1), q(b, d0, y1), q(a, d0, y1), 0xb7b9b4);
    // 明るい腰壁・ガラス・看板の並ぶ暗い壁
    m.quad(q(a, d0, y1), q(b, d0, y1), q(b, d0, y2), q(a, d0, y2), 0xd9d8cf);
    glass.quad(q(b, d0 + 0.05, y2), q(a, d0 + 0.05, y2), q(a, d0 + 0.05, y3), q(b, d0 + 0.05, y3), 0xffffff, [i / 2, 0, (i + 1) / 2, 0.97]);
    m.quad(q(a, d0 - 0.25, y3), q(b, d0 - 0.25, y3), q(b, d0 - 0.25, y4), q(a, d0 - 0.25, y4), 0x1c3a32);
    m.quad(q(a, d0 - 0.25, y3), q(b, d0 - 0.25, y3), q(b, d0 + 0.05, y3), q(a, d0 + 0.05, y3), 0x13211d);
    m.quad(q(a, d0 - 0.25, y4), q(b, d0 - 0.25, y4), q(b, depth + 1, y4 + 0.3), q(a, depth + 1, y4 + 0.3), 0x58625f);
    m.beam(q(a, d0 - 1, y1 + 0.75), q(b, d0 - 1, y1 + 0.75), 0.06, 0xbfc5c2);
    m.beam(q(a, d0 - 1, y1), q(a, d0 - 1, y1 + 0.75), 0.05, 0xbfc5c2);
    // 白い支柱。客席の中に立つのはここだけ
    if (i % 4 === 1) m.beam(q(out, d0 - 0.2, f.floor(out, d0 - 0.2)), q(out, d0 - 0.2, y0), 0.5, 0xd6d8d3);
    // ネット裏のいちばん奥は、外の明かりがもれる
    const mid = Math.abs((a + b) / 2 - 0.5) * f.total;
    if (mid < 34 && i % 4 !== 1) glass.quad(q(b, d0 + 0.2, f.floor(a, d0) + 1), q(a, d0 + 0.2, f.floor(a, d0) + 1), q(a, d0 + 0.2, y0 + 0.1), q(b, d0 + 0.2, y0 + 0.1), 0xa3b8c2, [0.001, 0.995, 0.002, 0.998]);
  }
  for (const t of [0, 1]) m.quad(q(t, d0 - 1, y0 - 0.1), q(t, depth + 1, y0 - 0.1), q(t, depth + 1, y4 + 0.3), q(t, d0 - 0.25, y4), 0x1f4a3e);
  const tex = canvasTexture(1024, 512, (c) => {
    // 4枚の窓で1組。奥は暗い部屋で、机と人の影、天井の明かり
    for (let i = 0; i < 4; i++) {
      const x = i * 256;
      const s = c.createLinearGradient(0, 0, 0, 512);
      s.addColorStop(0, i % 2 ? '#54636a' : '#46545b');
      s.addColorStop(0.5, '#28343a');
      s.addColorStop(1, '#151c20');
      c.fillStyle = s;
      c.fillRect(x, 0, 256, 512);
      c.fillStyle = 'rgba(255,240,196,0.75)';
      if (i !== 2) c.fillRect(x + 40, 44, 150, 12);
      for (const [k, col] of [[0.24, '#8c969a'], [0.66, '#3b474d']] as const) {
        c.fillStyle = col;
        c.beginPath();
        c.ellipse(x + 256 * k, 512, 38, 150, 0, Math.PI, 0);
        c.fill();
        c.fillStyle = '#b08a72';
        c.beginPath();
        c.arc(x + 256 * k, 340, 25, 0, 7);
        c.fill();
      }
      c.fillStyle = 'rgba(205,225,234,0.16)';
      c.beginPath();
      c.moveTo(x + 150, 0);
      c.lineTo(x + 240, 0);
      c.lineTo(x + 110, 512);
      c.lineTo(x + 20, 512);
      c.fill();
      c.fillStyle = '#dfe1da';
      c.fillRect(x, 0, i === 0 ? 26 : 9, 512);
    }
    // 端の1点だけを、光の色に使う
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 4, 6);
  });
  tex.wrapS = THREE.RepeatWrapping;
  g.add(glass.build(tex, true));
  // 帯は、ネット裏のまん中が無地（大会の正式な名前は書かない）。両翼は社名
  const strip = (mid: number, wide: number, d: number, lo: number, hi: number, s: Omit<SignStyle, 'w' | 'h'>) => {
    const cuts = Math.max(1, Math.round(wide / 3));
    for (let i = 0; i < cuts; i++) {
      const [l, r] = [mid + (wide * (0.5 - i / cuts)) / f.total, mid + (wide * (0.5 - (i + 1) / cuts)) / f.total];
      signs.quad(q(l, d, lo), q(r, d, lo), q(r, d, hi), q(l, d, hi), { ...s, w: wide, h: hi - lo }, 1, [i / cuts, (i + 1) / cuts]);
    }
  };
  strip(0.5, 26, d0 - 1.06, y0 - 0.02, y1 - 0.08, { text: '', paper: '#0d0f10', ink: '#f4f1e2' });
  for (const side of [0, 1]) ROOM_ADS.forEach((str, i) => {
    const s = 3.6 + i * 7.6;
    strip(side ? 1 - s / f.total : s / f.total, 5.2, d0 - 0.31, y3 + 0.45, y4 - 0.35, { text: str, paper: null, ink: '#d9d6c4', fit: true });
  });
}

// ---------------------------------------------------------------------------
// 看板の列・照明塔・ポール
// ---------------------------------------------------------------------------
function addTopBoards(m: Mesher, signs: SignSheet, spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook) {
  const board = (l: P3, r: P3, y: number, h: number, [paper, ink, str]: Ad) => {
    const w = Math.hypot(r[0] - l[0], r[2] - l[2]);
    const up = (p: P3, dy: number): P3 => [p[0], y + dy, p[2]];
    signs.quad(up(l, 0), up(r, 0), up(r, h), up(l, h), { text: str, paper, ink, w, h });
    // 裏は骨組み
    const k = 0.35 / w;
    const [nx, nz] = [(r[2] - l[2]) * k, -(r[0] - l[0]) * k];
    const back = (p: P3, dy: number): P3 => [p[0] + nx, y + dy, p[2] + nz];
    m.quad(back(l, 0), back(r, 0), back(r, h), back(l, h), 0x7c8586);
    for (const p of [l, mix(l, r, 0.5), r]) {
      m.beam(back(p, -1.6), back(p, h), 0.14, 0x6d7677);
      m.beam(up(p, -1.2), back(p, -1.2), 0.1, 0x6d7677);
    }
  };
  const [lo, hi] = outEnds(bm, 1);
  const uOf = (deg: number) => ((deg * Math.PI) / 180 - lo) / (hi - lo);
  let k = 0;
  const wrap = look.alps!.wrap;
  // 外野席の上。照明塔の所は、塔の看板に場所をゆずる
  for (const side of [-1, 1]) for (const [a, b] of [[37.6, 34.4], [33.9, 30.7], [30.2, 27], [15.2, 12], [11.5, 8.3]] as const) {
    const d = look.outDepth as number;
    const [da, db] = [Math.max(-45, side * a), side * b];
    const [l, r] = side < 0 ? [da, db] : [db, da];
    const p = (deg: number) => at3(ringPoint(spec, bm, look, 'OUT', Math.max(wrap + 0.004, Math.min(1 - wrap - 0.004, uOf(deg))), d + 0.7), 0);
    board(p(l), p(r), outStandY(spec, look, d) + 1.3, 2.7, BOARD_ADS[k++ % BOARD_ADS.length]);
  }
  // アルプススタンドの上
  for (const zone of ['LEFT', 'RIGHT'] as const) {
    const sign = zone === 'LEFT' ? -1 : 1;
    const len = (sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS) - bm.sideWallStartS;
    const from = (look.alps!.from - bm.sideWallStartS) / len;
    for (let i = 0; i < 5; i++) {
      const [u0, u1] = [from + ((1.02 - from) * (i + 0.04)) / 5, from + ((1.02 - from) * (i + 0.94)) / 5];
      const p = (u: number) => at3(ringPoint(spec, bm, look, zone, Math.min(1, u), look.depth + 0.7), 0);
      const y = sideStandY(spec, bm, look, sign, 0.8, look.depth) + 1.3;
      const [l, r] = sign < 0 ? [p(u0), p(u1)] : [p(u1), p(u0)];
      board(l, r, y, 2.1, ALPS_ADS[i + (sign < 0 ? 0 : 5)]);
    }
  }
  // アルプスと外野席の境の壁
  for (const side of [0, 1]) {
    const u = side ? 1 - wrap + 0.004 : wrap - 0.004;
    const p = (d: number, up: number) => at3(ringPoint(spec, bm, look, 'OUT', u, d), outSurfaceY(spec, look, side ? 1 : 0, d) + up);
    const D = look.depth;
    for (let d = 0.5; d < D - 1; d += 5) {
      const e = Math.min(D, d + 5);
      m.quad(p(d, -2), p(e, -2), p(e, 1.5), p(d, 1.5), 0x1f4a3f);
      m.beam(p(d, 1.5), p(e, 1.5), 0.2, 0x35665a);
    }
    ['若草生命', 'こだま製薬', '日向アセット'].forEach((str, i) => {
      const [a, b] = [D * (0.86 - i * 0.27), D * (0.86 - i * 0.27 - 0.22)];
      const face = (d: number, up: number): P3 => {
        const q = p(d, up);
        return [q[0] * 0.9985, q[1], q[2] * 1.0015];
      };
      const [l, r] = side ? [b, a] : [a, b];
      signs.quad(face(l, -0.5), face(r, -0.5), face(r, 1.2), face(l, 1.2), { text: str, paper: null, ink: WHITE, w: 9, h: 1.7, fit: true });
    });
  }
}

const TOWER = { lampY: 35.7, w: 17, h: 8.2, leg: 3.4 };

function addTowers(g: THREE.Group, m: Mesher, signs: SignSheet, spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook) {
  const STEEL = 0xdfe3e2;
  // 4段の灯。左右のまとまりと、骨組みの見える中央
  const [W, H] = [1088, 525];
  const lamps = canvasTexture(W, H, (c) => {
    c.clearRect(0, 0, W, H);
    c.strokeStyle = '#aeb5b6';
    c.lineWidth = 9;
    for (let r = 0; r < 4; r++) for (const dy of [14, 108]) {
      c.beginPath();
      c.moveTo(0, r * 131 + dy);
      c.lineTo(W, r * 131 + dy);
      c.stroke();
    }
    for (let x = 0; x <= W; x += W / 8) {
      c.beginPath();
      c.moveTo(Math.min(W - 4, x + 4), 0);
      c.lineTo(Math.min(W - 4, x + 4), H);
      c.stroke();
    }
    for (let r = 0; r < 4; r++) for (let i = 0; i < 16; i++) {
      const [x, y] = [(i + 0.5) * (W / 16), r * 131 + 62];
      const middle = i > 4 && i < 11;
      c.fillStyle = '#697173';
      c.fillRect(x - 29, y - 36, 58, 72);
      const s = c.createRadialGradient(x, y, 4, x, y, 30);
      s.addColorStop(0, '#f1f4f2');
      s.addColorStop(0.7, middle ? '#a5adae' : '#c4cbca');
      s.addColorStop(1, '#6f7879');
      c.fillStyle = s;
      c.beginPath();
      c.ellipse(x, y, 26, 31, 0, 0, 7);
      c.fill();
    }
  });
  const mat = new THREE.MeshBasicMaterial({ map: lamps, alphaTest: 0.35, side: THREE.DoubleSide });
  for (const { x, z, deg } of towerSpots(spec, bm, look)) {
    const yaw = Math.atan2(-x, -30 - z);
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const at = (lx: number, y: number, lz = 0): P3 => [x + lx * c + lz * s, y, z - lx * s + lz * c];
    const { leg, lampY, w, h } = TOWER;
    // まっすぐに立つ4本足と、すじかい
    const N = 11;
    for (let i = 0; i < N; i++) {
      const [y0, y1] = [(lampY * i) / N, (lampY * (i + 1)) / N];
      for (const lz of [-1.7, 1.7]) {
        for (const q of [-leg, leg]) m.beam(at(q, y0, lz), at(q, y1, lz), 0.42, STEEL);
        m.beam(at(-leg, y1, lz), at(leg, y1, lz), 0.2, STEEL);
        m.beam(at(i % 2 ? -leg : leg, y0, lz), at(i % 2 ? leg : -leg, y1, lz), 0.18, STEEL);
      }
      for (const q of [-leg, leg]) {
        m.beam(at(q, y0, -1.7), at(q, y1, 1.7), 0.15, STEEL);
        m.beam(at(q, y1, -1.7), at(q, y1, 1.7), 0.15, STEEL);
      }
    }
    // 灯の面。前へ少し傾く
    for (const q of [-leg, leg]) m.beam(at(q, lampY, 0.4), at(q, lampY + h, 1), 0.35, STEEL);
    for (let i = 0; i <= 4; i++) {
      const y = lampY + 0.1 + (i * (h - 0.2)) / 4;
      m.box(at(0, y - 0.06, 0.9), w, 0.1, 1.5, yaw, 0xa7afaf);
    }
    for (const q of [-w / 2, -w / 4, w / 4, w / 2]) m.beam(at(q, lampY, 0.5), at(q, lampY + h, 0.5), 0.16, STEEL);
    const head = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    head.position.set(...at(0, lampY + h / 2, 1.75));
    head.rotation.y = yaw;
    g.add(head);
    m.beam(at(-3, lampY + h, 0.6), at(-3, lampY + h + 3, 0.6), 0.09, STEEL);
    m.beam(at(3, lampY + h, 0.6), at(3, lampY + h + 3, 0.6), 0.09, STEEL);
    const panel = (lx: number, y: number, pw: number, ph: number, style: Omit<SignStyle, 'w' | 'h'>, lz = 2.3) => {
      signs.quad(at(lx - pw / 2, y, lz), at(lx + pw / 2, y, lz), at(lx + pw / 2, y + ph, lz), at(lx - pw / 2, y + ph, lz), { ...style, w: pw, h: ph });
      m.box(at(lx, y - 0.1, lz - 0.32), pw + 0.2, ph + 0.2, 0.4, yaw, 0x8b9394);
    };
    if (Math.abs(deg) > 40) TOWER_STACK.forEach(([paper, ink, str], i) => panel(0, 28 - i * 2.55, 7.6, 2.3, { text: str, paper, ink }));
    else {
      const left = deg < 0;
      // 縦の大きな1枚と、両脇の横長の2枚
      panel(0, 18.6, 7.1, 12.4, left ? { text: '朝つゆ茶', paper: '#e2b93c', ink: '#7a1f1c', vertical: true, band: '#a92a2c' } : { text: '白球王', paper: '#cf3433', ink: '#ffffff', vertical: true, band: '#b32727' });
      const wing: [Ad, Ad] = left ? [['#f1f1ec', '#b5262d', '夕凪信託銀行'], ['#f1f1ec', '#1d2328', 'カナリア警報']] : [['#234fa3', '#ffffff', 'HARUKAZE'], ['#e5d6a2', '#6e3d17', '麦ばたけ']];
      wing.forEach(([paper, ink, str], i) => {
        const lx = i ? 10.4 : -10.4;
        panel(lx, 18.4, 11.2, 6.6, { text: str, paper, ink, band: i && left ? '#b8323a' : undefined }, 1.6);
        for (const q of [-4, 0, 4]) {
          m.beam(at(lx + q, 12, 0.6), at(lx + q, 25, 0.6), 0.22, STEEL);
          m.beam(at(lx + q, 13, -1.6), at(lx + q, 24, 0.6), 0.16, STEEL);
        }
      });
    }
  }
}

// ---------------------------------------------------------------------------
// フェンスの白い文字
// ---------------------------------------------------------------------------
function addFenceLetters(signs: SignSheet, spec: StadiumSpec, bm: StadiumBoundaryMetrics) {
  const width = (s: string, h: number) => [...s].reduce((w, ch) => w + (/[ -~]/.test(ch) ? 0.68 : 1.02), 0) * h;
  // 外野。バックスクリーンの前と、距離の数字の所はあける
  const h = 1.12;
  let k = 0;
  for (const side of [-1, 1]) {
    let s = 13.5;
    for (;;) {
      const str = FENCE_ADS[k % FENCE_ADS.length];
      const w = width(str, h);
      const [a, b] = [s / spec.center, (s + w) / (spec.center - 3)];
      if (b > 0.715) break;
      k++;
      s += w + 2.6;
      const n = Math.max(1, Math.round(w / 2.5));
      const [from, to] = side < 0 ? [-b, -a] : [a, b];
      for (let i = 0; i < n; i++) {
        const p = (t: number, y: number): P3 => {
          const phi = from + (to - from) * t;
          const r = fenceDistance(spec, phi) - 0.1;
          return [r * Math.sin(phi), y, -r * Math.cos(phi)];
        };
        const [l, r] = [i / n, (i + 1) / n];
        signs.quad(p(l, 0.36), p(r, 0.36), p(r, 0.36 + h), p(l, 0.36 + h), { text: str, paper: null, ink: WHITE, w, h, fit: true }, 1, [l, r]);
      }
    }
  }
  // 外野席の最前列の柵に掛かる、小さな看板
  for (const [deg, [paper, ink, str]] of [[-36, ['#d2343a', '#ffffff', 'マルヨシ']], [-14.5, ['#f1f1ec', '#c22c33', 'こむぎ食品']], [14.5, ['#d2343a', '#ffffff', 'カモメ飲料']], [36, ['#f1f1ec', '#2b6fb5', 'すみれ乳業']]] as [number, Ad][]) {
    const p = (dx: number, y: number): P3 => {
      const phi = (deg * Math.PI) / 180;
      const r = fenceDistance(spec, phi) + 1;
      return [r * Math.sin(phi) + dx * Math.cos(phi), y, -r * Math.cos(phi) + dx * Math.sin(phi)];
    };
    signs.quad(p(-2.6, 2.95), p(2.6, 2.95), p(2.6, 4.35), p(-2.6, 4.35), { text: str, paper, ink, w: 5.2, h: 1.4 });
  }
  // 一・三塁側。ダグアウトの先からポールの手前まで
  const low = 0.72;
  for (const sign of [-1, 1] as const) {
    let s = 29;
    const end = (sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS) - 2;
    for (;;) {
      const str = FENCE_ADS[(k * 7 + 3) % FENCE_ADS.length];
      const w = width(str, low);
      if (s + w > end) break;
      k++;
      const n = Math.max(1, Math.round(w / 2));
      for (let i = 0; i < n; i++) {
        const p = (t: number, y: number): P3 => {
          const q = s + w * (sign < 0 ? t : 1 - t);
          const f = foulWallAt(bm, sign, q);
          const o = foulWallNormal(bm, sign, q);
          return [(sign * (q + f)) * Math.SQRT1_2 - o.x * 0.09, y, (-q + f) * Math.SQRT1_2 - o.z * 0.09];
        };
        const [l, r] = [i / n, (i + 1) / n];
        signs.quad(p(l, 0.32), p(r, 0.32), p(r, 0.32 + low), p(l, 0.32 + low), { text: str, paper: null, ink: WHITE, w, h: low, fit: true }, 1, [l, r]);
      }
      s += w + 1.7;
    }
  }
}

// ---------------------------------------------------------------------------
// ベンチのまわり
// ---------------------------------------------------------------------------
function addBenches(m: Mesher, signs: SignSheet, spec: StadiumSpec, bm: StadiumBoundaryMetrics) {
  for (const side of [-1, 1] as const) {
    const dug = dugoutOf(spec, side);
    if (!dug) continue;
    const at = (s: number, p: number, y: number): P3 => {
      const f = lineToField(side, s, foulWallAt(bm, side, s) + p);
      return [f.x, y, f.z];
    };
    // 屋根の上の白い文字は、グラウンドから読める向き
    const [a, b] = side > 0 ? [dug.s1 - 1.5, dug.s0 + 1.5] : [dug.s0 + 1.5, dug.s1 - 1.5];
    const third = (k: number) => a + (b - a) * k;
    for (const [k0, k1] of [[0.04, 0.44], [0.56, 0.96]]) signs.quad(at(third(k0), 0.7, 2.65), at(third(k1), 0.7, 2.65), at(third(k1), 2, 2.66), at(third(k0), 2, 2.66), { text: 'ひまわり製薬', paper: null, ink: WHITE, w: 6, h: 1.3, fit: true });
    // ベンチの先の、一段低いカメラ席。緑の床と、黄色い手すり
    const [s0, s1] = [dug.s1 + 0.25, CAMERA_BAY_END + 0.4];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const [u, v] = [s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n];
      m.quad(at(u, 0.1, 0.3), at(v, 0.1, 0.3), at(v, 3.1, 0.3), at(u, 3.1, 0.3), 0x2c8a78);
      m.quad(at(u, 3.05, 0), at(v, 3.05, 0), at(v, 3.05, 2.45), at(u, 3.05, 2.45), 0x276c58);
      m.beam(at(u, 0.02, 1.62), at(v, 0.02, 1.62), 0.14, 0xe9d84a);
      m.beam(at(u, 0.02, 1.35), at(u, 0.02, 1.62), 0.1, 0xe9d84a);
      m.quad(at(u, 2.2, 0.75), at(v, 2.2, 0.75), at(v, 2.7, 0.75), at(u, 2.7, 0.75), 0x3aa08b);
    }
    m.quad(at(s1, 0, 0), at(s1, 3.1, 0), at(s1, 3.1, 1.6), at(s1, 0, 1.35), 0x276c58);
  }
}

// ---------------------------------------------------------------------------
// バックスクリーン
// ---------------------------------------------------------------------------
function addBatterEye(m: Mesher, signs: SignSheet, spec: StadiumSpec, look: StadiumLook) {
  const z = (d: number) => -(spec.center + d);
  const half = (d: number) => SCREEN.half + d * SCREEN.widen;
  const back = look.board.back ?? 34;
  const top = spec.fenceHeight + 0.3;
  const { box, deck } = SCREEN;
  const [bw, bh] = [16.8, box];
  // フェンスのすぐ後ろの低い段
  m.quad([-half(0), top, z(0.3)], [half(0), top, z(0.3)], [half(2.6), top, z(2.6)], [-half(2.6), top, z(2.6)], 0x2c5147);
  // 打者の背景になる黒い箱。青緑の薄いひさしが前へ出る
  const [f, b] = [z(3.4), z(9)];
  m.quad([-bw / 2, 0, f], [bw / 2, 0, f], [bw / 2, top + 0.4, f], [-bw / 2, top + 0.4, f], 0x20483d);
  m.quad([-bw / 2 + 0.3, top + 0.4, f - 0.9], [bw / 2 - 0.3, top + 0.4, f - 0.9], [bw / 2 - 0.3, bh, f - 0.9], [-bw / 2 + 0.3, bh, f - 0.9], 0x13191a);
  m.quad([-bw / 2, top + 0.4, f], [bw / 2, top + 0.4, f], [bw / 2, top + 0.4, f - 0.9], [-bw / 2, top + 0.4, f - 0.9], 0x2a4a41);
  for (const s of [-1, 1]) {
    m.box([s * (bw / 2 - 0.15), 0, (f + b) / 2 - 0.2], 0.3, bh, f - b + 0.4, 0, 0x20483d);
    for (const x of [0.3, 0.62]) m.box([s * bw * 0.5 * x, top + 0.4, f - 0.82], 0.1, bh - top - 0.4, 0.1, 0, 0x1d2626);
    signs.quad([s * 7.1 - 0.75, top + 0.75, f - 0.8], [s * 7.1 + 0.75, top + 0.75, f - 0.8], [s * 7.1 + 0.75, bh - 0.3, f - 0.8], [s * 7.1 - 0.75, bh - 0.3, f - 0.8], { text: '山吹', paper: null, ink: '#e6cf3f', w: 1.5, h: 2.9, vertical: true });
  }
  m.box([0, bh, (f + b) / 2 + 0.6], bw + 0.9, 0.34, f - b + 1.4, 0, 0x4aa18f);
  m.box([0, bh + 0.34, (f + b) / 2 + 0.4], bw + 0.5, 0.12, f - b + 0.8, 0, 0x2f7f70);
  // 箱の後ろは、得点板の足もとまで続く通路
  const d1 = 9.4;
  m.quad([-half(d1), 0, z(d1)], [half(d1), 0, z(d1)], [half(d1), deck, z(d1)], [-half(d1), deck, z(d1)], GREEN);
  m.quad([-half(d1), deck, z(d1)], [half(d1), deck, z(d1)], [half(back), deck, z(back)], [-half(back), deck, z(back)], PALE);
  for (let i = 0; i <= 14; i++) {
    const x = half(d1) * (i / 7 - 1);
    m.beam([x, deck, z(d1) - 0.2], [x, deck + 1.1, z(d1) - 0.2], 0.06, 0x3a6459);
  }
  for (const y of [0.4, 0.75, 1.1]) m.beam([-half(d1), deck + y, z(d1) - 0.2], [half(d1), deck + y, z(d1) - 0.2], 0.06, 0x3a6459);
  for (const s of [-1, 1]) {
    // 両脇の客席との境。緑の壁が、席の傾きに沿って上がる
    const side = (d: number, up: number): P3 => [s * half(d), Math.max(top, outStandY(spec, look, d)) + up, z(d)];
    for (let d = 0.4; d < back + 4; d += 4) {
      const e = Math.min(back + 4, d + 4);
      const [a, q] = [side(d, 1.1), side(e, 1.1)];
      m.quad([a[0], 0, a[2]], [q[0], 0, q[2]], q, a, GREEN);
      m.beam(a, q, 0.24, 0x3c7566);
      m.beam([a[0], a[1] + 0.9, a[2]], [q[0], q[1] + 0.9, q[2]], 0.07, 0x6f9086);
      m.beam(a, [a[0], a[1] + 0.9, a[2]], 0.07, 0x6f9086);
    }
    // 箱の横の階段と、板の横の階段
    for (let i = 0; i < 12; i++) {
      const y = top + ((deck - top) * (i + 1)) / 12;
      const d = 2.8 + i * 0.56;
      m.box([s * (bw / 2 + 1.35), 0, z(d + 0.28)], 1.5, y, 0.56, 0, i % 2 ? 0xc3c7c1 : 0xaeb3ad);
    }
    m.beam([s * (bw / 2 + 0.6), top + 1.2, z(2.8)], [s * (bw / 2 + 0.6), deck + 1.1, z(9.4)], 0.08, 0x9fb0aa);
    m.quad([s * 13.2, deck, z(back) + 5.5], [s * 14.6, deck, z(back) + 5.5], [s * 14.9, deck + 4, z(back) + 0.4], [s * 13.5, deck + 4, z(back) + 0.4], 0xd3d8d3);
    m.beam([s * 13.1, deck + 1, z(back) + 5.5], [s * 13.4, deck + 5, z(back) + 0.4], 0.08, 0x9fb0aa);
  }
}

// ---------------------------------------------------------------------------
// ネット裏の席まわり
// ---------------------------------------------------------------------------
/** 通路の出入口の上に付く札 */
export interface GateMark { l: P3; r: P3; out: boolean }

function addSeatParts(g: THREE.Group, m: Mesher, signs: SignSheet, f: Infield, gates: GateMark[]) {
  const paper: Ad[] = [['#e8e04a', '#20342b', '入口'], ['#e9ecea', '#1f5fa8', '通路'], ['#d8882d', '#ffffff', '出口'], ['#3d8fc6', '#ffffff', '通路']];
  gates.forEach(({ l, r, out }, i) => {
    const [bg, ink, str] = out ? (['#eceeea', i % 2 ? '#b8323a' : '#2f7d4a', '入口'] as Ad) : paper[i % paper.length];
    // 外野の札は、通路の上に立つ背の高い白い箱
    const h = out ? 2.1 : 1.15;
    const up = (p: P3, y: number): P3 => [p[0], p[1] + y, p[2]];
    // 札の裏
    const len = Math.hypot(r[0] - l[0], r[2] - l[2]);
    const back = (p: P3): P3 => [p[0] + ((r[2] - l[2]) / len) * 0.07, p[1], p[2] + ((r[0] - l[0]) / len) * -0.07];
    m.quad(up(back(l), 0.05), up(back(r), 0.05), up(back(r), h), up(back(l), h), 0x9aa3a0);
    signs.quad(up(l, 0.05), up(r, 0.05), up(r, h), up(l, h), { text: str, paper: bg, ink, w: 1.7, h });
  });
  const q = (t: number, d: number, up = 0): P3 => at3(f.at(t, d), f.floor(t, d) + up);
  // ネット裏の上段は、机の付いた記者席
  const half = 15 / f.total;
  for (let r = 0; r < 7; r++) for (let i = 0; i < 12; i++) {
    const [a, b] = [0.5 - half + (half * 2 * (i + 0.05)) / 12, 0.5 - half + (half * 2 * (i + 0.9)) / 12];
    const d = 24 + r * 1.7;
    m.quad(q(a, d, 0.95), q(b, d, 0.95), at3(f.at(b, d + 0.6), f.floor(b, d) + 0.95), at3(f.at(a, d + 0.6), f.floor(a, d) + 0.95), 0x3d9a92);
    m.quad(q(a, d), q(b, d), q(b, d, 0.95), q(a, d, 0.95), 0x1f5a4d);
  }
  for (const s of [-1, 1]) {
    const t = 0.5 + s * half * 1.04;
    for (let d = 22; d < 35; d += 3) {
      m.quad(q(t, d, -0.2), q(t, d + 3, -0.2), q(t, d + 3, 1.2), q(t, d, 1.2), 0x1d4d41);
    }
  }
  for (let i = 0; i < 10; i++) {
    const [a, b] = [0.5 - half * 1.04 + (half * 2.08 * i) / 10, 0.5 - half * 1.04 + (half * 2.08 * (i + 1)) / 10];
    m.quad(q(a, 22, -0.3), q(b, 22, -0.3), q(b, 22, 1.2), q(a, 22, 1.2), 0x1d4d41);
  }
  // 屋根の先から下がる、もう1枚の高い網。客席の中に、細い柱と横の筋だけが見える
  const net = new Mesher();
  const z = ROOF.chordZ + 0.4;
  const low = 11.5;
  net.quad([-16, low, z], [16, low, z], [16, ROOF.frontY, z], [-16, ROOF.frontY, z], 0xffffff);
  const mesh = net.build();
  (mesh.material as THREE.Material).dispose();
  mesh.material = new THREE.MeshBasicMaterial({ color: 0x5a6463, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false });
  g.add(mesh);
  for (let i = 0; i <= 8; i++) m.beam([-16 + i * 4, low, z], [-16 + i * 4, ROOF.frontY, z], 0.05, 0x6b7674);
  for (const y of [low, 17, 22.5]) m.beam([-16, y, z], [16, y, z], 0.05, 0x6b7674);
  // 屋根の先から下がるスピーカー
  for (const x of [-24, -12, 0, 12, 24]) for (let i = 0; i < 3; i++) m.box([x, ROOF.frontY - 1.3 - i * 0.72, z + 0.6 + i * 0.12], 1.3, 0.66, 0.8, 0, 0x23282a);
}

// ---------------------------------------------------------------------------
// 外観と周辺
// ---------------------------------------------------------------------------
function scrap(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  draw(canvas.getContext('2d', CPU_CANVAS)!);
  return canvas;
}

/** れんがの壁の絵の細かさ。プレー中は見えない外側なので、半分にする */
const BRICK_SCALE = 0.5;

/** ツタのからむれんがの壁。白い枠の深い窓が2段、足もとに緑の扉のアーチ。30m で1枚 */
function brickTexture(ivy: number, doorways: boolean, rnd: () => number): THREE.CanvasTexture {
  const [W, H, M] = [2560, 1024, 2560 / 30];
  const tex = canvasTexture(W * BRICK_SCALE, H * BRICK_SCALE, (c) => {
    c.scale(BRICK_SCALE, BRICK_SCALE);
    c.fillStyle = '#a5835d';
    c.fillRect(0, 0, W, H);
    const bricks = scrap(480, 280, (b) => {
      for (let y = 0; y < 280; y += 7) for (let x = -24; x < 480; x += 24) {
        const k = 0.84 + rnd() * 0.3;
        b.fillStyle = `rgb(${190 * k},${154 * k},${112 * k})`;
        b.fillRect(x + ((y / 7) % 2) * 12, y, 22.5, 6);
      }
    });
    for (let y = 0; y < H; y += 280) for (let x = 0; x < W; x += 480) c.drawImage(bricks, x, y);
    // 上の端のコンクリートの庇
    c.fillStyle = '#b3b5b0';
    c.fillRect(0, 0, W, 92);
    c.fillStyle = '#8f928e';
    c.fillRect(0, 84, W, 10);
    for (let x = 0; x < W; x += W / 10) {
      c.fillStyle = '#9da09c';
      c.fillRect(x, 0, 26, 92);
    }
    const doors: [number, number][] = [];
    for (let i = 0; i < (doorways ? 5 : 0); i++) {
      const [x, r] = [(i + 0.5) * (W / 5), 1.75 * M];
      doors.push([x, r]);
      const arch = (o: number, paint: string) => {
        c.fillStyle = paint;
        c.beginPath();
        c.moveTo(x - r - o, H);
        c.lineTo(x - r - o, H - 170);
        c.ellipse(x, H - 170, r + o, 92 + o * 0.8, 0, Math.PI, 0);
        c.lineTo(x + r + o, H);
        c.fill();
      };
      arch(17, '#c3c1b7');
      arch(0, '#1f5243');
      c.fillStyle = '#16302a';
      c.fillRect(x - r + 14, H - 168, r * 2 - 28, 168);
      c.fillStyle = '#2d6a57';
      for (let k = 0; k < 4; k++) c.fillRect(x - r + 22 + k * ((r * 2 - 40) / 4), H - 160, (r * 2 - 40) / 4 - 8, 160);
    }
    // 葉のかたまり。何種類か描いておき、壁に散らす
    const clumps = Array.from({ length: 10 }, () => scrap(96, 72, (b) => {
      for (let i = 0; i < 17; i++) {
        const k = 0.6 + rnd() * 0.65;
        b.fillStyle = `rgb(${140 * k},${172 * k},${66 * k})`;
        b.beginPath();
        b.ellipse(48 + (rnd() + rnd() - 1) * 38, 36 + (rnd() + rnd() - 1) * 27, 5 + rnd() * 5, 4 + rnd() * 4, rnd() * 3, 0, 7);
        b.fill();
      }
    }));
    const leaf = (x: number, y: number, size = 1) => {
      const at = ((x % W) + W) % W;
      for (const dx of at < 48 ? [0, W] : at > W - 48 ? [0, -W] : [0]) c.drawImage(clumps[Math.floor(rnd() * clumps.length)], at + dx - 48 * size, y - 36 * size, 96 * size, 72 * size);
    };
    // 株ごとに、根元から上へ広がる
    const stems = Math.round(16 * ivy);
    for (let i = 0; i < stems; i++) {
      const x0 = rnd() * W;
      const tall = (0.35 + rnd() * 0.6) * Math.min(1, 0.45 + ivy * 0.55);
      const wide = 90 + rnd() * 190;
      for (let k = 0; k < 230; k++) {
        const v = rnd();
        const y = H - v * tall * H;
        if (y < 90) continue;
        const spread = wide * (0.45 + 0.75 * Math.sin(Math.min(1, v * 1.2) * Math.PI * 0.8));
        const x = x0 + (rnd() + rnd() - 1) * spread;
        if (doors.some(([dx, r]) => Math.abs(((x % W) + W) % W - dx) < r + 10 && y > H - 255) && rnd() < 0.96) continue;
        leaf(x, y);
      }
    }
    // 窓は、ツタの上に出る
    for (const y of [285, 525]) for (let i = 0; i < 8; i++) {
      const [x, w, h] = [(i + 0.5) * (W / 8) - 66, 132, 148];
      c.fillStyle = '#c9c8c0';
      c.fillRect(x - 22, y - 16, w + 44, h + 32);
      c.fillStyle = '#7f827c';
      c.fillRect(x, y, w, h);
      c.fillStyle = '#4e7a6b';
      c.fillRect(x + 20, y + 24, w - 20, h - 24);
      c.fillStyle = '#17352d';
      c.fillRect(x + 20, y + 24, w - 20, 40);
      c.fillStyle = 'rgba(10,16,14,0.45)';
      c.fillRect(x, y, 20, h);
      c.fillRect(x, y, w, 24);
      for (let k = 0; k < 4; k++) leaf(x + rnd() * w, y + h + 24 + rnd() * 6, 0.45);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function buildKoshienFacade(walls: WallSegment[], rnd: () => number): THREE.Group {
  const g = new THREE.Group();
  // 内野の外は、ツタがいちばん厚い。本塁の後ろの入口は、アーチを別に作る
  const partOf = (p: P3) => (p[2] > 0 && Math.abs(p[0]) < p[2] * 0.32 ? 0 : p[2] > -45 ? 1 : 2);
  for (const [part, ivy] of [[0, 3.2], [1, 2], [2, 0.55]] as const) {
    const m = new Mesher();
    let run = 0;
    for (const { a, b } of walls) {
      if (partOf(a) !== part) continue;
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]) / 30;
      m.quad([a[0], 0, a[2]], [b[0], 0, b[2]], b, a, 0xffffff, [run, 0, run + len, 1]);
      run += len;
    }
    g.add(m.build(brickTexture(ivy, part !== 0, rnd)));
  }
  return g;
}

function addOutside(g: THREE.Group, m: Mesher, signs: SignSheet, spec: StadiumSpec, look: StadiumLook, f: Infield) {
  const D = look.depth;
  const n = Math.round(f.total / 3.2);
  const q = (t: number, d: number, y: number) => at3(f.at(t, d), y);
  // れんがの壁の上：張り出したコンクリートの通路と手すり、その奥に緑の波板
  const metal = new Mesher();
  for (let i = 0; i < n; i++) {
    const [a, b] = [i / n, (i + 1) / n];
    const y = Math.min(f.floor(a, D), f.floor(b, D)) + 0.9;
    m.quad(q(a, D, y), q(b, D, y), q(b, D + 2.6, y), q(a, D + 2.6, y), 0xaeb0ab);
    m.quad(q(a, D, y - 1), q(b, D, y - 1), q(b, D + 2.6, y - 0.6), q(a, D + 2.6, y - 0.6), 0x8d908b);
    m.quad(q(a, D + 2.6, y - 0.6), q(b, D + 2.6, y - 0.6), q(b, D + 2.6, y + 0.35), q(a, D + 2.6, y + 0.35), 0xc0c1bb);
    if (i % 2 === 0) m.beam(q(a, D + 0.1, y - 2.4), q(a, D + 2.3, y - 0.7), 0.5, 0xb9bab4);
    for (const h of [0.75, 1.15, 1.55]) m.beam(q(a, D + 2.4, y + h), q(b, D + 2.4, y + h), 0.06, 0xb7bdbb);
    m.beam(q(a, D + 2.4, y), q(a, D + 2.4, y + 1.55), 0.08, 0xb7bdbb);
    metal.quad(q(a, D + 0.9, y), q(b, D + 0.9, y), q(b, D + 1.2, ROOF.rearY + 0.4), q(a, D + 1.2, ROOF.rearY + 0.4), 0x3f8a72, [i, 0, i + 1, 1]);
  }
  const ribs = canvasTexture(128, 8, (c) => {
    for (let x = 0; x < 128; x += 8) {
      c.fillStyle = '#ffffff';
      c.fillRect(x, 0, 5, 8);
      c.fillStyle = '#c3c9c6';
      c.fillRect(x + 5, 0, 3, 8);
    }
  });
  ribs.wrapS = THREE.RepeatWrapping;
  g.add(metal.build(ribs));

  // 本塁の後ろの入口。球場名の大きな白い文字と、緑のかまぼこ形のひさし4つ
  const ring = (deg: number, out: number, y: number): P3 => {
    const [r, a] = [outlineRadius(spec, look, deg) + out, (deg * Math.PI) / 180];
    return [r * Math.sin(a), y, -r * Math.cos(a)];
  };
  const [n0, y0, y1] = [18, 14.9, 17.3];
  for (let i = 0; i < n0; i++) {
    const [l, r] = [194 - (28 * i) / n0, 194 - (28 * (i + 1)) / n0];
    signs.quad(ring(l, 0.55, y0), ring(r, 0.55, y0), ring(r, 0.55, y1), ring(l, 0.55, y1), { text: stadiumName(spec), paper: '#1d4b3d', ink: '#f3f4ef', w: 29, h: 2.4, bars: true }, 1, [i / n0, (i + 1) / n0]);
  }
  ['D', 'C', 'B', 'A'].forEach((str, i) => {
    const deg = 191.5 - i * 7.7;
    const R = 2.5;
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    const o = ring(deg, 0, 0);
    // x＝外から見て右、z＝外へ
    const p = (x: number, y: number, z: number): P3 => [o[0] - x * c + z * s, y, o[2] - x * s - z * c];
    for (let k = 0; k < 10; k++) {
      const v = (j: number, z: number) => p(-Math.cos((j * Math.PI) / 10) * R, 3.1 + Math.sin((j * Math.PI) / 10) * R * 0.72, z);
      m.quad(v(k, 0), v(k + 1, 0), v(k + 1, 3.6), v(k, 3.6), 0x2f7a63);
      // 入口を縁取る、白いコンクリートのアーチ
      const w = (j: number, r: number) => p(-Math.cos((j * Math.PI) / 10) * r, 3.1 + Math.sin((j * Math.PI) / 10) * r * 0.76, 0.14);
      m.quad(w(k, R), w(k + 1, R), w(k + 1, R + 0.62), w(k, R + 0.62), 0xc9c8c0);
      m.quad(v(k, 3.6), v(k + 1, 3.6), [v(k + 1, 3.6)[0], v(k + 1, 3.6)[1] - 0.3, v(k + 1, 3.6)[2]], [v(k, 3.6)[0], v(k, 3.6)[1] - 0.3, v(k, 3.6)[2]], 0x3c8a72);
    }
    for (const x of [-R - 0.31, R + 0.31]) m.quad(p(x - 0.31, 0, 0.14), p(x + 0.31, 0, 0.14), p(x + 0.31, 3.1, 0.14), p(x - 0.31, 3.1, 0.14), 0xc9c8c0);
    m.quad(p(-R, 3.1, 0.12), p(R, 3.1, 0.12), p(R * 0.7, 4.4, 0.12), p(-R * 0.7, 4.4, 0.12), 0x1a2321);
    for (const x of [-R, R]) m.beam(p(x, 0, 3.5), p(x, 3.1, 3.5), 0.22, 0x255e4d);
    m.quad(p(-R + 0.2, 0, 0.3), p(R - 0.2, 0, 0.3), p(R - 0.2, 3.1, 0.3), p(-R + 0.2, 3.1, 0.3), 0x1a2321);
    signs.quad(p(-1.6, 3.2, 3.0), p(1.6, 3.2, 3.0), p(1.6, 3.95, 3.0), p(-1.6, 3.95, 3.0), { text: '入場券売場', paper: '#1f5c4a', ink: '#ffffff', w: 3.2, h: 0.75 });
    signs.quad(p(-0.6, 5.75, 0.35), p(0.6, 5.75, 0.35), p(0.6, 6.95, 0.35), p(-0.6, 6.95, 0.35), { text: str, paper: '#1f5c4a', ink: '#ffffff', w: 1.1, h: 1.1, round: true });
    // 窓口：明るい案内の画面が並び、その下にカウンター
    for (let k = 0; k < 4; k++) {
      const x = -1.68 + k * 1.12;
      signs.quad(p(x - 0.5, 2.15, 0.34), p(x + 0.5, 2.15, 0.34), p(x + 0.5, 2.75, 0.34), p(x - 0.5, 2.75, 0.34), { text: k % 2 ? '当日券' : '引換窓口', paper: '#dcecf2', ink: '#1f5fa8', w: 1, h: 0.6 });
      m.quad(p(x - 0.5, 1.05, 0.33), p(x + 0.5, 1.05, 0.33), p(x + 0.5, 2, 0.33), p(x - 0.5, 2, 0.33), 0xd9c79a);
    }
    m.box(p(0, 0, 0.5), R * 2 - 0.4, 1, 0.5, Math.atan2(s, -c), 0x4c5a56);
    // 列を分ける緑の柵
    for (let k = 0; k < 4; k++) {
      const x = -2.1 + k * 1.4;
      for (const y of [0.5, 0.95]) m.beam(p(x, y, 4.2), p(x, y, 8), 0.07, 0x2a6b57);
      for (const z of [4.2, 5.5, 6.7, 8]) m.beam(p(x, 0, z), p(x, 0.98, z), 0.08, 0x2a6b57);
    }
  });

  // れんが敷きの外周
  const apron = new Mesher();
  for (let i = 0; i < 120; i++) {
    const [a, b] = [i * 3, i * 3 + 3];
    for (let k = 0; k < 3; k++) apron.quad(ring(a, k * 4, 0.05), ring(b, k * 4, 0.05), ring(b, k * 4 + 4, 0.05), ring(a, k * 4 + 4, 0.05), (i + k) % 2 ? 0xc59382 : 0xbb8876);
  }
  // 円い段の野球塔と、駅前広場
  const disc = (x: number, z: number, rs: [number, number, number][]) => {
    let low = 0.05;
    rs.forEach(([r, y, color], i) => {
      const inner = rs[i + 1]?.[0] ?? 0;
      for (let k = 0; k < 40; k++) {
        const e = (rr: number, j: number, yy: number): P3 => [x + rr * Math.cos((j * Math.PI) / 20), yy, z + rr * Math.sin((j * Math.PI) / 20)];
        apron.quad(e(r, k, y), e(r, k + 1, y), e(inner, k + 1, y), e(inner, k, y), color);
        if (y !== low) apron.quad(e(r, k, low), e(r, k + 1, low), e(r, k + 1, y), e(r, k, y), 0xa8a8a2);
      }
      low = y;
    });
  };
  disc(-69, -162, [[12, 1.8, 0xb7b7b1], [10, 1.4, 0xa4a5a0], [8, 1, 0xb7b7b1], [6, 0.6, 0xa4a5a0], [4, 0.3, 0xc3c3bd]]);
  for (let k = 0; k < 9; k++) {
    const a = Math.PI * (0.75 + k * 0.09);
    m.beam([-69 + 11.3 * Math.cos(a), 1.6, -162 + 11.3 * Math.sin(a)], [-69 + 11.3 * Math.cos(a), 7.5, -162 + 11.3 * Math.sin(a)], 0.6, 0xdadbd5);
  }
  // 一塁側の円い広場と、記念碑の庭
  disc(112, 6, [[14.5, 0.1, 0xa9aeb0], [13, 0.11, 0xb7bcbd]]);
  disc(103, 34, [[11, 0.1, 0x7da05a], [7, 0.12, 0xa9a9a4]]);
  for (const [x, z] of [[101, 31], [106, 35], [102, 38]]) m.box([x, 0, z], 1.4, 1.7, 0.5, x, 0x7d7f7e);
  disc(-106, 178, [[26, 0.1, 0xc18a79], [21, 0.11, 0xd0a99b], [17, 0.1, 0xb87f6e], [12, 0.11, 0xd0a99b], [7, 0.1, 0xb87f6e]]);
  g.add(apron.build());
  // 甲子園プラスへ渡る歩道橋
  const [ba, bb] = [ring(-11, 2, 5.6), ring(-6, 44, 5.6)] as [P3, P3];
  const yaw = Math.atan2(bb[0] - ba[0], bb[2] - ba[2]);
  const mid = mix(ba, bb, 0.5);
  const len = Math.hypot(bb[0] - ba[0], bb[2] - ba[2]);
  m.box([mid[0], 5, mid[2]], 4.2, 0.7, len, yaw, 0xb79a72);
  for (const s of [-1, 1]) m.box([mid[0] + Math.cos(yaw) * 2.05 * s, 5.7, mid[2] - Math.sin(yaw) * 2.05 * s], 0.12, 1.2, len, yaw, 0xd8dcda);
  for (const t of [0.15, 0.5, 0.85]) m.box(mix([ba[0], 0, ba[2]], [bb[0], 0, bb[2]], t), 1.2, 5, 1.2, yaw, 0xb7b8b2);
}

export function addKoshienParts(g: THREE.Group, spec: StadiumSpec, look: StadiumLook, gates: GateMark[]) {
  const bm = computeStadiumBoundaryMetrics(spec);
  const m = new Mesher();
  const signs = new SignSheet();
  const f = infieldOf(spec, bm, look);
  addGinsan(g, m, signs, f, look.depth);
  addSuites(g, m, signs, f, look.depth);
  addSeatParts(g, m, signs, f, gates);
  addTopBoards(m, signs, spec, bm, look);
  addTowers(g, m, signs, spec, bm, look);
  addFenceLetters(signs, spec, bm);
  addBenches(m, signs, spec, bm);
  addBatterEye(m, signs, spec, look);
  addOutside(g, m, signs, spec, look, f);
  g.add(m.build(), signs.build());
}
