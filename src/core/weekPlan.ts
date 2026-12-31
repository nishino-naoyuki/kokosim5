import type { AbilityKey, Player, TrainingMenu } from './types';
import { toUtc, addDays, isSunday, type GameDate } from './calendar';
import { autoDrill, isAuto, isDrill, type AutoId, type DrillId, type MenuId, type Practice } from './drills';
import { processTrainingDay } from './training';
import { Rng } from './rng';

/**
 * 1週間の練習メニュー。
 * かんたん＝曜日ごとに、野手の練習と投手の練習を別々に決める。細かく＝部員ごと・曜日ごとに決める。
 * どちらも、疲れた部員を自動で休ませられる。
 */
export type TeamTheme = 'BATTING' | 'BUNT' | 'DEFENSE' | 'PHYSICAL' | 'AUTO' | 'REST' | DrillId | AutoId;
export type PlanMode = 'SIMPLE' | 'DETAIL';

export interface TrainingPlan {
  mode: PlanMode;
  /** 月曜から日曜までの、野手の練習 */
  week: TeamTheme[];
  /** 月曜から日曜までの、投手の練習 */
  pitchers: MenuId[];
  /** 部員ごとの1週間（月曜から）。「細かく」で使う。無い部員は week に従う */
  each: Record<string, MenuId[]>;
  /** 疲れた部員を自動で休ませる */
  autoRest: boolean;
}

export const WEEKDAYS = ['月', '火', '水', '木', '金', '土', '日'] as const;
/** この疲労から、自動で休む */
export const AUTO_REST_AT = 60;

export const WEEK_PRESETS: readonly { id: string; label: string; week: readonly TeamTheme[] }[] = [
  { id: 'BALANCE', label: 'バランス', week: ['BATTING', 'DEFENSE', 'PHYSICAL', 'REST', 'BATTING', 'DEFENSE', 'REST'] },
  { id: 'BATTING', label: '打撃重視', week: ['BATTING', 'BATTING', 'PHYSICAL', 'REST', 'BATTING', 'DEFENSE', 'REST'] },
  { id: 'DEFENSE', label: '守り重視', week: ['DEFENSE', 'DEFENSE', 'PHYSICAL', 'REST', 'DEFENSE', 'BATTING', 'REST'] },
  { id: 'PHYSICAL', label: '体力づくり', week: ['PHYSICAL', 'REST', 'PHYSICAL', 'AUTO', 'PHYSICAL', 'REST', 'REST'] },
  { id: 'LIGHT', label: '軽め', week: ['BATTING', 'REST', 'DEFENSE', 'REST', 'AUTO', 'REST', 'REST'] },
];

/** 野手の予定に合わせた、投手の予定。前からのセーブを読むときと、全員をまとめて決めるときに使う */
export const pitcherWeekOf = (week: readonly TeamTheme[]): MenuId[] => week.map((t) => themeMenu(t, { position: 'P' }, 'PITCHING'));

export const PITCHER_PRESETS: readonly { id: string; label: string; week: readonly MenuId[] }[] = [
  { id: 'BALANCE', label: 'バランス', week: ['PITCHING', 'PITCHING', 'PHYSICAL', 'REST', 'PITCHING', 'PITCHING', 'REST'] },
  { id: 'THROW', label: '投げ込み', week: ['PITCHING', 'PITCHING', 'PITCHING', 'REST', 'PITCHING', 'PITCHING', 'REST'] },
  { id: 'STAMINA', label: '走り込み', week: ['PHYSICAL', 'REST', 'PHYSICAL', 'PITCHING', 'PHYSICAL', 'REST', 'REST'] },
  { id: 'BAT', label: '打撃も', week: ['PITCHING', 'BATTING', 'PITCHING', 'REST', 'PITCHING', 'BATTING', 'REST'] },
  { id: 'LIGHT', label: '軽め', week: ['PITCHING', 'REST', 'PITCHING', 'REST', 'PITCHING', 'REST', 'REST'] },
];

/** おまかせで1週間を決めるときの予定。木曜と日曜は休む */
export const autoWeek = (policy: AutoId): ('REST' | AutoId)[] => WEEKDAYS.map((w) => (w === '木' || w === '日' ? 'REST' : policy));

export const defaultPlan = (): TrainingPlan => ({ mode: 'SIMPLE', week: [...WEEK_PRESETS[0].week], pitchers: [...PITCHER_PRESETS[0].week], each: {}, autoRest: true });

/** 月曜を0とする曜日 */
export const weekdayOf = (d: GameDate): number => (new Date(toUtc(d)).getUTCDay() + 6) % 7;

/** チームの練習を、その部員の練習に直す。投手は打撃の日も守備の日も投球練習をする。usual は「ポジション別」の日の練習 */
export function themeMenu(theme: TeamTheme, p: Pick<Player, 'position'>, usual: TrainingMenu): MenuId {
  if (isDrill(theme) || isAuto(theme)) return theme;
  if (theme === 'REST' || theme === 'PHYSICAL' || theme === 'BUNT') return theme;
  if (theme === 'AUTO') return usual;
  if (p.position === 'P') return 'PITCHING';
  if (theme === 'BATTING') return 'BATTING';
  return ['LF', 'CF', 'RF'].includes(p.position) ? 'OUTFIELD' : 'INFIELD';
}

/** 「かんたん」で決めた、その部員の1週間 */
export const teamWeek = (plan: TrainingPlan, p: Pick<Player, 'position'>, usual: TrainingMenu): MenuId[] =>
  (p.position === 'P' ? [...plan.pitchers] : plan.week.map((t) => themeMenu(t, p, usual)));

/** 予定の1週間（自動の休みは入れない） */
export function plannedWeek(plan: TrainingPlan, p: Pick<Player, 'id' | 'position'>, usual: TrainingMenu): MenuId[] {
  return (plan.mode === 'DETAIL' && plan.each[p.id]) || teamWeek(plan, p, usual);
}

/**
 * 「かんたん」で決めた曜日の練習を、「細かく」の予定にも入れる。
 * 入れないと、「細かく」を開いたときに前の予定が出て、そのまま前の予定で練習してしまう。ほかの曜日の、部員ごとに変えた分は残す
 */
export function spreadTeamDays(plan: TrainingPlan, roster: readonly Pick<Player, 'id' | 'position'>[], usual: Record<string, TrainingMenu>, who: 'P' | 'F', days: readonly number[]): void {
  for (const p of roster) {
    const row = plan.each[p.id];
    if (!row || (p.position === 'P') !== (who === 'P')) continue;
    const team = teamWeek(plan, p, usual[p.id] ?? 'REST');
    for (const d of days) row[d] = team[d];
  }
}

/** その日に実際に行う練習。けが人と、疲れて自動で休む部員は休養になる。おまかせの日は、その部員に合う練習を選ぶ */
export function menuOn(plan: TrainingPlan, p: Player, usual: TrainingMenu, d: GameDate): Practice {
  if (p.injury || (plan.autoRest && p.fatigue >= AUTO_REST_AT)) return 'REST';
  const menu = plannedWeek(plan, p, usual)[weekdayOf(d)];
  return isAuto(menu) ? autoDrill(menu, p, Math.round(toUtc(d) / 86_400_000)) : menu;
}

export interface WeekForecast {
  /** 部員ごとの、能力の伸び */
  gains: Map<string, Partial<Record<AbilityKey, number>>>;
  /** 7日後の疲労 */
  fatigue: Map<string, number>;
  /** 疲れて自動で休む、のべ人数 */
  autoRests: number;
  /** とちゅうで疲労が80%以上になり、けがの心配がある部員 */
  risky: Set<string>;
}

/** 今日から7日間、この予定で練習したときの見こみ。本番と同じ計算を、写しの部員で行う（けがは起きないものとする） */
export function forecastWeek(roster: readonly Player[], plan: TrainingPlan, usual: Record<string, TrainingMenu>, from: GameDate, facilities: readonly string[]): WeekForecast {
  const copy = structuredClone(roster) as Player[];
  const out: WeekForecast = { gains: new Map(copy.map((p) => [p.id, {}])), fatigue: new Map(), autoRests: 0, risky: new Set() };
  const rng = new Rng('forecast');
  for (let i = 0; i < 7; i++) {
    const d = addDays(from, i);
    const menus = new Map(copy.map((p) => [p.id, menuOn(plan, p, usual[p.id] ?? 'REST', d)]));
    for (const p of copy) {
      const menu = menus.get(p.id)!;
      if (p.injury) continue;
      if (menu === 'REST' && plannedWeek(plan, p, usual[p.id] ?? 'REST')[weekdayOf(d)] !== 'REST') out.autoRests++;
      if (menu !== 'REST' && p.fatigue >= 80) out.risky.add(p.id);
    }
    const hurt = new Set(copy.filter((p) => p.injury).map((p) => p.id));
    const rep = processTrainingDay(copy, menus, { isSunday: isSunday(d), facilities, month: d.month }, rng.fork(`${i}`));
    for (const p of copy) if (p.injury && !hurt.has(p.id)) p.injury = null;
    for (const [id, g] of rep.gains) {
      const sum = out.gains.get(id)!;
      for (const [k, v] of Object.entries(g) as [AbilityKey, number][]) sum[k] = (sum[k] ?? 0) + v;
    }
  }
  for (const p of copy) out.fatigue.set(p.id, p.fatigue);
  return out;
}
