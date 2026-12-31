import { schoolsOf } from '../core/schools';
import type { Bracket } from '../core/tournament';
import { roundLabel } from '../core/tournament';
import { summerAreas } from '../game/qualifier';
import { CUP_FORMATS } from '../data/cupFormats';
import { esc } from './format';

/** 夏の県予選の方式。「全校のトーナメント。春の上位8校がシード。…」 */
export function summerText(prefecture: string): string {
  const { seeds, from, fromIn, second, apart, note } = CUP_FORMATS[prefecture].summer;
  const areas = summerAreas(prefecture);
  const size = areas.length > 1 ? `${areas.map((a) => `${a.label}（${a.schools.length}校）`).join('と')}に分かれて行う` : `${schoolsOf(prefecture).length}校のトーナメント`;
  const seed = seeds ? `春の上位${seeds + (second ?? 0)}校がシード${from ? `で、${fromIn ? `${fromIn}では` : ''}3回戦から登場` : ''}` : '';
  return [size, seed, apart ? '3回戦までは北部と南部に分かれて戦い、4回戦で初めて当たる' : '', note ?? ''].filter(Boolean).map((t) => `${t}。`).join('').replace(/。。/g, '。');
}
/** 秋の県予選の方式 */
export const autumnText = (prefecture: string): string => `${CUP_FORMATS[prefecture].autumn.note}。`;

/** 高校を選んでいないときに出す、その県の夏と秋の予選の方式 */
export function formatFacts(prefecture: string): string {
  const { summer, autumn } = CUP_FORMATS[prefecture];
  const row = (label: string, text: string, ok: boolean) => `<dt>${label}${ok ? '' : '<small>一部未確認</small>'}</dt><dd>${esc(text)}</dd>`;
  return `<dl class="cf-facts">${row('夏の予選', summerText(prefecture), summer.ok)}${row('秋の予選', autumnText(prefecture), autumn.ok)}</dl>`;
}

/** 表の下に出す、地区の中で戦う回と、これから抽選をやり直す回の知らせ */
export function drawNote(b: Bracket, played: number): string {
  const next = b.redraw?.from.find((r) => played < r);
  return `${b.zoned && played < b.zoned.rounds ? `${b.zoned.rounds}回戦までは、同じ地区の中で戦います。` : ''}${next !== undefined ? `${roundLabel(b.rounds, next)}の組み合わせは、その前の回が終わってから抽選します。` : ''}`;
}
