import type { JawLine } from '../data/headShapes';

/**
 * 顔の凹凸（鼻・ほお・目のくぼみ・口元・あご・たるみ）。
 * 前後の出っ張りだけを決めるので、正面から見た輪郭と、映した目鼻の位置は変わらない。
 * 長さは、目からあご先までを1とする。x は顔の中央から横、t は目の高さから下。
 */
interface Bump {
  /** 出っ張る高さ。負ならくぼみ */
  a: number;
  /** 中心。x が 0 でなければ左右に1つずつ */
  x: number; t: number;
  /** 広がり。上と下で変えられる */
  wx: number; up: number; down: number;
  /** 横へ行くほど中心が上がる量（あごに沿う丸み） */
  bend: number;
  /** 頭の塗り（法線）に出す強さ。細かすぎて頂点では表せないものは 0 */
  form: number;
  /** 上からの光の影を、下側に描く */
  cast: boolean;
  /** 上側に描く、丸い光の強さ */
  shine: number;
}
/** 顔の凹凸。fat は太り具合、crease は、二重あごの線の高さと濃さ */
export interface FaceRelief { bumps: readonly Bump[]; crease: { t: number; bend: number; ink: number }; fat: number }

const bump = (a: number, x: number, wx: number, t: number, up: number, down = up, more: Partial<Bump> = {}): Bump =>
  ({ a, x, t, wx, up, down, bend: 0, form: 1, cast: false, shine: 0, ...more });
const smooth = (from: number, to: number, v: number): number => {
  const k = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

/** 輪郭から見た太り具合（0〜1）。あご先のすぐ上の幅で決める。えらの張った顔は太っていない */
export const fatnessOf = (jaw: JawLine): number => smooth(0.47, 0.64, jaw[10]);

/** nose は鼻の大きさ（1が標準） */
export function faceReliefOf(jaw: JawLine, nose = 1, fat = fatnessOf(jaw)): FaceRelief {
  const half = jaw[5];
  const lean = 1 - fat;
  return {
    bumps: [
      // 鼻すじ・鼻の頭・小鼻
      bump(0.12, 0, 0.06, 0.2, 0.2),
      bump(0.19 * nose, 0, 0.085 * nose, 0.4, 0.14, 0.06, { cast: true, shine: 0.5 }),
      bump(0.035 * nose, 0.085 * nose, 0.045, 0.43, 0.05, 0.04, { cast: true }),
      // 目のくぼみと、眉の出っ張り
      bump(-0.06, 0.4, 0.17, -0.02, 0.11),
      bump(0.03, 0, 0.42, -0.2, 0.07),
      // ほお。やせた顔はほお骨、太った顔は下ぶくれ
      bump(0.085 + 0.035 * fat, half * (0.62 + 0.06 * fat), 0.17 + 0.05 * fat, 0.34 + 0.16 * fat, 0.12 + 0.08 * fat, 0.12 + 0.08 * fat, { form: 0.7 + 0.15 * fat, shine: 0.3 + 0.35 * fat }),
      bump(-0.05 * lean, half * 0.72, 0.12, 0.66, 0.12),
      // 口元・くちびるの下・あご先
      bump(0.05 + 0.05 * fat, 0, 0.2 + 0.07 * fat, 0.63, 0.1, 0.08, { cast: true }),
      bump(-0.03, 0, 0.16, 0.77, 0.035, 0.035, { form: 0, cast: true }),
      bump(0.055 + 0.03 * fat, 0, 0.14 + 0.06 * fat, 0.88 - 0.05 * fat, 0.07, 0.07, { form: 0, shine: 0.4 }),
      // ほおのたれと、あごの下の肉
      ...(fat > 0 ? [
        bump(0.03 * fat, half * 0.72, 0.15, 0.82, 0.1, 0.1, { form: 1.3 }),
        bump(-0.03 * fat, 0, 0.3, 0.92, 0.045, 0.045, { form: 0, bend: 0.55 }),
        bump(0.045 * fat, 0, 0.4, 1, 0.07, 0.07, { form: 0, bend: 0.5 }),
      ] : []),
    ],
    crease: { t: 0.92, bend: 0.55, ink: smooth(0.35, 0.8, fat) },
    fat,
  };
}

/** その場所の出っ張りと、塗りに使う、横・下へ進んだときの傾き */
export function reliefAt(relief: FaceRelief, x: number, t: number): [height: number, dx: number, dt: number] {
  let [h, dx, dt] = [0, 0, 0];
  const side = Math.abs(x);
  for (const b of relief.bumps) {
    const u = (side - b.x) / b.wx;
    if (u > 2.4 || u < -2.4) continue;
    const d = t - b.t + b.bend * x * x;
    const w = d < 0 ? b.up : b.down;
    const v = d / w;
    if (v > 2.4 || v < -2.4) continue;
    const g = b.a * Math.exp(-u * u - v * v);
    h += g;
    dx -= (2 * u * g * b.form) / b.wx;
    dt -= (2 * v * g * b.form) / w;
  }
  if (x < 0) dx = -dx;
  return [h, dx, dt];
}

/** 影を計算する細かさ（目からあごまでの画素数）と、計算する範囲 */
const SHADE_PX = 110;
const [SIDE, TOP, BOTTOM] = [0.8, -0.3, 1.02];
let shadeCanvas: HTMLCanvasElement | null = null;

/**
 * 上からの光でいつも影になる所（鼻の下・くちびるの下・あごのたるみの下）と、明るくなる所を、正面の絵に描く。
 * 光は画面の上から当たるので、顔の向きが変わっても合う。横向きの陰影は、頭の塗り（法線）のほうで出る。
 */
export function paintReliefShade(ctx: CanvasRenderingContext2D, relief: FaceRelief, at: { cx: number; eyeLine: number; toChin: number }, skin: string): void {
  const [w, h] = [Math.round(SIDE * 2 * SHADE_PX), Math.round((BOTTOM - TOP) * SHADE_PX)];
  const [shade, shine] = [new Float32Array(w * h), new Float32Array(w * h)];
  for (const b of relief.bumps) {
    if (!b.cast && !b.shine) continue;
    for (let i = 0; i < w; i++) {
      const x = Math.abs((i + 0.5) / SHADE_PX - SIDE);
      const across = ((x - b.x) / b.wx) ** 2;
      if (across > 5) continue;
      const k = Math.exp(-across);
      const spot = b.shine * Math.exp(-across * 2.6);
      const center = b.t - b.bend * x * x;
      const [from, to] = [center - 2.2 * b.up, center + 2.2 * b.down].map((t) => Math.round((t - TOP) * SHADE_PX));
      for (let j = Math.max(0, from); j < Math.min(h, to); j++) {
        const d = (j + 0.5) / SHADE_PX + TOP - center;
        const v = d / (d < 0 ? b.up : b.down);
        const s = (2 * k * b.a * v * Math.exp(-v * v)) / (d < 0 ? b.up : b.down);
        if (b.cast && s > 0) shade[j * w + i] += s;
        if (b.shine) shine[j * w + i] = Math.max(shine[j * w + i], spot * Math.exp(-(((d + 0.45 * b.up) / (0.5 * b.up)) ** 2)));
      }
    }
  }
  const rgb = [1, 3, 5].map((c) => parseInt(skin.slice(c, c + 2), 16));
  const [dark, light] = [rgb.map((c, i) => c * [0.84, 0.7, 0.65][i]), rgb.map((c, i) => c + (255 - c) * [0.75, 0.66, 0.56][i])];
  const img = new ImageData(w, h);
  for (let i = 0; i < shade.length; i++) {
    const s = 0.6 * smooth(0.34, 0.5, shade[i]);
    const c = s > 0.02 ? dark : light;
    img.data[i * 4] = c[0];
    img.data[i * 4 + 1] = c[1];
    img.data[i * 4 + 2] = c[2];
    img.data[i * 4 + 3] = 255 * (s > 0.02 ? s : 0.6 * shine[i]);
  }
  shadeCanvas ??= document.createElement('canvas');
  shadeCanvas.width = w;
  shadeCanvas.height = h;
  shadeCanvas.getContext('2d')!.putImageData(img, 0, 0);
  ctx.drawImage(shadeCanvas, at.cx - SIDE * at.toChin, at.eyeLine + TOP * at.toChin, SIDE * 2 * at.toChin, (BOTTOM - TOP) * at.toChin);
  shadeCanvas.width = shadeCanvas.height = 0;

  const { t, bend, ink } = relief.crease;
  if (ink <= 0) return;
  // 二重あご：肉の境目の線と、その下の影
  const X = (x: number) => at.cx + x * at.toChin;
  const Y = (x: number, down = 0) => at.eyeLine + (t + down - bend * x * x) * at.toChin;
  const fold = (wide: number, down: number) => {
    ctx.beginPath();
    for (let x = -wide; x <= wide + 0.001; x += wide / 8) ctx.lineTo(X(x), Y(x));
    if (down) for (let x = wide; x >= -wide - 0.001; x -= wide / 8) ctx.lineTo(X(x), Y(x, down * (1 - (x / wide) ** 2)));
  };
  const tone = (k: number[], alpha: number) => `rgba(${rgb.map((c, i) => Math.round(c * k[i])).join(',')},${alpha * ink})`;
  ctx.fillStyle = tone([0.84, 0.7, 0.65], 0.7);
  fold(0.46, 0.06);
  ctx.fill();
  ctx.strokeStyle = tone([0.36, 0.22, 0.2], 0.85);
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  fold(0.3, 0);
  ctx.stroke();
}
