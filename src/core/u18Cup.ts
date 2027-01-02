/**
 * U-18のアジア大会と世界大会の進み方。
 *
 * どちらも「組の総当たり → 上位のスーパーラウンド（別の組とだけ戦い、同じ組どうしの成績は持ち越す） → 3位決定戦と決勝」。
 * 1つの Bracket（league）に全部の節を並べ、節が終わるたびに順位から次の節の対戦を埋める。
 * 試合はどれも、名簿の選手どうしで1打席ずつ計算する（simulateGame）。出典は doc/national_team_specification.md の2章。
 */
import { ASIA_GROUPS, NATION, NATIONS, WORLD_BERTHS, WORLD_FIXED } from '../data/nations';
import type { GameDate } from './calendar';
import { buildDhLineup, overall } from './lineup';
import { simulateGame, type GameResult, type TeamProfile } from './matchSim';
import { codeOf, isNationId, nationEntry, nationId, nationRoster } from './nationTeam';
import { chooseStarter, lineupLevel, starterPool, tiredOf, type Outing, type TiredMap } from './pitcherRest';
import { Rng } from './rng';
import type { SchoolEntry } from './schools';
import type { Bracket, BracketMatch, TournamentTeam } from './tournament';
import { matchKey, profileOf, type OwnGame, type SimTournament, type TournamentSquad } from './tournamentSim';
import type { Player } from './types';
import { pitchesAllowed, U18_RULES, u18RulesOf } from './u18Rules';

export type U18Kind = 'ASIA' | 'WORLD';
/** 偶数の年はアジア大会、奇数の年は世界大会 */
export const u18KindOf = (year: number): U18Kind => (year % 2 ? 'WORLD' : 'ASIA');

interface Format {
  title: string;
  /** 組の数の国 */
  size: number;
  /** 各節の日（月・日） */
  days: readonly (readonly [month: number, day: number])[];
  /** スーパーラウンドへ進む数（各組） */
  through: number;
  superDays: number;
}
export const U18_FORMAT: Record<U18Kind, Format> = {
  ASIA: { title: 'U-18アジア大会', size: 4, days: [[8, 27], [8, 28], [8, 29], [8, 31], [9, 1], [9, 2]], through: 2, superDays: 2 },
  WORLD: { title: 'U-18世界大会', size: 6, days: [[8, 26], [8, 27], [8, 28], [8, 29], [8, 30], [9, 1], [9, 2], [9, 3], [9, 4]], through: 3, superDays: 3 },
};
export const u18Dates = (kind: U18Kind, year: number): GameDate[] => U18_FORMAT[kind].days.map(([month, day]) => ({ year, month, day }));
const groupRounds = (kind: U18Kind): number => U18_FORMAT[kind].size - 1;

export type U18Stage = 'GROUP' | 'SUPER' | 'LOWER' | 'FINAL' | 'THIRD';
/** その試合の段階。下位の順位決定リーグ（LOWER）は世界大会だけ */
export function stageOfMatch(kind: U18Kind, m: Pick<BracketMatch, 'round' | 'index'>): U18Stage {
  const { through, superDays } = U18_FORMAT[kind];
  const at = m.round - groupRounds(kind);
  return at < 0 ? 'GROUP' : at < superDays ? (m.index < through ? 'SUPER' : 'LOWER') : m.index ? 'THIRD' : 'FINAL';
}
export function roundNameOf(kind: U18Kind, m: Pick<BracketMatch, 'round' | 'index'>): string {
  const at = m.round - groupRounds(kind);
  const stage = stageOfMatch(kind, m);
  return stage === 'GROUP' ? `オープニングラウンド 第${m.round + 1}戦` : stage === 'SUPER' ? `スーパーラウンド 第${at + 1}戦` : stage === 'LOWER' ? `順位決定ラウンド 第${at + 1}戦` : stage === 'FINAL' ? '決勝' : '3位決定戦';
}

// ---------------------------------------------------------------------------
// 順位
// ---------------------------------------------------------------------------
export interface Standing {
  id: string;
  w: number;
  l: number;
  rf: number;
  ra: number;
}
interface Played {
  a: string;
  b: string;
  g: GameResult;
}
const outsBy = (box: GameResult['boxA']): number => box.pit.reduce((n, [, p]) => n + p.outs, 0);
const earned = (box: GameResult['boxA']): number => box.pit.reduce((n, [, p]) => n + p.er, 0);

/** 同じ勝ち数の国どうしの試合だけで比べる値。大きいほど上 */
function tieValues(id: string, games: readonly Played[]): number[] {
  let [w, rf, ra, er, eg, atBat, inField, h, ab] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const { a, b, g } of games) {
    if (a !== id && b !== id) continue;
    const first = a === id;
    const [mine, foe] = first ? [g.boxA, g.boxB] : [g.boxB, g.boxA];
    w += Number(g.winnerId === id);
    rf += first ? g.scoreA : g.scoreB;
    ra += first ? g.scoreB : g.scoreA;
    er += earned(foe);
    eg += earned(mine);
    atBat += outsBy(foe) / 3;
    inField += outsBy(mine) / 3;
    for (const [, x] of mine.bat) {
      h += x.h;
      ab += x.ab;
    }
  }
  const four = (x: number) => Math.round(x * 10_000) / 10_000;
  const per = (n: number, d: number) => (d ? n / d : 0);
  return [w, four(per(rf, atBat) - per(ra, inField)), four(per(er, atBat) - per(eg, inField)), four(per(h, ab))];
}

/**
 * 順位。勝ち数 → 同じ勝ち数の国どうしの勝ち数 → TQB（得点÷攻撃回 − 失点÷守備回） → 自責点だけのTQB → 打率 → 抽選。
 * 途中で1か国でも決まれば、残りの国どうしで初めから比べ直す
 */
export function standingsOf(ids: readonly string[], games: readonly Played[], seed: string): Standing[] {
  const inside = games.filter((x) => ids.includes(x.a) && ids.includes(x.b));
  const rows = new Map(ids.map((id): [string, Standing] => [id, { id, w: 0, l: 0, rf: 0, ra: 0 }]));
  for (const { a, b, g } of inside) {
    for (const [id, mine, foe] of [[a, g.scoreA, g.scoreB], [b, g.scoreB, g.scoreA]] as const) {
      const r = rows.get(id)!;
      if (g.winnerId === id) r.w++;
      else r.l++;
      r.rf += mine;
      r.ra += foe;
    }
  }
  const lot = new Map(new Rng(`${seed}/lot`).shuffle([...ids].sort()).map((id, i) => [id, i]));
  const settle = (tied: string[]): string[] => {
    if (tied.length < 2) return tied;
    const among = inside.filter((x) => tied.includes(x.a) && tied.includes(x.b));
    const values = new Map(tied.map((id) => [id, tieValues(id, among)]));
    for (let k = 0; k < 4; k++) {
      const steps = [...new Set(tied.map((id) => values.get(id)![k]))].sort((x, y) => y - x);
      if (steps.length > 1) return steps.flatMap((v) => settle(tied.filter((id) => values.get(id)![k] === v)));
    }
    return [...tied].sort((x, y) => lot.get(x)! - lot.get(y)!);
  };
  const wins = [...new Set([...rows.values()].map((r) => r.w))].sort((x, y) => y - x);
  return wins.flatMap((w) => settle([...rows.values()].filter((r) => r.w === w).map((r) => r.id))).map((id) => rows.get(id)!);
}

// ---------------------------------------------------------------------------
// 組分けと出場国
// ---------------------------------------------------------------------------
const squadOfRoster = (roster: Player[]): TournamentSquad => ({ roster, starters: buildDhLineup(roster) });
const nationSquads = new Map<string, TournamentSquad>();
/** 外国の代表の名簿と、基本のスタメン */
export function nationSquad(worldSeed: string, code: string, year: number): TournamentSquad {
  const key = `${worldSeed}/${code}/${year}`;
  let s = nationSquads.get(key);
  if (!s) {
    if (nationSquads.size > 120) nationSquads.clear();
    nationSquads.set(key, (s = squadOfRoster(nationRoster(worldSeed, code, year))));
  }
  return s;
}

const qualified = new Map<string, string[]>();
/** 世界大会の12か国。アメリカ大陸とヨーロッパは、候補の国どうしの総当たりを実際に計算して決める */
export function worldField(worldSeed: string, year: number, plainThrows = false): string[] {
  const key = `${worldSeed}/${year}`;
  const kept = `${key}${plainThrows ? '/plain' : ''}`;
  const known = qualified.get(kept);
  if (known) return known;
  const field: string[] = [...WORLD_FIXED];
  for (const zone of ['AMERICAS', 'EUROPE'] as const) {
    const codes = NATIONS.filter((n) => n.zone === zone).map((n) => n.code);
    const rng = new Rng(`u18-qualify/${key}/${zone}`);
    const profiles = new Map(codes.map((c) => [c, profileOf({ id: nationId(c), name: c, steadiness: 5 }, nationSquad(worldSeed, c, year), rng.fork(c), 3, plainThrows)]));
    const games: Played[] = codes.flatMap((a, i) => codes.slice(i + 1).map((b) => ({ a: nationId(a), b: nationId(b), g: simulateGame(profiles.get(a)!, profiles.get(b)!, rng.fork(`${a}-${b}`), true, false, U18_RULES) })));
    field.push(...standingsOf(codes.map(nationId), games, `${key}/${zone}`).slice(0, WORLD_BERTHS[zone]).map((r) => codeOf(r.id)));
  }
  qualified.set(kept, field);
  return field;
}

/** 組分け。アジア大会は決まった組、世界大会は力の順に2か国ずつを、くじで2つの組に分ける */
export function u18Groups(worldSeed: string, kind: U18Kind, year: number, plainThrows = false): string[][] {
  if (kind === 'ASIA') return ASIA_GROUPS.map((g) => [...g]);
  const field = worldField(worldSeed, year, plainThrows).slice().sort((a, b) => NATION.get(b)!.edge - NATION.get(a)!.edge || a.localeCompare(b));
  const rng = new Rng(`u18-draw/${worldSeed}/${year}`);
  const groups: string[][] = [[], []];
  for (let i = 0; i < field.length; i += 2) {
    const flip = Number(rng.chance(0.5));
    groups[flip].push(field[i]);
    groups[1 - flip].push(field[i + 1]);
  }
  // 日本のいる組をAにする
  return groups[1].includes('JPN') ? [groups[1], groups[0]] : groups;
}

/** 総当たりの節（円卓の方法）。強い国どうしが、後ろの節で当たる */
function roundRobin(n: number): [number, number][][] {
  const rest = Array.from({ length: n - 1 }, (_, i) => i + 1);
  return Array.from({ length: n - 1 }, () => {
    const ring = [0, ...rest];
    rest.push(rest.shift()!);
    return Array.from({ length: n / 2 }, (_, i): [number, number] => [ring[i], ring[n - 1 - i]]);
  });
}

const teamOf = (code: string): TournamentTeam => ({ id: nationId(code), name: NATION.get(code)!.name });

/** はじめの組み合わせ。スーパーラウンドから先は、まだ空いている */
export function u18Bracket(kind: U18Kind, groups: readonly (readonly string[])[]): Bracket {
  const { size, through, superDays } = U18_FORMAT[kind];
  const slot = (round: number, index: number, a: TournamentTeam | null = null, b: TournamentTeam | null = null): BracketMatch => ({ round, index, a, b, winner: null, isBye: false });
  const opening = roundRobin(size).map((pairs, round) =>
    groups.flatMap((g) => pairs.map(([x, y]) => [g[x], g[y]] as const)).map(([a, b], i) => slot(round, i, teamOf(a), teamOf(b))));
  const later = size - 1;
  const matches = [
    ...opening,
    ...Array.from({ length: superDays }, (_, d) => Array.from({ length: kind === 'WORLD' ? through * 2 : through }, (_, i) => slot(later + d, i))),
    [slot(later + superDays, 0), slot(later + superDays, 1)],
  ];
  const slots = groups.flat().map(teamOf);
  return { size: slots.length, rounds: matches.length, matches, slots, league: true };
}

// ---------------------------------------------------------------------------
// 進行
// ---------------------------------------------------------------------------
export interface U18Run extends SimTournament {
  kind: U18Kind;
  mound: Map<string, Outing[]>;
  /** 各組の今の順位 */
  groups: Standing[][];
  /** スーパーラウンドの今の順位（同じ組どうしの成績を含む）。始まる前は空 */
  super: Standing[];
  /** 世界大会の、7〜12位を決めるリーグの順位 */
  lower: Standing[];
  /** 終わっていれば、優勝から順の国のID */
  order: string[];
  entries: ReadonlyMap<string, SchoolEntry>;
}

export interface U18Options {
  /** 何節まで行うか */
  rounds?: number;
  own?: { games: ReadonlyMap<string, OwnGame>; id: string };
  /** 投球フォームの型ごとの補正なしで計算する */
  plainThrows?: boolean;
}

const played = (bracket: Bracket, results: ReadonlyMap<string, GameResult>, fits: (m: BracketMatch) => boolean): Played[] =>
  bracket.matches.flat().flatMap((m) => {
    const g = results.get(matchKey(m));
    return g && m.a && m.b && fits(m) ? [{ a: m.a.id, b: m.b.id, g }] : [];
  });

const bestArm = (men: readonly Player[]): Player | undefined => {
  const arm = (p: Player) => overall({ ...p, position: 'P' });
  return [...men].sort((a, b) => arm(b) - arm(a))[0];
};
/** 今日の先発と、投げられる投手をそろえる。球数制限で投げられない投手は出さない */
export function u18Today(squad: TournamentSquad, mound: ReadonlyMap<string, readonly Outing[]>, day: number, edge: number, last: boolean): { starter: Player; tired: TiredMap; allowed: Record<string, number> } {
  const allowed = Object.fromEntries(squad.roster.map((p) => [p.id, pitchesAllowed(mound.get(p.id), day)]));
  const arms = starterPool(squad.roster, squad.starters);
  const tired = tiredOf(arms, (id) => mound.get(id)?.filter((o) => o.day < day), day);
  const free = arms.filter((p) => allowed[p.id] > 0);
  // 投手の最低人数があるので、まず起きないが、だれも投げられない日は、控えの野手のうち、いちばん投げられる選手が先発する
  const starter = chooseStarter(free, tired, { edge, last }) ?? bestArm(benchMen(squad).filter((p) => allowed[p.id] > 0)) ?? bestArm(squad.roster)!;
  return { starter, tired, allowed };
}

/** 投手が尽きたときに投げる、控えの野手 */
const benchMen = ({ roster, starters }: TournamentSquad): Player[] => roster.filter((p) => p.position !== 'P' && !starters.some((l) => l.playerId === p.id));

/** 大会を、決まった節まで行う。japan は、監督（プレイヤー）か自動で選んだ日本代表 */
export function playU18(worldSeed: string, year: number, japan: TournamentSquad, dayNumbers: readonly number[], opt: U18Options = {}): U18Run {
  const kind = u18KindOf(year);
  const groups = u18Groups(worldSeed, kind, year, opt.plainThrows);
  const bracket = u18Bracket(kind, groups);
  const { size, through, superDays } = U18_FORMAT[kind];
  const seed = `u18/${worldSeed}/${year}`;
  const rng = new Rng(seed);
  const ids = groups.map((g) => g.map(nationId));
  const squads = new Map(groups.flat().map((c) => [nationId(c), c === 'JPN' ? japan : nationSquad(worldSeed, c, year)]));
  const entries = new Map([...squads].map(([id, q]) => [id, nationEntry(codeOf(id), q.roster)]));
  const profiles = new Map<string, TeamProfile>([...squads].map(([id, q]) => [id, profileOf(entries.get(id)!, q, rng.fork(`form/${id}`), 9, opt.plainThrows)]));
  const levels = new Map([...squads].map(([id, q]) => [id, lineupLevel(q.roster, q.starters)]));
  const mound = new Map<string, Outing[]>();
  const results = new Map<string, GameResult>();
  const team = (id: string): TournamentTeam => teamOf(codeOf(id));

  const ready = (id: string, foe: string, m: BracketMatch): TeamProfile => {
    const base = profiles.get(id)!;
    const last = m.round === bracket.rounds - 1;
    const { starter, tired, allowed } = u18Today(squads.get(id)!, mound, dayNumbers[m.round], levels.get(id)! - levels.get(foe)!, last);
    const man = base.pitchers.find((p) => p.id === starter.id) ?? starter;
    const slot = base.dh === undefined ? squads.get(id)!.starters.findIndex((l) => l.pos === 'P') : -1;
    return { ...base, tired, allowed, restAhead: !last, emergency: benchMen(squads.get(id)!), lineup: base.lineup.map((p, i) => (i === slot ? man : p)), pitchers: [man, ...base.pitchers.filter((p) => p !== man)] };
  };
  const groupTables = () => ids.map((g, i) => standingsOf(g, played(bracket, results, (m) => m.round < size - 1), `${seed}/${i}`));
  let superIds: string[] = [];
  let lowerIds: string[] = [];
  const superTable = () => (superIds.length ? standingsOf(superIds, played(bracket, results, (m) => m.round < bracket.rounds - 1), `${seed}/super`) : []);
  const lowerTable = () => (lowerIds.length ? standingsOf(lowerIds, played(bracket, results, (m) => m.round < bracket.rounds - 1), `${seed}/lower`) : []);

  /** 節が終わったあと、順位から次の対戦を埋める */
  const fill = (done: number) => {
    if (done === size - 1) {
      const [a, b] = groupTables();
      superIds = [...a.slice(0, through), ...b.slice(0, through)].map((r) => r.id);
      if (kind === 'WORLD') lowerIds = [...a.slice(through), ...b.slice(through)].map((r) => r.id);
      // 1位どうしの対戦は、最後の日にする
      const turns = [...Array.from({ length: superDays - 1 }, (_, i) => i + 1), 0];
      turns.forEach((turn, d) => {
        bracket.matches[size - 1 + d].forEach((m) => {
          const from = m.index < through ? 0 : through;
          const i = m.index - from;
          m.a = team(a[from + i].id);
          m.b = team(b[from + ((i + turn) % through)].id);
        });
      });
    } else if (done === bracket.rounds - 1) {
      const top = superTable();
      const [final, third] = bracket.matches[bracket.rounds - 1];
      [final.a, final.b, third.a, third.b] = [top[1], top[0], top[3], top[2]].map((r) => team(r.id));
    }
  };

  let done = 0;
  for (const round of bracket.matches.slice(0, opt.rounds)) {
    const isOwn = (m: BracketMatch) => !!opt.own && (m.a?.id === opt.own.id || m.b?.id === opt.own.id);
    if (round.some((m) => isOwn(m) && !opt.own!.games.has(matchKey(m)))) break;
    for (const m of round) {
      const own = isOwn(m) ? opt.own!.games.get(matchKey(m))! : null;
      const g = own?.game ?? simulateGame(ready(m.a!.id, m.b!.id, m), ready(m.b!.id, m.a!.id, m), rng.fork(`game/${matchKey(m)}`), stageOfMatch(kind, m) !== 'FINAL', false, u18RulesOf(kind));
      results.set(matchKey(m), g);
      for (const [id, line] of [...g.boxA.pit, ...g.boxB.pit]) mound.set(id, [...(mound.get(id) ?? []), { day: dayNumbers[m.round], pitches: line.pitches }]);
      m.winner = g.winnerId === m.a!.id ? m.a : m.b;
    }
    done++;
    fill(done);
  }

  const tables = groupTables();
  const top = superTable();
  const low = lowerTable();
  let order: string[] = [];
  if (done === bracket.rounds) {
    const medal = bracket.matches[bracket.rounds - 1].flatMap((m) => [m.winner!.id, (m.winner!.id === m.a!.id ? m.b : m.a)!.id]);
    // アジア大会の5位から下は順位決定戦がないので、組の順位が同じ国どうしを、勝ち数と得失点差で並べる
    const rest = kind === 'WORLD' ? [...top.slice(4), ...low] : tables[0].slice(through).flatMap((_, i) =>
      [tables[0][through + i], tables[1][through + i]].sort((x, y) => y.w - x.w || y.rf - y.ra - (x.rf - x.ra) || y.rf - x.rf || x.id.localeCompare(y.id)));
    order = [...medal, ...rest.map((r) => r.id)];
  }
  return { kind, bracket, results, squads, played: done, mound, groups: tables, super: top, lower: low, order, entries };
}

/** 選手の力の平均（代表の強さを1つの数で見せるとき） */
export const squadLevel = (roster: readonly Player[]): number => roster.reduce((n, p) => n + overall(p), 0) / roster.length;
export { isNationId };
