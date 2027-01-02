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
import { findSchool, PREFECTURES } from '../core/schools';
import { champion, type Bracket, type TournamentTeam } from '../core/tournament';
import type { SimTournament } from '../core/tournamentSim';
import { autumnRegion, REGION_NAMES, regionPrefs, REGIONS, springRegion, type Region } from '../data/cupFormats';
import { currentKoshien, currentQualifier, homeArea, koshienDrawDate, nationalKoshien, openingOf, otherQualifier, roundDates, summerAreas, summerOf } from './qualifier';
import { drawDay, fameAsPref, fameStages, noteFame, notePoints, runCup, topsOf, SEASON_KINDS, type CupRun, type FameTable, type SeasonKind } from './season';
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

// --- 試合のたびの加算 ---
// 点は、試合のあった日ごとに増える。よその大会は途中の日まで計算し直さず、初めに決勝まで1度だけ計算して「その日までの点」を控え、
// 日付の分だけを数える（同じ種なら、途中まで計算しても結果は同じ）。控えはゲームの記録に入れず、ここだけに置く
/** 名声度に入る1つの大会 */
export interface FameCupInfo {
  kind: FameCup;
  area: string;
  year: number;
  /** この日から、点が入ることがある（組み合わせの日か、開幕の日） */
  from: GameDate;
  /** 自校がかかわるので、先には計算できない大会か */
  live: boolean;
}
/** 決勝まで計算した大会の、試合のあった日ごとの、その日までの点。top は上位の順位（SeasonState.tops と同じ） */
export interface CupDraft { days: [date: string, points: [string, number][]][]; top?: string }
/** 大会を計算するのに要るもの */
export type FameWorld = Pick<GameState, 'worldSeed' | 'date' | 'school' | 'roster' | 'lastGraduates' | 'lineup' | 'qualifier' | 'koshien' | 'season' | 'startYear' | 'moundSince' | 'growthSince' | 'intakeSince' | 'luckSince' | 'oldTraitsUntil' | 'formsSince'>;

const drafts = new Map<string, CupDraft>();
let draftsOf = '';
const keyOf = ({ kind, year, area }: Pick<FameCupInfo, 'kind' | 'year' | 'area'>): string => `${kind}/${year}/${area}`;
const worldOf = (s: FameWorld): string => [s.worldSeed, s.school.id, s.startYear, s.intakeSince ?? 0, s.luckSince ?? 0, s.oldTraitsUntil ?? 0, s.formsSince ?? ''].join('/');
const reached = (now: GameDate, d: GameDate): boolean => toUtc(now) >= toUtc(d);
const draftFor = (s: FameWorld, key: string): CupDraft | undefined => (draftsOf === worldOf(s) ? drafts.get(key) : undefined);
/** 計算しておいた大会を控えに置く。別のゲームの分なら捨てる */
export function putDraft(s: FameWorld, cup: FameCupInfo, draft: CupDraft): void {
  if (draftsOf !== worldOf(s)) drafts.clear();
  draftsOf = worldOf(s);
  drafts.set(keyOf(cup), draft);
}

/** その名声度の年度の大会。前の大会の結果でシードや出場校が決まる順に並べる */
function cupsOf(s: GameState, at: number): FameCupInfo[] {
  const home = s.school.prefecture;
  const list: FameCupInfo[] = [];
  const add = (kind: FameCup, area: string, year: number, from: GameDate, live: boolean) => { if (year >= s.startYear) list.push({ kind, area, year, from, live }); };
  const open = (kind: SeasonKind, area: string, year: number) => drawDay(kind, year, area, kind === 'AUTUMN_AREA' && area === '近畿');
  const both = (pref: SeasonKind, wide: SeasonKind, spring: boolean, year: number) => {
    for (const p of ALL_PREFS) add(pref, p, year, open(pref, p, year), p === home);
    for (const r of REGION_NAMES as readonly Region[]) if (!spring || REGIONS[r].spring) add(wide, r, year, open(wide, r, year), regionPrefs(r, spring).includes(home));
  };
  both('AUTUMN', 'AUTUMN_AREA', false, at - 1);
  add('JINGU', '', at - 1, open('JINGU', '', at - 1), true);
  add('SENBATSU', '', at - 1, open('SENBATSU', '', at - 1), true);
  both('SPRING', 'SPRING_AREA', true, at);
  for (const p of ALL_PREFS) for (const a of summerAreas(p)) add('SUMMER', a.id, at, openingOf(at, a.id), p === home);
  add('KOSHIEN', '', at, koshienDrawDate(at), true);
  return list;
}

/** その日までに終わった試合だけを残した組み合わせ。n は終わった回の数 */
function bracketOn(b: Bracket, n: number): Bracket {
  if (n >= b.rounds) return b;
  const waiting = new Set<string>();
  const matches = b.matches.map((round, r) => {
    const seen = (t: TournamentTeam | null) => (t && waiting.has(t.id) ? null : t);
    const now = round.map((m) => ({ ...m, a: seen(m.a), b: seen(m.b), winner: m.a && m.b && r >= n ? null : seen(m.winner) }));
    if (r >= n) for (const m of round) if (m.a && m.b) for (const t of [m.a, m.b]) waiting.add(t.id);
    return now;
  });
  return { ...b, matches };
}
type Stage = { main: boolean; sim: Pick<SimTournament, 'bracket'> };
/** その日までの試合。まだ1試合も始まっていない段階は入れない */
const stagesOn = (run: CupRun, date: GameDate): Stage[] =>
  run.stages.flatMap(({ id, groups }) => groups.flatMap((g) => {
    const n = g.dates.filter((d) => reached(date, d)).length;
    return n ? [{ main: id === 'MAIN', sim: { bracket: bracketOn(g.sim.bracket, n) } }] : [];
  }));

/** 自校のかかわらない大会を、決勝まで計算する。s は変えない */
export function makeDraft(s: FameWorld, { kind, area, year, from }: FameCupInfo): CupDraft {
  // 計算のついでに残る控えは、写しのほうへ入れる
  const w = { ...s, date: kind === 'SUMMER' ? koshienDrawDate(year) : addDays(from, 45), season: { ...s.season!, tops: { ...s.season!.tops }, fame: { years: {} } } } as GameState;
  const key = keyOf({ kind, area, year });
  let dates: GameDate[];
  let on: (d: GameDate) => Stage[];
  if (kind === 'SUMMER') {
    const sim = summerOf(w, summerAreas(area.split('/')[0]).find((a) => a.id === area)!, year);
    if (!sim) return { days: [] };
    dates = roundDates(sim.bracket.rounds, year, area);
    on = (d) => [{ main: true, sim: { bracket: bracketOn(sim.bracket, dates.filter((x) => reached(d, x)).length) } }];
  } else {
    const run = runCup(w, kind as SeasonKind, area, year);
    if (!run?.done) return { days: [] };
    dates = run.stages.flatMap((x) => x.groups.flatMap((g) => g.dates));
    on = (d) => stagesOn(run, d);
  }
  topsOf(w, kind as SeasonKind, area, year);
  const asPref = fameAsPref(kind, area);
  const days = [...new Map(dates.map((d) => [dateKey(d), d]))].sort(([a], [b]) => (a < b ? -1 : 1));
  return { days: days.map(([k, d]) => [k, [...famePoints(kind, on(d), asPref)]]), top: w.season!.tops[key] };
}
/** makeDraft に渡すもの。計算してある大会の順位も足すので、同じ計算をくり返さない */
export function draftWorld(s: GameState): FameWorld {
  const { worldSeed, date, school, roster, lastGraduates, lineup, qualifier, koshien, season, startYear, moundSince, growthSince, intakeSince, luckSince, oldTraitsUntil, formsSince } = s;
  const tops = { ...season!.tops };
  if (draftsOf === worldOf(s)) for (const [k, d] of drafts) if (d.top) tops[k] ??= d.top;
  return { worldSeed, date, school, roster, lastGraduates, lineup, qualifier, koshien, season: { ...season!, tops, fame: undefined }, startYear, moundSince, growthSince, intakeSince, luckSince, oldTraitsUntil, formsSince };
}
/** days 日後までに始まる大会のうち、まだ計算していないもの。早い順 */
export function cupsToDraft(s: GameState, days: number): FameCupInfo[] {
  if (!s.season) return [];
  const end = addDays(s.date, days);
  const years = [...new Set([fameYearOf(s.date), fameYearOf(end)])];
  return years.flatMap((y) => cupsOf(s, y))
    .filter((c) => !c.live && reached(end, c.from) && !noted(s, c.kind, c.area, c.year) && !draftFor(s, keyOf(c)))
    .sort((a, b) => toUtc(a.from) - toUtc(b.from));
}
/** 計算してある大会が終わっていれば、控えに足す */
function useDraft(s: GameState, kind: FameCup, area: string, year: number): boolean {
  const key = keyOf({ kind, area, year });
  const d = draftFor(s, key);
  const last = d?.days.at(-1);
  // 夏の順位は、ほかの大会と同じく、全国の代表がそろう日から使う
  if (!last || last[0] > dateKey(s.date) || (kind === 'SUMMER' && !reached(s.date, koshienDrawDate(year)))) return false;
  drafts.delete(key);
  notePoints(s, kind, area, year, () => last[1]);
  if (d!.top && s.season) s.season.tops[key] ??= d!.top;
  return true;
}
/** 自校がかかわる大会の、今日までの試合。next は試合の日 */
function liveStages(s: GameState, { kind, area, year }: FameCupInfo): { stages: Stage[]; done: boolean; next?: string[] } | null {
  if (kind === 'KOSHIEN') {
    const sim = nationalKoshien(s);
    return sim && { stages: [{ main: true, sim }], done: !!champion(sim.bracket) };
  }
  if (kind === 'SUMMER') {
    const a = summerAreas(area.split('/')[0]).find((x) => x.id === area)!;
    const over = summerOf(s, a, year);
    const own = over ? null : currentQualifier(s);
    const sim = over ?? (own?.year === year && homeArea(s.school).id === area ? own.sim : otherQualifier(s, { ...a, schools: a.schools.filter((x) => x.id !== s.school.id) }));
    return { stages: [{ main: true, sim }], done: !!over };
  }
  const run = runCup(s, kind, area, year);
  return run && { stages: stagesOn(run, s.date), done: run.done, next: run.plan.flatMap((p) => p.dates.map(dateKey)) };
}
/** 自校がかかわる途中の大会の、前に数えた点。次の試合の日か、自校の試合が終わるまでは変わらない */
const liveKept = new Map<string, { own: string; from: string; until: string; points: [string, number][] }>();
/** 自校が戦った試合の数。増えたら数え直す */
const ownGames = (s: GameState): string => [worldOf(s), ...Object.values(s.season?.cups ?? {}).flatMap((c) => Object.values(c?.stages ?? {}).map((x) => Object.keys(x?.games ?? {}).length))].join('/');
/** 途中の大会の、今日までの点。終わっていれば控えに足して空を返す */
function livePoints(s: GameState, c: FameCupInfo): Iterable<readonly [string, number]> {
  const key = keyOf(c);
  const own = ownGames(s);
  const today = dateKey(s.date);
  const kept = liveKept.get(key);
  if (kept?.own === own && today >= kept.from && today < kept.until) return kept.points;
  liveKept.delete(key);
  const live = liveStages(s, c);
  if (!live) return [];
  if (live.done) {
    noteFame(s, c.kind, c.area, c.year, live.stages);
    return [];
  }
  const points = [...famePoints(c.kind, live.stages, fameAsPref(c.kind, c.area))];
  const until = live.next?.filter((d) => d > today).sort()[0];
  if (until) liveKept.set(key, { own, from: today, until, points });
  return points;
}
/** 今日までに終わった大会を控えに足し、途中の大会の、今日までの点を返す */
function countCups(s: GameState): Map<string, number> {
  const now = new Map<string, number>();
  for (const c of cupsOf(s, fameYearOf(s.date))) {
    if (!reached(s.date, c.from) || noted(s, c.kind, c.area, c.year)) continue;
    let points: Iterable<readonly [string, number]> = [];
    if (c.live) {
      points = livePoints(s, c);
    } else {
      const key = keyOf(c);
      if (!draftFor(s, key)) putDraft(s, c, makeDraft(draftWorld(s), c));
      if (!useDraft(s, c.kind, c.area, c.year)) points = draftFor(s, key)!.days.filter(([d]) => d <= dateKey(s.date)).at(-1)?.[1] ?? [];
    }
    for (const [id, n] of points) now.set(id, (now.get(id) ?? 0) + n);
  }
  return now;
}

/** 日付が進むたびに呼ぶ。9月1日を過ぎていれば点を3分の1にし、自校の終わった大会を控えに足す */
export function keepFame(s: GameState): void {
  if (!s.season) return;
  const now = fameYearOf(s.date);
  const fame = (s.season.fame ??= { years: {} });
  for (const y of Object.keys(fame.years).map(Number).sort((a, b) => a - b)) {
    if (y >= now) break;
    // 年度の終わりなので、4月1日の交代は済んでいる
    const points = Object.fromEntries(Object.entries(pointsOf(s, y, y)).flatMap(([id, n]) => (carryOver(n) ? [[id, carryOver(n)]] : [])));
    fame.carry = { year: y + 1, points };
    delete fame.years[y];
  }
  // 前の年度を締めた印。持ちこしがなくても付ける
  if ((fame.carry?.year ?? 0) < now) fame.carry = { year: now, points: {} };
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
    let stages: Stage[] = [];
    if (kind === 'SUMMER' || kind === 'KOSHIEN') {
      const cup = kind === 'SUMMER' ? currentQualifier(s) : currentKoshien(s);
      if (cup?.year === year) stages = [{ main: true, sim: cup.sim }];
    } else if (s.season?.cups[kind]?.year === year) {
      const run = runCup(s, kind, homeOf(s, kind), year);
      if (run) stages = stagesOn(run, s.date);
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
// 全国の順位（ランキング）
// ---------------------------------------------------------------------------
/** ランキングと、交代の知らせの対象にする順位 */
export const FAME_TOP = 100;
/** ランキングに載る点。これより低い監督は、順位をつけない（大会の初めに、同じ点の監督が何百人も並ぶため） */
export const FAME_RANKED = 11;

/** 交代した監督 */
export interface CoachChange {
  schoolId: string;
  /** 交代する前の、全国の順位と名声度 */
  place: number;
  points: number;
}

/** 今日までの試合の点で、全国の名声度を作り直す。日程を進めたあとに呼ぶ。よその大会の計算が残っていると、端末によっては何十秒もかかる */
export function refreshFame(s: GameState): void {
  if (!s.season) return;
  keepFame(s);
  const live = countCups(s);
  const points = pointsOf(s, fameYearOf(s.date), coachYearOf(s.date));
  for (const [id, n] of live) points[id] = (points[id] ?? 0) + n;
  (s.season.fame ??= { years: {} }).table = { date: s.date, points };
  delete s.season.fame.due;
}
/**
 * 自校の試合のあとに呼ぶ。最後の1球の映像の前なので、よその大会の計算が残っているとき（アプリを開き直したあと）は、
 * ここでは計算せず印だけを付ける。印は、裏の計算が済んだとき（ui/fameKeeper.ts）か、次に日程を進めたときに消える
 */
export function refreshFameSoon(s: GameState): void {
  if (!s.season) return;
  if (cupsToDraft(s, 0).length) (s.season.fame ??= { years: {} }).due = true;
  else refreshFame(s);
}

/**
 * 日付が1日進むたびに、その日付で呼ぶ。9月1日は、点を3分の1にする前に、終わった大会をすべて数える。
 * 4月1日には、交代した監督のうち、交代の前にTOP100に入っていた人を返す
 */
export function turnFameDay(s: GameState, date: GameDate): CoachChange[] {
  if (!s.season || date.day !== 1 || (date.month !== 4 && date.month !== 9)) return [];
  const w: GameState = { ...s, date: date.month === 9 ? addDays(date, -1) : date };
  keepFame(w);
  countCups(w);
  if (date.month === 9) return [];
  const { year } = date;
  return placesOf(pointsOf(w, year, year - 1)).filter((r) => r.place <= FAME_TOP && replaced(w, r.id, year, year)).map((r) => ({ schoolId: r.id, place: r.place, points: r.points }));
}

export interface FamePlace { id: string; place: number; points: number }
/** ランキングに載る監督を、高い順に並べる。同じ点は、同じ順位 */
function placesOf(points: Readonly<Record<string, number>>, within: (id: string) => boolean = () => true): FamePlace[] {
  const list = Object.entries(points).filter(([id, n]) => n >= FAME_RANKED && within(id)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  let place = 0;
  return list.map(([id, n], i) => {
    if (!i || n !== list[i - 1][1]) place = i + 1;
    return { id, place, points: n };
  });
}
/** 全国（prefecture を渡すと、その県）の、今日までの順位。まだ作っていなければ null。見るだけで、計算も書きこみもしない */
export function fameRanking(s: GameState, prefecture: string | null = null): { table: FameTable; rows: FamePlace[] } | null {
  const table = s.season?.fame?.table;
  if (!table) return null;
  const from = (id: string) => (id === s.school.id ? s.school : findSchool(id))?.prefecture;
  return { table, rows: placesOf(table.points, (id) => (prefecture ? from(id) === prefecture : from(id) !== undefined)) };
}
