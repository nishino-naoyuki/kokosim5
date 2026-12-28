import type { PaResultTile } from './types';

/** 打席が終わったとき（と、点が入ったとき・試合が終わったとき）の記録。名場面を選ぶのに使う */
export interface Play {
  inning: number;
  bottom: boolean;
  outs: number;
  /** プレーの前に、一・二・三塁に走者がいたか */
  on: [boolean, boolean, boolean];
  /** 打席の結果。打席が終わっていなければ無い（暴投での得点など） */
  tile?: PaResultTile;
  batter: string;
  pitcher: string;
  runs: number;
  /** プレーの前の、攻撃側から見た点差 */
  lead: number;
  scoreA: number;
  scoreB: number;
  /** このプレーで攻撃が終わったか、試合が終わったか */
  changed: boolean;
  over: boolean;
}

const BASES = '一二三';
const runnersText = (on: Play['on']): string => {
  const at = [...BASES].filter((_, i) => on[i]).join('');
  return at === '' ? '走者なし' : at === BASES ? '満塁' : `${at}塁`;
};

/** 点差が小さいまま、得点圏の走者を残して攻撃を終わらせた */
const isEscape = (p: Play): boolean => p.changed && p.runs === 0 && (p.on[1] || p.on[2]) && Math.abs(p.lead) <= 2 && !!p.tile;

function weight(p: Play): number {
  if (p.over) return 1000;
  if (isEscape(p)) return 8 + p.inning + (p.on.every(Boolean) ? 6 : 0);
  if (!p.runs) return 0;
  const after = p.lead + p.runs;
  const swing = p.lead <= 0 && after > 0 ? 25 : p.lead < 0 && after === 0 ? 18 : 0;
  return p.runs * 10 + swing + (p.tile === 'HR' ? 10 : 0) + (Math.abs(p.lead) <= 3 ? p.inning : 0);
}

/** 名場面を、起きた順に選ぶ。最後のプレーは必ず入る */
export const pickHighlights = (plays: readonly Play[], max = 6): Play[] => {
  const best = new Set(plays.filter((p) => weight(p) > 0).sort((a, b) => weight(b) - weight(a)).slice(0, max));
  return plays.filter((p) => best.has(p));
};

/** 「7回裏 1死一二塁」 */
export const whenText = (p: Play): string => `${p.inning}回${p.bottom ? '裏' : '表'} ${p.outs ? `${p.outs}死` : '無死'}${runnersText(p.on)}`;

/** その得点が試合をどう動かしたか。lead は点が入る前の攻撃側の点差、total は点が入った後の両校の合計 */
export function swingText(lead: number, runs: number, total: number, walkOff: boolean): '' | 'サヨナラ' | '逆転' | '同点' | '先制' | '勝ち越し' {
  const after = lead + runs;
  if (runs <= 0) return '';
  if (walkOff && lead <= 0 && after > 0) return 'サヨナラ';
  if (lead < 0) return after > 0 ? '逆転' : after === 0 ? '同点' : '';
  return lead === 0 ? (total === runs ? '先制' : '勝ち越し') : '';
}

/** 「松田が逆転2ラン本塁打」。label は打席の結果の呼び名 */
export function playText(p: Play, label: (tile: PaResultTile) => string): string {
  if (p.runs) {
    const turn = swingText(p.lead, p.runs, p.scoreA + p.scoreB, p.over && p.bottom);
    if (p.tile === 'HR') return `${p.batter}が${turn}${['ソロ', '2ラン', '3ラン', '満塁'][p.runs - 1]}本塁打`;
    const what = p.tile === 'ERR' ? '相手の失策' : p.tile ? `${p.batter}の${label(p.tile)}` : `${p.batter}の打席`;
    return `${what}で${turn ? `${turn}の` : ''}${p.runs}点`;
  }
  if (!p.tile) return '走者を刺して試合終了';
  const how = `${p.pitcher}が${p.batter}を${p.tile === 'OUT' ? '打ち' : `${label(p.tile)}に`}取`;
  return p.over ? `${how}って試合終了` : `${how}り、${runnersText(p.on)}のピンチをしのぐ`;
}
