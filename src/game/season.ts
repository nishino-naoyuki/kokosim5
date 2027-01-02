import { onIntakeChange } from '../core/newcomers';
import { onSchoolEdit } from '../core/schoolEdits';
import { START_YEAR, addDays, dateKey, toUtc, type GameDate } from '../core/calendar';
import { drawApart, drawLateSeeds, drawTwoDistricts, drawZones, leagueOf, leagueTable, redrawBlocks, separateZones, standings, type Entrant } from '../core/cupDraw';
import { famePoints, fameYearOf, fameYearOfCup, isBeforeChange, type FameCup } from '../core/fame';
import type { Term } from '../core/opponents';
import { schoolYearOf } from '../core/opponents';
import type { Outing } from '../core/pitcherRest';
import { Rng } from '../core/rng';
import { findSchool, PREFECTURES, schoolsOf, type SchoolEntry } from '../core/schools';
import { bracketOf, champion, generateBracket, nextPowerOfTwo, roundLabel, type Bracket, type TournamentTeam } from '../core/tournament';
import { playBracket, type OwnGame, type SimTournament, type TournamentSquad } from '../core/tournamentSim';
import { autumnDates, autumnRegion, AUTUMN_BEFORE_ZONES, berths, CUP_FORMATS, hostOf, jinguDates, KINKI_DECIDER, REGION_NAMES, regionPrefs, REGIONS, sameWeekday, springRegion, type AutumnFormat, type Region } from '../data/cupFormats';
import { AUTUMN_ZONES, SUMMER_ZONES, zoneOf } from '../data/cupZones';
import { ownSquad, pack, pathOf, summerAreas, summerOf, unpack, type Qualifier, type OwnMatch } from './qualifier';
import { cupMonths, cupPlainThrows, cupTraits } from './cupMonths';
import { moundDays } from './mound';
import { ownNote, type OwnNote } from './ownNote';
import type { GameState } from './state';
import { seasonStrength } from './strength';

/**
 * 夏のほかの大会：春季（県→地区）、秋季（県→地区）、明治神宮大会、春の選抜大会。
 *
 * 夏と同じく、保存するのは「自校のいる組の枠」と「自校が戦った試合」だけ。ほかの試合は、ゲームの種から毎回同じ結果を計算する。
 * 前の大会の上位校がシードになるので、終わった大会の上位校だけは短く残しておき、何年分もさかのぼって計算しなくて済むようにする。
 */
export const SEASON_KINDS = ['SPRING', 'SPRING_AREA', 'AUTUMN', 'AUTUMN_AREA', 'JINGU', 'SENBATSU'] as const;
export type SeasonKind = (typeof SEASON_KINDS)[number];
export const isSeasonKind = (k: string): k is SeasonKind => (SEASON_KINDS as readonly string[]).includes(k);

type StageId = 'PRE' | 'REV' | 'MAIN' | 'THIRD' | 'DECIDER';

/** 自校が出る大会の、保存する形 */
export interface SeasonCupState {
  /** 年度（4月8日から翌年4月7日まで）。選抜は、前の秋と同じ年度 */
  year: number;
  /** 日程の版。省かれていれば、秋の地区大会が全国で同じ日に行われていたころのセーブなので、その日程のまま続ける */
  v?: 2;
  /** 予選の方式の版。省かれていれば、予選に地区割りがなかったころのセーブなので、前の方式のまま続ける */
  format?: 2;
  /** 段階 → 自校のいる組の番号・枠・終わった試合 */
  stages: Partial<Record<StageId, { group: number; slots: string[]; league?: true; games: Record<string, OwnGame>; /** 組み合わせが決まった日の自校（大会ガイド用） */ note?: OwnNote }>>;
}

export interface SeasonState {
  /** この年度から、春季大会を行う */
  since: number;
  cups: Partial<Record<SeasonKind, SeasonCupState>>;
  /** 終わった大会の上位校。`種類/年度/県や地区` → 学校IDを強い順に */
  tops: Record<string, string>;
  /** 監督の名声度（game/fame.ts）。この機能より前のセーブには無い */
  fame?: FameBook;
  /** 選抜の出場校 */
  senbatsu?: { year: number; ids: string[]; own: boolean };
}

/**
 * 名声度の控え。学校IDで持ち、点はその大会を戦った監督のものになる。
 * 4月1日の交代より前の大会（fall）と後の大会（points）を分けておき、交代した学校では carry と fall を数えない（game/fame.ts の fameOf）。
 * 大会の点は遅れて入ることがあるので、点を消すのではなく、数えるときに分ける
 */
export interface FameBook {
  /** year の年度の始まり（9月1日）に、前の年度から持ちこした点 */
  carry?: { year: number; points: Record<string, number> };
  /** 名声度の年度 → 数え終えた大会（`種類/年度/県や地区`）と、全校の点。own は自校の大会ごとの点。fall のない年は、監督が交代する前の版で数えた年 */
  years: Record<number, FameYear>;
  /** 今日までの全国の名声度。ランキングは、ここから出す */
  table?: FameTable;
  /** 自校の試合のあと、table をまだ作り直していない印（game/fame.ts の refreshFameSoon） */
  due?: true;
}
export interface FameYear {
  cups: string[];
  points: Record<string, number>;
  fall?: Record<string, number>;
  own: Record<string, number>;
}
/** その日までに終わった試合の分の、全国の名声度（0点は省く） */
export interface FameTable {
  date: GameDate;
  points: Record<string, number>;
}

export type SeasonWorld = Pick<GameState, 'worldSeed' | 'date' | 'school' | 'roster' | 'lastGraduates' | 'lineup' | 'qualifier' | 'koshien' | 'season' | 'startYear' | 'moundSince' | 'growthSince'> & Partial<Pick<GameState, 'oldTraitsUntil' | 'formsSince'>>;

// ---------------------------------------------------------------------------
// 日程
// ---------------------------------------------------------------------------
const day = (year: number, month: number, d: number): GameDate => ({ year, month, day: d });
/** [抽選の日, 開幕の日, 決勝までに使える日数]。秋の地区大会と神宮大会は、前の版のセーブを続けるときだけ使う（今の日程は datesOf） */
const CALENDAR: Record<SeasonKind, (y: number) => { draw: GameDate; open: GameDate; span: number }> = {
  SPRING: (y) => ({ draw: day(y, 4, 30), open: day(y, 5, 3), span: 14 }),
  SPRING_AREA: (y) => ({ draw: day(y, 5, 20), open: day(y, 5, 23), span: 8 }),
  AUTUMN: (y) => ({ draw: day(y, 9, 3), open: day(y, 9, 5), span: 24 }),
  AUTUMN_AREA: (y) => ({ draw: day(y, 10, 13), open: day(y, 10, 17), span: 10 }),
  JINGU: (y) => ({ draw: day(y, 11, 10), open: day(y, 11, 15), span: 6 }),
  SENBATSU: (y) => ({ draw: day(y + 1, 3, 12), open: day(y + 1, 3, 19), span: 12 }),
};
/** 近畿の、3位どうしの出場校決定戦 */
const DECIDER = { draw: '10/8', play: '10/10' };
const reached = (now: GameDate, d: GameDate): boolean => toUtc(now) >= toUtc(d);

/** 秋の地区大会と神宮大会は、地区ごとに日が決まっている。それ以外と、前の版のセーブは null */
const datesOf = (kind: SeasonKind, year: number, area: string, old = false): { draw: GameDate; days: GameDate[] } | null =>
  old ? null
    : kind === 'AUTUMN_AREA' ? autumnDates(area as Region, year)
    : kind === 'JINGU' ? jinguDates(year)
    : null;
/** 組み合わせの決まる日。area は、秋の地区大会だけで使う */
export const drawDay = (kind: SeasonKind, year: number, area: string, decider = false, old = false): GameDate =>
  decider ? sameWeekday(year, DECIDER.draw) : (datesOf(kind, year, area, old) ?? CALENDAR[kind](year)).draw;

/** 全部で n 回の試合日。1日以上あけて、使える日数の中に並べる */
function matchDays(kind: SeasonKind, year: number, n: number, area = '', old = false): GameDate[] {
  const fixed = datesOf(kind, year, area, old);
  if (fixed) return fixed.days.slice(-n);
  const { open, span } = CALENDAR[kind](year);
  const gap = Math.max(2, Math.min(3, Math.floor(span / Math.max(1, n - 1))));
  return Array.from({ length: n }, (_, i) => addDays(open, i * gap));
}

// ---------------------------------------------------------------------------
// 大会の計算
// ---------------------------------------------------------------------------
export interface CupGroup {
  label: string;
  dates: GameDate[];
  sim: SimTournament;
  school: (id: string) => SchoolEntry | undefined;
  /** 全試合が終わったか */
  done: boolean;
}
export interface CupStage {
  id: StageId;
  label: string;
  groups: CupGroup[];
  done: boolean;
}
export interface CupRun {
  kind: SeasonKind;
  /** 県名か地区名。全国大会は '' */
  area: string;
  year: number;
  title: string;
  stages: CupStage[];
  /** これから行う段階も含めた日程 */
  plan: { id: StageId; label: string; dates: GameDate[] }[];
  done: boolean;
  /** 終わったあとの順位（学校ID）。予選だけの大会では、勝ち抜いた学校 */
  order: string[];
  /** 地区大会の開催県 */
  host?: string;
  /** 地区大会に出た学校の、県での順位。県の順位のない北海道と東京には付けない */
  places?: ReadonlyMap<string, number>;
}

export function seasonTitle(kind: SeasonKind, area: string): string {
  if (kind === 'JINGU') return '明治神宮大会';
  if (kind === 'SENBATSU') return '春のセンバツ';
  const s = kind.startsWith('SPRING') ? '春季' : '秋季';
  if (kind.endsWith('AREA')) return `${s}${area === '東京' ? '東京都' : area}大会`;
  return area === '北海道' ? `${s}北海道大会 支部予選` : area === '東京都' && s === '秋季' ? '秋季東京都大会 一次予選' : `${s}${area}大会`;
}
export const isNational = (kind: string): boolean => kind === 'KOSHIEN' || kind === 'JINGU' || kind === 'SENBATSU';
/** 大会の回数。ゲームを始めた年度の明治神宮大会と、その翌春の選抜が第1回。year は年度 */
export const seasonNumber = (kind: SeasonKind, year: number): number | null => (kind === 'JINGU' || kind === 'SENBATSU' ? year - START_YEAR + 1 : null);

const termFor = (kind: SeasonKind): Term => (kind.startsWith('SPRING') ? 'SUMMER' : 'AUTUMN');
const homeOf = (w: SeasonWorld, kind: SeasonKind): string => {
  const p = w.school.prefecture;
  return kind === 'SPRING' || kind === 'AUTUMN' ? p : kind === 'SPRING_AREA' ? springRegion(p) : kind === 'AUTUMN_AREA' ? autumnRegion(p) : '';
};
const stateOf = (w: SeasonWorld, kind: SeasonKind, year: number): SeasonCupState | undefined => {
  const c = w.season?.cups[kind];
  return c?.year === year ? c : undefined;
};
const schoolIn = (w: SeasonWorld, id: string): SchoolEntry | undefined => (id === w.school.id ? w.school : findSchool(id));
export const springHeld = (w: Pick<SeasonWorld, 'season'>, year: number): boolean => !!w.season && w.season.since <= year;

type TopKind = SeasonKind | 'SUMMER';
const TOPS_KEPT = 16;

/**
 * 終わった大会の上位校（強い順の学校ID）。まだ終わっていないか、行っていない大会なら null。
 * area は、春と秋は県名、夏は大会の単位（summerAreas の id）、地区大会は地区名
 */
export function topsOf(w: SeasonWorld, kind: TopKind, area: string, year: number): string[] | null {
  if (!w.season || year < w.startYear || (kind.startsWith('SPRING') && !springHeld(w, year))) return null;
  const key = `${kind}/${year}/${area}`;
  const kept = w.season.tops[key];
  if (kept) return kept.split(',');
  let order: string[];
  if (kind === 'SUMMER') {
    const run = summerOf(w, summerAreas(area.split('/')[0]).find((a) => a.id === area)!, year);
    order = run ? standings(run.bracket).map((t) => t.id) : [];
    if (run && !missed(w, kind, area, year)) noteFame(w, kind, area, year, [{ main: true, sim: run }]);
  } else {
    const run = runCup(w, kind, area, year);
    order = run?.order ?? [];
    if (run?.done && !missed(w, kind, area, year)) noteFame(w, kind, area, year, fameStages(run));
    // 予選だけの都道は、本大会の順位を県の順位にする
    if (order.length && kind !== 'SPRING_AREA' && kind !== 'AUTUMN_AREA' && isPreOnly(kind, area)) return topsOf(w, `${kind}_AREA` as SeasonKind, homeRegion(kind, area), year);
  }
  if (!order.length) return null;
  const top = order.slice(0, TOPS_KEPT);
  // 自校が出そびれた年の地元の大会は、日付によって変わりうるので残さない
  if (!missed(w, kind, area, year)) w.season.tops[key] = top.join();
  return top;
}
const homeRegion = (kind: SeasonKind, pref: string): Region => (kind === 'SPRING' ? springRegion(pref) : autumnRegion(pref));
/** 予選だけで県の大会が終わるか（本大会にあたるものは、地区大会） */
export const isPreOnly = (kind: SeasonKind, area: string): boolean => (kind === 'AUTUMN' ? !!CUP_FORMATS[area]?.autumn.preOnly : kind === 'SPRING' && area === '北海道');
/** 開幕の日 */
export const openDay = (kind: SeasonKind, year: number, area = '', old = false): GameDate => datesOf(kind, year, area, old)?.days[0] ?? CALENDAR[kind](year).open;

const missed = (w: SeasonWorld, kind: TopKind, area: string, year: number): boolean =>
  area.split('/')[0] === w.school.prefecture && (kind === 'SUMMER' ? w.qualifier?.year !== year : kind !== 'SPRING_AREA' && kind !== 'AUTUMN_AREA' && !stateOf(w, kind, year));

/**
 * 終わった大会の点を、名声度の控えに足す。同じ大会は1度しか数えない。
 * 全国の大会はどれも、シードや出場校を決めるために1度は計算するので、そのついでに残す。あとから全部を計算し直さずに済む
 */
export const noteFame = (w: SeasonWorld, kind: FameCup, area: string, year: number, stages: readonly { main: boolean; sim: Pick<SimTournament, 'bracket'> }[]): void =>
  notePoints(w, kind, area, year, () => famePoints(kind, stages, fameAsPref(kind, area)));
/** points は、まだ数えていないときだけ呼ぶ */
export function notePoints(w: SeasonWorld, kind: FameCup, area: string, year: number, points: () => Iterable<readonly [id: string, points: number]>): void {
  const at = fameYearOfCup(kind, year);
  // 秋の計算が夏の大会までさかのぼっても、もう締めた年度には足さない
  if (!w.season || at < Math.max(fameYearOf(w.date), w.season.fame?.carry?.year ?? 0)) return;
  const book = ((w.season.fame ??= { years: {} }).years[at] ??= { cups: [], points: {}, own: {} });
  const key = `${kind}/${year}/${area}`;
  if (book.cups.includes(key)) return;
  book.cups.push(key);
  const to = isBeforeChange(kind) ? (book.fall ??= {}) : book.points;
  for (const [id, n] of points()) {
    to[id] = (to[id] ?? 0) + n;
    if (id === w.school.id) book.own[key] = n;
  }
}
/** 県大会の本戦がない都道の本大会か（東京の秋と、北海道の春と秋） */
export const fameAsPref = (kind: FameCup, area: string): boolean =>
  (kind === 'AUTUMN_AREA' && REGIONS[area as Region].prefs.some((p) => isPreOnly('AUTUMN', p))) || (kind === 'SPRING_AREA' && area === '北海道');
export const fameStages = (run: CupRun): { main: boolean; sim: SimTournament }[] => run.stages.flatMap((s) => s.groups.map((g) => ({ main: s.id === 'MAIN', sim: g.sim })));

/** 学校を、前の大会の上位、次に戦力の順に並べる */
function ranked(w: SeasonWorld, schools: readonly SchoolEntry[], tops: readonly string[], schoolYear: number, term: Term): SchoolEntry[] {
  const at = new Map(tops.map((id, i) => [id, i]));
  const total = (s: SchoolEntry) => seasonStrength(w.worldSeed, s, { schoolYear, term }).total;
  return schools.map((s) => ({ s, p: at.get(s.id) ?? 999, t: total(s) })).sort((a, b) => a.p - b.p || b.t - a.t || a.s.id.localeCompare(b.s.id)).map((x) => x.s);
}

/** 夏の県大会の順位。北海道と東京は、2つの大会の上位を交互に並べる */
function summerTops(w: SeasonWorld, prefecture: string, year: number): string[] {
  const lists = summerAreas(prefecture).map((a) => topsOf(w, 'SUMMER', a.id, year) ?? []);
  return Array.from({ length: TOPS_KEPT }, (_, i) => lists.flatMap((l) => l[i] ?? [])).flat();
}

const team = (s: SchoolEntry, seed?: number): TournamentTeam => ({ id: s.id, name: s.name, seed });
const teamsWithSeeds = (list: readonly SchoolEntry[], seeds: number): TournamentTeam[] => {
  const n = Math.min(seeds, Math.floor(list.length / 4));
  return list.map((s, i) => team(s, i < n ? i + 1 : undefined));
};

/**
 * 夏の組み合わせ。春の上位が、夏の県大会のシードになる。春季大会を行っていない年は、戦力の順で決める。
 * 地区の中で戦う回や、途中の抽選のやり直しなど、県ごとの方式は CUP_FORMATS の summer に書く
 */
export function drawSummer(w: SeasonWorld, prefecture: string, schools: readonly SchoolEntry[], year: number, seed: string): Bracket {
  const tops = (springHeld(w, year) && topsOf(w, 'SPRING', prefecture, year)) || [];
  const f = CUP_FORMATS[prefecture].summer;
  const list = ranked(w, schools, tops, year, 'SUMMER');
  const areas = summerAreas(prefecture).length;
  // 東京は、春の上位校を2つの大会に分ける
  const own = areas < 2 ? f.seeds : tops.length ? tops.slice(0, f.seeds).filter((id) => schools.some((s) => s.id === id)).length : f.seeds / areas;
  const n = Math.min(own, Math.floor(list.length / 4));
  const rng = new Rng(seed).fork('draw');
  const teams = list.map((s) => team(s));
  const table = SUMMER_ZONES[prefecture];
  const byId = new Map(list.map((s) => [s.id, s]));
  const zone = (t: TournamentTeam) => zoneOf(table, byId.get(t.id)!);

  if (f.apart) {
    // 自分で作った高校など、地区の分からない学校は、あとの地区に入れる
    const first = PREFECTURES.find((p) => p.name === prefecture)!.districts[0];
    const side = (yes: boolean) => list.filter((s) => (s.district === first) === yes).map((s) => team(s));
    const drawn = drawTwoDistricts(side(true), side(false), rng.fork('apart'));
    if (drawn) return drawn;
  }
  if (f.zones && !wholeDraw(prefecture, year)) {
    const { rounds, pods } = f.zones;
    const drawn = drawZones(teams, zone, Object.entries(pods), rounds, n, !!f.redraw || !n, rng.fork('zones'));
    if (drawn) {
      // ブロックの名前は、表の並びと関係なく付ける。並び順だと、抽選の前に次の相手が分かってしまう
      const names = new Map(Object.keys(pods).map((z) => [z, rng.shuffle(drawn.zones.filter((x) => x === z).map((_, i) => groupName(i)))]));
      const labels = drawn.zones.map((z) => `${z}${names.get(z)!.pop()}`);
      return { ...drawn.bracket, zoned: { rounds }, ...(f.redraw ? { redraw: { from: redrawRounds(drawn.bracket, f.redraw), labels } } : {}) };
    }
  }
  const late = f.from && (!f.fromIn || schools.some((s) => s.district === f.fromIn));
  const base = (late && drawLateSeeds(teams, n, f.from!, rng)) || generateBracket(teamsWithSeeds(list, f.second ? n + f.second : n), rng);
  if (f.redraw) {
    const { bracket, order } = redrawBlocks(base, f.redraw[0], prefecture === '兵庫県', rng.fork('redraw'));
    return { ...bracket, redraw: { from: redrawRounds(bracket, f.redraw), labels: order.map(groupName) } };
  }
  return f.avoid ? separateZones(base, zone, f.avoid, rng.fork('avoid')) : base;
}
/** その年は、県を地区に分けずに抽選するか（新潟は3年に1度） */
export const wholeDraw = (prefecture: string, year: number): boolean => {
  const every = CUP_FORMATS[prefecture].summer.zones?.wholeEvery;
  return !!every && (year - 2026) % every === 0;
};
/** 残りの校数で書いた回を、0始まりの回に直す */
const redrawRounds = (b: Bracket, left: readonly number[]): number[] => left.map((n) => b.rounds - Math.log2(n));

/** 重い計算の控え。古いものから捨てる */
const runs = new Map<string, CupRun>();
const RUNS_KEPT = 14;
onSchoolEdit(() => runs.clear());
onIntakeChange(() => runs.clear());

/** ある大会を、今日までに終わった分だけ行う。まだ組み合わせが決まらない（出場校がそろわない）ときは null */
export function runCup(w: SeasonWorld, kind: SeasonKind, area: string, year = schoolYearOf(w.date)): CupRun | null {
  if (!w.season || year < w.startYear || (kind.startsWith('SPRING') && !springHeld(w, year))) return null;
  const mine = area === homeOf(w, kind) ? stateOf(w, kind, year) : undefined;
  const old = !!mine && !mine.v;
  if (!reached(w.date, drawDay(kind, year, area, kind === 'AUTUMN_AREA' && area === '近畿', old))) return null;
  const games = Object.entries(mine?.stages ?? {}).map(([k, v]) => `${k}${v!.group}:${Object.entries(v!.games).map(([m, o]) => `${m}=${o.game.scoreA}-${o.game.scoreB}`).join()}`);
  const last = addDays(openDay(kind, year, area, old), 40);
  const key = [w.worldSeed, w.school.id, w.startYear, w.season.since, kind, area, year, reached(w.date, last) ? 'END' : dateKey(w.date), !!mine, cupTraits(w, kind, year), cupPlainThrows(w, openDay(kind, year, area, old)), ...games].join('/');
  let run = runs.get(key);
  if (run) runs.delete(key);
  else {
    const made = build(w, kind, area, year, mine);
    if (!made) return null;
    run = made;
    if (runs.size >= RUNS_KEPT) runs.delete(runs.keys().next().value!);
  }
  runs.set(key, run);
  return run;
}

interface Draw {
  label: string;
  bracket: Bracket;
  schools: readonly SchoolEntry[];
}

function build(w: SeasonWorld, kind: SeasonKind, area: string, year: number, mine: SeasonCupState | undefined): CupRun | null {
  const world = { worldSeed: w.worldSeed, schoolYear: year, term: termFor(kind), months: cupMonths(w, openDay(kind, year, area, !!mine && !mine.v)), oldTraits: cupTraits(w, kind, year), plainThrows: cupPlainThrows(w, openDay(kind, year, area, !!mine && !mine.v)), squads: new Map<string, TournamentSquad>(), mound: new Map<string, Outing[]>() };
  const seedOf = (stage: string, group: number) => `cup/${w.worldSeed}/${year}/${kind}/${area}/${stage}/${group}`;
  const run: CupRun = { kind, area, year, title: seasonTitle(kind, area), stages: [], plan: [], done: false, order: [] };

  /** 1つの段階を、日程に沿って行う。draws は、出場校がそろったときだけ呼ぶ */
  const play = (id: StageId, draws: Draw[]): CupStage => {
    const { label, dates } = run.plan.find((p) => p.id === id)!;
    const saved = mine?.stages[id];
    const groups = draws.map((d, i): CupGroup => {
      const own = saved?.group === i ? saved : undefined;
      const entries = own?.slots.map((s) => unpack(s, w.school));
      const bracket = entries ? (own!.league ? leagueOf(entries.map((e) => e!.team)) : bracketOf(entries.map((e) => e?.team ?? null))) : d.bracket;
      const schools = entries ? entries.flatMap((e) => (e ? [e.school] : [])) : [...d.schools];
      const days = dates.slice(-bracket.rounds);
      const sim = playBracket(bracket, schools, seedOf(id, i), world, {
        rounds: days.filter((x) => reached(w.date, x)).length,
        days: moundDays(w, days),
        mercy: kind !== 'SENBATSU',
        koshien: kind === 'SENBATSU',
        // 自校がいる組は、実際に戦った結果だけを使う
        own: own ? { schoolId: w.school.id, games: new Map(Object.entries(own.games)) } : undefined,
      });
      const byId = new Map(schools.map((s) => [s.id, s]));
      return { label: d.label, dates: days, sim, school: (x) => byId.get(x), done: sim.played === bracket.rounds };
    });
    const stage = { id, label, groups, done: groups.every((g) => g.done) };
    run.stages.push(stage);
    return stage;
  };

  const old = !!mine && !mine.v;
  const spring = kind.startsWith('SPRING');
  const rng = new Rng(seedOf('draw', 0));
  const resolve = (ids: readonly string[]) => ids.flatMap((id) => schoolIn(w, id) ?? []);

  if (kind === 'SPRING' || kind === 'AUTUMN') {
    // --- 県の大会 ---
    const joined = !!mine;
    let pool = schoolsOf(area).filter((s) => s.id !== w.school.id);
    if (area === w.school.prefecture && joined) pool = [...pool, w.school];
    const now = (mine && !mine.format && AUTUMN_BEFORE_ZONES[area]) || CUP_FORMATS[area].autumn;
    const f: AutumnFormat = !spring || area === '北海道' ? now
      : { type: 'ALL', seeds: CUP_FORMATS[area].summer.seeds >= 16 ? 16 : 8, ok: false, note: '' };
    // 夏の上位は秋の、秋の上位は翌年の春のシードになる
    const tops = spring ? topsOf(w, 'AUTUMN', area, year - 1) ?? [] : summerTops(w, area, year);
    const list = ranked(w, pool, tops, year, world.term);
    const exempt = list.slice(0, f.exempt ?? 0);
    const rest = f.type === 'ALL' ? [] : splitGroups(list.slice(exempt.length), f, area, rng.fork('pre'));
    const take = f.take ?? 2;
    const mainSize = f.preOnly ? 0 : f.type === 'BLOCK' ? exempt.length + f.blocks! + (f.revive ?? 0) : f.type === 'LEAGUE' ? exempt.length + f.blocks! * take + (f.revive ?? 0) : pool.length;
    const preRounds = Math.max(0, ...rest.map(({ list: g }) => (f.type === 'LEAGUE' ? g.length - 1 + (g.length % 2) : Math.log2(nextPowerOfTwo(g.length)))));
    const mainRounds = mainSize ? Math.log2(nextPowerOfTwo(mainSize)) : 0;
    const days = matchDays(kind, year, preRounds + (f.revive ? 1 : 0) + mainRounds);
    const need = Math.max(berths(area, year, spring), 0);
    // 3校以上が地区大会に出る県と、3位に出場校決定戦がある県は、3位決定戦を行う
    const third = !f.preOnly && (need >= 3 || (!spring && KINKI_DECIDER.includes(area)));
    if (preRounds) run.plan.push({ id: 'PRE', label: f.type === 'SEEDING' ? 'シード決定戦' : '予選', dates: days.slice(0, preRounds) });
    if (f.revive) run.plan.push({ id: 'REV', label: f.take === 1 ? '代表決定戦' : '敗者復活戦', dates: days.slice(preRounds, preRounds + 1) });
    if (mainRounds) run.plan.push({ id: 'MAIN', label: preRounds ? '県大会'.replace('県', /[都府]$/.test(area) ? area.slice(-1) : '県') : '本戦', dates: days.slice(-mainRounds) });
    if (third) run.plan.push({ id: 'THIRD', label: '3位決定戦', dates: days.slice(-1) });

    let field = list;
    let seeds = f.seeds;
    if (rest.length) {
      const league = f.type === 'LEAGUE';
      const pre = play('PRE', rest.map(({ zone, name, list: g }, i) => ({
        label: `${zone && `${zone} `}${name}${league ? '組' : 'ブロック'}`, schools: g,
        bracket: league ? leagueOf(g.map((s) => team(s))) : generateBracket(g.map((s, k) => team(s, k === 0 && g.length > 2 ? 1 : undefined)), rng.fork(`pre/${i}`)),
      })));
      if (!pre.done) return run;
      const winners = resolve(pre.groups.flatMap((g) => (league ? leagueTable(g.sim).slice(0, take).map((r) => r.team.id) : [champion(g.sim.bracket)!.id])));
      const place = new Map(list.map((s, i) => [s.id, i]));
      winners.sort((a, b) => place.get(a.id)! - place.get(b.id)!);
      if (f.preOnly) {
        run.done = true;
        run.order = winners.map((s) => s.id);
        return run;
      }
      let revived: SchoolEntry[] = [];
      if (f.revive) {
        // 地区ごとに、各ブロックで勝ち残った順（リーグ戦は順位の順）に、2校ずつの組を作る
        const pairs = Object.entries(f.zones ?? { '': [0, f.revive] as const }).flatMap(([zone, [, n]]) => {
          const losers = pre.groups.filter((_, i) => rest[i].zone === zone).map((g) => (league ? leagueTable(g.sim).slice(take).map((r) => r.team.id) : standings(g.sim.bracket).slice(1).map((t) => t.id)));
          const line = Array.from({ length: Math.max(...losers.map((l) => l.length)) }, (_, i) => losers.flatMap((l) => l[i] ?? [])).flat().slice(0, n * 2);
          return Array.from({ length: n }, (_, i) => ({ label: `${zone && `${zone} `}第${i + 1}代表決定戦`, schools: resolve([line[i], line[2 * n - 1 - i]].filter(Boolean)) })).filter((p) => p.schools.length);
        });
        const rev = play('REV', pairs.map(({ label, schools: p }) => ({ label, schools: p, bracket: bracketOf([team(p[0]), p[1] ? team(p[1]) : null]) })));
        if (!rev.done) return run;
        revived = resolve(rev.groups.map((g) => champion(g.sim.bracket)!.id));
      }
      if (f.type === 'SEEDING') {
        const top = new Set([...exempt, ...winners].map((s) => s.id));
        field = [...exempt, ...winners, ...list.filter((s) => !top.has(s.id))];
      } else field = [...exempt, ...winners, ...revived];
      seeds = Math.min(seeds, exempt.length + winners.length);
    }
    const main = play('MAIN', [{ label: '', schools: field, bracket: generateBracket(teamsWithSeeds(field, seeds), rng.fork('main')) }]);
    finish(main, third);
    return run;
  }

  if (kind === 'SPRING_AREA' || kind === 'AUTUMN_AREA') {
    // --- 地区大会 ---
    const region = area as Region;
    const from: SeasonKind = spring ? 'SPRING' : 'AUTUMN';
    const prefs = regionPrefs(region, spring);
    if (spring && !REGIONS[region].spring) return null;
    const host = hostOf(region, year, spring);
    const places = new Map<string, number>();
    run.host = host;
    if (!isPreOnly(spring ? 'SPRING' : 'AUTUMN', prefs[0])) run.places = places;
    const entrants: (Entrant & { school: SchoolEntry })[] = [];
    const enter = (s: SchoolEntry, place: number) => places.set(s.id, place) && entrants.push({ team: team(s), from: prefs.length > 1 ? s.prefecture : s.id, place: place === 1 && s.prefecture === host ? 0 : place, school: s });
    const decide: SchoolEntry[] = [];
    for (const p of prefs) {
      const order = isPreOnly(from, p) ? runCup(w, from, p, year)?.order : topsOf(w, from, p, year);
      if (!order?.length) return null;
      const list = resolve(order);
      list.slice(0, berths(p, year, spring)).forEach((s, i) => enter(s, isPreOnly(from, p) ? 1 : i + 1));
      if (!spring && KINKI_DECIDER.includes(p) && list[2]) decide.push(list[2]);
    }
    const total = entrants.length + decide.length / 2;
    const rounds = Math.log2(nextPowerOfTwo(total));
    if (decide.length) run.plan.push({ id: 'DECIDER', label: '出場校決定戦', dates: [sameWeekday(year, DECIDER.play)] });
    run.plan.push({ id: 'MAIN', label: '本大会', dates: matchDays(kind, year, rounds, area, old) });
    if (decide.length) {
      const order = rng.shuffle(decide);
      const pairs = [order.slice(0, 2), order.slice(2, 4)];
      const stage = play('DECIDER', pairs.map((p, i) => ({ label: `第${i + 1}試合`, schools: p, bracket: bracketOf([team(p[0]), team(p[1])]) })));
      if (!stage.done || !reached(w.date, drawDay(kind, year, area, false, old))) return run;
      for (const s of resolve(stage.groups.map((g) => champion(g.sim.bracket)!.id))) enter(s, 3);
    }
    const schools = entrants.map((e) => e.school);
    // 東京の本大会は、夏の東西の8強（16校）を離して置き、全校が1回戦から戦う
    const bracket = region === '東京'
      ? generateBracket(teamsWithSeeds(ranked(w, schools, summerTops(w, '東京都', year), year, world.term), 16), rng.fork('main'))
      // 北信越と中国は、開催県が4校。県の1位は、3位か4位と初戦を戦う
      : drawApart(entrants, rng.fork('main'), !spring && REGIONS[region].autumn[1] === 4);
    finish(play('MAIN', [{ label: '', schools, bracket }]), false);
    return run;
  }

  // --- 全国大会 ---
  let entrants: Entrant[];
  let schools: SchoolEntry[];
  if (kind === 'JINGU') {
    const list = REGION_NAMES.map((r) => ({ r, id: topsOf(w, 'AUTUMN_AREA', r, year)?.[0] }));
    if (list.some((x) => !x.id)) return null;
    schools = resolve(list.map((x) => x.id!));
    entrants = schools.map((s) => ({ team: team(s), from: s.id, place: 1 }));
  } else {
    const picked = senbatsuField(w, year);
    if (!picked) return null;
    schools = resolve(picked);
    entrants = schools.map((s) => ({ team: team(s), from: s.prefecture, place: 1, region: autumnRegion(s.prefecture) }));
  }
  const bracket = drawApart(entrants, rng.fork('main'));
  run.plan.push({ id: 'MAIN', label: '本大会', dates: matchDays(kind, year, bracket.rounds, area, old) });
  finish(play('MAIN', [{ label: '', schools, bracket }]), false);
  return run;

  /** 決勝（と3位決定戦）まで終わったら、順位をつける */
  function finish(main: CupStage, third: boolean): void {
    const b = main.groups[0].sim.bracket;
    let order: string[] | null = null;
    if (third && main.groups[0].sim.played >= b.rounds - 1) {
      const pair = resolve(b.matches[b.rounds - 2].map((m) => (m.winner!.id === m.a!.id ? m.b! : m.a!).id));
      const stage = play('THIRD', [{ label: '', schools: pair, bracket: bracketOf(pair.map((s) => team(s))) }]);
      if (stage.done) order = standings(stage.groups[0].sim.bracket).map((t) => t.id);
    }
    if (!main.done || (third && !order)) return;
    run.done = true;
    const list = standings(b).map((t) => t.id);
    run.order = order ? [...list.slice(0, 2), ...order, ...list.slice(4)] : list;
  }
}

const groupName = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : `${String.fromCharCode(64 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`);

interface PreGroup {
  /** 予選の地区。地区に分かれない県では '' */
  zone: string;
  name: string;
  list: SchoolEntry[];
}

/** 予選の組分け。上位校を各組の頭に置き、残りは抽選で、数がそろうように分ける */
function splitGroups(list: readonly SchoolEntry[], f: AutumnFormat, area: string, rng: Rng): PreGroup[] {
  const cut = (part: readonly SchoolEntry[], n: number, r: Rng): SchoolEntry[][] => {
    const groups = part.slice(0, n).map((s) => [s]);
    const order = r.shuffle(groups.map((_, i) => i));
    r.shuffle(part.slice(n)).forEach((s, i) => groups[order[i % n]].push(s));
    return groups;
  };
  if (f.zones) {
    const table = AUTUMN_ZONES[area];
    return Object.entries(f.zones).flatMap(([zone, [n]]) => cut(list.filter((s) => zoneOf(table, s) === zone), n, rng.fork(zone)).map((l, i) => ({ zone, name: groupName(i), list: l })));
  }
  if (f.split) {
    const { districts } = PREFECTURES.find((p) => p.name === area)!;
    return districts.flatMap((d, i) => cut(list.filter((s) => s.district === d), f.split![i], rng.fork(d))).map((l, i) => ({ zone: '', name: groupName(i), list: l }));
  }
  return cut(list, f.blocks!, rng).map((l, i) => ({ zone: '', name: groupName(i), list: l }));
}

// ---------------------------------------------------------------------------
// 選抜の選考
// ---------------------------------------------------------------------------
/** 選考委員会の日 */
export const selectionDay = (year: number): GameDate => day(year + 1, 1, 25);

/**
 * 春の選抜の32校。秋の地区大会の順位から地区ごとの一般枠、明治神宮大会で優勝した地区にもう1校、
 * 県大会の上位にいる公立校から21世紀枠2校を選ぶ。関東と東京は、合わせて6校
 */
export function senbatsuField(w: SeasonWorld, year: number): string[] | null {
  if (w.season?.senbatsu?.year === year) return w.season.senbatsu.ids;
  if (!w.season || !reached(w.date, selectionDay(year))) return null;
  const lists = new Map<Region, string[]>();
  for (const r of REGION_NAMES) {
    const l = topsOf(w, 'AUTUMN_AREA', r, year);
    if (!l) return null;
    lists.set(r, l);
  }
  const jingu = topsOf(w, 'JINGU', '', year)?.[0];
  if (!jingu) return null;
  const quota = new Map(REGION_NAMES.map((r) => [r, REGIONS[r].senbatsu]));
  // 関東の5校目と東京の2校目は、比べて強い方
  const power = (r: Region) => {
    const s = schoolIn(w, lists.get(r)![quota.get(r)!]);
    return s ? seasonStrength(w.worldSeed, s, { schoolYear: year, term: 'AUTUMN' }).total : 0;
  };
  const sixth: Region = power('東京') > power('関東') ? '東京' : '関東';
  quota.set(sixth, quota.get(sixth)! + 1);
  const winner = autumnRegion(schoolIn(w, jingu)!.prefecture);
  quota.set(winner, quota.get(winner)! + 1);
  const ids = REGION_NAMES.flatMap((r) => lists.get(r)!.slice(0, quota.get(r)));
  // 21世紀枠：県で16強までに入った公立校から、別々の地区の2校
  const rng = new Rng(`cup/${w.worldSeed}/${year}/21C`);
  const pool = PREFECTURES.flatMap((p) => resolveAll(w, topsOf(w, 'AUTUMN', p.name, year) ?? [])).filter((s) => s.isPublic && !ids.includes(s.id));
  const first = rng.shuffle(pool)[0];
  const second = rng.shuffle(pool.filter((s) => autumnRegion(s.prefecture) !== autumnRegion(first.prefecture)))[0];
  return [...ids, first.id, second.id];
}
const resolveAll = (w: SeasonWorld, ids: readonly string[]): SchoolEntry[] => ids.flatMap((id) => schoolIn(w, id) ?? []);

/** 21世紀枠の2校 */
export const isCentury = (ids: readonly string[], id: string): boolean => ids.indexOf(id) >= ids.length - 2 && ids.includes(id);

// ---------------------------------------------------------------------------
// 自校の大会
// ---------------------------------------------------------------------------
/** 県大会（予選だけの都道では予選）を終えて、地区大会に出られるか。近畿の3位は、出場校決定戦に出る */
function wentUp(w: SeasonWorld, kind: 'SPRING' | 'AUTUMN', year: number): 'YES' | 'DECIDER' | null {
  const pref = w.school.prefecture;
  if (!stateOf(w, kind, year)) return null;
  const place = (runCup(w, kind, pref, year)?.order ?? []).indexOf(w.school.id);
  if (place < 0) return null;
  if (isPreOnly(kind, pref) || place < berths(pref, year, kind === 'SPRING')) return 'YES';
  return kind === 'AUTUMN' && KINKI_DECIDER.includes(pref) && place === 2 ? 'DECIDER' : null;
}

/** 自校が、その大会に出られるか。県の大会には、どの学校も出る */
function canEnter(w: SeasonWorld, kind: SeasonKind, year: number): boolean {
  switch (kind) {
    case 'SPRING': return springHeld(w, year);
    case 'AUTUMN': return true;
    case 'SPRING_AREA': return !!wentUp(w, 'SPRING', year);
    case 'AUTUMN_AREA': return !!wentUp(w, 'AUTUMN', year);
    case 'JINGU': return !!stateOf(w, 'AUTUMN_AREA', year) && runCup(w, 'AUTUMN_AREA', homeOf(w, 'AUTUMN_AREA'), year)?.order[0] === w.school.id;
    case 'SENBATSU': return w.season?.senbatsu?.year === year && w.season.senbatsu.own;
  }
}
const drawFor = (w: SeasonWorld, kind: SeasonKind, year: number): GameDate => drawDay(kind, year, homeOf(w, kind), kind === 'AUTUMN_AREA' && homeOf(w, kind) === '近畿' && wentUp(w, 'AUTUMN', year) === 'DECIDER');

/** この年度の、最初の日の状態を作る。前からあるセーブでは、次に来る春から春季大会が始まる */
export function startSeason(date: GameDate): SeasonState {
  const y = schoolYearOf(date);
  return { since: reached(CALENDAR.SPRING(y).open, date) ? y : y + 1, cups: {}, tops: {} };
}

/**
 * 抽選の日を過ぎた大会に自校を加え、組み合わせが決まった段階の枠を残す。日付が進むたびと、試合が終わるたびに呼ぶ。
 * 開幕したあとの大会には、途中から出ることはできない
 */
export function ensureSeason(w: SeasonWorld): void {
  w.season ??= startSeason(w.date);
  const { season } = w;
  const year = schoolYearOf(w.date);
  for (const kind of SEASON_KINDS) {
    if (!reached(w.date, drawFor(w, kind, year))) continue;
    if (!stateOf(w, kind, year)) {
      // 前の版のセーブで、新しい日程ではもう開幕している地区の学校は、前の日程で出る
      const late = !reached(openDay(kind, year, homeOf(w, kind)), w.date);
      if ((late && (!datesOf(kind, year, homeOf(w, kind)) || !reached(CALENDAR[kind](year).open, w.date))) || !canEnter(w, kind, year)) continue;
      season.cups[kind] = { year, stages: {}, ...(late ? {} : { v: 2 as const }), format: 2 };
    }
    const state = season.cups[kind]!;
    for (const stage of runCup(w, kind, homeOf(w, kind), year)?.stages ?? []) {
      if (state.stages[stage.id]) continue;
      const group = stage.groups.findIndex((g) => g.sim.bracket.slots.some((t) => t?.id === w.school.id));
      if (group < 0) continue;
      const g = stage.groups[group];
      const { bracket } = g.sim;
      state.stages[stage.id] = { group, slots: bracket.slots.map((t) => pack(t, t ? g.school(t.id) : undefined)), ...(bracket.league ? { league: true as const } : {}), games: {}, note: ownNote(w) };
    }
  }
}

/** 選考委員会の日：出場校を決めて残す。全国の秋の大会を計算するので、時間がかかる */
export function selectSenbatsu(w: SeasonWorld): boolean {
  if (!w.season) return false;
  const year = schoolYearOf(w.date);
  const ids = senbatsuField(w, year);
  if (!ids) return false;
  w.season.senbatsu = { year, ids, own: ids.includes(w.school.id) };
  return w.season.senbatsu.own;
}

/** 2年より前の上位校は、もう使わないので捨てる（4月8日） */
export function pruneSeason(w: SeasonWorld): void {
  if (!w.season) return;
  const year = schoolYearOf(w.date);
  for (const k of Object.keys(w.season.tops)) if (Number(k.split('/')[1]) < year - 1) delete w.season.tops[k];
}

/** 進めた先の日までに、全国や地区の大会をまとめて計算することがあるか（先に知らせを出すため） */
export function seasonHeavy(w: SeasonWorld, days: number): boolean {
  const year = schoolYearOf(w.date);
  const from = toUtc(w.date);
  const to = from + days * 86_400_000;
  const dates = [...(['SPRING_AREA', 'AUTUMN_AREA', 'JINGU', 'SENBATSU'] as const).filter((k) => canEnter(w, k, year)).map((k) => drawFor(w, k, year)), addDays(finalDay('JINGU', year), 1), selectionDay(year)];
  return dates.some((d) => toUtc(d) > from && toUtc(d) <= to);
}
/** 全国大会の決勝の日 */
export const finalDay = (kind: 'JINGU' | 'SENBATSU', year: number): GameDate => matchDays(kind, year, kind === 'JINGU' ? 4 : 5).at(-1)!;

const GOALS: Record<SeasonKind, string> = { SPRING: '優勝', SPRING_AREA: '優勝', AUTUMN: '優勝', AUTUMN_AREA: '優勝', JINGU: '優勝', SENBATSU: '全国制覇' };

/** 自校が出ている（出ていた）今年度の大会。出ていなければ null */
export function ownSeasonCup(w: SeasonWorld, kind: SeasonKind): Qualifier | null {
  const year = schoolYearOf(w.date);
  const state = stateOf(w, kind, year);
  if (!state) return null;
  const area = homeOf(w, kind);
  const run = runCup(w, kind, area, year);
  if (!run) return null;
  const me = w.school.id;

  const mine = run.stages.flatMap((s) => {
    const saved = state.stages[s.id];
    return saved ? [{ s, saved, g: s.groups[saved.group] }] : [];
  });
  for (const { g } of mine) g.sim.squads.set(me, ownSquad(w));
  const many = run.plan.length > 1;
  const paths = mine.map(({ s, saved, g }) => {
    const { rounds, league } = g.sim.bracket;
    const name = (r: number) => (s.id === 'THIRD' || s.id === 'REV' || s.id === 'DECIDER' ? s.label : `${many && s.id === 'PRE' ? `${s.label} ` : ''}${league ? `第${r + 1}戦` : s.id === 'PRE' && r === rounds - 1 ? 'ブロック決勝' : s.id === 'PRE' ? `${r + 1}回戦` : roundLabel(rounds, r)}`);
    return { s, saved, g, ...pathOf(g.sim, saved.games, g.dates, me, (id) => g.school(id), name) };
  });
  const last = paths.at(-1);
  const next = paths.map((p) => p.next).find((x) => x) ?? null;
  const spring = kind.startsWith('SPRING');
  const pref = w.school.prefecture;
  const region = seasonTitle(spring ? 'SPRING_AREA' : 'AUTUMN_AREA', spring ? springRegion(pref) : autumnRegion(pref));
  const upcoming = run.plan.find((p) => !run.stages.some((s) => s.id === p.id) && p.id !== 'THIRD');

  let status: Qualifier['status'] = 'ALIVE';
  let news = '';
  if (!next) {
    const place = run.order.indexOf(me);
    const up = kind === 'SPRING' || kind === 'AUTUMN' ? run.done && wentUp(w, kind, year) : null;
    const won = !!last && last.status === 'CHAMPION';
    if (run.done && place === 0 && !isPreOnly(kind, area)) status = 'CHAMPION';
    else if (up) status = 'THROUGH';
    else if (!run.done && upcoming && canGoOn()) status = 'WAIT';
    else status = 'OUT';
    if (up) news = up === 'YES' ? `${region}への出場が決まりました。` : `${region}への最後の1枠をかけて、出場校決定戦に進みます。`;
    else if (status === 'WAIT') news = won || !last || last.s.id !== 'PRE' ? `次は、${upcoming!.dates[0].month}月${upcoming!.dates[0].day}日からの${upcoming!.label}です。` : `${upcoming!.label}の出場校が決まるのを待っています。`;
    if (kind === 'AUTUMN_AREA' && run.done) news = place === 0 ? '明治神宮大会への出場が決まりました。来春のセンバツも、ほぼ確実です。' : '来春のセンバツの出場校は、1月25日の選考委員会で決まります。';
    if (kind === 'JINGU' && run.done) {
      const top = schoolIn(w, run.order[0])!;
      news = `${place === 0 ? '優勝した' : `${top.prefecture}の代表が優勝し、`}${autumnRegion(top.prefecture)}地区は、来春のセンバツの出場枠が1つ増えます（明治神宮大会枠）。`;
    }
  }
  /** いまの段階が終わったあと、次の段階に出る見込みがあるか */
  function canGoOn(): boolean {
    if (!last) return true;
    const done = last.s.done;
    if (last.s.id !== 'PRE') return last.status === 'CHAMPION' && last.s.id !== 'THIRD';
    if (CUP_FORMATS[area]?.autumn.type === 'SEEDING') return true;
    if (last.g.sim.bracket.league) return leagueTable(last.g.sim).slice(0, 2).some((r) => r.team.id === me) && (!done || upcoming!.id !== 'REV' || !reached(w.date, upcoming!.dates[0]));
    if (last.status === 'CHAMPION') return true;
    return upcoming!.id === 'REV' && !(done && !reviveChance());
  }
  /** ブロックの決勝か準決勝まで進んでいれば、敗者復活戦に出られることがある */
  function reviveChance(): boolean {
    return standings(last!.g.sim.bracket).findIndex((t) => t.id === me) <= 3;
  }

  const shown = paths.find((p) => p.next) ?? last;
  const stage = shown?.s ?? run.stages[0];
  const group = shown?.g ?? stage.groups[0];
  const league = !!group.sim.bracket.league;
  const left = shown ? shown.path.filter((m) => !m.score && !m.bye).length : 0;
  const goalOf = () => (stage.id === 'PRE' ? (isPreOnly(kind, area) ? '本大会' : CUP_FORMATS[area].autumn.type === 'SEEDING' ? 'シード' : '県大会') : stage.id === 'REV' ? '県大会' : stage.id === 'DECIDER' ? region : GOALS[kind]);
  return {
    kind, year, title: run.title, short: stage.id === 'PRE' ? '' : { SPRING: '春季', SPRING_AREA: '春地区', AUTUMN: '秋季', AUTUMN_AREA: '秋地区', JINGU: '神宮', SENBATSU: 'センバツ' }[kind],
    goal: goalOf(),
    prefecture: kind.endsWith('AREA') ? hostOf(area as Region, year, spring) : pref,
    dates: group.dates, sim: group.sim, school: group.school, status,
    path: shown?.path ?? [], next,
    games: shown?.saved.games,
    stage: `${stage.label}${group.label ? ` ${group.label}` : ''}`,
    stageId: stage.id,
    earlier: paths.filter((p) => p !== shown).flatMap((p) => p.path),
    news,
    upcoming: status === 'WAIT' && upcoming ? { label: upcoming.label, date: upcoming.dates[0] } : undefined,
    count: league ? `${run.plan.some((p) => p.id === 'REV') ? '1位が県大会へ、2位は代表決定戦へ' : '上位2校が県大会へ'}（残り${left}試合）` : stage.id === 'THIRD' ? (up3() ? `勝てば${region}へ` : '3位をかけた一戦') : undefined,
  };
  function up3(): boolean {
    return berths(pref, year, spring) === 3 || (kind === 'AUTUMN' && KINKI_DECIDER.includes(pref));
  }
}

/** 自校が今年度に出る大会の、これからの抽選の日 */
export function seasonEvents(w: SeasonWorld): { month: number; day: number; label: string }[] {
  const year = schoolYearOf(w.date);
  const out: { month: number; day: number; label: string }[] = [];
  if (!w.season) return out;
  const put = (d: GameDate, label: string) => out.push({ month: d.month, day: d.day, label });
  for (const kind of SEASON_KINDS) {
    const state = stateOf(w, kind, year);
    const area = homeOf(w, kind);
    if (!state) {
      const d = drawFor(w, kind, year);
      if (!reached(w.date, openDay(kind, year, area)) && canEnter(w, kind, year)) put(d, `${seasonTitle(kind, area)} 組み合わせ抽選会`);
      continue;
    }
    // 次の段階の組み合わせは、開幕の前の日に決まる
    const run = runCup(w, kind, area, year);
    for (const p of run?.plan ?? []) if (p.id !== 'THIRD' && !run!.stages.some((s) => s.id === p.id) && ownSeasonCup(w, kind)?.status !== 'OUT') put(p.id === 'MAIN' && kind === 'AUTUMN_AREA' ? drawDay(kind, year, area, false, !state.v) : addDays(p.dates[0], -1), `${run!.title} ${p.label}の組み合わせ決定`);
  }
  return out;
}

export type { OwnMatch };
