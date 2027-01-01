import { addDays, dateKey, toUtc, type GameDate } from '../core/calendar';
import type { TeamBox } from '../core/matchSim';
import { schoolYearOf } from '../core/opponents';
import { allSchools, findSchool } from '../core/schools';
import { champion } from '../core/tournament';
import type { SimTournament } from '../core/tournamentSim';
import { koshienDates, nationalKoshien } from './qualifier';
import { finalDay, runCup, type SeasonKind } from './season';
import type { GameState } from './state';
import type { U18Kind } from '../core/u18Cup';

/** 大会の種類。PRACTICE は練習試合で、公式記録には数えない */
export type MatchLevel = 'PRACTICE' | 'SUMMER' | 'KOSHIEN' | SeasonKind | U18Kind;

/** 打者1人の1試合：[選手ID, 名字, 打席, 打数, 安打, 二塁打, 本塁打, 打点, 四球, 三振] */
export type BatRow = [string, string, number, number, number, number, number, number, number, number];
/** 投手1人の1試合：[選手ID, 名字, アウト, 被安打, 四球, 奪三振, 失点, 自責点, 勝, 負, 最速, 球数]。球数は、前のセーブにはない */
export type PitRow = [string, string, number, number, number, number, number, number, number, number, number, number?];

/**
 * 成績表の打者1行：[名字, 名前, 位置, 途中出場, 通算安打, 通算打数, 打数, 得点, 安打, 打点, 三振, 四球, 死球, 犠打, 盗塁, 失策, 本塁打, 打席]。
 * 打席は「回:結果:印」を ; でつないだもの（印は 1=安打 2=打点つき）
 */
export type SavedBat = [string, string, string, 0 | 1, number, number, number, number, number, number, number, number, number, number, number, number, number, string];
/** 成績表の投手1行：[名字, 名前, アウト, 球数, 打者, 被安打, 被本塁打, 奪三振, 与四球, 与死球, 失点, 自責点, 通算自責点, 通算アウト, 勝, 負] */
export type SavedPit = [string, string, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
export interface SavedBox { bat: SavedBat[]; pit: SavedPit[] }
/** 打席ごとの記録まで残す試合の数。古いものから、得点と主な成績だけにする（セーブを大きくしすぎない） */
export const FULL_BOX_KEEP = 120;

interface Side {
  name: string;
  line: number[];
  runs: number;
  hits: number;
  errors: number;
}

/** 自校が戦った1試合。何年分も残るので、必要な数字だけを短く持つ */
export interface PlayedMatch {
  date: string;
  level: MatchLevel;
  /** 「夏の福岡大会 2回戦」「練習試合」 */
  title: string;
  stadium: string;
  /** 自校が先攻か */
  first: boolean;
  me: Side;
  foe: Side;
  /** 相手の学校。この控えを始める前の試合にはない */
  foeId?: string;
  bat: BatRow[];
  pit: PitRow[];
  /** 名場面（起きた順） */
  best: string[];
  /** 両校の成績表（打席ごとの結果つき）。この記録を始める前の試合と、古い試合にはない */
  box?: { me: SavedBox; foe: SavedBox };
}

/** その年の全国大会の優勝校 */
export interface SummerChampion {
  /** 省くと、夏の甲子園 */
  cup?: 'JINGU' | 'SENBATSU';
  year: number;
  winner: string;
  winnerFrom: string;
  runnerUp: string;
  runnerUpFrom: string;
  score: string;
  mine: boolean;
}

export const batRows = (box: TeamBox, nameOf: (id: string) => string): BatRow[] =>
  box.bat.map(([id, b]) => [id, nameOf(id), b.pa, b.ab, b.h, b.d2, b.hr, b.rbi, b.bb, b.k]);
export const pitRows = (box: TeamBox, nameOf: (id: string) => string, top: Record<string, number>): PitRow[] =>
  box.pit.map(([id, p]) => [id, nameOf(id), p.outs, p.h, p.bb, p.k, p.r, p.er, p.win, p.loss, top[id] ?? 0, p.pitches]);

/** 戦った試合を残す。保存は呼ぶ側で行う */
export function addPlayed(s: Pick<GameState, 'history' | 'date'>, m: Omit<PlayedMatch, 'date'>): void {
  const list = (s.history ??= []);
  list.push({ date: dateKey(s.date), ...m });
  const old = list[list.length - 1 - FULL_BOX_KEEP];
  if (old) delete old.box;
}

/** 校名を変えたとき、これまでの記録の校名も合わせる。同じ名前の学校がほかの県にもあれば、試合の相手は見分けられないので変えない */
export function renameInHistory(s: GameState, prefecture: string, before: string, after: string): void {
  const mine = s.school.name === after && s.school.prefecture === prefecture;
  const unique = !allSchools().some((x) => x.name === before);
  for (const m of s.history ?? []) {
    if (mine) { if (m.me.name === before) m.me.name = after; } else if (unique && m.foe.name === before) m.foe.name = after;
  }
  for (const c of s.champions ?? []) {
    if (c.winner === before && c.winnerFrom === prefecture) c.winner = after;
    if (c.runnerUp === before && c.runnerUpFrom === prefecture) c.runnerUp = after;
  }
}

// ---------------------------------------------------------------------------
// 選手の通算成績
// ---------------------------------------------------------------------------
export interface Totals {
  games: number; pa: number; ab: number; h: number; d2: number; hr: number; rbi: number; bb: number; k: number;
  pitched: number; outs: number; pk: number; pbb: number; er: number; win: number; loss: number;
}

/** 選手1人の、試合の種類をしぼった成績の合計 */
export function totalsOf(history: readonly PlayedMatch[], playerId: string, levels?: readonly MatchLevel[]): Totals {
  const t: Totals = { games: 0, pa: 0, ab: 0, h: 0, d2: 0, hr: 0, rbi: 0, bb: 0, k: 0, pitched: 0, outs: 0, pk: 0, pbb: 0, er: 0, win: 0, loss: 0 };
  for (const m of history) {
    if (levels && !levels.includes(m.level)) continue;
    const b = m.bat.find((x) => x[0] === playerId);
    const p = m.pit.find((x) => x[0] === playerId);
    if (b || p) t.games++;
    if (b) {
      t.pa += b[2]; t.ab += b[3]; t.h += b[4]; t.d2 += b[5]; t.hr += b[6]; t.rbi += b[7]; t.bb += b[8]; t.k += b[9];
    }
    if (p) {
      t.pitched++; t.outs += p[2]; t.pbb += p[4]; t.pk += p[5]; t.er += p[7]; t.win += p[8]; t.loss += p[9];
    }
  }
  return t;
}

// ---------------------------------------------------------------------------
// 自校の記録（公式戦だけ）
// ---------------------------------------------------------------------------
export interface RecordEntry {
  title: string;
  /** まだ記録がなければ null */
  value: number | null;
  unit: string;
  /** 誰が、いつ */
  by: string;
}

export const officialOf = (history: readonly PlayedMatch[]): PlayedMatch[] => history.filter((m) => m.level !== 'PRACTICE');
const when = (m: PlayedMatch): string => `${m.date.replace(/-0?/g, '/')} ${m.foe.name}戦`;

/** いちばん大きいもの。同じ数なら先に出した方。0 は記録にしない */
function best<T>(title: string, unit: string, list: readonly T[], value: (x: T) => number, by: (x: T) => string): RecordEntry {
  let top: T | null = null;
  for (const x of list) if (value(x) > (top === null ? 0 : value(top))) top = x;
  return top === null ? { title, value: null, unit, by: 'まだ記録がありません' } : { title, value: value(top), unit, by: by(top) };
}

export function individualRecords(history: readonly PlayedMatch[]): RecordEntry[] {
  const games = officialOf(history);
  const bat = games.flatMap((m) => m.bat.map((r) => ({ m, r })));
  const pit = games.flatMap((m) => m.pit.map((r) => ({ m, r })));
  const by = (x: { m: PlayedMatch; r: BatRow | PitRow }) => `${x.r[1]}（${when(x.m)}）`;
  const total = new Map<string, { name: string; hr: number }>();
  for (const { r } of bat) total.set(r[0], { name: r[1], hr: (total.get(r[0])?.hr ?? 0) + r[6] });
  return [
    best('1試合最多本塁打', '本塁打', bat, (x) => x.r[6], by),
    best('1試合最多打点', '打点', bat, (x) => x.r[7], by),
    best('1試合最多安打', '安打', bat, (x) => x.r[4], by),
    best('通算最多本塁打', '本塁打', [...total.values()], (x) => x.hr, (x) => `${x.name}（公式戦の合計）`),
    best('1試合最多奪三振', '奪三振', pit, (x) => x.r[5], by),
    best('公式戦最速球速', 'km/h', pit, (x) => x.r[10], by),
  ];
}

/** 続いた長さがいちばん長いところ。0点の回や、失策のない試合を数える */
function longest(title: string, unit: string, items: readonly { ok: boolean; m: PlayedMatch }[]): RecordEntry {
  const runs: { n: number; from: PlayedMatch }[] = [];
  let now: { n: number; from: PlayedMatch } | null = null;
  for (const { ok, m } of items) {
    if (!ok) now = null;
    else if (now) now.n++;
    else runs.push((now = { n: 1, from: m }));
  }
  return best(title, unit, runs, (x) => x.n, (x) => `${when(x.from)}から`);
}

export function teamRecords(history: readonly PlayedMatch[]): RecordEntry[] {
  const games = officialOf(history);
  const homers = (m: PlayedMatch) => m.bat.reduce((n, r) => n + r[6], 0);
  return [
    best('1試合最多得点', '得点', games, (m) => m.me.runs, when),
    best('1試合最多安打', '安打', games, (m) => m.me.hits, when),
    best('1試合最多本塁打', '本塁打', games, homers, when),
    best('1イニング最多得点', '得点', games, (m) => Math.max(...m.me.line), when),
    longest('連続イニング無失点', '回連続', games.flatMap((m) => m.foe.line.filter((r) => r >= 0).map((r) => ({ ok: r === 0, m })))),
    longest('連続無失策試合', '試合連続', games.map((m) => ({ ok: m.me.errors === 0, m }))),
  ];
}

// ---------------------------------------------------------------------------
// 歴代優勝校
// ---------------------------------------------------------------------------
const finalPassed = (date: GameDate): boolean => toUtc(date) > toUtc(koshienDates(schoolYearOf(date)).at(-1)!);

/** 進めた先の日付で、夏の甲子園の優勝校をまだ残していないか */
export const awaitsChampion = (s: GameState, days = 0): boolean => {
  const date = addDays(s.date, days);
  return finalPassed(date) && !s.champions?.some((c) => !c.cup && c.year === schoolYearOf(date));
};

/** 夏の甲子園が終わっていれば、優勝校を残す。全国の試合を計算するので、時間がかかることがある */
export function keepChampion(s: GameState): SummerChampion | null {
  if (!awaitsChampion(s)) return null;
  const kept = championOf(s, nationalKoshien(s)!, schoolYearOf(s.date));
  if (kept) (s.champions ??= []).push(kept);
  return kept;
}

/** 今年度の明治神宮大会と選抜が終わっていれば、優勝校を残す */
export function keepSeasonChampions(s: GameState): SummerChampion[] {
  const year = schoolYearOf(s.date);
  return (['JINGU', 'SENBATSU'] as const).flatMap((cup) => {
    const held = cup === 'SENBATSU' ? year + 1 : year;
    if (toUtc(s.date) <= toUtc(finalDay(cup, year)) || s.champions?.some((c) => c.cup === cup && c.year === held)) return [];
    const run = runCup(s, cup, '', year);
    const kept = run?.done ? championOf(s, run.stages[0].groups[0].sim, held) : null;
    if (!kept) return [];
    const entry = { ...kept, cup };
    (s.champions ??= []).push(entry);
    return [entry];
  });
}

function championOf(s: GameState, { bracket, results }: SimTournament, year: number): SummerChampion | null {
  const final = bracket.matches.at(-1)![0];
  const winner = champion(bracket);
  if (!winner) return null; // 自校の決勝がまだ終わっていない
  const loser = final.a!.id === winner.id ? final.b! : final.a!;
  const g = [...results.entries()].at(-1)![1];
  const from = (id: string) => (id === s.school.id ? s.school : findSchool(id))?.prefecture ?? '';
  return {
    year, winner: winner.name, winnerFrom: from(winner.id), runnerUp: loser.name, runnerUpFrom: from(loser.id),
    score: `${Math.max(g.scoreA, g.scoreB)} - ${Math.min(g.scoreA, g.scoreB)}`, mine: winner.id === s.school.id,
  };
}
