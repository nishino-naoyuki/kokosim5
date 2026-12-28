import { dateKey, toUtc, type GameDate } from '../core/calendar';
import { facilityCare } from '../core/facilities';
import { DAY_MS, tiredOf, type Outing, type TiredMap } from '../core/pitcherRest';
import type { Player } from '../core/types';
import type { PlayedMatch } from './history';
import type { GameState } from './state';

/** 1970年からの日数。日付どうしの間隔を数えるのに使う */
export const dayNumber = (d: GameDate): number => Math.round(toUtc(d) / DAY_MS);

/** 大会の各回の日。疲れを数える前に始まった大会（前の版のセーブ）は、結果が変わらないように undefined */
export const moundDays = (w: Pick<GameState, 'moundSince'>, dates: readonly GameDate[]): number[] | undefined =>
  dates.length && w.moundSince && dateKey(dates[0]) < w.moundSince ? undefined : dates.map(dayNumber);

/** 球数を残していなかったころの試合は、取ったアウトの数から見積もる */
const PITCHES_PER_OUT = 5.3;

/** これより前の登板は、もう疲れに関係しない */
const RECENT_DAYS = 14;

/** 自校の投手の、最近の登板（練習試合も数える） */
export function ownOutings(history: readonly PlayedMatch[] | undefined, today: number): Map<string, Outing[]> {
  const out = new Map<string, Outing[]>();
  for (let i = (history?.length ?? 0) - 1; i >= 0; i--) {
    const m = history![i];
    const day = Math.round(Date.parse(`${m.date}T00:00:00Z`) / DAY_MS);
    if (day < today - RECENT_DAYS) break;
    for (const r of m.pit) {
      const o = { day, pitches: r[11] ?? r[2] * PITCHES_PER_OUT };
      const list = out.get(r[0]);
      if (list) list.push(o);
      else out.set(r[0], [o]);
    }
  }
  return out;
}

/** 自校の投手に残っている、今日の疲れ */
export function ownTired(s: Pick<GameState, 'history' | 'date' | 'facilities' | 'roster'>): TiredMap {
  const today = dayNumber(s.date);
  const outings = ownOutings(s.history, today);
  return outings.size ? tiredOf(s.roster, (id) => outings.get(id), today, facilityCare(s.facilities).pitcherRecovery) : {};
}

/** 画面に出す、残りの体力（%） */
export const staminaLeft = (tired: TiredMap, p: Pick<Player, 'id'>): number => Math.round((1 - (tired[p.id] ?? 0)) * 100);
