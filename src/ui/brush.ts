/**
 * 毛筆の字（玉ねぎ楷書「激」、玉点堂）。フォントとしては配れないので、使う字だけを絵にしたものを SVG で並べる。
 * 絵のない字は、明朝体で出す。字を増やすときは public/fonts/README.md を見る。
 */
import VICTORY from '../data/brushVictory.json';
import { esc } from './format';

/** 字の絵。512×512 の枠の線の形。横幅が枠と違う字（英数字）は [横幅, 形] */
export type BrushGlyphs = Record<string, string | (string | number)[]>;
const [EM, STEP, SPACE] = [512, 530, 300];
/** 縦書きで寝かせる字、右上へ寄せる字 */
const TURNED = /[ー〜～…（）「」『』()\-]/;
const SMALL = /[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ]/;

let glyphs: Promise<BrushGlyphs> | null = null;
/** 校歌に使う字の絵を読む。読めなければ、全部を明朝体で出す */
export function loadBrush(): Promise<BrushGlyphs> {
  glyphs ??= fetch(`${import.meta.env.BASE_URL}fonts/brush-song.json`).then((r) => {
    if (!r.ok) throw new Error(`毛筆の字を読めません（${r.status}）`);
    return r.json() as Promise<BrushGlyphs>;
  }).catch((e) => {
    console.warn(e);
    glyphs = null;
    return {};
  });
  return glyphs;
}

export function brushSvg(text: string, set: BrushGlyphs, vertical: boolean): string {
  let at = 0;
  const marks = [...text].map((c) => {
    const start = at;
    if (/\s/.test(c)) {
      at += SPACE;
      return '';
    }
    const g = set[c];
    const [wide, d] = Array.isArray(g) ? [Number(g[0]), String(g[1])] : [EM, g];
    at += vertical ? STEP : d ? wide : EM;
    let move = vertical ? `translate(${(EM - wide) / 2} ${start})` : `translate(${start} 0)`;
    if (vertical && TURNED.test(c)) move += ` rotate(90 ${wide / 2} ${EM / 2})`;
    else if (vertical && /[、。]/.test(c)) move += ' translate(290 -290)';
    else if (vertical && SMALL.test(c)) move += ' translate(50 -45)';
    return d ? `<path transform="${move}" d="${d}"/>` : `<text transform="${move}" x="${EM / 2}" y="440" text-anchor="middle" font-size="490">${esc(c)}</text>`;
  }).join('');
  const [w, h] = vertical ? [EM, at] : [at, EM];
  return `<svg class="brush" role="img" aria-label="${esc(text)}" viewBox="0 0 ${w} ${h}" style="width:${w / EM}em;height:${h / EM}em">${marks}</svg>`;
}

/** 決勝で勝ったときの「優勝！」と、「初優勝」「3年ぶり2回目」 */
export const victorySvg = (text = '優勝！'): string => brushSvg(text, VICTORY as unknown as BrushGlyphs, false);
