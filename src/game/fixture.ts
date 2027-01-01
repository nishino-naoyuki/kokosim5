import { toUtc } from '../core/calendar';
import { conditionOn } from '../core/condition';
import { gameName, realName } from '../core/schoolNames';
import { createOpponentRoster, seasonOf } from '../core/opponents';
import { rankAtLeast } from '../core/schoolPower';
import type { MatchRules } from '../core/matchRules';
import { powerRank, schoolsOf, type SchoolEntry } from '../core/schools';
import type { PlayerRecord } from '../core/tournamentSim';
import type { Player } from '../core/types';
import type { StadiumSpec } from '../render/stadium';
import { DAY_MS, type TiredMap } from '../core/pitcherRest';
import { PRACTICE_FILL } from './attendance';
import { buildDhLineup } from '../core/lineup';
import { assignJerseys, type GameState, type LineupSlot } from './state';

/** 試合の種類。スプラッシュ・結果などの表示は、すべてここから作る */
export type MatchBilling =
  | { kind: 'PRACTICE' }
  | { kind: 'TOURNAMENT'; tournament: string; round: string };

export const billingLabel = (b: MatchBilling): string => (b.kind === 'PRACTICE' ? '練習試合' : `${b.tournament} ${b.round}`);

/** 試合エンジンに渡す大会名と回戦 */
export const billingTitles = (b: MatchBilling): { tournamentTitle: string; roundName: string } =>
  b.kind === 'PRACTICE'
    ? { tournamentTitle: '練習試合', roundName: '練習試合' }
    : { tournamentTitle: billingLabel(b), roundName: b.round };

/** これから行う1試合。相手を決めたときに1度だけ作り、確認画面から試合まで同じものを使う */
export interface Fixture {
  /** どのゲームの、何月何日の、どの相手か。違っていたら作り直す */
  key: string;
  billing: MatchBilling;
  opponent: SchoolEntry;
  roster: Player[];
  starters: LineupSlot[];
  /** 相手校の背番号 */
  jersey: Record<string, number>;
  stadium: StadiumSpec;
  /** 両校の選手の、この試合の前までの大会成績。練習試合にはない */
  records?: ReadonlyMap<string, PlayerRecord>;
  /** 点差がつくとコールドゲームになる試合（地方大会の準決勝までと、練習試合） */
  mercyRule?: boolean;
  /** 7回制などの規則。省くと、高校野球の規則 */
  rules?: MatchRules;
  /** 球数制限のある大会で、今日投げられる球数（選手ID → 球数）。両チームの投手が入る */
  allowed?: Readonly<Record<string, number>>;
  /** 客の入り（全席のうち埋まる割合）。省くと、その球場のふだんの入り */
  crowd?: number;
  /** 全国大会（夏の甲子園・センバツ・明治神宮）の試合 */
  national?: boolean;
  /** 甲子園大会（夏の選手権・春のセンバツ）か。試合開始のサイレンは、この試合だけで鳴らす */
  koshien?: boolean;
  /** 相手の投手に残っている疲れ */
  tired?: TiredMap;
  /** このあとも大会の試合が続く（相手校の監督が、大差のときに先発を休ませる） */
  restAhead?: boolean;
}

type World = Pick<GameState, 'worldSeed' | 'date' | 'school'>;

export const fixtureKey = (w: World, opponentId: string): string =>
  [w.worldSeed, w.school.id, w.date.year, w.date.month, w.date.day, opponentId].join('/');

/** 相手校の選手に、試合の日の調子を付ける（名簿は使い回しなので、写しに付ける） */
export const onTheDay = (w: World, roster: readonly Player[]): Player[] =>
  roster.map((p) => ({ ...p, condition: conditionOn(w.worldSeed, p.id, Math.round(toUtc(w.date) / DAY_MS)) }));

export function createFixture(w: World, opponent: SchoolEntry, stadium: StadiumSpec, billing: MatchBilling = { kind: 'PRACTICE' }, records?: Fixture['records']): Fixture {
  const { schoolYear, term, months } = seasonOf(w.date);
  const roster = onTheDay(w, createOpponentRoster(w.worldSeed, opponent, schoolYear, term, undefined, months));
  return { key: fixtureKey(w, opponent.id), billing, opponent, roster, starters: buildDhLineup(roster), jersey: assignJerseys(roster), stadium, records, mercyRule: billing.kind === 'PRACTICE', crowd: billing.kind === 'PRACTICE' && stadium.kind !== 'PRACTICE' ? PRACTICE_FILL : undefined };
}

// ---------------------------------------------------------------------------
// 練習試合の相手選び
// ---------------------------------------------------------------------------
export type OpponentGroup = 'ALL' | 'PRIVATE' | 'PUBLIC' | 'ELITE';
export type OpponentSort = 'STRONG' | 'WEAK' | 'NEAR' | 'NAME';

/** 練習試合を申し込める学校。area は都道府県名で、今は自校と同じ県だけを渡す（県外へ広げるときは、ここへ別の県を渡す） */
export const practiceOpponents = (self: Pick<SchoolEntry, 'id' | 'name' | 'prefecture'>, area = self.prefecture): SchoolEntry[] =>
  schoolsOf(area).filter((s) => s.id !== self.id);

/** 学校の今の強さ（総合）。省くと、学校データの値を使う */
export type TotalOf = (s: SchoolEntry) => number;
const dataTotal: TotalOf = (s) => s.total;

export const inGroup = (s: SchoolEntry, g: OpponentGroup, total = dataTotal): boolean =>
  g === 'PRIVATE' ? !s.isPublic : g === 'PUBLIC' ? s.isPublic : g === 'ELITE' ? rankAtLeast(powerRank(total(s)), 'B') : true;

export function filterOpponents(
  list: SchoolEntry[], selfTotal: number, opt: { group: OpponentGroup; sort: OpponentSort; query: string }, total = dataTotal,
): SchoolEntry[] {
  const q = opt.query.trim();
  const byName = (a: SchoolEntry, b: SchoolEntry) => a.name.localeCompare(b.name, 'ja');
  const gap = (s: SchoolEntry) => Math.abs(total(s) - selfTotal);
  const order: Record<OpponentSort, (a: SchoolEntry, b: SchoolEntry) => number> = {
    STRONG: (a, b) => total(b) - total(a) || byName(a, b),
    WEAK: (a, b) => total(a) - total(b) || byName(a, b),
    NEAR: (a, b) => gap(a) - gap(b) || byName(a, b),
    NAME: byName,
  };
  return list
    .filter((s) => inGroup(s, opt.group, total))
    // 実際の校名や、反転した校名で入れても見つかる
    .filter((s) => !q || s.name.includes(q) || realName(s.name).includes(q) || s.name === gameName(q))
    .sort(order[opt.sort]);
}
