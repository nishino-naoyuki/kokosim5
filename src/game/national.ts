/**
 * 日本代表の監督。夏の甲子園で8強に入った監督のうち、名声度（fame.ts）がいちばん高い人に依頼が来る。
 * 引き受けると20人を選び、夏の終わりの国際大会を戦う。
 * 決めごとは doc/national_team_specification.md。
 *
 * 保存するのは、オファーの状態・選んだ20人（能力ごと写す）・オーダー・日本の試合の結果だけ。
 * ほかの国の名簿と試合は、ゲームの種から毎回同じ結果になる。
 * 終わった大会は、年ごとに短い控え（nationalKept.ts）を nationalPast に残す。
 */
import { chooseBench, numberBench } from '../core/bench';
import { addDays, dateKey, START_YEAR, toUtc, type FixedEvent, type GameDate } from '../core/calendar';
import { conditionOn } from '../core/condition';
import { reachesOf } from '../core/fame';
import { buildDhLineup, validStarters, type LineupSlot } from '../core/lineup';
import { autoPick, callCandidates, pickProblem, type Candidate } from '../core/nationPick';
import { nationUniform, otherSide, type WearSide } from '../data/nationKits';
import { codeOf, JAPAN_ID, nationEntry, nationId, NATION_SQUAD } from '../core/nationTeam';
import { activeMonsters, createOpponentRoster, schoolYearOf } from '../core/opponents';
import { withStarter } from '../core/pitcherRest';
import { Rng } from '../core/rng';
import { findSchool, type SchoolEntry } from '../core/schools';
import { matchKey, tournamentRecords, type OwnGame, type PlayerRecord, type TournamentSquad } from '../core/tournamentSim';
import type { Player } from '../core/types';
import { nationSquad, playU18, roundNameOf, stageOfMatch, U18_FORMAT, u18Dates, u18KindOf, u18Today, type U18Kind, type U18Run } from '../core/u18Cup';
import { u18RulesOf } from '../core/u18Rules';
import { MLB_PARKS } from '../render/mlb';
import { getAllStadiumCatalog, type StadiumSpec } from '../render/stadium';
import { keepFame, rankFame, type FameRank } from './fame';
import { fixtureKey, onTheDay, type Fixture } from './fixture';
import type { PlayedMatch } from './history';
import { cupPlainThrows } from './cupMonths';
import { dayNumber } from './mound';
import { keptOf, type KeptCup } from './nationalKept';
import { currentKoshien, nationalKoshien, pathOf, type OwnMatch, type Qualifier } from './qualifier';
import type { GameState } from './state';

/** 選んだ選手の、所属の高校 */
export interface PickedFrom {
  schoolId: string;
  school: string;
  prefecture: string;
}
export interface NationalTeam {
  roster: Player[];
  from: Record<string, PickedFrom>;
  jersey: Record<string, number>;
  lineup?: LineupSlot[];
  dh?: boolean;
}
export interface NationalState {
  /** 大会の年 */
  year: number;
  /**
   * OFFERED＝返事待ち、ACCEPTED＝引き受けて、まだ20人を選んでいない、PICKED＝選び終えた、
   * DECLINED＝断った、CPU＝オファーのない年。下の2つは、別の監督の日本代表が戦う
   */
  status: 'OFFERED' | 'ACCEPTED' | 'PICKED' | 'DECLINED' | 'CPU';
  /** SENBATSU＝選抜の優勝で依頼が来ていたころのセーブで、春に来た依頼。今は、夏のあとに名声度で決まる */
  by?: 'KOSHIEN' | 'SENBATSU';
  /** 夏の甲子園の8強の監督の名声度。高い順 */
  fame?: FameRank[];
  team?: NationalTeam;
  /** 日本が着るユニフォーム。省くとホーム。相手は、もう一方を着る */
  wear?: WearSide;
  /** 日本の終わった試合（自分が監督の年だけ）。matchKey → 結果 */
  games: Record<string, OwnGame>;
  history: PlayedMatch[];
  /** 歴代の成績に残した */
  done?: true;
}
/** 終わった大会の成績 */
export interface NationalResult {
  year: number;
  kind: U18Kind;
  /** 優勝から順の国の記号 */
  order: string[];
  /** 決勝の得点（優勝した国が先） */
  score: string;
  /** 自分が日本代表の監督だった */
  mine: boolean;
  /** 夏の甲子園の8強の監督の名声度。名声度ができる前の大会には無い */
  fame?: FameRank[];
  /** 試合・順位表・代表20人の控え。残し始める前の大会には無い */
  kept?: KeptCup;
}

/** 代表を選ぶ日。夏の甲子園の決勝の翌日 */
export const PICK_DAY = { month: 8, day: 23 } as const;
const pickDay = (year: number): GameDate => ({ year, ...PICK_DAY });
const reached = (now: GameDate, day: GameDate): boolean => toUtc(now) >= toUtc(day);
const lastDay = (year: number): GameDate => u18Dates(u18KindOf(year), year).at(-1)!;

/** 大会の回数。ゲームで初めて行う年が第1回で、2年に1度 */
export const u18Number = (year: number): number => Math.floor((year - START_YEAR) / 2) + 1;
export const u18Title = (year: number): string => U18_FORMAT[u18KindOf(year)].title;

// ---------------------------------------------------------------------------
// 候補と選考
// ---------------------------------------------------------------------------
const called = new Map<string, { list: Candidate[]; records: Map<string, PlayerRecord> }>();
const calledKey = (s: GameState, played: number): string =>
  [s.worldSeed, schoolYearOf(s.date), s.school.id, played, dateKey(s.date), ...s.roster.map((p) => p.injury?.daysRemaining ?? '')].join();
/** 候補をもう計算してあるか。読み込んだ直後は、全国の夏の大会を計算し直すので数秒かかる */
export const candidatesReady = (s: GameState): boolean => [...called.keys()].some((k) => k === calledKey(s, Number(k.split(',')[3])));
/** days 日進める間に、代表を選ぶ日（全国の候補の計算に数秒かかる）をまたぐか */
export const awaitsNational = (s: GameState, days: number): boolean =>
  !reached(s.date, pickDay(s.date.year)) && reached(addDays(s.date, days), pickDay(s.date.year));
/** 代表候補と、その夏の甲子園の成績。甲子園に出た49校の選手・全国の怪物・自校の部員から選ぶ */
export function candidatesOf(s: GameState): { list: Candidate[]; records: ReadonlyMap<string, PlayerRecord> } {
  const year = schoolYearOf(s.date);
  const sim = nationalKoshien(s);
  if (!sim) return { list: [], records: new Map() };
  const key = calledKey(s, sim.played);
  const known = called.get(key);
  if (known) return known;
  const all: Candidate[] = [];
  const add = (school: SchoolEntry, men: readonly Player[]) => {
    for (const player of men) all.push({ player, schoolId: school.id, school: school.name, prefecture: school.prefecture });
  };
  for (const [id, squad] of sim.squads) if (id !== s.school.id) add(findSchool(id)!, squad.roster);
  for (const [id] of activeMonsters(s.worldSeed, { schoolYear: year, term: 'SUMMER' })) {
    if (id === s.school.id || sim.squads.has(id)) continue;
    const school = findSchool(id);
    if (school) add(school, createOpponentRoster(s.worldSeed, school, year, 'SUMMER', undefined, sim.months).filter((p) => p.monster));
  }
  add(s.school, s.roster);
  const made = { list: callCandidates(all, s.school.id), records: tournamentRecords(sim) };
  called.clear();
  called.set(key, made);
  return made;
}

/** 選んだ20人を、大会の間変わらない形に写す */
function teamOf(s: GameState, ids: readonly string[]): NationalTeam {
  const men = candidatesOf(s).list.filter((c) => ids.includes(c.player.id));
  const roster = men.map(({ player: p }): Player => ({
    id: p.id, name: { ...p.name }, faceSeed: p.faceSeed, grade: p.grade, position: p.position, throws: p.throws, bats: p.bats, personality: p.personality, growthType: p.growthType,
    abilities: { ...p.abilities }, condition: 0, fatigue: 0, injury: null, traits: [...p.traits], ...(p.monster ? { monster: p.monster } : {}), ...(p.learned ? { learned: [...p.learned] } : {}), ...(p.polish ? { polish: structuredClone(p.polish) } : {}), ...(p.forms ? { forms: p.forms } : {}),
  }));
  const lineup = buildDhLineup(roster);
  return {
    roster, lineup, dh: true, jersey: numberBench(roster, lineup, roster.map((p) => p.id)),
    from: Object.fromEntries(men.map((c) => [c.player.id, { schoolId: c.schoolId, school: c.school, prefecture: c.prefecture }])),
  };
}
export const suggestPick = (s: GameState): string[] => autoPick(candidatesOf(s).list);

// ---------------------------------------------------------------------------
// オファー
// ---------------------------------------------------------------------------
/** 今年の夏の甲子園で8強に入った（監督に選ばれるかもしれない） */
const inTop8 = (s: GameState): boolean => {
  const cup = currentKoshien(s);
  return cup?.year === s.date.year && reachesOf(cup.sim).has(s.school.id);
};
/** 今年の日本代表の監督の学校。自分が断った年は、次に名声度の高い監督。名声度で決めていない年は null */
export function coachOf(n: Pick<NationalState, 'fame'>, mine: boolean, ownId: string): FameRank | null {
  return n.fame?.find(([id]) => (id === ownId) === mine) ?? null;
}

/** 日程が止まる、オファーと選考の日 */
export function nationalEvents(s: GameState): FixedEvent[] {
  const { year } = s.date;
  const mine = s.national?.year === year ? s.national : undefined;
  const at = (d: GameDate, kind: FixedEvent['kind'], label: string): FixedEvent[] => (toUtc(d) > toUtc(s.date) ? [{ month: d.month, day: d.day, kind, label }] : []);
  if (mine?.status === 'ACCEPTED') return at(pickDay(year), 'NATIONAL_PICK', '日本代表の選考');
  if ((!mine || (mine.status === 'DECLINED' && mine.by === 'SENBATSU')) && inTop8(s)) return at(pickDay(year), 'NATIONAL_OFFER', '日本代表監督の発表');
  return [];
}

/** 返事や選考を待っていて、日程を進められない */
export function nationalHold(s: GameState): 'OFFER' | 'PICK' | null {
  const n = s.national;
  if (n?.year !== s.date.year) return null;
  return n.status === 'OFFERED' ? 'OFFER' : n.status === 'ACCEPTED' && reached(s.date, pickDay(n.year)) ? 'PICK' : null;
}

/** 自分が日本代表の監督か。引き受けた日から、大会の最終日まで（☰ のメニューに「日本代表」を出す間） */
export function leadsNational(s: GameState): boolean {
  const n = s.national;
  return n?.year === s.date.year && (n.status === 'ACCEPTED' || n.status === 'PICKED') && !reached(s.date, addDays(lastDay(n.year), 1));
}

/** 日付に合わせて、オファー・別の監督の代表・歴代の成績をそろえる。何度呼んでも同じになる。歴代に残した成績を返す */
export function ensureNational(s: GameState): NationalResult | null {
  const { year } = s.date;
  keepFame(s);
  // 控えを残し始める前のセーブでも、いちばん新しい大会だけは、まだ手元にある名簿と試合から残せる
  const last = s.national?.done && s.nationalPast?.find((r) => r.year === s.national!.year);
  if (last && !last.kept) {
    const kept = keptFor(s, last);
    if (kept) last.kept = kept;
  }
  const now = s.national?.year === year ? s.national : null;
  const late = toUtc(s.date) > toUtc(u18Dates(u18KindOf(year), year)[0]);
  if (!reached(s.date, pickDay(year))) {
    // 代表の監督は、夏の甲子園が終わってから決まる
  } else if (!reached(addDays(lastDay(year), 1), s.date)) {
    // 大会が終わったあとの日付から始まるセーブ（この機能より前のもの）では、その年は行わない
  } else if (!now || (now.status === 'DECLINED' && now.by === 'SENBATSU' && !now.team)) {
    const fame = rankFame(s) ?? undefined;
    s.national = fame?.[0][0] === s.school.id && !late
      ? { year, status: 'OFFERED', by: 'KOSHIEN', fame, games: {}, history: [] }
      : { year, status: 'CPU', fame, team: teamOf(s, suggestPick(s)), games: {}, history: [] };
  } else if (now.status === 'DECLINED' && !now.team) {
    now.team = teamOf(s, suggestPick(s));
  }
  return keepResult(s);
}

export function answerOffer(s: GameState, accept: boolean): boolean {
  const n = s.national;
  if (n?.status !== 'OFFERED') return false;
  n.status = accept ? 'ACCEPTED' : 'DECLINED';
  ensureNational(s);
  return true;
}

/** 20人を決める。決まりに合わなければ、そのわけを返す */
export function decidePick(s: GameState, ids: readonly string[]): string | null {
  const n = s.national;
  if (nationalHold(s) !== 'PICK' || !n) return '今は選べません';
  const men = candidatesOf(s).list.filter((c) => ids.includes(c.player.id)).map((c) => c.player);
  const why = pickProblem(men);
  if (why) return why;
  n.team = teamOf(s, ids);
  n.status = 'PICKED';
  return null;
}

/** 自分が監督で、大会が終わるまで。練習試合は組めず、選ばれた自校の部員は代表に合流している */
export const nationalBusy = (s: GameState): Qualifier | null => {
  if (s.national?.status !== 'PICKED') return null;
  const cup = nationalCup(s);
  return cup?.next ? cup : null;
};
/** 代表に合流していて、学校の練習に出ない部員か */
export const awayWithNational = (s: GameState, id: string, d: GameDate): boolean => {
  const n = s.national;
  return !!n?.team?.from[id] && n.team.from[id].schoolId === s.school.id && n.year === d.year && reached(d, pickDay(n.year)) && !reached(d, addDays(lastDay(n.year), 1));
};

// ---------------------------------------------------------------------------
// 大会
// ---------------------------------------------------------------------------
const runs = new Map<string, U18Run>();
const squadOf = (t: NationalTeam): TournamentSquad => ({ roster: t.roster, starters: validStarters(t.lineup) ? t.lineup : buildDhLineup(t.roster) });

/** 今年の大会を、今日の分まで計算する。代表がまだ決まっていなければ null */
export function nationalRun(s: GameState): U18Run | null {
  const n = s.national;
  if (!n?.team) return null;
  const dates = u18Dates(u18KindOf(n.year), n.year);
  const rounds = dates.filter((d) => reached(s.date, d)).length;
  const mine = n.status === 'PICKED';
  const plainThrows = cupPlainThrows(s, pickDay(n.year));
  const key = [s.worldSeed, n.year, n.status, rounds, plainThrows, ...n.team.roster.map((p) => p.id), ...Object.entries(n.games).map(([k, { game: g }]) => `${k}:${g.scoreA}-${g.scoreB}`)].join();
  let run = runs.get(key);
  if (!run) {
    runs.clear();
    runs.set(key, (run = playU18(s.worldSeed, n.year, squadOf(n.team), dates.map(dayNumber), { rounds, plainThrows, ...(mine ? { own: { id: JAPAN_ID, games: new Map(Object.entries(n.games)) } } : {}) })));
  }
  run.squads.set(JAPAN_ID, squadOf(n.team));
  return run;
}

/** 計算で終えた、日本の試合 */
const japanGames = (run: U18Run): Record<string, OwnGame> => Object.fromEntries(run.bracket.matches.flat().flatMap((m) => {
  const game = run.results.get(matchKey(m));
  return game && (m.a!.id === JAPAN_ID || m.b!.id === JAPAN_ID) ? [[matchKey(m), { opponentId: m.a!.id === JAPAN_ID ? m.b!.id : m.a!.id, game }]] : [];
}));

/** 日本代表の歩みを、学校の大会と同じ形にする */
export function nationalCup(s: GameState): Qualifier | null {
  const run = nationalRun(s);
  if (!run) return null;
  const n = s.national!;
  const { kind } = run;
  const dates = u18Dates(kind, n.year);
  const school = (id: string) => run.entries.get(id);
  const mine = (round: number) => run.bracket.matches[round].find((m) => m.a?.id === JAPAN_ID || m.b?.id === JAPAN_ID);
  const games = n.status === 'PICKED' ? n.games : japanGames(run);
  const { path, next } = pathOf(run, games, dates, JAPAN_ID, school, (round) => {
    const m = mine(round);
    return m ? roundNameOf(kind, m) : '';
  });
  const status = run.order.length ? (run.order[0] === JAPAN_ID ? 'CHAMPION' : 'OUT') : next || run.played < run.bracket.rounds - 1 ? 'ALIVE' : 'OUT';
  return { kind, year: n.year, title: `第${u18Number(n.year)}回 ${u18Title(n.year)}`, short: kind === 'ASIA' ? 'アジア' : '世界', goal: '優勝', prefecture: '', dates, sim: run, school, status, path: path.filter((m) => !m.bye), next: n.status === 'PICKED' ? next : null, games: n.games };
}

/** 今日戦う、代表の試合 */
export function nationalToday(s: GameState): { cup: Qualifier; match: OwnMatch & { opponent: SchoolEntry } } | null {
  if (s.national?.status !== 'PICKED') return null;
  const cup = nationalCup(s);
  const match = cup?.next;
  return cup && match?.opponent && reached(s.date, match.date) ? { cup, match: { ...match, opponent: match.opponent } } : null;
}

function keepResult(s: GameState): NationalResult | null {
  const n = s.national;
  if (!n?.team || n.done || !reached(s.date, lastDay(n.year))) return null;
  const run = nationalRun(s);
  if (!run?.order.length) return null;
  n.done = true;
  if (s.nationalPast?.some((r) => r.year === n.year)) return null;
  const final = run.bracket.matches.at(-1)![0];
  const g = run.results.get(matchKey(final))!;
  const entry: NationalResult = { year: n.year, kind: run.kind, order: run.order.map(codeOf), score: `${Math.max(g.scoreA, g.scoreB)} - ${Math.min(g.scoreA, g.scoreB)}`, mine: n.status === 'PICKED', ...(n.fame ? { fame: n.fame } : {}), kept: keptOf(run, n.team, s.school.id) };
  (s.nationalPast ??= []).push(entry);
  return entry;
}

/** 今の大会の控え。代表が決まっていなければ null。終わった大会は、残した成績と食い違えば使わない */
function keptFor(s: GameState, past?: NationalResult): KeptCup | null {
  const run = nationalRun(s);
  if (!run || (past && run.order.map(codeOf).join() !== past.order.join())) return null;
  return keptOf(run, s.national!.team!, s.school.id);
}
/** 記録室で見せる、1年分の大会 */
export interface NationalYear {
  year: number;
  /** SOON＝代表が決まる前、LIVE＝代表が決まってから終わるまで、DONE＝終わった、NONE＝成績が残っていない */
  state: 'SOON' | 'LIVE' | 'DONE' | 'NONE';
  mine: boolean;
  /** 終わっていれば、優勝から順の国の記号 */
  order: string[];
  /** 決勝の得点（優勝した国が先） */
  score?: string;
  cup: KeptCup | null;
  fame?: FameRank[];
}
/** 新しい年から順の大会。見るだけで、ゲームは変えない */
export function nationalYears(s: GameState): NationalYear[] {
  return Array.from({ length: s.date.year - s.startYear + 1 }, (_, i): NationalYear => {
    const year = s.date.year - i;
    const past = s.nationalPast?.find((r) => r.year === year);
    const here = s.national?.year === year && !!s.national.team;
    if (past) return { year, state: 'DONE', mine: past.mine, order: past.order, score: past.score, fame: past.fame, cup: past.kept ?? (here ? keptFor(s, past) : null) };
    if (here) return { year, state: 'LIVE', mine: s.national!.status === 'PICKED', order: [], fame: s.national!.fame, cup: keptFor(s) };
    return { year, state: i || reached(s.date, lastDay(year)) ? 'NONE' : 'SOON', mine: false, order: [], cup: null };
  });
}

// ---------------------------------------------------------------------------
// 試合
// ---------------------------------------------------------------------------
const stadiumNamed = (name: string): StadiumSpec => getAllStadiumCatalog().find((e) => e.spec.name === name)!.spec;
export const TOKYO_DOME = '東京ドーム';
export const FUKUOKA_DOME = 'みずほPayPayドーム福岡';
/**
 * 試合の球場。アジア大会は、日本の組が東京ドーム、もう1つの組とスーパーラウンドから先がPayPayドーム。
 * 世界大会は、オープニングラウンドが東京ドーム、スーパーラウンドから先はMLBの30球場から試合ごとに選ぶ
 */
export function nationalVenue(worldSeed: string, year: number, m: { round: number; index: number }): StadiumSpec {
  const kind = u18KindOf(year);
  const opening = stageOfMatch(kind, m) === 'GROUP';
  if (kind === 'ASIA') return stadiumNamed(opening && m.index < U18_FORMAT.ASIA.size / 2 ? TOKYO_DOME : FUKUOKA_DOME);
  return opening ? stadiumNamed(TOKYO_DOME) : new Rng(`u18-venue/${worldSeed}/${year}/${m.round}-${m.index}`).pick(MLB_PARKS).spec;
}
/** 客の入り（全席のうち）。日本での試合は多く、海外では少なめ */
function crowdOf(kind: U18Kind, stage: ReturnType<typeof stageOfMatch>): number {
  if (stage === 'GROUP') return 0.45;
  const abroad = kind === 'WORLD';
  return stage === 'FINAL' ? (abroad ? 0.5 : 0.85) : stage === 'THIRD' ? (abroad ? 0.25 : 0.5) : stage === 'LOWER' ? 0.08 : abroad ? 0.25 : 0.6;
}

const viewDay = (s: GameState): number => dayNumber(s.date);
/** 今日、日本の投手が投げられる球数 */
export function japanAllowed(s: GameState): Record<string, number> {
  const run = nationalRun(s);
  return run ? u18Today(run.squads.get(JAPAN_ID)!, run.mound, viewDay(s), 0, false).allowed : {};
}

/** 今日の代表の試合。相手の先発は、疲れ・球数制限・力の差から相手の監督が選ぶ。view は代表の見え方のゲーム */
/** 日本が着るユニフォーム */
export const wearOf = (club: GameState): WearSide => club.national?.wear ?? 'HOME';
/** 試合の日の相手。日本と違うほうのユニフォームを着る */
export const dressedFoe = <T extends { id: string }>(club: GameState, foe: T): T => ({ ...foe, uniform: nationUniform(codeOf(foe.id), otherSide(wearOf(club))) });

export function createNationalFixture(club: GameState, view: GameState): Fixture | null {
  const due = nationalToday(club);
  const run = nationalRun(club);
  if (!due || !run) return null;
  const { cup, match } = due;
  const foe = match.opponent;
  const m = run.bracket.matches[match.round].find((x) => x.a?.id === JAPAN_ID || x.b?.id === JAPAN_ID)!;
  const stage = stageOfMatch(run.kind, m);
  const last = match.round === run.bracket.rounds - 1;
  const [squad, japan] = [run.squads.get(foe.id)!, run.squads.get(JAPAN_ID)!];
  const edge = (a: TournamentSquad) => a.roster.reduce((n, p) => n + p.abilities.contact + p.abilities.power, 0) / a.roster.length / 2;
  const today = u18Today(squad, run.mound, viewDay(club), edge(squad) - edge(japan), last);
  const allowed = { ...today.allowed, ...japanAllowed(club) };
  fitStarter(club, allowed);
  return {
    key: fixtureKey(view, foe.id), billing: { kind: 'TOURNAMENT', tournament: u18Title(cup.year), round: match.name }, opponent: dressedFoe(club, foe),
    roster: onTheDay(view, squad.roster), starters: withStarter(squad.starters, today.starter.id), jersey: numberBench(squad.roster, squad.starters, squad.roster.map((p) => p.id)),
    stadium: nationalVenue(club.worldSeed, cup.year, m), records: tournamentRecords(run), rules: u18RulesOf(run.kind), mercyRule: stage !== 'FINAL', allowed, crowd: crowdOf(run.kind, stage), national: true, koshien: false,
    tired: today.tired, restAhead: !last,
  };
}

/** 先発投手が今日投げられなければ、投げられる投手のうち、いちばん元気な投手に代える。代えたら、その名前を返す */
export function fitStarter(club: GameState, allowed: Readonly<Record<string, number>>): string | null {
  const t = club.national?.team;
  if (!t) return null;
  if (!validStarters(t.lineup)) t.lineup = buildDhLineup(t.roster);
  const now = t.lineup.find((l) => l.pos === 'P')!.playerId;
  if ((allowed[now] ?? 1) > 0) return null;
  const run = nationalRun(club)!;
  const plain = { roster: t.roster, starters: buildDhLineup(t.roster) };
  const { starter } = u18Today(plain, run.mound, viewDay(club), 0, false);
  // 投手が指名打者を兼ねているときや、別の守備位置に入っているときは、組み直す
  const swapped = withStarter(t.lineup, starter.id);
  t.lineup = validStarters(swapped) ? swapped : withStarter(plain.starters, starter.id);
  return starter.name.family;
}

// ---------------------------------------------------------------------------
// 代表の見え方
// ---------------------------------------------------------------------------
const views = new WeakMap<GameState, { of: NationalState; view: GameState }>();
/**
 * オーダーと試合の画面に、学校の代わりに日本代表を見せるゲーム。
 * 校名・部員・背番号・オーダー・戦績だけが代表のもので、日付やゲームの種は元のゲームと同じ。書きかえは、元のゲームの national に残る。
 */
export function nationalView(club: GameState): GameState | null {
  const n = club.national;
  if (n?.status !== 'PICKED' || !n.team) return null;
  const known = views.get(club);
  if (known?.of === n) return known.view;
  const t = n.team;
  const school = nationEntry('JPN', t.roster);
  const own: Partial<Record<keyof GameState, { get: () => unknown; set?: (v: never) => void }>> = {
    school: { get: () => Object.assign(school, { uniform: nationUniform('JPN', wearOf(club)) }) },
    roster: { get: () => t.roster },
    jersey: { get: () => t.jersey, set: (v) => { t.jersey = v; } },
    lineup: { get: () => t.lineup, set: (v) => { t.lineup = v; } },
    dh: { get: () => t.dh, set: (v) => { t.dh = v; } },
    history: { get: () => n.history },
    bench: { get: () => ({ cup: `${n.year}/${u18KindOf(n.year)}`, ids: t.roster.map((p) => p.id) }) },
    cupOf: { get: () => () => nationalCup(club) },
    club: { get: () => club },
    lastGraduates: { get: () => [] },
    facilities: { get: () => [] },
    qualifier: { get: () => undefined },
    koshien: { get: () => undefined },
    season: { get: () => undefined },
    benchAsked: { get: () => undefined },
  };
  const view = new Proxy(club, {
    get: (target, k) => (Object.hasOwn(own, k) ? own[k as keyof GameState]!.get() : Reflect.get(target, k)),
    set: (target, k, v) => {
      const mine = Object.hasOwn(own, k) ? own[k as keyof GameState]! : null;
      if (mine) mine.set?.(v as never);
      else Reflect.set(target, k, v);
      return true;
    },
    deleteProperty: (target, k) => {
      if (Object.hasOwn(own, k)) own[k as keyof GameState]!.set?.(undefined as never);
      else Reflect.deleteProperty(target, k);
      return true;
    },
  });
  // その日の調子は、ほかの国の選手と同じ決め方にする
  views.set(club, { of: n, view });
  return view;
}
/** 代表の選手に、今日の調子をつける */
export function setNationalCondition(club: GameState): void {
  for (const p of club.national?.team?.roster ?? []) p.condition = conditionOn(club.worldSeed, p.id, viewDay(club));
}

// ---------------------------------------------------------------------------
// 確認用（?debug=）
// ---------------------------------------------------------------------------
/** 確認用：甲子園の優勝を待たずに、自動で選んだ日本代表の監督にする */
export function trialNational(s: GameState): void {
  const n: NationalState = { year: s.date.year, status: 'CPU', team: teamOf(s, suggestPick(s)), games: {}, history: [] };
  s.national = n;
  // きのうまでの日本の試合は、別の監督が戦ったときと同じ計算の結果にする
  const run = nationalRun(s)!;
  const dates = u18Dates(run.kind, n.year);
  n.games = Object.fromEntries(Object.entries(japanGames(run)).filter(([k]) => toUtc(dates[Number(k.split('-')[0])]) < toUtc(s.date)));
  n.status = 'PICKED';
}
/** 確認用：外国の代表との練習試合。規則は、その年の大会と同じ */
export function nationPractice(club: GameState, view: GameState, code: string, stadium: StadiumSpec, crowd = 0.3): Fixture {
  const squad = nationSquad(club.worldSeed, code, club.date.year);
  const foe = dressedFoe(club, nationEntry(code, squad.roster));
  return {
    key: fixtureKey(view, nationId(code)), billing: { kind: 'PRACTICE' }, opponent: foe, roster: onTheDay(view, squad.roster), starters: squad.starters, jersey: numberBench(squad.roster, squad.starters, chooseBench(squad.roster, squad.starters, NATION_SQUAD)),
    stadium, mercyRule: true, rules: u18RulesOf(u18KindOf(club.date.year)), crowd,
  };
}
