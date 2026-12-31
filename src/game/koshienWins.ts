/** 甲子園（夏の選手権・春のセンバツ）の勝利数。このゲームを始めてからの大会だけを数える（始めた年の大会が第1回） */
import { schoolYearOf } from '../core/opponents';
import { toUtc } from '../core/calendar';
import type { Bracket } from '../core/tournament';
import type { KoshienCup } from './koshien';
import { koshienDates, nationalKoshien } from './qualifier';
import { finalDay, runCup } from './season';
import type { GameState } from './state';

/** 終わった1大会の、勝った学校と勝ち数 */
export interface CupWins {
  cup: KoshienCup;
  /** 開催した年 */
  year: number;
  /** [学校ID, 勝ち数] */
  wins: [string, number][];
}

/** 決勝まで終わったトーナメントの、学校ごとの勝ち数。不戦の枠は数えない。まだ終わっていなければ null */
export function winsOf(bracket: Bracket): [string, number][] | null {
  if (!bracket.matches.at(-1)?.[0]?.winner) return null;
  const n = new Map<string, number>();
  for (const m of bracket.matches.flat()) if (m.a && m.b && m.winner) n.set(m.winner.id, (n.get(m.winner.id) ?? 0) + 1);
  return [...n];
}

/** 夏の甲子園と春のセンバツが終わっていれば、勝ち数を残す */
export function keepKoshienWins(s: GameState): void {
  const year = schoolYearOf(s.date);
  const add = (cup: KoshienCup, held: number, over: boolean, find: () => Bracket | undefined) => {
    if (!over || s.koshienWins?.some((c) => c.cup === cup && c.year === held)) return;
    const b = find();
    const wins = b && winsOf(b);
    if (wins) (s.koshienWins ??= []).push({ cup, year: held, wins });
  };
  add('SUMMER', year, toUtc(s.date) > toUtc(koshienDates(year).at(-1)!), () => nationalKoshien(s)?.bracket);
  add('SPRING', year + 1, toUtc(s.date) > toUtc(finalDay('SENBATSU', year)), () => {
    const run = runCup(s, 'SENBATSU', '', year);
    return run?.done ? run.stages[0].groups[0].sim.bracket : undefined;
  });
}

export type WinKey = 'total' | 'summer' | 'spring';
export interface WinRow {
  /** 学校のIDか、都道府県の名前 */
  id: string;
  summer: number;
  spring: number;
  total: number;
  /** 同じ勝ち数なら同じ順位 */
  rank: number;
}

/** 勝ち数の多い順。groupOf で、学校のまま並べるか県にまとめるかを決める（undefined を返した学校は数えない） */
export function rankWins(cups: readonly CupWins[], key: WinKey, groupOf: (schoolId: string) => string | undefined, all: readonly string[] = []): WinRow[] {
  const rows = new Map<string, WinRow>(all.map((id) => [id, { id, summer: 0, spring: 0, total: 0, rank: 0 }]));
  for (const c of cups) for (const [school, n] of c.wins) {
    const id = groupOf(school);
    if (id === undefined) continue;
    let r = rows.get(id);
    if (!r) rows.set(id, (r = { id, summer: 0, spring: 0, total: 0, rank: 0 }));
    r[c.cup === 'SUMMER' ? 'summer' : 'spring'] += n;
    r.total += n;
  }
  const list = [...rows.values()].sort((a, b) => b[key] - a[key] || b.total - a.total || b.summer - a.summer);
  list.forEach((r, i) => { r.rank = i && list[i - 1][key] === r[key] ? list[i - 1].rank : i + 1; });
  return list;
}
