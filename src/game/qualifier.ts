import { onIntakeChange } from '../core/newcomers';
import { onSchoolEdit } from '../core/schoolEdits';
import { START_YEAR, addDays, dateKey, fixedEventsFor, MILESTONES, milestonesFor, nextMilestone, summerDaysOf, toUtc, type FixedEvent, type GameDate } from '../core/calendar';
import { buildDhLineup, validStarters } from '../core/lineup';
import type { GameResult } from '../core/matchSim';
import { schoolYearOf } from '../core/opponents';
import { powerTotal } from '../core/schoolPower';
import { findSchool, isUnlisted, PREFECTURES, schoolsOf, type SchoolEntry } from '../core/schools';
import { bracketOf, champion, roundLabel, type Bracket, type BracketMatch, type TournamentTeam } from '../core/tournament';
import { drawBracket, matchKey, playBracket, type OwnGame, type SimTournament, type TournamentSquad } from '../core/tournamentSim';
import { SUMMER_ZONES, zoneOf } from '../data/cupZones';
import { drawSummer, ensureSeason, openDay, ownSeasonCup, seasonEvents, type SeasonKind } from './season';
import { cupMonths, cupPlainThrows, cupTraits } from './cupMonths';
import { moundDays } from './mound';
import { ownNote, type OwnNote } from './ownNote';
import type { GameState } from './state';
import type { U18Kind } from '../core/u18Cup';

/**
 * 夏の地方大会（甲子園をかけた県予選）と、49代表で戦う甲子園を、日程に沿って進める。
 *
 * 保存するのは、抽選で決まった枠と、自校が実際に戦った試合の結果だけ。
 * 他校同士の試合は、ゲームの種と名簿から毎回同じ結果になるので、日付から「何回戦まで終わったか」を求めて計算し直す。
 */
export interface QualifierState {
  /** 開催年 */
  year: number;
  areaId: string;
  /** 1回戦の枠の並び。「学校ID|打,守,投,走,安定度|シード」、空き枠は ''。戦力も残すので、大会中に学校データを見直しても結果は変わらない */
  slots: string[];
  /** 自校の終わった試合。matchKey → 結果 */
  games: Record<string, OwnGame>;
  /** 地区の中で戦う回と、抽選をやり直す回（Bracket と同じ）。ない大会と、この機能より前のセーブでは省く */
  zoned?: Bracket['zoned'];
  redraw?: Bracket['redraw'];
  /** 日程の版。北海道で省かれていれば、ほかの県と同じ7月13日に開幕していたころのセーブなので、その日程のまま続ける */
  v?: 2;
  /** 抽選の日の自校（大会ガイド用）。この機能より前のセーブにはない */
  note?: OwnNote;
}

type World = Pick<GameState, 'worldSeed' | 'date' | 'school' | 'roster' | 'lastGraduates' | 'lineup' | 'qualifier' | 'koshien' | 'season' | 'startYear' | 'moundSince' | 'growthSince' | 'cupOf'> & Partial<Pick<GameState, 'oldTraitsUntil' | 'formsSince'>>;

// ---------------------------------------------------------------------------
// 大会の単位と日程
// ---------------------------------------------------------------------------
export interface SummerArea {
  id: string;
  /** 「福岡大会」 */
  label: string;
  prefecture: string;
  schools: SchoolEntry[];
}

/** 夏の大会の単位。北海道と東京は2つに分かれる */
export function summerAreas(prefecture: string): SummerArea[] {
  const info = PREFECTURES.find((p) => p.name === prefecture)!;
  return prefecture === '北海道' || prefecture === '東京都'
    ? info.districts.map((d) => ({ id: `${prefecture}/${d}`, label: `${d}大会`, prefecture, schools: schoolsOf(prefecture).filter((s) => s.district === d) }))
    : [{ id: prefecture, label: `${prefecture.replace(/[都府県]$/, '')}大会`, prefecture, schools: schoolsOf(prefecture) }];
}

/** 自校が出る大会。一覧にない高校（自分で作った高校など）も、地元の大会に加わる */
export function homeArea(school: SchoolEntry): SummerArea {
  const areas = summerAreas(school.prefecture);
  const area = areas.find((a) => a.id.endsWith(`/${school.district}`)) ?? areas[0];
  return isUnlisted(school.id) ? { ...area, schools: [...area.schools, school] } : area;
}

/** 夏の大会での、学校の地区（支部）。地区に分かれない県では '' */
export const summerZone = (s: SchoolEntry): string => (SUMMER_ZONES[s.prefecture] ? zoneOf(SUMMER_ZONES[s.prefecture], s) : '');

export const cupTitle = (area: Pick<SummerArea, 'label'>): string => `夏の${area.label}`;
/** 夏の選手権の回数。ゲームを始めた年が第1回 */
export const cupNumber = (year: number): number => year - START_YEAR + 1;

const OPENING = '夏の地方予選';
/** 開幕から決勝までの日数 */
const SPAN = 15;

/** 大会の抽選の日。area は SummerArea の id（calendar.ts の fixedEventsFor と同じ） */
export function drawDate(year: number, area: string): GameDate {
  const e = fixedEventsFor(area).find((x) => x.kind === 'DRAW_CEREMONY')!;
  return { year, month: e.month, day: e.day };
}

/** 開幕日から決勝までに、休みの日をはさんで各回を割りふる */
const spread = (rounds: number, open: GameDate, span: number): GameDate[] =>
  Array.from({ length: rounds }, (_, r) => addDays(open, Math.round((span * r) / Math.max(1, rounds - 1))));

/** 地方大会の各回の日 */
export function roundDates(rounds: number, year: number, area: string): GameDate[] {
  const days = summerDaysOf(area, year);
  if (days && rounds <= days.length) return days.slice(-rounds);
  const open = milestonesFor(area).find((m) => m.label === OPENING)!;
  return spread(rounds, { year, month: open.month, day: open.day }, SPAN);
}

/**
 * 自校の大会の日程の id。ふつうは大会の id と同じ。
 * 北海道の夏が7月13日に開幕していたころのセーブで、今年の大会が始まっているか、今の開幕の日を過ぎているときは、県の名前だけを返し、全国共通の日程のまま続ける
 */
export function homeDays(w: Pick<World, 'date' | 'school' | 'qualifier'>): string {
  const { id, prefecture } = homeArea(w.school);
  if (!summerDaysOf(id, w.date.year)) return id;
  const { date, qualifier } = w;
  const old = qualifier?.year === date.year ? !qualifier.v : !reached(openingOf(date.year, id), date) && reached(openingOf(date.year, prefecture), date);
  return old ? prefecture : id;
}
/** 開幕の日 */
export const openingOf = (year: number, area: string): GameDate => summerDaysOf(area, year)?.[0] ?? roundDates(1, year, area)[0];

/** 甲子園は8月5日に開幕し、18日間で決勝まで行う。抽選はその3日前 */
const KOSHIEN_OPEN = MILESTONES.find((m) => m.label === '夏の甲陽園')!;
const KOSHIEN_SPAN = 17;
export const KOSHIEN_ID = 'KOSHIEN';
export const koshienDrawDate = (year: number): GameDate => addDays({ year, month: KOSHIEN_OPEN.month, day: KOSHIEN_OPEN.day }, -3);
export const koshienDates = (year: number, rounds = 6): GameDate[] => spread(rounds, { year, month: KOSHIEN_OPEN.month, day: KOSHIEN_OPEN.day }, KOSHIEN_SPAN);

const reached = (now: GameDate, day: GameDate): boolean => toUtc(now) >= toUtc(day);
export const cupSeed = (w: Pick<World, 'worldSeed'>, year: number, areaId: string): string => `cup/${w.worldSeed}/${year}/${areaId}`;

// ---------------------------------------------------------------------------
// 抽選（保存する形）
// ---------------------------------------------------------------------------
export const pack = (t: TournamentTeam | null, s: SchoolEntry | undefined): string =>
  t && s ? `${t.id}|${[s.powers.batting, s.powers.defense, s.powers.pitching, s.powers.running, s.steadiness].join()}|${t.seed ?? ''}` : '';

interface Entry {
  team: TournamentTeam;
  school: SchoolEntry;
}

export function unpack(slot: string, own: SchoolEntry): Entry | null {
  if (!slot) return null;
  const [id, values, seed] = slot.split('|');
  const base = id === own.id ? own : findSchool(id) ?? { ...schoolsOf(own.prefecture)[0], id, name: id.replace(/^s\d+_/, '') };
  const [batting, defense, pitching, running, steadiness] = values.split(',').map(Number);
  const powers = { batting, defense, pitching, running };
  return { team: { id, name: base.name, seed: seed ? Number(seed) : undefined }, school: { ...base, powers, steadiness, total: powerTotal(powers) } };
}

/** 抽選会：今年の夏の大会の組み合わせを決める */
export function drawQualifier(w: World): QualifierState {
  const area = homeArea(w.school);
  const { year } = w.date;
  const schools = new Map(area.schools.map((s) => [s.id, s]));
  // 春季大会の上位がシードになる。春季大会のない年は、戦力の順
  const seed = cupSeed(w, year, area.id);
  const { slots, zoned, redraw } = drawSummer(w, area.prefecture, area.schools, year, seed);
  const v = summerDaysOf(area.id, year) && homeDays(w) === area.id;
  return { year, areaId: area.id, ...(v ? { v: 2 as const } : {}), slots: slots.map((t) => pack(t, t ? schools.get(t.id) : undefined)), games: {}, ...(zoned ? { zoned } : {}), ...(redraw ? { redraw } : {}), note: ownNote(w) };
}

/**
 * 抽選会を過ぎているのに組み合わせがなければ、決める（この機能より前のセーブの続きなど）。
 * もう開幕しているときは、途中から出ることはできないので、来年を待つ。
 */
export function ensureQualifier(s: World): void {
  const { year } = s.date;
  if (s.qualifier?.year === year) return;
  const days = homeDays(s);
  if (reached(s.date, drawDate(year, days)) && reached(openingOf(year, days), s.date)) s.qualifier = drawQualifier(s);
}

// ---------------------------------------------------------------------------
// 夏の甲子園の代表校
// ---------------------------------------------------------------------------
/** 49の地方大会の優勝校。どの大会も終わっている日（抽選の日より後）に使う。全国の試合を計算するので、初めては時間がかかる */
function koshienSchools(w: World): SchoolEntry[] {
  return allSummerAreas().map((a) => {
    const id = (isOthers(w, a) ? winners.get(winnerKey(w, schoolYearOf(w.date), a.id)) : undefined) ?? champion(summerSim(w, a).bracket)!.id;
    return id === w.school.id ? w.school : a.schools.find((s) => s.id === id)!;
  });
}
const allSummerAreas = (): SummerArea[] => PREFECTURES.flatMap((p) => summerAreas(p.name));
/** 自校の試合が入らない地方大会か */
const isOthers = (w: World, a: SummerArea): boolean => a.id !== homeArea(w.school).id || !currentQualifier(w);
/** その地方大会の結果。自校が出そびれた年は、自校を除いて地元の代表を決める */
const summerSim = (w: World, a: SummerArea): SimTournament => (a.id !== homeArea(w.school).id ? otherQualifier(w, a)
  : currentQualifier(w)?.sim ?? otherQualifier(w, { ...a, schools: a.schools.filter((s) => s.id !== w.school.id) }));

/** 抽選の前に、49の地方大会を1つずつ計算しておく。1つ終わるごとに止まるので、間に画面を動かせる。優勝校は控えに残り、drawKoshien がそのまま使う */
export function* prepareKoshien(w: World): Generator<number> {
  const areas = allSummerAreas();
  for (const [i, a] of areas.entries()) {
    summerSim(w, a);
    yield (i + 1) / areas.length;
  }
}

export const koshienBracket = (w: World, year: number, schools: SchoolEntry[]): Bracket => drawBracket(schools, cupSeed(w, year, KOSHIEN_ID), 0);

/** 甲子園の抽選会。自校が代表のときだけ、組み合わせを保存する */
export function drawKoshien(w: World): QualifierState {
  const { year } = w.date;
  const schools = koshienSchools(w);
  const byId = new Map(schools.map((s) => [s.id, s]));
  return { year, areaId: KOSHIEN_ID, slots: koshienBracket(w, year, schools).slots.map((t) => pack(t, t ? byId.get(t.id) : undefined)), games: {}, note: ownNote(w) };
}

/** 自校が代表に決まり、まだ甲子園の組み合わせが決まっていない */
export const awaitsKoshien = (w: World): boolean =>
  w.koshien?.year !== w.date.year && currentQualifier(w)?.status === 'CHAMPION' && !reached(w.date, addDays(koshienDates(w.date.year)[0], 1));

/** 抽選の日になったのに、まだ抽選会に参加していない（参加を押す前に閉じたときも、ここへ戻る） */
export const drawWaits = (w: World): boolean => awaitsKoshien(w) && reached(w.date, koshienDrawDate(w.date.year));

/** 行事の日程。代表になった年だけ、甲子園の抽選会が加わる */
export function schoolEvents(w: World): readonly FixedEvent[] {
  const base = [...fixedEventsFor(homeDays(w)), ...seasonEvents(w).map((e): FixedEvent => ({ ...e, kind: 'CUP_DRAW' }))];
  const opening = openingDay(w);
  if (opening) base.push({ month: opening.month, day: opening.day, kind: 'KOSHIEN_OPENING', label: `${opening.month === 8 ? '夏の甲陽園' : '春のセンバツ'} 開会式` });
  if (!awaitsKoshien(w)) return base;
  const { month, day } = koshienDrawDate(w.date.year);
  return [...base, { month, day, kind: 'KOSHIEN_DRAW', label: '夏の甲陽園 組み合わせ抽選会' }];
}

/** 出場が決まっている全国大会（甲子園）の、開会式の日。出ない年は null */
function openingDay(w: World): GameDate | null {
  if (awaitsKoshien(w) || currentKoshien(w)) return koshienDates(w.date.year)[0];
  const spring = w.season?.senbatsu;
  return spring?.own && spring.year === schoolYearOf(w.date) ? openDay('SENBATSU', spring.year) : null;
}

/**
 * 1大会の計算には、出た学校すべての名簿と試合が入っていて重い（地方大会で平均約3MB）。全部残すと、遊び続けるうちに端末のメモリーが足りなくなる。
 * 使ったのが新しいものだけを残して、古いものから捨てる。同じ種なので、捨てたものを作り直しても結果は変わらない
 */
function recall(sims: Map<string, SimTournament>, kept: number, key: string, make: () => SimTournament): SimTournament {
  const sim = sims.get(key) ?? make();
  sims.delete(key);
  sims.set(key, sim);
  while (sims.size > kept) sims.delete(sims.keys().next().value!);
  return sim;
}
/** 残しておく数。前の回までの結果と見比べる分と、記録室で行き来する分があればよい */
export const SIMS_KEPT = { NATIONAL: 3, SUMMER: 12 } as const;
const nationals = new Map<string, SimTournament>();
/** 今年の夏の甲子園。今日までに終わった試合だけが入っている。抽選の前なら null */
export function nationalKoshien(w: World): SimTournament | null {
  const year = schoolYearOf(w.date);
  // 抽選会に参加するまでは、まだ決まっていない（ここで計算すると、その間だけ画面が止まる）
  if (!reached(w.date, koshienDrawDate(year)) || drawWaits(w)) return null;
  const mine = currentKoshien(w);
  if (mine) return mine.sim;
  const seed = cupSeed(w, year, KOSHIEN_ID);
  const passed = koshienDates(year).filter((d) => reached(w.date, d)).length;
  const plainThrows = cupPlainThrows(w, koshienDates(year)[0]);
  const key = `${seed}/${w.school.id}/${passed}${plainThrows ? '/plain' : ''}`;
  return recall(nationals, SIMS_KEPT.NATIONAL, key, () => {
    const schools = koshienSchools(w);
    return playBracket(koshienBracket(w, year, schools), schools, seed, { worldSeed: w.worldSeed, schoolYear: year, months: cupMonths(w, koshienDates(year)[0]), plainThrows }, { rounds: passed, days: moundDays(w, koshienDates(year)), koshien: true });
  });
}

// ---------------------------------------------------------------------------
// 今の状態
// ---------------------------------------------------------------------------
/** 自校の、ある回の試合 */
export interface OwnMatch {
  round: number;
  name: string;
  date: GameDate;
  /** 相手。前の回が終わるまでは決まらない */
  opponent: SchoolEntry | null;
  /** 不戦勝で次の回へ進む */
  bye: boolean;
  /** 終わっていれば、自校と相手の得点 */
  score: { mine: number; theirs: number; won: boolean } | null;
}

export interface Qualifier {
  kind: 'SUMMER' | 'KOSHIEN' | SeasonKind | U18Kind;
  /** 開催年。春の選抜は、前の年の秋と同じ年度 */
  year: number;
  /** 「夏の福岡大会」「夏の甲子園」 */
  title: string;
  /** せまい枠で回戦の前に付ける文字。「夏の」「甲子園」 */
  short: string;
  /** 優勝すると手に入るもの。「甲子園」「全国制覇」 */
  goal: string;
  /** 会場を決める県。甲子園では使わない */
  prefecture: string;
  dates: GameDate[];
  /** 今日までに終わった試合だけが入っている */
  sim: SimTournament;
  school: (id: string) => SchoolEntry | undefined;
  /** WAIT＝次の段階の組み合わせを待っている、THROUGH＝上の大会への出場を決めて終わった */
  status: 'ALIVE' | 'OUT' | 'CHAMPION' | 'WAIT' | 'THROUGH';
  /** 自校の1回戦からの歩み。負けた回まで、勝ち残っていれば決勝まで */
  path: OwnMatch[];
  /** 次に戦う試合。負けたか優勝したら null */
  next: OwnMatch | null;
  /** 自校の終わった試合をつける所（保存する形の中） */
  games?: Record<string, OwnGame>;
  // --- ここから下は、段階に分かれている大会（春季・秋季など）だけ ---
  /** 今の段階。「予選 Cブロック」「県大会」 */
  stage?: string;
  stageId?: string;
  /** 前の段階までの試合 */
  earlier?: OwnMatch[];
  /** 大会を終えたときや、次を待っているときの知らせ */
  news?: string;
  upcoming?: { label: string; date: GameDate };
  /** 「優勝まで あと3勝」の代わりに出す言葉 */
  count?: string;
}

const cached = new Map<string, { key: string; sim: SimTournament }>();

const ownMatchAt = (b: Bracket, slot: number, round: number): BracketMatch => b.matches[round][slot >> (round + 1)];

/** 自校の部員は大会中も変わるので、いつも今の名簿を見せる。卒業したばかりの3年生も、記録には残っている */
export function ownSquad(w: Pick<World, 'roster' | 'lastGraduates' | 'lineup'>): TournamentSquad {
  const roster = [...w.roster, ...w.lastGraduates.filter((g) => !w.roster.some((p) => p.id === g.id))];
  const lineup = validStarters(w.lineup) && w.lineup.every((l) => w.roster.some((p) => p.id === l.playerId)) ? w.lineup : buildDhLineup(w.roster);
  return { roster, starters: lineup };
}

/** 1つのトーナメント（リーグ戦）での、自校の歩み */
export function pathOf(
  { bracket }: Pick<SimTournament, 'bracket'>, games: Record<string, OwnGame>, dates: readonly GameDate[], me: string,
  school: (id: string) => SchoolEntry | undefined, name = (round: number): string => roundLabel(bracket.rounds, round),
): Pick<Qualifier, 'path' | 'next'> & { status: 'ALIVE' | 'OUT' | 'CHAMPION' } {
  const { rounds, league } = bracket;
  const slot = bracket.slots.findIndex((t) => t?.id === me);
  const path: OwnMatch[] = [];
  let status: 'ALIVE' | 'OUT' | 'CHAMPION' = 'ALIVE';
  for (let round = 0; round < rounds; round++) {
    const m = league ? bracket.matches[round].find((x) => x.a?.id === me || x.b?.id === me) : ownMatchAt(bracket, slot, round);
    const bye = !m || m.isBye;
    const mineIsA = m?.a?.id === me;
    const rival = mineIsA ? m?.b : m?.a;
    const g = m && games[matchKey(m)]?.game;
    const [mine, theirs] = g ? (mineIsA ? [g.scoreA, g.scoreB] : [g.scoreB, g.scoreA]) : [0, 0];
    const score = g ? { mine, theirs, won: g.winnerId === me } : null;
    path.push({ round, name: name(round), date: dates[round], opponent: (!bye && rival && school(rival.id)) || null, bye, score });
    if (league) continue;
    if (score && !score.won) {
      status = 'OUT';
      break;
    }
    if (round === rounds - 1 && (score || bye)) status = 'CHAMPION';
  }
  const next = status === 'ALIVE' ? path.find((p) => !p.bye && !p.score) ?? null : null;
  return { path, status, next };
}

/** 自校の今年度の夏の大会。抽選の前なら null */
export function currentQualifier(w: World): Qualifier | null {
  const q = w.qualifier;
  const home = homeArea(w.school);
  if (!q || q.areaId !== home.id) return null;
  return cupOf(w, q, roundDates(Math.log2(q.slots.length), q.year, q.v || !summerDaysOf(home.id, q.year) ? home.id : home.prefecture), { kind: 'SUMMER', title: cupTitle(home), short: '夏の', goal: '甲陽園', prefecture: home.prefecture });
}

/** 自校が出る今年の夏の甲子園。代表でないか、抽選の前なら null */
export function currentKoshien(w: World): Qualifier | null {
  const q = w.koshien;
  return q ? cupOf(w, q, koshienDates(q.year, Math.log2(q.slots.length)), { kind: 'KOSHIEN', title: '夏の甲陽園', short: '甲陽園', goal: '全国制覇', prefecture: '' }) : null;
}

/** 自校が出ている（出ていた）今年度の大会のうち、いちばん新しいもの */
export function currentCup(w: World): Qualifier | null {
  // 日本代表の見え方（game/national.ts）では、代表の大会だけがある
  if (w.cupOf) return w.cupOf();
  const season = (kinds: readonly SeasonKind[]) => {
    for (const k of kinds) {
      const cup = ownSeasonCup(w, k);
      if (cup) return cup;
    }
    return null;
  };
  return season(['SENBATSU', 'JINGU', 'AUTUMN_AREA', 'AUTUMN']) ?? currentKoshien(w) ?? currentQualifier(w) ?? season(['SPRING_AREA', 'SPRING']);
}
/** 今年度に自校が出た大会すべて（始まった順） */
export const ownCups = (w: World): Qualifier[] =>
  [...(['SPRING', 'SPRING_AREA'] as const).map((k) => ownSeasonCup(w, k)), currentQualifier(w), currentKoshien(w), ...(['AUTUMN', 'AUTUMN_AREA', 'JINGU', 'SENBATSU'] as const).map((k) => ownSeasonCup(w, k))].flatMap((c) => c ?? []);

function cupOf(w: World, q: QualifierState, dates: GameDate[], about: Pick<Qualifier, 'kind' | 'title' | 'short' | 'goal' | 'prefecture'>): Qualifier | null {
  if (q.year !== schoolYearOf(w.date)) return null;
  const entries = q.slots.map((s) => unpack(s, w.school));
  const schools = new Map(entries.flatMap((e) => (e ? [[e.team.id, e.school] as const] : [])));
  if (!schools.has(w.school.id)) return null;

  const passed = dates.filter((d) => reached(w.date, d)).length;
  const seed = cupSeed(w, q.year, q.areaId);
  const plainThrows = cupPlainThrows(w, dates[0]);
  const key = [seed, passed, cupTraits(w, about.kind, q.year), plainThrows, ...Object.entries(q.games).map(([k, { game: g }]) => `${k}:${g.scoreA}-${g.scoreB}`)].join();
  let known = cached.get(about.kind);
  if (known?.key !== key) {
    const bracket = { ...bracketOf(entries.map((e) => e?.team ?? null)), ...(q.zoned ? { zoned: q.zoned } : {}), ...(q.redraw ? { redraw: q.redraw } : {}) };
    const sim = playBracket(bracket, [...schools.values()], seed, { worldSeed: w.worldSeed, schoolYear: q.year, months: cupMonths(w, dates[0]), oldTraits: cupTraits(w, about.kind, q.year), plainThrows }, {
      rounds: passed,
      days: moundDays(w, dates),
      mercy: about.kind === 'SUMMER',
      koshien: about.kind === 'KOSHIEN',
      own: { schoolId: w.school.id, games: new Map(Object.entries(q.games)) },
    });
    cached.set(about.kind, (known = { key, sim }));
  }
  const { sim } = known;
  sim.squads.set(w.school.id, ownSquad(w));
  return { ...about, year: q.year, dates, sim, school: (id) => schools.get(id), games: q.games, ...pathOf(sim, q.games, dates, w.school.id, (id) => schools.get(id), (round) => `${q.zoned && round < q.zoned.rounds ? `${summerZone(w.school)}地区 ` : ''}${roundLabel(sim.bracket.rounds, round)}`) };
}

/** 自校が勝ち残っている大会が、もう始まっているか。開幕の日から、自校の最後の試合が終わるまでは練習試合を組めない */
export function cupInProgress(w: World): Qualifier | null {
  const cup = currentCup(w);
  return cup?.next && reached(w.date, cup.dates[0]) ? cup : null;
}

/** 今日戦う公式戦。戦い終えるまで、日付は進められない */
export function matchToday(w: World): { cup: Qualifier; match: OwnMatch & { opponent: SchoolEntry } } | null {
  const cup = currentCup(w);
  const match = cup?.next;
  return cup && match?.opponent && reached(w.date, match.date) ? { cup, match: { ...match, opponent: match.opponent } } : null;
}

/** 日程進行が止まる、自校の公式戦の日 */
export function officialMatchDates(w: World): Set<string> {
  const next = currentCup(w)?.next;
  return new Set(next ? [dateKey(next.date)] : []);
}

/** 今日の公式戦の結果をつける。first は、自校が先攻（result の A）か。今日の試合でなければ何もしない */
export function recordOfficialMatch(s: World, result: GameResult, first = false): boolean {
  const due = matchToday(s);
  if (!due?.cup.games) return false;
  const { sim } = due.cup;
  const m = sim.bracket.matches[due.match.round].find((x) => x.a?.id === s.school.id || x.b?.id === s.school.id)!;
  // 表の上側（a）を A にして残す。上側の学校が後攻だったら、A と B を入れかえる
  const game: GameResult = (m.a!.id === s.school.id) !== first
    ? {
        ...result, aBatsLast: true,
        scoreA: result.scoreB, scoreB: result.scoreA, lineScoreA: result.lineScoreB, lineScoreB: result.lineScoreA,
        hitsA: result.hitsB, hitsB: result.hitsA, errorsA: result.errorsB, errorsB: result.errorsA, boxA: result.boxB, boxB: result.boxA,
      }
    : result;
  due.cup.games[matchKey(m)] = { opponentId: due.match.opponent.id, game };
  if (s.cupOf) return true;
  // 段階に分かれている大会は、この試合で次の段階の組み合わせが決まることがある
  ensureSeason(s);
  return true;
}

// ---------------------------------------------------------------------------
// 予定・よその大会
// ---------------------------------------------------------------------------
/** 次の大会や公式戦と、それまでの日数。short は、せまい枠に出す短い名前 */
export function nextOfficial(w: World): { label: string; short: string; daysLeft: number; date: GameDate } {
  const cup = currentCup(w);
  if (cup?.next) return { label: `${cup.title} ${cup.next.name}`, short: `${cup.short}${cup.next.name.replace(/^.+地区 /, '')}`, date: cup.next.date, daysLeft: Math.max(0, Math.round((toUtc(cup.next.date) - toUtc(w.date)) / 86_400_000)) };
  if (cup?.upcoming) return { label: `${cup.title} ${cup.upcoming.label}`, short: cup.upcoming.label, date: cup.upcoming.date, daysLeft: Math.round((toUtc(cup.upcoming.date) - toUtc(w.date)) / 86_400_000) };
  const n = nextMilestone(w.date, homeDays(w));
  return { label: n.milestone.label, short: n.milestone.label, daysLeft: n.daysLeft, date: n.date };
}

/** その大会の、今年度の組み合わせがもう決まっているか */
export const isDrawn = (w: Pick<World, 'date' | 'school' | 'qualifier'>, area: SummerArea): boolean => reached(w.date, drawDate(schoolYearOf(w.date), daysOf(w, area)));
const daysOf = (w: Pick<World, 'date' | 'school' | 'qualifier'>, area: SummerArea): string => (area.id === homeArea(w.school).id ? homeDays(w) : area.id);

const others = new Map<string, SimTournament>();
/** よその地方大会（cupSeed）→ 優勝校のID。大会の計算を捨てたあとも、甲子園の代表校を決めるのに使う。49大会の2年分 */
const winners = new Map<string, string>();
const WINNERS_KEPT = 98;
const winnerKey = (w: World, year: number, areaId: string): string => `${cupSeed(w, year, areaId)}${cupTraits(w, 'SUMMER', year) ? '/old' : ''}/${w.formsSince ?? ''}`;
/** 残っている計算の数（テスト用） */
export const simsHeld = (): { national: number; summer: number; winners: number } => ({ national: nationals.size, summer: others.size, winners: winners.size });
// 校名を直したら、前の校名で作った控えを捨てる（同じ種なので、作り直しても結果は変わらない）
const forget = () => { for (const m of [nationals, cached, others, winners]) m.clear(); };
onSchoolEdit(forget);
onIntakeChange(forget);
/** よその地方大会。今日までに終わった回だけを行う */
export function otherQualifier(w: World, area: SummerArea): SimTournament {
  const year = schoolYearOf(w.date);
  const seed = cupSeed(w, year, area.id);
  const bracket = drawSummer(w, area.prefecture, area.schools, year, seed);
  const dates = roundDates(bracket.rounds, year, daysOf(w, area));
  const passed = dates.filter((d) => reached(w.date, d)).length;
  const oldTraits = cupTraits(w, 'SUMMER', year);
  const plainThrows = cupPlainThrows(w, dates[0]);
  const sim = recall(others, SIMS_KEPT.SUMMER, `${seed}/${passed}${oldTraits ? '/old' : ''}${plainThrows ? '/plain' : ''}`, () =>
    playBracket(bracket, area.schools, seed, { worldSeed: w.worldSeed, schoolYear: year, months: cupMonths(w, dates[0]), oldTraits, plainThrows }, { rounds: passed, mercy: true, days: moundDays(w, dates) }));
  const top = champion(sim.bracket);
  const key = winnerKey(w, year, area.id);
  if (top && !winners.has(key)) {
    winners.set(key, top.id);
    if (winners.size > WINNERS_KEPT) winners.delete(winners.keys().next().value!);
  }
  return sim;
}

/** ある年度の夏の大会を、決勝まで終えたもの。まだ終わっていなければ null */
export function summerOf(w: World, area: SummerArea, year: number): SimTournament | null {
  const end = koshienDrawDate(year);
  if (!reached(w.date, end)) return null;
  const then = { ...w, date: end };
  const own = area.id === homeArea(w.school).id ? currentQualifier(then) : null;
  const sim = own?.sim ?? otherQualifier(then, { ...area, schools: area.schools.filter((s) => s.id !== w.school.id) });
  return champion(sim.bracket) ? sim : null;
}
