import type { GameState } from './state';
import type { MatchLevel } from './history';

/** 優勝したときの「初優勝」「3年ぶり2回目」。数えるのは、ゲームの中で行った大会だけ */

/** 出す大会：夏の地方大会・夏の甲子園・春の選抜 */
const SHOWN: readonly MatchLevel[] = ['SUMMER', 'KOSHIEN', 'SENBATSU'];

/** これまでに優勝した年（何度も数えない）と、今年 */
export function titleText(before: readonly number[], year: number): string {
  const years = [...new Set([...before.filter((y) => y < year), year])].sort((a, b) => a - b);
  const n = years.length;
  if (n === 1) return '初優勝';
  const gap = year - years[n - 2];
  if (gap > 1) return `${gap}年ぶり${n}回目`;
  let run = 1;
  while (run < n && years[n - 1 - run] === year - run) run++;
  return `${run}年連続${n}回目`;
}

/** 自校がその大会で優勝した年。試合の記録と、全国大会の優勝校の控えから集める */
export function titleYears(s: Pick<GameState, 'history' | 'champions'>, level: MatchLevel): number[] {
  const played = (s.history ?? []).filter((m) => m.level === level && m.title.endsWith(' 決勝') && m.me.runs > m.foe.runs).map((m) => Number(m.date.slice(0, 4)));
  const kept = level === 'SUMMER' ? [] : (s.champions ?? []).filter((c) => c.mine && c.cup === (level === 'SENBATSU' ? 'SENBATSU' : undefined)).map((c) => c.year);
  return [...new Set([...played, ...kept])].sort((a, b) => a - b);
}

/** 続けて優勝したときの言葉。甲子園は、春と夏をまたいで続いた数を先に見る。続いていなければ空 */
export function featText(level: MatchLevel, year: number, won: { own: readonly number[]; spring: readonly number[]; summer: readonly number[] }): string {
  if (level === 'KOSHIEN' || level === 'SENBATSU') {
    let [n, y, spring] = [1, year, level === 'SENBATSU'];
    // 夏の前は同じ年の春、春の前は前の年の夏
    for (;;) {
      if (spring) y--;
      spring = !spring;
      if (!(spring ? won.spring : won.summer).includes(y)) break;
      n++;
    }
    if (n > 2) return `${n}大会連続優勝`;
    if (n === 2) return level === 'KOSHIEN' ? '春夏連覇' : '夏春連覇';
  }
  let run = 1;
  while (won.own.includes(year - run)) run++;
  return run > 1 ? `${run}連覇` : '';
}

/** 春と夏をまたぐ連覇に添えるときは、どちらの回数かが分かるようにする（「夏 初優勝」） */
export const withSeason = (title: string, feat: string, level: MatchLevel): string =>
  (/夏|大会/.test(feat) ? `${level === 'SENBATSU' ? '春' : '夏'} ${title}` : title);

/** 決勝に勝った今、たたえる連覇。大会の試合でなければ空 */
export const featOf = (s: Pick<GameState, 'history' | 'champions' | 'date'>, level: MatchLevel): string =>
  (SHOWN.includes(level) ? featText(level, s.date.year, { own: titleYears(s, level), spring: titleYears(s, 'SENBATSU'), summer: titleYears(s, 'KOSHIEN') }) : '');

/** 決勝に勝った今、画面に出す言葉。出さない大会では空 */
export const titleOf = (s: Pick<GameState, 'history' | 'champions' | 'date'>, level: MatchLevel): string =>
  (SHOWN.includes(level) ? withSeason(titleText(titleYears(s, level), s.date.year), featOf(s, level), level) : '');
