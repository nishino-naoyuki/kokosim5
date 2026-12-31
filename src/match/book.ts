import { keepExtra, newExtra, type ExtraBook } from './extraBook';
import { paNote } from './paNote';
import { creditDecision, starterOutsFor, emptyBat, emptyPit, type BatLine, type GameResult, type PitLine, type TeamBox } from '../core/matchSim';
import { rulesOf } from '../core/matchRules';
import type { Play } from './highlights';
import type { BatterBoxScore, LiveBases, LiveMatchState, LiveTeam, PitchOutcome } from './types';

/** 1人の投手の、この試合の成績 */
export interface PitcherEntry {
  id: string;
  line: PitLine;
}

/**
 * 試合の記録係。1球ごとに、投げる前と後の状態を比べて、投手の成績と、名場面のもとになるプレーをつける。
 * 試合の計算には何も影響しない。
 */
export interface PitchingBook {
  /** 登板した順 */
  A: PitcherEntry[];
  B: PitcherEntry[];
  /** 塁に出ている走者（選手ID）→ 塁に出した投手。失策で出た走者は自責点にならない */
  runners: Map<string, { pitcher: PitcherEntry; earned: boolean }>;
  /** タイブレークの走者を置いた。次の1球を投げる投手の失点になり、自責点にはならない */
  placed?: boolean;
  /** この攻撃中の失策 */
  errors: number;
  /** 最後に勝ち越したときの、両校の投手 */
  decision: { winner: PitcherEntry; loser: PitcherEntry } | null;
  /** 投手ごとの、この試合の最速（km/h） */
  top: Record<string, number>;
  /** 打席が終わるか、点が入ったプレー。起きた順 */
  plays: Play[];
  /** 打者ごとの、打席の結果の2文字の書き方（「一ゴ」「左安」など）。batterHistory と同じ並び */
  notes: Record<string, string[]>;
  extra: ExtraBook;
}

export const newBook = (a: LiveTeam, b: LiveTeam): PitchingBook => {
  const starter = (t: LiveTeam): PitcherEntry => ({ id: t.pitcher.player.id, line: { ...emptyPit(), games: 1 } });
  return { A: [starter(a)], B: [starter(b)], runners: new Map(), errors: 0, decision: null, top: {}, plays: [], notes: {}, extra: newExtra() };
};

function entryOf(list: PitcherEntry[], id: string): PitcherEntry {
  let e = list.find((x) => x.id === id);
  if (!e) list.push((e = { id, line: { ...emptyPit(), games: 1 } }));
  return e;
}

/** このプレーで本塁に還った走者のID（先の塁にいた走者から） */
function scorers(out: PitchOutcome, before: LiveBases, batterId: string, runs: number): string[] {
  const at = (base: number) => (base === 0 ? batterId : before[`b${base as 1 | 2 | 3}`]?.id);
  const ids = (bases: number[]) => bases.flatMap((b) => at(b) ?? []);
  const home = ids((out.tracking.runnerMoves ?? []).filter((m) => m.to === 4 && !m.out).map((m) => m.from).sort((p, q) => q - p));
  return home.length === runs ? home : ids([3, 2, 1, 0]).slice(0, runs);
}

/** 1球分のプレーを行い、投手の成績につける */
export function keepBook(m: LiveMatchState, play: () => PitchOutcome): PitchOutcome {
  const { book } = m;
  const bottom = m.isBottom;
  const [batting, pitching] = bottom ? [m.teamB, m.teamA] : [m.teamA, m.teamB];
  const [mound, dugout] = bottom ? [book.A, book.B] : [book.B, book.A];
  const now = () => (bottom ? { runs: m.scoreB, hits: m.hitsB, errors: m.errorsA } : { runs: m.scoreA, hits: m.hitsA, errors: m.errorsB });
  const before = { ...now(), outs: m.outs, bases: { ...m.bases }, lead: bottom ? m.scoreB - m.scoreA : m.scoreA - m.scoreB };
  const batter = batting.lineup[batting.currentBatterIndex % batting.lineup.length];
  const batterId = batter.id;
  const turns = batting.batterHistory[batterId]?.length ?? 0;
  const { inning } = m;
  const rbi = (bottom ? m.boxScoreB : m.boxScoreA)[batterId]?.rbi ?? 0;
  const pitcher = entryOf(mound, pitching.pitcher.player.id);
  const winner = entryOf(dugout, batting.pitcher.player.id);
  if (book.placed) {
    for (const p of [m.bases.b1, m.bases.b2]) if (p) book.runners.set(p.id, { pitcher, earned: false });
    book.placed = false;
  }

  const out = play();

  const after = now();
  const changed = m.isBottom !== bottom;
  const moves = out.tracking.runnerMoves ?? [];
  const passedBall = out.tracking.loose?.[0]?.kind === 'PASSED_BALL';
  // 打者が、守備の失敗だけで塁に出た（失策・捕逸での振り逃げ）
  const byError = out.inPlayOutcome === 'ERROR' || Boolean(out.tracking.droppedThird && passedBall);
  /** 失策や捕逸の間に余分に進んで還った走者か（暴投は投手の責任なので、自責点になる） */
  const gifted = (from: number) => {
    const steps = moves.find((m) => m.from === from)?.steps;
    return Boolean(steps && (passedBall || after.errors > before.errors));
  };
  const box = (bottom ? m.pitcherBoxA : m.pitcherBoxB)[pitcher.id];
  const { line } = pitcher;
  line.outs += changed ? 3 - before.outs : Math.min(3, m.outs) - before.outs;
  line.h += after.hits - before.hits;
  if (out.inPlayOutcome === 'HR') line.hr++;
  line.k = box.strikeouts;
  line.bb = box.walks;
  line.pitches = box.pitches;

  // 盗塁の結果と申告敬遠は、投げた球速ではない
  if (out.ballResult !== 'INTENTIONAL_WALK') book.top[pitcher.id] = Math.max(book.top[pitcher.id] ?? 0, out.speedKmh);

  const runs = after.runs - before.runs;
  const tile = batting.batterHistory[batterId]?.[turns];
  if (tile) (book.notes[batterId] ??= [])[turns] = paNote(tile, out.tracking);
  if (tile || runs || m.isGameOver) {
    book.plays.push({
      inning, bottom, outs: before.outs, on: [!!before.bases.b1, !!before.bases.b2, !!before.bases.b3], tile,
      batter: batter.name.family, pitcher: pitching.pitcher.player.name.family, runs, lead: before.lead,
      scoreA: m.scoreA, scoreB: m.scoreB, changed, over: m.isGameOver,
    });
  }
  const home = scorers(out, before.bases, batterId, runs);
  keepExtra(book.extra, m, out, { bases: before.bases, turns, rbi, pitcherId: pitcher.id, batterId, inning }, { batting, pitching, bottom }, home, after.errors - before.errors);
  // 失策がなければ終わっていた回の失点は、自責点にしない
  const inningAlive = before.outs + book.errors < 3;
  home.forEach((id, i) => {
    const r = book.runners.get(id) ?? { pitcher, earned: !byError };
    r.pitcher.line.r++;
    const from = id === batterId ? 0 : before.bases.b1?.id === id ? 1 : before.bases.b2?.id === id ? 2 : 3;
    if (r.earned && inningAlive && !byError && !gifted(from)) r.pitcher.line.er++;
    const lead = before.lead + i + 1;
    if (lead === 1) book.decision = { winner, loser: r.pitcher };
    else if (lead === 0) book.decision = null;
  });

  if (byError) book.errors++;
  if (changed) {
    book.runners.clear();
    book.errors = 0;
    book.placed = !m.isGameOver && !!m.bases.b1;
  } else {
    const on = [m.bases.b1, m.bases.b2, m.bases.b3].flatMap((p) => p?.id ?? []);
    for (const id of book.runners.keys()) if (!on.includes(id)) book.runners.delete(id);
    for (const id of on) if (!book.runners.has(id)) book.runners.set(id, { pitcher, earned: !byError });
  }
  if (m.isGameOver) creditDecision(book.decision, m.winnerTeamId === m.teamA.id ? book.A : book.B, starterOutsFor(rulesOf(m), m.lineScoreA.length));
  return out;
}

/** 終わった試合を、他校同士の試合と同じ形の記録にする */
export function gameResultOf(m: LiveMatchState): GameResult {
  const bat = (b: BatterBoxScore, team: LiveTeam): BatLine => {
    const tiles = team.batterHistory[b.playerId] ?? [];
    return {
      ...emptyBat(), games: 1, pa: tiles.length, ab: b.atBats, h: b.hits, d2: tiles.filter((t) => t === '2B').length,
      hr: b.homeRuns, rbi: b.rbi, bb: b.walks, k: b.strikeouts,
    };
  };
  const side = (team: LiveTeam, box: Record<string, BatterBoxScore>, pit: PitcherEntry[]): TeamBox => ({
    bat: Object.values(box).map((b) => [b.playerId, bat(b, team)]),
    pos: Object.values(box).map((b) => b.position),
    pit: pit.map((p) => [p.id, { ...p.line }]),
  });
  return {
    winnerId: m.winnerTeamId!,
    scoreA: m.scoreA, scoreB: m.scoreB,
    innings: m.lineScoreA.length,
    lineScoreA: [...m.lineScoreA], lineScoreB: [...m.lineScoreB],
    hitsA: m.hitsA, hitsB: m.hitsB, errorsA: m.errorsA, errorsB: m.errorsB,
    boxA: side(m.teamA, m.boxScoreA, m.book.A),
    boxB: side(m.teamB, m.boxScoreB, m.book.B),
  };
}
