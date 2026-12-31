import { BENCH_SIZE, chooseBench, numberBench } from '../core/bench';
import { addDays, toUtc, type FixedEvent, type GameDate } from '../core/calendar';
import { buildDhLineup, overall, validStarters } from '../core/lineup';
import type { Player } from '../core/types';
import { autumnRegion } from '../data/cupFormats';
import { drawDay, type SeasonKind } from './season';
import { currentCup, drawDate, homeDays, koshienDrawDate, type Qualifier } from './qualifier';
import type { GameState } from './state';

/** 大会ごとに決める、ベンチ入りの20人 */
export interface BenchState {
  /** どの大会のものか（「2026/SUMMER」） */
  cup: string;
  ids: string[];
}

export const cupKey = (cup: Pick<Qualifier, 'kind' | 'year'>): string => `${cup.year}/${cup.kind}`;

/** 大会の抽選の日 */
const drawnOn = (s: GameState, cup: Qualifier): GameDate =>
  cup.kind === 'SUMMER' ? drawDate(cup.year, homeDays(s)) : cup.kind === 'KOSHIEN' ? koshienDrawDate(cup.year) : drawDay(cup.kind as SeasonKind, cup.year, autumnRegion(s.school.prefecture));

/** これから戦う大会（勝ち残っている間） */
const live = (s: GameState): Qualifier | null => {
  const cup = currentCup(s);
  return cup?.next ? cup : null;
};

/** いまの大会の20人。まだ決めていなければ null（練習試合は全員が出られる） */
export function benchOf(s: GameState): string[] | null {
  const cup = live(s);
  if (!cup || s.bench?.cup !== cupKey(cup)) return null;
  // 途中で部を離れた選手は数えない
  return s.bench.ids.filter((id) => s.roster.some((p) => p.id === id));
}

/** 公式戦に出られる部員。大会がないときと、まだ決めていないときは全員 */
export function squadFor(s: GameState): Player[] {
  const ids = benchOf(s);
  return ids ? s.roster.filter((p) => ids.includes(p.id)) : s.roster;
}

/** ベンチ入りを決める大会。もう決めてあれば null */
export function benchDue(s: GameState): Qualifier | null {
  const cup = live(s);
  return cup && s.bench?.cup !== cupKey(cup) ? cup : null;
}

/** 決める日。初戦の1週間前。抽選から初戦までが短い大会では、抽選の翌日 */
export function benchDay(s: GameState): GameDate | null {
  const cup = benchDue(s);
  if (!cup) return null;
  const week = addDays(cup.next!.date, -7);
  const after = addDays(drawnOn(s, cup), 1);
  const day = toUtc(week) > toUtc(after) ? week : after;
  // 一度知らせたのに決めていなければ、試合の前の日にもう一度だけ知らせる（決めないまま試合になれば、監督まかせ）
  if (s.benchAsked === cupKey(cup)) {
    const eve = addDays(cup.next!.date, -1);
    return toUtc(eve) > toUtc(s.date) ? eve : null;
  }
  // 大会の途中から続けるセーブと、ほかの行事と重なった日は、次の日に知らせる
  return toUtc(day) > toUtc(s.date) ? day : addDays(s.date, 1);
}

export function benchEvent(s: GameState): FixedEvent[] {
  const d = benchDay(s);
  return d ? [{ month: d.month, day: d.day, kind: 'BENCH_SELECTION', label: 'ベンチ入りメンバーの発表' }] : [];
}

/** 監督まかせの20人と背番号 */
export function suggestBench(s: GameState): Record<string, number> {
  const usable = validStarters(s.lineup) && s.lineup.every((l) => s.roster.some((p) => p.id === l.playerId && !p.injury));
  const starters = usable ? s.lineup! : buildDhLineup(s.roster);
  return numberBench(s.roster, starters, chooseBench(s.roster, starters));
}

/** 初戦の前と、ベンチ入りの選手がけがをしたときは、入れ替えられる */
export function canEditBench(s: GameState): boolean {
  const cup = live(s);
  if (!cup) return false;
  const fought = [...(cup.earlier ?? []), ...cup.path].some((m) => m.score);
  return !fought || !s.bench || s.bench.cup !== cupKey(cup) || squadFor(s).some((p) => p.injury);
}

/** 20人と背番号を決めて残す。ベンチの外の部員は21番から（練習用） */
export function decideBench(s: GameState, numbers: Readonly<Record<string, number>>): boolean {
  const cup = live(s);
  if (!cup) return false;
  const ids = s.roster.filter((p) => numbers[p.id]).map((p) => p.id);
  if (ids.length !== Math.min(BENCH_SIZE, s.roster.length) || new Set(ids.map((id) => numbers[id])).size !== ids.length) return false;
  const first = s.bench?.cup !== cupKey(cup);
  s.bench = { cup: cupKey(cup), ids };
  s.jersey = Object.fromEntries(ids.map((id) => [id, numbers[id]]));
  let n = BENCH_SIZE + 1;
  for (const p of s.roster.slice().sort((a, b) => b.grade - a.grade || overall(b) - overall(a))) s.jersey[p.id] ??= n++;
  // 外れた選手がスタメンに残っていれば、20人から組み直す
  if (s.lineup?.some((l) => !ids.includes(l.playerId))) delete s.lineup;
  // 夏の大会の背番号は特別。受け取った全員の調子が最高になり、度胸が上がる
  if (first && cup.kind === 'SUMMER') {
    for (const p of s.roster) {
      if (!ids.includes(p.id)) continue;
      p.condition = 5;
      p.abilities.guts = Math.min(100, p.abilities.guts + 3);
    }
  }
  return true;
}

/** 決めないまま試合の日が来たら、監督まかせで決める */
export function ensureBench(s: GameState): void {
  if (benchDue(s)) decideBench(s, suggestBench(s));
}
