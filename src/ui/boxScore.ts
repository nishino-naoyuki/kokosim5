import type { BatLine, PitLine } from '../core/matchSim';
import type { Player } from '../core/types';
import type { SavedBat, SavedBox, SavedPit } from '../game/history';
import { esc, POS_JA } from './format';
import { eraText, inningsText } from './statTable';

/** 公式の成績表（打撃は回ごとの結果つき）の1行 */
export interface BoxBatter {
  player: Pick<Player, 'name'>;
  /** 「(遊)」「打二」など、就いた守備位置 */
  pos: string;
  /** 途中から出た選手 */
  sub: boolean;
  /** この試合を含めた、大会の成績（練習試合はこの試合だけ） */
  total: Pick<BatLine, 'h' | 'ab'>;
  line: Pick<BatLine, 'ab' | 'h' | 'rbi' | 'k' | 'bb' | 'hr'>;
  runs: number;
  hbp: number;
  sac: number;
  steals: number;
  errors: number;
  turns: { inning: number; label: string; rbi: number; hit: boolean }[];
}

export interface BoxPitcher {
  player: Pick<Player, 'name'>;
  line: Omit<PitLine, 'games'>;
  total: Pick<PitLine, 'er' | 'outs'>;
  faced: number;
  hbp: number;
}

/** 戦績に残す形にする */
export const packBox = (bat: readonly BoxBatter[], pit: readonly BoxPitcher[]): SavedBox => ({
  bat: bat.map((r): SavedBat => [r.player.name.family, r.player.name.given, r.pos, r.sub ? 1 : 0, r.total.h, r.total.ab, r.line.ab, r.runs, r.line.h, r.line.rbi, r.line.k, r.line.bb, r.hbp, r.sac, r.steals, r.errors, r.line.hr,
    r.turns.map((t) => `${t.inning}:${t.label}:${(t.hit ? 1 : 0) + (t.rbi ? 2 : 0)}`).join(';')]),
  pit: pit.map(({ player: { name: n }, line: l, total, faced, hbp }): SavedPit => [n.family, n.given, l.outs, l.pitches, faced, l.h, l.hr, l.k, l.bb, hbp, l.r, l.er, total.er, total.outs, l.win, l.loss]),
});
const savedName = (family: string, given: string): Pick<Player, 'name'> => ({ name: { family, given } as Player['name'] });
export const unpackBat = (rows: readonly SavedBat[]): BoxBatter[] =>
  rows.map(([family, given, pos, sub, th, tab, ab, runs, h, rbi, k, bb, hbp, sac, steals, errors, hr, turns]) => ({
    player: savedName(family, given), pos, sub: sub === 1, total: { h: th, ab: tab }, line: { ab, h, rbi, k, bb, hr }, runs, hbp, sac, steals, errors,
    turns: turns ? turns.split(';').map((t) => { const [inning, label, mark] = t.split(':'); return { inning: Number(inning), label, hit: (Number(mark) & 1) > 0, rbi: Number(mark) >> 1 }; }) : [],
  }));
export const unpackPit = (rows: readonly SavedPit[]): BoxPitcher[] =>
  rows.map(([family, given, outs, pitches, faced, h, hr, k, bb, hbp, r, er, ter, touts, win, loss]) => ({
    player: savedName(family, given), faced, hbp, total: { er: ter, outs: touts }, line: { outs, pitches, h, hr, k, bb, r, er, win, loss },
  }));

const name = (p: Pick<Player, 'name'>): string => `<b>${esc(p.name.family)} ${esc(p.name.given.slice(0, 1))}</b>`;
const num = (n: number): string => `<td class="${n ? '' : 'zero'}">${n}</td>`;
/** 小さい画面でも打席の結果が読めるように、合計は3つだけにする */
const BAT_HEAD = ['打数', '安打', '得点'];

/** 出た守備位置。先発は括弧に入れ、代打・代走は「打」「走」、そのあと就いた位置を続ける */
export function boxPos(entered: string, now: string | undefined, sub: boolean): string {
  const ja = (p: string) => (p === 'PH' ? '打' : p === 'PR' ? '走' : POS_JA[p as Player['position']] ?? '');
  const moved = now && now !== entered ? ja(now) : '';
  return sub ? ja(entered) + moved : `(${ja(entered)})${moved}`;
}

export function boxBatting(rows: readonly BoxBatter[], innings: number): string {
  const cell = (r: BoxBatter, inning: number) => {
    const at = r.turns.filter((t) => t.inning === inning);
    return `<td class="pa">${at.map((t) => `<span class="${t.hit ? 'hit' : ''} ${t.rbi ? 'rbi' : ''}">${t.label}</span>`).join('')}</td>`;
  };
  const values = (r: BoxBatter) => [r.line.ab, r.line.h, r.runs];
  const sum = rows.reduce((n, r) => values(r).map((v, i) => v + n[i]), BAT_HEAD.map(() => 0));
  return `<table class="bx bx-bat"${innings > 9 ? ` style="min-width:${240 + innings * 38}px"` : ""}><thead><tr><th class="ps">位置</th><th class="nm">選手名</th>${BAT_HEAD.map((h) => `<th class="st">${h}</th>`).join('')}${Array.from({ length: innings }, (_, i) => `<th class="in">${i + 1}回</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr class="${r.sub ? 'sub' : ''}"><td class="ps">${r.pos}</td><td class="nm">${name(r.player)}</td>${values(r).map(num).join('')}${Array.from({ length: innings }, (_, i) => cell(r, i + 1)).join('')}</tr>`).join('')}</tbody>
    <tfoot><tr><th></th><th class="nm">合計</th>${sum.map((v) => `<th>${v}</th>`).join('')}<th colspan="${innings}"></th></tr></tfoot></table>`;
}

const PIT_HEAD = ['防御率', '投球回', '投球数', '打者', '被安打', '被本塁打', '奪三振', '与四球', '与死球', 'ボーク', '失点', '自責点'];
export function boxPitching(rows: readonly BoxPitcher[]): string {
  return `<table class="bx bx-pit"><thead><tr><th class="ps"></th><th class="nm">選手名</th>${PIT_HEAD.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows
    .map(({ player: p, line: l, total, faced, hbp }) => `<tr><td class="ps">${l.win ? '<i class="w">勝</i>' : l.loss ? '<i class="l">敗</i>' : ''}</td><td class="nm">${name(p)}</td><td class="av">${eraText(total)}</td><td>${inningsText(l.outs)}</td>${[l.pitches, faced, l.h, l.hr, l.k, l.bb, hbp, 0, l.r, l.er].map(num).join('')}</tr>`).join('')}</tbody></table>`;
}

/** 回ごとの得点。得点の入った回に色をつける */
export function boxLine(teams: readonly { name: string; cap: string; line: readonly number[]; r: number; h: number; e: number; won: boolean }[], innings: number): string {
  return `<table class="bx bx-line"><thead><tr><th class="tm"></th>${Array.from({ length: innings }, (_, i) => `<th>${i + 1}</th>`).join('')}<th class="tot">計</th><th>安</th><th>失</th></tr></thead><tbody>${teams
    .map((t) => `<tr class="${t.won ? 'won' : ''}"><th class="tm" style="--cap:${t.cap}">${esc(t.name)}</th>${Array.from({ length: innings }, (_, i) => {
      const v = t.line[i];
      return `<td class="${v > 0 ? 'got' : ''}">${v === undefined ? '' : v === -1 ? 'X' : v}</td>`;
    }).join('')}<td class="tot">${t.r}</td><td>${t.h}</td><td>${t.e}</td></tr>`).join('')}</tbody></table>`;
}

export const BOX_LEGEND = '<p class="bx-note"><b class="hit">赤字</b>は安打、<b class="rbi">黄色の印</b>は打点のついた打席です。位置の（　）は先発、「打」は代打、「走」は代走です。防御率は、大会の通算です（練習試合は、この試合だけ）。</p>';
