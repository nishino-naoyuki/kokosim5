import { facePartsFromSeed } from '../core/faceParts';
import type { UniformDesign } from '../core/types';
import { sockBands } from '../core/socks';
import { bands, linesOf, type FrontKind, type UniformLines } from '../core/uniformLines';
import { OUTLINE_ATLAS } from '../data/faceAtlas';
import { FACE_FIT, PORTRAIT_SIZE, SKINS } from '../render/facePortrait';
import { faceHeadSvg, type FaceOwner } from './faceImg';

interface FigureOptions {
  /** 胸のロゴ文字（漢字2〜4字） */
  mark?: string;
  /** 胸番号 */
  number?: number;
  /** 表示幅（px）。高さは形に合わせて決まる */
  width?: number;
  /** 台座を描くか */
  stage?: boolean;
  /** 顔を描く選手。なければ見本の選手 */
  face?: FaceOwner;
  /** 帽子の選手はグラブ、ヘルメットの選手はバットを持つ */
  headwear?: 'CAP' | 'HELMET';
  /** BUST は胸から上だけ */
  crop?: 'FULL' | 'BUST';
}

/** 2段階の濃淡（輪郭線・影）を作るため、HEXを少し暗くする */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * (1 - amount))));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** 明度から読みやすい文字色（白 or 濃紺）を返す */
export function contrastText(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const y = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return y > 0.62 ? '#14213d' : '#ffffff';
}

/*
 * 体の比率は、実際の人に合わせる。身長（帽子の先から足の裏まで）を約500として、
 * 頭は7分の1ほど、肩先 0.82、ひじ 0.63、腰（ベルト）0.60、股 0.47、手首 0.49、ひざ 0.29（足の裏からの高さ）。肩幅は袖を入れて 0.28。
 */
/** 上着。c は、襟の開きの半分 */
const shirtPath = (c: number): string => `M${130 - c} 112 L130 140 L${130 + c} 112 Q164 115 179 121 Q194 127 199 146 L210 184 L181 196 L174 168 Q170 200 173 232 L87 232 Q90 200 86 168 L79 196 L50 184 L61 146 Q66 127 81 121 Q96 115 ${130 - c} 112 Z`;
/** 頭の絵の、描く大きさ */
const HEAD_SIDE = 108;
const PANTS = 'M88 228 L172 228 Q184 262 182 320 Q181 382 174 432 L141 432 L132 294 L128 294 L119 432 L86 432 Q79 382 78 320 Q76 262 88 228 Z';
const SOCK = 'M89 426 Q83 452 95 498 L113 498 Q119 456 117 426 Z';
const ARM = 'M54 180 Q47 230 53 277 L70 279 Q75 234 83 190 Z';
const SHOE = 'M94 492 L114 492 Q118 506 117 517 Q101 525 77 521 Q73 512 83 503 Z';
let figures = 0;

/**
 * ユニフォームの立ち姿（帽子の先からスパイクまで）を描画するSVG。
 * UniformDesign の全項目（帽子/ヘルメット/柄/上着/アンダー/パンツ/ソックス）を反映する。
 * 顔は、選手一覧と同じ部品の画像を重ねたものを使う。
 */
export function uniformFigureSvg(u: UniformDesign, opt: FigureOptions): string {
  const headwear = opt.headwear ?? 'CAP';
  const bust = opt.crop === 'BUST';
  const [vx, vy, vw, vh] = bust ? [58, 6, 144, 188] : [0, -6, 260, 550];
  const w = opt.width ?? 260;
  const ink = '#1b1f2a';
  const id = `uf${figures++}`;

  const owner = opt.face ?? { faceSeed: 'uniform-model-3' };
  const parts = facePartsFromSeed(owner.faceSeed, owner);
  const skin = SKINS[parts.skin];
  // 首の太さは輪郭ごとに違う。襟の開きと体の幅を、首に合わせる
  const neck = (OUTLINE_ATLAS[parts.outline].neck * FACE_FIT.scale * HEAD_SIDE) / PORTRAIT_SIZE;
  const c = Math.round(Math.max(17, Math.min(24, neck + 3)));
  const SHIRT = shirtPath(c);
  const build = Math.max(1, Math.min(1.1, 1 + (neck - 16) * 0.016)).toFixed(3);
  const accent = u.accentLineColor ?? shade(u.shirtColor, 0.5);
  const kit = linesOf(u.style).kit;
  const markText = kit?.chest ?? opt.mark ?? '';
  /** 胸の文字と番号の、色・ふち・字体 */
  const [markInk, markRim, noInk, noRim] = kit ? [kit.ink, kit.rim, kit.num, kit.numRim] : [u.numberColor, u.shirtColor, u.numberColor, u.shirtColor];
  const edge = kit?.edge ?? accent;
  const markSize = kit ? Math.min(kit.font === 'B' ? 18 : 22, 104 / markText.length) : markText.length > 3 ? 18 : 23;
  const logo = kit?.font === 'L';
  const slant = kit && kit.font !== 'B' ? ` font-style="italic" transform="rotate(${logo ? 0 : -6} 130 178)"` : '';
  const slab = kit ? "Rockwell,'Roboto Slab',Georgia,serif" : '';
  const mirror = (inner: string) => `<g transform="translate(260 0) scale(-1 1)">${inner}</g>`;
  const both = (inner: string) => inner + mirror(inner);
  const line = (d: string, color: string, width: number) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
  const shape = (d: string, fill: string, width = 2.4) => `<path d="${d}" fill="${fill}" stroke="${ink}" stroke-width="${width}" stroke-linejoin="round"/>`;
  /** 服のしわと影 */
  const fold = (d: string) => `<path d="${d}" fill="none" stroke="#1b2440" stroke-opacity=".28" stroke-width="1.8" stroke-linecap="round"/>`;
  const shadow = (d: string) => `<path d="${d}" fill="#1b2440" fill-opacity=".15"/>`;

  const l = linesOf(u.style);
  const stripes = (y0: number, y1: number) => stripeSvg(l, accent, 130, 90, y0, y1, 8);
  /** 1か所の線。at は、線のならびの中心からのずれ */
  const lay = (kind: FrontKind, thin: number, thick: number, gap: number, d: (at: number) => string, color = accent) => bands(kind, color, l.trim, thin, thick, gap).map((b) => line(d(b.at), b.color, b.w)).join('');
  /** 袖口から、線のならびの中心までの距離 */
  const cuff = { 0: 0, 1: 4, 2: 7, 3: 10, T: 7 }[l.sleeve];
  const sockLines = sockArt(u, 77, 123, 103, 432, 494);
  const hand = `<g transform="translate(-3 -10)"><path d="M55 287 Q51 300 56 311 Q62 319 70 314 Q77 304 74 289 Z" fill="${skin}" stroke="${ink}" stroke-width="2"/><path d="M71 293 Q78 298 75 306" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round"/></g>`;
  const glove = `<g transform="translate(3 -10)"><path d="M176 292 Q174 276 188 276 Q206 270 214 286 Q224 304 216 324 Q208 340 190 334 Q176 326 176 312 Z" fill="#a8622c" stroke="${ink}" stroke-width="2.2"/><path d="M188 280Q184 300 190 330M199 277Q198 300 203 334M209 282Q212 302 213 326" fill="none" stroke="#6d3b16" stroke-width="2"/><path d="M178 296Q188 304 186 322" fill="none" stroke="#6d3b16" stroke-width="3"/></g>`;
  const bat = `<g transform="translate(-3 -10)"><path d="M61 296 L48 504 Q42 512 35 503 L58 296 Z" fill="#d9b077" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round" transform="rotate(4 60 300)"/><path d="M57 262 L65 262 L64 306 L56 306 Z" fill="#2a2d35" stroke="${ink}" stroke-width="1.6"/><ellipse cx="61" cy="261" rx="7" ry="3.500" fill="#2a2d35" stroke="${ink}" stroke-width="1.6"/></g>`;

  const lower = bust ? '' : `
  ${opt.stage === false ? '' : `<ellipse cx="130" cy="523" rx="126" ry="18" fill="#c5cfde" stroke="#9fb0c8" stroke-width="1.5"/><ellipse cx="130" cy="517" rx="126" ry="18" fill="#f6f9fd" stroke="#b7c4d8" stroke-width="1.5"/>`}
  <ellipse cx="130" cy="520" rx="62" ry="8" fill="#1b2440" opacity=".16"/>
  ${both(`${shape(SOCK, u.socksBaseColor, 2.2)}<g clip-path="url(#${id}k)">${sockLines}${shadow('M109 426 Q111 462 105 498 H121 V426 Z')}</g>
    ${shape(SHOE, '#17191f', 2.2)}<path d="M77 517Q101 521 117 513" fill="none" stroke="#e7eaf0" stroke-width="2.4"/><path d="M95 499l15 1M90 504l19 2" stroke="#e7eaf0" stroke-width="1.8" stroke-linecap="round"/>`)}
  ${shape(PANTS, u.pantsColor)}
  <g clip-path="url(#${id}p)">${stripes(226, 432)}
    ${both(lay(l.pants, 4, 11, 3, (at) => `M${89 + at} 228 Q${76 + at} 320 ${84 + at} 432`))}
    ${shadow('M131 294 L119 432 H108 Q118 366 115 296 Q123 290 131 294 Z')}${shadow('M160 244 Q170 340 157 432 H184 V228 Z')}
    ${both(fold('M129 290 Q115 299 101 296M121 314 Q109 325 96 325M84 376 Q98 388 118 383M88 404 Q102 413 118 408'))}</g>
  ${fold('M130 238V290')}`;

  // 頭は襟より先に描き、首の下が上着の中に入って見えるようにする
  const bodyOpen = `<g transform="translate(130 0) scale(${build} 1) translate(-130 0)">`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${w}" height="${Math.round((w * vh) / vw)}" role="img" aria-label="${headwear === 'CAP' ? '帽子' : 'ヘルメット'}をかぶった選手">
  <defs><clipPath id="${id}s"><path d="${SHIRT}"/></clipPath><clipPath id="${id}p"><path d="${PANTS}"/></clipPath><clipPath id="${id}k"><path d="${SOCK}"/></clipPath><clipPath id="${id}a"><path d="${ARM}"/></clipPath></defs>
  ${bodyOpen}${headwear === 'HELMET' && !bust ? bat : ''}
  ${both(`${bust ? '' : hand}${shape(ARM, u.underShirtColor, 2.2)}<g clip-path="url(#${id}a)">${shadow('M74 180 Q66 240 66 292 H92 V180 Z')}${fold('M57 236 Q64 242 72 240M56 246 Q62 250 68 249')}</g>`)}
  ${headwear === 'CAP' && !bust ? glove : ''}
  <path d="M${130 - neck} 84 H${130 + neck} V120 H${130 - neck} Z" fill="${skin}" stroke="${ink}" stroke-width="2"/>
  </g>${faceHeadSvg(owner, { uniform: u, insignia: markText[0] ?? 'S', headwear }, 130, 96, HEAD_SIDE)}${bodyOpen}
  <path d="M${128 - c} 113 L${132 - c} 106 Q130 121 ${128 + c} 106 L${132 + c} 113 L130 144 Z" fill="${u.underShirtColor}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
  ${lower}
  ${shape(SHIRT, u.shirtColor)}
  <g clip-path="url(#${id}s)">
    ${kit?.sash ? `<path d="M40 104H112Q102 146 70 176ZM182 158Q172 206 134 236H158Q180 214 184 190Z" fill="${kit.sash}"/>` : ''}${stripes(100, 236)}
    ${both(lay(l.side, 4, 11, 3, (at) => `M${90 + at} 168 Q${94 + at} 202 ${91 + at} 234`))}
    ${both(lay(l.shoulder, 4, 13, 3, (at) => `M${128 - c} ${108 + at} Q${80 + at} ${118 + at} ${62 + at} 196`))}
    ${l.arm === '0' ? '' : both(line('M96 110 Q86 140 88 172', accent, 4))}
    ${both(lay(l.sleeve, 4, 12, 2.5, (at) => `M${48 + (cuff + at) * 0.4} ${183 - (cuff + at) * 0.92} L${82 + (cuff + at) * 0.4} ${197 - (cuff + at) * 0.92}`, edge))}
    ${lay(l.collar, 4, 10, 2.5, (at) => `M${124 - c} ${110 + at} L130 ${145 + at} L${136 + c} ${110 + at}`, edge)}
    ${lay(l.front, 4, 11, 2.5, (at) => `M${130 + at} 140V${l.front === 'H' ? 186 : 232}`)}
    ${shadow('M157 118 Q148 176 160 234 H212 V111 Z')}${shadow('M76 190 L87 166 L90 196 Z')}
    ${both(fold('M87 168 Q96 180 109 182M90 200 Q100 206 109 205M89 222 Q101 217 110 219M64 158 Q73 167 82 167'))}
  </g>
  ${shape(SHIRT, 'none')}
  ${l.front === '1' || l.front === '3' || l.front === 'T' ? '' : line('M130 140V232', shade(u.shirtColor, 0.32), 1.6)}
  ${[153, 170, 187, 204, 221].map((y) => `<circle cx="130" cy="${y}" r="2.200" fill="#fff" stroke="${shade(u.shirtColor, 0.45)}"/>`).join('')}
  ${bust ? '' : `<rect x="86" y="224" width="88" height="11" rx="2" fill="#15171d" stroke="${ink}" stroke-width="1.6"/><rect x="122" y="225" width="16" height="9" rx="1.500" fill="#cfd4dc" stroke="${ink}"/>`}
  ${markText ? `<text x="${logo ? 153 : 130}" y="${logo ? 176 : 183}" font-size="${markSize.toFixed(1)}"${slant} font-weight="900" text-anchor="middle" fill="${markInk}" stroke="${markRim}" stroke-width="3" paint-order="stroke" font-family="${slab || "'Hiragino Sans','Yu Gothic UI','Meiryo',sans-serif"}" letter-spacing="1">${markText}</text>` : ''}
  ${opt.number !== undefined ? `<text x="${logo ? 107 : 153}" y="211" font-size="20" font-weight="900" text-anchor="middle" fill="${noInk}" stroke="${noRim}" stroke-width="3" paint-order="stroke" font-family="${slab || 'Arial,sans-serif'}">${opt.number}</text>` : ''}
  </g>
</svg>`;
}

/** 小さなユニフォームチップ（一覧用）：帽子・シャツ・パンツの3色を丸で示す */
export function uniformChip(u: UniformDesign): string {
  const dot = (c: string) => `<span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${c};border:1px solid #94a3b8;margin-right:2px"></span>`;
  return `${dot(u.capColor)}${dot(u.shirtColor)}${dot(u.underShirtColor)}${dot(u.pantsColor)}`;
}

/** 縦じま。cx を中心に、左右 half の幅に引く。gap は細いしまの間隔 */
function stripeSvg(l: UniformLines, color: string, cx: number, half: number, y0: number, y1: number, gap: number): string {
  if (l.stripe === 'NONE') return '';
  const step = l.stripe === 'PIN' ? gap : gap * 1.6;
  const n = Math.ceil(half / step);
  const xs = Array.from({ length: n * 2 }, (_, i) => cx + (i - n + 0.5) * step);
  const at = l.stripe === 'PAIR' ? xs.flatMap((x) => [x - gap * (l.kit?.twin ? 0.1 : 0.2), x + gap * (l.kit?.twin ? 0.1 : 0.2)]) : xs;
  const [stroke, w, o] = l.stripe === 'SHADOW' ? ['#28325a', gap * 0.8, 0.12] : [color, l.stripe === 'WIDE' ? gap * 0.45 : gap * 0.16, 0.85];
  const rows = (list: number[], ink: string) => `<path d="${list.map((x) => `M${x.toFixed(1)} ${y0}V${y1}`).join('')}" stroke="${ink}" stroke-width="${w.toFixed(2)}" opacity="${o}"/>`;
  return l.kit?.twin ? [0, 1].map((k) => rows(at.filter((_, i) => i % 2 === k), k ? l.kit!.twin : stroke)).join('') : rows(at, stroke);
}

const MINI_BODY = 'M11 15 L17 12 Q20 15 23 12 L29 15 L35 22 L31 26 L28.5 23.5 V38 H11.5 V23.5 L9 26 L5 22 Z';
const FLAT_PANTS = 'M11.5 38 H28.5 L29 62 H21 L20 45 L19 62 H11 Z';
let flats = 0;

/** 上着（幅40の絵）に入る線 */
function shirtLines(u: UniformDesign): string {
  const l = linesOf(u.style);
  const color = u.accentLineColor ?? u.capColor;
  const lay = (kind: FrontKind, thin: number, thick: number, d: (at: number) => string, ink = color) => bands(kind, ink, l.trim, thin, thick, 0.7).map((b) => `<path d="${d(b.at)}" stroke="${b.color}" stroke-width="${b.w.toFixed(2)}" fill="none"/>`).join('');
  const twice = (inner: string) => (inner ? `${inner}<g transform="translate(40 0) scale(-1 1)">${inner}</g>` : '');
  const edge = l.kit?.edge ?? color;
  const cuff = { 0: 0, 1: 0.9, 2: 1.5, 3: 2.2, T: 1.6 }[l.sleeve];
  const sash = l.kit?.sash ? `<path d="M4 11H17Q15 18 9 24ZM29 22Q27 32 20 38H25Q29 34 29 30Z" fill="${l.kit.sash}"/>` : '';
  return `${sash}${stripeSvg(l, color, 20, 16, 11, 38, 2.7)}${twice(lay(l.side, 0.9, 2.4, (at) => `M${12.6 + at} 23V38`))}${twice(lay(l.shoulder, 0.9, 2.8, (at) => `M16 ${12.4 + at}L${7 + at} 24`))}
    ${l.arm === '0' ? '' : twice(`<path d="M12.6 14Q11.4 19 11.8 24" stroke="${color}" stroke-width="1" fill="none"/>`)}${twice(lay(l.sleeve, 0.9, 2.6, (at) => `M${4.6 + (cuff + at) * 0.7} ${21.8 - (cuff + at) * 0.7}L${9.4 + (cuff + at) * 0.7} ${26.4 - (cuff + at) * 0.7}`, edge))}
    ${lay(l.collar, 0.9, 2.2, (at) => `M16 ${11.6 + at}Q20 ${16.6 + at} 24 ${11.6 + at}`, edge)}${lay(l.front, 0.9, 2.4, (at) => `M${20 + at} 14V${l.front === 'H' ? 25 : 38}`)}`;
}

/** 上着とパンツの平らな絵。ラインの入り方を見比べるのに使う */
export function uniformFlat(u: UniformDesign): string {
  const l = linesOf(u.style);
  const color = u.accentLineColor ?? u.capColor;
  const id = `fl${flats++}`;
  const legs = bands(l.pants, color, l.trim, 0.9, 2.4, 0.7).map((b) => `<path d="M${12.8 + b.at} 38L${12.4 + b.at} 62M${27.2 - b.at} 38L${27.6 - b.at} 62" stroke="${b.color}" stroke-width="${b.w.toFixed(2)}"/>`).join('');
  return `<svg class="uni-flat" viewBox="3 10 34 54" width="50" height="79" aria-hidden="true"><clipPath id="${id}"><path d="${MINI_BODY}"/></clipPath><clipPath id="${id}p"><path d="${FLAT_PANTS}"/></clipPath>
    <path d="${FLAT_PANTS}" fill="${u.pantsColor}"/><g clip-path="url(#${id}p)">${stripeSvg(l, color, 20, 10, 38, 62, 2.7)}${legs}</g><path d="${FLAT_PANTS}" fill="none" stroke="#334155" stroke-width=".9" stroke-linejoin="round"/>
    <path d="${MINI_BODY}" fill="${u.shirtColor}"/><g clip-path="url(#${id})">${shirtLines(u)}</g><path d="${MINI_BODY}" fill="none" stroke="#334155" stroke-width=".9" stroke-linejoin="round"/><path d="M11.500 37.300H28.500" stroke="#15171d" stroke-width="1.5"/></svg>`;
}

/** ソックスの柄。x0〜x1 の幅に、すそ y0 からくつの上 y1 まで描く。cx は足の中心 */
function sockArt(u: UniformDesign, x0: number, x1: number, cx: number, y0: number, y1: number): string {
  const [line, len, w] = [u.socksLineColor ?? '#ffffff', y1 - y0, x1 - x0];
  const Y = (t: number) => (y0 + len * t).toFixed(1);
  const rows = sockBands(u.socksType, line, u.socksTrimColor).map((b) => `<rect x="${x0}" y="${Y(b.from)}" width="${w}" height="${(len * (b.to - b.from)).toFixed(1)}" fill="${b.color}"/>`).join('');
  if (u.socksType === 'SIDE_LINE') return `<path d="M${cx - w * 0.17} ${y0}V${Y(1.3)}" stroke="${line}" stroke-width="${w * 0.1}"/>`;
  return u.socksType === 'STIRRUP' ? `<ellipse cx="${cx}" cy="${Y(1.3)}" rx="${w * 0.2}" ry="${len * 0.92}" fill="${line}"/>` : rows;
}

/** ひざから下の絵。ソックスのデザインを見比べるのに使う */
export function sockFlat(u: UniformDesign): string {
  const id = `sk${flats++}`;
  const leg = 'M10 14 Q8 30 13 50 L12 54 H28 L27 50 Q32 30 30 14 Z';
  return `<svg class="uni-flat" viewBox="3 2 36 62" width="44" height="76" aria-hidden="true"><clipPath id="${id}"><path d="${leg}"/></clipPath>
    <path d="${leg}" fill="${u.socksBaseColor}"/><g clip-path="url(#${id})">${sockArt(u, 6, 34, 20, 15, 52)}</g><path d="${leg}" fill="none" stroke="#334155" stroke-width="1" stroke-linejoin="round"/>
    <path d="M9 3H31L31.5 15Q20 18 8.500 15Z" fill="${u.pantsColor}" stroke="#334155" stroke-width="1" stroke-linejoin="round"/><path d="M12 52H28L36 58Q37 62 33 62H12Q10 57 12 52Z" fill="#17191f" stroke="#334155" stroke-width="1"/></svg>`;
}

/** 上着と帽子だけの小さな絵。柄まで分かるので、学校の一覧や対戦カードで使う */
export function uniformMini(u: UniformDesign, size = 34): string {
  const id = `um${flats++}`;
  return `<svg class="uni-mini" viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true"><clipPath id="${id}"><path d="${MINI_BODY}"/></clipPath>
    <path d="${MINI_BODY}" fill="${u.shirtColor}"/><g clip-path="url(#${id})">${shirtLines(u)}</g><path d="${MINI_BODY}" fill="none" stroke="#334155" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M13.500 8.500Q13.500 1.500 20 1.500T26.500 8.500Z" fill="${u.capColor}" stroke="#334155" stroke-width="1"/><path d="M12 8.500H28Q27 11 20 10.500T12 8.500Z" fill="${u.capBrimColor ?? u.capColor}" stroke="#334155" stroke-width=".9"/></svg>`;
}
