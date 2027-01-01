import { paintMark } from './kitMark';
import { PixelCache, SheetStore } from './pixelCache';
import { headShapeOf, type HeadShape } from './celStyle';
import { faceReliefOf, paintReliefShade } from './faceRelief';
import { projectFront } from './headProjection';
import { PLAYER_JAWS } from '../data/headShapes';
import type { FaceParts } from '../core/faceParts';
import { BROW_ATLAS, EYE_ATLAS, HAIR_ATLAS, HEADWEAR_ATLAS, MOUTH_ATLAS, NOSE_ATLAS, OUTLINE_ATLAS, type Rect } from '../data/faceAtlas';

/** 部品の画像を重ねて、真正面の顔（512×512、背景は透明）を作る */
export const PORTRAIT_SIZE = 512;

type Rgb = readonly [number, number, number];
type Sheets = Record<string, ImageBitmap>;

const SHEET_NAMES = ['outline_1', 'outline_2', 'outline_3', 'eyes_1', 'eyes_2', 'eyes_3', 'eyes_4', 'brows', 'noses', 'mouths', 'hairs', 'headwear'];

/** 元の画像で使われている色と、塗り替える色 */
const SKIN_BASE: Rgb = [242, 196, 160];
const HAIR_BASE: Rgb = [34, 36, 43];
const IRIS_BASE: Rgb = [74, 46, 32];
export const SKINS = ['#fbdcc6', '#f7d2b4', '#f2c4a0', '#edbc97', '#e6b088', '#d99e74', '#cb8e65', '#b87a53'];
export const HAIRS = ['#22242b', '#1a1b20', '#33261f', '#2c2624', '#1f2734', '#30211f'];
const IRISES = ['#2a211d', '#4a2e20', '#273246', '#5d3a22', '#34353c', '#7a4f2c'];
export const INK = '#15161f';

/** 部品の置き方。長さは輪郭の画像での寸法 */
export const FACE_FIT = {
  /** 画面に描くときの全体の倍率と、あご先の位置 */
  scale: 0.94,
  chinY: 412,
  /** あご先から目までの高さ（頭の高さに対する割合） */
  eyeLevel: 0.465,
  /** 目からあごまでを1としたときの、鼻の下端と口の位置 */
  noseLevel: 0.485,
  mouthLevel: 0.64,
  eyeScale: 0.62,
  eyeGap: 121,
  browScale: 0.58,
  browLift: 34,
  noseScale: 0.27,
  mouthScale: 0.34,
  hairScale: 1.03,
  /** 帽子・ヘルメットのてっぺんを頭から浮かせる高さと、目からつばまでの高さ */
  capLift: 40,
  brimLift: 40,
};
export type FaceFit = typeof FACE_FIT;

/** 小さめ・標準2枚・大きめの、画像ごとの目の倍率（元の画像は、ほぼ同じ大きさ） */
const EYE_SHEET_SCALE: Record<string, number> = { eyes_1: 0.86, eyes_2: 1, eyes_3: 1, eyes_4: 1.15 };
/** 元の画像での、瞳の中心（列・段ごと） */
const EYE_COL_L = [109, 495, 878, 1261];
const EYE_COL_R = [275, 658, 1042, 1427];
const EYE_ROW = [182, 518, 857];
/** 鼻の左右の中心、口の [中心, 口の線の高さ] */
const NOSE_X = [229, 588, 945, 1303, 227, 585, 945, 1304];
const MOUTH_AT: readonly (readonly [number, number])[] = [
  [222, 200], [586, 198], [950, 198], [1318, 200],
  [222, 512], [586, 514], [949, 515], [1313, 510],
  [221, 815], [586, 815], [950, 828], [1313, 824],
];
/** 髪の画像の、もみあげの先（どの髪型も同じ頭に合わせてある）と、頭の幅・高さ */
const HAIR_TIP_X = [221.5, 586, 951.5, 1315];
const HAIR_TIP_Y = [250, 580, 910];
const HAIR_HEAD_W = 213;
const HAIR_HEAD_H = 193;

/** 3Dの髪の、外側の線の波打ち */
const HAIR_ROUGH = [0, 0, 0.008, 0, 0.022, 0.03, 0.008, 0.015, 0.022, 0.045, 0.045, 0.006];

export type Headwear = 'NONE' | 'CAP' | 'HELMET';
const HEADWEAR = {
  CAP: { rect: HEADWEAR_ATLAS[0], cx: 401, brim: 757, side: 640, width: 646, fit: 1.1 },
  HELMET: { rect: HEADWEAR_ATLAS[1], cx: 1131, brim: 548, side: 560, width: 610, fit: 1.1 },
};

export interface PortraitOptions {
  headwear?: Headwear;
  capColor?: string;
  /** 帽子のつばの色。なければ帽子と同じ */
  brimColor?: string;
  shirtColor?: string;
  underColor?: string;
  /** 帽子の正面の1文字 */
  insignia?: string;
  /** 代表の帽子のマークの色とふち。なければ、帽子の色に合わせて白か紺の文字 */
  insigniaColor?: string;
  insigniaRim?: string;
  /** 口だけを差し替える（打つ瞬間の食いしばりなど） */
  mouth?: number;
  /** 服を描かない（全身の絵に載せる頭） */
  headOnly?: boolean;
  fit?: FaceFit;
  /** 髪と眉の色。なければ、部品の番号の色 */
  hairColor?: string;
  /** 監督の顔で、重ねたり差し替えたりする絵（coachPortrait.ts） */
  layers?: FaceLayers;
}

export interface FaceLayers {
  /** 鼻や目を描いたあと、髪の前（しわ・ひげ） */
  skin?: (ctx: CanvasRenderingContext2D, at: PortraitLayout) => void;
  /** 髪。base を呼ぶと、髪の部品の絵を（渡した色で）描く。省くと、部品の絵だけ */
  hair?: (ctx: CanvasRenderingContext2D, at: PortraitLayout, base: (to: CanvasRenderingContext2D, color?: string) => void) => void;
  /** 髪のあと（眼鏡） */
  front?: (ctx: CanvasRenderingContext2D, at: PortraitLayout) => void;
}

const store = new SheetStore((name) => `${import.meta.env.BASE_URL}faces/${name}.webp`);

/** 部品の画像を読み込む。続けて使う間は同じものを返す。受け取ったら、その場で描くのに使い、持ち続けない */
export async function loadFaceSheets(): Promise<Sheets> {
  return Object.fromEntries(await Promise.all(SHEET_NAMES.map(async (name) => [name, await store.load(name)] as const)));
}

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;

function newCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!];
}

type Tint = 'SKIN' | 'HAIR' | 'IRIS' | 'MOUTH' | 'CAP';
/** 約32MBまで */
const tinted = new PixelCache(8_000_000);

/** 部品を切り出して色を塗り替える。同じ部品と色の組み合わせは使い回す */
function part(sheets: Sheets, sheet: string, [x, y, w, h]: Rect, tint: Tint, color: string): HTMLCanvasElement {
  const key = `${sheet}/${x}/${y}/${tint}/${color}`;
  const hit = tinted.get(key);
  if (hit) return hit;
  const [canvas, ctx] = newCanvas(w, h);
  ctx.drawImage(sheets[sheet], x, y, w, h, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const to = rgb(color);
  const from = tint === 'HAIR' ? HAIR_BASE : tint === 'IRIS' ? IRIS_BASE : SKIN_BASE;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
    // 白目・歯・舌は塗り替えない
    if (tint === 'IRIS' && !(r > g + 8 && r - b > 18 && r < 170)) continue;
    if (tint === 'MOUTH' && !(g > 125 && r - b > 45)) continue;
    if (tint === 'HAIR' && to[0] > 0x50 && Math.abs(to[0] - to[2]) < 24) {
      // 白髪は、元の絵の青みを残すと、ふちが紫になる。明るさだけを使う
      const light = (r * 0.3 + g * 0.59 + b * 0.11) / (from[0] * 0.3 + from[1] * 0.59 + from[2] * 0.11);
      for (let k = 0; k < 3; k++) d[i + k] = light < 1 ? to[k] * (0.35 + 0.65 * light) : Math.min(255, to[k] + (light - 1) * 26);
      continue;
    }
    for (let k = 0; k < 3; k++) {
      // 帽子は白い絵に学校の色を掛ける。黒い帽子でも明るい面が分かるように、少しだけ明るくする
      if (tint === 'CAP') d[i + k] = (d[i + k] / 255) * (to[k] * 0.93 + 18);
      // 髪は暗い色なので、掛けるとつやだけが派手になる。差を足す
      else if (tint === 'HAIR') d[i + k] += (to[k] - from[k]) * Math.min(1, d[i + k] / from[k]);
      else d[i + k] = (d[i + k] * to[k]) / from[k];
    }
  }
  ctx.putImageData(img, 0, 0);
  tinted.set(key, canvas);
  return canvas;
}

function drawUniform(ctx: CanvasRenderingContext2D, neck: number, chinY: number, shirt: string, under: string): void {
  const [cx, top, bottom] = [PORTRAIT_SIZE / 2, chinY + 34, PORTRAIT_SIZE + 6];
  const shape = (color: string, draw: () => void) => {
    ctx.beginPath();
    draw();
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();
  };
  ctx.save();
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  shape(under, () => {
    ctx.moveTo(cx - neck - 8, top + 6);
    ctx.quadraticCurveTo(cx, top + 62, cx + neck + 8, top + 6);
    ctx.lineTo(cx + neck + 8, bottom);
    ctx.lineTo(cx - neck - 8, bottom);
  });
  for (const s of [-1, 1]) {
    shape(shirt, () => {
      ctx.moveTo(cx + s * (neck - 1), top);
      ctx.quadraticCurveTo(cx + s * (neck * 0.75), top + 44, cx, bottom - 2);
      ctx.lineTo(cx + s * 262, bottom);
      ctx.quadraticCurveTo(cx + s * 236, top + 40, cx + s * (neck + 34), top + 14);
      ctx.quadraticCurveTo(cx + s * (neck + 10), top + 8, cx + s * (neck - 1), top);
    });
  }
  // 影は画面の右下側
  ctx.beginPath();
  ctx.moveTo(cx + neck + 60, bottom);
  ctx.quadraticCurveTo(cx + neck + 66, top + 50, cx + neck + 46, top + 22);
  ctx.quadraticCurveTo(cx + 232, top + 42, cx + 256, bottom);
  ctx.fillStyle = 'rgba(30, 41, 80, 0.2)';
  ctx.fill();
  ctx.restore();
}

/** 帽子の画像の座標で描いた、つばの形。付け根は本体のふちに沿い、本体より少し広く張り出して、両端が下がる */
const CAP_BRIM = 'M84 626Q401 556 718 626C746 660 766 716 754 768Q746 798 712 784Q401 716 90 784Q56 798 48 768C36 716 56 660 84 626Z';
const CAP_STITCHES = [0.27, 0.5, 0.73].map((t) => `M${72 - 14 * t} ${640 + 118 * t}Q401 ${562 + 146 * t} ${730 + 14 * t} ${640 + 118 * t}`);
/** 画像のうち、つばより上の部分 */
const CAP_CROWN = 'M0 0H802V650H726Q401 552 76 650H0Z';

/** 帽子。本体は画像、つばは形を整えて描く。ctx は、画像の座標に合わせてある */
function drawCap(ctx: CanvasRenderingContext2D, crown: CanvasImageSource, [x, y]: Rect, brimColor: string): void {
  const brim = new Path2D(CAP_BRIM);
  ctx.save();
  ctx.clip(new Path2D(CAP_CROWN));
  ctx.drawImage(crown, x, y);
  ctx.restore();
  const tone = (k: number) => `rgb(${rgb(brimColor).map((v) => Math.round((v * 0.93 + 18) * k)).join(',')})`;
  ctx.lineJoin = 'round';
  ctx.fillStyle = tone(1);
  ctx.fill(brim);
  ctx.save();
  ctx.clip(brim);
  // 右側の影と、本体の下に落ちる影
  ctx.fillStyle = tone(0.78);
  ctx.fill(new Path2D('M600 560Q668 660 640 830H820V560Z'));
  ctx.lineWidth = 26;
  ctx.strokeStyle = tone(0.78);
  ctx.stroke(new Path2D('M84 626Q401 556 718 626'));
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(20, 24, 40, 0.4)';
  for (const line of CAP_STITCHES) ctx.stroke(new Path2D(line));
  ctx.restore();
  ctx.lineWidth = 9;
  ctx.strokeStyle = INK;
  ctx.stroke(brim);
}

function drawMark(ctx: CanvasRenderingContext2D, mark: number, at: { cx: number; eyeY: number; noseY: number; mouthY: number; gap: number }): void {
  const { cx, eyeY, noseY, mouthY, gap } = at;
  const dot = (x: number, y: number, r: number, color = '#3a2119') => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const plaster = (x: number, y: number, turn: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.fillStyle = '#f3dfbf';
    ctx.beginPath();
    ctx.roundRect(-23, -8, 46, 16, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#dcbf94';
    ctx.fillRect(-8, -6, 16, 12);
    ctx.restore();
  };
  if (mark === 1) dot(cx + gap / 2 + 17, eyeY + 27, 3.2);
  else if (mark === 2) dot(cx - 38, mouthY + 13, 3.2);
  else if (mark === 3) dot(cx - gap / 2 - 12, noseY - 4, 3.2);
  else if (mark === 4) {
    for (const s of [-1, 1]) for (const [x, y] of [[0, 0], [10, 5], [-10, 4], [4, 12], [-7, 13], [17, -2]]) dot(cx + s * (gap / 2 + 6) + s * x, eyeY + 40 + y, 1.9, 'rgba(140, 78, 48, 0.75)');
  } else if (mark === 5) plaster(cx, noseY - 34, 0);
  else if (mark === 6) plaster(cx - gap / 2 - 16, noseY + 6, -0.35);
  else if (mark === 7) {
    ctx.lineCap = 'round';
    for (const [color, width] of [['#8a4b32', 4], ['#e9a98d', 1.6]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(cx + gap / 2 - 4, noseY - 12);
      ctx.lineTo(cx + gap / 2 + 24, noseY + 10);
      ctx.stroke();
    }
  }
}

/** 部品の中の点 (ax, ay) を、画面の (x, y) に置く */
function put(c: CanvasRenderingContext2D, img: HTMLCanvasElement, r: Rect, ax: number, ay: number, x: number, y: number, sx: number, sy = sx, turn = 0): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.scale(sx, sy);
  c.drawImage(img, r[0] - ax, r[1] - ay);
  c.restore();
}

interface FaceLayout { fit: FaceFit; S: number; cx: number; eyeY: number; noseY: number; mouthY: number; gap: number }

/** 鼻・口・目・眉・ほくろ */
function drawFeatures(ctx: CanvasRenderingContext2D, sheets: Sheets, p: FaceParts, at: FaceLayout, mouthOverride?: number, hair = HAIRS[p.hairColor]): void {
  const { fit, S, cx, eyeY, noseY, mouthY, gap } = at;
  const skin = SKINS[p.skin];
  const nose = NOSE_ATLAS[p.nose];
  put(ctx, part(sheets, 'noses', nose, 'SKIN', skin), nose, NOSE_X[p.nose], nose[1] + nose[3], cx, noseY, fit.noseScale * S);
  const mouthNo = mouthOverride ?? p.mouth;
  const mouth = MOUTH_ATLAS[mouthNo];
  put(ctx, part(sheets, 'mouths', mouth, 'MOUTH', skin), mouth, ...MOUTH_AT[mouthNo], cx, mouthY, fit.mouthScale * S);

  const eye = EYE_ATLAS[p.eye];
  const [col, row] = [(p.eye % 12) % 4, Math.floor((p.eye % 12) / 4)];
  const eyeScale = fit.eyeScale * EYE_SHEET_SCALE[eye.s] * (1 + (p.eyeSize - 1) * 0.08) * S;
  for (const [r, ax, s] of [[eye.l, EYE_COL_L[col], -1], [eye.r, EYE_COL_R[col], 1]] as const) {
    put(ctx, part(sheets, eye.s, r, 'IRIS', IRISES[p.iris]), r, ax, EYE_ROW[row], cx + (s * gap) / 2, eyeY, eyeScale);
  }

  const brow = BROW_ATLAS[p.brow];
  const browScale = fit.browScale * S;
  // 大きく開いた目では、重ならないように眉を上げる
  const lift = Math.max(fit.browLift * S, (EYE_ROW[row] - Math.min(eye.l[1], eye.r[1])) * eyeScale + brow.l[3] * browScale * 0.3 + 3);
  const mid = (brow.l[0] + brow.l[2] + brow.r[0]) / 2;
  for (const [r, s] of [[brow.l, -1], [brow.r, 1]] as const) {
    const [ax, ay] = [r[0] + r[2] / 2, r[1] + r[3] / 2];
    const x = cx + (ax - mid) * browScale + (s * (gap - fit.eyeGap * S)) / 2;
    put(ctx, part(sheets, 'brows', r, 'HAIR', hair), r, ax, ay, x, eyeY - lift, browScale, browScale, -s * (p.browAngle - 2) * 0.055);
  }
  drawMark(ctx, p.mark, { cx, eyeY, noseY, mouthY, gap });
}

export interface PortraitLayout extends FaceLayout { headH: number; crownY: number; toChin: number; w: number; chinY: number; hairTipY: number }

/** 顔の各部の高さと幅 */
function layoutOf(p: FaceParts, fit: FaceFit): PortraitLayout {
  const S = fit.scale;
  const o = OUTLINE_ATLAS[p.outline];
  const headH = (o.chin - o.b[1]) * S;
  const toChin = headH * fit.eyeLevel;
  const eyeLine = fit.chinY - toChin;
  return {
    fit, S, cx: PORTRAIT_SIZE / 2, headH, crownY: fit.chinY - headH, toChin, w: o.w * S, chinY: fit.chinY,
    eyeY: eyeLine + (p.eyeHeight - 1) * 6 * S,
    noseY: eyeLine + toChin * fit.noseLevel,
    mouthY: eyeLine + toChin * fit.mouthLevel,
    // 顔の幅が広いほど、目の間も少し広げる
    gap: (fit.eyeGap * (0.55 + (0.45 * o.w) / 248) + (p.eyeGap - 2) * 7) * S,
    hairTipY: eyeLine + 32 * S,
  };
}

/** 髪は、こめかみの幅と、頭のてっぺん〜耳の中ほどに合わせる */
function drawHair(ctx: CanvasRenderingContext2D, sheets: Sheets, p: FaceParts, at: PortraitLayout, color = HAIRS[p.hairColor]): void {
  const h = HAIR_ATLAS[p.hair];
  put(ctx, part(sheets, 'hairs', h, 'HAIR', color), h, HAIR_TIP_X[p.hair % 4], HAIR_TIP_Y[Math.floor(p.hair / 4)], at.cx, at.hairTipY,
    (at.w / HAIR_HEAD_W) * at.fit.hairScale, (at.hairTipY - at.crownY + 4 * at.S) / HAIR_HEAD_H);
}

const tones = new Map<string, string>();
/** 髪の絵の平均の色。丸刈りは地肌が透けて明るいので、後ろ髪もこの色にそろえる */
export function hairTone(sheets: Sheets, p: FaceParts, color = HAIRS[p.hairColor]): string {
  const key = `${p.hair}/${color}`;
  const known = tones.get(key);
  if (known) return known;
  const img = part(sheets, 'hairs', HAIR_ATLAS[p.hair], 'HAIR', color);
  const d = img.getContext('2d')!.getImageData(0, 0, img.width, img.height).data;
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < d.length; i += 64) {
    if (d[i + 3] < 250) continue;
    n++;
    for (let c = 0; c < 3; c++) sum[c] += d[i + c];
  }
  const tone = `rgb(${sum.map((v) => Math.round(v / Math.max(1, n))).join(',')})`;
  tones.set(key, tone);
  return tone;
}

/** 小さく映るので、目・眉・口をほんの少し大きくする */
const HEAD_FIT: FaceFit = { ...FACE_FIT, eyeScale: FACE_FIT.eyeScale * 1.06, mouthScale: FACE_FIT.mouthScale * 1.08 };

/** 3Dの鼻の大きさ。絵の鼻の幅に合わせる（1が標準） */
const NOSE_MID = [...NOSE_ATLAS].sort((a, b) => a[2] - b[2])[NOSE_ATLAS.length >> 1][2];
const noseSize = (nose: number): number => Math.max(0.82, Math.min(1.15, Math.sqrt(NOSE_ATLAS[nose][2] / NOSE_MID)));

/** 3Dの頭の形。顔の絵の輪郭と同じ。hair を渡すと、帽子を取ったときの、その髪型のふくらみを付ける */
export function headShapeFor(outline: number, hair?: number, nose?: number): HeadShape {
  const o = OUTLINE_ATLAS[outline];
  const toChin = (o.chin - o.b[1]) * FACE_FIT.eyeLevel;
  const shape = headShapeOf(PLAYER_JAWS[outline], o.w / 2 / toChin, faceReliefOf(PLAYER_JAWS[outline], nose === undefined ? 1 : noseSize(nose)));
  if (hair === undefined) return shape;
  const [x, y, w] = HAIR_ATLAS[hair];
  const perUnit = toChin / shape.chin;
  const scaleX = (o.w / HAIR_HEAD_W) * FACE_FIT.hairScale;
  const scaleY = ((o.chin - o.b[1]) * (1 - FACE_FIT.eyeLevel) + 36) / HAIR_HEAD_H;
  const side = Math.max(HAIR_TIP_X[hair % 4] - x, x + w - HAIR_TIP_X[hair % 4]) * scaleX;
  const top = (HAIR_TIP_Y[Math.floor(hair / 4)] - y) * scaleY - 32;
  return { ...shape, hair: { half: Math.max(shape.half, (side / perUnit) * 0.95), crown: shape.eyeY + (top / perUnit) * 0.985, rough: HAIR_ROUGH[hair] } };
}

/** 目鼻の上に描き足すもの（涙など）。目と口の高さを渡す */
export type HeadExtra = (ctx: CanvasRenderingContext2D, at: { cx: number; eyeY: number; mouthY: number }) => void;

/** bare … 帽子を取った頭 */
export interface HeadDrawing { mouth?: number; extra?: HeadExtra; bare?: boolean }
/** 監督の頭に描き足すもの。shape は帽子を取ったときの頭の形、bald は頭のてっぺんが肌か */
export interface HeadOverlay {
  hairColor: string;
  shape: HeadShape;
  bald: boolean;
  skin: (ctx: CanvasRenderingContext2D, at: PortraitLayout) => void;
  hair: (ctx: CanvasRenderingContext2D, at: PortraitLayout, base: (to: CanvasRenderingContext2D, color?: string) => void) => void;
}

/** 輪郭の絵から、ほおやこめかみの線だけを取り出す。面の色は、3Dの塗りに任せる */
function faceLines(sheets: Sheets, p: FaceParts): HTMLCanvasElement {
  const { s, b } = OUTLINE_ATLAS[p.outline];
  const key = `${s}/${b[0]}/${b[1]}/LINES`;
  const hit = tinted.get(key);
  if (hit) return hit;
  const [canvas, ctx] = newCanvas(b[2], b[3]);
  ctx.drawImage(sheets[s], ...b, 0, 0, b[2], b[3]);
  const img = ctx.getImageData(0, 0, b[2], b[3]);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) d[i + 3] *= Math.max(0, Math.min(1, (140 - d[i + 1]) / 70));
  ctx.putImageData(img, 0, 0);
  tinted.set(key, canvas);
  return canvas;
}

/** 首の太さ。標準の選手を1とする */
export const neckWidthFor = (outline: number, most = 1.24): number => {
  const o = OUTLINE_ATLAS[outline];
  return Math.max(0.94, Math.min(most, 1 + ((o.neck / ((o.chin - o.b[1]) * FACE_FIT.eyeLevel)) * headShapeFor(outline).chin - 0.54) * 0.9));
};

/** 3Dの頭に映す、顔の各部の高さと幅 */
export const headLayout = (p: FaceParts): PortraitLayout => layoutOf(p, HEAD_FIT);

/** 3Dの選手の頭の絵に、顔の絵と同じ部品の目鼻と髪を、正面から映す */
export function drawHeadFeatures(target: CanvasRenderingContext2D, sheets: Sheets, p: FaceParts, { mouth, extra, bare }: HeadDrawing = {}, own?: HeadOverlay): void {
  const at = layoutOf(p, HEAD_FIT);
  const shape = own?.shape ?? headShapeFor(p.outline, bare ? p.hair : undefined, p.nose);
  const eyeLine = at.chinY - at.toChin;
  const top = shape.hair ? eyeLine - ((shape.hair.crown - shape.eyeY) * at.toChin) / shape.chin : at.crownY - 4 * at.S;
  projectFront(target, shape, { size: PORTRAIT_SIZE, cx: at.cx, eyeLine, toChin: at.toChin, top, hair: !own?.bald }, (ctx) => {
    const o = OUTLINE_ATLAS[p.outline];
    paintReliefShade(ctx, shape.relief, { cx: at.cx, eyeLine, toChin: at.toChin }, SKINS[p.skin]);
    ctx.save();
    // あごの線は、3Dの主線が描く
    ctx.beginPath();
    // 頭のてっぺんの線も、髪の少ない監督では髪に隠れないので使わない
    const from = own ? (at.crownY + eyeLine) / 2 : 0;
    ctx.rect(at.cx - at.w * 0.34, from, at.w * 0.68, eyeLine + at.toChin * 0.25 - from);
    // 輪郭の線を拾わないよう、あごの幅に合わせて内側だけを使う
    for (const side of [-1, 1]) {
      ctx.moveTo(at.cx, eyeLine + at.toChin * 0.25);
      for (let i = 3; i <= 8; i++) ctx.lineTo(at.cx + side * PLAYER_JAWS[p.outline][i] * at.toChin * 0.9, eyeLine + (at.toChin * i) / 12);
      ctx.lineTo(at.cx, eyeLine + (at.toChin * 8) / 12);
    }
    ctx.clip();
    put(ctx, faceLines(sheets, p), o.b, o.cx, o.chin, at.cx, at.chinY, at.S);
    ctx.restore();
    // 細い線が縮んで薄くならないように、2度重ねる
    drawFeatures(ctx, sheets, p, at, mouth, own?.hairColor);
    drawFeatures(ctx, sheets, p, at, mouth, own?.hairColor);
    own?.skin(ctx, at);
    extra?.(ctx, at);
    if (own) own.hair(ctx, at, (to, color) => drawHair(to, sheets, p, at, color));
    else drawHair(ctx, sheets, p, at);
  });
}

export function composeFace(sheets: Sheets, p: FaceParts, options: PortraitOptions = {}): HTMLCanvasElement {
  const fit = options.fit ?? FACE_FIT;
  const headwear = options.headwear ?? 'NONE';
  const at = layoutOf(p, fit);
  const { S, cx, crownY, eyeY } = at;
  const [canvas, ctx] = newCanvas(PORTRAIT_SIZE, PORTRAIT_SIZE);
  ctx.imageSmoothingQuality = 'high';
  const o = OUTLINE_ATLAS[p.outline];
  const skin = SKINS[p.skin];
  put(ctx, part(sheets, o.s, o.b, 'SKIN', skin), o.b, o.cx, o.chin, cx, fit.chinY, S);
  // 画像の肩の切れ端は使わず、首だけを残す（肩はユニフォームで描く）
  const neck = o.neck * S;
  // 首があごより太い輪郭では、肩の線があご先より上から始まる
  const shoulderY = fit.chinY - (o.neck >= 112 ? 45 : o.neck >= 84 ? 20 : 4) * S;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  for (const s of [-1, 1]) {
    ctx.clearRect(s < 0 ? 0 : cx + neck, shoulderY, cx - neck, PORTRAIT_SIZE);
    ctx.beginPath();
    ctx.moveTo(cx + s * neck, shoulderY);
    ctx.lineTo(cx + s * neck, fit.chinY + 60);
    ctx.stroke();
  }

  drawFeatures(ctx, sheets, p, at, options.mouth, options.hairColor);
  options.layers?.skin?.(ctx, at);

  const hat = headwear === 'NONE' ? null : HEADWEAR[headwear];
  const hatTop = crownY - fit.capLift * S;
  const hatScaleY = hat ? (eyeY - fit.brimLift * S - hatTop) / (hat.brim - hat.rect[1]) : 0;
  const hatScaleX = hat ? (o.w * hat.fit * S) / hat.width : 0;
  ctx.save();
  if (hat) {
    // 帽子の中に入る髪は描かない
    ctx.beginPath();
    ctx.rect(cx - (o.w * S) / 2 - 5, hatTop + (hat.side - hat.rect[1]) * hatScaleY - 12, o.w * S + 10, PORTRAIT_SIZE);
    ctx.clip();
  }
  const base = (to: CanvasRenderingContext2D, color = options.hairColor) => drawHair(to, sheets, p, at, color);
  if (options.layers?.hair) options.layers.hair(ctx, at, base);
  else base(ctx);
  ctx.restore();
  options.layers?.front?.(ctx, at);

  if (hat) {
    const sprite = part(sheets, 'headwear', hat.rect, 'CAP', options.capColor ?? '#1e3a8a');
    // 帽子は、つばを描き足した1枚にしてから載せる。つばは画像より左右に広い
    const side = headwear === 'CAP' ? 40 : 0;
    const box: Rect = [hat.rect[0] - side, hat.rect[1], hat.rect[2] + side * 2, hat.rect[3]];
    const [img, ic] = newCanvas(box[2], box[3]);
    ic.translate(-box[0], -box[1]);
    if (headwear === 'CAP') drawCap(ic, sprite, hat.rect, options.brimColor ?? options.capColor ?? '#1e3a8a');
    else ic.drawImage(sprite, hat.rect[0], hat.rect[1]);
    // つばの影を、顔の上にだけ落とす
    const [shade, sc] = newCanvas(PORTRAIT_SIZE, PORTRAIT_SIZE);
    put(sc, img, box, hat.cx, hat.rect[1], cx, hatTop + 13, hatScaleX * 0.97, hatScaleY);
    sc.globalCompositeOperation = 'source-in';
    sc.fillStyle = 'rgba(70, 28, 30, 0.34)';
    sc.fillRect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(shade, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    if (!options.headOnly) drawUniform(ctx, neck, fit.chinY, options.shirtColor ?? '#f8fafc', options.underColor ?? '#1e3a8a');
    put(ctx, img, box, hat.cx, hat.rect[1], cx, hatTop, hatScaleX, hatScaleY);
    if (options.insignia && options.insigniaColor) {
      ctx.save();
      ctx.translate(cx, hatTop + ((headwear === 'CAP' ? 420 : 370) - hat.rect[1]) * hatScaleY);
      paintMark(ctx, options.insignia, options.insigniaColor, options.insigniaRim ?? INK, 64);
      ctx.restore();
    } else if (options.insignia) {
      const [r, g, b] = rgb(options.capColor ?? '#1e3a8a');
      ctx.font = '900 62px "Times New Roman", "Yu Mincho", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 7;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = INK;
      ctx.fillStyle = r * 0.3 + g * 0.59 + b * 0.11 > 150 ? '#1e3a8a' : '#ffffff';
      const y = hatTop + ((headwear === 'CAP' ? 420 : 370) - hat.rect[1]) * hatScaleY;
      ctx.strokeText(options.insignia, cx, y);
      ctx.fillText(options.insignia, cx, y);
    }
  } else {
    if (!options.headOnly) drawUniform(ctx, neck, fit.chinY, options.shirtColor ?? '#f8fafc', options.underColor ?? '#1e3a8a');
  }
  return canvas;
}
