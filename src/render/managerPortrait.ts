import { PixelCache, SheetStore } from './pixelCache';
import { TIED_BACKS, type ManagerParts } from '../core/manager';
import type { Rect } from '../data/faceAtlas';
import {
  MANAGER_ACCESSORIES, MANAGER_BACKS, MANAGER_BROWS, MANAGER_EXPRESSIONS, MANAGER_EYES, MANAGER_FRONTS, MANAGER_GLASSES, MANAGER_MOUTHS, MANAGER_NOSES, MANAGER_OUTLINES,
} from '../data/managerAtlas';

/**
 * マネージャーの立ち絵。部品の画像を、後ろ髪 → 体 → 肩の前へ出た髪 → 顔 → 前髪 → 髪飾り の順に重ねる。
 * 置き場所は体の画像の寸法で決め、最後に SCALE 倍して描く。
 */
const SCALE = 0.8;
/** 体の画像の上に空ける、頭の高さ */
const HEAD_ROOM = 340;
export const MANAGER_W = Math.round(832 * SCALE);
export const MANAGER_H = Math.round((HEAD_ROOM + 1010) * SCALE);
const NECK_X = 416;

type Rgb = readonly [number, number, number];
type Sheets = Record<string, ImageBitmap>;

export const MANAGER_SKINS = ['#fbdcc8', '#f8d4bb', '#f6ceb0', '#f2c6a5', '#ebba96'];
export const MANAGER_HAIRS = ['#2f2b2e', '#2a2d38', '#43312a', '#57402f', '#6d4c37', '#8a6245'];
const IRISES = ['#5a3826', '#3a2a26', '#8a5a34', '#4c5f78', '#4a6a55', '#7c6a3c'];
const SKIN_BASE: Rgb = [246, 206, 176];
const BODY_SKIN_BASE: Rgb = [249, 210, 178];
const IRIS_BASE: Rgb = [96, 62, 44];
/** 髪の色は、画像ごとに少しずつ違う */
const HAIR_BASE: Record<string, Rgb> = {
  brows: [62, 45, 37], hair_front_1: [74, 56, 49], hair_front_2: [86, 66, 57], hair_back_1: [81, 61, 54], hair_back_2: [81, 61, 54],
  hair_back_3: [70, 53, 46], hair_back_4: [70, 53, 46], hair_back_5: [70, 53, 46], hair_back_6: [73, 54, 46], hair_back_7: [70, 53, 46],
};

/** 部品の置き方。長さは輪郭の画像での寸法 */
export const MANAGER_FIT = {
  /** 体に対する頭の大きさと、あご先の高さ（体の画像の上端から） */
  headScale: 1.6,
  chinY: 190,
  /** あご先から目までの高さ（頭の高さに対する割合）。目からあごまでを1としたときの、鼻の下端と口の位置 */
  eyeLevel: 0.43,
  noseLevel: 0.45,
  mouthLevel: 0.64,
  eyeScale: 0.66,
  eyeGap: 82,
  browScale: 0.56,
  browLift: 34,
  noseScale: 0.34,
  mouthScale: 0.31,
  hairWidth: 1.1,
  hairHeight: 0.95,
  hairLift: 10,
  /** 後ろ髪の大きさ（1 で、前髪とそろう大きさ） */
  backScale: 1,
};
export type ManagerFit = typeof MANAGER_FIT;

export type ManagerOutfit = 'SUMMER' | 'WINTER' | 'JERSEY';
const BODY_SHEET: Record<ManagerOutfit, string> = { SUMMER: 'body_1', WINTER: 'body_2', JERSEY: 'body_3' };

export type ManagerMood = 'NORMAL' | 'SMILE' | 'JOY' | 'GLAD' | 'CALM' | 'WORRY' | 'SAD' | 'SURPRISE' | 'SERIOUS' | 'TEARS' | 'WINK';
const WINK_EYES = 7;
interface Look { label: string; eyes?: number; mouth?: number; brow?: number; lift?: number; blush?: number }
/** 話の内容に合わせた表情。髪型と眼鏡は変えない。eyes は差し替える目の番号 */
export const MANAGER_MOODS: Record<ManagerMood, Look> = {
  NORMAL: { label: 'ふだん' },
  SMILE: { label: '笑顔', mouth: 4, blush: 0.5 },
  JOY: { label: '大喜び', eyes: 0, mouth: 5, lift: 5, blush: 1 },
  GLAD: { label: 'うれしい', eyes: 2, mouth: 1, blush: 0.8 },
  CALM: { label: '目を閉じる', eyes: 1, mouth: 0 },
  WORRY: { label: '心配', mouth: 9, brow: 7 },
  SAD: { label: 'しょんぼり', eyes: 4, mouth: 8, brow: 7 },
  SURPRISE: { label: '驚き', eyes: 3, mouth: 7, lift: 7 },
  SERIOUS: { label: '真剣', eyes: 5, mouth: 3, brow: 6 },
  TEARS: { label: '涙', eyes: 6, mouth: 6, brow: 7, blush: 1 },
  WINK: { label: 'ウインク', eyes: WINK_EYES, mouth: 1, blush: 0.6 },
};

// ---------------------------------------------------------------------------
// 後ろ髪の置き方。点は、元の画像の中の位置
// ---------------------------------------------------------------------------
type Point = readonly [number, number];
interface BackStyle {
  /** 後ろ髪の画像の、頭の中心と、てっぺんの高さ */
  cx: number;
  top: number;
  sx: number;
  sy: number;
  /** 頭の横に見える結び目（髪飾りを付ける所） */
  ties: Point[];
  /** 左右に垂らした髪を、肩の前へ出す */
  front?: boolean;
  /** 後ろで束ねた髪。正面からは頭に隠れるので、結び目を頭の横へずらして傾ける */
  tail?: { cut: Point[]; tie: Point; to: Point; turn: number; front?: boolean; knot?: Point };
  /** 束ねた髪を除いた、頭だけの範囲の下端 */
  headBottom?: number;
}
const COL = [225, 624, 1022];
const small = (col: number, row: number, more: Partial<BackStyle> = {}): BackStyle => ({ cx: COL[col], top: row ? 439 : 41, sx: 1.2, sy: 1.2, ties: [], ...more });
const large = (col: number, row: number, sy: number): BackStyle => ({ cx: [208, 624, 1038][col], top: row ? 456 : 55, sx: 0.88, sy, ties: [] });
const twin = (col: number, row: number, dx: number, y: number, front = true): BackStyle => small(col, row, { front, ties: [[COL[col] - dx, y], [COL[col] + dx, y]] });

const BACK_STYLES: readonly BackStyle[] = [
  large(0, 0, 0.92), large(2, 0, 0.95),
  large(0, 0, 1.08), large(1, 0, 1.08), large(2, 0, 1.08), large(0, 1, 1.08), large(1, 1, 1.08), large(2, 1, 1.08),
  small(0, 0), small(1, 0), small(2, 0), small(0, 1), small(1, 1), small(2, 1),
  // 1つに結んだ髪
  small(0, 0, { top: 56, ties: [[225, 78]] }),
  small(1, 0, { headBottom: 246, tail: { cut: [[606, 92], [642, 92], [660, 130], [664, 180], [668, 230], [712, 330], [712, 372], [640, 408], [610, 385], [632, 345], [586, 300], [584, 250], [594, 180], [597, 130]], tie: [624, 90], to: [54, 26], turn: -0.27, knot: [62, 20] } }),
  small(2, 0, { headBottom: 246, tail: { cut: [[1004, 204], [1040, 204], [1052, 245], [1052, 330], [975, 405], [930, 416], [893, 375], [903, 285], [985, 288], [1006, 235]], tie: [1022, 212], to: [-60, 196], turn: -0.24, front: true, knot: [-74, 208] } }),
  small(0, 1, { headBottom: 640, tail: { cut: [[208, 600], [242, 600], [241, 640], [266, 682], [342, 684], [354, 770], [322, 814], [280, 800], [198, 745], [195, 660]], tie: [225, 608], to: [60, 196], turn: 0.24, front: true, knot: [74, 208] } }),
  small(1, 1, { front: true, ties: [[701, 560]] }),
  small(2, 1, { headBottom: 632, tail: { cut: [[980, 622], [1066, 622], [1064, 692], [992, 757], [927, 814], [878, 802], [878, 738], [940, 716], [974, 680]], tie: [1021, 630], to: [-58, 196], turn: -0.36, front: true, knot: [-74, 206] } }),
  // 2つ結び・まとめ髪
  twin(0, 0, 64, 220), twin(1, 0, 82, 103), twin(2, 0, 65, 220), twin(0, 1, 79, 741), small(1, 1, { top: 484, ties: [[624, 511]] }), twin(2, 1, 60, 608),
  // 足してもらったポニーテール
  small(0, 0, { headBottom: 240, tail: { cut: [[205, 96], [247, 96], [262, 150], [264, 235], [284, 330], [284, 405], [232, 424], [166, 402], [166, 330], [186, 235], [188, 150]], tie: [225, 93], to: [54, 26], turn: -0.27, knot: [62, 20] } }),
  small(1, 0, { headBottom: 240, tail: { cut: [[605, 96], [645, 96], [668, 160], [672, 215], [728, 290], [728, 372], [620, 420], [522, 372], [522, 290], [574, 215], [580, 160]], tie: [624, 93], to: [-54, 26], turn: 0.27, knot: [-62, 20] } }),
  small(2, 0, { front: true, ties: [[1097, 131]] }),
  small(0, 1, { headBottom: 640, tail: { cut: [[204, 505], [247, 505], [260, 560], [262, 635], [298, 690], [298, 780], [225, 812], [150, 782], [150, 700], [188, 640], [192, 560]], tie: [225, 502], to: [54, 26], turn: -0.27, knot: [62, 20] } }),
  small(1, 1, { headBottom: 598, tail: { cut: [[600, 497], [648, 497], [678, 550], [684, 600], [724, 630], [706, 742], [612, 772], [540, 732], [522, 628], [568, 600], [575, 550]], tie: [624, 492], to: [-54, 26], turn: 0.27, knot: [-62, 20] } }),
  small(2, 1, { headBottom: 640, tail: { cut: [[1004, 612], [1040, 612], [1052, 650], [1076, 700], [1076, 755], [1060, 792], [1020, 814], [983, 782], [968, 752], [970, 690], [994, 650]], tie: [1022, 622], to: [62, 192], turn: -0.12, front: true, knot: [76, 206] } }),
  // 足してもらったツインテール
  twin(0, 0, 79, 109), twin(1, 0, 79, 112), twin(2, 0, 83, 126), twin(0, 1, 83, 524), twin(1, 1, 66, 603), twin(2, 1, 78, 511),
];

const FRONT_CX = [146, 385, 624, 863, 1101, 137.5, 381, 624, 867.5, 1110];
const FRONT_TOP = [79, 450, 91, 465];
/** 前髪の、外側の幅（どの髪型も同じ頭に合わせてある） */
const FRONT_W = [210, 196];
const FRONT_H = [282, 262];

// ---------------------------------------------------------------------------
// 画像の読み込みと色の塗り替え
// ---------------------------------------------------------------------------
const store = new SheetStore((name) => `${import.meta.env.BASE_URL}manager/${name}.webp`);

/** 1人を描くのに要る画像だけを読み込む */
export async function loadManagerSheets(p: ManagerParts, outfit: ManagerOutfit): Promise<Sheets> {
  const names = new Set([
    MANAGER_OUTLINES[p.outline].s, MANAGER_EYES[p.eye].s, MANAGER_BACKS[p.hairBack].s, p.hairFront < 10 ? 'hair_front_1' : 'hair_front_2',
    'expressions', 'brows', 'noses', 'mouths', BODY_SHEET[outfit], ...(p.glasses ? ['glasses'] : []), ...(p.accessory ? ['ribbons'] : []),
  ]);
  return Object.fromEntries(await Promise.all([...names].map(async (name) => [name, await store.load(name)] as const)));
}

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;

function newCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!];
}

type Tint = 'NONE' | 'SKIN' | 'BODY' | 'HAIR' | 'IRIS';
/** 約16MBまで */
const tinted = new PixelCache(4_000_000);

function part(sheets: Sheets, sheet: string, [x, y, w, h]: Rect, tint: Tint, color = ''): HTMLCanvasElement {
  const key = `${sheet}/${x}/${y}/${tint}/${color}`;
  const hit = tinted.get(key);
  if (hit) return hit;
  const [canvas, ctx] = newCanvas(w, h);
  ctx.drawImage(sheets[sheet], x, y, w, h, 0, 0, w, h);
  if (tint !== 'NONE') {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const to = rgb(color);
    const from = tint === 'HAIR' ? HAIR_BASE[sheet] : tint === 'IRIS' ? IRIS_BASE : tint === 'BODY' ? BODY_SKIN_BASE : SKIN_BASE;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
      // 白目と、結んだゴムは塗り替えない
      if (tint === 'IRIS' && !(r > g + 8 && r - b > 16 && r < 190)) continue;
      if (tint === 'HAIR' && b >= r && r > 24) continue;
      // 服は塗り替えず、首・腕の肌だけ
      if (tint === 'BODY' && !(r > 150 && g > 90 && r - b > 34 && r - g < 90)) continue;
      for (let k = 0; k < 3; k++) {
        // 髪は暗い色なので、掛けるとつやだけが派手になる。差を足す
        d[i + k] = tint === 'HAIR' ? d[i + k] + (to[k] - from[k]) * Math.min(1, d[i + k] / from[k]) : (d[i + k] * to[k]) / from[k];
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  tinted.set(key, canvas);
  return canvas;
}

// ---------------------------------------------------------------------------
// 組み立て
// ---------------------------------------------------------------------------
export interface ManagerLook {
  outfit: ManagerOutfit;
  mood?: ManagerMood;
  fit?: ManagerFit;
}

/** 立ち絵を、重ねる順の層に分けたもの。座標は、首の中心が x=0、体の画像の上端が y=0 */
interface ManagerLayers {
  /** 後ろ髪と、後ろへ下げた束ね髪・結び目の飾り */
  back: () => void;
  body: () => void;
  /** 肩の前へ出した髪 */
  front: () => void;
  /** 顔の輪郭と耳 */
  outline: () => void;
  /** ほおの赤み・目・鼻・口・眉・眼鏡 */
  features: () => void;
  /** 前髪と、頭に付ける髪飾り */
  bangs: () => void;
}

function layersOf(ctx: CanvasRenderingContext2D, sheets: Sheets, p: ManagerParts, look: ManagerLook): ManagerLayers {
  const fit = look.fit ?? MANAGER_FIT;
  const mood = MANAGER_MOODS[look.mood ?? 'NORMAL'];
  const hair = MANAGER_HAIRS[p.hairColor];
  const skin = MANAGER_SKINS[p.skin];
  const o = MANAGER_OUTLINES[p.outline];
  const S = fit.headScale;
  const headH = (o.chin - o.top) * S;
  const crown = fit.chinY - headH;
  /** 顔の幅が広いほど、髪も広げる */
  const wide = o.w / 183;

  /** 部品の中の点 (ax, ay) を (x, y) に置く */
  const put = (img: HTMLCanvasElement, r: Rect, ax: number, ay: number, x: number, y: number, sx: number, sy = sx, turn = 0) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(sx, sy);
    ctx.drawImage(img, r[0] - ax, r[1] - ay);
    ctx.restore();
  };
  const clipped = (path: () => void, draw: () => void) => {
    ctx.save();
    ctx.beginPath();
    path();
    ctx.clip();
    draw();
    ctx.restore();
  };

  // --- 後ろ髪
  const back = MANAGER_BACKS[p.hairBack];
  const style = BACK_STYLES[p.hairBack];
  const backImg = part(sheets, back.s, back.b, 'HAIR', hair);
  const [bx, by] = [style.sx * S * wide * fit.backScale, style.sy * S * fit.backScale];
  const backTop = crown - (fit.hairLift + 2) * S;
  const drawBack = () => put(backImg, back.b, style.cx, style.top, 0, backTop, bx, by);
  const inBack = ([x, y]: Point): Point => [(x - style.cx) * bx, backTop + (y - style.top) * by];
  const tail = style.tail;
  const drawTail = () => {
    if (!tail) return;
    ctx.save();
    ctx.translate(tail.to[0] * S * wide, crown + tail.to[1] * S);
    ctx.rotate(tail.turn);
    ctx.scale(style.sx * S, style.sy * S);
    ctx.translate(-tail.tie[0], -tail.tie[1]);
    ctx.beginPath();
    tail.cut.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(backImg, back.b[0], back.b[1]);
    ctx.restore();
  };
  const drawBackHead = () => {
    if (style.headBottom) clipped(() => ctx.rect(-900, -900, 1800, 900 + inBack([0, style.headBottom!])[1]), drawBack);
    else drawBack();
    if (tail && !tail.front) drawTail();
  };

  // --- 髪飾り（結び目に付けるもの）
  const acc = MANAGER_ACCESSORIES[p.accessory - 1] as Rect | undefined;
  const accImg = acc && part(sheets, 'ribbons', acc, 'NONE');
  const tied = TIED_BACKS.includes(p.hairBack);
  const kind = !acc ? null : p.accessory <= 4 ? 'RIBBON' : p.accessory <= 8 ? 'PIN' : p.accessory <= 10 ? 'BAND' : 'SCRUNCHIE';
  const drawTies = () => {
    if (!acc || !accImg || !tied || (kind !== 'RIBBON' && kind !== 'SCRUNCHIE')) return;
    const knot = tail?.knot;
    const spots = knot ? [[knot[0] * S * wide, crown + knot[1] * S] as Point] : style.ties.map(inBack);
    const size = (kind === 'RIBBON' ? 0.27 : 0.17) * S;
    for (const [x, y] of spots) put(accImg, acc, acc[0] + acc[2] / 2, acc[1] + acc[3] * (kind === 'RIBBON' ? 0.28 : 0.5), x, y, size, size, kind === 'RIBBON' ? Math.sign(x) * 0.16 : 0);
  };
  const tiesInFront = Boolean(style.front || tail?.front);

  // --- 体
  const drawBody = () => {
    const bodySheet = BODY_SHEET[look.outfit];
    const bodyRect: Rect = [0, 0, 832, 1012];
    put(part(sheets, bodySheet, bodyRect, 'BODY', skin), bodyRect, NECK_X, 0, 0, 0, 1);
  };

  // --- 肩の前へ出した髪
  const drawOverShoulder = () => {
    if (style.front) {
      const top = crown + 0.62 * headH;
      clipped(() => { ctx.rect(-900, top, 900 - 74 * wide, 1800); ctx.rect(74 * wide, top, 900, 1800); }, drawBack);
    }
    if (tail?.front) drawTail();
    if (tiesInFront) drawTies();
  };

  // --- 顔
  const drawOutline = () => put(part(sheets, o.s, o.b, 'SKIN', skin), o.b, o.cx, o.chin, 0, fit.chinY, S);
  const toChin = headH * fit.eyeLevel;
  const eyeY = fit.chinY - toChin;
  const noseY = eyeY + toChin * fit.noseLevel;
  const mouthY = eyeY + toChin * fit.mouthLevel;
  const gap = fit.eyeGap * (0.6 + 0.4 * wide) * S;

  const swap = mood.eyes === undefined ? null : MANAGER_EXPRESSIONS[mood.eyes];
  const eye = swap ? { s: 'expressions', ...swap } : MANAGER_EYES[p.eye];
  const eyeScale = fit.eyeScale * S * (swap ? 0.82 : 1);
  // 大きく開いた目では、重ならないように眉を上げる
  const brow = MANAGER_BROWS[mood.brow ?? p.brow];
  const browImg = (r: Rect) => part(sheets, 'brows', r, 'HAIR', hair);
  const lift = (Math.max(fit.browLift, (eye.cy - eye.l[1]) * (eyeScale / S) + 5) + (mood.lift ?? 0)) * S;
  const drawBrows = () => {
    for (const [r, s] of [[brow.l, -1], [brow.r, 1]] as const) {
      const ax = r[0] + r[2] / 2;
      put(browImg(r), r, ax, r[1] + r[3] / 2, (s * gap) / 2 + (ax - brow.m - s * 63) * fit.browScale * S * 0.5 + s * 3 * S, eyeY - lift, fit.browScale * S);
    }
  };
  const drawFeatures = () => {
    // ほおの赤み
    const blush = mood.blush ?? 0.25;
    for (const s of [-1, 1]) {
      const [x, y, r] = [s * gap * 0.62, eyeY + toChin * 0.4, 19 * S];
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(238, 112, 104, ${0.42 * blush})`);
      g.addColorStop(1, 'rgba(238, 112, 104, 0)');
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(0, y * 0.42);
      ctx.scale(1, 0.58);
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.restore();
    }
    const dot = (x: number, y: number, r: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    if (p.mark === 1) dot(gap / 2 + 16 * S, eyeY + 23 * S, 2.1 * S, '#4a2a20');
    else if (p.mark === 2) dot(-24 * S, mouthY + 11 * S, 2.1 * S, '#4a2a20');
    else if (p.mark === 3) for (const s of [-1, 1]) for (const [x, y] of [[0, 0], [8, 3], [-8, 3], [3, 8], [-5, 9]]) dot(s * (gap / 2 + 1 + x) , eyeY + (28 + y) * S, 1.2 * S, 'rgba(150, 88, 58, 0.7)');

    const nose = MANAGER_NOSES[p.nose];
    ctx.globalAlpha = 0.9;
    put(part(sheets, 'noses', nose, 'SKIN', skin), nose, [143, 383, 625, 864, 1104][p.nose % 5], nose[1] + nose[3], 0, noseY, fit.noseScale * S);
    ctx.globalAlpha = 1;
    const mouthNo = mood.mouth ?? p.mouth;
    const mouth = MANAGER_MOUTHS[mouthNo];
    // 開いた口は、上くちびるの高さをそろえる
    const mouthTop = mouth[3] > 80 ? mouth[1] + 14 : mouth[1] + mouth[3] * 0.4;
    put(part(sheets, 'mouths', mouth, 'NONE'), mouth, [125, 375, 624, 873, 1123][mouthNo % 5], mouthTop, 0, mouthY, fit.mouthScale * S * (mouth[3] > 120 ? 0.8 : mouth[3] > 80 ? 0.9 : 1));

    const iris = IRISES[p.iris];
    for (const s of [-1, 1]) {
      // ウインクの開いているほうは、本人の目
      const own = !swap || (mood.eyes === WINK_EYES && s < 0);
      const e = own ? MANAGER_EYES[p.eye] : eye;
      const r = s < 0 ? e.l : e.r;
      put(part(sheets, e.s, r, 'IRIS', iris), r, e.cx + s * (own ? 53 : 67), e.cy, (s * gap) / 2, eyeY, own ? fit.eyeScale * S : eyeScale);
    }

    drawBrows();

    if (p.glasses) {
      const g = MANAGER_GLASSES[p.glasses - 1];
      const size = (gap / 180) * 0.98;
      const lens = p.glasses <= 3 ? [258, 254, 257][p.glasses - 1] : [588, 581, 588][p.glasses - 4];
      put(part(sheets, 'glasses', g, 'NONE'), g, g[0] + g[2] / 2, lens, 0, eyeY + 3 * S, size);
    }
  };

  // --- 前髪
  const drawBangs = () => {
    const fi = p.hairFront;
    const sheetNo = fi < 10 ? 0 : 1;
    const front = MANAGER_FRONTS[fi];
    const frontW = 183 * fit.hairWidth * wide * S;
    const frontTop = crown - fit.hairLift * S;
    const frontH = (fit.chinY - frontTop) * fit.hairHeight;
    put(part(sheets, sheetNo ? 'hair_front_2' : 'hair_front_1', front, 'HAIR', hair), front, FRONT_CX[sheetNo * 5 + (fi % 5)], FRONT_TOP[sheetNo * 2 + (fi % 10 < 5 ? 0 : 1)], 0, frontTop,
      frontW / FRONT_W[sheetNo], frontH / FRONT_H[sheetNo]);
    // 眉は、前髪の上にも薄く透かす
    ctx.globalAlpha = 0.28;
    drawBrows();
    ctx.globalAlpha = 1;

    // --- 髪飾り（頭に付けるもの）
    if (acc && accImg) {
      const mid: Point = [acc[0] + acc[2] / 2, acc[1] + acc[3] / 2];
      if (kind === 'BAND') {
        const size = (frontW * 1.03) / acc[2];
        clipped(() => ctx.rect(-900, -900, 1800, 900 + crown + headH * 0.44), () => put(accImg, acc, mid[0], acc[1], 0, frontTop - 3 * S, size, size * 1.02));
      } else if (kind === 'PIN') put(accImg, acc, ...mid, -66 * wide * S, crown + headH * 0.27, 0.25 * S, 0.25 * S, -0.62);
      else if (!tied) put(accImg, acc, mid[0], acc[1] + acc[3] * 0.28, 74 * wide * S, crown + headH * 0.13, 0.3 * S, 0.3 * S, 0.42);
    }
  };

  return {
    back: () => { drawBackHead(); if (!tiesInFront) drawTies(); },
    body: drawBody, front: drawOverShoulder, outline: drawOutline, features: drawFeatures, bangs: drawBangs,
  };
}

export function composeManager(sheets: Sheets, p: ManagerParts, look: ManagerLook): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(MANAGER_W, MANAGER_H);
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(SCALE, SCALE);
  ctx.translate(NECK_X, HEAD_ROOM);
  const layers = layersOf(ctx, sheets, p, look);
  layers.back();
  layers.body();
  layers.front();
  layers.outline();
  layers.features();
  layers.bangs();
  return canvas;
}

/** 立ち絵の座標での、頭の寸法 */
export function managerHeadMetrics(p: ManagerParts): { half: number; eyeLine: number; toChin: number; crown: number; hairHalf: number } {
  const o = MANAGER_OUTLINES[p.outline];
  const S = MANAGER_FIT.headScale;
  const headH = (o.chin - o.top) * S;
  const toChin = headH * MANAGER_FIT.eyeLevel;
  return { half: (o.w / 2) * S, eyeLine: MANAGER_FIT.chinY - toChin, toChin, crown: MANAGER_FIT.chinY - headH, hairHalf: (o.w / 2) * MANAGER_FIT.hairWidth * S };
}

/** 3Dの頭に映すために、層だけを描く。ctx の原点は、立ち絵の首の中心にしておく */
export function drawManagerLayer(ctx: CanvasRenderingContext2D, sheets: Sheets, p: ManagerParts, layer: 'FEATURES' | 'FRONT' | 'BACK', mood: ManagerMood = 'NORMAL'): void {
  const layers = layersOf(ctx, sheets, p, { outfit: 'SUMMER', mood });
  if (layer === 'FEATURES') layers.features();
  else if (layer === 'BACK') layers.back();
  else {
    layers.front();
    // 立ち絵で顔に隠れる所は、3Dでも顔にかからないようにする
    ctx.globalCompositeOperation = 'destination-out';
    layers.outline();
    ctx.globalCompositeOperation = 'source-over';
    layers.bangs();
  }
}
