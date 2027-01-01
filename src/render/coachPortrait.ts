import type { CoachParts } from '../core/coach';
import type { FaceParts } from '../core/faceParts';
import { composeFace, INK, loadFaceSheets, PORTRAIT_SIZE, SKINS, type PortraitLayout, type PortraitOptions } from './facePortrait';

/**
 * 監督の顔（512×512、背景は透明）。輪郭と目鼻は選手の部品の絵を使い、
 * 大人の髪型・白髪・しわ・ひげ・眼鏡は、ここで線の絵として描き足す。
 */
type Sheets = Awaited<ReturnType<typeof loadFaceSheets>>;
type Ctx = CanvasRenderingContext2D;

/** 髪の色。「横だけ白髪」は黒に白を重ねる。眉は、髪ほど白くしない */
const HAIR_TONES = ['#22242b', '#3a2b22', '#2a2c33', '#54565d', '#868a91', '#cfd2d6'];
const BROW_TONES = ['#22242b', '#33261f', '#2a2c33', '#3c3e45', '#5c6067', '#8f9399'];
/** 選手の髪の絵を使う髪型の、その番号。無いものは SHAPES で描く */
const BASE_HAIR: readonly (number | null)[] = [0, 1, 4, 3, 5, 6, 8, null, null, null, null, null, null];

const shade = (hex: string, k: number, a = 1): string => `rgba(${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)))).join(',')},${a})`;
const mix = (hex: string, to: number, t: number): string => `rgb(${[1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(v + (to - v) * t); }).join(',')})`;

/** 頭に合わせた座標で描く。x は -1〜1 がこめかみ、y は 0 が頭のてっぺん、1 が目の高さ */
function grid(at: PortraitLayout): { X: (x: number) => number; Y: (y: number) => number } {
  const eyeLine = at.chinY - at.toChin;
  return { X: (x) => at.cx + (x * at.w) / 2, Y: (y) => at.crownY + y * (eyeLine - at.crownY) };
}
/** 「M x y C …」の数字を、頭に合わせた座標に直す */
function shape(at: PortraitLayout, d: string): Path2D {
  const { X, Y } = grid(at);
  let n = 0;
  return new Path2D(d.replace(/-?\d*\.?\d+/g, (v) => (n++ % 2 ? Y(Number(v)) : X(Number(v))).toFixed(1)));
}

interface HairShape {
  /** 髪の外側の形 */
  body: string;
  /** 毛の流れの線 */
  flow: string[];
  /** つや */
  shine?: string;
  /** 地肌の上の細い毛 */
  thin?: string[];
}
const SIDES = (top: number, inner: number): string => [-1, 1].map((s) => {
  const x = (v: number) => (v * s).toFixed(3);
  return `M${x(1)} 1.1 L${x(0.95)} 1.13 C${x(0.95)} .9 ${x(0.94)} .8 ${x(inner)} ${top + 0.18} C${x(inner)} ${top + 0.08} ${x(inner + 0.02)} ${top} ${x(inner + 0.06)} ${top - 0.05} C${x(1.03)} ${top + 0.1} ${x(1.08)} .74 ${x(1)} 1.1 Z`;
}).join(' ');
const SIDE_FLOW = (top: number): string[] => [-1, 1].flatMap((s) => [0, 1, 2].map((i) => `M${s * (0.93 + i * 0.03)} ${top + 0.12 + i * 0.06} C${s * (0.96 + i * 0.03)} ${top + 0.3} ${s * (0.97 + i * 0.02)} .8 ${s * (0.95 + i * 0.02)} 1.04`));

/** 髪型の番号 → 形 */
const SHAPES: Readonly<Record<number, HairShape>> = {
  // 七三分け。画面の左寄りで分けて、右へ流す
  7: {
    body: `M-1 1.1 L-.95 1.13 C-.95 .9 -.94 .76 -.86 .6 C-.78 .46 -.58 .42 -.46 .22 C-.3 .38 .1 .46 .52 .4 C.74 .42 .88 .58 .93 .8 L.95 1.13 L1 1.1 C1.08 .7 1.08 .18 .74 -.03 C.42 -.2 -.1 -.22 -.42 -.08 C-.52 -.05 -.7 -.01 -.8 .1 C-1.04 .34 -1.08 .7 -1 1.1 Z`,
    flow: ['M-.46 .22 C-.46 .1 -.42 0 -.34 -.1', 'M-.4 .2 C-.14 .28 .24 .34 .58 .3', 'M-.38 .1 C-.06 .14 .4 .18 .74 .32', 'M-.34 .02 C.06 -.02 .56 .04 .88 .36', 'M.64 .38 C.82 .44 .93 .62 .97 .84', 'M-.54 .3 C-.74 .36 -.9 .52 -.97 .8', 'M-.56 .16 C-.78 .24 -.96 .44 -1 .7'],
    shine: 'M-.22 .03 C.1 -.03 .42 .03 .6 .16 C.4 .1 .08 .06 -.2 .1 Z',
  },
  // オールバック
  8: {
    body: `M-1 1.1 L-.95 1.13 C-.95 .84 -.93 .62 -.8 .42 C-.64 .22 -.3 .24 0 .22 C.3 .24 .64 .22 .8 .42 C.93 .62 .95 .84 .95 1.13 L1 1.1 C1.08 .62 1.02 .16 .7 -.04 C.42 -.2 -.42 -.2 -.7 -.04 C-1.02 .16 -1.08 .62 -1 1.1 Z`,
    flow: ['M0 .22 C0 .1 0 0 0 -.1', 'M-.2 .24 C-.2 .1 -.16 -.02 -.12 -.1', 'M.2 .24 C.2 .1 .16 -.02 .12 -.1', 'M-.42 .24 C-.44 .12 -.38 0 -.3 -.08', 'M.42 .24 C.44 .12 .38 0 .3 -.08', 'M-.66 .32 C-.72 .2 -.64 .08 -.5 -.02', 'M.66 .32 C.72 .2 .64 .08 .5 -.02', 'M-.84 .52 C-.93 .38 -.9 .26 -.78 .14', 'M.84 .52 C.93 .38 .9 .26 .78 .14', 'M-.96 .84 C-1 .68 -1 .5 -.95 .38', 'M.96 .84 C1 .68 1 .5 .95 .38'],
    shine: 'M-.52 .1 C-.3 -.02 .3 -.02 .52 .1 C.3 .05 -.3 .05 -.52 .1 Z',
  },
  // 生え際が後退（こめかみの上が深く、真ん中だけ前に残る）
  9: {
    body: `M-1 1.1 L-.95 1.13 C-.95 .9 -.95 .72 -.91 .54 C-.88 .38 -.84 .2 -.66 .12 C-.5 .08 -.44 .2 -.3 .23 C-.12 .26 .12 .26 .3 .23 C.44 .2 .5 .08 .66 .12 C.84 .2 .88 .38 .91 .54 C.95 .72 .95 .9 .95 1.13 L1 1.1 C1.07 .62 1 .18 .68 0 C.42 -.12 -.42 -.12 -.68 0 C-1 .18 -1.07 .62 -1 1.1 Z`,
    flow: ['M0 .25 C0 .14 .02 .04 .04 -.05', 'M-.16 .24 C-.18 .14 -.14 .03 -.08 -.05', 'M.16 .24 C.18 .14 .16 .03 .14 -.05', 'M-.36 .2 C-.38 .1 -.32 .02 -.24 -.04', 'M.36 .2 C.38 .1 .32 .02 .26 -.04', 'M-.66 .12 C-.64 .06 -.56 .01 -.48 -.02', 'M.66 .12 C.64 .06 .56 .01 .48 -.02', 'M-.94 .6 C-.96 .44 -.92 .3 -.82 .18', 'M.94 .6 C.96 .44 .92 .3 .82 .18'],
  },
  // 頭のてっぺんが薄い（横の髪を残し、上は細い毛が渡る）
  10: {
    body: SIDES(0.3, 0.8),
    flow: SIDE_FLOW(0.3),
    thin: ['M-.86 .28 C-.6 .02 .1 -.1 .7 .12', 'M-.86 .32 C-.56 .1 .12 -.02 .76 .2', 'M-.84 .36 C-.5 .18 .14 .07 .78 .28', 'M-.82 .25 C-.5 -.04 .1 -.15 .6 .03'],
  },
  // 横だけ残る
  11: { body: SIDES(0.5, 0.88), flow: SIDE_FLOW(0.52) },
};

function paintHair(ctx: Ctx, at: PortraitLayout, h: HairShape, color: string): void {
  const { S } = at;
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const d of h.thin ?? []) {
    const line = shape(at, d);
    ctx.strokeStyle = shade(color, 0.75, 0.75);
    ctx.lineWidth = 3.4 * S;
    ctx.stroke(line);
  }
  const body = shape(at, h.body);
  ctx.fillStyle = color;
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  // 影は、選手の絵と同じ画面の右側
  const { X, Y } = grid(at);
  const dark = ctx.createLinearGradient(X(0.35), 0, X(1.05), 0);
  dark.addColorStop(0, shade(color, 0.6, 0));
  dark.addColorStop(0.5, shade(color, 0.6, 0.6));
  ctx.fillStyle = dark;
  ctx.fillRect(X(0), Y(-0.3), X(1.2) - X(0), Y(1.3) - Y(-0.3));
  if (h.shine) {
    ctx.fillStyle = mix(color, 255, 0.3);
    ctx.fill(shape(at, h.shine));
  }
  for (const [i, d] of h.flow.entries()) {
    ctx.strokeStyle = i % 2 ? mix(color, 255, 0.22) : shade(color, 0.5);
    ctx.lineWidth = (i % 2 ? 2 : 2.8) * S;
    ctx.stroke(shape(at, d));
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.2 * S;
  ctx.stroke(body);
}

/** 髪を1枚に描いてから、白髪を重ねて顔に載せる */
function drawCoachHair(ctx: Ctx, at: PortraitLayout, p: CoachParts, base: (to: Ctx, color: string) => void): void {
  const own = SHAPES[p.hair];
  if (!own && BASE_HAIR[p.hair] === null) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PORTRAIT_SIZE;
  const c = canvas.getContext('2d')!;
  if (own) paintHair(c, at, own, HAIR_TONES[p.hairColor]);
  else base(c, HAIR_TONES[p.hairColor]);
  const { X, Y } = grid(at);
  c.globalCompositeOperation = 'source-atop';
  if (p.hairColor === 2) {
    // 耳の上から白くなる
    for (const s of [-1, 1]) {
      const g = c.createLinearGradient(X(s * 1.08), 0, X(s * 0.66), 0);
      g.addColorStop(0, 'rgba(196,200,206,.7)');
      g.addColorStop(0.45, 'rgba(170,174,182,.5)');
      g.addColorStop(1, 'rgba(150,154,162,0)');
      c.fillStyle = g;
      c.fillRect(Math.min(X(0), X(s * 1.3)), Y(0.16), Math.abs(X(1.3) - X(0)), Y(1.3) - Y(0.16));
    }
  } else if (p.hairColor === 3) {
    // 白い毛を、筋にしてまぜる。短い髪では細かい点になる
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(222,225,230,.7)';
    const short = p.hair <= 3;
    const count = short ? 220 : 110;
    for (let i = 0; i < count; i++) {
      // 黄金比で散らし、偏らないようにする
      const [x, y] = [((i * 0.7549) % 1) * 2.16 - 1.08, ((i * 0.5698) % 1) * 1.25 - 0.14];
      c.lineWidth = (short ? 1.6 : 1.9) * at.S;
      c.beginPath();
      c.moveTo(X(x), Y(y));
      c.lineTo(X(x + x * (short ? 0.015 : 0.05)), Y(y + (short ? 0.03 : 0.12)));
      c.stroke();
    }
  }
  ctx.drawImage(canvas, 0, 0);
}

/** しわ・ひげ */
function drawAge(ctx: Ctx, at: PortraitLayout, p: CoachParts): void {
  const { cx, eyeY, noseY, mouthY, gap, S, w, chinY } = at;
  const skin = SKINS[p.skin];
  const unit = at.toChin / 100;
  const both = (draw: (x: (v: number) => number) => void) => { for (const s of [-1, 1]) draw((v) => cx + s * v); };
  const line = (width: number, strength: number, draw: () => void) => {
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = shade(skin, 0.5, strength);
    ctx.lineWidth = width * S;
    ctx.beginPath();
    draw();
    ctx.stroke();
  };
  const deep = p.wrinkle === 6;
  const k = deep ? 1 : 0.8;
  const out = gap / 2 + 30 * S;
  // --- しわ ---
  if ([1, 3, 4, 6].includes(p.wrinkle)) {
    both((x) => {
      line(2.4, k, () => {
        for (const [y0, x1, y1] of [[-3, 15, -9], [3, 17, 3], [9, 14, 14]] as const) {
          ctx.moveTo(x(out + 2 * S), eyeY + y0 * S);
          ctx.quadraticCurveTo(x(out + 9 * S), eyeY + ((y0 + y1) / 2) * S, x(out + x1 * S), eyeY + y1 * S);
        }
      });
    });
  }
  if (p.wrinkle >= 1) {
    // 目の下のたるみ。年を重ねた顔ほど、はっきりさせる
    both((x) => line(deep ? 2.8 : 2.2, p.wrinkle >= 4 ? k * 0.9 : 0.5, () => {
      ctx.moveTo(x(gap / 2 - 24 * S), eyeY + 23 * S);
      ctx.quadraticCurveTo(x(gap / 2 - 2 * S), eyeY + 35 * S, x(gap / 2 + 20 * S), eyeY + 25 * S);
    }));
  }
  if ([2, 3, 5, 6].includes(p.wrinkle)) {
    both((x) => line(deep ? 3.6 : 3, k, () => {
      ctx.moveTo(x(21 * S), noseY - 7 * S);
      ctx.quadraticCurveTo(x(38 * S), noseY + 6 * S, x((deep ? 43 : 40) * S), mouthY + (deep ? 10 : 0) * S);
    }));
  }
  if (p.wrinkle >= 4) {
    const { Y } = grid(at);
    const top = eyeY - 62 * S;
    for (let i = 0; i < (deep ? 3 : 2); i++) {
      const y = top - i * 13 * S;
      if (y < Y(0.3)) break;
      const half = w * (0.25 - i * 0.03);
      line(2.6, k * 0.85, () => {
        ctx.moveTo(cx - half, y + 3 * S);
        ctx.bezierCurveTo(cx - half * 0.5, y - 4 * S, cx - half * 0.2, y + 3 * S, cx, y + 1 * S);
        ctx.bezierCurveTo(cx + half * 0.2, y + 3 * S, cx + half * 0.5, y - 4 * S, cx + half, y + 3 * S);
      });
    }
    // 眉の間
    both((x) => line(2.4, k * 0.8, () => {
      ctx.moveTo(x(7 * S), eyeY - 40 * S);
      ctx.quadraticCurveTo(x(5 * S), eyeY - 32 * S, x(8 * S), eyeY - 25 * S);
    }));
  }
  if (deep) {
    both((x) => line(2.4, 0.7, () => {
      ctx.moveTo(x(w * 0.33), noseY - 4 * unit);
      ctx.quadraticCurveTo(x(w * 0.3), noseY + 10 * unit, x(w * 0.25), mouthY + 6 * unit);
    }));
  }

  // --- ひげ ---
  if (!p.beard) return;
  const tone = HAIR_TONES[p.hairColor === 2 ? 3 : p.hairColor];
  /** 口のまわりからあごまで。口の所は空ける */
  const jaw = new Path2D();
  const [wide, chin] = [w * 0.44, chinY - 4 * S];
  jaw.moveTo(cx - wide, noseY - 6 * S);
  jaw.bezierCurveTo(cx - wide, mouthY + 4 * unit, cx - w * 0.3, chin, cx, chin + 2 * S);
  jaw.bezierCurveTo(cx + w * 0.3, chin, cx + wide, mouthY + 4 * unit, cx + wide, noseY - 6 * S);
  jaw.bezierCurveTo(cx + w * 0.33, noseY + 14 * unit, cx + 42 * S, mouthY - 10 * S, cx + 26 * S, noseY + 9 * S);
  jaw.lineTo(cx - 26 * S, noseY + 9 * S);
  jaw.bezierCurveTo(cx - 42 * S, mouthY - 10 * S, cx - w * 0.33, noseY + 14 * unit, cx - wide, noseY - 6 * S);
  jaw.closePath();
  const lips = new Path2D();
  lips.ellipse(cx, mouthY + 3 * S, 29 * S, 9 * S, 0, 0, Math.PI * 2);
  const withoutLips = (draw: () => void) => {
    const hole = new Path2D();
    hole.rect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
    hole.addPath(lips);
    ctx.save();
    ctx.clip(hole, 'evenodd');
    draw();
    ctx.restore();
  };
  ctx.save();
  // 顔の外へはみ出さない
  ctx.globalCompositeOperation = 'source-atop';
  if (p.beard === 1 || p.beard === 2) {
    withoutLips(() => {
      ctx.filter = `blur(${5 * S}px)`;
      ctx.fillStyle = p.beard === 1 ? 'rgba(66,92,122,.24)' : 'rgba(58,56,62,.28)';
      ctx.fill(jaw);
      ctx.filter = 'none';
      if (p.beard === 1) return;
      ctx.clip(jaw);
      ctx.strokeStyle = shade(tone, 0.9, 0.7);
      ctx.lineWidth = 1.7 * S;
      ctx.beginPath();
      for (let y = noseY - 4 * S, r = 0; y < chin; y += 6.5 * S, r++) {
        for (let x = cx - wide + ((r % 2) * 4 + ((r * 7) % 3)) * S; x < cx + wide; x += 8 * S) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + (x - cx) * 0.012, y + 3 * S);
        }
      }
      ctx.stroke();
    });
  }
  const tuft = (path: Path2D, flow: () => void) => {
    ctx.fillStyle = tone;
    ctx.fill(path);
    ctx.save();
    ctx.clip(path);
    ctx.strokeStyle = mix(tone, 255, 0.25);
    ctx.lineWidth = 1.8 * S;
    ctx.beginPath();
    flow();
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = shade(tone, 0.45);
    ctx.lineWidth = 3 * S;
    ctx.lineJoin = 'round';
    ctx.stroke(path);
  };
  const strands = (from: number, to: number, y0: number, y1: number, spread: number) => {
    for (let x = from; x <= to; x += 7 * S) {
      ctx.moveTo(cx + x, y0);
      ctx.lineTo(cx + x * spread, y1);
    }
  };
  if (p.beard === 6) withoutLips(() => tuft(jaw, () => strands(-wide, wide, noseY, chin, 0.72)));
  if (p.beard === 3 || p.beard === 5) {
    const m = new Path2D();
    const top = noseY + 5 * S;
    const low = mouthY - 3 * S;
    m.moveTo(cx, top);
    m.bezierCurveTo(cx + 20 * S, top - 2 * S, cx + 34 * S, low - 8 * S, cx + 41 * S, low + 7 * S);
    m.bezierCurveTo(cx + 26 * S, low + 4 * S, cx + 12 * S, low + 1 * S, cx, low - 2 * S);
    m.bezierCurveTo(cx - 12 * S, low + 1 * S, cx - 26 * S, low + 4 * S, cx - 41 * S, low + 7 * S);
    m.bezierCurveTo(cx - 34 * S, low - 8 * S, cx - 20 * S, top - 2 * S, cx, top);
    tuft(m, () => strands(-36 * S, 36 * S, top, low + 8 * S, 1.25));
  }
  if (p.beard === 4 || p.beard === 5) {
    const g = new Path2D();
    const top = mouthY + 15 * S;
    g.moveTo(cx - 24 * S, top + 3 * S);
    g.quadraticCurveTo(cx, top - 4 * S, cx + 24 * S, top + 3 * S);
    g.bezierCurveTo(cx + 32 * S, top + 20 * S, cx + 24 * S, chin - 2 * S, cx, chin - 1 * S);
    g.bezierCurveTo(cx - 24 * S, chin - 2 * S, cx - 32 * S, top + 20 * S, cx - 24 * S, top + 3 * S);
    tuft(g, () => strands(-22 * S, 22 * S, top, chin, 0.6));
  }
  ctx.restore();
}

function drawMole(ctx: Ctx, at: PortraitLayout, mark: number): void {
  if (mark !== 4) return;
  const { cx, gap, noseY, S } = at;
  ctx.lineCap = 'round';
  for (const [color, width] of [['#8a4b32', 4], ['#e9a98d', 1.6]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(cx + gap / 2 - 4 * S, noseY - 12 * S);
    ctx.lineTo(cx + gap / 2 + 24 * S, noseY + 10 * S);
    ctx.stroke();
  }
}

function drawGlasses(ctx: Ctx, at: PortraitLayout, kind: number): void {
  if (!kind) return;
  const { cx, eyeY, gap, S, w } = at;
  const color = ['', '#1b1d26', '#8b93a1', '#8b93a1', '#1b1d26', '#6b3f22', '#2a2320'][kind];
  const thick = [0, 7, 4, 4, 7, 6.5, 5][kind] * S;
  const round = kind === 3;
  const [hw, hh] = round ? [34 * S, 31 * S] : kind === 2 ? [39 * S, 24 * S] : [40 * S, 27 * S];
  const y = eyeY + 3 * S;
  const lens = (s: number): Path2D => {
    const path = new Path2D();
    const x = cx + (s * gap) / 2 + s * 2 * S;
    if (round) path.ellipse(x, y, hw, hh, 0, 0, Math.PI * 2);
    else path.roundRect(x - hw, y - hh, hw * 2, hh * 2, [9 * S, 9 * S, 15 * S, 15 * S]);
    return path;
  };
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const s of [-1, 1]) {
    const path = lens(s);
    const x = cx + (s * gap) / 2 + s * 2 * S;
    ctx.fillStyle = kind === 6 ? 'rgba(74,46,24,.62)' : 'rgba(225,240,255,.14)';
    ctx.fill(path);
    // レンズの光
    ctx.save();
    ctx.clip(path);
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.lineWidth = 6 * S;
    ctx.beginPath();
    ctx.moveTo(x - hw * 0.75, y + hh * 0.1);
    ctx.lineTo(x - hw * 0.25, y - hh * 0.95);
    ctx.stroke();
    ctx.restore();
    const frame = (c: string, width: number) => {
      ctx.strokeStyle = c;
      ctx.lineWidth = width;
      if (kind === 4) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, PORTRAIT_SIZE, y - hh * 0.15);
        ctx.clip();
        ctx.stroke(path);
        ctx.restore();
      } else ctx.stroke(path);
      // つるは、こめかみまで
      ctx.beginPath();
      ctx.moveTo(x + s * hw, y - hh * 0.45);
      ctx.lineTo(cx + s * (w / 2 - 1 * S), y - hh * 0.62);
      ctx.stroke();
    };
    frame(INK, thick + 2.6 * S);
    frame(color, thick);
    if (kind === 4) {
      ctx.strokeStyle = 'rgba(70,80,96,.7)';
      ctx.lineWidth = 2 * S;
      ctx.stroke(path);
    }
  }
  const inner = gap / 2 + 2 * S - hw;
  for (const [c, width] of [[INK, thick + 2.6 * S], [color, thick]] as const) {
    ctx.strokeStyle = c;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(cx - inner, y - hh * 0.35);
    ctx.quadraticCurveTo(cx, y - hh * 0.75, cx + inner, y - hh * 0.35);
    ctx.stroke();
  }
  ctx.restore();
}

/** 選手の部品の番号に直す。目は小さめにして、若く見えないようにする */
const faceOf = (p: CoachParts): FaceParts => ({
  outline: p.outline, eye: p.eye, eyeSize: 0, eyeGap: 2, eyeHeight: 1, brow: p.brow, browAngle: p.browAngle, nose: p.nose, mouth: p.mouth,
  hair: BASE_HAIR[p.hair] ?? 0, skin: p.skin, hairColor: 0, iris: 1, mark: p.mark === 4 ? 0 : p.mark,
});

export type CoachLook = Pick<PortraitOptions, 'headwear' | 'capColor' | 'brimColor' | 'shirtColor' | 'underColor' | 'insignia' | 'insigniaColor' | 'insigniaRim'>;
export function composeCoach(sheets: Sheets, p: CoachParts, look: CoachLook = {}): HTMLCanvasElement {
  return composeFace(sheets, faceOf(p), {
    ...look,
    hairColor: BROW_TONES[p.hairColor],
    layers: {
      skin: (ctx, at) => { drawAge(ctx, at, p); drawMole(ctx, at, p.mark); },
      hair: (ctx, at, base) => drawCoachHair(ctx, at, p, base),
      front: (ctx, at) => drawGlasses(ctx, at, p.glasses),
    },
  });
}
