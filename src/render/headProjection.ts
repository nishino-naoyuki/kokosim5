import { headPoint, sheetYaw, type HeadShape } from './celStyle';
import { CPU_CANVAS } from './cpuCanvas';

/** 正面の絵の寸法。eyeLine … 目の基準の高さ、toChin … そこからあご先まで、top … 髪のてっぺん、hair … 絵に髪が含まれるか（はみ出す所を髪の色でうめる） */
export interface FrontArt { size: number; cx: number; eyeLine: number; toChin: number; top: number; hair: boolean }

/** 正面の絵を映す範囲。これより横は、端の色を耳の前まで引き伸ばし、後ろ髪につなぐ */
const EDGE_YAW = 1.27;
const LAST_YAW = 1.36;
/** あごの裏には映さない */
const UNDER_CHIN = 2.985;
const FADE_YAW = 0.08;

let work: HTMLCanvasElement | null = null;

/**
 * 正面から見た絵を、頭の形に沿って、頭の絵（横は頭を1周、縦はてっぺんからあご先）へ写す。
 * 正面から見ると、元の絵とまったく同じ位置・形に見える。
 */
export function projectFront(target: CanvasRenderingContext2D, shape: HeadShape, art: FrontArt, draw: (ctx: CanvasRenderingContext2D) => void): void {
  const { width: W, height: H } = target.canvas;
  const k = H / 512;
  const size = Math.round(art.size * k);
  work ??= document.createElement('canvas');
  // 大きさを入れ直すと、前の絵も消える
  work.width = work.height = size;
  const ctx = work.getContext('2d', CPU_CANVAS)!;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(k, k);
  draw(ctx);
  const perUnit = (art.toChin / shape.chin) * k;
  const eyeLine = art.eyeLine * k;
  // 頭に映る範囲だけを読む
  const reach = Math.ceil(Math.max(shape.half, shape.hair?.half ?? 0) * perUnit) + 3;
  const left = Math.max(0, Math.floor(art.cx * k - reach));
  const wide = Math.min(size - left, reach * 2 + 2);
  const tall = Math.min(size, Math.ceil(eyeLine + art.toChin * k) + 3);
  const src = ctx.getImageData(left, 0, wide, tall).data;
  const cx = art.cx * k - left;
  // 4つの色を1つの数で見る。何も描いていない所（ほとんどが肌）を、すぐ飛ばすため
  const whole = new Uint32Array(src.buffer);
  work.width = work.height = 0;

  const above = (shape.hair?.crown ?? shape.crown) - shape.eyeY;
  // 髪のてっぺん。これより上へはみ出す所も、髪の色でうめる
  let hairTop = 0;
  if (art.hair) while (hairTop < tall - 2 && src[(hairTop * wide + Math.round(cx)) * 4 + 3] < 250) hairTop++;
  const turns: { i: number; sin: number; fade: number }[] = [];
  for (let i = 0; i < W; i++) {
    const yaw = sheetYaw((i + 0.5) / W);
    const turn = Math.abs(yaw);
    if (turn > LAST_YAW) continue;
    turns.push({ i, sin: Math.sin(Math.min(turn, EDGE_YAW)) * Math.sign(yaw), fade: Math.min(1, (LAST_YAW - turn) / FADE_YAW) });
  }
  const [x0, x1] = [turns[0].i, turns[turns.length - 1].i + 1];
  const [sins, fades] = [Float32Array.from(turns, (c) => c.sin), Float32Array.from(turns, (c) => c.fade)];
  const columns = turns.length;
  const img = target.getImageData(x0, 0, x1 - x0, H);
  const out = img.data;
  const outWhole = new Uint32Array(out.buffer);
  /** 列ごとの、髪の上の端（まだ調べていなければ -1） */
  const tops = new Int16Array(wide).fill(-1);
  for (let j = 0; j < H; j++) {
    const polar = ((j + 0.5) / H) * Math.PI;
    if (polar > UNDER_CHIN) break;
    const [w, y] = headPoint(shape, Math.PI / 2, polar);
    const up = Math.max(0, (y - shape.eyeY) / above);
    // 頭の上のほうは絵より低いので、額から上だけを少しずつ縮める
    const row = (up > 0 ? eyeLine - (above * perUnit * up + (eyeLine - art.top * k - above * perUnit) * up * up) : eyeLine + (shape.eyeY - y) * perUnit) - 0.5;
    const sy = Math.max(row, art.hair ? hairTop + 2 * k : 0);
    if (sy < 0 || sy >= tall - 1) continue;
    const base = Math.floor(sy);
    const far = w * perUnit;
    const spread = art.hair && up > 0.3;
    for (let n = 0; n < columns; n++) {
      const sin = sins[n];
      let sx = cx + sin * far - 0.5;
      // 髪の絵の外へはみ出す所は、内側の髪の色でうめる
      if (spread && (sin > 0.5 || sin < -0.5)) {
        const step = sin > 0 ? k : -k;
        for (let x = sx; (x - cx) * sin > 0.45 * far * Math.abs(sin); x -= step) {
          if (whole[base * wide + Math.round(x)] >>> 24 < 250) continue;
          sx = x;
          break;
        }
      }
      const c0 = Math.floor(sx);
      let r0 = base;
      if (art.hair && up > 0.65) {
        if (tops[c0] < 0) {
          let y0 = hairTop;
          while (y0 < tall / 2 && whole[y0 * wide + c0] >>> 24 < 250) y0++;
          tops[c0] = y0;
        }
        r0 = Math.max(r0, tops[c0]);
      }
      const first = r0 * wide + c0;
      const pixel = whole[first];
      if (pixel === whole[first + 1] && pixel === whole[first + wide] && pixel === whole[first + wide + 1]) {
        if (!pixel) continue;
        // べた塗りの中は、混ぜずに写す
        if (pixel >>> 24 === 255 && fades[n] === 1) {
          outWhole[j * columns + n] = pixel;
          continue;
        }
      }
      const fy = Math.max(0, Math.min(1, sy - r0));
      const fx = sx - c0;
      const a = first * 4;
      const b = a + wide * 4;
      const w00 = (1 - fx) * (1 - fy) * src[a + 3];
      const w10 = fx * (1 - fy) * src[a + 7];
      const w01 = (1 - fx) * fy * src[b + 3];
      const w11 = fx * fy * src[b + 7];
      const sum = w00 + w10 + w01 + w11;
      if (sum < 2) continue;
      const alpha = (sum / 255) * fades[n];
      const o = (j * columns + n) * 4;
      const k0 = alpha / sum;
      const rest = 1 - alpha;
      out[o] = out[o] * rest + (src[a] * w00 + src[a + 4] * w10 + src[b] * w01 + src[b + 4] * w11) * k0;
      out[o + 1] = out[o + 1] * rest + (src[a + 1] * w00 + src[a + 5] * w10 + src[b + 1] * w01 + src[b + 5] * w11) * k0;
      out[o + 2] = out[o + 2] * rest + (src[a + 2] * w00 + src[a + 6] * w10 + src[b + 2] * w01 + src[b + 6] * w11) * k0;
    }
  }
  target.putImageData(img, x0, 0);
}
