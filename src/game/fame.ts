/**
 * 監督の名声度。秋の大会から翌年の夏の甲子園までの成績で貯まり、9月1日に3分の1になって次の年へ続く。
 * 相手校の監督が4月1日に交代すると、新しい監督は0から始まる（自校は交代しない）。
 * 夏の甲子園が終わった時点で、8強に入った監督のうち、いちばん高い人が日本代表の監督に選ばれる（game/national.ts）。
 * 点はどれも、実際に計算した（自校は実際に戦った）大会の結果から数える。点数の表は core/fame.ts。
 */
import { addDays, dateKey, toUtc, type GameDate } from '../core/calendar';
import { coachTurnsOver, coachYearOf } from '../core/coach';
import { carryOver, famePoints, fameYearOf, fameYearOfCup, reachesOf, type FameCup, type FameReach } from '../core/fame';
import { schoolYearOf } from '../core/opponents';
import { onSchoolEdit } from '../core/schoolEdits';
import { findSchool, PREFECTURES } from '../core/schools';
import { champion } from '../core/tournament';
import type { SimTournament } from '../core/tournamentSim';
import { autumnRegion, REGION_NAMES, regionPrefs, REGIONS, springRegion, type Region } from '../data/cupFormats';
import { currentKoshien, currentQualifier, koshienDrawDate, nationalKoshien, summerAreas, summerOf } from './qualifier';
import { fameAsPref, fameStages, finalDay, noteFame, notePoints, runCup, topsOf, SEASON_KINDS, type FameTable, type SeasonKind } from './season';
import type { GameState } from './state';

const ALL_PREFS = PREFECTURES.map((p) => p.name);
/** 夏の甲子園で8強に入った監督。[学校ID, 名声度, 夏の成績]。高い順 */
export type FameRank = [id: string, points: number, reach: FameReach];

const bookOf = (s: GameState, year: number) => s.season?.fame?.years[year];
const carryOf = (s: GameState, id: string, year: number): number => {
  const c = s.season?.fame?.carry;
  return c?.year === year ? c.points[id] ?? 0 : 0;
};
/** その名声度の年度の4月1日を迎えていて、その日に監督が交代した学校か。自校は交代しない */
const replaced = (s: GameState, id: string, year: number, coachYear: number): boolean =>
  id !== s.school.id && coachYear >= year && coachTurnsOver(s, id, year);
/** 今の監督の名声度。控えに入っている大会の分だけ。coachYear を前の年にすると、4月1日の交代の前の点になる */
function fameOf(s: GameState, id: string, year: number, coachYear: number): number {
  const book = bookOf(s, year);
  const before = replaced(s, id, year, coachYear) ? 0 : carryOf(s, id, year) + (book?.fall?.[id] ?? 0);
  return before + (book?.points[id] ?? 0);
}
/** 全国の監督の名声度（0点は省く） */
function pointsOf(s: GameState, year: number, coachYear: number): Record<string, number> {
  const book = bookOf(s, year);
  const c = s.season?.fame?.carry;
  const out: Record<string, number> = {};
  for (const id of new Set([c?.year === year ? c.points : {}, book?.fall ?? {}, book?.points ?? {}].flatMap((x) => Object.keys(x)))) {
    const n = fameOf(s, id, year, coachYear);
    if (n) out[id] = n;
  }
  return out;
}
const noted = (s: GameState, kind: FameCup, area: string, year: number): boolean => !!bookOf(s, fameYearOfCup(kind, year))?.cups.includes(`${kind}/${year}/${area}`);
const homeOf = (s: GameState, kind: SeasonKind): string => {
  const p = s.school.prefecture;
  return kind === 'SPRING' || kind === 'AUTUMN' ? p : kind === 'SPRING_AREA' ? springRegion(p) : kind === 'AUTUMN_AREA' ? autumnRegion(p) : '';
};
const noteRun = (s: GameState, kind: SeasonKind, area: string, year: number): void => {
  if (noted(s, kind, area, year) || useDraft(s, kind, area, year)) return;
  const run = runCup(s, kind, area, year);
  if (run?.done) noteFame(s, kind, area, year, fameStages(run));
};

// --- 集計の下ごしらえ ---
// 集計の日には全国の大会をまとめて計算するので、スマホでは画面が長く止まる。日程を進める前に、自校のかかわらない大会だけを
// 1つずつ計算しておき、集計のときに使う。まだ終わっていない大会が先に見えないよう、ゲームの記録には入れずに、ここへ置く
interface Draft { points: [string, number][]; top?: string }
const drafts = new Map<string, Draft>();
let draftsOf = '';
onSchoolEdit(() => drafts.clear());
const worldOf = (s: GameState): string => [s.worldSeed, s.school.id, s.startYear].join('/');
function useDraft(s: GameState, kind: FameCup, area: string, year: number): boolean {
  const key = `${kind}/${year}/${area}`;
  const d = draftsOf === worldOf(s) ? drafts.get(key) : undefined;
  if (!d) return false;
  drafts.delete(key);
  notePoints(s, kind, area, year, () => d.points);
  if (d.top && s.season) s.season.tops[key] ??= d.top;
  return true;
}
/** days 日のうちに集計の日があれば、その日に数える大会を、1つずつ計算する仕事の一覧。自校の県と地区の大会は入れない */
export function tallyJobs(s: GameState, days: number): (() => void)[] {
  const date = Array.from({ length: days }, (_, i) => addDays(s.date, i + 1)).find((d) => d.month !== 9 && isTallyDay(d));
  if (!date || !s.season) return [];
  const { year, month } = date;
  const home = s.school.prefecture;
  const list: [FameCup & ('AUTUMN' | 'SPRING' | 'AUTUMN_AREA' | 'SPRING_AREA' | 'SUMMER'), string, number][] = [];
  const both = (spring: boolean, y: number) => {
    for (const p of ALL_PREFS) if (p !== home) list.push([spring ? 'SPRING' : 'AUTUMN', p, y]);
    for (const r of REGION_NAMES as readonly Region[]) if ((!spring || REGIONS[r].spring) && !regionPrefs(r, spring).includes(home)) list.push([spring ? 'SPRING_AREA' : 'AUTUMN_AREA', r, y]);
  };
  both(false, month > 9 ? year : year - 1);
  if (month > 4 && month < 9) both(true, year);
  if (month === 8) for (const p of ALL_PREFS) if (p !== home) for (const a of summerAreas(p)) list.push(['SUMMER', a.id, year]);
  if (draftsOf !== worldOf(s)) drafts.clear();
  draftsOf = worldOf(s);
  // 計算のついでに残る控えは、写しのほうへ入れる
  const w: GameState = { ...s, date, season: { ...s.season, tops: { ...s.season.tops }, fame: { years: {} } } };
  return list.filter(([kind, area, y]) => y >= s.startYear && !noted(s, kind, area, y) && !drafts.has(`${kind}/${y}/${area}`)).map(([kind, area, y]) => () => {
    const key = `${kind}/${y}/${area}`;
    const sim = kind === 'SUMMER' ? summerOf(w, summerAreas(area.split('/')[0]).find((a) => a.id === area)!, y) : null;
    const run = kind === 'SUMMER' ? null : runCup(w, kind, area, y);
    const stages = sim ? [{ main: true, sim }] : run?.done ? fameStages(run) : null;
    if (!stages) return;
    topsOf(w, kind, area, y);
    drafts.set(key, { points: [...famePoints(kind, stages, fameAsPref(kind, area))], top: w.season!.tops[key] });
  });
}

/** 日付が進むたびに呼ぶ。9月1日を過ぎていれば点を3分の1にし、自校の終わった大会を控えに足す */
export function keepFame(s: GameState): void {
  if (!s.season) return;
  const now = fameYearOf(s.date);
  const fame = s.season.fame;
  for (const y of Object.keys(fame?.years ?? {}).map(Number).sort((a, b) => a - b)) {
    if (y >= now) break;
    // 年度の終わりなので、4月1日の交代は済んでいる
    const points = Object.fromEntries(Object.entries(pointsOf(s, y, y)).flatMap(([id, n]) => (carryOver(n) ? [[id, carryOver(n)]] : [])));
    fame!.carry = { year: y + 1, points };
    delete fame!.years[y];
  }
  const year = schoolYearOf(s.date);
  for (const kind of SEASON_KINDS) if (s.season.cups[kind]?.year === year) noteRun(s, kind, homeOf(s, kind), year);
}

/** 秋の大会と明治神宮大会を、控えに足す（もう入っている分は計算しない） */
function noteFall(s: GameState, year: number, prefs: readonly string[]): void {
  for (const p of prefs) noteRun(s, 'AUTUMN', p, year);
  for (const r of REGION_NAMES) noteRun(s, 'AUTUMN_AREA', r, year);
  noteRun(s, 'JINGU', '', year);
}
function noteSpring(s: GameState, year: number, prefs: readonly string[]): void {
  for (const p of prefs) noteRun(s, 'SPRING', p, year);
  for (const r of REGION_NAMES) if (REGIONS[r].spring) noteRun(s, 'SPRING_AREA', r, year);
}
function noteSummer(s: GameState, year: number): void {
  for (const a of PREFECTURES.flatMap((p) => summerAreas(p.name))) {
    if (noted(s, 'SUMMER', a.id, year) || useDraft(s, 'SUMMER', a.id, year)) continue;
    const sim = summerOf(s, a, year);
    if (sim) noteFame(s, 'SUMMER', a.id, year, [{ main: true, sim }]);
  }
}

/**
 * 夏の甲子園が終わった時点の、8強の監督の名声度。まだ終わっていなければ null。
 * まだ数えていない大会は、ここで数える。この機能より前のセーブで、県の大会の控えがないときは、8強の監督の県だけを計算する
 */
export function rankFame(s: GameState): FameRank[] | null {
  const { year } = s.date;
  const cup = nationalKoshien(s);
  if (!s.season || !cup || !champion(cup.bracket)) return null;
  const top = reachesOf(cup);
  const prefs = new Set([...top.keys()].map((id) => (id === s.school.id ? s.school : findSchool(id))!.prefecture));
  noteFall(s, year - 1, [...prefs]);
  noteRun(s, 'SENBATSU', '', year - 1);
  noteSpring(s, year, [...prefs]);
  noteSummer(s, year);
  noteFame(s, 'KOSHIEN', '', year, [{ main: true, sim: cup }]);
  // 同じ点なら、夏の成績が上の監督を先にする
  return [...top].map(([id, reach]): FameRank => [id, fameOf(s, id, year, coachYearOf(s.date)), reach])
    .sort((a, b) => b[1] - a[1] || a[2] - b[2] || a[0].localeCompare(b[0]));
}

const LABELS: readonly (readonly [FameCup, string])[] = [
  ['AUTUMN', '秋の県大会'], ['AUTUMN_AREA', '秋の地区大会'], ['JINGU', '明治神宮大会'], ['SENBATSU', '春のセンバツ'],
  ['SPRING', '春の県大会'], ['SPRING_AREA', '春の地区大会'], ['SUMMER', '夏の地方大会'], ['KOSHIEN', '夏の甲陽園'],
];
/** 自分の、今の名声度と内訳。途中の大会は、今日までの分が入る。見るだけで、控えは変えない */
export function ownFame(s: GameState): { total: number; carry: number; cups: { label: string; points: number }[] } {
  const now = fameYearOf(s.date);
  const year = schoolYearOf(s.date);
  const own = bookOf(s, now)?.own ?? {};
  const live = (kind: FameCup): number | null => {
    if (fameYearOfCup(kind, year) !== now) return null;
    let stages: { main: boolean; sim: SimTournament }[] = [];
    if (kind === 'SUMMER' || kind === 'KOSHIEN') {
      const cup = kind === 'SUMMER' ? currentQualifier(s) : currentKoshien(s);
      if (cup?.year === year) stages = [{ main: true, sim: cup.sim }];
    } else if (s.season?.cups[kind]?.year === year) {
      const run = runCup(s, kind, homeOf(s, kind), year);
      if (run) stages = fameStages(run);
    }
    return stages.length ? famePoints(kind, stages, kind.endsWith('_AREA') && fameAsPref(kind, homeOf(s, kind as SeasonKind))).get(s.school.id) ?? 0 : null;
  };
  const cups = LABELS.flatMap(([kind, label]) => {
    const key = Object.keys(own).find((k) => k.startsWith(`${kind}/`));
    const points = key ? own[key] : live(kind);
    return points === null ? [] : [{ label, points }];
  });
  const carry = carryOf(s, s.school.id, now);
  return { total: carry + cups.reduce((a, c) => a + c.points, 0), carry, cups };
}

// ---------------------------------------------------------------------------
// 全国の集計（ランキング）
// ---------------------------------------------------------------------------
/** ランキングと、交代の知らせの対象にする順位 */
export const FAME_TOP = 100;
/**
 * 全国の名声度を集計する日。大会がひと区切りつき、その日までに終わった大会がすべて数えられる日だけを選ぶ。
 * 新しい年度・明治神宮大会の翌日・選抜の翌日（監督の交代の日）・春の大会のあと・地方大会のあと・夏の甲子園の翌日
 */
export function tallyDays(year: number): GameDate[] {
  return [{ year, month: 4, day: 1 }, { year, month: 6, day: 1 }, koshienDrawDate(year), { year, month: 8, day: 23 }, { year, month: 9, day: 1 }, addDays(finalDay('JINGU', year), 1)];
}
const isTallyDay = (d: GameDate): boolean => tallyDays(d.year).some((x) => dateKey(x) === dateKey(d));
/** 次に集計する日 */
export const nextTally = (d: GameDate): GameDate => [...tallyDays(d.year), ...tallyDays(d.year + 1)].find((x) => toUtc(x) > toUtc(d))!;
/** days 日進める間に、全国の大会をまとめて数える日をまたぐか。9月1日は、計算する大会がない */
export const fameHeavy = (d: GameDate, days: number): boolean =>
  Array.from({ length: days }, (_, i) => addDays(d, i + 1)).some((x) => x.month !== 9 && isTallyDay(x));

/** 交代した監督 */
export interface CoachChange {
  schoolId: string;
  /** 交代する前の、全国の順位と名声度 */
  place: number;
  points: number;
}

/**
 * 日付が1日進むたびに、その日付で呼ぶ。集計の日なら、終わった大会をすべて控えに足して、全国の名声度を残す。
 * 4月1日には、交代した監督のうち、交代の前にTOP100に入っていた人を返す
 */
export function tallyFame(s: GameState, date: GameDate): CoachChange[] {
  if (!s.season || !isTallyDay(date)) return [];
  const w: GameState = { ...s, date };
  const { year, month } = date;
  keepFame(w);
  if (month < 9 || month > 9) noteFall(w, month > 9 ? year : year - 1, ALL_PREFS);
  if (month < 9) noteRun(w, 'SENBATSU', '', year - 1);
  if (month > 4 && month < 9) noteSpring(w, year, ALL_PREFS);
  if (month === 8) noteSummer(w, year);
  if (month === 8 && date.day > koshienDrawDate(year).day) rankFame(w);
  const at = fameYearOf(date);
  const book = (s.season.fame ??= { years: {} });
  book.table = { date, points: pointsOf(w, at, coachYearOf(date)) };
  if (month !== 4) return [];
  return placesOf(pointsOf(w, at, year - 1)).filter((r) => r.place <= FAME_TOP && replaced(w, r.id, at, year)).map((r) => ({ schoolId: r.id, place: r.place, points: r.points }));
}

export interface FamePlace { id: string; place: number; points: number }
/** 高い順に並べる。同じ点は、同じ順位 */
function placesOf(points: Readonly<Record<string, number>>, within: (id: string) => boolean = () => true): FamePlace[] {
  const list = Object.entries(points).filter(([id]) => within(id)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  let place = 0;
  return list.map(([id, n], i) => {
    if (!i || n !== list[i - 1][1]) place = i + 1;
    return { id, place, points: n };
  });
}
/** 集計してある全国（prefecture を渡すと、その県）の順位。まだ集計していなければ null。見るだけで、計算も書きこみもしない */
export function fameRanking(s: GameState, prefecture: string | null = null): { table: FameTable; rows: FamePlace[] } | null {
  const table = s.season?.fame?.table;
  if (!table) return null;
  const from = (id: string) => (id === s.school.id ? s.school : findSchool(id))?.prefecture;
  return { table, rows: placesOf(table.points, (id) => (prefecture ? from(id) === prefecture : from(id) !== undefined)) };
}
