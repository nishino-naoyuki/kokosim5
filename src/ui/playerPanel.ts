import { pitchVelocity } from '../core/abilities';
import { aptitude, subPositions } from '../core/aptitude';
import type { BatLine, PitLine } from '../core/matchSim';
import type { Player, Position, UniformDesign } from '../core/types';
import type { StatRow } from '../game/playerStats';
import { registerActions } from './core';
import { condIcon, stamBar } from './condIcon';
import { faceImg } from './faceImg';
import { pitchTable } from './pitchTable';
import { traitPanel } from './traitPanel';
import { backNo, esc, HAND, POS_JA, POS_LONG, rank } from './format';
import { avgText, eraText, inningsText } from './statTable';

type Row = [label: string, value: (p: Player) => string];
export const BAT_ROWS: Row[] = [
  ['ミート', (p) => rank(p.abilities.contact)],
  ['長打力', (p) => rank(p.abilities.power)],
  ['選球眼', (p) => rank(p.abilities.eye)],
  ['走力', (p) => rank(p.abilities.speed)],
  ['肩の強さ', (p) => rank(p.abilities.arm)],
  ['捕球力', (p) => rank(p.abilities.fielding)],
  ['反応速度', (p) => rank(p.abilities.reaction)],
  ['判断力', (p) => rank(p.abilities.judgment)],
  ['バント', (p) => rank(p.abilities.bunt)],
  ['度胸', (p) => rank(p.abilities.guts)],
];
/** 捕手だけに出す行 */
export const LEAD_ROW: Row = ['リード', (p) => rank(p.abilities.lead)];
export const PITCH_ROWS: Row[] = [
  ['球速', (p) => `<b>${Math.round(pitchVelocity(p.abilities.arm, p.abilities.form, p.traits))}</b>km/h`],
  ['制球', (p) => rank(p.abilities.control)],
  ['変化球', (p) => rank(p.abilities.breaking)],
  ['スタミナ', (p) => rank(p.abilities.stamina)],
];

export const abilityGrid = (p: Player, rows: Row[]): string =>
  `<div class="bd-abs">${rows.map(([k, v]) => `<div><span>${k}</span><span>${v(p)}</span></div>`).join('')}</div>`;

const table = (kind: string, heads: string[], rows: string[][]): string =>
  `<table class="ps-tbl ${kind}"><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th>${c}</th>`)).join('')}</tr>`).join('')}</tbody></table>`;

const none = (label: string, n: number): string[] => [label, ...Array.from({ length: n }, () => '-')];
const batCells = (label: string, b: BatLine | undefined): string[] =>
  b?.games ? [label, String(b.games), `<b class="av">${avgText(b)}</b>`, `${b.h}/${b.ab}`, String(b.hr), String(b.rbi), String(b.bb), String(b.k)] : none(label, 7);
const pitCells = (label: string, p: PitLine | undefined): string[] =>
  p?.games ? [label, String(p.games), `<b class="av">${eraText(p)}</b>`, inningsText(p.outs), `${p.win}-${p.loss}`, String(p.h), String(p.k), String(p.bb)] : none(label, 7);

/** 期間ごとの成績。投手は投手成績を先に、打席に立っていれば打撃成績も出す */
export function statTables(rows: readonly StatRow[], asPitcher: boolean): string {
  const bat = table('bat', ['打撃', '試', '打率', '安/打', '本', '点', '四', '振'], rows.map((r) => batCells(r.label, r.record?.bat)));
  if (!asPitcher && !rows.some((r) => r.record?.pit)) return bat;
  const pit = table('pit', ['投球', '登', '防御率', '回', '勝敗', '安', '振', '四'], rows.map((r) => pitCells(r.label, r.record?.pit)));
  return asPitcher ? pit + (rows.some((r) => r.record?.bat.pa) ? bat : '') : bat + pit;
}

export interface PanelOptions {
  player: Player;
  /** 「3番」「控え」「#10」 */
  tag: string;
  pos: Position;
  uniform: UniformDesign;
  stats: readonly StatRow[];
  /** 成績の説明（どの大会の分か、なければその理由） */
  statNote?: string;
  /** 投手の残り体力（%） */
  /** 顔の横に出す背番号 */
  jersey?: number;
  stamina?: number;
  /** 今日の成績（試合中だけ） */
  today?: string;
}

/** 低い画面では、能力と成績を切り替えて見せる（高さがあれば、続けて両方を出す）。選んだほうは、選手を替えても続く */
let shown: 'ab' | 'st' = 'ab';
registerActions({
  'pp-tab': (el) => {
    shown = el.dataset.v === 'st' ? 'st' : 'ab';
    document.querySelectorAll('.pp').forEach((x) => { x.className = `pp ${shown}`; });
    el.closest('.pp')!.querySelectorAll('.pp-tabs button').forEach((b) => b.classList.toggle('on', b === el));
  },
});
const tabBtn = (v: typeof shown, label: string): string => `<button data-act="pp-tab" data-v="${v}" class="${v === shown ? 'on' : ''}">${label}</button>`;

/** 選手1人の、顔・調子・能力・成績 */
export function playerPanel({ player: p, tag, pos, uniform, stats, statNote, jersey, stamina, today }: PanelOptions): string {
  const fit = aptitude(p, pos);
  const color = { '◎': '#15803d', '○': '#0f766e', '△': '#b45309', '×': '#dc2626' }[fit];
  const pitcher = p.position === 'P';
  return `<div class="pp ${shown}"><div class="bd-who">
      ${faceImg(p, { size: 52, uniform })}${backNo(jersey)}
      <div><b>${esc(p.name.family)} ${esc(p.name.given)}</b><span>${tag}・${p.grade}年・${HAND(p)}${p.from ? `・${esc(p.from.replace(/[都府県]$/, ''))}出身` : ''}</span></div>
      ${condIcon(p.condition, true)}
    </div>
    ${stamina === undefined ? '' : `<div class="ps-stam"><span>残り体力</span>${stamBar(stamina)}</div>`}
    <div class="tabset pp-tabs">${tabBtn('ab', '能力')}${tabBtn('st', '成績')}</div>
    <div class="pp-ab">${traitPanel(p, '特性なし')}${abilityGrid(p, pitcher ? [...PITCH_ROWS, ...BAT_ROWS] : p.position === 'C' || pos === 'C' ? [LEAD_ROW, ...BAT_ROWS] : BAT_ROWS)}${pitcher ? pitchTable(p) : ''}
    <div class="bd-more"><span>守備: <b style="color:${color}">${POS_LONG[pos]} ${fit}</b></span>
      <span>守れる位置: ${POS_JA[p.position]}◎ ${subPositions(p)}</span></div></div>
    <div class="pp-st">${today ?? ''}${statTables(stats, pitcher)}${statNote ? `<p class="pp-note">${esc(statNote)}</p>` : ''}</div></div>`;
}
