/** 甲子園（夏の選手権・春のセンバツ）の出場校の記録。回数は、このゲームを始めてからの分だけを数える */
import { addDays, toUtc } from '../core/calendar';
import { schoolYearOf } from '../core/opponents';
import type { SchoolEntry } from '../core/schools';
import { champion, type Bracket } from '../core/tournament';
import { drawWaits, koshienDrawDate, nationalKoshien } from './qualifier';
import type { GameState } from './state';

export type KoshienCup = 'SUMMER' | 'SPRING';
export interface KoshienField {
  cup: KoshienCup;
  /** 開催した年 */
  year: number;
  ids: string[];
}

const kept = (s: Pick<GameState, 'koshienFields'>, cup: KoshienCup, year: number): boolean => !!s.koshienFields?.some((f) => f.cup === cup && f.year === year);

/** 進めた先の日付で、夏の甲子園の出場校をまだ残していないか（残すときに、全国の地方大会を計算する）。自校が抽選会に参加する前は、まだ残せない */
export const awaitsField = (s: GameState, days = 0): boolean => {
  const date = addDays(s.date, days);
  const year = schoolYearOf(date);
  return toUtc(date) >= toUtc(koshienDrawDate(year)) && !kept(s, 'SUMMER', year) && !drawWaits({ ...s, date });
};

const teamsOf = (b: Bracket): string[] => b.slots.flatMap((t) => (t ? [t.id] : []));

/**
 * 計算し直した地方大会の優勝校が、その年の夏の甲子園に出た学校と違うとき、本当の優勝校のIDを返す。合っていれば null。
 * 試合の計算のしかたを変える前の版で行った大会は、作り直しても元の結果にならない。食い違った表や成績を見せないために、見せる前に確かめる
 */
export function lostSummer(s: Pick<GameState, 'koshienFields'>, schools: readonly Pick<SchoolEntry, 'id'>[], year: number, bracket: Bracket): string | null {
  const ids = s.koshienFields?.find((f) => f.cup === 'SUMMER' && f.year === year)?.ids;
  const top = champion(bracket);
  if (!ids || !top || ids.includes(top.id)) return null;
  return schools.find((x) => ids.includes(x.id))?.id ?? null;
}

/** 出場校が決まっていれば残す */
export function keepKoshienFields(s: GameState): void {
  const add = (cup: KoshienCup, year: number, ids: string[]) => (s.koshienFields ??= []).push({ cup, year, ids });
  if (awaitsField(s)) {
    const sim = nationalKoshien(s);
    if (sim) add('SUMMER', schoolYearOf(s.date), teamsOf(sim.bracket));
  }
  // 選考は1月で、年度の数字は前の年になる
  const spring = s.season?.senbatsu;
  if (spring && !kept(s, 'SPRING', spring.year + 1)) add('SPRING', spring.year + 1, [...spring.ids]);
}

/** その学校が出た年（古い順） */
export const yearsOf = (fields: readonly KoshienField[], cup: KoshienCup, id: string): number[] =>
  fields.filter((f) => f.cup === cup && f.ids.includes(id)).map((f) => f.year).sort((a, b) => a - b);

/** その年の出場の言い方。「初出場」「2年連続3回目」「3年ぶり2回目」 */
export function entryText(fields: readonly KoshienField[], cup: KoshienCup, year: number, id: string): string {
  const years = yearsOf(fields, cup, id).filter((y) => y <= year);
  const n = years.length;
  if (n <= 1) return '初出場';
  const gap = year - years[n - 2];
  if (gap > 1) return `${gap}年ぶり${n}回目`;
  let run = 1;
  while (run < n && years[n - 1 - run] === year - run) run++;
  return `${run}年連続${n}回目`;
}
