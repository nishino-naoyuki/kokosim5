import { addDays, dateKey, toUtc, type FixedEvent, type GameDate } from '../core/calendar';
import { INJURY_TABLE } from '../core/constants';
import { baseMenu, type Practice } from '../core/drills';
import { Rng } from '../core/rng';
import { ABILITY_KEYS, type AbilityKey, type Injury, type Player } from '../core/types';
import { CAMP_COURSES, CAMP_HARD, type CampCourse, type CampLoad } from './campPlans';
import { nationalBusy } from './national';
import { awaitsKoshien, currentKoshien, currentQualifier } from './qualifier';
import type { GameState } from './state';

/**
 * 夏と冬の合宿。監督が特別メニューときつさを選び、期間中はその練習だけを行う。
 * 冬は12/25〜29。夏は、自校の夏が終わってから5日たった日（早くても8/8）から5日間で、甲子園で勝ち残っている間は行わない。
 * 対外試合の禁止期間でも、自校だけの合宿は行える
 */
export type CampKind = 'SUMMER' | 'WINTER';
export { CAMP_COURSES, CAMP_HARD, type CampCourse, type CampLoad };

export interface CampState {
  /** 「2026/SUMMER」 */
  key: string;
  kind: CampKind;
  from: string;
  to: string;
  course: CampCourse;
  load: CampLoad;
  /** 始まる前の、部員ごとの能力（ABILITY_KEYS の順） */
  base: Record<string, number[]>;
}

const DAYS = 5;
const at = (year: number, month: number, day: number): GameDate => ({ year, month, day });

/** その年の合宿の日。夏は、自校の夏の大会が終わるまで決まらない。日が取れない年は null */
export function campSpan(s: GameState, kind: CampKind, year: number): { from: GameDate; to: GameDate } | null {
  if (kind === 'WINTER') return { from: at(year, 12, 25), to: at(year, 12, 29) };
  if (awaitsKoshien(s)) return null;
  const cup = currentKoshien(s) ?? currentQualifier(s);
  if (!cup || cup.year !== year || cup.next || !cup.path.length) return null;
  const last = cup.path.filter((m) => m.score).at(-1)?.date ?? cup.dates[0];
  const from = Math.max(toUtc(at(year, 8, 8)), toUtc(addDays(last, 5)));
  // 日本代表の監督をする年は、代表の選考の前に終える
  const n = s.national;
  const coach = n?.year === year && (n.status === 'ACCEPTED' || n.status === 'PICKED' || n.status === 'OFFERED');
  const limit = toUtc(at(year, 8, coach ? 21 : 30));
  const to = Math.min(limit, from + (DAYS - 1) * 86_400_000);
  if ((to - from) / 86_400_000 < 2) return null;
  const day = (ms: number): GameDate => { const d = new Date(ms); return at(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); };
  return { from: day(from), to: day(to) };
}

/** 学校行事の日程に入れる、夏の合宿の初日 */
export function summerCampEvent(s: GameState): FixedEvent[] {
  if (s.date.month < 6 || s.date.month > 8) return [];
  const span = campSpan(s, 'SUMMER', s.date.year);
  return span ? [{ month: span.from.month, day: span.from.day, kind: 'SUMMER_CAMP', label: '夏季強化合宿' }] : [];
}

export function startCamp(s: GameState, kind: CampKind, date: GameDate, course: CampCourse, load: CampLoad): boolean {
  if (nationalBusy(s)) return false;
  beginCamp(s, kind, date, campSpan(s, kind, date.year)?.to ?? addDays(date, DAYS - 1), course, load);
  return true;
}
export function beginCamp(s: GameState, kind: CampKind, from: GameDate, to: GameDate, course: CampCourse, load: CampLoad): void {
  s.camp = {
    key: `${from.year}/${kind}`, kind, from: dateKey(from), to: dateKey(to), course, load,
    base: Object.fromEntries(s.roster.map((p) => [p.id, ABILITY_KEYS.map((k) => p.abilities[k])])),
  };
}

/** その日が合宿の期間なら、合宿 */
export function campOn(s: Pick<GameState, 'camp'>, d: GameDate): CampState | null {
  const key = dateKey(d);
  return s.camp && s.camp.from <= key && key <= s.camp.to ? s.camp : null;
}
export const campDay = (c: CampState, d: GameDate): number => Math.round((toUtc(d) - Date.parse(`${c.from}T00:00:00Z`)) / 86_400_000) + 1;

/** 合宿の日の練習。疲れた部員は、きつさに合わせて休む */
export function campMenu(c: CampState, p: Player, d: GameDate): Practice {
  const { rest } = CAMP_HARD[c.load];
  if (p.injury || p.fatigue >= rest) return 'REST';
  const { menus, pitcher } = CAMP_COURSES[c.course];
  const list: readonly Practice[] = p.position === 'P' ? pitcher : menus;
  return list[(campDay(c, d) - 1) % list.length];
}

/** 合宿の疲れから来るけが。どれも軽い */
export function campInjuries(c: CampState, roster: readonly Player[], menus: ReadonlyMap<string, Practice>, rng: Rng): { playerId: string; injury: Injury }[] {
  const rate = CAMP_HARD[c.load].hurt;
  const minor = INJURY_TABLE.find((e) => e.severity === 'MINOR')!;
  return roster.flatMap((p) => {
    if (p.injury || baseMenu(menus.get(p.id) ?? 'REST') === 'REST' || !rng.fork(p.id).chance(rate)) return [];
    const days = rng.fork(`${p.id}/days`).int(minor.days[0], minor.days[1]);
    p.injury = { severity: 'MINOR', daysRemaining: days, totalDays: days };
    return [{ playerId: p.id, injury: p.injury }];
  });
}

/** 合宿の間に伸びた分。合計の大きい順 */
export function campGains(s: GameState, c: CampState): { player: Player; key: AbilityKey; gain: number; total: number }[] {
  return s.roster.flatMap((player) => {
    const base = c.base[player.id];
    if (!base) return [];
    const list = ABILITY_KEYS.map((key, i) => ({ key, gain: player.abilities[key] - (base[i] ?? player.abilities[key]) })).filter((x) => x.key !== 'accel' && (x.key !== 'lead' || player.position === 'C'));
    const top = list.reduce((a, b) => (b.gain > a.gain ? b : a));
    return [{ player, ...top, total: list.reduce((n, x) => n + Math.max(0, x.gain), 0) }];
  }).sort((a, b) => b.total - a.total);
}
