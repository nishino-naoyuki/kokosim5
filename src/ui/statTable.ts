import type { BatLine, PitLine } from '../core/matchSim';
import { battingAverage, earnedRunAverage, type PlayerRecord } from '../core/tournamentSim';
import type { Player, Position } from '../core/types';
import { esc, POS_JA } from './format';

/** 「.412」。まだ打数がなければ「.---」 */
export function avgText(b: Pick<BatLine, 'h' | 'ab'> | undefined): string {
  const v = b ? battingAverage(b) : null;
  return v === null ? '.---' : v.toFixed(3).replace(/^0/, '');
}

export function eraText(p: Pick<PitLine, 'er' | 'outs'> | undefined): string {
  const v = p ? earnedRunAverage(p) : null;
  return v === null ? '-.--' : v.toFixed(2);
}

/** 投げた回。「5」「6⅓」 */
export const inningsText = (outs: number): string => `${Math.floor(outs / 3)}${['', '⅓', '⅔'][outs % 3]}`;

/** 「打率.412 2本」「防御率1.80」。成績がまだなければ空 */
export function recordText(r: PlayerRecord | undefined, asPitcher: boolean): string {
  if (!r) return '';
  if (asPitcher && r.pit) return `防御率${eraText(r.pit)}`;
  return battingText(r.bat);
}

/** 大会のここまでの打撃に、今日の分（turns＝今日の打席の数）を足したもの。試合中に出す打率・本塁打は、どれもこれから作る */
export function battingWithToday(past: BatLine | undefined, today: { atBats: number; hits: number; homeRuns: number } | undefined, turns: number): Pick<BatLine, 'pa' | 'ab' | 'h' | 'hr'> {
  return {
    pa: (past?.pa ?? 0) + turns, ab: (past?.ab ?? 0) + (today?.atBats ?? 0),
    h: (past?.h ?? 0) + (today?.hits ?? 0), hr: (past?.hr ?? 0) + (today?.homeRuns ?? 0),
  };
}

/** 「打率.412 2本」。まだ打席がなければ空 */
export const battingText = (b: Pick<BatLine, 'pa' | 'ab' | 'h' | 'hr'>): string => (b.pa ? `打率${avgText(b)}${b.hr ? ` ${b.hr}本` : ''}` : '');

const who = (p: Player): string => `<b>${esc(p.name.family)} ${esc(p.name.given)}</b><small>${p.grade}年</small>`;

/** 途中からの出方。PH は代打、PR は代走 */
export type BoxPos = Position | 'PH' | 'PR';
const BOX_POS_JA: Record<BoxPos, string> = { ...POS_JA, PH: '代', PR: '走' };

/** sub は途中から出た選手。打順の番号をつけない */
export function batTable(rows: { player: Player; pos: BoxPos; line: BatLine | undefined; sub?: boolean }[], average: (id: string) => string): string {
  return `<table class="st-tbl"><thead><tr><th></th><th class="nm">打者</th><th>打</th><th>安</th><th>本</th><th>点</th><th>四</th><th>打率</th></tr></thead><tbody>${rows
    .map(({ player: p, pos, line: b, sub }, i) => `<tr><td>${sub ? '' : i + 1}${BOX_POS_JA[pos]}</td><td class="nm">${who(p)}</td>${[b?.ab, b?.h, b?.hr, b?.rbi, b?.bb].map((v) => `<td>${v ?? 0}</td>`).join('')}<td class="av">${average(p.id)}</td></tr>`).join('')}</tbody></table>`;
}

export function pitTable(rows: { player: Player; line: PitLine }[], era: (id: string) => string): string {
  if (!rows.length) return '';
  return `<table class="st-tbl"><thead><tr><th></th><th class="nm">投手</th><th class="ip">回</th><th>安</th><th>振</th><th>四</th><th>責</th><th>防御率</th></tr></thead><tbody>${rows
    .map(({ player: p, line: l }) => `<tr><td>${l.games > 1 ? '' : l.win ? '勝' : l.loss ? '負' : ''}</td><td class="nm">${who(p)}</td><td class="ip">${inningsText(l.outs)}</td><td>${l.h}</td><td>${l.k}</td><td>${l.bb}</td><td>${l.er}</td><td class="av">${era(p.id)}</td></tr>`).join('')}</tbody></table>`;
}
