/**
 * 年間365日カレンダーと日程進行（3ボタン進行 ＆ Safety Stop）。
 * calendar_and_progression_specification.md 4〜5章 / 設計書 2.4。
 */
import { autumnDates, autumnRegion, jinguDates } from '../data/cupFormats';

export interface GameDate {
  year: number;
  month: number; // 1〜12
  day: number; // 1〜31
}

export function toUtc(d: GameDate): number {
  return Date.UTC(d.year, d.month - 1, d.day);
}

export function fromUtc(ms: number): GameDate {
  const dt = new Date(ms);
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

export function addDays(d: GameDate, days: number): GameDate {
  return fromUtc(toUtc(d) + days * 86_400_000);
}

export function dateKey(d: GameDate): string {
  return `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
}

export function isSunday(d: GameDate): boolean {
  return new Date(toUtc(d)).getUTCDay() === 0;
}

export function sameDate(a: GameDate, b: GameDate): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

/** 日程進行の3大アクション */
export type AdvanceUnit = 'DAY' | 'WEEK' | 'MONTH';
export const ADVANCE_DAYS: Record<AdvanceUnit, number> = { DAY: 1, WEEK: 7, MONTH: 30 };

export type SchoolEventKind =
  | 'ENTRANCE' // 入学式・新入部員入部
  | 'SPRING_TOURNAMENT_START'
  | 'MIDTERM_TEST'
  | 'DRAW_CEREMONY' // 抽選会
  | 'KOSHIEN_DRAW' // 夏の甲子園の抽選会（出場する年だけ）
  | 'KOSHIEN_OPENING' // 夏の甲子園・春の選抜の開会式（出場する年だけ）
  | 'BENCH_SELECTION' // ベンチ入り20人と背番号の決定（出場する大会の初戦の1週間前）
  | 'CUP_DRAW' // 春季・秋季・神宮・選抜の抽選会（出場する大会だけ）
  | 'FINAL_TEST'
  | 'FAREWELL' // 3年生の引退式（最後の夏の3日後。game/farewell.ts）
  | 'NEW_MANAGER' // 新しいマネージャーのあいさつ（3年生のマネージャーが引退した次の日。game/farewell.ts）
  | 'COACH_CHANGE' // 相手校の監督の交代（4月1日。名声度TOP100の監督が替わった年だけ。game/fame.ts）
  | 'RETIREMENT' // 3年生引退・新チーム始動
  | 'SUMMER_CAMP' // 夏の合宿。自校の夏の大会が終わってから日が決まる（game/camp.ts）
  | 'SPORTS_FESTIVAL'
  | 'DRAFT' // ドラフト会議
  | 'WINTER_BAN_START' // 対外試合禁止期間
  | 'WINTER_CAMP'
  | 'SENBATSU_SELECTION' // センバツ選考委員会
  | 'NATIONAL_OFFER' // 日本代表監督の依頼（甲子園で優勝した翌日。game/national.ts）
  | 'NATIONAL_PICK' // 日本代表の選考（春に引き受けた年の8月23日）
  | 'GRADUATION';

export interface FixedEvent {
  month: number;
  day: number;
  kind: SchoolEventKind;
  label: string;
}

/** 固定スケジュール（Safety Stop対象の学校行事）。日付は設計書 2.4.2 の目安日。 */
export const FIXED_EVENTS: readonly FixedEvent[] = [
  { month: 4, day: 8, kind: 'ENTRANCE', label: '入学式・新入部員入部' },
  { month: 5, day: 15, kind: 'MIDTERM_TEST', label: '1学期 中間テスト' },
  { month: 6, day: 25, kind: 'DRAW_CEREMONY', label: '地方大会 組み合わせ抽選会' },
  { month: 6, day: 28, kind: 'FINAL_TEST', label: '1学期 期末テスト' },
  { month: 9, day: 1, kind: 'RETIREMENT', label: '3年生引退・新チーム始動' },
  { month: 10, day: 5, kind: 'SPORTS_FESTIVAL', label: '体育祭' },
  { month: 10, day: 15, kind: 'MIDTERM_TEST', label: '2学期 中間テスト' },
  { month: 10, day: 24, kind: 'DRAFT', label: 'プロ野球ドラフト会議' },
  { month: 12, day: 5, kind: 'FINAL_TEST', label: '2学期 期末テスト' },
  { month: 12, day: 1, kind: 'WINTER_BAN_START', label: '対外試合禁止期間 開始' },
  { month: 12, day: 25, kind: 'WINTER_CAMP', label: '冬季強化合宿' },
  { month: 1, day: 25, kind: 'SENBATSU_SELECTION', label: 'センバツ選考委員会' },
  { month: 2, day: 15, kind: 'FINAL_TEST', label: '学年末テスト' },
  { month: 3, day: 1, kind: 'GRADUATION', label: '卒業式・OB進路発表' },
];

export function fixedEventOn(d: GameDate, events: readonly FixedEvent[] = FIXED_EVENTS): FixedEvent | undefined {
  return events.find((e) => e.month === d.month && e.day === d.day);
}

type MonthDay = readonly [month: number, day: number];
/**
 * 夏の開幕が早い地方大会の、抽選と開幕の日。書いていない大会は、FIXED_EVENTS と MILESTONES の日。
 * days … 1回戦から決勝までの日。北海道は2回戦と3回戦の間が10日ほどあくので、1回ずつ決めておく（2026年の実際の日程から、各回の試合があった日を1日ずつ選んだ）
 */
const EARLY_SUMMER: Readonly<Record<string, { draw: MonthDay; open: MonthDay; days?: readonly MonthDay[] }>> = {
  沖縄県: { draw: [6, 5], open: [6, 14] },
  '北海道/南北海道': { draw: [6, 10], open: [6, 20], days: [[6, 20], [6, 27], [7, 8], [7, 11], [7, 14], [7, 19], [7, 21]] },
  '北海道/北北海道': { draw: [6, 11], open: [6, 25], days: [[6, 25], [6, 27], [7, 7], [7, 10], [7, 13], [7, 18], [7, 20]] },
};
/** 夏の各回の日が決まっている大会なら、その日。決まっていなければ null */
export const summerDaysOf = (area: string, year: number): GameDate[] | null => EARLY_SUMMER[area]?.days?.map(([month, day]) => ({ year, month, day })) ?? null;

/** 行事の日程。area は、夏の地方大会の単位（「福岡県」「北海道/南北海道」）。沖縄と北海道は夏の大会が6月に始まるので、抽選会も早い */
export function fixedEventsFor(area: string): readonly FixedEvent[] {
  const early = EARLY_SUMMER[area];
  return early ? FIXED_EVENTS.map((e) => (e.kind === 'DRAW_CEREMONY' ? { ...e, month: early.draw[0], day: early.draw[1] } : e)) : FIXED_EVENTS;
}

/** 公式大会の開幕日。自校の試合日は、大会ごとの日程（game/qualifier.ts・game/season.ts）で決まる */
export interface Milestone {
  month: number;
  day: number;
  label: string;
}

export const MILESTONES: readonly Milestone[] = [
  { month: 5, day: 3, label: '春季県大会' },
  { month: 5, day: 23, label: '春季地区大会' },
  { month: 7, day: 13, label: '夏の地方予選' },
  { month: 8, day: 5, label: '夏の甲陽園' },
  { month: 9, day: 5, label: '秋季県大会' },
  { month: 10, day: 17, label: '秋季地区大会' },
  { month: 11, day: 15, label: '明治神宮大会' },
  { month: 3, day: 19, label: '春のセンバツ' },
];

/** 大会の開幕日。area は、夏の地方大会の単位（fixedEventsFor と同じ）。秋の地区大会と神宮大会は、地区と年で変わる */
export function milestonesFor(area: string, year?: number): Milestone[] {
  const prefecture = area.split('/')[0];
  const early = EARLY_SUMMER[area];
  // 東京都は「都大会」、京都府と大阪府は「府大会」、北海道は「北海道大会」と呼ぶ
  const own = prefecture === '北海道' ? '北海道大会' : `${prefecture.slice(-1)}大会`;
  const moved = (m: Milestone): Milestone => {
    if (year === undefined) return m;
    const open = m.label === '秋季地区大会' ? autumnDates(autumnRegion(prefecture), year).days[0] : m.label === '明治神宮大会' ? jinguDates(year).days[0] : null;
    return open ? { ...m, month: open.month, day: open.day } : m;
  };
  return MILESTONES.map(moved).map((m) => (early && m.label === '夏の地方予選' ? { ...m, month: early.open[0], day: early.open[1] } : m.label.endsWith('県大会') ? { ...m, label: m.label.replace('県大会', own) } : m));
}

/** 指定日以降で最も近いマイルストーン（当日含む）と残り日数 */
export function nextMilestone(d: GameDate, area: string): { milestone: Milestone; daysLeft: number; date: GameDate } {
  let best: { milestone: Milestone; daysLeft: number; date: GameDate } | null = null;
  for (const yearOffset of [0, 1]) {
    for (const m of milestonesFor(area, d.year + yearOffset)) {
      const date = { year: d.year + yearOffset, month: m.month, day: m.day };
      const daysLeft = Math.round((toUtc(date) - toUtc(d)) / 86_400_000);
      if (daysLeft >= 0 && (!best || daysLeft < best.daysLeft)) best = { milestone: m, daysLeft, date };
    }
  }
  return best!;
}

export type StopReason =
  | 'OFFICIAL_MATCH' // 公式戦（前日・当日）
  | 'PRACTICE_MATCH' // 練習試合当日
  | 'SCHOOL_EVENT' // 重要学校行事
  | 'QUOTA_EMPTY' // クォータ枯渇
  | 'MAJOR_INJURY' // 主力の重大アクシデント
  | 'HAPPENING'; // 監督の返事がいるできごと（game/happenings/）

export interface ProgressHooks {
  /** 公式戦の日付（YYYY-MM-DD）一覧 */
  officialMatchDates: ReadonlySet<string>;
  /** 練習試合の日付一覧 */
  practiceMatchDates: ReadonlySet<string>;
  /** 学校行事。省くと全国共通の日程 */
  events?: readonly FixedEvent[];
  /**
   * 1日分の処理（練習成長・疲労・ケガ・イベント）を実行する。
   * 中等度以上のケガが発生した場合は majorInjury を、次の日にできごとが起きた場合は pause を true にすると進行を停止する。
   */
  onDay: (date: GameDate) => { majorInjury: boolean; pause?: boolean } | void;
}

export interface QuotaState {
  /** 現在の進行可能日数（0〜90、チケットで超過可） */
  days: number;
  /** 前回の回復計算時刻（ms） */
  lastRechargeMs: number;
  /** 永久フリーパス */
  unlimited: boolean;
}

export interface AdvanceResult {
  date: GameDate;
  daysAdvanced: number;
  stopReason: StopReason | null;
  /** 止まった日の学校行事。ほかの理由で止まった日と重なったときも入る */
  stopEvent?: FixedEvent;
}

/**
 * 日程を最大 `days` 日進める。以下のSafety Stopで即座に中断する。
 *  1.公式戦の前日・当日 2.練習試合当日 3.重要学校行事 4.クォータ枯渇 5.主力の重大ケガ 6.監督の返事がいるできごと
 * 少なくとも1日分の消費可能クォータがなければ進めずに QUOTA_EMPTY を返す。
 */
export function advanceCalendar(
  start: GameDate,
  days: number,
  quota: QuotaState,
  hooks: ProgressHooks,
): AdvanceResult {
  let date = start;
  let advanced = 0;
  for (let i = 0; i < days; i++) {
    if (!quota.unlimited && quota.days <= 0) {
      return { date, daysAdvanced: advanced, stopReason: 'QUOTA_EMPTY' };
    }
    const outcome = hooks.onDay(date);
    if (!quota.unlimited) quota.days -= 1;
    date = addDays(date, 1);
    advanced++;
    // ケガや試合で止まる日が行事と重なっても、行事は必ず行う
    const ev = fixedEventOn(date, hooks.events);

    if (outcome && outcome.majorInjury) {
      return { date, daysAdvanced: advanced, stopReason: 'MAJOR_INJURY', stopEvent: ev };
    }
    const key = dateKey(date);
    const tomorrowKey = dateKey(addDays(date, 1));
    if (hooks.officialMatchDates.has(key) || hooks.officialMatchDates.has(tomorrowKey)) {
      return { date, daysAdvanced: advanced, stopReason: 'OFFICIAL_MATCH', stopEvent: ev };
    }
    if (hooks.practiceMatchDates.has(key)) {
      return { date, daysAdvanced: advanced, stopReason: 'PRACTICE_MATCH', stopEvent: ev };
    }
    if (ev) return { date, daysAdvanced: advanced, stopReason: 'SCHOOL_EVENT', stopEvent: ev };
    if (outcome?.pause) return { date, daysAdvanced: advanced, stopReason: 'HAPPENING' };
    if (!quota.unlimited && quota.days <= 0 && i < days - 1) {
      return { date, daysAdvanced: advanced, stopReason: 'QUOTA_EMPTY' };
    }
  }
  return { date, daysAdvanced: advanced, stopReason: null };
}

/** ゲームを始める年。大会の回数は、この年度の大会を第1回として数える */
export const START_YEAR = 2026;
