/**
 * 大会ガイド：大会の「展望」「注目選手」「各校紹介」の記事を、ゲームの中のデータから作る。
 *
 * - 組み合わせが決まった日の記事で、大会が始まっても変えない。その日の世界に戻して（dayOf）作るので、あとの結果は入らない。
 *   使うのは、組み合わせ・名簿の能力・その日までに終わった大会の成績だけ。これからの試合は、計算も予想もしない。
 * - セーブデータは読むだけ。乱数は、文の言い回しを選ぶ Rng を別に作って使う（guideWords.ts）。
 * - 全国の計算は重いので、少しずつ進める（guideSteps は、ひと区切りごとに、終わった割合を返す）。
 * - 文章の中の校名は [[学校ID]] と書いておき、画面に出すときに置きかえる（校名の変更と、反転の表示に合わせるため）。
 */
import { toUtc, type GameDate } from '../core/calendar';
import { schoolYearOf, type Term } from '../core/opponents';
import { lineupLevel } from '../core/pitcherRest';
import { onIntakeChange } from '../core/newcomers';
import { onSchoolEdit } from '../core/schoolEdits';
import { powerTotal, type SchoolPowers } from '../core/schoolPower';
import { findSchool, PREFECTURES, REGION_BLOCKS, schoolsOf, type SchoolEntry } from '../core/schools';
import { bracketOf, champion, roundLabel, type Bracket } from '../core/tournament';
import { matchKey, squadOf, tournamentRecords, type TournamentSquad } from '../core/tournamentSim';
import { autumnRegion, CUP_FORMATS, REGION_NAMES, regionPrefs, REGIONS, springRegion, type Region } from '../data/cupFormats';
import { bracketPages } from '../ui/bracketView';
import { cupMonths } from './cupMonths';
import { bigOf, writeBig, type BigStory } from './guideBig';
import { levelOf, manText, speedOf, pastAnd, pastEnd, pastMod, who, whole, wordsOf } from './guideWords';
import { entryText, lostSummer, type KoshienField } from './koshien';
import { keyMen, ownNote, type NotedMan, type OwnNote } from './ownNote';
import { cupNumber, cupSeed, cupTitle, drawDate, homeArea, homeDays, koshienBracket, koshienDates, koshienDrawDate, roundDates, summerAreas, summerOf, unpack, type SummerArea } from './qualifier';
import { drawDay, drawSummer, isCentury, runCup, seasonNumber, springHeld, topsOf, type SeasonKind, type SeasonWorld } from './season';
import type { GameState } from './state';
import { seasonStrength, strengthOf } from './strength';

export type GuideKind = 'SUMMER' | 'KOSHIEN' | SeasonKind;
/** 秋の県大会は、予選と県大会で、記事を分ける */
export type GuideStage = 'PRE' | 'MAIN';
export interface GuideRef {
  kind: GuideKind;
  /** 夏は summerAreas の id、春と秋は県名、地区大会は地区名、全国大会は '' */
  area: string;
  stage: GuideStage;
}
export type GuideWorld = SeasonWorld & Pick<GameState, 'champions' | 'koshienFields'>;

export interface Mark {
  mark: '◎' | '○' | '▲' | '△';
  label: string;
  id: string;
  /** 前の大会の成績や出場回数 */
  past: string;
  /** 主な選手 */
  men: string[];
}
export interface BlockNote {
  label: string;
  count: number;
  ids: string[];
  text: string;
}
export interface CardNote {
  round: string;
  date: GameDate;
  a: string;
  b: string;
  text: string;
  /** 写真を並べる両校の選手（甲子園だけ） */
  men?: [GuideMan, GuideMan];
}
export interface GuideMan {
  school: string;
  player: NotedMan;
  role: 'P' | 'F';
  /** 見出しになる短い言葉。「最速149キロ右腕」 */
  tag: string;
  text: string;
  /** 直前の大会の成績。「福岡大会 打率.412・2本塁打」 */
  record: string;
}
export interface SchoolPage {
  id: string;
  /** 「福岡県」。夏の北海道と東京は「北北海道」「東東京」 */
  from: string;
  block: string;
  /** 「2年連続3回目」 */
  entry: string;
  /** ここまでの道のり。「福岡大会 6試合 45得点・8失点」 */
  road: string;
  /** どんなチームか */
  text: string;
  pitching: string;
  batting: string;
  first: string;
  men: GuideMan[];
}
export interface Guide {
  ref: GuideRef;
  key: string;
  /** 第何回か。ない大会は null */
  no: number | null;
  title: string;
  stage: string;
  published: GameDate;
  dates: GameDate[];
  teams: number;
  /** 会場を決める県。甲子園・神宮では '' */
  host: string;
  headline: string;
  /** 全体展望の段落 */
  lead: string[];
  /** lead の2段落目から順に、写真を付ける学校の看板選手（甲子園だけ） */
  faces: GuideMan[];
  /** 表紙に並べる選手（甲子園だけ） */
  cover: GuideMan[];
  /** 特集「BIG3」「BIG4」。とびぬけた選手がそろった甲子園だけ */
  big: BigStory | null;
  marks: Mark[];
  /** ブロックごとの展望の前書き（組み合わせの決まりなど） */
  blockNote: string;
  blocks: BlockNote[];
  cards: CardNote[];
  men: GuideMan[];
  schools: SchoolPage[];
  /** 地方大会の成績を書き足した学校（fillRoads） */
  filled: Set<string>;
}
export type GuideState = { ready: true; date: GameDate } | { ready: false; text: string };

export const isGrand = (k: GuideKind): boolean => k === 'KOSHIEN' || k === 'SENBATSU';
const termOf = (k: GuideKind): Term => (k === 'SUMMER' || k === 'KOSHIEN' || k.startsWith('SPRING') ? 'SUMMER' : 'AUTUMN');
const reached = (now: GameDate, d: GameDate): boolean => toUtc(now) >= toUtc(d);
const md = (d: GameDate): string => `${d.month}月${d.day}日`;

const areaOf = (id: string): SummerArea => summerAreas(id.split('/')[0]).find((a) => a.id === id)!;
/** 夏の大会。自分で作った高校も加え、自校が出そびれた年は自校を除く */
function summerArea(w: GuideWorld, id: string): { area: SummerArea; home: boolean; own: boolean } {
  const mine = homeArea(w.school);
  const home = mine.id === id;
  const own = home && w.qualifier?.year === schoolYearOf(w.date) && w.qualifier.areaId === id;
  const area = home ? mine : areaOf(id);
  return { area: home && !own ? { ...area, schools: area.schools.filter((s) => s.id !== w.school.id) } : area, home, own };
}

/** 自校が出る（出た）大会の県や地区 */
export function homeOf(w: Pick<GuideWorld, 'school'>, kind: GuideKind): string {
  const p = w.school.prefecture;
  return kind === 'SUMMER' ? homeArea(w.school).id : kind === 'SPRING' || kind === 'AUTUMN' ? p : kind === 'SPRING_AREA' ? springRegion(p) : kind === 'AUTUMN_AREA' ? autumnRegion(p) : '';
}

/** 予選と本大会に分かれているか。北海道と東京の秋は、予選だけ（続きは地区大会にあたる） */
export function stagesOf(kind: GuideKind, area: string): GuideStage[] {
  if (kind !== 'AUTUMN' && !(kind === 'SPRING' && area === '北海道')) return ['MAIN'];
  const f = CUP_FORMATS[area].autumn;
  return f.type === 'ALL' ? ['MAIN'] : f.preOnly ? ['PRE'] : ['PRE', 'MAIN'];
}

/** その日の世界。前の大会の上位校は、計算しても元のセーブには書かない */
const dayOf = (w: GuideWorld, date: GameDate): GuideWorld => ({ ...w, date, season: w.season && { ...w.season, tops: { ...w.season.tops } } });

const oldDays = (w: GuideWorld, kind: SeasonKind, area: string, year: number): boolean => {
  const c = w.season?.cups[kind];
  return area === homeOf(w, kind) && c?.year === year && !c.v;
};

/** 記事が出ているか。出ていなければ、いつ出るか。重い計算はしない */
export function guideState(w: GuideWorld, ref: GuideRef): GuideState {
  const { kind, area, stage } = ref;
  const year = schoolYearOf(w.date);
  const at = (d: GameDate): GuideState => (reached(w.date, d) ? { ready: true, date: d } : { ready: false, text: `組み合わせが決まる${md(d)}に公開します。` });
  if (kind === 'SUMMER') return at(drawDate(year, area === homeArea(w.school).id ? homeDays(w) : area));
  if (kind === 'KOSHIEN') return at(koshienDrawDate(year));
  if (!w.season) return { ready: false, text: 'この大会の組み合わせは、まだ決まっていません。' };
  if (kind.startsWith('SPRING') && !springHeld(w, year)) return { ready: false, text: '春季大会は、次の年度の5月から行われます。' };
  if (kind === 'SPRING_AREA' && !REGIONS[area as Region].spring) return { ready: false, text: 'この地区では、春季の地区大会は行われません。' };
  const first = drawDay(kind, year, area, false, oldDays(w, kind, area, year));
  if (stage === 'PRE' || stagesOf(kind, area).length === 1) return at(first);
  // 秋の県大会は、予選がすべて終わった日に組み合わせが決まる
  if (!reached(w.date, first)) return { ready: false, text: `予選のあと、県大会の組み合わせが決まると公開します。予選の組み合わせは、${md(first)}に決まります。` };
  const run = runCup(dayOf(w, w.date), kind, area, year);
  const last = !run ? undefined : run.plan.filter((p) => p.id === 'PRE' || p.id === 'REV').at(-1)?.dates.at(-1);
  if (!last || !reached(w.date, last)) return { ready: false, text: `予選が終わり、県大会の組み合わせが決まる${last ? md(last) : '日'}に公開します。` };
  return run!.stages.some((s) => s.id === 'MAIN') ? { ready: true, date: last } : { ready: false, text: '予選の試合がすべて終わり、県大会の組み合わせが決まると公開します。' };
}

/** 今年度の、自校の県・地区の大会と甲子園で、いま読める記事（新しい順） */
export function readable(w: GuideWorld): (GuideRef & { date: GameDate })[] {
  const kinds: GuideKind[] = ['SPRING', 'SPRING_AREA', 'SUMMER', 'KOSHIEN', 'AUTUMN', 'AUTUMN_AREA', 'JINGU', 'SENBATSU'];
  return kinds.flatMap((kind) => {
    const area = homeOf(w, kind);
    return stagesOf(kind, area).flatMap((stage) => {
      const s = guideState(w, { kind, area, stage });
      return s.ready ? [{ kind, area, stage, date: s.date }] : [];
    });
  }).reverse();
}

// ---------------------------------------------------------------------------
// 材料を集める
// ---------------------------------------------------------------------------
/** 1つのトーナメント（リーグ） */
interface Field {
  label: string;
  bracket: Bracket;
  dates: GameDate[];
}
interface Source {
  title: string;
  stage: string;
  no: number | null;
  host: string;
  fields: Field[];
  schools: Map<string, SchoolEntry>;
  squads: ReadonlyMap<string, TournamentSquad>;
  note: OwnNote | undefined;
  /** 相手校の部員が今年度に伸びた回数。試合と同じく、開幕の日で決める */
  months: number | undefined;
  /** 県での順位（地区大会） */
  places?: ReadonlyMap<string, number>;
  /** 前の大会の上位（学校ID → 「春の県大会で優勝」。新しい順） */
  past: Map<string, string[]>;
}

const RESULT = (i: number): string => (i === 0 ? '優勝' : i === 1 ? '準優勝' : i < 4 ? '4強' : i < 8 ? '8強' : '');
const prefCup = (p: string): string => `${p === '北海道' ? '道' : /[都府]$/.test(p) ? p.slice(-1) : '県'}大会`;

function put(past: Map<string, string[]>, tops: readonly string[] | null, name: string): void {
  tops?.forEach((id, i) => { if (RESULT(i)) past.set(id, [...(past.get(id) ?? []), `${name}で${RESULT(i)}`]); });
}

/** ひと区切りごとに、終わった割合（0〜1）を返す。最後に記事を返す */
export function* guideSteps(w: GuideWorld, ref: GuideRef): Generator<number, Guide | null> {
  const state = guideState(w, ref);
  if (!state.ready) return null;
  const key = keyOf(w, ref);
  const hit = made.get(key);
  if (hit) return hit;
  const { kind, area, stage } = ref;
  const year = schoolYearOf(w.date);
  const then = dayOf(w, state.date);
  const src = kind === 'SUMMER' ? yield* summerSource(then, area, year) : kind === 'KOSHIEN' ? yield* koshienSource(then, year) : yield* seasonSource(then, kind, area, year, stage);
  if (!src) return null;
  yield 0.95;
  const guide = write(then, ref, key, year, state.date, src);
  if (made.size >= KEPT) made.delete(made.keys().next().value!);
  made.set(key, guide);
  return guide;
}
/** 途中で休まずに作る（テスト用） */
export function makeGuide(w: GuideWorld, ref: GuideRef): Guide | null {
  const job = guideSteps(w, ref);
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}

const made = new Map<string, Guide>();
const KEPT = 8;
onSchoolEdit(() => made.clear());
onIntakeChange(() => made.clear());
/** 覚えた記事を捨てる（テスト用） */
export const forgetGuides = (): void => made.clear();
const keyOf = (w: GuideWorld, r: GuideRef): string => {
  const year = schoolYearOf(w.date);
  const own = r.kind === 'SUMMER' ? w.qualifier?.year === year : r.kind === 'KOSHIEN' ? w.koshien?.year === year : w.season?.cups[r.kind]?.year === year;
  return [w.worldSeed, w.startYear, w.school.id, year, r.kind, r.area, r.stage, own].join('/');
};

const roundsOf = (b: Bracket): number => (b.league ? b.matches.length : b.rounds);

/** 保存してある枠（自校の出る大会）から。試合は1つも行わない */
function* savedField(w: GuideWorld, slots: readonly string[], year: number, months: number | undefined) {
  const entries = slots.map((s) => unpack(s, w.school));
  const schools = new Map(entries.flatMap((e) => (e ? [[e.team.id, e.school] as const] : [])));
  return { bracket: bracketOf(entries.map((e) => e?.team ?? null)), schools, squads: yield* squadsOf(w, [...schools.values()], year, months) };
}
/** 対戦するときと同じ名簿を、少しずつ作る */
function* squadsOf(w: GuideWorld, schools: readonly SchoolEntry[], year: number, months: number | undefined): Generator<number, Map<string, TournamentSquad>> {
  const squads = new Map<string, TournamentSquad>();
  for (const [i, s] of schools.entries()) {
    squads.set(s.id, squadOf({ worldSeed: w.worldSeed, schoolYear: year, months }, s));
    if (i % 8 === 7) yield 0.4 + (0.5 * i) / schools.length;
  }
  return squads;
}
/** 組み合わせで使う今の戦力を、先に少しずつ計算しておく */
function* warm(w: GuideWorld, schools: readonly SchoolEntry[], year: number, term: Term, from: number, to: number): Generator<number, void> {
  for (const [i, s] of schools.entries()) {
    seasonStrength(w.worldSeed, s, { schoolYear: year, term });
    if (i % 12 === 11) yield from + ((to - from) * i) / schools.length;
  }
}

const schoolIn = (w: GuideWorld, id: string): SchoolEntry => (id === w.school.id ? w.school : findSchool(id)!);
const schoolsIn = (w: GuideWorld, fields: readonly Field[]): Map<string, SchoolEntry> =>
  new Map(fields.flatMap((f) => f.bracket.slots.flatMap((t) => (t ? [[t.id, schoolIn(w, t.id)] as const] : []))));

function* summerSource(w: GuideWorld, id: string, year: number): Generator<number, Source> {
  const { area, home, own } = summerArea(w, id);
  yield 0;
  const past = new Map<string, string[]>();
  put(past, topsOf(w, 'SPRING', area.prefecture, year), `春の${prefCup(area.prefecture)}`);
  yield 0.15;
  put(past, topsOf(w, 'SUMMER', id, year - 1), '昨夏の大会');
  yield 0.2;
  const base = { title: cupTitle(area), stage: '', no: cupNumber(year), host: area.prefecture, past };
  if (own) {
    const q = w.qualifier!;
    const dates = roundDates(Math.log2(q.slots.length), year, homeDays(w));
    const months = cupMonths(w, dates[0]);
    const { bracket, schools, squads } = yield* savedField(w, q.slots, year, months);
    const b = { ...bracket, ...(q.zoned ? { zoned: q.zoned } : {}), ...(q.redraw ? { redraw: q.redraw } : {}) };
    return { ...base, months, fields: [{ label: '', bracket: b, dates }], schools, squads, note: q.note ?? ownNote(w) };
  }
  yield* warm(w, area.schools, year, 'SUMMER', 0.2, 0.4);
  const bracket = drawSummer(w, area.prefecture, area.schools, year, cupSeed(w, year, id));
  const fields = [{ label: '', bracket, dates: roundDates(bracket.rounds, year, home ? homeDays(w) : id) }];
  const months = cupMonths(w, fields[0].dates[0]);
  return { ...base, months, fields, schools: schoolsIn(w, fields), squads: yield* squadsOf(w, area.schools, year, months), note: undefined };
}

function* koshienSource(w: GuideWorld, year: number): Generator<number, Source | null> {
  const months = cupMonths(w, koshienDates(year)[0]);
  const base = { months, title: '夏の甲陽園', stage: '', no: cupNumber(year), host: '', past: new Map<string, string[]>() };
  if (w.koshien?.year === year) {
    const { bracket, schools, squads } = yield* savedField(w, w.koshien.slots, year, months);
    return { ...base, fields: [{ label: '', bracket, dates: koshienDates(year, bracket.rounds) }], schools, squads, note: w.koshien.note ?? ownNote(w) };
  }
  // 出場校は抽選の日に残してある。残していないセーブだけ、49の地方大会を1つずつ計算する
  let ids = w.koshienFields?.find((f) => f.cup === 'SUMMER' && f.year === year)?.ids;
  if (!ids) {
    const areas = PREFECTURES.flatMap((p) => summerAreas(p.name));
    ids = [];
    for (const [i, a] of areas.entries()) {
      yield (0.4 * i) / areas.length;
      const sim = summerOf(w, a, year);
      const top = sim && champion(sim.bracket);
      // 自校の試合が残っているなど、代表がそろっていない
      if (!top) return null;
      ids.push(top.id);
    }
  }
  const list = ids.map((id) => schoolIn(w, id));
  const bracket = koshienBracket(w, year, list);
  return { ...base, fields: [{ label: '', bracket, dates: koshienDates(year, bracket.rounds) }], schools: new Map(list.map((x) => [x.id, x])), squads: yield* squadsOf(w, list, year, months), note: undefined };
}

/** 夏の甲子園の代表校が勝ち抜いた、地方大会の成績を記事に書き足す。1校ずつ計算するので、画面に出す学校の分だけ呼ぶ */
export function* fillRoads(w: GuideWorld, guide: Guide, ids: readonly string[]): Generator<number, void> {
  if (guide.ref.kind !== 'KOSHIEN') return;
  const year = guide.published.year;
  const then = dayOf(w, guide.published);
  const todo = ids.filter((id) => !guide.filled.has(id));
  for (const [i, id] of todo.entries()) {
    yield i / todo.length;
    const area = homeArea(schoolIn(w, id));
    const sim = summerOf(then, area.id === homeArea(w.school).id ? homeArea(w.school) : area, year);
    guide.filled.add(id);
    if (!sim || lostSummer(w, area.schools, year, sim.bracket)) continue;
    let [n, got, lost] = [0, 0, 0];
    for (const m of sim.bracket.matches.flat()) {
      const g = sim.results.get(matchKey(m));
      if (!g || (m.a?.id !== id && m.b?.id !== id)) continue;
      n++;
      got += m.a!.id === id ? g.scoreA : g.scoreB;
      lost += m.a!.id === id ? g.scoreB : g.scoreA;
    }
    const page = guide.schools.find((s) => s.id === id);
    if (page) page.road = `${area.label} ${n}試合で${got}得点・${lost}失点`;
    const records = tournamentRecords(sim);
    for (const man of [...guide.men, ...(guide.big?.men ?? [])].filter((x) => x.school === id).concat(page?.men ?? [])) {
      const line = records.get(man.player.id);
      if (man.role === 'P' && line?.pit?.outs) {
        const p = line.pit;
        man.record = `${area.label} ${Math.floor(p.outs / 3)}回${p.outs % 3 ? `${p.outs % 3}/3` : ''}・${p.k}奪三振・防御率${((p.er * 27) / p.outs).toFixed(2)}`;
      } else if (man.role === 'F' && line?.bat.ab) {
        const b = line.bat;
        man.record = `${area.label} 打率${avg(b.h, b.ab)}・${b.hr}本塁打・${b.rbi}打点`;
      }
    }
  }
}

function* seasonSource(w: GuideWorld, kind: SeasonKind, area: string, year: number, stage: GuideStage): Generator<number, Source | null> {
  yield 0;
  // 出場校を決めた前の大会を、1つずつ計算しておく（選抜の出場校は、選考の日に保存してある）
  const before = kind === 'SPRING_AREA' ? regionPrefs(area as Region, true).map((p) => [p, 'SPRING'] as const)
    : kind === 'AUTUMN_AREA' ? regionPrefs(area as Region, false).map((p) => [p, 'AUTUMN'] as const)
    : kind === 'JINGU' || kind === 'SENBATSU' ? REGION_NAMES.flatMap((r) => (w.season?.tops[`AUTUMN_AREA/${year}/${r}`] ? [] : [...regionPrefs(r, false).map((p) => [p, 'AUTUMN'] as const), [r, 'AUTUMN_AREA'] as const]))
    : [];
  for (const [i, [p, k]] of before.entries()) {
    if (k === 'AUTUMN' && !w.season?.tops[`AUTUMN/${year}/${p}`]) {
      for (const a of summerAreas(p)) {
        topsOf(w, 'SUMMER', a.id, year);
        yield (0.8 * i) / before.length;
      }
    }
    topsOf(w, k, p, year);
    yield (0.8 * (i + 1)) / before.length;
  }
  if (kind === 'SPRING' || kind === 'AUTUMN') yield* warm(w, schoolsOf(area), year, termOf(kind), 0.1, 0.5);
  const run = runCup(w, kind, area, year);
  const now = run?.stages.find((s) => s.id === stage);
  if (!run || !now) return null;
  yield 0.9;
  const past = new Map<string, string[]>();
  if (kind === 'SPRING') put(past, topsOf(w, 'AUTUMN', area, year - 1), `昨秋の${prefCup(area)}`);
  if (kind === 'AUTUMN') for (const a of summerAreas(area)) put(past, topsOf(w, 'SUMMER', a.id, year), `この夏の${a.id.includes('/') ? a.label : prefCup(area)}`);
  if (kind === 'JINGU' || kind === 'SENBATSU') for (const r of REGION_NAMES) put(past, topsOf(w, 'AUTUMN_AREA', r, year), `秋の${r === '東京' ? '東京都' : r}大会`);
  const fields = now.groups.map((g) => ({ label: g.label, bracket: g.sim.bracket, dates: g.dates }));
  const saved = w.season?.cups[kind];
  const mine = saved?.year === year && area === homeOf(w, kind) ? saved.stages[stage] : undefined;
  return {
    title: run.title, stage: run.plan.length > 1 && !run.plan.some((p) => p.id === 'DECIDER') && !(run.plan.length === 2 && run.plan[1].id === 'THIRD') ? now.label : '',
    no: seasonNumber(kind, year), host: run.host ?? (kind === 'JINGU' || kind === 'SENBATSU' ? '' : area),
    fields, schools: new Map(now.groups.flatMap((g) => g.sim.bracket.slots.flatMap((t) => (t ? [[t.id, g.school(t.id)!] as const] : [])))),
    squads: new Map(now.groups.flatMap((g) => [...g.sim.squads])), note: mine?.note ?? ownNote(w), months: now.groups[0].sim.months, places: run.places, past,
  };
}

// ---------------------------------------------------------------------------
// 記事を書く
// ---------------------------------------------------------------------------
interface Team {
  id: string;
  school: SchoolEntry;
  powers: SchoolPowers;
  total: number;
  /** レギュラーの力。総合が同じ学校を比べるのに使う */
  level: number;
  men: NotedMan[];
  field: Field;
  slot: number;
}

const at = (id: string): string => `[[${id}]]`;
const avg = (h: number, ab: number): string => (h >= ab ? '1.000' : `.${String(Math.floor((h * 1000) / ab)).padStart(3, '0')}`);

function write(w: GuideWorld, ref: GuideRef, key: string, year: number, published: GameDate, src: Source): Guide {
  const { kind, stage } = ref;
  const me = w.school.id;
  const season = { schoolYear: year, term: termOf(kind), months: src.months };

  const teams: Team[] = src.fields.flatMap((field) => field.bracket.slots.flatMap((t, slot): Team[] => {
    if (!t) return [];
    const school = src.schools.get(t.id)!;
    if (t.id === me) {
      const note = src.note;
      const men = note?.men ?? [];
      const powers = note?.powers ?? strengthOf(w, school).powers;
      return [{ id: t.id, school, powers, total: powerTotal(powers), level: men.reduce((n, p) => n + levelOf(p), 0) / Math.max(1, men.length), men, field, slot }];
    }
    const { powers, total } = seasonStrength(w.worldSeed, school, season);
    const { roster, starters } = src.squads.get(t.id)!;
    return [{ id: t.id, school, powers, total, level: lineupLevel(roster, starters), men: keyMen(roster, starters.find((l) => l.pos === 'P')?.playerId), field, slot }];
  }));
  const strong = (a: Team, b: Team) => b.total - a.total || b.level - a.level || a.id.localeCompare(b.id);
  const order = [...teams].sort(strong);
  const byId = new Map(teams.map((t) => [t.id, t]));
  const numbered = kind === 'SPRING_AREA' || kind === 'AUTUMN_AREA' || kind === 'JINGU' || isGrand(kind);
  const from = (t: Team): string => kind === 'KOSHIEN' && ['北海道', '東京都'].includes(t.school.prefecture) ? homeArea(t.school).id.split('/')[1] : t.school.prefecture;
  // --- 過去の成績 ---
  const wonBefore = (t: Team): string => {
    const c = (w.champions ?? []).filter((x) => x.winner === t.school.name && x.winnerFrom === t.school.prefecture && reached(published, { year: x.year, month: x.cup === 'SENBATSU' ? 4 : x.cup === 'JINGU' ? 11 : 8, day: x.cup === 'JINGU' ? 30 : x.cup === 'SENBATSU' ? 7 : 31 })).at(-1);
    return c ? `${c.year}年の${c.cup === 'JINGU' ? '明治神宮大会' : c.cup === 'SENBATSU' ? '春のセンバツ' : '夏の甲陽園'}を制した` : '';
  };
  const placeOf = (t: Team): string => {
    const place = src.places?.get(t.id);
    return place ? `${t.school.prefecture.replace(/[都府県]$/, '')}${place}位` : '';
  };
  const pastOf = (t: Team): string[] => src.past.get(t.id) ?? [];
  /** 出場回数。夏の甲子園と選抜だけ */
  const cup = kind === 'KOSHIEN' ? 'SUMMER' : 'SPRING';
  const cupYear = kind === 'SENBATSU' ? year + 1 : year;
  // 出場回数は、この大会までの分。まだ残していなければ、この大会を足して数える
  const held: KoshienField[] = [...(w.koshienFields ?? []).filter((f) => !(f.cup === cup && f.year >= cupYear)), { cup, year: cupYear, ids: teams.map((t) => t.id) }];
  const ids = kind === 'SENBATSU' ? w.season?.senbatsu?.ids ?? [] : [];
  /** ゲームを始めてからの回数だけを数える。第1回大会は、全校が初出場 */
  const entry = (t: Team): string => entryText(held, cup, cupYear, t.id);
  /** 第1回の甲子園・選抜。全校が初出場なので、1校ずつの記事には書かない */
  const firstCup = !held.some((f) => f.cup === cup && f.year < cupYear);
  // --- 選手 ---
  const guideMan = (t: Team, player: NotedMan): GuideMan => ({ school: t.id, player, role: player.position === 'P' ? 'P' : 'F', ...manText(player), record: '' });
  const pick = (role: 'P' | 'F', max: number): GuideMan[] => {
    const all = teams.flatMap((t) => t.men.filter((p) => (p.position === 'P') === (role === 'P')).map((p) => ({ t, p, v: levelOf(p) }))).sort((a, b) => b.v - a.v || a.p.id.localeCompare(b.p.id));
    const used = new Map<string, number>();
    return all.filter(({ t }) => {
      const n = used.get(t.id) ?? 0;
      used.set(t.id, n + 1);
      return n < 2;
    }).slice(0, max).map(({ t, p }) => guideMan(t, p));
  };
  const each = isGrand(kind) ? 8 : 6;
  const men = [...pick('P', each), ...pick('F', each)];

  // --- 言い回し ---
  const words = wordsOf(teams, [w.worldSeed, kind, ref.area, stage].join('/'), year);
  const { say } = words;
  const starOf = (t: Team): NotedMan | undefined => [...t.men].sort((a, b) => levelOf(b) - levelOf(a))[0];
  /** これまでの歩み。「春の県大会を制し、昨夏の大会で4強に入った。」 */
  const story = (t: Team): string => {
    const list = pastOf(t);
    const place = placeOf(t);
    const won = wonBefore(t);
    const again = kind === 'SUMMER' && list.some((x) => x.startsWith('昨夏') && x.endsWith('優勝') && !x.endsWith('準優勝'));
    return [
      place ? `${place}で出場権をつかんだ。` : '',
      isGrand(kind) && !firstCup ? `${entry(t)}${entry(t).endsWith('出場') ? '' : 'の出場'}。`.replace('初出場の出場', '初出場') : '',
      won ? `${won}実績がある。` : '',
      list.length > 1 ? `${pastAnd(list[0])}、${pastEnd(list[1])}。` : list.length ? `${pastEnd(list[0])}。` : '',
      again ? '夏の連覇がかかる。' : '',
    ].join('');
  };
  /** 校名の前に置く言葉。前の成績があればそれを、なければ特徴を書く */
  const intro = (t: Team, plain = false): string => `${placeOf(t) ? `${placeOf(t)}の` : pastOf(t).length ? pastMod(pastOf(t)[0]) : words.trait(t, plain)}${at(t.id)}`;
  /** 1校の紹介。校名で始める */
  const portrait = (t: Team): string => {
    const past = story(t);
    return `${at(t.id)}は${past ? `${/^(初出場|\d)/.test(past) ? '' : '、'}${past}` : `、${words.trait(t, true)}チーム。`}${t.powers.batting > t.powers.pitching ? `${words.batting(t)}${words.pitching(t)}` : `${words.pitching(t)}${words.batting(t)}`}${words.rest(t)}`;
  };

  // --- 有力校 ---
  const pool = Math.max(2, Math.min(5, Math.floor(teams.length / 3)));
  const top = order.slice(0, pool);
  /** 伏兵：上位には入らないが、とびぬけた選手がいる学校 */
  const dark = order.slice(pool, Math.max(pool + 4, Math.ceil(teams.length / 3))).map((t) => ({ t, v: Math.max(0, ...t.men.map(levelOf)) })).sort((a, b) => b.v - a.v || strong(a.t, b.t))[0]?.t;
  const markOf = (t: Team, mark: Mark['mark'], label: string): Mark => {
    const p = t.men.find((x) => x.position === 'P');
    const f = t.men.find((x) => x.position !== 'P');
    return { mark, label, id: t.id, past: [placeOf(t), isGrand(kind) && !firstCup ? entry(t) : '', ...pastOf(t)].filter(Boolean).join('・'), men: [p, f].flatMap((x) => (x ? [whole(x)] : [])) };
  };
  const marks: Mark[] = [
    ...top.map((t, i) => markOf(t, i === 0 ? '◎' : i === 1 ? '○' : '▲', i === 0 ? '本命' : i === 1 ? '対抗' : '有力')),
    ...(dark ? [markOf(dark, '△', '伏兵')] : []),
  ];

  // --- ブロック ---
  const prefix = src.fields.length > 1;
  type Block = { label: string; field: Field; list: Team[] };
  const blocks: Block[] = src.fields.flatMap((field): Block[] => {
    const own = teams.filter((t) => t.field === field);
    if (prefix) return [{ label: field.label, field, list: own }];
    const pages = bracketPages(field.bracket).filter((p) => p.key !== 'ALL');
    if (!pages.length) {
      const half = field.bracket.size / 2;
      return [0, 1].map((i) => ({ label: i ? '表の下半分' : '表の上半分', field, list: own.filter((t) => Math.floor(t.slot / half) === i) }));
    }
    // 組が多いときは、隣どうし（次に当たる組）を1つにまとめる。途中で抽選をやり直す大会では、次の相手が分かるので、まとめない
    const step = pages.length > 8 && !field.bracket.redraw ? 2 : 1;
    return Array.from({ length: pages.length / step }, (_, i) => pages.slice(i * step, (i + 1) * step)).map((g) => ({
      label: `${g.map((p) => p.label).join('・')}ブロック`, field, list: own.filter((t) => g.some((p) => t.slot >= p.first && t.slot < p.first + p.count)),
    }));
  });
  const level = (b: Block): number => [...b.list].sort(strong).slice(0, 4).reduce((n, t) => n + t.total, 0) / Math.max(1, Math.min(4, b.list.length));
  const hard = blocks.length > 2 ? [...blocks].sort((a, b) => level(b) - level(a))[0] : null;
  const meet = (a: Team, b: Team): string => {
    const round = 31 - Math.clz32(a.slot ^ b.slot);
    return stage === 'PRE' && round === a.field.bracket.rounds - 1 ? 'ブロック決勝' : stage === 'PRE' ? `${round + 1}回戦` : roundLabel(a.field.bracket.rounds, round);
  };
  const calm = blocks.length > 3 ? [...blocks].sort((a, b) => level(a) - level(b))[0] : null;
  const blockText = (b: Block): string => {
    const [a, c, d, e] = [...b.list].sort(strong);
    if (!c) return `${at(a.id)}だけが入る。`;
    const gap = a.total - c.total;
    const { league, slots } = b.field.bracket;
    // 当たるまでに、ほかの相手と戦うか
    const round = 31 - Math.clz32(a.slot ^ c.slot);
    const alone = [a, c].every((t) => slots.slice((t.slot >> round) << round, ((t.slot >> round) + 1) << round).filter(Boolean).length === 1);
    const where = league ? '直接対決が山場になる。' : alone ? `両校は初戦の${meet(a, c)}で、いきなりぶつかる。` : say('WH', [`両校が勝ち進めば、${meet(a, c)}で顔を合わせる。`, `互いに勝てば、${meet(a, c)}で当たる。`, `${meet(a, c)}での対戦が見えてくる。`, `順当なら、${meet(a, c)}が両校の決戦になる。`, `${meet(a, c)}での激突が、このブロックの山場か。`]);
    // 組が多い予選は、短く書く
    const short = blocks.length > 12 || b.list.length <= 4;
    const edge = (t: Team): string => words.edge(t, at(t.id));
    // 前の文で校名を出したすぐあとは、校名をくり返さない
    const own = gap < 4 ? '' : words.edge(a, '').replace(/^(は、?|の)/, '');
    // 選手の名前は edge で出すので、ここでは特徴だけを付ける
    const [ia, ic] = [intro(a, true), intro(c, true)];
    const head = b === hard ? say('HB', ['有力校が集まった激戦区。', '力のある学校がひしめく、最大の激戦区。', '息の抜けない戦いが続く、屈指の激戦区。', 'ここを勝ち抜いた学校は、勢いに乗る。有力校が並ぶブロックだ。']) : b === calm && gap < 8 ? say('CB', ['抜け出す学校が読みにくい、混戦のブロック。', 'どの学校にも機会がある、横一線のブロック。', '伏兵が一気に駆け上がりそうなブロックだ。']) : '';
    const main = gap >= 8 ? `${say('G1', [`${ia}が頭ひとつ抜けている。`, `${ia}が中心になる。`, `${ia}の優位は動かないか。`, `${ia}が実力では上回る。`, `まず名前が挙がるのは、${ia}。`])}${own}${say('G1C', [`追うのは${ic}。`, `対抗するのは${ic}。`, `${ic}が待ったをかけたい。`, `ここに割って入りたいのが${ic}。`, `${ic}は、番狂わせを狙う。`])}`
      : gap >= 4 ? `${say('G2', [`${ia}が軸。`, `${ia}がやや優位に立つ。`, `${ia}を中心に回りそうだ。`, `${ia}がわずかに前を行く。`, `一歩目を踏み出すのは、${ia}か。`])}${own}${say('G2C', [`${ic}も差なく続く。`, `${ic}にも十分に機会がある。`, `${ic}が追いかける。`, `背中を追うのは${ic}。`, `${ic}も力では負けていない。`])}`
      : `${say('G3', [`${ia}と、${ic}の争いか。`, `${ia}と、${ic}が有力。`, `${ia}に、${ic}が真っ向から挑む。`, `主役候補は2校。${ia}と、${ic}だ。`, `${ia}か、${ic}か。力は接近している。`])}${edge(a)}${short ? '' : `対する${edge(c)}`}`;
    const rest = [d, e].filter((t) => t && (short ? c.total - t.total <= 4 : c.total - t.total <= 14)).map((t) => at(t.id)).join('、');
    const more = rest ? say('MR', [`${rest}も侮れない。`, `${rest}も上位をうかがう。`, `${rest}が割って入る余地もある。`, `${rest}にも、勝ち上がる力がある。`, `${rest}の存在も不気味だ。`]) : '';
    const open = short ? undefined : b.list.map((t) => ({ t, foe: byId.get(slots[t.slot ^ 1]?.id ?? '') })).filter((x) => !league && x.foe && x.t.slot < x.foe.slot && !([x.t, x.foe].includes(a) && [x.t, x.foe].includes(c)))
      .map((x) => ({ ...x, v: Math.min(x.t.total, x.foe!.total) })).sort((x, y) => y.v - x.v || x.t.slot - y.t.slot)[0];
    const match = open && open.v >= order[Math.floor(order.length * 0.4)].total ? say('OP', [`初戦では、${at(open.t.id)}と${at(open.foe!.id)}の一戦に注目したい。`, `${at(open.t.id)}と${at(open.foe!.id)}の初戦は、いきなりの好カード。`, `初戦の${at(open.t.id)}対${at(open.foe!.id)}も見逃せない。`]) : '';
    return `${head}${main}${where}${more}${match}`;
  };
  const blockNotes = blocks.filter((b) => b.list.length).map((b): BlockNote => ({ label: b.label, count: b.list.length, ids: [...b.list].sort(strong).slice(0, 3).map((t) => t.id), text: blockText(b) }));

  // --- 注目の初戦（もう相手が決まっている試合だけ） ---
  const pairs = src.fields.flatMap((field) => field.bracket.league
    ? field.bracket.matches[0].flatMap((m) => (m.a && m.b ? [[m.a.id, m.b.id, field] as const] : []))
    : field.bracket.slots.flatMap((t, i, all) => (i % 2 === 0 && t && all[i + 1] ? [[t.id, all[i + 1]!.id, field] as const] : [])));
  const cards = pairs.map(([x, y, field]) => {
    const [a, b] = [byId.get(x)!, byId.get(y)!].sort(strong);
    return { a, b, field, v: a.total + b.total * 2 - Math.abs(a.total - b.total) };
  }).sort((p, q) => q.v - p.v || p.a.id.localeCompare(q.a.id)).slice(0, 3).map(({ a, b, field }): CardNote => {
    const gap = a.total - b.total;
    const lean = (t: Team): 'P' | 'B' | 'A' => (t.powers.pitching - t.powers.batting >= 2 ? 'P' : t.powers.batting - t.powers.pitching >= 2 ? 'B' : 'A');
    const [la, lb] = [lean(a), lean(b)];
    const [pa, pb] = [a, b].map((t) => t.men.find((p) => p.position === 'P'));
    const [sa, sb] = [a, b].map(starOf);
    const face = la === 'P' && lb === 'B' ? say('CPB', [`${at(a.id)}の投手陣を、${at(b.id)}の打線がどう攻略するか。`, `守る${at(a.id)}に、打つ${at(b.id)}。持ち味の違う両校がぶつかる。`, `${at(b.id)}の強打が、${at(a.id)}の投手陣に通じるか。`])
      : la === 'B' && lb === 'P' ? say('CBP', [`${at(a.id)}の打線に、${at(b.id)}の投手陣が挑む。`, `強打の${at(a.id)}を、${at(b.id)}が何点に抑えられるか。`, `${at(b.id)}は継投も使って、${at(a.id)}の勢いを止めたい。`])
      : la === 'B' && lb === 'B' ? say('CBB', ['打線に力のある両校で、点の取り合いも考えられる。', '強打のチームどうし。2桁安打の打ち合いもありそうだ。'])
      : pa && pb ? say('CP', [`${at(a.id)}の${who(pa)}と、${at(b.id)}の${who(pb)}の投げ合いが見もの。`, `${at(a.id)}の${who(pa)}と${at(b.id)}の${who(pb)}、両エースの出来が試合を左右する。`, `${at(a.id)}の${who(pa)}に、${at(b.id)}の${who(pb)}が投げ勝てるか。`, `1点が重い試合になりそうだ。${at(a.id)}は${who(pa)}、${at(b.id)}は${who(pb)}に託す。`, `先に主導権を握るのは、${at(a.id)}の${who(pa)}か、${at(b.id)}の${who(pb)}か。`]) : '';
    return {
      round: field.bracket.league ? `${field.label} 第1戦` : `${prefix ? `${field.label} ` : ''}${stage === 'PRE' ? (roundsOf(field.bracket) === 1 ? 'ブロック決勝' : '1回戦') : roundLabel(field.bracket.rounds, 0)}`,
      date: field.dates[0], a: a.id, b: b.id,
      text: `${face}${gap <= 2 ? say('C0', ['力は互角で、1点を争う展開になりそうだ。', '力の差はほとんどない。', '終盤までもつれる展開が予想される。', 'どちらに転んでもおかしくない。']) : gap <= 7 ? say('C1', [`地力では${at(a.id)}がやや上か。`, `${at(b.id)}は、先手を取って流れをつかみたい。`, `${at(b.id)}が序盤をしのげば、分からなくなる。`, `${at(a.id)}が押すが、${at(b.id)}にも勝機はある。`]) : say('C2', [`${at(b.id)}がどこまで食い下がるか。`, `${at(b.id)}は、失うものはない。思い切って向かっていきたい。`])}`,
      ...(isGrand(kind) && sa && sb ? { men: [guideMan(a, sa), guideMan(b, sb)] as [GuideMan, GuideMan] } : {}),
    };
  });

  // --- 見出しと全体展望 ---
  const [first, second, third] = order;
  const gaps = order.slice(0, 5).map((t) => first.total - t.total);
  const shape = gaps[1] >= 5 ? 'ONE' : third && gaps[2] - gaps[1] >= 3 ? 'TWO' : order[3] && gaps[2] <= 5 && gaps[3] - gaps[2] >= 3 ? 'THREE' : gaps[1] >= 3 || !order[3] ? 'LEAD' : 'MIXED';
  const goal = stage === 'PRE' ? '予選突破' : kind === 'SUMMER' ? '甲陽園' : isGrand(kind) ? '全国制覇' : kind === 'AUTUMN_AREA' ? 'センバツ' : '優勝';
  const [A, B, C] = [first, second, third].map((t) => (t ? at(t.id) : ''));
  const headline = stage === 'PRE'
    ? say(`HL${shape}`, [`${blocks.length}組の予選、軸は${A}`, `${A}が軸　${blocks.length}組で争う予選`, `${blocks.length}組の戦いが始まる　先頭に${A}`, `切符をつかむのは　${A}中心に${blocks.length}組`])
    : shape === 'ONE' ? say(`HL${shape}`, [`${A}が一歩リード　${B}が追う`, `本命は${A}　止めるのはどこか`, `${A}に死角はあるか　${B}が挑む`, `主役は${A}　包囲網の先頭に${B}`, `${A}を倒すのは誰だ　${goal}への道`])
    : shape === 'TWO' ? say(`HL${shape}`, [`${A}と${B}が双璧　${goal}への道`, `${A}か、${B}か　${goal}争いの軸`, `${A}と${B}　2強に挑むのはどこか`, `両雄並び立つ　${A}と${B}`])
    : shape === 'THREE' ? say(`HL${shape}`, [`${A}、${B}、${C}の3強が争う${goal}`, `3強の夏か　${A}、${B}、${C}`.replace('夏', kind === 'SUMMER' || kind === 'KOSHIEN' ? '夏' : kind.startsWith('AUTUMN') || kind === 'JINGU' ? '秋' : '春'), `${A}、${B}、${C}　三つどもえの${goal}争い`])
    : shape === 'LEAD' ? say(`HL${shape}`, [`${A}が中心　${B}${C ? `、${C}` : ''}が追う`, `先頭を走る${A}　${B}に逆転の力`, `半歩前に${A}　${B}との差はわずか`, `${A}が引っ張る　背後に${B}`])
    : say(`HL${shape}`, [`本命不在の混戦　${A}、${B}が上位をうかがう`, `どこが抜け出すか　${A}、${B}など有力校が横一線`, `群雄割拠　${A}、${B}が先頭集団`, `読めない大会　最後に笑うのは${A}か、${B}か`, `${A}も${B}も安泰ではない　大混戦の${goal}争い`, `1強なき戦い　${A}、${B}${C ? `、${C}` : ''}が上位候補`, `混戦を抜け出すのは　${A}、${B}に集まる視線`]);
  const field0 = src.fields[0];
  const open = src.fields.map((f) => f.dates[0]).sort((a, b) => toUtc(a) - toUtc(b))[0];
  const end = src.fields.map((f) => f.dates.at(-1)!).sort((a, b) => toUtc(b) - toUtc(a))[0];
  const stake = stage === 'PRE' ? `${teams.length}校が${blocks.length}組に分かれ、${CUP_FORMATS[ref.area].autumn.type === 'SEEDING' ? '県大会のシードをかけて戦う' : '次の舞台への切符を争う'}。`
    : kind === 'SUMMER' ? '甲陽園に進むのは、頂点に立った1校だけ。' : kind === 'AUTUMN_AREA' ? '来春のセンバツにつながる、大事な戦いになる。' : kind === 'JINGU' ? '優勝した学校の地区は、来春のセンバツの出場枠が1つ増える。' : isGrand(kind) ? `${teams.length}校が、日本一をかけて甲陽園に集う。` : '';
  const race = shape === 'ONE' ? stage === 'PRE' ? `力が抜けているのは${A}だ。` : say('R1', [`優勝候補の筆頭は${A}だ。`, `${A}が、投打の力で一歩抜けている。`, `まず名前が挙がるのは${A}。戦力の充実ぶりは、出場校の中でも目を引く。`, `${A}を中心に大会は動く。ほかの学校は、どう倒すかを考えることになる。`])
    : shape === 'TWO' ? say('R2', [`${A}と${B}が双璧。この2校を中心に回りそうだ。`, `${A}と${B}の2校が、ほかをリードする。`, `${A}と${B}。この2校の力が、頭ひとつ抜けている。`, `頂点に近いのは、${A}か${B}。両校を軸に展開しそうだ。`])
    : shape === 'THREE' ? say('R3', [`${A}、${B}、${C}の3強が抜けている。`, `${A}、${B}、${C}。上位は、この3校を中心に争われそうだ。`])
    : shape === 'LEAD' ? say('RL', [`${A}がややリードし、${B}${C ? `や${C}` : ''}が追う構図だ。`, `わずかに前を行くのは${A}。${B}${C ? `、${C}` : ''}との差は、大きくない。`, `${A}が先頭に立つが、${B}${C ? `や${C}` : ''}にも十分に手が届く。`])
    : say('RM', ['本命不在の混戦。どこが勝ち上がっても不思議ではない。', '有力校の力の差は小さく、激戦が予想される。', '絶対的な本命はいない。勢いをつかんだ学校が、そのまま頂点に立つかもしれない。', '優勝争いは横一線。1試合ごとに、勢力図が塗り替わりそうだ。']);
  const told = shape === 'THREE' || shape === 'MIXED' ? 3 : 2;
  const chase = order.slice(told, told + 4);
  const [near, far] = [chase.slice(0, 2), chase.slice(2)];
  const follow = near.length ? `${near.map((t) => intro(t)).join('、')}が続く。${far.length ? `${far.map((t) => intro(t)).join('、')}も${say('FR', ['上位をうかがう。', '力を秘めている。', '虎視眈々と上を狙う。', '勢いに乗れば怖い存在だ。', '差のない位置にいる。'])}` : ''}` : '';
  const named = new Set([...order.slice(0, told), ...chase].map((t) => t.id));
  const local = !numbered && stage === 'MAIN' ? order.slice(0, Math.ceil(teams.length / 3)).find((t) => t.school.isPublic && !named.has(t.id)) : undefined;
  if (local) named.add(local.id);
  const publicText = local ? say('PB', [`公立勢では、${intro(local)}に期待がかかる。`, `私立の強豪に挑む公立の代表格は、${intro(local)}だ。`, `公立では、${intro(local)}が面白い存在になる。`]) : '';
  const darkStar = dark && starOf(dark);
  const darkText = dark && darkStar && !named.has(dark.id) ? say('DK', [`伏兵は${at(dark.id)}。${whole(darkStar)}が力を出せば、上位を脅かす。`, `${whole(darkStar)}のいる${at(dark.id)}も、台風の目になりうる。`, `ダークホースを挙げるなら${at(dark.id)}。${whole(darkStar)}の存在が大きい。`, `不気味なのは${at(dark.id)}だ。${whole(darkStar)}が乗ってくると、手がつけられない。`]) : '';
  const bestMan = [...men].sort((a, b) => levelOf(b.player) - levelOf(a.player))[0];
  const face = bestMan && !named.has(bestMan.school) && bestMan.school !== dark?.id ? say('FC', [`選手では、${at(bestMan.school)}の${who(bestMan.player)}からも目が離せない。${bestMan.tag}だ。`, `個人では、${at(bestMan.school)}の${whole(bestMan.player)}が注目を集める。`]) : '';
  const groups = hard ? say('GR', [`組み合わせでは、${hard.label}に有力校が集まった。`, `抽選の結果、${hard.label}が激戦区になった。`, `序盤の注目は${hard.label}。力のある学校どうしが、早い段階で当たる。`]) : '';
  const close = stage === 'PRE' ? '' : say('END', ['ただ、前評判どおりに進まないのが高校野球。思わぬ学校の快進撃にも期待したい。', '一発勝負の戦いに、絶対はない。', '勢いに乗った学校が、一気に駆け上がることもある。', '最後のアウトを取るまで、何が起きるか分からない。それが高校野球だ。', '主役の座は、まだ誰のものでもない。', '積み重ねてきた練習の成果を、すべての学校が出し切ってほしい。']);
  const b0 = field0.bracket;
  const rule = [
    b0.zoned && !prefix ? `${b0.zoned.rounds}回戦までは、同じ地区の中で戦う。` : '',
    b0.redraw ? `${roundLabel(b0.rounds, b0.redraw.from[0])}からの組み合わせは、その前の回が終わってから抽選するため、どの組と当たるかはまだ分からない。` : '',
    b0.league ? '組ごとの総当たりで、順位を決める。' : '',
  ].join('');
  /** 初戦の日と相手 */
  const firstOf = (t: Team): string => {
    const { bracket: b, dates } = t.field;
    const foe = b.slots[t.slot ^ 1];
    // 不戦勝の間は、相手が決まらない
    let r = 0;
    while (r < b.rounds - 1 && b.slots.slice((t.slot >> r ^ 1) << r, ((t.slot >> r ^ 1) + 1) << r).every((x) => !x)) r++;
    const rivals = b.slots.slice((t.slot >> r ^ 1) << r, ((t.slot >> r ^ 1) + 1) << r).flatMap((x) => (x ? [x.id] : []));
    const when = `${roundLabel(b.rounds, r)}（${dates[r].month}/${dates[r].day}）`;
    return foe && !r ? `${when} 対 ${at(foe.id)}` : `${when} 対 ${rivals.map(at).join('と')}の勝者`;
  };
  // --- 甲子園だけの内容 ---
  const grand = isGrand(kind);
  const summer = kind === 'KOSHIEN';
  const opening = !grand ? '' : summer
    ? say('OS', [firstCup ? '白球を追う夏が、いよいよ甲陽園にやってくる。' : '白球を追う夏が、今年も甲陽園にやってくる。', '地方大会を勝ち抜いた代表校が、いよいよ聖地に集う。', '照りつける日差しと、アルプスの大声援。高校野球がいちばん熱くなる季節が来た。', '全国の頂点を決める戦いが、間もなく幕を開ける。'])
    : say('OW', [firstCup ? '春の訪れを告げる大会が、甲陽園で始まる。' : '春の訪れを告げる大会が、甲陽園に帰ってくる。', '冬を越えて力をつけた選手たちが、聖地の土を踏む。', '新しい季節の幕開けは、やはり甲陽園から。', '長い冬の練習の成果が、いよいよ試される。']);
  const fresh = grand ? teams.filter((t) => entry(t) === '初出場').sort((a, b) => a.id.localeCompare(b.id)) : [];
  // 数が多い年（第1回は全校）は、記事にはしない
  const freshText = !fresh.length || fresh.length > 4 ? '' : say('NW', [`初出場は${fresh.map((t) => at(t.id)).join('、')}。初めての聖地で、新しい歴史をつくれるか。`, `初めて甲陽園の土を踏むのは${fresh.map((t) => at(t.id)).join('、')}。思い切りの良さで、旋風を起こしたい。`]);
  const everyone = teams.flatMap((t) => t.men.map((player) => ({ t, player })));
  const found = grand ? bigOf(everyone, summer ? 'SUMMER' : 'SPRING') : null;
  const big = found && writeBig(found.name, found.list.map(({ t, player }) => ({ school: t.id, player, past: pastOf(t), entry: entry(t), first: firstOf(t) })), words, {
    label: summer ? '今年の夏' : '今年の春', year: cupYear, fastest: Math.max(...everyone.filter((x) => x.player.position === 'P').map((x) => speedOf(x.player))),
    meet: (a, b) => meet(byId.get(a)!, byId.get(b)!),
  });
  const bigText = big ? `そして今大会は、${big.men.map((m) => `${at(m.school)}の${who(m.player)}`).join('、')}の「${big.name}」がそろった。${say('BX', ['誰が主役になるのかも、大きな見どころだ。', '才能がぶつかり合う大会になる。'])}` : '';
  /** 表紙。特集の選手がいればその選手、いなければ注目選手から、学校が重ならないように */
  const cover: GuideMan[] = [];
  if (grand) for (const m of big?.men ?? [men[0], men.find((x) => x.role === 'F')!, ...[...men].sort((a, b) => levelOf(b.player) - levelOf(a.player))]) {
    if (cover.length < 4 && (big || (cover.length < 3 && !cover.some((x) => x.school === m.school)))) cover.push({ school: m.school, player: m.player, role: m.role, tag: m.tag, text: m.text, record: '' });
  }
  const faces = grand ? order.slice(0, told).flatMap((t) => (starOf(t) ? [guideMan(t, starOf(t)!)] : [])) : [];

  const lead = [`${opening}${race}${stake}`, ...order.slice(0, told).map(portrait), `${follow}${publicText}`, `${darkText}${bigText ? '' : face}`, freshText, bigText, `${groups}${rule}${b0.league ? '' : close}`].filter(Boolean);

  // --- 各校紹介 ---
  const prefAt = new Map(PREFECTURES.map((p, i) => [p.name, i]));
  const schools = !isGrand(kind) ? [] : [...teams].sort((a, b) => prefAt.get(a.school.prefecture)! - prefAt.get(b.school.prefecture)! || from(a).localeCompare(from(b), 'ja') || a.id.localeCompare(b.id)).map((t): SchoolPage => {
    const seen = [...t.men].filter((p) => p.position === 'P').slice(0, 1).concat(t.men.filter((p) => p.position !== 'P').slice(0, 2));
    return {
      id: t.id, from: from(t), block: PREFECTURES.find((p) => p.name === t.school.prefecture)!.block,
      entry: `${entry(t)}${ids.length && isCentury(ids, t.id) ? '・21世紀枠' : ''}`, road: '',
      text: `${wonBefore(t) ? `${wonBefore(t)}実績がある。` : ''}${pastOf(t).length ? `${pastEnd(pastOf(t)[0])}。` : ''}${words.trait(t, true)}チーム。${words.rest(t)}`,
      pitching: words.pitching(t), batting: words.batting(t),
      first: firstOf(t),
      men: seen.map((p) => guideMan(t, p)),
    };
  });

  return {
    ref, key, no: src.no, title: src.title, stage: src.stage, published, dates: [open, end], teams: teams.length, host: numbered && !src.host ? '' : src.host,
    headline, lead, faces, cover, big, marks, blockNote: rule, blocks: blockNotes, cards, men, schools, filled: new Set(),
  };
}

/** 各校紹介の、地方の見出し（その大会にある地方だけ） */
export const guideBlocks = (g: Guide): string[] => REGION_BLOCKS.filter((b) => g.schools.some((s) => s.block === b));
