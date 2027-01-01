import { headPoint, sheetYaw, type HeadShape } from './celStyle';
import { CPU_CANVAS } from './cpuCanvas';

/** 正面の絵の寸法。eyeLine … 目の基準の高さ、toChin … そこからあご先まで、top … 髪のてっぺん、hair … 絵に髪が含まれるか（はみ出す所を髪の色でうめる） */
export interface FrontArt { size: number; cx: number; eyeLine: number; toChin: number; top: number; hair: boolean }

/** 正面の絵を映す範囲。これより横は、端の色を耳の前まで引き伸ばし、後ろ髪につなぐ */
const EDGE_YAW = 1.13;
const LAST_YAW = 1.3;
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
  const src = ctx.getImageData(0, 0, size, size).data;
  work.width = work.height = 0;

  const perUnit = (art.toChin / shape.chin) * k;
  const [cx, eyeLine] = [art.cx * k, art.eyeLine * k];
  const above = (shape.hair?.crown ?? shape.crown) - shape.eyeY;
  // 髪のてっぺん。これより上へはみ出す所も、髪の色でうめる
  let hairTop = 0;
  if (art.hair) while (hairTop < size - 2 && src[(hairTop * size + Math.round(cx)) * 4 + 3] < 250) hairTop++;
  const columns: { i: number; sin: number; fade: number }[] = [];
  for (let i = 0; i < W; i++) {
    const yaw = sheetYaw((i + 0.5) / W);
    const turn = Math.abs(yaw);
    if (turn > LAST_YAW) continue;
    columns.push({ i, sin: Math.sin(Math.min(turn, EDGE_YAW)) * Math.sign(yaw), fade: Math.min(1, (LAST_YAW - turn) / FADE_YAW) });
  }
  const [x0, x1] = [columns[0].i, columns[columns.length - 1].i + 1];
  const img = target.getImageData(x0, 0, x1 - x0, H);
  const out = img.data;
  for (let j = 0; j < H; j++) {
    const polar = ((j + 0.5) / H) * Math.PI;
    if (polar > UNDER_CHIN) break;
    const [w, y] = headPoint(shape, Math.PI / 2, polar);
    const up = Math.max(0, (y - shape.eyeY) / above);
    // 頭の上のほうは絵より低いので、額から上だけを少しずつ縮める
    const row = (up > 0 ? eyeLine - (above * perUnit * up + (eyeLine - art.top * k - above * perUnit) * up * up) : eyeLine + (shape.eyeY - y) * perUnit) - 0.5;
    const sy = Math.max(row, art.hair ? hairTop + 2 * k : 0);
    if (sy < 0 || sy >= size - 1) continue;
    const base = Math.floor(sy);
    for (const { i, sin, fade } of columns) {
      let sx = cx + sin * w * perUnit - 0.5;
      // 髪の絵の外へはみ出す所は、内側の髪の色でうめる
      if (art.hair && up > 0.3 && Math.abs(sin) > 0.5) {
        for (let x = sx; (x - cx) * sin > 0.45 * w * perUnit * Math.abs(sin); x -= Math.sign(sin) * k) {
          if (src[(base * size + Math.round(x)) * 4 + 3] < 250) continue;
          sx = x;
          break;
        }
      }
      const c0 = Math.floor(sx);
      let r0 = base;
      if (art.hair && up > 0.65) while (r0 < size / 2 && src[(r0 * size + c0) * 4 + 3] < 250) r0++;
      const fy = Math.max(0, Math.min(1, sy - r0));
      const fx = sx - c0;
      const a = (r0 * size + c0) * 4;
      const b = a + size * 4;
      const [w00, w10, w01, w11] = [(1 - fx) * (1 - fy) * src[a + 3], fx * (1 - fy) * src[a + 7], (1 - fx) * fy * src[b + 3], fx * fy * src[b + 7]];
      const sum = w00 + w10 + w01 + w11;
      if (sum < 2) continue;
      const alpha = (sum / 255) * fade;
      const o = (j * (x1 - x0) + i - x0) * 4;
      for (let c = 0; c < 3; c++) out[o + c] += ((src[a + c] * w00 + src[a + 4 + c] * w10 + src[b + c] * w01 + src[b + 4 + c] * w11) / sum - out[o + c]) * alpha;
    }
  }
  target.putImageData(img, x0, 0);
}
