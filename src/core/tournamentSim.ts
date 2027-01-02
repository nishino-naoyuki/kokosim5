import { createAbilities } from './abilities';
import { emptyBat, emptyPit, simulateGame, type BatLine, type GameResult, type PitLine, type TeamProfile } from './matchSim';
import { battersOf, buildDhLineup, hasDh, overall, type LineupSlot } from './lineup';
import { createOpponentRoster, type Term } from './opponents';
import { chooseStarter, lineupLevel, starterPool, tiredOf, type Outing } from './pitcherRest';
import { Rng, clamp } from './rng';
import { benchCheer } from './traits';
import type { SchoolEntry } from './schools';
import { generateBracket, type Bracket, type BracketMatch } from './tournament';
import { ABILITY_KEYS, type Player } from './types';

/** 大会に出る1校。名簿と、最初の試合のスタメン */
export interface TournamentSquad {
  roster: Player[];
  starters: LineupSlot[];
}

export interface TournamentWorld {
  worldSeed: string;
  schoolYear: number;
  /** 秋と春の選抜は、3年生が抜けたあとの名簿で戦う。省くと夏（3学年） */
  term?: Term;
  /** 相手校の部員が、今年度に伸びた回数（opponents.ts の monthsOf）。大会の間は、開幕した月のまま変えない */
  months?: number;
  /** 1.3 までの版で行った大会（game/cupMonths.ts の cupTraits） */
  oldTraits?: boolean;
  /** 投球フォームの型ごとの補正なしで計算する大会（game/cupMonths.ts の cupPlainThrows） */
  plainThrows?: boolean;
  /** 同じ大会の予選と本戦で、名簿を使い回すときの控え */
  squads?: Map<string, TournamentSquad>;
  /** 投手の登板の記録。同じ大会の予選と本戦で、疲れを引き継ぐ */
  mound?: Map<string, Outing[]>;
  /** 自校だけは、育てている本物の部員で出る */
  mine?: TournamentSquad & { schoolId: string };
}

export function squadOf(w: TournamentWorld, s: SchoolEntry): TournamentSquad {
  if (w.mine?.schoolId === s.id) return w.mine;
  const known = w.squads?.get(s.id);
  if (known) return known;
  const roster = createOpponentRoster(w.worldSeed, s, w.schoolYear, w.term, undefined, w.months, w.oldTraits);
  const squad = { roster, starters: buildDhLineup(roster) };
  w.squads?.set(s.id, squad);
  return squad;
}

/** 大会ごとの出来を能力に加えて、試合の計算に渡す形にする。安定度が低い学校ほど、出来の差が大きい */
export function profileOf(s: Pick<SchoolEntry, 'id' | 'name' | 'steadiness'>, { roster, starters }: TournamentSquad, rng: Rng, relievers = 4, plainThrows = false): TeamProfile {
  const form = rng.normal(0, (7 - s.steadiness) * 0.25);
  const today = (p: Player): Player => {
    const abilities = createAbilities(0);
    for (const k of ABILITY_KEYS) abilities[k] = clamp(p.abilities[k] + form, 5, 97);
    return { ...p, abilities, ...(plainThrows ? { forms: { pitching: { form: 'OVERHAND_HIGH', edits: {} } } } : {}) };
  };
  const byId = new Map(roster.map((p) => [p.id, p]));
  const men = new Map(starters.map((l) => [l.playerId, today(byId.get(l.playerId)!)]));
  const batters = battersOf(starters);
  const lineup = batters.map((l) => men.get(l.playerId)!);
  const ace = men.get(starters.find((l) => l.pos === 'P')!.playerId)!;
  const catcher = men.get(starters.find((l) => l.pos === 'C')?.playerId ?? '');
  const relief = roster.filter((p) => p.position === 'P' && p.id !== ace.id && !p.injury).sort((a, b) => overall(b) - overall(a)).slice(0, relievers);
  return { id: s.id, name: s.name, lineup, pitchers: [ace, ...relief.map(today)], cheer: benchCheer(roster.filter((p) => !p.injury && p.id !== ace.id && !lineup.some((x) => x.id === p.id))), ...(catcher ? { catcher } : {}), ...(hasDh(starters) ? { dh: batters.findIndex((l) => l.pos === 'DH') } : {}) };
}

/** 今日の先発を決めて、試合に出す形にする。指名打者のいないチームでは、先発は打順にも入る */
function onDay(base: TeamProfile, squad: TournamentSquad, edge: number, day: number, last: boolean, mound: ReadonlyMap<string, Outing[]>): TeamProfile {
  const pool = starterPool(squad.roster, squad.starters);
  const tired = tiredOf(pool, (id) => mound.get(id), day);
  const { id } = chooseStarter(pool, tired, { edge, last }) ?? base.pitchers[0];
  const starter = base.pitchers.find((p) => p.id === id) ?? base.pitchers[0];
  const slot = base.dh === undefined ? squad.starters.findIndex((l) => l.pos === 'P') : -1;
  return { ...base, tired, restAhead: !last, lineup: base.lineup.map((p, i) => (i === slot ? starter : p)), pitchers: [starter, ...base.pitchers.filter((p) => p !== starter)] };
}

export interface SimTournament {
  bracket: Bracket;
  /** `${round}-${index}` → 試合結果 */
  results: Map<string, GameResult>;
  /** 学校ID → 名簿とスタメン */
  squads: Map<string, TournamentSquad>;
  /** すべての試合が終わった回の数 */
  played: number;
  /** 投手の登板の記録（選手ID → 日と球数）。日程のある大会だけ */
  mound?: Map<string, Outing[]>;
  /** 名簿を作ったときの、今年度に伸びた回数 */
  months?: number;
}

/** 実際に戦った自校の試合。相手は学校IDで覚えておく */
export interface OwnGame {
  opponentId: string;
  game: GameResult;
}

export interface PlayOptions {
  /** 何回戦分まで行うか。省くと優勝まで */
  rounds?: number;
  /** 自校の試合は計算せず、実際の結果（matchKey → 結果）を使う。まだ戦っていなければ、その回で止まる */
  own?: { schoolId: string; games: ReadonlyMap<string, OwnGame> };
  /** コールドゲームのある大会。決勝だけは9回まで行う */
  mercy?: boolean;
  /** 甲子園球場で行う大会（夏の全国大会と春の選抜）。広いので、本塁打が出にくい */
  koshien?: boolean;
  /** 各回の日（1970年からの日数）。渡すと、投手の疲れが次の試合に残る */
  days?: readonly number[];
}

export const matchKey = (m: Pick<BracketMatch, 'round' | 'index'>): string => `${m.round}-${m.index}`;

/** 組み合わせを決める。強い順（total の大きい順）にシードがつく */
export function drawBracket(schools: readonly SchoolEntry[], seed: string, seeds = 8, total = (s: SchoolEntry) => s.total): Bracket {
  const order = schools.slice().sort((a, b) => total(b) - total(a) || a.id.localeCompare(b.id));
  const seedCount = Math.min(seeds, Math.floor(schools.length / 4));
  return generateBracket(order.map((s, i) => ({ id: s.id, name: s.name, seed: i < seedCount ? i + 1 : undefined })), new Rng(seed).fork('draw'));
}

/**
 * 組み合わせに沿って、1回戦から順に全試合を1打席ずつ行う。出るのは、対戦するときと同じ名簿の選手。
 * 同じ seed と名簿なら、何回戦まで進めても、終わった試合は必ず同じ結果になる
 */
export function playBracket(bracket: Bracket, schools: readonly SchoolEntry[], seed: string, world: TournamentWorld, opt: PlayOptions = {}): SimTournament {
  const rng = new Rng(seed);
  const squads = new Map(schools.map((s) => [s.id, squadOf(world, s)]));
  const byId = new Map(schools.map((s) => [s.id, s]));
  const profiles = new Map<string, TeamProfile>();
  const profile = (id: string): TeamProfile => {
    let p = profiles.get(id);
    if (!p) profiles.set(id, (p = profileOf(byId.get(id)!, squads.get(id)!, rng.fork(`form/${id}`), undefined, world.plainThrows)));
    return p;
  };
  const results = new Map<string, GameResult>();
  const { own, days } = opt;
  const mound = days ? world.mound ?? new Map<string, Outing[]>() : undefined;
  const levels = new Map<string, number>();
  const level = (id: string): number => {
    const { roster, starters } = squads.get(id)!;
    if (!levels.has(id)) levels.set(id, lineupLevel(roster, starters));
    return levels.get(id)!;
  };
  /** 日程のある大会では、疲れと次の試合を考えて先発を選ぶ */
  const ready = (id: string, foe: string, round: number): TeamProfile =>
    mound ? onDay(profile(id), squads.get(id)!, level(id) - level(foe), days![round], !bracket.league && round === bracket.rounds - 1, mound) : profile(id);
  const isOwn = (m: BracketMatch) => !!own && !!m.a && !!m.b && (m.a.id === own.schoolId || m.b.id === own.schoolId);
  let played = 0;
  for (const round of bracket.matches.slice(0, opt.rounds)) {
    if (round.some((m) => isOwn(m) && !own!.games.has(matchKey(m)))) break;
    for (const m of round) {
      if (!m.a || !m.b || m.winner) continue;
      const fought = isOwn(m) ? own!.games.get(matchKey(m))! : null;
      if (fought) {
        // 計算のしかたが変わって別の学校が勝ち上がっていても、実際に戦った相手を優先する
        const side = m.a.id === own!.schoolId ? 'b' : 'a';
        const rival = byId.get(fought.opponentId);
        if (rival && m[side]!.id !== rival.id) m[side] = { id: rival.id, name: rival.name };
      }
      const g = fought?.game ?? simulateGame(ready(m.a.id, m.b.id, m.round), ready(m.b.id, m.a.id, m.round), rng.fork(`game/${matchKey(m)}`), opt.mercy && (bracket.league || m.round < bracket.rounds - 1), opt.koshien);
      results.set(matchKey(m), g);
      for (const [id, line] of mound ? [...g.boxA.pit, ...g.boxB.pit] : []) {
        const list = mound!.get(id);
        if (list) list.push({ day: days![m.round], pitches: line.pitches });
        else mound!.set(id, [{ day: days![m.round], pitches: line.pitches }]);
      }
      m.winner = g.winnerId === m.a.id ? m.a : m.b;
    }
    played++;
    if (bracket.league) continue;
    const next = bracket.matches[round[0].round + 1];
    next?.forEach((n, i) => {
      n.a = round[i * 2].winner;
      n.b = round[i * 2 + 1].winner;
    });
  }
  return { bracket, results, squads, played, mound, months: world.months };
}

/** 組み合わせから優勝まで、一度に行う */
export const simulateTournament = (schools: readonly SchoolEntry[], seed: string, world: TournamentWorld, seeds = 8, total?: (s: SchoolEntry) => number, mercy = false, koshien = false): SimTournament =>
  playBracket(drawBracket(schools, seed, seeds, total), schools, seed, world, { mercy, koshien });

export interface PlayerRecord {
  bat: BatLine;
  /** 投げた選手だけ */
  pit?: PitLine;
}

/** 成績を足し合わせる */
export function addLines<T extends BatLine | PitLine>(sum: T, line: T): void {
  for (const k of Object.keys(line) as (keyof T)[]) (sum[k] as number) += line[k] as number;
}

/** 大会の成績（選手ID → 合計）。beforeRound を渡すと、その回より前の試合だけを数える */
export function tournamentRecords({ results }: Pick<SimTournament, 'results'>, beforeRound = Infinity): Map<string, PlayerRecord> {
  const records = new Map<string, PlayerRecord>();
  const of = (id: string) => {
    let r = records.get(id);
    if (!r) records.set(id, (r = { bat: emptyBat() }));
    return r;
  };
  for (const [key, g] of results) {
    if (Number(key.split('-')[0]) >= beforeRound) continue;
    for (const box of [g.boxA, g.boxB]) {
      for (const [id, line] of box.bat) addLines(of(id).bat, line);
      for (const [id, line] of box.pit) addLines((of(id).pit ??= emptyPit()), line);
    }
  }
  return records;
}

/** 打率。まだ打数がなければ null */
export const battingAverage = (b: Pick<BatLine, 'h' | 'ab'>): number | null => (b.ab ? b.h / b.ab : null);
/** 防御率（9回あたりの自責点）。まだアウトを取っていなければ null */
export const earnedRunAverage = (p: Pick<PitLine, 'er' | 'outs'>): number | null => (p.outs ? (p.er * 27) / p.outs : null);
