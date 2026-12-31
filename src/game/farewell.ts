import { addDays, dateKey, toUtc, type FixedEvent } from '../core/calendar';
import { managerLastDay, managerOf } from '../core/manager';
import { filmSeen, retireKey } from './films';
import { awaitsKoshien, currentKoshien, currentQualifier, schoolEvents } from './qualifier';
import type { GameState } from './state';

/** 最後の試合から、引退式までの日数 */
const AFTER_DAYS = 3;

/**
 * 3年生の引退式。最後の夏（県大会で敗れたか、甲子園を終えた）の3日後の、ほかの行事と重ならない日に1回だけ行う。
 * 名簿から外れるのは、これまでどおり9月1日。8月に空いた日がなければ、9月1日に行う
 */
export function farewellEvent(s: GameState): FixedEvent[] {
  const { year, month } = s.date;
  if (month < 6 || month > 8 || awaitsKoshien(s) || !s.roster.some((p) => p.grade === 3)) return [];
  const key = retireKey(year);
  if (filmSeen(s, key) || s.films?.waiting.some((f) => f.key === key)) return [];
  const cup = currentKoshien(s) ?? currentQualifier(s);
  const last = cup?.path.filter((m) => m.score).at(-1);
  if (!cup || cup.year !== year || cup.next || !last) return [];
  let d = addDays(last.date, AFTER_DAYS);
  // 引退式のない版で8月まで進めたセーブでは、次の日に行う
  if (toUtc(d) <= toUtc(s.date)) d = addDays(s.date, 1);
  const busy = schoolEvents(s);
  while (busy.some((e) => e.month === d.month && e.day === d.day)) d = addDays(d, 1);
  return d.month > 8 ? [] : [{ month: d.month, day: d.day, kind: 'FAREWELL', label: '3年生の引退式' }];
}

/** 3年生のマネージャーが引退した次の日に、新しいマネージャーがあいさつに来る。引退する日が決まるまでは空 */
export function newManagerEvent(s: GameState): FixedEvent[] {
  const last = managerLastDay(s);
  if (!last || dateKey(s.date) !== last || managerOf(s).generation !== s.managerMet) return [];
  const { month, day } = addDays(s.date, 1);
  return [{ month, day, kind: 'NEW_MANAGER', label: '新しいマネージャーのあいさつ' }];
}
